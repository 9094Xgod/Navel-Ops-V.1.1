import React, { useEffect } from 'react';
import { Anchor, Crosshair, Flame, LifeBuoy, Shield, Target, Waves, Zap } from 'lucide-react';
import { ShipClassDef, ShipClassId } from '../game/types';

interface UpgradeModalProps {
  currentDef?: ShipClassDef;
  eligibleClasses: ShipClassDef[];
  onSelectUpgrade: (id: ShipClassId) => void;
  onDismiss: () => void;
}

export const UpgradeModal: React.FC<UpgradeModalProps> = ({
  currentDef,
  eligibleClasses,
  onSelectUpgrade,
  onDismiss,
}) => {
  // Display 2 or 3 ship options depending on how many vessels exist in the next tier
  const options = eligibleClasses.slice(0, 3);
  const hasThreeOptions = options.length >= 3;

  // Keyboard shortcut listener for [1], [2], [3], and [Escape]
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === '1' && options[0]) {
        e.preventDefault();
        onSelectUpgrade(options[0].id);
      } else if (e.key === '2' && options[1]) {
        e.preventDefault();
        onSelectUpgrade(options[1].id);
      } else if (e.key === '3' && options[2]) {
        e.preventDefault();
        onSelectUpgrade(options[2].id);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        onDismiss();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [options, onSelectUpgrade, onDismiss]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/80 backdrop-blur-sm select-none font-mono">
      <div
        data-testid="upgrade-modal"
        className={`relative w-full ${
          hasThreeOptions ? 'max-w-5xl' : 'max-w-3xl'
        } max-h-[92vh] overflow-y-auto bg-slate-900 border border-sky-500/60 rounded-xl shadow-[0_0_50px_rgba(14,165,233,0.3)] p-4 sm:p-6`}
      >
        {/* Header Section */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-800 pb-3 sm:pb-4 mb-4 sm:mb-5">
          <div>
            <div className="flex items-center space-x-2 text-[11px] sm:text-xs font-black tracking-widest text-sky-400 uppercase">
              <span className="w-2 h-2 rounded-full bg-sky-400 animate-ping" />
              <span>DRYDOCK REFIT AVAILABLE · TIER ADVANCEMENT</span>
            </div>
            <h2 className="text-lg sm:text-2xl font-black text-white uppercase tracking-tight mt-0.5 flex items-center space-x-2">
              <span>Choose Your Next Fleet Vessel</span>
            </h2>
            {currentDef && (
              <p className="text-xs text-slate-400 mt-1">
                Currently commanding:{' '}
                <span className="text-sky-300 font-bold">
                  Tier {currentDef.tier} · {currentDef.name}
                </span>{' '}
                · Select an upgrade path below
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onDismiss}
            className="shrink-0 text-xs text-slate-400 hover:text-white px-3 py-1.5 rounded bg-slate-800 hover:bg-slate-700 border border-slate-700 transition-colors cursor-pointer"
          >
            HOLD REFIT [ESC]
          </button>
        </div>

        {/* Dynamic 2-Ship or 3-Ship Upgrade Grid */}
        <div
          data-testid="upgrade-options-grid"
          className={`grid grid-cols-1 gap-4 sm:gap-5 ${
            hasThreeOptions ? 'sm:grid-cols-3' : 'sm:grid-cols-2'
          }`}
        >
          {options.map((cls, idx) => {
            const hotkey = String(idx + 1);
            const hasMissiles = cls.turrets.some(t => t.type === 'missile_cell');
            const hasTorpedoes = cls.turrets.some(t => t.type === 'torpedo_tube');
            const hasNukeTorp = cls.turrets.some(t => t.type === 'nuclear_torpedo');

            const cardBorder =
              idx === 0
                ? 'border-sky-500/50 hover:border-sky-400'
                : idx === 1
                ? 'border-cyan-500/50 hover:border-cyan-400'
                : 'border-emerald-500/50 hover:border-emerald-400';

            const btnStyle =
              idx === 0
                ? 'bg-sky-500 hover:bg-sky-400 text-slate-950 shadow-[0_0_15px_rgba(56,189,248,0.4)]'
                : idx === 1
                ? 'bg-cyan-500 hover:bg-cyan-400 text-slate-950 shadow-[0_0_15px_rgba(6,182,212,0.4)]'
                : 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 shadow-[0_0_15px_rgba(16,185,129,0.4)]';

            return (
              <div
                key={cls.id}
                data-testid={`upgrade-option-${cls.id}`}
                className={`relative bg-slate-950/90 border rounded-lg p-4 sm:p-5 transition-all flex flex-col justify-between group hover:shadow-[0_0_25px_rgba(56,189,248,0.25)] ${cardBorder}`}
              >
                {/* Hotkey Badge in Corner */}
                <div className="absolute -top-3 left-4 flex items-center space-x-1.5 px-2.5 py-0.5 rounded-full bg-slate-900 border border-sky-400 text-sky-300 text-[11px] font-black shadow-md">
                  <span>PRESS [{hotkey}]</span>
                </div>

                <div>
                  {/* Title & Tier Header */}
                  <div className="flex items-start justify-between gap-2 mb-2 mt-1">
                    <div>
                      <span className="text-[10px] text-slate-400 uppercase tracking-widest font-bold">
                        OPTION {hotkey}
                      </span>
                      <h3 className="font-black text-white text-sm sm:text-base group-hover:text-sky-300 leading-snug">
                        {cls.name}
                      </h3>
                    </div>
                    <span className="shrink-0 text-[11px] px-2 py-0.5 rounded bg-sky-950 text-sky-300 font-black border border-sky-600/50">
                      TIER {cls.tier}
                    </span>
                  </div>

                  {/* Special Features Badges */}
                  <div className="flex flex-wrap gap-1.5 mb-3">
                    {hasMissiles && (
                      <span className="text-[10px] px-2 py-0.5 rounded bg-amber-950/80 text-amber-300 font-bold border border-amber-600/60 flex items-center space-x-1">
                        <Flame className="w-3 h-3 text-amber-400" />
                        <span>GUIDED MISSILES</span>
                      </span>
                    )}
                    {hasNukeTorp && (
                      <span className="text-[10px] px-2 py-0.5 rounded bg-emerald-950/80 text-emerald-300 font-bold border border-emerald-500/60 flex items-center space-x-1">
                        <Zap className="w-3 h-3 text-emerald-400" />
                        <span>NUCLEAR TORPEDO</span>
                      </span>
                    )}
                    {cls.canDive && (
                      <span className="text-[10px] px-2 py-0.5 rounded bg-cyan-950/80 text-cyan-300 font-bold border border-cyan-600/60 flex items-center space-x-1">
                        <LifeBuoy className="w-3 h-3 text-cyan-400" />
                        <span>SUBMERSIBLE DIVE</span>
                      </span>
                    )}
                    {hasTorpedoes && (
                      <span className="text-[10px] px-2 py-0.5 rounded bg-blue-950/80 text-blue-300 font-bold border border-blue-600/60 flex items-center space-x-1">
                        <Crosshair className="w-3 h-3 text-blue-400" />
                        <span>TORPEDO SALVO</span>
                      </span>
                    )}
                    {cls.category === 'carrier' && (
                      <span className="text-[10px] px-2 py-0.5 rounded bg-yellow-950/80 text-yellow-300 font-bold border border-yellow-600/60 flex items-center space-x-1">
                        <Zap className="w-3 h-3 text-yellow-400" />
                        <span>AIR WING STRIKES</span>
                      </span>
                    )}
                  </div>

                  {/* Description */}
                  <p className="text-xs text-slate-400 mb-4 leading-relaxed min-h-[48px]">
                    {cls.description}
                  </p>

                  {/* Ship Specification Bars */}
                  <div className="grid grid-cols-2 gap-2 text-[11px] mb-4 bg-slate-900/80 p-2.5 rounded border border-slate-800">
                    <div className="flex items-center space-x-1.5 text-slate-300">
                      <Shield className="w-3.5 h-3.5 text-emerald-400 flex-shrink-0" />
                      <span>HULL: <strong className="text-white tabular-nums">{cls.maxHp}</strong></span>
                    </div>
                    <div className="flex items-center space-x-1.5 text-slate-300">
                      <Waves className="w-3.5 h-3.5 text-sky-400 flex-shrink-0" />
                      <span>SPEED: <strong className="text-white tabular-nums">{cls.topSpeedKnots} KTS</strong></span>
                    </div>
                    <div className="flex items-center space-x-1.5 text-slate-300">
                      <Target className="w-3.5 h-3.5 text-amber-400 flex-shrink-0" />
                      <span>ARMOR: <strong className="text-white tabular-nums">{Math.round(cls.armor * 100)}%</strong></span>
                    </div>
                    <div className="flex items-center space-x-1.5 text-slate-300">
                      <Anchor className="w-3.5 h-3.5 text-purple-400 flex-shrink-0" />
                      <span>BATTERIES: <strong className="text-white tabular-nums">{cls.turrets.length}</strong></span>
                    </div>
                  </div>
                </div>

                {/* Primary Action Button */}
                <button
                  type="button"
                  onClick={() => onSelectUpgrade(cls.id)}
                  className={`w-full min-h-[44px] py-2.5 active:scale-[0.98] font-black text-xs uppercase tracking-wider rounded-lg transition-all cursor-pointer flex items-center justify-center space-x-2 ${btnStyle}`}
                >
                  <span>SELECT OPTION [{hotkey}]</span>
                </button>
              </div>
            );
          })}
        </div>

        {/* Footer Hint */}
        <div className="mt-4 text-center text-[11px] text-slate-500">
          Tip: Press key{' '}
          <kbd className="px-1.5 py-0.5 bg-slate-800 border border-slate-700 rounded text-slate-300 font-bold">[1]</kbd>
          {hasThreeOptions ? ', ' : ' or '}
          <kbd className="px-1.5 py-0.5 bg-slate-800 border border-slate-700 rounded text-slate-300 font-bold">[2]</kbd>
          {hasThreeOptions && (
            <>
              {' '}or{' '}
              <kbd className="px-1.5 py-0.5 bg-slate-800 border border-slate-700 rounded text-slate-300 font-bold">[3]</kbd>
            </>
          )}{' '}
          on your keyboard to instantly select a vessel.
        </div>
      </div>
    </div>
  );
};
