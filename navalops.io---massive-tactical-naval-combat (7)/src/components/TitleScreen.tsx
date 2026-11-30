import React, { useEffect, useState } from 'react';
import {
  Anchor,
  Check,
  Compass,
  Copy,
  Globe,
  Info,
  Link2,
  Mail,
  Music,
  Navigation,
  RefreshCw,
  Shield,
  Smartphone,
  Swords,
  Terminal,
  UserCheck,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { GameMode, TeamId } from '../game/types';
import {
  buildEmailInviteHref,
  buildInviteUrl,
  copyTextSafely,
  generateInviteRoomCode,
  LobbyStatsResponse,
  resolvePublicShareOrigin,
  resolveServerOrigin,
  sanitizeRoomId,
} from '../game/multiplayerTypes';
import { PWAInstallButton } from './PWAInstallButton';

export interface LaunchNetworkConfig {
  multiplayer: boolean;
  roomId: string;
}

interface TitleScreenProps {
  onStart: (
    name: string,
    mode: GameMode,
    team: TeamId,
    steer: 'direct' | 'classic',
    network: LaunchNetworkConfig
  ) => void;
  onOpenClassTree: () => void;
  onOpenDevConsole: () => void;
  audioEnabled: boolean;
  musicEnabled: boolean;
  onToggleAudio: () => void;
  onToggleMusic: () => void;
  initialInviteRoom?: string;
}

export const TitleScreen: React.FC<TitleScreenProps> = ({
  onStart,
  onOpenClassTree,
  onOpenDevConsole,
  audioEnabled,
  musicEnabled,
  onToggleAudio,
  onToggleMusic,
  initialInviteRoom,
}) => {
  const hasRawRoomParam = Boolean(initialInviteRoom && initialInviteRoom.trim().length > 0);
  const normalizedInvite = initialInviteRoom ? sanitizeRoomId(initialInviteRoom) : 'GLOBAL';
  const isCustomSquadInvite = normalizedInvite !== 'GLOBAL';

  const [name, setName] = useState<string>('Admiral');
  const [mode, setMode] = useState<GameMode>('team');
  const [team, setTeam] = useState<TeamId>('blue');
  const [steer, setSteer] = useState<'direct' | 'classic'>('direct');

  // Multiplayer Server & Invite State (Defaults to Global Ocean)
  const [arenaMode, setArenaMode] = useState<'global' | 'squad' | 'solo'>(
    isCustomSquadInvite ? 'squad' : 'global'
  );
  const [squadCode, setSquadCode] = useState<string>(
    isCustomSquadInvite ? normalizedInvite : generateInviteRoomCode()
  );
  const [friendCodeInput, setFriendCodeInput] = useState<string>(
    isCustomSquadInvite ? normalizedInvite : ''
  );
  const [codeAppliedNotice, setCodeAppliedNotice] = useState<string>('');
  const [copiedCode, setCopiedCode] = useState<boolean>(false);
  const [copiedLink, setCopiedLink] = useState<boolean>(false);
  const [lobbyStats, setLobbyStats] = useState<LobbyStatsResponse | null>(null);

  useEffect(() => {
    let active = true;
    const isNativeCap =
      typeof window !== 'undefined' &&
      Boolean((window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.());
    const apiBase = resolveServerOrigin(
      typeof window !== 'undefined' ? window.location.origin : '',
      isNativeCap
    );
    const fetchRooms = async () => {
      try {
        const res = await fetch(`${apiBase}/api/rooms`);
        if (!res.ok) return;
        const data = (await res.json()) as LobbyStatsResponse;
        if (active) setLobbyStats(data);
      } catch {
        // Offline or standalone static host
      }
    };
    fetchRooms();
    const timer = setInterval(fetchRooms, 5000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);

  const currentRoomId =
    arenaMode === 'squad' ? sanitizeRoomId(squadCode) : 'GLOBAL';

  const shareOrigin = resolvePublicShareOrigin(
    typeof window !== 'undefined' ? window.location.origin : ''
  );
  // Global Ocean uses explicit ?room=GLOBAL so friends clicking the link deploy straight into Global Ocean
  const shareInviteUrl = buildInviteUrl(shareOrigin, currentRoomId, true);
  const emailInviteHref = buildEmailInviteHref(
    shareInviteUrl,
    currentRoomId,
    name.trim() || 'Admiral'
  );

  const handleCopyCode = () => {
    void copyTextSafely(currentRoomId);
    if (arenaMode === 'solo') {
      setArenaMode('global');
    }
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2000);
  };

  const handleCopyLink = () => {
    void copyTextSafely(shareInviteUrl);
    if (arenaMode === 'solo') {
      setArenaMode('global');
    }
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  };

  const handleApplyFriendCode = (e: React.FormEvent) => {
    e.preventDefault();
    const sanitized = sanitizeRoomId(friendCodeInput);
    if (sanitized === 'GLOBAL') {
      setArenaMode('global');
      setFriendCodeInput('GLOBAL');
      setCodeAppliedNotice('Ready to deploy into Global Ocean');
    } else {
      setSquadCode(sanitized);
      setArenaMode('squad');
      setFriendCodeInput(sanitized);
      setCodeAppliedNotice(`Room ${sanitized} ready`);
    }
    setTimeout(() => setCodeAppliedNotice(''), 2500);
  };

  const handleStart = () => {
    onStart(name.trim() || 'Admiral', mode, team, steer, {
      multiplayer: arenaMode !== 'solo',
      roomId: currentRoomId,
    });
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          (target as HTMLElement).isContentEditable);
      if (isInput) return;

      if (e.key === 'Enter') {
        handleStart();
      } else if (e.key === '`' || e.key === '~') {
        onOpenDevConsole();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  });

  return (
    <div className="fixed inset-0 z-50 flex flex-col justify-between p-4 sm:p-6 lg:p-8 pointer-events-auto bg-gradient-to-b from-slate-950/88 via-slate-900/72 to-slate-950/92 select-none overflow-y-auto">
      {/* Top Header Bar */}
      <div className="flex items-center justify-between gap-2 sm:gap-4 w-full max-w-6xl mx-auto">
        <div className="flex items-center space-x-2.5 sm:space-x-3 min-w-0 flex-1">
          <div className="p-2 bg-sky-950/60 border border-sky-500/30 rounded text-sky-400 shrink-0">
            <Anchor className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="text-[11px] sm:text-xs font-mono tracking-wider text-sky-400 uppercase flex items-center gap-2 truncate">
              <span className="truncate">Naval Command</span>
              {lobbyStats && (
                <>
                  <span aria-hidden="true" className="text-slate-600 hidden sm:inline">·</span>
                  <span className="hidden sm:inline text-emerald-400 tabular-nums shrink-0">
                    {lobbyStats.totalHumans} Online
                  </span>
                </>
              )}
            </div>
            <div className="text-xs sm:text-sm font-semibold text-slate-300 truncate">
              Cross-Platform Fleet Arena · v1.1
            </div>
          </div>
        </div>

        <div className="flex items-center space-x-1.5 sm:space-x-2 shrink-0">
          <PWAInstallButton />

          <button
            type="button"
            onClick={onOpenDevConsole}
            title="Open Dev Console [~]"
            className="min-h-[44px] flex items-center space-x-1.5 px-2.5 sm:px-3 py-1.5 bg-amber-950/40 hover:bg-amber-900/60 border border-amber-500/50 rounded text-amber-400 text-xs font-mono transition-colors cursor-pointer whitespace-nowrap"
          >
            <Terminal className="w-3.5 h-3.5 shrink-0" />
            <span>DEV<span className="hidden sm:inline"> [~]</span></span>
          </button>

          <button
            type="button"
            onClick={onToggleMusic}
            title="Toggle Naval Theme Song [BGM]"
            aria-label={musicEnabled ? 'Mute background music' : 'Enable background music'}
            className={`min-h-[44px] min-w-[44px] flex items-center justify-center space-x-1.5 px-2.5 sm:px-3 py-1.5 rounded text-xs font-mono transition-all cursor-pointer border whitespace-nowrap ${
              musicEnabled
                ? 'bg-sky-950/80 text-sky-300 border-sky-500/60'
                : 'bg-slate-900/80 text-slate-500 border-slate-700/60'
            }`}
          >
            <Music className={`w-4 h-4 sm:w-3.5 sm:h-3.5 shrink-0 ${musicEnabled ? 'text-sky-400' : 'text-slate-500'}`} />
            <span className="hidden sm:inline">{musicEnabled ? 'BGM: ON' : 'BGM: OFF'}</span>
          </button>

          <button
            type="button"
            onClick={onToggleAudio}
            aria-label="Toggle sound effects"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center space-x-2 px-2.5 sm:px-3 py-1.5 bg-slate-900/80 hover:bg-slate-800 border border-slate-700/60 rounded text-slate-300 text-xs font-mono transition-colors cursor-pointer whitespace-nowrap"
          >
            {audioEnabled ? <Volume2 className="w-4 h-4 text-sky-400 shrink-0" /> : <VolumeX className="w-4 h-4 text-slate-500 shrink-0" />}
            <span className="hidden sm:inline">{audioEnabled ? 'SFX: ON' : 'SFX: OFF'}</span>
          </button>
        </div>
      </div>

      {/* Hero Title + Balanced 2-Column Lobby & Share Grid */}
      <div className="flex flex-col items-center justify-center max-w-5xl mx-auto my-4 sm:my-auto w-full">
        {/* Title Crest */}
        <div className="flex flex-col items-center text-center mb-4">
          <svg
            className="w-14 h-14 sm:w-16 sm:h-16 text-sky-400 mb-1.5 drop-shadow-[0_0_20px_rgba(56,189,248,0.4)]"
            viewBox="0 0 100 100"
            fill="none"
          >
            <circle cx="50" cy="50" r="44" stroke="currentColor" strokeWidth="2" strokeDasharray="4 4" />
            <circle cx="50" cy="50" r="38" stroke="currentColor" strokeWidth="1.5" />
            <polygon
              points="50,14 55,42 86,50 55,58 50,86 45,58 14,50 45,42"
              fill="currentColor"
              fillOpacity="0.15"
              stroke="currentColor"
              strokeWidth="1.5"
            />
            <path d="M50 24 V72 M34 54 C34 68 66 68 66 54 M30 36 H70" stroke="#f8fafc" strokeWidth="3" strokeLinecap="round" />
            <circle cx="50" cy="24" r="5" stroke="#f8fafc" strokeWidth="2.5" />
          </svg>

          <h1 className="text-3xl sm:text-5xl font-black tracking-tight text-white uppercase drop-shadow-md">
            NavalOps<span className="text-sky-400">.io</span>
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-slate-400 font-mono tracking-wide">
            Live Multiplayer Naval Warfare · PC, Tablet &amp; Android Chrome
          </p>

          {/* Invite Link Arrival Banner */}
          {hasRawRoomParam && (
            <div
              data-testid="invite-detected-banner"
              className="mt-3 px-4 py-2 bg-emerald-950/80 border border-emerald-400/60 rounded-lg text-emerald-300 text-xs font-mono flex items-center justify-center space-x-2"
            >
              <Link2 className="w-4 h-4 text-emerald-400 flex-shrink-0" />
              <span>
                {isCustomSquadInvite ? (
                  <>
                    Invite link detected · Joining room <strong>{normalizedInvite}</strong>
                  </>
                ) : (
                  <>
                    Invite link ready · Deploying into shared <strong>Global Ocean</strong>
                  </>
                )}
              </span>
            </div>
          )}
        </div>

        {/* Two-Column Responsive Cards: Match Setup (Left) + Share & Invite Friends (Right) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 w-full items-stretch">
          {/* LEFT CARD: Match Configuration & Deploy */}
          <div className="lg:col-span-6 flex flex-col justify-between space-y-3.5 bg-slate-900/75 border border-slate-800 p-4 sm:p-5 rounded-xl shadow-2xl backdrop-blur-md">
            <div className="space-y-3.5">
              {/* Commander Call-Sign */}
              <div className="w-full">
                <label htmlFor="admiral-name" className="block text-xs font-mono uppercase tracking-wider text-slate-400 mb-1">
                  Commander Call-Sign
                </label>
                <input
                  id="admiral-name"
                  type="text"
                  maxLength={18}
                  value={name}
                  onChange={e => setName(e.target.value)}
                  placeholder="Admiral"
                  className="w-full min-h-[44px] px-4 py-2 bg-slate-950/80 border border-sky-500/40 rounded text-white font-mono placeholder-slate-500 focus:outline-none focus:border-sky-400 focus:ring-1 focus:ring-sky-400 text-center tracking-wider text-sm"
                />
              </div>

              {/* Ocean Server Selector */}
              <div className="w-full">
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-mono uppercase tracking-wider text-slate-400">
                    Ocean Server
                  </label>
                  {lobbyStats && arenaMode === 'global' && (
                    <span className="text-[11px] font-mono text-emerald-400 tabular-nums">
                      {lobbyStats.globalHumans} Human{lobbyStats.globalHumans === 1 ? '' : 's'} + AI Fleet
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-3 gap-1.5">
                  <button
                    type="button"
                    data-testid="arena-global-btn"
                    onClick={() => setArenaMode('global')}
                    className={`min-h-[44px] flex items-center justify-center space-x-1 py-2 px-2 rounded font-mono text-[11px] font-bold border transition-all cursor-pointer whitespace-nowrap ${
                      arenaMode === 'global'
                        ? 'bg-emerald-600 text-slate-950 border-emerald-400 shadow-[0_0_12px_rgba(16,185,129,0.35)]'
                        : 'bg-slate-950/60 text-slate-400 border-slate-800 hover:border-slate-700'
                    }`}
                  >
                    <Globe className="w-3.5 h-3.5 flex-shrink-0" />
                    <span>GLOBAL</span>
                  </button>

                  <button
                    type="button"
                    data-testid="arena-squad-btn"
                    onClick={() => setArenaMode('squad')}
                    className={`min-h-[44px] flex items-center justify-center space-x-1 py-2 px-2 rounded font-mono text-[11px] font-bold border transition-all cursor-pointer whitespace-nowrap ${
                      arenaMode === 'squad'
                        ? 'bg-sky-500 text-slate-950 border-sky-300 shadow-[0_0_12px_rgba(56,189,248,0.35)]'
                        : 'bg-slate-950/60 text-slate-400 border-slate-800 hover:border-slate-700'
                    }`}
                  >
                    <Link2 className="w-3.5 h-3.5 flex-shrink-0" />
                    <span>INVITE ROOM</span>
                  </button>

                  <button
                    type="button"
                    data-testid="arena-solo-btn"
                    onClick={() => setArenaMode('solo')}
                    className={`min-h-[44px] flex items-center justify-center space-x-1 py-2 px-2 rounded font-mono text-[11px] font-bold border transition-all cursor-pointer whitespace-nowrap ${
                      arenaMode === 'solo'
                        ? 'bg-slate-700 text-white border-slate-400'
                        : 'bg-slate-950/60 text-slate-500 border-slate-800 hover:border-slate-700'
                    }`}
                  >
                    <UserCheck className="w-3.5 h-3.5 flex-shrink-0" />
                    <span>SOLO BOTS</span>
                  </button>
                </div>

                {/* Custom Private Room Code Editor (only when Private Invite Room selected) */}
                {arenaMode === 'squad' && (
                  <div className="mt-2 flex items-center space-x-1.5">
                    <input
                      data-testid="room-code-input"
                      type="text"
                      maxLength={16}
                      value={squadCode}
                      onChange={e => setSquadCode(e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, ''))}
                      placeholder="ROOM CODE"
                      className="flex-1 min-h-[44px] px-3 bg-slate-950 border border-sky-500/40 rounded text-sky-300 font-mono font-bold text-xs tracking-widest uppercase text-center focus:outline-none focus:border-sky-400"
                    />
                    <button
                      type="button"
                      onClick={() => setSquadCode(generateInviteRoomCode())}
                      title="Generate new random room code"
                      aria-label="Generate new room code"
                      className="min-h-[44px] min-w-[44px] px-2.5 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded text-slate-300 flex items-center justify-center cursor-pointer"
                    >
                      <RefreshCw className="w-4 h-4" />
                    </button>
                  </div>
                )}
              </div>

              {/* Match Mode Selection */}
              <div className="w-full">
                <label className="block text-xs font-mono uppercase tracking-wider text-slate-400 mb-1">
                  Combat Mode
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setMode('team')}
                    className={`min-h-[44px] flex items-center justify-center space-x-2 py-2 px-3 rounded font-mono text-xs font-bold border transition-all cursor-pointer whitespace-nowrap ${
                      mode === 'team'
                        ? 'bg-sky-600 text-white border-sky-400 shadow-[0_0_15px_rgba(56,189,248,0.3)]'
                        : 'bg-slate-950/60 text-slate-400 border-slate-800 hover:border-slate-700'
                    }`}
                  >
                    <Users className="w-4 h-4" />
                    <span>TEAM BATTLE</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setMode('ffa');
                      setTeam('none');
                    }}
                    className={`min-h-[44px] flex items-center justify-center space-x-2 py-2 px-3 rounded font-mono text-xs font-bold border transition-all cursor-pointer whitespace-nowrap ${
                      mode === 'ffa'
                        ? 'bg-amber-600 text-white border-amber-400 shadow-[0_0_15px_rgba(245,158,11,0.3)]'
                        : 'bg-slate-950/60 text-slate-400 border-slate-800 hover:border-slate-700'
                    }`}
                  >
                    <Swords className="w-4 h-4" />
                    <span>FREE FOR ALL</span>
                  </button>
                </div>
              </div>

              {/* Fleet Allegiance */}
              {mode === 'team' && (
                <div className="w-full">
                  <label className="block text-xs font-mono uppercase tracking-wider text-slate-400 mb-1">
                    Fleet Allegiance
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setTeam('blue')}
                      className={`min-h-[44px] flex items-center justify-center space-x-2 py-2 px-3 rounded font-mono text-xs font-bold border transition-all cursor-pointer whitespace-nowrap ${
                        team === 'blue'
                          ? 'bg-blue-600 text-white border-blue-400 shadow-[0_0_15px_rgba(59,130,246,0.4)]'
                          : 'bg-slate-950/60 text-blue-400/70 border-slate-800 hover:border-blue-900'
                      }`}
                    >
                      <Shield className="w-4 h-4" />
                      <span>BLUE FLEET</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setTeam('red')}
                      className={`min-h-[44px] flex items-center justify-center space-x-2 py-2 px-3 rounded font-mono text-xs font-bold border transition-all cursor-pointer whitespace-nowrap ${
                        team === 'red'
                          ? 'bg-red-600 text-white border-red-400 shadow-[0_0_15px_rgba(239,68,68,0.4)]'
                          : 'bg-slate-950/60 text-red-400/70 border-slate-800 hover:border-red-900'
                      }`}
                    >
                      <Shield className="w-4 h-4" />
                      <span>RED ARMADA</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Steering Control Style */}
              <div className="w-full">
                <label className="block text-xs font-mono uppercase tracking-wider text-slate-400 mb-1">
                  Controls Style
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setSteer('direct')}
                    className={`min-h-[44px] flex items-center justify-center space-x-1.5 py-1.5 px-2 rounded font-mono text-xs border transition-all cursor-pointer whitespace-nowrap ${
                      steer === 'direct'
                        ? 'bg-emerald-700/80 text-white border-emerald-400 font-bold'
                        : 'bg-slate-950/60 text-slate-400 border-slate-800 hover:border-slate-700'
                    }`}
                  >
                    <Navigation className="w-3.5 h-3.5 text-emerald-400" />
                    <span>EASY WASD</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setSteer('classic')}
                    className={`min-h-[44px] flex items-center justify-center space-x-1.5 py-1.5 px-2 rounded font-mono text-xs border transition-all cursor-pointer whitespace-nowrap ${
                      steer === 'classic'
                        ? 'bg-slate-700 text-white border-sky-400 font-bold'
                        : 'bg-slate-950/60 text-slate-400 border-slate-800 hover:border-slate-700'
                    }`}
                  >
                    <Compass className="w-3.5 h-3.5 text-sky-400" />
                    <span>CLASSIC TELEGRAPH</span>
                  </button>
                </div>
              </div>
            </div>

            <div className="pt-1 space-y-2">
              <button
                type="button"
                data-start="true"
                onClick={handleStart}
                className="w-full min-h-[48px] px-6 py-3 bg-sky-500 hover:bg-sky-400 active:scale-95 text-slate-950 font-black font-mono text-base tracking-widest uppercase rounded shadow-[0_0_25px_rgba(56,189,248,0.5)] transition-all cursor-pointer"
              >
                {arenaMode === 'squad'
                  ? `DEPLOY TO ROOM ${currentRoomId}`
                  : arenaMode === 'global'
                  ? 'JOIN GLOBAL OCEAN'
                  : 'BATTLE STATIONS (SOLO)'}
              </button>

              <button
                type="button"
                onClick={onOpenClassTree}
                className="w-full min-h-[36px] flex items-center justify-center space-x-2 text-xs font-mono text-slate-400 hover:text-sky-400 transition-colors cursor-pointer"
              >
                <Info className="w-4 h-4" />
                <span>INSPECT NAVAL CLASS TECH TREE (T1 - T8)</span>
              </button>
            </div>
          </div>

          {/* RIGHT CARD: Always-Visible Share & Invite Friends Card */}
          <div
            data-testid="home-share-invite-card"
            className="lg:col-span-6 flex flex-col justify-between space-y-4 bg-slate-900/75 border border-slate-800 p-4 sm:p-5 rounded-xl shadow-2xl backdrop-blur-md"
          >
            <div className="space-y-4">
              {/* Card Title & Unboxed Status Metadata */}
              <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-800 pb-3">
                <h2 className="text-base sm:text-lg font-bold text-white tracking-tight">
                  Share &amp; Invite Friends
                </h2>
                <div className="text-xs font-mono text-slate-400 flex items-center gap-1.5">
                  <span>{currentRoomId === 'GLOBAL' ? 'Global Ocean' : `Room ${currentRoomId}`}</span>
                  <span aria-hidden="true">·</span>
                  <span>Opens in Browser</span>
                </div>
              </div>

              {/* Copyable Invite Code */}
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono text-slate-400 mb-1.5">
                  <span className="uppercase tracking-wider">Copyable Invite Code</span>
                  <span className="text-emerald-400">
                    {currentRoomId === 'GLOBAL' ? 'Deploys to Global Ocean' : 'Private Room'}
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <div
                    data-testid="home-invite-code-display"
                    className="flex-1 min-h-[44px] px-4 bg-slate-950/90 border border-sky-500/40 rounded flex items-center justify-center font-mono font-black text-lg tracking-widest text-sky-300 tabular-nums select-all"
                  >
                    {currentRoomId}
                  </div>
                  <button
                    type="button"
                    data-testid="copy-code-btn"
                    onClick={handleCopyCode}
                    className="min-h-[44px] px-4 py-2 bg-slate-800 hover:bg-slate-700 active:scale-95 border border-slate-600 rounded text-white font-mono text-xs font-bold flex items-center justify-center space-x-1.5 cursor-pointer transition-all whitespace-nowrap shrink-0"
                  >
                    {copiedCode ? (
                      <>
                        <Check className="w-4 h-4 text-emerald-400" />
                        <span className="text-emerald-300">Code Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-4 h-4 text-sky-400" />
                        <span>Copy Code</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              {/* Shareable Public Link + Copy Link & Email Actions Only */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs font-mono text-slate-400">
                  <span className="uppercase tracking-wider">Shareable Browser Link</span>
                </div>

                <div
                  data-testid="home-invite-link-preview"
                  className="w-full px-3 py-2.5 bg-slate-950/85 border border-slate-800 rounded font-mono text-xs text-slate-300 truncate select-all"
                  title={shareInviteUrl}
                >
                  {shareInviteUrl}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    data-testid="copy-invite-btn"
                    onClick={handleCopyLink}
                    className="min-h-[44px] px-4 py-2 bg-sky-500/15 hover:bg-sky-500/25 active:scale-95 border border-sky-400/50 rounded text-sky-300 font-mono text-xs font-bold flex items-center justify-center space-x-2 cursor-pointer transition-all whitespace-nowrap"
                  >
                    {copiedLink ? (
                      <>
                        <Check className="w-4 h-4 text-emerald-400" />
                        <span className="text-emerald-300">Link Copied!</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-4 h-4" />
                        <span>Copy Link</span>
                      </>
                    )}
                  </button>

                  <a
                    data-testid="email-invite-btn"
                    href={emailInviteHref}
                    className="min-h-[44px] px-4 py-2 bg-emerald-500/15 hover:bg-emerald-500/25 active:scale-95 border border-emerald-400/50 rounded text-emerald-300 font-mono text-xs font-bold flex items-center justify-center space-x-2 cursor-pointer transition-all whitespace-nowrap"
                  >
                    <Mail className="w-4 h-4" />
                    <span>Share via Email</span>
                  </a>
                </div>
              </div>

              {/* Enter Friend's Invite Code */}
              <form onSubmit={handleApplyFriendCode} className="space-y-1.5">
                <label
                  htmlFor="friend-invite-code"
                  className="block text-xs font-mono uppercase tracking-wider text-slate-400"
                >
                  Join With Friend&apos;s Code
                </label>
                <div className="flex items-center gap-2">
                  <input
                    id="friend-invite-code"
                    data-testid="friend-code-input"
                    type="text"
                    maxLength={16}
                    value={friendCodeInput}
                    onChange={e =>
                      setFriendCodeInput(e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, ''))
                    }
                    placeholder="GLOBAL or squad code"
                    className="flex-1 min-h-[44px] px-3 bg-slate-950/85 border border-slate-700 rounded text-white font-mono text-xs tracking-widest uppercase placeholder-slate-500 focus:outline-none focus:border-sky-400"
                  />
                  <button
                    type="submit"
                    data-testid="apply-friend-code-btn"
                    className="min-h-[44px] px-4 py-2 bg-slate-800 hover:bg-slate-700 active:scale-95 border border-slate-600 rounded text-slate-200 font-mono text-xs font-bold cursor-pointer whitespace-nowrap shrink-0"
                  >
                    Apply Code
                  </button>
                </div>
                {codeAppliedNotice && (
                  <p className="text-xs font-mono text-emerald-400">{codeAppliedNotice}</p>
                )}
              </form>
            </div>

            {/* Android Chrome Browser Play Guide */}
            <div
              data-testid="android-play-guide"
              className="border-t border-slate-800 pt-3.5 space-y-2 text-left"
            >
              <div className="flex items-center space-x-2 text-xs font-bold text-sky-300 uppercase tracking-wider font-mono">
                <Smartphone className="w-4 h-4 text-sky-400 shrink-0" />
                <span>How Friends Play on Android Mobile</span>
              </div>
              <ol className="space-y-1.5 text-xs text-slate-300 leading-relaxed">
                <li>
                  <span className="font-mono font-bold text-sky-400 mr-1.5">01.{' '}</span>
                  Tap <strong className="text-white">Copy Link</strong> or{' '}
                  <strong className="text-white">Share via Email</strong> to send your Global Ocean web link.
                </li>
                <li>
                  <span className="font-mono font-bold text-sky-400 mr-1.5">02.{' '}</span>
                  Your friend taps the link on their Android phone — it opens{' '}
                  <strong className="text-white">directly in Chrome browser</strong> with no download needed.
                </li>
                <li>
                  <span className="font-mono font-bold text-sky-400 mr-1.5">03.{' '}</span>
                  Tap <strong className="text-white">Join Global Ocean</strong> — touch joystick and fire buttons appear automatically to battle alongside your PC ship.
                </li>
              </ol>
            </div>
          </div>
        </div>
      </div>

      {/* Non-interactive control hints bar in bottom safe margin */}
      <div className="w-full max-w-5xl mx-auto border-t border-slate-800/80 pt-3 mt-4 flex flex-wrap items-center justify-center gap-x-5 gap-y-1.5 text-xs font-mono text-slate-400">
        <span><strong className="text-sky-400 font-semibold">W / S:</strong> Throttle</span>
        <span><strong className="text-sky-400 font-semibold">A / D:</strong> Steer</span>
        <span><strong className="text-sky-400 font-semibold">Left-Click:</strong> Main Guns</span>
        <span><strong className="text-sky-400 font-semibold">Q / Space:</strong> Torpedoes (1x / All)</span>
        <span><strong className="text-emerald-400 font-semibold">B:</strong> Nuke Torp (T8)</span>
        <span><strong className="text-sky-400 font-semibold">F:</strong> Missiles (T4+)</span>
        <span><strong className="text-sky-400 font-semibold">G:</strong> Decoy (Sub)</span>
        <span><strong className="text-sky-400 font-semibold">T:</strong> Air Strike (Carrier)</span>
        <span><strong className="text-emerald-400 font-semibold">C:</strong> Dive (Sub)</span>
        <span><strong className="text-slate-200 font-semibold">X:</strong> Smoke</span>
        <span><strong className="text-sky-400 font-semibold">Enter:</strong> Fleet Chat</span>
        <span><strong className="text-sky-400 font-semibold">P / Esc:</strong> Pause</span>
        <span><strong className="text-sky-400 font-semibold">~ / `:</strong> Dev Console</span>
      </div>
    </div>
  );
};
