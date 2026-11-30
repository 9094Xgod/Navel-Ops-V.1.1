import React, { useEffect, useRef, useState } from 'react';
import {
  Crosshair,
  Flame,
  LifeBuoy,
  Rocket,
  Shield,
  Target,
  Wind,
  Zap,
} from 'lucide-react';
import { ShipClassDef, ShipEntity, ThrottleSetting } from '../game/types';
import { shipHasNuclearTorpedo } from '../game/rules';

interface MobileControlsProps {
  player: ShipEntity;
  playerDef: ShipClassDef;
  onSetRudder: (angle: number) => void;
  onSetThrottle: (t: ThrottleSetting) => void;
  onFireMainStart: () => void;
  onFireMainEnd: () => void;
  onFireTorpedo: () => void;
  onFireSingleTorpedo?: () => void;
  onLaunchNuclearTorpedo?: () => void;
  onLaunchMissiles: (launcherIndex?: number) => void;
  onToggleDive: () => void;
  onDeploySmoke: () => void;
  onLaunchDecoy?: () => void;
  onSelectStrikeTarget?: () => void;
  onOpenUpgradeModal?: () => void;
  upgradeAvailable?: boolean;
}

export const MobileControls: React.FC<MobileControlsProps> = ({
  player,
  playerDef,
  onSetRudder,
  onSetThrottle,
  onFireMainStart,
  onFireMainEnd,
  onFireTorpedo,
  onFireSingleTorpedo,
  onLaunchNuclearTorpedo,
  onLaunchMissiles,
  onToggleDive,
  onDeploySmoke,
  onLaunchDecoy,
  onSelectStrikeTarget,
  onOpenUpgradeModal,
  upgradeAvailable = false,
}) => {
  const joystickRef = useRef<HTMLDivElement | null>(null);
  const [joystickActive, setJoystickActive] = useState<boolean>(false);
  const [knobPos, setKnobPos] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const touchIdRef = useRef<number | null>(null);
  const onSetRudderRef = useRef(onSetRudder);
  onSetRudderRef.current = onSetRudder;

  useEffect(() => {
    return () => {
      onSetRudderRef.current(0);
    };
  }, []);

  // Weapon readiness
  const missileTurrets = playerDef.turrets
    .map((t, idx) => ({ def: t, idx, state: player.turretStates[idx] }))
    .filter(item => item.def.type === 'missile_cell');
  const missileTurret = missileTurrets[0]?.def;
  const missileState = missileTurrets[0]?.state ?? null;
  const missileCapacity = playerDef.missileCapacity;
  const missileAmmo = missileCapacity !== undefined ? (player.missileAmmo ?? missileCapacity) : undefined;
  const anyMissileCellReady = missileTurrets.some(m => !m.state || m.state.cooldownTimer <= 0);
  const isMissileReady =
    missileCapacity !== undefined
      ? (missileAmmo ?? 0) > 0 && (!missileState || missileState.cooldownTimer <= 0)
      : anyMissileCellReady;
  const minMissileCellCooldown = missileTurrets.reduce(
    (min, m) => Math.min(min, m.state ? m.state.cooldownTimer : 0),
    missileTurrets.length > 0 ? Infinity : 0
  );
  const missileCooldown = Math.ceil(minMissileCellCooldown);
  const missileReloadProgress =
    missileCapacity !== undefined && missileAmmo !== undefined
      ? missileAmmo < missileCapacity && playerDef.missileReloadInterval
        ? Math.min(1, (player.missileReloadTimer ?? 0) / playerDef.missileReloadInterval)
        : 1
      : missileTurret
      ? anyMissileCellReady
        ? 1
        : Math.max(0, 1 - minMissileCellCooldown / missileTurret.reloadTime)
      : 1;

  const torpTurrets = playerDef.turrets.filter(t => t.type === 'torpedo_tube');
  const torpTurret = torpTurrets[0];
  const hasNukeTorp = shipHasNuclearTorpedo(playerDef);
  const nukeTorpIdx = playerDef.turrets.findIndex(t => t.type === 'nuclear_torpedo');
  const nukeTorpDef = nukeTorpIdx >= 0 ? playerDef.turrets[nukeTorpIdx] : null;
  const nukeTorpState = nukeTorpIdx >= 0 ? player.turretStates[nukeTorpIdx] : null;
  const nukeCooldown = nukeTorpState ? Math.ceil(nukeTorpState.cooldownTimer) : 0;
  const nukeProgress =
    nukeTorpDef && nukeTorpState ? Math.max(0, Math.min(1, 1 - nukeTorpState.cooldownTimer / nukeTorpDef.reloadTime)) : 1;

  const hasMissiles = !!missileTurret;
  const hasSmoke = playerDef.hasSmoke;
  const canDive = playerDef.canDive;
  const hasDecoy = !!playerDef.hasDecoy;
  const decoyCapacity = playerDef.decoyCapacity;
  const decoyAmmo = decoyCapacity !== undefined ? (player.decoyAmmo ?? decoyCapacity) : undefined;
  const hasAirWing = !!playerDef.airWing;

  // Joystick touch handlers
  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (touchIdRef.current !== null) return;
    const touch = e.changedTouches[0];
    touchIdRef.current = touch.identifier;
    setJoystickActive(true);
    updateJoystick(touch.clientX, touch.clientY);
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    e.preventDefault();
    for (let i = 0; i < e.changedTouches.length; i++) {
      const touch = e.changedTouches[i];
      if (touch.identifier === touchIdRef.current) {
        updateJoystick(touch.clientX, touch.clientY);
        break;
      }
    }
  };

  const handleTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    e.preventDefault();
    for (let i = 0; i < e.changedTouches.length; i++) {
      const touch = e.changedTouches[i];
      if (touch.identifier === touchIdRef.current) {
        touchIdRef.current = null;
        setJoystickActive(false);
        setKnobPos({ x: 0, y: 0 });
        onSetRudder(0);
        // Do not force stop throttle immediately to allow steady cruising
        break;
      }
    }
  };

  const updateJoystick = (clientX: number, clientY: number) => {
    if (!joystickRef.current) return;
    const rect = joystickRef.current.getBoundingClientRect();
    const centerX = rect.left + rect.width / 2;
    const centerY = rect.top + rect.height / 2;

    const maxRadius = rect.width / 2;
    const dx = clientX - centerX;
    const dy = clientY - centerY;
    const distance = Math.hypot(dx, dy);

    const clampedDist = Math.min(maxRadius, distance);
    const angle = Math.atan2(dy, dx);

    const knobX = Math.cos(angle) * clampedDist;
    const knobY = Math.sin(angle) * clampedDist;
    setKnobPos({ x: knobX, y: knobY });

    // Normalize to [-1, 1]
    const normX = knobX / maxRadius; // Rudder (turn left/right)
    const normY = knobY / maxRadius; // Throttle (forward/reverse)

    // Wide steering deadzone (0.26) so pushing forward does not accidentally steer left/right
    const deadzone = 0.26;
    if (Math.abs(normX) > deadzone) {
      const scaled = (Math.abs(normX) - deadzone) / (1 - deadzone);
      onSetRudder(Math.sign(normX) * scaled);
    } else {
      onSetRudder(0);
    }

    // Set throttle based on vertical drag
    if (normY < -0.7) {
      onSetThrottle(4); // Flank Speed
    } else if (normY < -0.3) {
      onSetThrottle(3); // Full Ahead
    } else if (normY < -0.1) {
      onSetThrottle(2); // Half Ahead
    } else if (normY > 0.45) {
      onSetThrottle(-1); // Reverse / Astern
    } else if (Math.abs(normY) <= 0.1) {
      onSetThrottle(0); // Stop
    }
  };

  return (
    <div className="fixed inset-0 pointer-events-none select-none z-35 flex flex-col justify-between font-mono">
      {/* Mobile Top Refit Banner (When Upgrade is Ready) */}
      {upgradeAvailable && onOpenUpgradeModal && (
        <div className="pointer-events-auto flex justify-center pt-2 px-4">
          <button
            type="button"
            onClick={onOpenUpgradeModal}
            className="w-full max-w-sm py-2 px-3 bg-gradient-to-r from-amber-500 via-sky-400 to-amber-500 hover:from-amber-400 hover:to-sky-300 active:scale-95 text-slate-950 font-black text-xs rounded-lg tracking-wider animate-pulse shadow-[0_0_20px_rgba(245,158,11,0.6)] cursor-pointer flex items-center justify-center space-x-2 border border-amber-300"
          >
            <Zap className="w-4 h-4 fill-slate-950 text-slate-950" />
            <span>DRYDOCK UPGRADE READY · TAP TO SELECT VESSEL</span>
          </button>
        </div>
      )}

      <div className="mt-auto flex items-end justify-between w-full p-3 sm:p-4 pb-4 sm:pb-5 safe-p-bottom safe-p-left safe-p-right">
        {/* Left Side: Virtual Analog Steering & Throttle Joystick */}
        <div className="pointer-events-auto flex flex-col items-center select-none touch-none">
          <div className="text-[10px] text-sky-400 font-bold tracking-widest uppercase mb-1 drop-shadow">
            STEERING & ENGINE
          </div>

          <div
            ref={joystickRef}
            onTouchStart={handleTouchStart}
            onTouchMove={handleTouchMove}
            onTouchEnd={handleTouchEnd}
            onTouchCancel={handleTouchEnd}
            className={`relative w-32 h-32 sm:w-36 sm:h-36 rounded-full border-2 transition-all flex items-center justify-center select-none ${
              joystickActive
                ? 'bg-sky-950/70 border-sky-400 shadow-[0_0_25px_rgba(56,189,248,0.5)]'
                : 'bg-slate-950/60 border-slate-700/80'
            }`}
          >
            {/* Cardinal Markers */}
            <span className="absolute top-1 text-[9px] text-slate-500 font-bold">FLANK</span>
            <span className="absolute bottom-1 text-[9px] text-slate-500 font-bold">REV</span>
            <span className="absolute left-1.5 text-[9px] text-slate-500 font-bold">PORT</span>
            <span className="absolute right-1.5 text-[9px] text-slate-500 font-bold">STBD</span>

            {/* Inner Ring */}
            <div className="absolute w-14 h-14 rounded-full border border-sky-500/20" />

            {/* Joystick Movable Knob */}
            <div
              className={`w-12 h-12 rounded-full border-2 flex items-center justify-center transition-transform pointer-events-none select-none ${
                joystickActive
                  ? 'bg-sky-500 border-white text-slate-950 shadow-[0_0_15px_#38bdf8]'
                  : 'bg-slate-800 border-slate-500 text-slate-300'
              }`}
              style={{
                transform: `translate(${knobPos.x}px, ${knobPos.y}px)`,
              }}
            >
              <div className="w-2.5 h-2.5 rounded-full bg-slate-950/40" />
            </div>
          </div>

          {/* Quick Engine Stop / Full Buttons */}
          <div className="flex space-x-1.5 mt-2">
            <button
              type="button"
              onClick={() => onSetThrottle(0)}
              className="min-h-[36px] min-w-[52px] px-2.5 py-1 bg-slate-900/90 active:bg-red-600 border border-slate-700 rounded text-[10px] font-bold text-slate-300"
            >
              STOP
            </button>
            <button
              type="button"
              onClick={() => onSetThrottle(3)}
              className="min-h-[36px] min-w-[52px] px-2.5 py-1 bg-slate-900/90 active:bg-sky-500 border border-slate-700 rounded text-[10px] font-bold text-sky-400"
            >
              FULL
            </button>
          </div>
        </div>

        {/* Right Side: Touch Weapon & Tactical Buttons */}
        <div className="pointer-events-auto flex flex-col items-end space-y-2.5 select-none touch-none">
          {/* Tactical Tools Bar (Sub Dive & Smoke) */}
          <div className="flex items-center space-x-2">
            {canDive && (
              <button
                type="button"
                onClick={onToggleDive}
                className={`p-2.5 rounded-full border shadow-lg flex items-center justify-center active:scale-95 transition-all ${
                  player.isSubmerged
                    ? 'bg-cyan-500 text-slate-950 border-cyan-300 shadow-[0_0_12px_#06b6d4]'
                    : 'bg-slate-900/90 text-cyan-400 border-cyan-800'
                }`}
                title="Toggle Submarine Dive"
              >
                <LifeBuoy className="w-5 h-5" />
              </button>
            )}

            {hasSmoke && (
              <button
                type="button"
                onClick={onDeploySmoke}
                disabled={player.smokeCooldown > 0}
                className={`p-2.5 rounded-full border shadow-lg flex items-center justify-center active:scale-95 transition-all ${
                  player.smokeCooldown <= 0
                    ? 'bg-slate-900/90 text-slate-200 border-slate-600'
                    : 'bg-slate-950/60 text-slate-600 border-slate-800'
                }`}
                title="Deploy Smoke Screen"
              >
                <Wind className="w-5 h-5" />
              </button>
            )}

            {hasDecoy && onLaunchDecoy && (
              <button
                type="button"
                onClick={onLaunchDecoy}
                disabled={(player.decoyCooldown ?? 0) > 0 || (decoyCapacity !== undefined && (decoyAmmo ?? 0) <= 0)}
                className={`px-2.5 py-2 rounded-full border shadow-lg flex items-center justify-center gap-1 active:scale-95 transition-all text-[10px] font-bold ${
                  (player.decoyCooldown ?? 0) <= 0 && (decoyCapacity === undefined || (decoyAmmo ?? 0) > 0)
                    ? 'bg-cyan-950/90 text-cyan-300 border-cyan-500'
                    : 'bg-slate-950/60 text-slate-600 border-slate-800'
                }`}
                title="Launch Torpedo Decoy"
              >
                <Shield className="w-4 h-4" />
                {decoyCapacity !== undefined && <span>{decoyAmmo}/{decoyCapacity}</span>}
              </button>
            )}

            {hasAirWing && onSelectStrikeTarget && (
              <button
                type="button"
                onClick={onSelectStrikeTarget}
                className={`p-2.5 rounded-full border shadow-lg flex items-center justify-center active:scale-95 transition-all ${
                  player.manualTargetId
                    ? 'bg-rose-600 text-white border-rose-300'
                    : 'bg-slate-900/90 text-sky-300 border-sky-600'
                }`}
                title="Select Air Strike Target"
              >
                <Target className="w-5 h-5" />
              </button>
            )}
          </div>

          {/* Nuclear Torpedo Button (RF Belgorod) */}
          {hasNukeTorp && onLaunchNuclearTorpedo && (
            <button
              type="button"
              onClick={onLaunchNuclearTorpedo}
              disabled={nukeCooldown > 0}
              className={`relative overflow-hidden min-h-[44px] px-3.5 pt-2 pb-2.5 rounded-lg border shadow-xl flex items-center space-x-1.5 active:scale-95 transition-all text-xs font-black ${
                nukeCooldown <= 0
                  ? 'bg-emerald-500 text-slate-950 border-emerald-300 shadow-[0_0_16px_rgba(74,222,128,0.6)]'
                  : 'bg-emerald-950/80 text-emerald-500/70 border-emerald-900/60 cursor-not-allowed'
              }`}
            >
              <Zap className="w-4 h-4" />
              <span className="tabular-nums">{nukeCooldown <= 0 ? 'NUKE TORP' : `NUKE (${nukeCooldown}s)`}</span>
              <span className="absolute bottom-0 left-0 right-0 h-1 bg-slate-950/50">
                <span
                  className={`block h-full ${nukeCooldown <= 0 ? 'bg-emerald-200' : 'bg-emerald-500'}`}
                  style={{ width: `${nukeProgress * 100}%` }}
                />
              </span>
            </button>
          )}

          {/* Guided Missile Button(s) (Multi-bay A/B/C or Single Launcher) */}
          {hasMissiles && (
            missileTurrets.length > 1 && missileCapacity === undefined ? (
              <div className="flex flex-wrap justify-end gap-1.5" data-testid="mobile-missile-bays">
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
                      className={`relative overflow-hidden min-h-[44px] min-w-[74px] px-2.5 pt-1.5 pb-2 rounded-lg border text-left active:scale-95 transition-all ${
                        bayReady
                          ? 'bg-amber-500 text-slate-950 border-amber-300 shadow-[0_0_14px_rgba(245,158,11,0.5)]'
                          : 'bg-amber-950/75 text-amber-400/70 border-amber-900/70 cursor-not-allowed'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1 text-[10px] font-black whitespace-nowrap">
                        <span>{shortLabel}</span>
                        <span>×{bay.def.barrels}</span>
                      </div>
                      <div className="text-[10px] font-mono tabular-nums font-bold">
                        {bayReady ? 'FIRE' : `${bayCd}s`}
                      </div>
                      <span className="absolute bottom-0 left-0 right-0 h-1 bg-slate-950/40">
                        <span
                          className={`block h-full ${bayReady ? 'bg-amber-200' : 'bg-amber-500'}`}
                          style={{ width: `${bayPct * 100}%` }}
                        />
                      </span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <button
                type="button"
                onClick={() => onLaunchMissiles()}
                disabled={!isMissileReady}
                className={`relative overflow-hidden min-h-[44px] px-3.5 pt-2 pb-2.5 rounded-lg border shadow-xl flex items-center space-x-1.5 active:scale-95 transition-all ${
                  isMissileReady
                    ? 'bg-amber-500 text-slate-950 border-amber-300 shadow-[0_0_20px_rgba(245,158,11,0.7)]'
                    : 'bg-amber-950/75 text-amber-400/70 border-amber-900/60 cursor-not-allowed'
                }`}
              >
                <Rocket className="w-5 h-5 flex-shrink-0" />
                <span className="text-xs font-black tabular-nums">
                  {missileCapacity !== undefined
                    ? `MISSILE (${missileAmmo}/${missileCapacity})`
                    : isMissileReady
                    ? 'LAUNCH MISSILE'
                    : `MISSILE (${missileCooldown}s)`}
                </span>
                <span className="absolute bottom-0 left-0 right-0 h-1 bg-slate-950/40">
                  <span
                    className={`block h-full ${isMissileReady ? 'bg-amber-200' : 'bg-amber-500'}`}
                    style={{ width: `${missileReloadProgress * 100}%` }}
                  />
                </span>
              </button>
            )
          )}

          {/* Torpedo Launcher Buttons */}
          {torpTurret && (
            <div className="flex items-center space-x-1.5">
              {torpTurrets.length > 1 && onFireSingleTorpedo && (
                <button
                  type="button"
                  onClick={onFireSingleTorpedo}
                  className="min-h-[44px] px-3 py-2 bg-cyan-950/90 active:bg-cyan-500 active:text-slate-950 border border-cyan-500/60 text-cyan-300 rounded-lg text-xs font-bold"
                >
                  1x TORP
                </button>
              )}
              <button
                type="button"
                onClick={onFireTorpedo}
                className="min-h-[44px] px-4 py-2 bg-cyan-950/90 active:bg-cyan-500 active:text-slate-950 border border-cyan-500/60 text-cyan-300 rounded-lg text-xs font-bold tracking-wider flex items-center space-x-1.5 shadow-lg active:scale-95 transition-all"
              >
                <Target className="w-4 h-4 text-cyan-400" />
                <span>TORPEDO SALVO</span>
              </button>
            </div>
          )}

          {/* Primary Main Battery Fire Button (Large Touch Target) */}
          <button
            type="button"
            onTouchStart={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onFireMainStart();
            }}
            onTouchEnd={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onFireMainEnd();
            }}
            onTouchCancel={(e) => {
              e.preventDefault();
              onFireMainEnd();
            }}
            onMouseDown={onFireMainStart}
            onMouseUp={onFireMainEnd}
            onMouseLeave={onFireMainEnd}
            className="w-18 h-18 sm:w-20 sm:h-20 rounded-full bg-gradient-to-tr from-sky-600 to-sky-400 active:from-red-600 active:to-red-400 border-2 border-white/80 shadow-[0_0_25px_rgba(56,189,248,0.6)] active:scale-95 flex flex-col items-center justify-center text-slate-950 font-black cursor-pointer transition-transform"
          >
            <Crosshair className="w-8 h-8 text-slate-950" />
            <span className="text-[10px] tracking-widest mt-0.5">FIRE</span>
          </button>
        </div>
      </div>
    </div>
  );
};
