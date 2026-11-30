import React, { useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Award,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  FastForward,
  Flame,
  Globe,
  Infinity as InfinityIcon,
  Info,
  KeyRound,
  Lock,
  Radio,
  RefreshCw,
  Server,
  ShieldCheck,
  Smartphone,
  Terminal,
  Trash2,
  Unlock,
  Users,
  Wifi,
  Wrench,
  X,
  Zap,
} from 'lucide-react';
import { DevCheats, ShipClassId } from '../game/types';
import { SHIP_CLASSES } from '../game/ships';
import { verifyDevPassword } from '../game/rules';
import { diagnosticsLogger, LogEntry } from '../game/logger';

import { buildInviteUrl, copyTextSafely, resolvePublicShareOrigin } from '../game/multiplayerTypes';

interface DevConsoleModalProps {
  cheats: DevCheats;
  onSetCheat: (key: keyof DevCheats, val: boolean) => void;
  onInstaUpgrade: () => void;
  onSetClass: (id: ShipClassId) => void;
  onAddXp: (amount: number) => void;
  onHealFull: () => void;
  onNukeEnemies: () => void;
  onClose: () => void;
  gameStatus?: string;
  totalPlayers?: number;
  humanCount?: number;
  roomId?: string;
  isMultiplayer?: boolean;
  pingMs?: number;
  blueFleetCount?: number;
  redFleetCount?: number;
  projectilesCount?: number;
  cratesCount?: number;
  oilRigsCount?: number;
  fps?: number;
}

export const DevConsoleModal: React.FC<DevConsoleModalProps> = ({
  cheats,
  onSetCheat,
  onInstaUpgrade,
  onSetClass,
  onAddXp,
  onHealFull,
  onNukeEnemies,
  onClose,
  gameStatus = 'PLAYING',
  totalPlayers = 37,
  humanCount = 1,
  roomId = 'GLOBAL',
  isMultiplayer = false,
  pingMs = 0,
  blueFleetCount = 19,
  redFleetCount = 18,
  projectilesCount = 0,
  cratesCount = 160,
  oilRigsCount = 8,
  fps = 60,
}) => {
  const [passwordInput, setPasswordInput] = useState<string>('');
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [activeTab, setActiveTab] = useState<'cheats' | 'status' | 'logs'>('cheats');
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [copiedUrl, setCopiedUrl] = useState<boolean>(false);
  const [copiedLogs, setCopiedLogs] = useState<boolean>(false);
  const [logFilter, setLogFilter] = useState<'all' | 'error' | 'warn'>('all');

  useEffect(() => {
    return diagnosticsLogger.subscribe(setLogs);
  }, []);

  const handleAuth = (e: React.FormEvent) => {
    e.preventDefault();
    if (verifyDevPassword(passwordInput.trim())) {
      setIsAuthenticated(true);
      setErrorMsg('');
      diagnosticsLogger.addLog('info', 'Dev Console authenticated successfully with master key.', 'Auth');
    } else {
      setErrorMsg('AUTHENTICATION FAILED: INVALID SECURITY OVERRIDE KEY');
      diagnosticsLogger.addLog('warn', `Failed authentication attempt with key: ${passwordInput.trim().slice(0, 3)}***`, 'Auth');
    }
  };

  const currentOrigin = typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000';
  const currentHref = typeof window !== 'undefined' ? window.location.href : 'http://localhost:3000';
  const sharedWebUrl = 'https://ais-pre-3iypgk2uqfxcqplok6hama-785415043392.asia-northeast1.run.app';
  const devWebUrl = 'https://ais-dev-3iypgk2uqfxcqplok6hama-785415043392.asia-northeast1.run.app';

  const copyToClipboard = (text: string, type: 'url' | 'logs') => {
    void copyTextSafely(text);
    if (type === 'url') {
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 2000);
    } else {
      setCopiedLogs(true);
      setTimeout(() => setCopiedLogs(false), 2000);
    }
  };

  const filteredLogs = logs.filter(l => {
    if (logFilter === 'all') return true;
    return l.level === logFilter;
  });

  const errorCount = logs.filter(l => l.level === 'error').length;
  const warnCount = logs.filter(l => l.level === 'warn').length;

  const shipList = Object.values(SHIP_CLASSES);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/85 backdrop-blur-sm select-none font-mono"
      onKeyDown={e => {
        e.stopPropagation();
        if (e.key === 'Escape') {
          onClose();
        }
      }}
      onKeyUp={e => e.stopPropagation()}
    >
      <div
        className="relative w-full max-w-3xl bg-slate-900 border border-emerald-500/60 rounded-xl shadow-[0_0_40px_rgba(16,185,129,0.25)] p-4 sm:p-6 text-slate-200 flex flex-col max-h-[90vh]"
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-800 pb-3 mb-3 flex-shrink-0">
          <div className="flex items-center space-x-2.5">
            <div className="p-1.5 bg-emerald-950/80 border border-emerald-500/40 rounded text-emerald-400">
              <Terminal className="w-5 h-5" />
            </div>
            <div>
              <div className="text-[10px] text-emerald-400 font-bold uppercase tracking-widest flex items-center space-x-1.5">
                <span>COMMAND MATRIX</span>
                <span className="text-slate-600">·</span>
                <span className="text-emerald-500">v2.4 TELEMETRY</span>
              </div>
              <h2 className="text-base sm:text-lg font-black text-white uppercase tracking-tight">
                Developer & Server Operations Console
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 transition-colors cursor-pointer"
            aria-label="Close Dev Console"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Step 1: Authentication Lock */}
        {!isAuthenticated ? (
          <form onSubmit={handleAuth} className="flex flex-col items-center py-8 text-center">
            <div className="p-3 bg-slate-950 border border-slate-800 rounded-full text-amber-400 mb-3 shadow-[0_0_20px_rgba(245,158,11,0.2)]">
              <Lock className="w-8 h-8" />
            </div>
            <h3 className="text-base font-bold text-white uppercase tracking-wide mb-1">
              Security Authorization Required
            </h3>
            <p className="text-xs text-slate-400 max-w-sm mb-6 leading-relaxed">
              Enter the encrypted developer master key to activate diagnostics, server hosting telemetry, and simulation cheats.
            </p>

            <div className="w-full max-w-xs mb-3">
              <input
                data-testid="dev-password-input"
                type="password"
                value={passwordInput}
                onChange={e => {
                  setPasswordInput(e.target.value);
                  setErrorMsg('');
                }}
                onKeyDown={e => {
                  e.stopPropagation();
                  if (e.key === 'Escape') {
                    onClose();
                  }
                }}
                onKeyUp={e => e.stopPropagation()}
                placeholder="Enter password..."
                autoComplete="off"
                className="w-full px-3.5 py-2.5 bg-slate-950 border border-emerald-500/50 rounded text-emerald-400 font-mono text-center tracking-widest focus:outline-none focus:border-emerald-400 text-sm shadow-inner"
                autoFocus
              />
            </div>

            {errorMsg && (
              <div className="text-[11px] font-bold text-rose-400 mb-3 flex items-center space-x-1">
                <AlertTriangle className="w-3.5 h-3.5" />
                <span>{errorMsg}</span>
              </div>
            )}

            <button
              type="submit"
              className="w-full max-w-xs py-2.5 bg-emerald-600 hover:bg-emerald-500 active:scale-95 text-slate-950 font-black text-xs uppercase tracking-wider rounded transition-all cursor-pointer shadow-[0_0_15px_rgba(16,185,129,0.4)]"
            >
              AUTHENTICATE ACCESS
            </button>
          </form>
        ) : (
          /* Step 2: Authenticated View with Navigation Tabs */
          <div className="flex flex-col flex-1 min-h-0">
            {/* Tab Navigation */}
            <div className="flex items-center space-x-1.5 border-b border-slate-800 pb-2 mb-3 flex-shrink-0 text-xs">
              <button
                type="button"
                onClick={() => setActiveTab('cheats')}
                className={`px-3 py-1.5 rounded font-bold transition-all flex items-center space-x-1.5 cursor-pointer ${
                  activeTab === 'cheats'
                    ? 'bg-emerald-600 text-slate-950 shadow-[0_0_10px_rgba(16,185,129,0.4)]'
                    : 'bg-slate-950 text-slate-400 hover:bg-slate-800 hover:text-slate-200'
                }`}
              >
                <Unlock className="w-3.5 h-3.5" />
                <span>CHEATS & REFITS</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('status')}
                className={`px-3 py-1.5 rounded font-bold transition-all flex items-center space-x-1.5 cursor-pointer ${
                  activeTab === 'status'
                    ? 'bg-sky-600 text-white shadow-[0_0_10px_rgba(56,189,248,0.4)]'
                    : 'bg-slate-950 text-slate-400 hover:bg-slate-800 hover:text-slate-200'
                }`}
              >
                <Server className="w-3.5 h-3.5" />
                <span>STATUS & HOSTING</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('logs')}
                className={`px-3 py-1.5 rounded font-bold transition-all flex items-center space-x-1.5 cursor-pointer ${
                  activeTab === 'logs'
                    ? 'bg-amber-600 text-slate-950 shadow-[0_0_10px_rgba(245,158,11,0.4)]'
                    : 'bg-slate-950 text-slate-400 hover:bg-slate-800 hover:text-slate-200'
                }`}
              >
                <Activity className="w-3.5 h-3.5" />
                <span>ERROR LOGS</span>
                {errorCount > 0 && (
                  <span className="px-1.5 py-0.2 bg-rose-500 text-white rounded text-[10px] font-black">
                    {errorCount}
                  </span>
                )}
              </button>
            </div>

            {/* TAB 1: Cheats & Vessel Morph */}
            {activeTab === 'cheats' && (
              <div className="space-y-4 overflow-y-auto pr-1 flex-1">
                {isMultiplayer && (
                  <div className="p-2.5 bg-amber-950/50 border border-amber-500/50 rounded text-[11px] text-amber-300 flex items-center space-x-2">
                    <AlertTriangle className="w-4 h-4 flex-shrink-0 text-amber-400" />
                    <span>
                      <strong>LIVE MULTIPLAYER ACTIVE:</strong> Combat overrides are locked by server authority in public/invite rooms. Switch to <strong>SOLO BOTS</strong> on the title screen to use sandbox cheats.
                    </span>
                  </div>
                )}
                {/* Cheats Toggles */}
                <div>
                  <div className="text-[10px] text-emerald-400 font-bold uppercase tracking-wider mb-2 flex items-center space-x-1.5">
                    <Unlock className="w-3 h-3 text-emerald-400" />
                    <span>SIMULATION OVERRIDES</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {/* God Mode */}
                    <button
                      type="button"
                      onClick={() => onSetCheat('godMode', !cheats.godMode)}
                      className={`p-2.5 rounded border text-left flex items-center justify-between transition-colors cursor-pointer ${
                        cheats.godMode
                          ? 'bg-emerald-950/70 border-emerald-500 text-emerald-300 shadow-[0_0_12px_rgba(16,185,129,0.3)]'
                          : 'bg-slate-950/60 border-slate-800 text-slate-400 hover:border-slate-700'
                      }`}
                    >
                      <div className="flex items-center space-x-2">
                        <ShieldCheck className="w-4 h-4 text-emerald-400" />
                        <div>
                          <div className="text-xs font-bold text-white">GOD MODE (INVINCIBLE)</div>
                          <div className="text-[9px] text-slate-400">Lock HP at 100% · Immune to Sinking</div>
                        </div>
                      </div>
                      <span className="text-[10px] font-black">{cheats.godMode ? 'ON' : 'OFF'}</span>
                    </button>

                    {/* Bullet Spam */}
                    <button
                      type="button"
                      onClick={() => onSetCheat('infiniteAmmo', !cheats.infiniteAmmo)}
                      className={`p-2.5 rounded border text-left flex items-center justify-between transition-colors cursor-pointer ${
                        cheats.infiniteAmmo
                          ? 'bg-amber-950/70 border-amber-500 text-amber-300 shadow-[0_0_12px_rgba(245,158,11,0.3)]'
                          : 'bg-slate-950/60 border-slate-800 text-slate-400 hover:border-slate-700'
                      }`}
                    >
                      <div className="flex items-center space-x-2">
                        <Flame className="w-4 h-4 text-amber-400" />
                        <div>
                          <div className="text-xs font-bold text-white">RAPID FIRE SPAM</div>
                          <div className="text-[9px] text-slate-400">0.04s Weapon Cooldown · Machine Gun</div>
                        </div>
                      </div>
                      <span className="text-[10px] font-black">{cheats.infiniteAmmo ? 'ON' : 'OFF'}</span>
                    </button>

                    {/* Hyper Speed */}
                    <button
                      type="button"
                      onClick={() => onSetCheat('hyperSpeed', !cheats.hyperSpeed)}
                      className={`p-2.5 rounded border text-left flex items-center justify-between transition-colors cursor-pointer ${
                        cheats.hyperSpeed
                          ? 'bg-sky-950/70 border-sky-500 text-sky-300 shadow-[0_0_12px_rgba(56,189,248,0.3)]'
                          : 'bg-slate-950/60 border-slate-800 text-slate-400 hover:border-slate-700'
                      }`}
                    >
                      <div className="flex items-center space-x-2">
                        <FastForward className="w-4 h-4 text-sky-400" />
                        <div>
                          <div className="text-xs font-bold text-white">HYPER SPEED (2.5X)</div>
                          <div className="text-[9px] text-slate-400">Maximum Engine Velocity</div>
                        </div>
                      </div>
                      <span className="text-[10px] font-black">{cheats.hyperSpeed ? 'ON' : 'OFF'}</span>
                    </button>

                    {/* Infinite Sub Oxygen */}
                    <button
                      type="button"
                      onClick={() => onSetCheat('infiniteOxygen', !cheats.infiniteOxygen)}
                      className={`p-2.5 rounded border text-left flex items-center justify-between transition-colors cursor-pointer ${
                        cheats.infiniteOxygen
                          ? 'bg-cyan-950/70 border-cyan-500 text-cyan-300 shadow-[0_0_12px_rgba(6,182,212,0.3)]'
                          : 'bg-slate-950/60 border-slate-800 text-slate-400 hover:border-slate-700'
                      }`}
                    >
                      <div className="flex items-center space-x-2">
                        <InfinityIcon className="w-4 h-4 text-cyan-400" />
                        <div>
                          <div className="text-xs font-bold text-white">INFINITE SUB OXYGEN</div>
                          <div className="text-[9px] text-slate-400">Dive Submarines Indefinitely</div>
                        </div>
                      </div>
                      <span className="text-[10px] font-black">{cheats.infiniteOxygen ? 'ON' : 'OFF'}</span>
                    </button>
                  </div>
                </div>

                {/* Instant Actions */}
                <div>
                  <div className="text-[10px] text-emerald-400 font-bold uppercase tracking-wider mb-2">
                    INSTANT EXECUTIVES
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                    <button
                      type="button"
                      onClick={onInstaUpgrade}
                      className="p-2 bg-slate-950 border border-slate-800 hover:border-emerald-500 rounded text-center transition-colors font-bold text-slate-200 cursor-pointer"
                    >
                      <Award className="w-4 h-4 text-emerald-400 mx-auto mb-1" />
                      <span>UPGRADE TIER</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onAddXp(5000)}
                      className="p-2 bg-slate-950 border border-slate-800 hover:border-sky-500 rounded text-center transition-colors font-bold text-slate-200 cursor-pointer"
                    >
                      <Zap className="w-4 h-4 text-sky-400 mx-auto mb-1" />
                      <span>+5,000 XP</span>
                    </button>

                    <button
                      type="button"
                      onClick={onHealFull}
                      className="p-2 bg-slate-950 border border-slate-800 hover:border-teal-500 rounded text-center transition-colors font-bold text-slate-200 cursor-pointer"
                    >
                      <Wrench className="w-4 h-4 text-teal-400 mx-auto mb-1" />
                      <span>REPAIR 100%</span>
                    </button>

                    <button
                      type="button"
                      onClick={onNukeEnemies}
                      className="p-2 bg-rose-950/60 border border-rose-800 hover:border-rose-500 rounded text-center transition-colors font-bold text-rose-300 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4 text-rose-400 mx-auto mb-1" />
                      <span>NUKE ENEMIES</span>
                    </button>
                  </div>
                </div>

                {/* Direct Ship Morph Selector */}
                <div>
                  <div className="text-[10px] text-emerald-400 font-bold uppercase tracking-wider mb-2">
                    INSTANT VESSEL MORPH (ALL {shipList.length} SHIP CLASSES)
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 text-[11px]">
                    {shipList.map(ship => (
                      <button
                        key={ship.id}
                        type="button"
                        onClick={() => onSetClass(ship.id)}
                        className="p-2 bg-slate-950/80 border border-slate-800/90 hover:border-emerald-400 hover:text-white rounded text-left transition-colors flex items-center justify-between cursor-pointer"
                      >
                        <span className="truncate">{ship.name}</span>
                        <span className="text-[9px] px-1 py-0.5 rounded bg-slate-900 border border-slate-700 text-slate-400 font-bold">
                          T{ship.tier}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* TAB 2: Game Status, Hosting & Telemetry */}
            {activeTab === 'status' && (
              <div className="space-y-3.5 overflow-y-auto pr-1 flex-1 text-xs">
                {/* Status Metric Cards */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <div className="p-2.5 bg-slate-950 border border-slate-800 rounded">
                    <div className="text-[10px] text-slate-400 font-bold uppercase">GAME ENGINE</div>
                    <div className="text-sm font-black text-emerald-400 flex items-center space-x-1.5 mt-0.5">
                      <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                      <span>{isMultiplayer ? `LIVE WS · ${roomId}` : gameStatus.toUpperCase()}</span>
                    </div>
                    <div className="text-[10px] text-slate-500 mt-1">
                      {isMultiplayer ? `RTT Ping: ${pingMs}ms · ${fps} FPS` : `Framerate: ${fps} FPS`}
                    </div>
                  </div>

                  <div className="p-2.5 bg-slate-950 border border-slate-800 rounded">
                    <div className="text-[10px] text-slate-400 font-bold uppercase">TOTAL COMBATANTS</div>
                    <div className="text-sm font-black text-sky-400 flex items-center space-x-1.5 mt-0.5">
                      <Users className="w-3.5 h-3.5" />
                      <span>{totalPlayers} IN OCEAN</span>
                    </div>
                    <div className="text-[10px] text-slate-500 mt-1">
                      {humanCount} Human{humanCount === 1 ? '' : 's'} + {Math.max(0, totalPlayers - humanCount)} AI Bots
                    </div>
                  </div>

                  <div className="p-2.5 bg-slate-950 border border-slate-800 rounded">
                    <div className="text-[10px] text-slate-400 font-bold uppercase">TEAM BREAKDOWN</div>
                    <div className="text-sm font-black text-slate-200 mt-0.5 flex items-center space-x-2">
                      <span className="text-sky-400">BLUE: {blueFleetCount}</span>
                      <span className="text-rose-400">RED: {redFleetCount}</span>
                    </div>
                    <div className="text-[10px] text-slate-500 mt-1">Balanced 2-Fleet Split</div>
                  </div>

                  <div className="p-2.5 bg-slate-950 border border-slate-800 rounded">
                    <div className="text-[10px] text-slate-400 font-bold uppercase">WORLD ENTITIES</div>
                    <div className="text-sm font-black text-amber-400 mt-0.5">
                      {projectilesCount} AMMO · {cratesCount} CRATES
                    </div>
                    <div className="text-[10px] text-slate-500 mt-1">{oilRigsCount} Offshore Platforms</div>
                  </div>
                </div>

                {/* Hosting Locations & Access Addresses */}
                <div className="bg-slate-950 border border-sky-500/30 rounded-lg p-3 space-y-2.5">
                  <div className="flex items-center justify-between border-b border-slate-800 pb-1.5">
                    <div className="flex items-center space-x-2 text-sky-400 font-bold">
                      <Globe className="w-4 h-4" />
                      <span>GAME HOSTING LOCATIONS &amp; INVITE LINKS</span>
                    </div>
                    <span className="text-[10px] text-slate-500 font-mono">PORT 3000 / WS</span>
                  </div>

                  {/* 1. Shareable Room Invite Link */}
                  <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-1.5 p-2 bg-emerald-950/30 border border-emerald-500/40 rounded">
                    <div>
                      <div className="text-[10px] text-emerald-400 font-bold flex items-center space-x-1">
                        <CheckCircle2 className="w-3 h-3" />
                        <span>SHAREABLE INVITE URL (ROOM: {roomId})</span>
                      </div>
                      <div className="text-xs font-mono text-slate-200 break-all select-all">
                        {buildInviteUrl(resolvePublicShareOrigin(currentOrigin), roomId, true)}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => copyToClipboard(buildInviteUrl(resolvePublicShareOrigin(currentOrigin), roomId, true), 'url')}
                      className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-500 active:scale-95 text-slate-950 rounded font-bold text-[10px] flex items-center space-x-1 cursor-pointer flex-shrink-0"
                    >
                      {copiedUrl ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                      <span>{copiedUrl ? 'COPIED!' : 'COPY INVITE'}</span>
                    </button>
                  </div>

                  {/* 2. Cloud Run Public Hosted URL */}
                  <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-1.5 p-2 bg-slate-900/60 border border-slate-800 rounded">
                    <div>
                      <div className="text-[10px] text-sky-400 font-bold flex items-center space-x-1">
                        <Globe className="w-3 h-3" />
                        <span>SHARED CLOUD RUN WEB HOST (FREE PUBLIC PLAY)</span>
                      </div>
                      <div className="text-xs font-mono text-slate-400 break-all select-all">
                        {sharedWebUrl}
                      </div>
                    </div>
                    <div className="flex space-x-1.5 flex-shrink-0">
                      <button
                        type="button"
                        onClick={() => copyToClipboard(sharedWebUrl, 'url')}
                        className="px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded font-bold text-[10px] flex items-center space-x-1 cursor-pointer"
                      >
                        <Copy className="w-3 h-3" />
                        <span>COPY</span>
                      </button>
                    </div>
                  </div>

                  {/* 3. Local PC Access & Mobile LAN Wi-Fi */}
                  <div className="p-2 bg-slate-900/60 border border-slate-800 rounded space-y-1">
                    <div className="text-[10px] text-amber-400 font-bold flex items-center space-x-1">
                      <Smartphone className="w-3 h-3" />
                      <span>MOBILE CHROME ON SAME WI-FI ACCESS</span>
                    </div>
                    <p className="text-[11px] text-slate-400 leading-relaxed">
                      To play on your mobile phone via Chrome while running locally on PC:
                      Find your PC's IP address (e.g. run <code className="text-amber-300">ipconfig</code> or use our <code className="text-amber-300">launch_game.bat</code>), then open <code className="text-sky-300">http://&lt;PC-LOCAL-IP&gt;:3000</code> in Mobile Chrome.
                    </p>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 3: Real-Time Error Logs & Diagnostics */}
            {activeTab === 'logs' && (
              <div className="flex flex-col flex-1 min-h-0 space-y-2 text-xs">
                {/* Log Controls Bar */}
                <div className="flex items-center justify-between border-b border-slate-800 pb-2 flex-shrink-0">
                  <div className="flex items-center space-x-2">
                    <span className="text-[10px] text-slate-400 font-bold uppercase">FILTER:</span>
                    <button
                      type="button"
                      onClick={() => setLogFilter('all')}
                      className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                        logFilter === 'all' ? 'bg-slate-700 text-white' : 'bg-slate-950 text-slate-500'
                      }`}
                    >
                      ALL ({logs.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setLogFilter('error')}
                      className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                        logFilter === 'error' ? 'bg-rose-900 text-rose-200' : 'bg-slate-950 text-slate-500'
                      }`}
                    >
                      ERRORS ({errorCount})
                    </button>
                    <button
                      type="button"
                      onClick={() => setLogFilter('warn')}
                      className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                        logFilter === 'warn' ? 'bg-amber-900 text-amber-200' : 'bg-slate-950 text-slate-500'
                      }`}
                    >
                      WARNINGS ({warnCount})
                    </button>
                  </div>

                  <div className="flex items-center space-x-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        const logText = logs.map(l => `[${l.timestamp}] [${l.level.toUpperCase()}] [${l.source || 'Sys'}]: ${l.message}`).join('\n');
                        copyToClipboard(logText, 'logs');
                      }}
                      className="px-2.5 py-1 bg-slate-800 hover:bg-slate-700 rounded text-[10px] font-bold flex items-center space-x-1 cursor-pointer"
                    >
                      {copiedLogs ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                      <span>{copiedLogs ? 'LOGS COPIED!' : 'COPY LOGS'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => diagnosticsLogger.clearLogs()}
                      className="px-2 py-1 bg-slate-950 hover:bg-slate-800 border border-slate-800 text-slate-400 rounded text-[10px] font-bold cursor-pointer"
                    >
                      CLEAR
                    </button>
                  </div>
                </div>

                {/* Live Console Output Stream */}
                <div className="flex-1 bg-slate-950 border border-slate-800 rounded p-2.5 overflow-y-auto space-y-1.5 font-mono text-[11px] select-text">
                  {filteredLogs.length === 0 ? (
                    <div className="text-slate-600 text-center py-6 flex flex-col items-center">
                      <CheckCircle2 className="w-6 h-6 text-emerald-500/40 mb-1" />
                      <span>NO ERRORS DETECTED. SIMULATION STABLE AT 60 FPS.</span>
                    </div>
                  ) : (
                    filteredLogs.map(l => (
                      <div
                        key={l.id}
                        className={`p-1.5 rounded flex items-start space-x-2 border ${
                          l.level === 'error'
                            ? 'bg-rose-950/40 border-rose-900/60 text-rose-300'
                            : l.level === 'warn'
                            ? 'bg-amber-950/40 border-amber-900/60 text-amber-300'
                            : 'bg-slate-900/40 border-slate-800 text-slate-300'
                        }`}
                      >
                        <span className="text-slate-500 text-[10px] flex-shrink-0 mt-0.5">
                          {l.timestamp}
                        </span>
                        <span
                          className={`text-[9px] px-1 py-0.2 rounded font-black flex-shrink-0 mt-0.5 ${
                            l.level === 'error'
                              ? 'bg-rose-500 text-slate-950'
                              : l.level === 'warn'
                              ? 'bg-amber-500 text-slate-950'
                              : 'bg-slate-800 text-slate-300'
                          }`}
                        >
                          {l.level.toUpperCase()}
                        </span>
                        {l.source && (
                          <span className="text-[10px] text-slate-400 font-bold flex-shrink-0">
                            [{l.source}]
                          </span>
                        )}
                        <span className="break-all">{l.message}</span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
