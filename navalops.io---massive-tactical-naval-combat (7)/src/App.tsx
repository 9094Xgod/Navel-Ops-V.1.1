/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef, useState } from 'react';
import { NavalEngine } from './game/engine';
import { NavalRenderer } from './game/renderer';
import { soundManager } from './game/audio';
import { LaunchNetworkConfig, TitleScreen } from './components/TitleScreen';
import { GameHUD } from './components/GameHUD';
import { UpgradeModal } from './components/UpgradeModal';
import { GameOverModal } from './components/GameOverModal';
import { PauseModal } from './components/PauseModal';
import { ClassTreeModal } from './components/ClassTreeModal';
import { DevConsoleModal } from './components/DevConsoleModal';
import { MobileControls } from './components/MobileControls';
import { ChatPanel } from './components/ChatPanel';
import { StudioIntroOverlay } from './components/StudioIntroOverlay';
import {
  DevCheats,
  GameMode,
  GameStats,
  Island,
  KillfeedEntry,
  OilRig,
  ShipClassDef,
  ShipClassId,
  ShipEntity,
  TeamId,
  ThrottleSetting,
} from './game/types';
import { SHIP_CLASSES } from './game/ships';
import { canShipFire, getTierUpgradeChoices, shouldPlayStudioIntro } from './game/rules';
import { NavalMultiplayerClient } from './game/multiplayerClient';
import { ChatMessage, sanitizeRoomId } from './game/multiplayerTypes';

type GameState = 'title' | 'playing' | 'paused' | 'gameover';

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<NavalEngine | null>(null);
  const rendererRef = useRef<NavalRenderer | null>(null);
  const mpClientRef = useRef<NavalMultiplayerClient | null>(null);
  const localThrottleRef = useRef<ThrottleSetting>(0);

  const [initialInviteRoom] = useState<string>(() => {
    if (typeof window === 'undefined') return '';
    return new URLSearchParams(window.location.search).get('room') || '';
  });

  const [gameState, setGameState] = useState<GameState>('title');
  const [showStudioIntro, setShowStudioIntro] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return shouldPlayStudioIntro(window.location.search);
  });
  const showStudioIntroRef = useRef<boolean>(showStudioIntro);
  showStudioIntroRef.current = showStudioIntro;
  const [audioEnabled, setAudioEnabled] = useState<boolean>(true);
  const [musicEnabled, setMusicEnabled] = useState<boolean>(true);
  const [showClassTree, setShowClassTree] = useState<boolean>(false);
  const [showDevConsole, setShowDevConsoleRaw] = useState<boolean>(false);
  const showDevConsoleRef = useRef(false);

  const setShowDevConsole = (val: boolean | ((prev: boolean) => boolean)) => {
    const nextVal = typeof val === 'function' ? val(showDevConsoleRef.current) : val;
    showDevConsoleRef.current = nextVal;
    setShowDevConsoleRaw(nextVal);
  };

  const [eligibleUpgrades, setEligibleUpgrades] = useState<ShipClassDef[]>([]);
  const [showUpgradeModal, setShowUpgradeModal] = useState<boolean>(false);
  const [endStats, setEndStats] = useState<GameStats | null>(null);
  const [killedBy, setKilledBy] = useState<string | undefined>(undefined);

  // Match Configuration & Controls
  const [gameMode, setGameMode] = useState<GameMode>('team');
  const [playerTeam, setPlayerTeam] = useState<TeamId>('blue');
  const [steeringMode, setSteeringMode] = useState<'direct' | 'classic'>('direct');
  const [blueKills, setBlueKills] = useState<number>(0);
  const [redKills, setRedKills] = useState<number>(0);

  // Multiplayer & Live Chat State
  const [isMultiplayer, setIsMultiplayer] = useState<boolean>(false);
  const isMultiplayerRef = useRef<boolean>(false);
  const [activeRoomId, setActiveRoomId] = useState<string>('GLOBAL');
  const [humanCount, setHumanCount] = useState<number>(1);
  const [pingMs, setPingMs] = useState<number>(0);
  const [connectionStatus, setConnectionStatus] = useState<
    'connecting' | 'connected' | 'disconnected' | 'fallback'
  >('connected');
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [chatOpen, setChatOpen] = useState<boolean>(false);
  const chatOpenRef = useRef<boolean>(false);
  const [chatUnread, setChatUnread] = useState<number>(0);

  const setChatOpenSynced = (val: boolean | ((prev: boolean) => boolean)) => {
    const nextVal = typeof val === 'function' ? val(chatOpenRef.current) : val;
    chatOpenRef.current = nextVal;
    setChatOpen(nextVal);
    if (nextVal) setChatUnread(0);
  };

  // Mobile Touch Detection & Toggle
  const [isTouchDevice] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return (
      'ontouchstart' in window ||
      navigator.maxTouchPoints > 0 ||
      (window.matchMedia && window.matchMedia('(pointer: coarse)').matches)
    );
  });
  const userToggledTouchRef = useRef<boolean>(false);
  const [mobileControlsActive, setMobileControlsActive] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return (
      'ontouchstart' in window ||
      navigator.maxTouchPoints > 0 ||
      (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) ||
      window.innerWidth < 1024
    );
  });

  useEffect(() => {
    const handleResize = () => {
      if (userToggledTouchRef.current) return;
      const shouldEnable = isTouchDevice || window.innerWidth < 1024;
      setMobileControlsActive(shouldEnable);
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [isTouchDevice]);

  const handleTouchAim = (e: React.TouchEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    const renderer = rendererRef.current;
    const engine = engineRef.current;
    if (!canvas || !renderer || !engine) return;

    const touch = e.targetTouches[0] ?? e.touches[0];
    if (!touch) return;

    const rect = canvas.getBoundingClientRect();
    const screenX = touch.clientX - rect.left;
    const screenY = touch.clientY - rect.top;

    const worldX = (screenX - canvas.width / 2) / renderer.zoom + renderer.cameraX;
    const worldY = (screenY - canvas.height / 2) / renderer.zoom + renderer.cameraY;

    engine.mouseWorld = { x: worldX, y: worldY };
  };

  // Dev Cheats (Solo Sandbox only)
  const [devCheats, setDevCheats] = useState<DevCheats>({
    godMode: false,
    infiniteAmmo: false,
    hyperSpeed: false,
    radarAlwaysVisible: false,
    infiniteOxygen: false,
  });

  // Throttled HUD state
  const [hudPlayer, setHudPlayer] = useState<ShipEntity | null>(null);
  const [hudBots, setHudBots] = useState<ShipEntity[]>([]);
  const [hudOilRigs, setHudOilRigs] = useState<OilRig[]>([]);
  const [hudIslands, setHudIslands] = useState<Island[]>([]);
  const [hudKillfeed, setHudKillfeed] = useState<KillfeedEntry[]>([]);
  const [hudAirCounts, setHudAirCounts] = useState<{ total: number; helis: number; jets: number }>({
    total: 0,
    helis: 0,
    jets: 0,
  });
  const [fps, setFps] = useState<number>(60);

  const connectMultiplayerRoom = (
    playerName: string,
    mode: GameMode,
    team: TeamId,
    roomId: string
  ) => {
    const engine = engineRef.current;
    if (!engine) return;

    mpClientRef.current?.disconnect();
    const normalizedRoom = sanitizeRoomId(roomId);
    setActiveRoomId(normalizedRoom);
    setIsMultiplayer(true);
    isMultiplayerRef.current = true;
    engine.setMultiplayerMode(true);
    setChatMessages([]);
    setKilledBy(undefined);
    localThrottleRef.current = 0;

    const client = new NavalMultiplayerClient({
      onJoined: (msg) => {
        engine.applyMultiplayerJoined(msg.islands, msg.oilRigs, msg.mode, msg.team);
        setHudIslands([...msg.islands]);
        setGameMode(msg.mode);
        setPlayerTeam(msg.team);
        setActiveRoomId(msg.roomId);
        setChatMessages(msg.chatHistory);
        setGameState('playing');
        document.body.dataset.state = 'playing';
      },
      onSnapshot: (snap) => {
        engine.applyMultiplayerSnapshot(snap);
        setHumanCount(snap.humanCount);
      },
      onEvent: (evt) => {
        engine.handleMultiplayerSoundEvent(evt.event, evt.x, evt.y, evt.caliber);
      },
      onChat: (chatMsg) => {
        setChatMessages(prev => [...prev, chatMsg].slice(-40));
        if (!chatOpenRef.current && !chatMsg.isSystem) {
          setChatUnread(prev => prev + 1);
        }
      },
      onGameOver: (stats, killer) => {
        setEndStats(stats);
        setKilledBy(killer);
        setGameState('gameover');
        document.body.dataset.state = 'gameover';
      },
      onPingUpdate: (ms) => {
        setPingMs(ms);
      },
      onStatusChange: (status) => {
        setConnectionStatus(status);
        if (status === 'fallback') {
          // Switch gracefully to local solo engine so user can always play
          isMultiplayerRef.current = false;
          setIsMultiplayer(false);
          engine.setMultiplayerMode(false);
          setChatMessages(prev => [
            ...prev,
            {
              id: `fallback_${Date.now()}`,
              senderId: 'system',
              senderName: 'SYSTEM',
              team: 'none',
              text: 'Live WebSocket server offline — playing in Local Bot Arena.',
              timestamp: Date.now(),
              isSystem: true,
            },
          ]);
        }
      },
      onError: (errMsg) => {
        setChatMessages(prev => [
          ...prev,
          {
            id: `err_${Date.now()}`,
            senderId: 'system',
            senderName: 'COMMS',
            team: 'none',
            text: errMsg,
            timestamp: Date.now(),
            isSystem: true,
          },
        ]);
      },
    });

    mpClientRef.current = client;
    client.connectAndJoin({
      name: playerName,
      roomId: normalizedRoom,
      mode,
      team,
    });
  };

  // Initialize Engine & Renderer
  useEffect(() => {
    const engine = new NavalEngine();
    const renderer = new NavalRenderer();
    engineRef.current = engine;
    rendererRef.current = renderer;

    engine.setCallbacks(
      (finalStats: GameStats) => {
        setEndStats(finalStats);
        setKilledBy(undefined);
        setGameState('gameover');
        document.body.dataset.state = 'gameover';
      },
      (eligible: ShipClassDef[]) => {
        setEligibleUpgrades(eligible);
        setShowUpgradeModal(true);
      }
    );

    // Check ?autostart=1 support for verification tests
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      const inviteRoom = sanitizeRoomId(params.get('room'));
      const soloFlag = params.get('solo') === '1';
      engine.reset('Admiral', 'team', 'blue');
      engine.isActive = true;
      setGameState('playing');
      document.body.dataset.state = 'playing';
      if (!soloFlag) {
        connectMultiplayerRoom('Admiral', 'team', 'blue', inviteRoom);
      }
    } else {
      document.body.dataset.state = 'title';
    }

    let animationFrameId: number;
    let lastTime = performance.now();
    let hudTimer = 0;

    let wasPaused = false;
    const loop = (currentTime: number) => {
      const rawDt = (currentTime - lastTime) / 1000;
      lastTime = currentTime;

      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d');

      if (canvas && ctx && renderer && engine) {
        const sizeChanged =
          canvas.width !== window.innerWidth || canvas.height !== window.innerHeight;
        if (sizeChanged) {
          canvas.width = window.innerWidth;
          canvas.height = window.innerHeight;
        }

        // Stream player input to multiplayer server at ~20Hz (and immediately on key transitions)
        if (isMultiplayerRef.current && engine.isActive && mpClientRef.current && engine.player) {
          const pausedOrDead =
            engine.isPaused || !canShipFire(engine.player);
          const sentSeq = mpClientRef.current.sendInput({
            throttle: pausedOrDead ? 0 : localThrottleRef.current,
            rudderIntent: pausedOrDead ? 0 : engine.getLocalRudderIntent(),
            aimWorldX: engine.mouseWorld.x,
            aimWorldY: engine.mouseWorld.y,
            firingMain: pausedOrDead ? false : engine.isFiringMain,
            firingTorpedo: pausedOrDead ? false : engine.isFiringTorpedo,
          });
          if (sentSeq !== null) {
            engine.recordPredictedInputSeq(sentSeq);
          }
        }

        if (showStudioIntroRef.current) {
          animationFrameId = requestAnimationFrame(loop);
          return;
        }

        if (!engine.isPaused || !wasPaused || sizeChanged) {
          wasPaused = engine.isPaused;
          ctx.save();
          if (engine.screenShake > 0) {
            const shakeX = (Math.random() - 0.5) * engine.screenShake;
            const shakeY = (Math.random() - 0.5) * engine.screenShake;
            ctx.translate(shakeX, shakeY);
          }

          engine.update(rawDt);

          const allShips = engine.player ? [engine.player, ...engine.bots] : [...engine.bots];
          renderer.render(
            ctx,
            canvas.width,
            canvas.height,
            engine.player,
            allShips,
            engine.projectiles,
            engine.aircraft,
            engine.islands,
            engine.oilRigs,
            engine.crates,
            engine.particles,
            engine.mouseWorld,
            engine.sonarPhase,
            rawDt
          );

          ctx.restore();
        }

        // Throttled HUD update (static islands only updated on join/reset, not 10x/sec)
        if (!engine.isPaused) {
          hudTimer += rawDt;
          if (hudTimer >= 0.1) {
            hudTimer = 0;
            setFps(Math.max(1, Math.min(120, Math.round(1 / Math.max(0.001, rawDt)))));
            if (engine.player) {
              setHudPlayer({ ...engine.player });
              setHudBots([...engine.bots]);
              setHudOilRigs([...engine.oilRigs]);
              setHudKillfeed([...engine.killfeed]);
              setBlueKills(engine.blueKills);
              setRedKills(engine.redKills);
              const playerDef = SHIP_CLASSES[engine.player.classId];
              if (playerDef?.airWing) {
                const myPlanes = engine.aircraft.filter(a => a.carrierId === engine.player!.id);
                const heliType = playerDef.airWing.helicopterType || 'seahawk_heli';
                const jetType = playerDef.airWing.jetType || 'super_hornet';
                setHudAirCounts({
                  total: myPlanes.length,
                  helis: myPlanes.filter(a => a.type === heliType).length,
                  jets: myPlanes.filter(a => a.type === jetType).length,
                });
              } else {
                setHudAirCounts({ total: 0, helis: 0, jets: 0 });
              }
            }
          }
        }
      }

      animationFrameId = requestAnimationFrame(loop);
    };

    animationFrameId = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(animationFrameId);
      mpClientRef.current?.disconnect();
    };
  }, []);

  // Window input listeners
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const isDevOpen = showDevConsoleRef.current;
      const target = e.target as HTMLElement | null;
      const isInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          (target as any).isContentEditable);

      // 1. If typing in an input/textarea, NEVER intercept game keys or pause keys!
      if (isInput) {
        if (e.key === 'Escape') {
          if (isDevOpen) {
            setShowDevConsole(false);
          }
          if (chatOpenRef.current) {
            setChatOpenSynced(false);
          }
          target.blur();
        }
        return;
      }

      const engine = engineRef.current;
      if (!engine) return;

      // Dev console hotkey (~ or `)
      if (e.key === '`' || e.key === '~') {
        e.preventDefault();
        setShowDevConsole(prev => !prev);
        return;
      }

      // If Dev Console is open, ONLY Escape or ~ should close it
      if (isDevOpen) {
        if (e.key === 'Escape') {
          setShowDevConsole(false);
        }
        return;
      }

      // Enter key opens Live Match Chat during combat
      if (e.key === 'Enter' && gameState === 'playing') {
        e.preventDefault();
        setChatOpenSynced(true);
        return;
      }

      if (e.code === 'KeyP' || e.code === 'Escape') {
        if (chatOpenRef.current) {
          setChatOpenSynced(false);
          return;
        }
        if (gameState === 'playing') {
          engine.clearInputState();
          if (!isMultiplayerRef.current) engine.isPaused = true;
          setGameState('paused');
          document.body.dataset.state = 'paused';
        } else if (gameState === 'paused') {
          engine.isPaused = false;
          setGameState('playing');
          document.body.dataset.state = 'playing';
        }
        return;
      }

      if (gameState !== 'playing') return;

      // STRICT DEAD SHIP CHECK: do not accept controls if dead
      if (engine.player && (engine.player.hp <= 0 || (engine.player.sinkProgress ?? 0) > 0)) {
        return;
      }

      engine.keysPressed.add(e.code);

      // Throttle steering
      if (steeringMode === 'direct') {
        if (e.code === 'KeyW' || e.code === 'ArrowUp') {
          const fast = (e.shiftKey ? 4 : 3) as ThrottleSetting;
          handleSetThrottle(fast);
        } else if (e.code === 'KeyS' || e.code === 'ArrowDown') {
          handleSetThrottle(-1);
        }
      } else {
        if (e.code === 'KeyW' || e.code === 'ArrowUp') {
          if (engine.player) {
            const next = Math.min(4, localThrottleRef.current + 1) as ThrottleSetting;
            handleSetThrottle(next);
          }
        } else if (e.code === 'KeyS' || e.code === 'ArrowDown') {
          if (engine.player) {
            const prev = Math.max(-1, localThrottleRef.current - 1) as ThrottleSetting;
            handleSetThrottle(prev);
          }
        }
      }

      if (e.code === 'KeyC') {
        handleToggleDive();
      } else if (e.code === 'KeyX') {
        handleDeploySmoke();
      } else if (e.code === 'KeyF') {
        handleLaunchMissiles();
      } else if (e.code === 'KeyQ') {
        handleFireSingleTorpedo();
      } else if (e.code === 'KeyB') {
        handleLaunchNuclearTorpedo();
      } else if (e.code === 'KeyG') {
        handleLaunchDecoy();
      } else if (e.code === 'KeyT') {
        handleSelectStrikeTarget();
      } else if (e.code === 'Space') {
        if (canShipFire(engine.player)) {
          engine.isFiringTorpedo = true;
        }
      } else if (e.code === 'KeyM') {
        handleToggleAudio();
      } else if (e.code === 'KeyN') {
        handleToggleMusic();
      } else if (e.code === 'KeyU') {
        handleOpenUpgrade();
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          (target as any).isContentEditable);
      if (isInput) return;

      const engine = engineRef.current;
      if (!engine) return;
      engine.keysPressed.delete(e.code);

      if (steeringMode === 'direct') {
        if (e.code === 'KeyW' || e.code === 'ArrowUp' || e.code === 'KeyS' || e.code === 'ArrowDown') {
          if (
            !engine.keysPressed.has('KeyW') &&
            !engine.keysPressed.has('KeyS') &&
            !engine.keysPressed.has('ArrowUp') &&
            !engine.keysPressed.has('ArrowDown')
          ) {
            handleSetThrottle(0);
          }
        }
      }

      if (e.code === 'Space') {
        engine.isFiringTorpedo = false;
      }
    };

    const handleMouseMove = (e: MouseEvent) => {
      const engine = engineRef.current;
      const renderer = rendererRef.current;
      const canvas = canvasRef.current;
      if (!engine || !renderer || !canvas) return;

      const rect = canvas.getBoundingClientRect();
      const screenX = e.clientX - rect.left;
      const screenY = e.clientY - rect.top;

      const worldX = (screenX - canvas.width / 2) / renderer.zoom + renderer.cameraX;
      const worldY = (screenY - canvas.height / 2) / renderer.zoom + renderer.cameraY;

      engine.mouseWorld = { x: worldX, y: worldY };
    };

    const handleMouseDown = (e: MouseEvent) => {
      const engine = engineRef.current;
      if (!engine || gameState !== 'playing') return;

      // Ignore clicks inside UI overlays (chat, HUD buttons)
      const target = e.target as HTMLElement | null;
      if (target && target !== canvasRef.current) return;

      if (!canShipFire(engine.player)) return;

      if (e.button === 0) {
        engine.isFiringMain = true;
      } else if (e.button === 2) {
        engine.isFiringTorpedo = true;
      }
    };

    const handleMouseUp = (e: MouseEvent) => {
      const engine = engineRef.current;
      if (!engine) return;

      if (e.button === 0) {
        engine.isFiringMain = false;
      } else if (e.button === 2) {
        engine.isFiringTorpedo = false;
      }
    };

    const handleWheel = (e: WheelEvent) => {
      const renderer = rendererRef.current;
      if (!renderer || gameState !== 'playing') return;
      const zoomDelta = e.deltaY * -0.001;
      renderer.zoom = Math.max(0.55, Math.min(1.4, renderer.zoom + zoomDelta));
    };

    const handleContextMenu = (e: MouseEvent) => {
      e.preventDefault();
    };

    const handleBlur = () => {
      const engine = engineRef.current;
      if (engine) {
        engine.keysPressed.clear();
        engine.isFiringMain = false;
        engine.isFiringTorpedo = false;
      }
    };

    const handleAndroidBack = () => {
      if (showDevConsoleRef.current) {
        setShowDevConsole(false);
        return;
      }
      if (showClassTree) {
        setShowClassTree(false);
        return;
      }
      if (showUpgradeModal) {
        setShowUpgradeModal(false);
        return;
      }
      if (chatOpenRef.current) {
        setChatOpenSynced(false);
        return;
      }
      if (gameState === 'playing') {
        if (engineRef.current && !isMultiplayerRef.current) {
          engineRef.current.isPaused = true;
        }
        setGameState('paused');
        document.body.dataset.state = 'paused';
      } else if (gameState === 'paused') {
        if (engineRef.current) engineRef.current.isPaused = false;
        setGameState('playing');
        document.body.dataset.state = 'playing';
      }
    };

    window.addEventListener('navalops:backbutton', handleAndroidBack);
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mousedown', handleMouseDown);
    window.addEventListener('mouseup', handleMouseUp);
    window.addEventListener('wheel', handleWheel, { passive: true });
    window.addEventListener('contextmenu', handleContextMenu);
    window.addEventListener('blur', handleBlur);

    return () => {
      engineRef.current?.clearInputState();
      window.removeEventListener('navalops:backbutton', handleAndroidBack);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mousedown', handleMouseDown);
      window.removeEventListener('mouseup', handleMouseUp);
      window.removeEventListener('wheel', handleWheel);
      window.removeEventListener('contextmenu', handleContextMenu);
      window.removeEventListener('blur', handleBlur);
    };
  }, [gameState, steeringMode, showDevConsole, showClassTree, showUpgradeModal]);

  // Web Audio User Gesture Unlock
  useEffect(() => {
    const handleFirstGesture = () => {
      if (musicEnabled) {
        soundManager.startThemeSong();
      }
      window.removeEventListener('pointerdown', handleFirstGesture);
      window.removeEventListener('keydown', handleFirstGesture);
    };

    window.addEventListener('pointerdown', handleFirstGesture);
    window.addEventListener('keydown', handleFirstGesture);
    return () => {
      window.removeEventListener('pointerdown', handleFirstGesture);
      window.removeEventListener('keydown', handleFirstGesture);
    };
  }, [musicEnabled]);

  const handleStartGame = (
    playerName: string,
    mode: GameMode,
    team: TeamId,
    steer: 'direct' | 'classic',
    network: LaunchNetworkConfig
  ) => {
    const engine = engineRef.current;
    setGameMode(mode);
    setPlayerTeam(team);
    setSteeringMode(steer);
    setKilledBy(undefined);

    if (musicEnabled) {
      soundManager.startThemeSong();
    }

    if (network.multiplayer) {
      // Seed baseline visual ocean immediately while WS handshake finishes (~20ms)
      localThrottleRef.current = 0;
      if (engine) {
        engine.reset(playerName, mode, team);
        setHudIslands([...engine.islands]);
        engine.isActive = true;
      }
      setGameState('playing');
      document.body.dataset.state = 'playing';
      connectMultiplayerRoom(playerName, mode, team, network.roomId);
    } else {
      mpClientRef.current?.disconnect();
      isMultiplayerRef.current = false;
      setIsMultiplayer(false);
      setActiveRoomId('SOLO');
      setChatMessages([]);
      localThrottleRef.current = 0;
      if (engine) {
        engine.setMultiplayerMode(false);
        engine.reset(playerName, mode, team);
        setHudIslands([...engine.islands]);
        engine.isActive = true;
      }
      setGameState('playing');
      document.body.dataset.state = 'playing';
    }
  };

  const handleToggleAudio = () => {
    const next = !audioEnabled;
    setAudioEnabled(next);
    soundManager.setSfxEnabled(next);
  };

  const handleToggleMusic = () => {
    const next = !musicEnabled;
    setMusicEnabled(next);
    soundManager.setMusicEnabled(next);
  };

  const handleOpenUpgrade = () => {
    const engine = engineRef.current;
    if (engine && engine.player) {
      const currentDef = SHIP_CLASSES[engine.player.classId];
      const eligible = getTierUpgradeChoices(currentDef, engine.player.xp, SHIP_CLASSES).filter(
        u => engine.player!.xp >= u.unlockedAtXp
      );
      if (eligible.length > 0) {
        setEligibleUpgrades(eligible);
        setShowUpgradeModal(true);
      }
    }
  };

  const handleSetThrottle = (t: ThrottleSetting) => {
    const prev = localThrottleRef.current;
    localThrottleRef.current = t;
    const engine = engineRef.current;
    if (!engine) return;

    if (isMultiplayerRef.current) {
      engine.setLocalThrottle(t);
      if (prev !== t) soundManager.playEngineBell();
    } else {
      engine.setThrottle(t);
    }
  };

  const handleToggleDive = () => {
    if (isMultiplayerRef.current) {
      mpClientRef.current?.sendAction('toggle_dive');
    } else {
      engineRef.current?.toggleSubmarineDive();
    }
  };

  const handleDeploySmoke = () => {
    if (isMultiplayerRef.current) {
      mpClientRef.current?.sendAction('deploy_smoke');
    } else {
      engineRef.current?.deploySmoke();
    }
  };

  const handleLaunchMissiles = (launcherIndex?: number) => {
    const engine = engineRef.current;
    if (!engine) return;
    if (isMultiplayerRef.current) {
      mpClientRef.current?.sendAction('launch_missiles', engine.mouseWorld.x, engine.mouseWorld.y, launcherIndex);
    } else {
      engine.launchMissiles(launcherIndex);
    }
  };

  const handleFireSingleTorpedo = () => {
    if (isMultiplayerRef.current) {
      mpClientRef.current?.sendAction('fire_single_torp');
    } else {
      engineRef.current?.fireSingleTorpedo();
    }
  };

  const handleLaunchNuclearTorpedo = () => {
    if (isMultiplayerRef.current) {
      mpClientRef.current?.sendAction('launch_nuclear_torpedo');
    } else {
      engineRef.current?.launchNuclearTorpedo();
    }
  };

  const handleLaunchDecoy = () => {
    if (isMultiplayerRef.current) {
      mpClientRef.current?.sendAction('launch_decoy');
    } else {
      engineRef.current?.launchDecoy();
    }
  };

  const handleSelectStrikeTarget = () => {
    const engine = engineRef.current;
    if (!engine) return;
    if (isMultiplayerRef.current) {
      mpClientRef.current?.sendAction('select_target', engine.mouseWorld.x, engine.mouseWorld.y);
    } else {
      engine.selectStrikeTarget(engine.mouseWorld.x, engine.mouseWorld.y);
    }
  };

  const handleSetFiringMain = (active: boolean) => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.isFiringMain = active && canShipFire(engine.player);
  };

  const handleSetFiringTorpedo = (active: boolean) => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.isFiringTorpedo = active && canShipFire(engine.player);
  };

  const handleSelectUpgrade = (newClassId: ShipClassId) => {
    if (isMultiplayerRef.current) {
      mpClientRef.current?.sendUpgradeShip(newClassId);
    } else {
      engineRef.current?.upgradePlayerShip(newClassId);
    }
    setShowUpgradeModal(false);
  };

  const handleRestart = () => {
    const engine = engineRef.current;
    setKilledBy(undefined);
    localThrottleRef.current = 0;

    if (isMultiplayerRef.current) {
      mpClientRef.current?.sendAction('respawn');
      if (engine) engine.isGameOver = false;
      setGameState('playing');
      document.body.dataset.state = 'playing';
      return;
    }

    if (engine) {
      if (gameState === 'gameover') {
        engine.respawnPlayerDemoted();
      } else {
        engine.reset(hudPlayer?.name || 'Admiral', gameMode, playerTeam);
        engine.isActive = true;
      }
    }
    setGameState('playing');
    document.body.dataset.state = 'playing';
  };

  const handleReturnTitle = () => {
    mpClientRef.current?.disconnect();
    isMultiplayerRef.current = false;
    setIsMultiplayer(false);
    setChatMessages([]);
    setChatOpenSynced(false);
    setKilledBy(undefined);

    const engine = engineRef.current;
    if (engine) {
      engine.setMultiplayerMode(false);
      engine.reset();
      engine.isActive = false;
    }
    setGameState('title');
    document.body.dataset.state = 'title';
  };

  const handleSendChat = (text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    if (isMultiplayerRef.current && mpClientRef.current) {
      mpClientRef.current.sendChat(trimmed);
    } else {
      setChatMessages(prev => [
        ...prev,
        {
          id: `local_${Date.now()}`,
          senderId: 'player',
          senderName: hudPlayer?.name || 'Admiral',
          team: playerTeam,
          text: trimmed,
          timestamp: Date.now(),
        },
      ]);
    }
  };

  // Dev Cheats Handlers (Solo mode only)
  const handleSetCheat = (key: keyof DevCheats, val: boolean) => {
    if (isMultiplayerRef.current) return;
    setDevCheats(prev => ({ ...prev, [key]: val }));
    engineRef.current?.setCheat(key, val);
  };

  const handleInstaUpgrade = () => {
    if (isMultiplayerRef.current) return;
    engineRef.current?.instaUpgradeNextTier();
  };

  const handleSetClass = (classId: ShipClassId) => {
    if (isMultiplayerRef.current) return;
    engineRef.current?.instaSetShipClass(classId);
  };

  const handleAddXp = (amount: number) => {
    if (isMultiplayerRef.current) return;
    engineRef.current?.addDevXp(amount);
  };

  const handleHealFull = () => {
    if (isMultiplayerRef.current) return;
    engineRef.current?.healPlayerFull();
  };

  const handleNukeEnemies = () => {
    if (isMultiplayerRef.current) return;
    engineRef.current?.nukeNearbyEnemies();
  };

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-slate-950 select-none">
      {/* Isolated Canvas Viewport with Touch Aiming */}
      <canvas
        ref={canvasRef}
        data-testid="naval-combat-canvas"
        className="absolute inset-0 w-full h-full cursor-crosshair block touch-none"
        onTouchStart={handleTouchAim}
        onTouchMove={handleTouchAim}
      />

      {/* Studio Launch Intro Animation (plays once tab opens & stabilizes) */}
      {showStudioIntro && (
        <StudioIntroOverlay onComplete={() => setShowStudioIntro(false)} />
      )}

      {/* Screen 1: Title Screen */}
      {gameState === 'title' && (
        <TitleScreen
          onStart={handleStartGame}
          onOpenClassTree={() => setShowClassTree(true)}
          onOpenDevConsole={() => setShowDevConsole(true)}
          audioEnabled={audioEnabled}
          musicEnabled={musicEnabled}
          onToggleAudio={handleToggleAudio}
          onToggleMusic={handleToggleMusic}
          initialInviteRoom={initialInviteRoom}
        />
      )}

      {/* Screen 2: Active Combat HUD with embedded MiniMap, Team Score & Room Status */}
      {gameState === 'playing' && hudPlayer && (
        <GameHUD
          player={hudPlayer}
          playerDef={SHIP_CLASSES[hudPlayer.classId]}
          bots={hudBots}
          oilRigs={hudOilRigs}
          islands={hudIslands}
          killfeed={hudKillfeed}
          gameMode={gameMode}
          blueKills={blueKills}
          redKills={redKills}
          audioEnabled={audioEnabled}
          musicEnabled={musicEnabled}
          upgradeAvailable={engineRef.current?.upgradeAvailable || false}
          onOpenUpgradeModal={handleOpenUpgrade}
          onToggleAudio={handleToggleAudio}
          onToggleMusic={handleToggleMusic}
          onPause={() => {
            if (engineRef.current && !isMultiplayerRef.current) {
              engineRef.current.isPaused = true;
            }
            setGameState('paused');
            document.body.dataset.state = 'paused';
          }}
          onOpenDevConsole={() => setShowDevConsole(true)}
          onSetThrottle={handleSetThrottle}
          onSetFiringMain={handleSetFiringMain}
          onSetFiringTorpedo={handleSetFiringTorpedo}
          onFireSingleTorpedo={handleFireSingleTorpedo}
          onLaunchNuclearTorpedo={handleLaunchNuclearTorpedo}
          onToggleDive={handleToggleDive}
          onDeploySmoke={handleDeploySmoke}
          onLaunchMissiles={handleLaunchMissiles}
          onLaunchDecoy={handleLaunchDecoy}
          onSelectStrikeTarget={handleSelectStrikeTarget}
          aircraftCount={hudAirCounts.total}
          activeHelis={hudAirCounts.helis}
          activeJets={hudAirCounts.jets}
          isTouchDevice={isTouchDevice}
          mobileControlsActive={mobileControlsActive}
          onToggleTouchControls={() => {
            userToggledTouchRef.current = true;
            setMobileControlsActive(prev => !prev);
          }}
          isMultiplayer={isMultiplayer}
          roomId={activeRoomId}
          humanCount={humanCount}
          pingMs={pingMs}
          connectionStatus={connectionStatus}
        />
      )}

      {/* Screen 2.2: Live Fleet Match Chat Drawer (PC, Tablet & Mobile) */}
      {gameState === 'playing' && hudPlayer && (
        <ChatPanel
          messages={chatMessages}
          isOpen={chatOpen}
          unreadCount={chatUnread}
          isMultiplayer={isMultiplayer}
          onToggleOpen={() => setChatOpenSynced(prev => !prev)}
          onSendMessage={handleSendChat}
          mobileControlsActive={mobileControlsActive}
        />
      )}

      {/* Screen 2.5: Mobile Touch Controls (Analog Joystick & Action Buttons) */}
      {gameState === 'playing' && hudPlayer && mobileControlsActive && (
        <MobileControls
          player={hudPlayer}
          playerDef={SHIP_CLASSES[hudPlayer.classId]}
          onSetRudder={(angle: number) => {
            if (engineRef.current) engineRef.current.setMobileRudder(angle);
          }}
          onSetThrottle={handleSetThrottle}
          onFireMainStart={() => {
            if (engineRef.current && canShipFire(engineRef.current.player)) {
              engineRef.current.isFiringMain = true;
            }
          }}
          onFireMainEnd={() => {
            if (engineRef.current) engineRef.current.isFiringMain = false;
          }}
          onFireTorpedo={() => {
            if (engineRef.current && canShipFire(engineRef.current.player)) {
              engineRef.current.isFiringTorpedo = true;
              setTimeout(() => {
                if (engineRef.current) engineRef.current.isFiringTorpedo = false;
              }, 300);
            }
          }}
          onLaunchMissiles={handleLaunchMissiles}
          onFireSingleTorpedo={handleFireSingleTorpedo}
          onLaunchNuclearTorpedo={handleLaunchNuclearTorpedo}
          onToggleDive={handleToggleDive}
          onDeploySmoke={handleDeploySmoke}
          onLaunchDecoy={handleLaunchDecoy}
          onSelectStrikeTarget={handleSelectStrikeTarget}
          onOpenUpgradeModal={handleOpenUpgrade}
          upgradeAvailable={engineRef.current?.upgradeAvailable || false}
        />
      )}

      {/* Screen 3: Upgrade Refit Selection Modal (2 or 3 ship choices) */}
      {showUpgradeModal && eligibleUpgrades.length > 0 && (
        <UpgradeModal
          currentDef={hudPlayer ? SHIP_CLASSES[hudPlayer.classId] : undefined}
          eligibleClasses={eligibleUpgrades}
          onSelectUpgrade={handleSelectUpgrade}
          onDismiss={() => setShowUpgradeModal(false)}
        />
      )}

      {/* Screen 4: Tactical Pause Modal */}
      {gameState === 'paused' && (
        <PauseModal
          onResume={() => {
            if (engineRef.current) engineRef.current.isPaused = false;
            setGameState('playing');
            document.body.dataset.state = 'playing';
          }}
          onRestart={handleRestart}
          onReturnTitle={handleReturnTitle}
        />
      )}

      {/* Screen 5: Vessel Sunk / Game Over Modal */}
      {gameState === 'gameover' && endStats && (
        <GameOverModal
          stats={endStats}
          killedBy={killedBy}
          onRestart={handleRestart}
          onReturnTitle={handleReturnTitle}
        />
      )}

      {/* Naval Class Tech Tree Inspector */}
      {showClassTree && (
        <ClassTreeModal
          currentClassId={hudPlayer?.classId}
          onClose={() => setShowClassTree(false)}
        />
      )}

      {/* Developer Secret Console (Password: 'qwertyuiop') */}
      {showDevConsole && (
        <DevConsoleModal
          cheats={devCheats}
          onSetCheat={handleSetCheat}
          onInstaUpgrade={handleInstaUpgrade}
          onSetClass={handleSetClass}
          onAddXp={handleAddXp}
          onHealFull={handleHealFull}
          onNukeEnemies={handleNukeEnemies}
          onClose={() => setShowDevConsole(false)}
          gameStatus={gameState}
          totalPlayers={(engineRef.current?.player ? 1 : 0) + (engineRef.current?.bots.length || 28)}
          humanCount={isMultiplayer ? humanCount : 1}
          roomId={isMultiplayer ? activeRoomId : 'SOLO'}
          isMultiplayer={isMultiplayer}
          pingMs={pingMs}
          blueFleetCount={
            (engineRef.current?.player?.team === 'blue' ? 1 : 0) +
            (engineRef.current?.bots.filter(b => b.team === 'blue').length || 14)
          }
          redFleetCount={
            (engineRef.current?.player?.team === 'red' ? 1 : 0) +
            (engineRef.current?.bots.filter(b => b.team === 'red').length || 14)
          }
          projectilesCount={engineRef.current?.projectiles.length || 0}
          cratesCount={engineRef.current?.crates.length || 0}
          oilRigsCount={engineRef.current?.oilRigs.length || 0}
          fps={fps}
        />
      )}
    </div>
  );
}
