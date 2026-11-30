import React, { useState } from 'react';
import { Shield, Target, Waves, X, Zap } from 'lucide-react';
import { SHIP_CLASSES } from '../game/ships';
import { ShipClassDef, ShipClassId } from '../game/types';

interface ClassTreeModalProps {
  currentClassId?: ShipClassId;
  onClose: () => void;
}

export const ClassTreeModal: React.FC<ClassTreeModalProps> = ({ currentClassId, onClose }) => {
  const [selectedClass, setSelectedClass] = useState<ShipClassDef>(
    currentClassId && SHIP_CLASSES[currentClassId] ? SHIP_CLASSES[currentClassId] : SHIP_CLASSES.patrol_boat
  );

  const tiers = [1, 2, 3, 4, 5, 6, 7, 8];
  const classesByTier = tiers.map(t =>
    Object.values(SHIP_CLASSES).filter(cls => cls.tier === t)
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/85 select-none font-mono">
      <div className="relative w-full max-w-4xl bg-slate-900 border border-sky-500/40 rounded-lg shadow-2xl p-6 flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-800 pb-3 mb-4">
          <div>
            <div className="text-xs text-sky-400 font-bold uppercase tracking-wider">
              FLEET CLASSIFICATION & ARSENAL
            </div>
            <h2 className="text-xl font-black text-white uppercase tracking-tight">
              Naval Tech Tree (T1 - T8)
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 transition-colors cursor-pointer"
            aria-label="Close tech tree"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Two-column layout: Tech Tree tiers on left, Ship dossier on right */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 overflow-y-auto pr-1">
          {/* Tree column */}
          <div className="md:col-span-2 space-y-4">
            {tiers.map((tierNum, idx) => {
              const tierClasses = classesByTier[idx];
              return (
                <div key={tierNum} className="border border-slate-800/80 rounded p-2.5 bg-slate-950/50">
                  <div className="text-[10px] font-bold text-sky-400 tracking-wider uppercase mb-1.5 flex items-center justify-between">
                    <span>
                      TIER {tierNum}{' '}
                      {tierNum === 8
                        ? '· APEX DOOMSDAY UNITS'
                        : tierNum === 7
                        ? '· SUPREMACY CAPITAL UNITS'
                        : tierNum === 6
                        ? '· FLEET CAPITAL UNITS'
                        : ''}
                    </span>
                    {tierNum >= 4 && <span className="text-[9px] text-amber-400 font-normal">🚀 Guided Missiles Available</span>}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {tierClasses.map(cls => {
                      const isSelected = selectedClass.id === cls.id;
                      const isCurrent = cls.id === currentClassId;
                      return (
                        <button
                          key={cls.id}
                          type="button"
                          onClick={() => setSelectedClass(cls)}
                          className={`px-3 py-1.5 rounded text-xs font-bold tracking-wide transition-all border cursor-pointer relative flex items-center space-x-1.5 ${
                            isSelected
                              ? 'bg-sky-500 text-slate-950 border-sky-400 shadow-[0_0_10px_rgba(56,189,248,0.5)]'
                              : isCurrent
                              ? 'bg-sky-950 border-sky-500 text-sky-300'
                              : 'bg-slate-800/80 text-slate-300 border-slate-700/60 hover:bg-slate-700 hover:text-white'
                          }`}
                        >
                          <span>
                            {cls.id === 'ford_carrier'
                              ? 'USS Gerald R. Ford'
                              : cls.name.replace(/\s*\([^)]*\)/g, '')}
                          </span>
                          {isCurrent && (
                            <span className="text-[9px] px-1 py-0.2 rounded bg-sky-400 text-slate-950 font-black">
                              YOU
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Ship Dossier Inspector */}
          <div className="bg-slate-950 border border-slate-800 rounded-lg p-4 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between text-xs text-slate-400 mb-1">
                <span>TIER {selectedClass.tier}</span>
                <span className="text-sky-400 font-bold uppercase">{selectedClass.category}</span>
              </div>
              <h3 className="text-lg font-black text-white uppercase leading-snug mb-2">
                {selectedClass.name}
              </h3>
              <p className="text-xs text-slate-400 leading-relaxed mb-4">
                {selectedClass.description}
              </p>

              {/* Specs */}
              <div className="space-y-2 text-xs border-t border-slate-800 pt-3">
                <div className="flex items-center justify-between text-slate-300">
                  <span className="flex items-center space-x-1.5 text-slate-400">
                    <Shield className="w-3.5 h-3.5 text-emerald-400" />
                    <span>HULL HEALTH:</span>
                  </span>
                  <span className="font-bold text-white tabular-nums">{selectedClass.maxHp} HP</span>
                </div>

                <div className="flex items-center justify-between text-slate-300">
                  <span className="flex items-center space-x-1.5 text-slate-400">
                    <Waves className="w-3.5 h-3.5 text-sky-400" />
                    <span>TOP SPEED:</span>
                  </span>
                  <span className="font-bold text-white tabular-nums">{selectedClass.topSpeedKnots} KTS</span>
                </div>

                <div className="flex items-center justify-between text-slate-300">
                  <span className="flex items-center space-x-1.5 text-slate-400">
                    <Target className="w-3.5 h-3.5 text-amber-400" />
                    <span>ARMOR BELT:</span>
                  </span>
                  <span className="font-bold text-white tabular-nums">{Math.round(selectedClass.armor * 100)}%</span>
                </div>

                <div className="flex items-center justify-between text-slate-300">
                  <span className="flex items-center space-x-1.5 text-slate-400">
                    <Zap className="w-3.5 h-3.5 text-purple-400" />
                    <span>UNLOCK XP:</span>
                  </span>
                  <span className="font-bold text-sky-400 tabular-nums">{selectedClass.unlockedAtXp} XP</span>
                </div>
              </div>

              {/* Armament breakdown */}
              <div className="mt-4 border-t border-slate-800 pt-3">
                <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-2">
                  INSTALLED BATTERIES & TUBES
                </div>
                <div className="space-y-1.5 text-[11px]">
                  {selectedClass.airWing && (
                    <div className="flex items-center justify-between text-sky-200 bg-sky-950/50 border border-sky-800/40 px-2 py-1 rounded">
                      <span>Air Wing Complement:</span>
                      <span className="text-sky-300 font-bold">
                        {selectedClass.airWing.helicopters}x Heli · {selectedClass.airWing.jets}x Jet
                      </span>
                    </div>
                  )}
                  {selectedClass.decoyCapacity && (
                    <div className="flex items-center justify-between text-cyan-200 bg-cyan-950/50 border border-cyan-800/40 px-2 py-1 rounded">
                      <span>Torpedo Decoys:</span>
                      <span className="text-cyan-300 font-bold">
                        {selectedClass.decoyCapacity}x ({selectedClass.decoyReloadInterval}s/ea)
                      </span>
                    </div>
                  )}
                  {selectedClass.turrets.map((t, idx) => {
                    const turretLabel =
                      t.label
                        ? t.label
                        : t.type === 'aa_missile'
                        ? 'AA SAM'
                        : t.type === 'ciws'
                        ? 'CIWS'
                        : t.type === 'nuclear_torpedo'
                        ? 'Nuclear Torpedo'
                        : t.type.replace('_', ' ');
                    return (
                      <div key={idx} className="flex items-center justify-between text-slate-300 bg-slate-900/80 px-2 py-1 rounded">
                        <span className={t.label || t.type === 'aa_missile' || t.type === 'ciws' || t.type === 'nuclear_torpedo' ? '' : 'capitalize'}>
                          {turretLabel}:
                        </span>
                        <span className="text-sky-300 font-bold">
                          {t.barrels}x {t.caliberMm}mm ({t.damage} DMG)
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
