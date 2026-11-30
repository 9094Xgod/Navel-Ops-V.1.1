import React from 'react';
import { Anchor, Award, Crosshair, Navigation, RotateCcw, ShieldAlert, Timer } from 'lucide-react';
import { GameStats } from '../game/types';
import { getRankTitle } from '../game/rules';

interface GameOverModalProps {
  stats: GameStats;
  killedBy?: string;
  onRestart: () => void;
  onReturnTitle: () => void;
}

export const GameOverModal: React.FC<GameOverModalProps> = ({
  stats,
  killedBy,
  onRestart,
  onReturnTitle,
}) => {
  const rank = getRankTitle(stats.score);
  const minutes = Math.floor(stats.timeSurvivedSeconds / 60);
  const seconds = stats.timeSurvivedSeconds % 60;
  const timeFormatted = `${minutes}m ${seconds.toString().padStart(2, '0')}s`;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/85 select-none font-mono">
      <div className="w-full max-w-lg bg-slate-900 border border-red-500/50 rounded-lg shadow-2xl p-6 text-center">
        {/* Emblem */}
        <div className="inline-flex p-3 bg-red-950/60 border border-red-500/40 rounded-full text-red-400 mb-3">
          <ShieldAlert className="w-8 h-8" />
        </div>

        <div className="text-xs font-bold text-red-400 uppercase tracking-widest mb-1">
          {killedBy ? `SUNK BY ${killedBy.toUpperCase()} · ACTION REPORT` : 'HULL LOST AT SEA · ACTION REPORT'}
        </div>
        <h2 className="text-3xl font-black text-white tracking-tight uppercase mb-4">
          VESSEL SUNK
        </h2>

        {/* Score & Rank Hero */}
        <div className="bg-slate-950/80 border border-slate-800 rounded p-4 mb-4">
          <div className="text-[11px] text-slate-400 uppercase tracking-wider mb-0.5">
            COMBAT SCORE & COMMISSION
          </div>
          <div className="text-4xl font-black text-sky-400 tabular-nums">
            {stats.score.toLocaleString()}
          </div>
          <div className="text-sm font-bold text-amber-400 mt-1 flex items-center justify-center space-x-1.5">
            <Award className="w-4 h-4" />
            <span>{rank}</span>
          </div>
        </div>

        {/* Metrics Grid */}
        <div className="grid grid-cols-2 gap-2 text-left text-xs mb-6">
          <div className="bg-slate-950/60 p-2.5 rounded border border-slate-800/80">
            <div className="text-[10px] text-slate-400 uppercase flex items-center space-x-1">
              <Crosshair className="w-3 h-3 text-red-400" />
              <span>SHIPS SUNK</span>
            </div>
            <div className="text-lg font-bold text-white tabular-nums mt-0.5">
              {stats.kills}
            </div>
          </div>

          <div className="bg-slate-950/60 p-2.5 rounded border border-slate-800/80">
            <div className="text-[10px] text-slate-400 uppercase flex items-center space-x-1">
              <Timer className="w-3 h-3 text-sky-400" />
              <span>TIME SURVIVED</span>
            </div>
            <div className="text-lg font-bold text-white tabular-nums mt-0.5">
              {timeFormatted}
            </div>
          </div>

          <div className="bg-slate-950/60 p-2.5 rounded border border-slate-800/80">
            <div className="text-[10px] text-slate-400 uppercase flex items-center space-x-1">
              <Anchor className="w-3 h-3 text-emerald-400" />
              <span>CRATES SALVAGED</span>
            </div>
            <div className="text-lg font-bold text-white tabular-nums mt-0.5">
              {stats.cratesCollected}
            </div>
          </div>

          <div className="bg-slate-950/60 p-2.5 rounded border border-slate-800/80">
            <div className="text-[10px] text-slate-400 uppercase flex items-center space-x-1">
              <Navigation className="w-3 h-3 text-amber-400" />
              <span>DISTANCE</span>
            </div>
            <div className="text-lg font-bold text-white tabular-nums mt-0.5">
              {Math.round(stats.distanceTraveled / 100)} KM
            </div>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex flex-col space-y-2">
          <button
            type="button"
            data-start="true"
            onClick={onRestart}
            className="w-full py-3 bg-sky-500 hover:bg-sky-400 active:scale-95 text-slate-950 font-black text-sm uppercase tracking-widest rounded transition-all cursor-pointer shadow-[0_0_20px_rgba(56,189,248,0.4)]"
          >
            DEPLOY NEW VESSEL (RETRY)
          </button>
          <button
            type="button"
            onClick={onReturnTitle}
            className="w-full py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs uppercase tracking-wider rounded transition-colors cursor-pointer"
          >
            RETURN TO HEADQUARTERS
          </button>
        </div>
      </div>
    </div>
  );
};
