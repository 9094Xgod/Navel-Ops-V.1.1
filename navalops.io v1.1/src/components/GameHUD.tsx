import React, { useState } from 'react';
import {
  Check,
  Compass,
  Copy,
  Crosshair,
  Flame,
  LifeBuoy,
  Music,
  Pause,
  Radio,
  Rocket,
  Shield,
  Smartphone,
  Terminal,
  Users,
  Volume2,
  VolumeX,
  Wifi,
  Wind,
  Zap,
} from 'lucide-react';
import { GameMode, Island, KillfeedEntry, OilRig, ShipClassDef, ShipEntity, ThrottleSetting } from '../game/types';
import { SHIP_CLASSES } from '../game/ships';
import { shipHasNuclearTorpedo } from '../game/rules';
import { buildInviteUrl, copyTextSafely, resolvePublicShareOrigin } from '../game/multiplayerTypes';
import { MiniMap } from './MiniMap';

interface GameHUDProps {
  player: ShipEntity;
  playerDef: ShipClassDef;
  bots: ShipEntity[];
  oilRigs: OilRig[];
  islands: Island[];
  killfeed: KillfeedEntry[];
  gameMode: GameMode;
  blueKills: number;
  redKills: number;
  audioEnabled: boolean;
  musicEnabled: boolean;
  upgradeAvailable?: boolean;
  onOpenUpgradeModal?: () => void;
  onToggleAudio: () => void;
  onToggleMusic: () => void;
  onPause: () => void;
  onOpenDevConsole: () => void;
  onSetThrottle: (t: ThrottleSetting) => void;
  onSetFiringMain?: (active: boolean) => void;
  onSetFiringTorpedo?: (active: boolean) => void;
  onFireSingleTorpedo?: () => void;
  onLaunchNuclearTorpedo?: () => void;
  onToggleDive: () => void;
  onDeploySmoke: () => void;
  onLaunchMissiles: (launcherIndex?: number) => void;
  onLaunchDecoy?: () => void;
  onSelectStrikeTarget?: () => void;
  aircraftCount?: number;
  activeHelis?: number;
  activeJets?: number;
  isTouchDevice?: boolean;
  mobileControlsActive?: boolean;
  onToggleTouchControls?: () => void;
  isMultiplayer?: boolean;
  roomId?: string;
  humanCount?: number;
  pingMs?: number;
  connectionStatus?: 'connecting' | 'connected' | 'disconnected' | 'fallback';
}

const THROTTLE_LABELS: { setting: ThrottleSetting; label: string; short: string }[] = [
  { setting: -1, label: 'ASTERN', short: 'REV' },
  { setting: 0, label: 'STOP', short: 'STP' },
  { setting: 1, label: 'SLOW', short: 'SLW' },
  { setting: 2, label: 'HALF', short: 'HLF' },
  { setting: 3, label: 'FULL', short: 'FUL' },
  { setting: 4, label: 'FLANK', short: 'FLK' },
];

export const GameHUD: React.FC<GameHUDProps> = ({
  player,
  playerDef,
  bots,
  oilRigs,
  islands,
  killfeed,
  gameMode,
  blueKills,
  redKills,
  audioEnabled,
  musicEnabled,
  upgradeAvailable = false,
  onOpenUpgradeModal,
  onToggleAudio,
  onToggleMusic,
  onPause,
  onOpenDevConsole,
  onSetThrottle,
  onSetFiringMain,
  onSetFiringTorpedo,
  onFireSingleTorpedo,
  onLaunchNuclearTorpedo,
  onToggleDive,
  onDeploySmoke,
  onLaunchMissiles,
  onLaunchDecoy,
  onSelectStrikeTarget,
  aircraftCount = 0,
  activeHelis = 0,
  activeJets = 0,
  isTouchDevice = false,
  mobileControlsActive = false,
  onToggleTouchControls,
  isMultiplayer = false,
  roomId = 'GLOBAL',
  humanCount = 1,
  pingMs = 0,
  connectionStatus = 'connected',
}) => {
  const [copiedInvite, setCopiedInvite] = useState(false);

  const handleCopyInvite = () => {
    if (typeof window === 'undefined') return;
    const shareOrigin = resolvePublicShareOrigin(window.location.origin);
    const url = buildInviteUrl(shareOrigin, roomId, true);
    void copyTextSafely(url);
    setCopiedInvite(true);
    setTimeout(() => setCopiedInvite(false), 2000);
  };
  // Compute heading degrees (0 = North)
  let headingDeg = Math.round(((player.heading + Math.PI / 2) * 180) / Math.PI);
  while (headingDeg < 0) headingDeg += 360;
  while (headingDeg >= 360) headingDeg -= 360;

  // Leaderboard (Top 6 ships by score)
  const allShips = [player, ...bots].sort((a, b) => b.score - a.score).slice(0, 6);

  // Weapon states
  const mainTurret = playerDef.turrets.find(t => t.type === 'main_battery');
  const mainIdx = playerDef.turrets.findIndex(t => t.type === 'main_battery');
  const mainState = mainIdx >= 0 ? player.turretStates[mainIdx] : null;
  const mainReloadProgress = mainTurret && mainState ? Math.max(0, 1 - mainState.cooldownTimer / mainTurret.reloadTime) : 1;

  const torpTurrets = playerDef.turrets
    .map((t, idx) => ({ def: t, idx, state: player.turretStates[idx] }))
    .filter(item => item.def.type === 'torpedo_tube');
  const torpCount = torpTurrets.length;
  const torpReadyCount = torpTurrets.filter(t => !t.state || t.state.cooldownTimer <= 0).length;
  const torpMinCooldown = torpTurrets.reduce(
    (min, t) => Math.min(min, t.state ? t.state.cooldownTimer : 0),
    torpTurrets.length > 0 ? Infinity : 0
  );
  const torpReloadProgress =
    torpTurrets.length > 0
      ? torpReadyCount > 0
        ? 1
        : Math.max(0, 1 - torpMinCooldown / torpTurrets[0].def.reloadTime)
      : 1;
  const torpCooldownSec = Math.ceil(torpMinCooldown);

  const nukeTorpIdx = playerDef.turrets.findIndex(t => t.type === 'nuclear_torpedo');
  const nukeTorpDef = nukeTorpIdx >= 0 ? playerDef.turrets[nukeTorpIdx] : null;
  const nukeTorpState = nukeTorpIdx >= 0 ? player.turretStates[nukeTorpIdx] : null;
  const hasNukeTorp = shipHasNuclearTorpedo(playerDef);
  const nukeTorpCooldownSec = nukeTorpState ? Math.ceil(nukeTorpState.cooldownTimer) : 0;
  const nukeTorpProgress =
    nukeTorpDef && nukeTorpState ? Math.max(0, Math.min(1, 1 - nukeTorpState.cooldownTimer / nukeTorpDef.reloadTime)) : 1;

  const missileTurrets = playerDef.turrets
    .map((t, idx) => ({ def: t, idx, state: player.turretStates[idx] }))
    .filter(item => item.def.type === 'missile_cell');
  const missileTurret = missileTurrets[0]?.def;
  const missileState = missileTurrets[0]?.state ?? null;
  const missileAmmo = playerDef.missileCapacity !== undefined ? (player.missileAmmo ?? playerDef.missileCapacity) : undefined;
  const missileCapacity = playerDef.missileCapacity;
  const missileMagazineReloadPct =
    missileCapacity !== undefined && missileAmmo !== undefined && missileAmmo < missileCapacity && playerDef.missileReloadInterval
      ? Math.min(1, (player.missileReloadTimer ?? 0) / playerDef.missileReloadInterval)
      : 1;
  const anyMissileCellReady = missileTurrets.some(m => !m.state || m.state.cooldownTimer <= 0);
  const minMissileCellCooldown = missileTurrets.reduce(
    (min, m) => Math.min(min, m.state ? m.state.cooldownTimer : 0),
    missileTurrets.length > 0 ? Infinity : 0
  );
  const missileReloadProgress =
    missileCapacity !== undefined
      ? missileAmmo! > 0 && (!missileState || missileState.cooldownTimer <= 0)
        ? 1
        : missileMagazineReloadPct
      : missileTurret
      ? anyMissileCellReady
        ? 1
        : Math.max(0, 1 - minMissileCellCooldown / missileTurret.reloadTime)
      : 1;
  const isMissileReady =
    missileCapacity !== undefined
      ? (missileAmmo ?? 0) > 0 && (!missileState || missileState.cooldownTimer <= 0)
      : anyMissileCellReady;

  const aaTurrets = playerDef.turrets
    .map((t, idx) => ({ def: t, idx, state: player.turretStates[idx] }))
    .filter(item => item.def.type === 'aa_missile');
  const hasAaMissiles = aaTurrets.length > 0;
  const aaReadyCount = aaTurrets.filter(a => !a.state || a.state.cooldownTimer <= 0).length;
  const aaMinCooldown = aaTurrets.reduce(
    (min, a) => Math.min(min, a.state ? a.state.cooldownTimer : 0),
    aaTurrets.length > 0 ? Infinity : 0
  );
  const aaCooldownSec = aaReadyCount > 0 ? 0 : Math.ceil(aaMinCooldown);
  const aaReloadProgress =
    aaTurrets.length > 0
      ? aaReadyCount > 0
        ? 1
        : Math.max(0, Math.min(1, 1 - aaMinCooldown / aaTurrets[0].def.reloadTime))
      : 1;
  const ciwsCount = playerDef.turrets.filter(t => t.type === 'ciws').length;
  const hasCiws = ciwsCount > 0;

  const decoyCapacity = playerDef.decoyCapacity;
  const decoyAmmo = decoyCapacity !== undefined ? (player.decoyAmmo ?? decoyCapacity) : undefined;
  const decoyCooldownSec = Math.ceil(player.decoyCooldown ?? 0);
  const decoyRechargeSec =
    decoyCapacity !== undefined && decoyAmmo !== undefined && decoyAmmo < decoyCapacity && playerDef.decoyReloadInterval
      ? Math.max(1, Math.ceil(playerDef.decoyReloadInterval - (player.decoyReloadTimer ?? 0)))
      : 0;
  const smokeProgress = playerDef.hasSmoke ? Math.max(0, Math.min(1, 1 - player.smokeCooldown / 22.0)) : 1;
  const decoyProgress = playerDef.hasDecoy
    ? decoyCapacity !== undefined && decoyAmmo !== undefined
      ? decoyAmmo < decoyCapacity && playerDef.decoyReloadInterval
        ? Math.min(1, (player.decoyReloadTimer ?? 0) / playerDef.decoyReloadInterval)
        : 1
      : Math.max(0, Math.min(1, 1 - (player.decoyCooldown ?? 0) / 12.0))
    : 1;
  const isDecoyReady =
    playerDef.hasDecoy &&
    decoyCooldownSec <= 0 &&
    (decoyCapacity === undefined || (decoyAmmo ?? 0) > 0);

  const hasMissiles = missileTurrets.length > 0;
  const hasSmoke = playerDef.hasSmoke;
  const canDive = playerDef.canDive;
  const hasDecoy = !!playerDef.hasDecoy;
  const hasAirWing = !!playerDef.airWing;

  // Next XP threshold
  const nextClassId = playerDef.upgradeOptions[0];
  const nextClass = nextClassId ? SHIP_CLASSES[nextClassId] : null;
  const xpThreshold = nextClass ? nextClass.unlockedAtXp : playerDef.unlockedAtXp;
  const xpProgress = nextClass ? Math.min(1, player.xp / xpThreshold) : 1;

  const hpRatio = Math.max(0, Math.min(1, player.hp / player.maxHp));

  // Team battle domination percentage
  const totalTeamKills = Math.max(1, blueKills + redKills);
  const blueRatio = (blueKills / totalTeamKills) * 100;

  return (
    <div className="fixed inset-0 pointer-events-none select-none z-30 flex flex-col justify-between p-2 sm:p-4 font-mono">
      {/* Ultra-minimal top-edge Ping reading (quiet & unobtrusive, always visible) */}
      <div
        data-testid="hud-ping-reading"
        className="fixed top-0.5 left-1/2 -translate-x-1/2 z-40 pointer-events-none flex items-center space-x-1 px-1.5 py-0.5 rounded bg-slate-950/35 text-[9px] leading-none tracking-wider tabular-nums text-slate-400/75"
      >
        <span
          className={`w-1.5 h-1.5 rounded-full ${
            !isMultiplayer
              ? 'bg-slate-500/70'
              : connectionStatus === 'connecting' || connectionStatus === 'disconnected'
              ? 'bg-amber-400/80 animate-pulse'
              : pingMs <= 80
              ? 'bg-emerald-400/80'
              : pingMs <= 160
              ? 'bg-amber-400/80'
              : 'bg-rose-400/80'
          }`}
        />
        <span>
          {!isMultiplayer
            ? 'PING 0ms'
            : connectionStatus === 'connecting' || connectionStatus === 'disconnected'
            ? 'PING ...'
            : `PING ${pingMs}ms`}
        </span>
      </div>

      {/* ================= TOP PERIMETER BAR ================= */}
      <div className="flex flex-wrap md:flex-nowrap items-start justify-between w-full gap-1.5 sm:gap-2">
        {/* Top-Left: High-Visibility Current Vessel & Tier Widget */}
        <div className="order-1 flex flex-col space-y-1.5 pointer-events-auto max-w-[205px] sm:max-w-xs md:max-w-sm">
          {/* Main Ship Level Badge */}
          <div className="bg-slate-950/95 border-2 border-sky-500/50 rounded-lg p-2 sm:p-3 shadow-2xl">
            {/* Header: Tier Pips and Category */}
            <div className="flex items-center justify-between border-b border-slate-800 pb-1.5 sm:pb-2 mb-1.5 sm:mb-2 gap-1.5">
              <div className="flex items-center space-x-1.5 sm:space-x-2">
                <span className="px-1.5 sm:px-2 py-0.5 rounded bg-sky-500 text-slate-950 text-[11px] sm:text-xs font-black tracking-wider flex items-center space-x-1 shadow-[0_0_10px_rgba(56,189,248,0.5)] whitespace-nowrap">
                  <span>TIER {playerDef.tier}</span>
                  <span className="text-[9px] sm:text-[10px] opacity-75">/ 8</span>
                </span>
                {/* 8 Visual Tier Pips (Desktop/Tablet) */}
                <div className="hidden sm:flex space-x-0.5 text-[10px]">
                  {[1, 2, 3, 4, 5, 6, 7, 8].map(t => (
                    <span
                      key={t}
                      className={t <= playerDef.tier ? 'text-sky-400 font-black' : 'text-slate-700'}
                    >
                      ◆
                    </span>
                  ))}
                </div>
              </div>
              <span className="hidden sm:inline-block text-[10px] text-sky-300 font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-slate-900 border border-slate-800 whitespace-nowrap">
                {playerDef.category === 'submarine'
                  ? 'SUBMERSIBLE'
                  : playerDef.category === 'carrier'
                  ? 'FLEET CARRIER'
                  : playerDef.tier >= 5
                  ? 'CAPITAL SHIP'
                  : 'SURFACE COMBATANT'}
              </span>
              {gameMode === 'team' && (
                <span className={`sm:hidden text-[9px] px-1.5 py-0.5 rounded font-black whitespace-nowrap ${
                  player.team === 'blue' ? 'bg-sky-600 text-slate-950' : 'bg-rose-600 text-white'
                }`}>
                  {player.team === 'blue' ? 'BLUE' : 'RED'}
                </span>
              )}
            </div>

            {/* Current Ship Name & Player Tag */}
            <div className="mb-1.5 sm:mb-2">
              <div className="hidden sm:flex text-[10px] text-slate-400 uppercase tracking-widest font-semibold items-center justify-between">
                <span>CURRENT SHIP</span>
                {gameMode === 'team' && (
                  <span className={`text-[9px] px-1.5 py-0.2 rounded font-black ${
                    player.team === 'blue' ? 'bg-sky-600 text-slate-950' : 'bg-rose-600 text-white'
                  }`}>
                    {player.team === 'blue' ? 'BLUE TEAM' : 'RED TEAM'}
                  </span>
                )}
              </div>
              <div className="text-xs sm:text-sm font-black text-white tracking-wide truncate">
                {playerDef.name}
              </div>
            </div>

            {/* Refit Ready Call-to-Action Banner */}
            {upgradeAvailable && onOpenUpgradeModal && (
              <button
                type="button"
                onClick={onOpenUpgradeModal}
                className="w-full mb-2 py-1 sm:py-1.5 px-2 bg-gradient-to-r from-amber-500 to-sky-400 hover:from-amber-400 hover:to-sky-300 active:scale-95 text-slate-950 font-black text-[10px] sm:text-[11px] rounded tracking-wider animate-pulse shadow-[0_0_15px_rgba(245,158,11,0.5)] cursor-pointer flex items-center justify-center space-x-1"
              >
                <Zap className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-slate-950 fill-slate-950 shrink-0" />
                <span className="truncate">REFIT READY · UPGRADE [U]</span>
              </button>
            )}

            {/* Hull Health Bar */}
            <div className="w-full mb-1.5 sm:mb-2">
              <div className="flex justify-between text-[9px] sm:text-[10px] text-slate-400 mb-0.5 font-semibold">
                <span className="hidden sm:inline">HULL INTEGRITY</span>
                <span className="sm:hidden">HULL</span>
                <span className="tabular-nums text-slate-200">
                  {Math.round(player.hp)} / {player.maxHp}
                  <span className="hidden sm:inline"> HP ({Math.round(hpRatio * 100)}%)</span>
                </span>
              </div>
              <div className="w-full h-2 sm:h-2.5 bg-slate-900 rounded overflow-hidden border border-slate-700/60">
                <div
                  className={`h-full transition-all duration-100 ${
                    hpRatio > 0.5 ? 'bg-emerald-500' : hpRatio > 0.25 ? 'bg-amber-500' : 'bg-red-500'
                  }`}
                  style={{ width: `${hpRatio * 100}%` }}
                />
              </div>
            </div>

            {/* Submarine Oxygen Bar if Diving */}
            {canDive && (
              <div className="w-full mb-1.5 sm:mb-2">
                <div className="flex justify-between text-[9px] text-cyan-400 mb-0.5">
                  <span>{player.isSubmerged ? 'SUBMERGED · O2' : 'SURFACE'}</span>
                  <span className="tabular-nums">{Math.round(player.oxygen ?? 100)}%</span>
                </div>
                <div className="w-full h-1.5 bg-slate-900 rounded overflow-hidden border border-cyan-800/40">
                  <div
                    className="h-full bg-cyan-400 transition-all duration-100"
                    style={{ width: `${player.oxygen ?? 100}%` }}
                  />
                </div>
              </div>
            )}

            {/* XP Progression to next Tier */}
            <div className="w-full pt-1 sm:pt-1.5 border-t border-slate-800/80">
              <div className="flex justify-between text-[9px] text-slate-400 mb-0.5">
                <span className="hidden sm:inline">
                  {nextClass ? `PROGRESSION TO TIER ${nextClass.tier}` : 'MAX APEX TIER REACHED'}
                </span>
                <span className="sm:hidden">
                  {nextClass ? `NEXT T${nextClass.tier}` : 'MAX'}
                </span>
                <span className="tabular-nums text-sky-400 font-semibold">
                  {Math.round(player.xp)} {nextClass ? `/ ${xpThreshold}` : 'XP'}
                </span>
              </div>
              <div className="w-full h-1.5 bg-slate-900 rounded overflow-hidden">
                <div
                  className="h-full bg-sky-400 transition-all duration-150"
                  style={{ width: `${xpProgress * 100}%` }}
                />
              </div>
            </div>
          </div>

          {/* Killfeed Notifications (compact on tablet/desktop, top 2 max) */}
          <div className="hidden sm:flex flex-col space-y-1 text-[11px]">
            {killfeed.slice(0, 3).map(k => (
              <div
                key={k.id}
                className={`px-2.5 py-1 rounded border shadow-sm flex items-center space-x-1.5 backdrop-blur-none ${
                  k.isPlayerInvolved
                    ? 'bg-sky-950/90 border-sky-500/50 text-sky-300'
                    : 'bg-slate-950/70 border-slate-800/60 text-slate-400'
                }`}
              >
                <Crosshair className="w-3 h-3 flex-shrink-0 text-red-400" />
                <span className="font-bold text-slate-200 truncate max-w-[100px]">{k.killerName}</span>
                <span className="text-[10px] text-slate-400">sank</span>
                <span className="font-semibold text-slate-300 truncate max-w-[100px]">{k.victimName}</span>
                <span className="text-[9px] text-slate-500">[{k.weapon}]</span>
              </div>
            ))}
          </div>
        </div>

        {/* Top-Center: Room Status, Team Scoreboard & Compass (Wraps cleanly onto row 2 below md) */}
        <div className="order-3 md:order-2 w-full md:w-auto flex flex-col items-center pointer-events-auto space-y-1 sm:space-y-1.5">
          {/* Live Room, Ping & Invite Chip */}
          <div className="flex items-center space-x-1.5 sm:space-x-2 bg-slate-950/90 border border-slate-800 px-2 sm:px-2.5 py-1 rounded-lg text-[10px] shadow-lg max-w-full">
            <span className="flex items-center space-x-1 font-bold text-emerald-400 whitespace-nowrap">
              <Wifi className="w-3 h-3 shrink-0" />
              <span>{isMultiplayer ? `ROOM: ${roomId}` : 'SOLO ARENA'}</span>
            </span>
            {isMultiplayer && (
              <>
                <span className="text-slate-600">·</span>
                <span className="flex items-center space-x-1 text-sky-300 font-bold tabular-nums whitespace-nowrap">
                  <Users className="w-3 h-3 text-sky-400" />
                  <span>{humanCount}</span>
                </span>
                <button
                  type="button"
                  data-testid="hud-copy-invite-btn"
                  onClick={handleCopyInvite}
                  className="min-h-[26px] sm:min-h-[28px] px-2 py-0.5 bg-sky-500/20 hover:bg-sky-500/35 border border-sky-400/50 rounded text-sky-300 font-bold flex items-center space-x-1 cursor-pointer transition-colors whitespace-nowrap"
                  title="Copy multiplayer invite link"
                >
                  {copiedInvite ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                  <span>{copiedInvite ? 'COPIED!' : 'INVITE'}</span>
                </button>
              </>
            )}
          </div>

          {/* Team Scoreboard Banner if Team Battle */}
          {gameMode === 'team' && (
            <div className="bg-slate-950/90 border border-slate-800 px-3 sm:px-4 py-1 sm:py-2 rounded-b shadow-xl flex flex-col items-center w-full max-w-[260px] sm:min-w-[260px] pointer-events-none">
              <div className="flex items-center justify-between w-full text-[11px] sm:text-xs font-black tracking-wider mb-1">
                <span className="text-sky-400 flex items-center space-x-1">
                  <span className="w-2 h-2 rounded-full bg-sky-400" />
                  <span>BLU: {blueKills}</span>
                </span>
                <span className="text-[9px] sm:text-[10px] text-slate-400 font-bold uppercase tracking-widest">
                  FLEET CLASH
                </span>
                <span className="text-rose-400 flex items-center space-x-1">
                  <span>RED: {redKills}</span>
                  <span className="w-2 h-2 rounded-full bg-rose-500" />
                </span>
              </div>
              {/* Tug of war bar */}
              <div className="w-full h-1.5 bg-rose-600 rounded-full overflow-hidden flex">
                <div
                  className="h-full bg-sky-500 transition-all duration-300"
                  style={{ width: `${blueRatio}%` }}
                />
              </div>
            </div>
          )}

          {/* Compass Tape (Tablet/Desktop) */}
          <div className="hidden md:flex items-center space-x-3 bg-slate-950/80 border border-slate-800 px-4 py-1.5 rounded text-xs text-slate-300">
            <Compass className="w-4 h-4 text-sky-400" />
            <span className="font-bold tracking-widest text-sky-300 tabular-nums">{headingDeg}°</span>
            <span className="text-slate-500">·</span>
            <span className="text-slate-400 font-semibold">
              {headingDeg >= 338 || headingDeg < 23
                ? 'N'
                : headingDeg < 68
                ? 'NE'
                : headingDeg < 113
                ? 'E'
                : headingDeg < 158
                ? 'SE'
                : headingDeg < 203
                ? 'S'
                : headingDeg < 248
                ? 'SW'
                : headingDeg < 293
                ? 'W'
                : 'NW'}
            </span>
            <span className="text-slate-500">·</span>
            <span className="tabular-nums text-slate-400">
              {Math.abs(Math.round(player.speed / 4.2))} KTS
            </span>
          </div>
        </div>

        {/* Top-Right: Sound/Music Controls & Leaderboard */}
        <div className="order-2 md:order-3 flex flex-col items-end space-y-2 pointer-events-auto shrink-0">
          {/* Quick Utility Buttons (Touch Toggle, Dev, SFX, BGM Theme Song, Pause) */}
          <div className="flex items-center space-x-1 sm:space-x-1.5">
            {onToggleTouchControls && (
              <button
                type="button"
                onClick={onToggleTouchControls}
                className={`p-1.5 sm:px-2 sm:py-1.5 rounded border text-xs font-bold transition-all cursor-pointer flex items-center space-x-1 ${
                  mobileControlsActive
                    ? 'bg-sky-600 text-white border-sky-400 shadow-[0_0_10px_rgba(56,189,248,0.5)]'
                    : 'bg-slate-900/80 text-slate-400 border-slate-700 hover:text-slate-200'
                }`}
                title="Toggle Mobile Touch Controls (Virtual Joystick & Fire Buttons)"
                aria-label="Toggle touch controls"
              >
                <Smartphone className="w-3.5 h-3.5" />
                <span className="hidden lg:inline">{mobileControlsActive ? 'TOUCH ON' : 'TOUCH'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={onOpenDevConsole}
              className="p-1.5 sm:px-2.5 sm:py-1.5 bg-emerald-950/80 hover:bg-emerald-900 border border-emerald-500/40 rounded text-emerald-300 text-xs font-bold transition-colors cursor-pointer flex items-center space-x-1"
              title="Open Dev Console (~)"
              aria-label="Open Dev Console"
            >
              <Terminal className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">DEV [~]</span>
            </button>

            {/* BGM Theme Song Toggle */}
            <button
              type="button"
              onClick={onToggleMusic}
              className={`p-1.5 sm:px-2 sm:py-1.5 rounded border text-xs font-bold transition-all cursor-pointer flex items-center space-x-1 ${
                musicEnabled
                  ? 'bg-sky-950/90 text-sky-300 border-sky-500/60 shadow-[0_0_8px_rgba(56,189,248,0.4)]'
                  : 'bg-slate-900/80 text-slate-500 border-slate-700/60'
              }`}
              title="Toggle Theme Song / Music [BGM]"
              aria-label="Toggle music"
            >
              <Music className={`w-3.5 h-3.5 ${musicEnabled ? 'text-sky-400 animate-pulse' : 'text-slate-500'}`} />
              <span className="hidden lg:inline">{musicEnabled ? 'BGM ON' : 'BGM OFF'}</span>
            </button>

            {/* SFX Toggle */}
            <button
              type="button"
              onClick={onToggleAudio}
              className={`p-1.5 sm:p-2 rounded border text-slate-300 transition-colors cursor-pointer ${
                audioEnabled
                  ? 'bg-slate-900/90 text-sky-300 border-slate-700 hover:bg-slate-800'
                  : 'bg-slate-950/80 text-slate-500 border-slate-800'
              }`}
              title="Toggle Sound Effects [M]"
              aria-label="Toggle sound"
            >
              {audioEnabled ? <Volume2 className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-sky-400" /> : <VolumeX className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-slate-500" />}
            </button>

            <button
              type="button"
              onClick={onPause}
              className="p-1.5 sm:p-2 bg-slate-900/80 hover:bg-slate-800 border border-slate-700/60 rounded text-slate-300 transition-colors cursor-pointer"
              title="Pause Game [P / ESC]"
              aria-label="Pause game"
            >
              <Pause className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-slate-300" />
            </button>
          </div>

          {/* Tactical Leaderboard (Tablet & Desktop) */}
          <div className="hidden md:block bg-slate-950/85 border border-slate-800/80 rounded px-3 py-2 text-xs shadow-lg w-56 sm:w-64">
            <div className="flex items-center justify-between border-b border-slate-800 pb-1 mb-1.5 text-[10px] text-slate-400 font-bold tracking-wider">
              <span>FLEET COMMAND</span>
              <span>SCORE</span>
            </div>
            <div className="space-y-1">
              {allShips.map((ship, idx) => {
                const isUser = ship.id === player.id;
                const isHumanCommander = isUser || ship.isHuman;
                return (
                  <div
                    key={ship.id}
                    className={`flex items-center justify-between text-[11px] gap-2 ${
                      isUser ? 'text-sky-400 font-bold' : isHumanCommander ? 'text-emerald-300 font-semibold' : 'text-slate-400'
                    }`}
                  >
                    <span className="flex items-center space-x-1 min-w-0 flex-1">
                      <span className="truncate">{idx + 1}. {isHumanCommander ? '★ ' : ''}{ship.name}</span>
                      {gameMode === 'team' && (
                        <span className={`shrink-0 text-[8px] font-bold ${ship.team === 'blue' ? 'text-sky-400' : 'text-rose-400'}`}>
                          [{ship.team === 'blue' ? 'B' : 'R'}]
                        </span>
                      )}
                    </span>
                    <span className="shrink-0 tabular-nums font-mono">{ship.score}</span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* ================= BOTTOM PERIMETER DOCK ================= */}
      <div className="flex items-end justify-between w-full">
        {/* Bottom-Left: Naval CRT Circular Radar (Hidden below lg when Mobile Touch Controls are active so Joystick stays clear) */}
        <div
          className={`pointer-events-auto bg-slate-950/90 border border-emerald-900/60 rounded p-2.5 shadow-xl flex-col items-center ${
            mobileControlsActive ? 'hidden lg:flex' : 'hidden sm:flex'
          }`}
        >
          <div className="text-[10px] text-emerald-400 font-bold tracking-wider mb-1 flex items-center space-x-1">
            <Radio className="w-3 h-3 text-emerald-400 animate-pulse" />
            <span>RADAR / SONAR (2500M)</span>
          </div>

          {/* Circular Radar Scope */}
          <div className="relative w-28 h-28 sm:w-32 sm:h-32 rounded-full border-2 border-emerald-500/40 bg-emerald-950/20 overflow-hidden flex items-center justify-center">
            <div className="absolute inset-2 rounded-full border border-emerald-500/20" />
            <div className="absolute inset-6 rounded-full border border-emerald-500/20" />
            <div className="absolute inset-10 rounded-full border border-emerald-500/20" />
            <div className="absolute w-full h-[1px] bg-emerald-500/20" />
            <div className="absolute h-full w-[1px] bg-emerald-500/20" />

            {/* Player Center Blip */}
            <div className="w-2 h-2 rounded-full bg-sky-400 shadow-[0_0_6px_#38bdf8] z-10" />

            {/* Nearby Contact Blips */}
            {bots.map(bot => {
              const dx = bot.x - player.x;
              const dy = bot.y - player.y;
              const d = Math.hypot(dx, dy);
              if (d > 2500) return null;

              const scale = 56 / 2500;
              const bx = dx * scale;
              const by = dy * scale;

              let dotColor = bot.isSubmerged ? 'bg-cyan-400' : 'bg-red-500 shadow-[0_0_4px_#ef4444]';
              if (gameMode === 'team') {
                dotColor = bot.team === 'blue' ? 'bg-sky-400' : 'bg-rose-500 shadow-[0_0_4px_#f43f5e]';
              }

              return (
                <div
                  key={bot.id}
                  className={`absolute w-1.5 h-1.5 rounded-full ${dotColor}`}
                  style={{
                    transform: `translate(${bx}px, ${by}px)`,
                  }}
                />
              );
            })}
          </div>
        </div>

        {/* Bottom-Center: Two-Row Tactical Weapon Dock & Engine Telegraph */}
        <div
          data-testid="hud-weapon-dock"
          className={`flex-col items-center pointer-events-auto space-y-1.5 ${mobileControlsActive ? 'hidden' : 'flex mx-auto sm:mx-0'}`}
        >
          {/* ROW 1: Active Weapons & Launchers with Live Cooldown Bars */}
          <div
            data-testid="hud-weapon-row-1"
            className="flex flex-wrap items-stretch justify-center gap-1.5 bg-slate-950/90 border border-slate-800/90 rounded-md p-1.5 shadow-2xl"
          >
            {/* 1. Main Battery Guns (Holdable) */}
            {mainTurret && (
              <button
                type="button"
                onMouseDown={() => onSetFiringMain?.(true)}
                onMouseUp={() => onSetFiringMain?.(false)}
                onMouseLeave={() => onSetFiringMain?.(false)}
                onTouchStart={() => onSetFiringMain?.(true)}
                onTouchEnd={() => onSetFiringMain?.(false)}
                title={`Fire ${mainTurret.caliberMm}mm Main Guns (Left-Click or Hold Button)`}
                className={`relative overflow-hidden min-w-[116px] px-2.5 pt-1.5 pb-2 rounded border text-left transition-colors cursor-pointer ${
                  mainReloadProgress >= 1
                    ? 'bg-slate-900/95 border-sky-500/60 text-slate-100 hover:bg-slate-800'
                    : 'bg-slate-950/90 border-slate-700 text-slate-300'
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-[10px] font-bold tracking-wider whitespace-nowrap">
                  <span className="flex items-center gap-1 text-sky-400">
                    <Flame className="w-3 h-3" />
                    <span>GUNS {mainTurret.caliberMm}MM</span>
                  </span>
                  <span className="text-slate-400">[L-CLK]</span>
                </div>
                <div className="mt-0.5 text-[10px] font-mono tabular-nums text-slate-300">
                  {mainReloadProgress >= 1 ? 'READY TO FIRE' : `RELOAD ${Math.ceil(mainState?.cooldownTimer || 0)}s`}
                </div>
                <div className="absolute bottom-0 left-0 right-0 h-1 bg-slate-800">
                  <div
                    className={`h-full transition-all duration-100 ${mainReloadProgress >= 1 ? 'bg-sky-400' : 'bg-sky-700'}`}
                    style={{ width: `${mainReloadProgress * 100}%` }}
                  />
                </div>
              </button>
            )}

            {/* 2. Torpedo Tubes (Holdable / Clickable + Single [Q] for multi-launcher) */}
            {torpCount > 0 && (
              <div className="flex items-stretch gap-1">
                <button
                  type="button"
                  onMouseDown={() => onSetFiringTorpedo?.(true)}
                  onMouseUp={() => onSetFiringTorpedo?.(false)}
                  onMouseLeave={() => onSetFiringTorpedo?.(false)}
                  onTouchStart={() => onSetFiringTorpedo?.(true)}
                  onTouchEnd={() => onSetFiringTorpedo?.(false)}
                  title="Launch Torpedo Salvo (Right-Click, Space, or Hold)"
                  className={`relative overflow-hidden min-w-[114px] px-2 pt-1.5 pb-2 rounded border text-left transition-colors cursor-pointer ${
                    torpReadyCount > 0
                      ? 'bg-slate-900/95 border-cyan-500/60 text-slate-100 hover:bg-slate-800'
                      : 'bg-slate-950/90 border-slate-800 text-slate-400'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1.5 text-[10px] font-bold tracking-wider whitespace-nowrap">
                    <span className="flex items-center gap-1 text-cyan-400">
                      <Zap className="w-3 h-3" />
                      <span>TORPS ({torpReadyCount}/{torpCount})</span>
                    </span>
                    <span className="text-slate-400">[SPC]</span>
                  </div>
                  <div className="mt-0.5 text-[10px] font-mono tabular-nums text-slate-300">
                    {torpReadyCount > 0 ? 'SALVO READY' : `RELOAD ${torpCooldownSec}s`}
                  </div>
                  <div className="absolute bottom-0 left-0 right-0 h-1 bg-slate-800">
                    <div
                      className={`h-full transition-all duration-100 ${torpReadyCount > 0 ? 'bg-cyan-400' : 'bg-cyan-800'}`}
                      style={{ width: `${torpReloadProgress * 100}%` }}
                    />
                  </div>
                </button>

                {torpCount > 1 && onFireSingleTorpedo && (
                  <button
                    type="button"
                    data-testid="hud-single-torp-btn"
                    onClick={onFireSingleTorpedo}
                    disabled={torpReadyCount === 0}
                    title="Fire 1 Torpedo Tube at a time [Q]"
                    className={`relative overflow-hidden px-2 pt-1.5 pb-2 rounded border text-center transition-colors cursor-pointer whitespace-nowrap ${
                      torpReadyCount > 0
                        ? 'bg-cyan-950/70 hover:bg-cyan-900 border-cyan-500/60 text-cyan-200'
                        : 'bg-slate-950/80 border-slate-800 text-slate-500 cursor-not-allowed'
                    }`}
                  >
                    <div className="text-[10px] font-bold">[Q]</div>
                    <div className="text-[9px] font-mono">1 TUBE</div>
                  </button>
                )}
              </div>
            )}

            {/* 2b. Nuclear Powered Torpedo Launcher B [B] (RF Belgorod) */}
            {hasNukeTorp && onLaunchNuclearTorpedo && nukeTorpDef && (
              <button
                type="button"
                data-testid="hud-nuke-torp-btn"
                onClick={onLaunchNuclearTorpedo}
                disabled={nukeTorpCooldownSec > 0}
                title="Launch Launcher B Poseidon Nuclear Torpedo [B]"
                className={`relative overflow-hidden min-w-[118px] px-2 pt-1.5 pb-2 rounded border text-left transition-all cursor-pointer ${
                  nukeTorpCooldownSec <= 0
                    ? 'bg-emerald-950/80 hover:bg-emerald-900/90 border-emerald-400 text-emerald-100 shadow-[0_0_12px_rgba(74,222,128,0.3)]'
                    : 'bg-slate-950/90 border-slate-800 text-slate-500 cursor-not-allowed'
                }`}
              >
                <div className="flex items-center justify-between gap-1.5 text-[10px] font-bold tracking-wider whitespace-nowrap">
                  <span className="flex items-center gap-1 text-emerald-400">
                    <Zap className="w-3 h-3" />
                    <span>NUKE TORP</span>
                  </span>
                  <span className="text-emerald-300">[B]</span>
                </div>
                <div className="mt-0.5 text-[10px] font-mono tabular-nums font-bold">
                  {nukeTorpCooldownSec <= 0 ? 'POSEIDON RDY' : `RELOAD ${nukeTorpCooldownSec}s`}
                </div>
                <div className="absolute bottom-0 left-0 right-0 h-1 bg-slate-800">
                  <div
                    className={`h-full transition-all duration-100 ${nukeTorpCooldownSec <= 0 ? 'bg-emerald-400' : 'bg-emerald-800'}`}
                    style={{ width: `${nukeTorpProgress * 100}%` }}
                  />
                </div>
              </button>
            )}

            {/* 3. Cruise Missiles [F] (Single or Multi-Bay A/B/C) */}
            {hasMissiles ? (
              missileTurrets.length > 1 && missileCapacity === undefined ? (
                <div className="flex items-stretch gap-1" data-testid="hud-missile-bays">
                  {missileTurrets.map((bay, bayNum) => {
                    const bayCd = bay.state ? Math.ceil(bay.state.cooldownTimer) : 0;
                    const bayReady = bayCd <= 0;
                    const bayPct = bay.state
                      ? Math.max(0, Math.min(1, 1 - bay.state.cooldownTimer / bay.def.reloadTime))
                      : 1;
                    const shortLabel = bay.def.label
                      ? bay.def.label.replace('Launcher ', 'MSL ')
                      : `MSL ${String.fromCharCode(65 + bayNum)}`;
                    return (
                      <button
                        key={bay.idx}
                        type="button"
                        onClick={() => onLaunchMissiles(bay.idx)}
                        disabled={!bayReady}
                        title={`Launch ${bay.def.label || shortLabel} (${bay.def.barrels} missiles) or press [F] for all bays`}
                        className={`relative overflow-hidden min-w-[78px] px-2 pt-1.5 pb-2 rounded border text-left transition-all cursor-pointer ${
                          bayReady
                            ? 'bg-amber-500/20 hover:bg-amber-500/30 border-amber-400 text-amber-100'
                            : 'bg-slate-950/90 border-slate-800 text-slate-500 cursor-not-allowed'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1 text-[9px] font-bold whitespace-nowrap">
                          <span className="text-amber-400">{shortLabel}</span>
                          <span className="text-amber-300">×{bay.def.barrels}</span>
                        </div>
                        <div className="mt-0.5 text-[9px] font-mono tabular-nums font-bold">
                          {bayReady ? '[F] RDY' : `${bayCd}s`}
                        </div>
                        <div className="absolute bottom-0 left-0 right-0 h-1 bg-slate-800">
                          <div
                            className={`h-full transition-all duration-100 ${bayReady ? 'bg-amber-400' : 'bg-amber-800'}`}
                            style={{ width: `${bayPct * 100}%` }}
                          />
                        </div>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => onLaunchMissiles()}
                  disabled={!isMissileReady}
                  title="Launch Guided Missiles toward cursor [F]"
                  className={`relative overflow-hidden min-w-[126px] px-2.5 pt-1.5 pb-2 rounded border text-left transition-all cursor-pointer ${
                    isMissileReady
                      ? 'bg-amber-500/20 hover:bg-amber-500/30 border-amber-400 text-amber-100 shadow-[0_0_12px_rgba(245,158,11,0.25)]'
                      : 'bg-slate-950/90 border-slate-800 text-slate-500 cursor-not-allowed'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-[10px] font-bold tracking-wider whitespace-nowrap">
                    <span className="flex items-center gap-1 text-amber-400">
                      <Rocket className="w-3 h-3" />
                      <span>MISSILES{missileTurret && missileTurret.barrels > 1 ? ` ×${missileTurret.barrels}` : ''}</span>
                    </span>
                    <span className="text-amber-300">[F]</span>
                  </div>
                  <div className="mt-0.5 text-[10px] font-mono tabular-nums font-bold">
                    {missileCapacity !== undefined
                      ? `${missileAmmo}/${missileCapacity}${
                          missileAmmo! < missileCapacity && playerDef.missileReloadInterval
                            ? ` (+1 ${Math.max(1, Math.ceil(playerDef.missileReloadInterval - (player.missileReloadTimer ?? 0)))}s)`
                            : ' READY'
                        }`
                      : isMissileReady
                      ? 'SALVO READY'
                      : `RELOAD ${Math.ceil(missileState?.cooldownTimer || 0)}s`}
                  </div>
                  <div className="absolute bottom-0 left-0 right-0 h-1 bg-slate-800">
                    <div
                      className={`h-full transition-all duration-100 ${isMissileReady ? 'bg-amber-400' : 'bg-amber-800'}`}
                      style={{ width: `${missileReloadProgress * 100}%` }}
                    />
                  </div>
                </button>
              )
            ) : !hasAirWing && playerDef.tier < 4 ? (
              <div
                className="hidden md:flex flex-col justify-center px-2.5 py-1 rounded border border-slate-800/70 bg-slate-950/70 text-[10px] text-slate-500 whitespace-nowrap"
                title="Missiles unlock on Tier 4+ vessels"
              >
                <span className="font-bold flex items-center gap-1">
                  <Rocket className="w-3 h-3 text-slate-600" />
                  <span>MISSILES</span>
                </span>
                <span>UNLOCKS TIER 4+</span>
              </div>
            ) : null}

            {/* 4. Carrier Air Wing Escort & Strike Lock [T] */}
            {hasAirWing && onSelectStrikeTarget && (
              <button
                type="button"
                onClick={onSelectStrikeTarget}
                title="Hover an enemy ship and press [T] or click to send Air Wing; click again to recall to carrier orbit"
                className={`relative overflow-hidden min-w-[162px] px-2.5 pt-1.5 pb-2 rounded border text-left transition-colors cursor-pointer ${
                  player.manualTargetId
                    ? 'bg-rose-600/25 border-rose-400 text-rose-100 shadow-[0_0_12px_rgba(244,63,94,0.3)]'
                    : 'bg-slate-900/95 border-sky-700/70 text-sky-200 hover:bg-slate-800'
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-[10px] font-bold tracking-wider whitespace-nowrap">
                  <span className="flex items-center gap-1">
                    <Crosshair className="w-3 h-3 text-rose-400" />
                    <span>{player.manualTargetId ? 'AIR STRIKE' : 'AIR ESCORT'}</span>
                  </span>
                  <span className="text-slate-300">[T]</span>
                </div>
                <div className="mt-0.5 text-[10px] font-mono tabular-nums text-slate-300 whitespace-nowrap">
                  H {activeHelis}/{playerDef.airWing!.helicopters} · J {activeJets}/{playerDef.airWing!.jets} ·{' '}
                  {player.manualTargetId ? 'STRIKING' : 'NEAR SHIP'}
                </div>
                <div className="absolute bottom-0 left-0 right-0 h-1 bg-slate-800">
                  <div
                    className={`h-full ${player.manualTargetId ? 'bg-rose-400' : 'bg-sky-400'}`}
                    style={{
                      width: `${Math.min(
                        100,
                        (aircraftCount / Math.max(1, playerDef.airWing!.helicopters + playerDef.airWing!.jets)) * 100
                      )}%`,
                    }}
                  />
                </div>
              </button>
            )}
          </div>

          {/* ROW 2: Tactical Modes, Point Defense & Engine Telegraph */}
          <div
            data-testid="hud-weapon-row-2"
            className="flex flex-wrap items-center justify-center gap-1.5 bg-slate-950/90 border border-slate-800/90 rounded-md px-2 py-1 shadow-2xl"
          >
            {/* Submarine Dive [C] */}
            {canDive && (
              <button
                type="button"
                onClick={onToggleDive}
                title="Dive / Surface Submarine [C]"
                className={`relative overflow-hidden px-2.5 py-1 rounded border text-[10px] font-bold tracking-wider flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                  player.isSubmerged
                    ? 'bg-cyan-500 text-slate-950 border-cyan-300'
                    : 'bg-slate-900 text-cyan-300 border-cyan-800/60 hover:bg-slate-800'
                }`}
              >
                <LifeBuoy className="w-3 h-3" />
                <span>[C] {player.isSubmerged ? 'SURFACE' : 'DIVE'}</span>
              </button>
            )}

            {/* Smoke Screen [X] */}
            {hasSmoke && (
              <button
                type="button"
                onClick={onDeploySmoke}
                disabled={player.smokeCooldown > 0}
                title="Deploy Smoke Screen [X]"
                className={`relative overflow-hidden px-2.5 pt-1 pb-1.5 rounded border text-[10px] font-bold tracking-wider flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                  player.smokeCooldown <= 0
                    ? 'bg-slate-900 text-slate-200 border-slate-600 hover:bg-slate-800'
                    : 'bg-slate-950/70 text-slate-500 border-slate-800 cursor-not-allowed'
                }`}
              >
                <Wind className="w-3 h-3" />
                <span>[X] SMOKE {player.smokeCooldown > 0 ? `${Math.ceil(player.smokeCooldown)}s` : 'READY'}</span>
                <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-slate-800">
                  <span
                    className={`block h-full ${player.smokeCooldown <= 0 ? 'bg-slate-300' : 'bg-slate-600'}`}
                    style={{ width: `${smokeProgress * 100}%` }}
                  />
                </span>
              </button>
            )}

            {/* Acoustic Torpedo Decoy [G] */}
            {hasDecoy && onLaunchDecoy && (
              <button
                type="button"
                data-testid="hud-decoy-btn"
                onClick={onLaunchDecoy}
                disabled={!isDecoyReady}
                title="Deploy Anti-Homing Torpedo Decoy [G]"
                className={`relative overflow-hidden px-2.5 pt-1 pb-1.5 rounded border text-[10px] font-bold tracking-wider flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                  isDecoyReady
                    ? 'bg-cyan-950/90 text-cyan-300 border-cyan-500/70 hover:bg-cyan-900'
                    : 'bg-slate-950/70 text-slate-500 border-slate-800 cursor-not-allowed'
                }`}
              >
                <Shield className="w-3 h-3" />
                <span>
                  [G] DECOY{' '}
                  {decoyCapacity !== undefined
                    ? `${decoyAmmo}/${decoyCapacity}${decoyRechargeSec > 0 ? ` (${decoyRechargeSec}s)` : ''}`
                    : decoyCooldownSec > 0
                    ? `${decoyCooldownSec}s`
                    : 'READY'}
                </span>
                <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-slate-800">
                  <span
                    className={`block h-full ${isDecoyReady ? 'bg-cyan-400' : 'bg-cyan-800'}`}
                    style={{ width: `${decoyProgress * 100}%` }}
                  />
                </span>
              </button>
            )}

            {/* Automated AA SAM Status */}
            {hasAaMissiles && (
              <div
                data-testid="hud-aa-sam-badge"
                className={`relative overflow-hidden flex items-center gap-1.5 text-[10px] px-2.5 pt-1 pb-1.5 rounded border font-bold whitespace-nowrap ${
                  aaReadyCount > 0
                    ? 'border-emerald-500/60 text-emerald-400 bg-slate-900/80'
                    : 'border-amber-600/50 text-amber-400 bg-slate-950/80'
                }`}
                title="Automated Surface-to-Air Missile point defense against aircraft and missiles"
              >
                <Shield className="w-3 h-3" />
                <span>
                  AA SAM: {aaReadyCount > 0 ? (aaTurrets.length > 1 ? `RDY ${aaReadyCount}/${aaTurrets.length}` : 'READY') : `${aaCooldownSec}s`}
                </span>
                <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-slate-800">
                  <span
                    className={`block h-full ${aaReadyCount > 0 ? 'bg-emerald-400' : 'bg-amber-600'}`}
                    style={{ width: `${aaReloadProgress * 100}%` }}
                  />
                </span>
              </div>
            )}

            {/* Automated CIWS Gun Status */}
            {hasCiws && (
              <div
                data-testid="hud-ciws-badge"
                className="hidden md:flex items-center gap-1 text-[10px] px-2 py-1 rounded border border-sky-800/50 bg-slate-900/70 text-sky-300 font-bold whitespace-nowrap"
                title="Automated 20-40mm CIWS anti-air & missile defense active"
              >
                <span>CIWS ×{ciwsCount}</span>
              </div>
            )}

            <div className="hidden sm:block w-px h-5 bg-slate-800 mx-0.5" aria-hidden="true" />

            {/* Engine Telegraph Selector */}
            <div className="flex items-center space-x-1">
              {THROTTLE_LABELS.map(item => {
                const isActive = player.throttle === item.setting;
                return (
                  <button
                    key={item.setting}
                    type="button"
                    onClick={() => onSetThrottle(item.setting)}
                    className={`px-2 py-1 rounded text-[10px] font-bold tracking-wider transition-all cursor-pointer ${
                      isActive
                        ? item.setting === 4
                          ? 'bg-red-600 text-white shadow-[0_0_8px_#ef4444]'
                          : item.setting === -1
                          ? 'bg-amber-600 text-white shadow-[0_0_8px_#d97706]'
                          : 'bg-sky-500 text-slate-950 shadow-[0_0_8px_#38bdf8]'
                        : 'bg-slate-900 text-slate-400 hover:bg-slate-800 hover:text-slate-200'
                    }`}
                  >
                    {item.short}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Quiet Navigation & Menu Key Hint Line */}
          <div
            data-testid="hud-controls-legend"
            className="hidden sm:flex flex-wrap items-center justify-center gap-x-3 gap-y-0.5 text-[10px] text-slate-400 px-2"
          >
            <span><strong className="text-sky-400">W/S</strong> Throttle</span>
            <span aria-hidden="true">·</span>
            <span><strong className="text-sky-400">A/D</strong> Steer</span>
            <span aria-hidden="true">·</span>
            <span><strong className="text-sky-400">Enter</strong> Chat</span>
            <span aria-hidden="true">·</span>
            <span><strong className="text-sky-400">P / Esc</strong> Pause</span>
            <span aria-hidden="true">·</span>
            <span><strong className="text-sky-400">~</strong> Dev</span>
          </div>
        </div>

        {/* Bottom-Right: Dedicated Interactive Mini-Map (Hidden when Mobile Touch Controls own the right dock) */}
        <div className={mobileControlsActive ? 'hidden' : 'hidden sm:block'}>
          <MiniMap
            player={player}
            bots={bots}
            oilRigs={oilRigs}
            islands={islands}
            gameMode={gameMode}
          />
        </div>
      </div>
    </div>
  );
};
