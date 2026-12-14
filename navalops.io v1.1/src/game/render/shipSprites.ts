/**
 * Next-Level Warship, Submarine, Carrier, Turret & Kelvin Wake Renderer
 */

import { ShipEntity } from '../types';
import { SHIP_CLASSES } from '../ships';
import { getShipAllegiance } from '../rules';

export function drawShipSprite(
  ctx: CanvasRenderingContext2D,
  ship: ShipEntity,
  def: (typeof SHIP_CLASSES)[keyof typeof SHIP_CLASSES],
  player: ShipEntity | null,
  waveOffset: number
) {
  ctx.save();
  ctx.translate(ship.x, ship.y);

  const isSinking = (ship.sinkProgress ?? 0) > 0;
  const sinkProg = ship.sinkProgress ?? 0;
  if (isSinking) {
    const sinkScale = Math.max(0.2, 1 - sinkProg * 0.7);
    ctx.scale(sinkScale, sinkScale);
    ctx.rotate((ship.listAngle ?? 0) * 0.45);
    ctx.globalAlpha = Math.max(0.08, 1 - sinkProg * 0.92);
  }

  const isSubmerged = !!(ship.isSubmerged && (ship.diveDepth ?? 0) > 0.1);
  if (isSubmerged) {
    ctx.globalAlpha = Math.max(0.28, 0.88 - (ship.diveDepth ?? 0) * 0.52);
  }

  ctx.rotate(ship.heading);

  const halfLen = def.length * 0.5;
  const halfBeam = def.beam * 0.5;
  const speedAbs = Math.abs(ship.speed);
  const isSub = def.category === 'submarine';
  const isZumwalt = def.id === 'zumwalt_destroyer';
  const isCarrier = def.category === 'carrier';
  const diveDepth = ship.diveDepth ?? 0;
  const isDeepSubmerged = isSub && ship.isSubmerged && diveDepth > 0.6;
  const rudderBend = (ship.rudderAngle || 0) * Math.min(1, speedAbs / 80) * halfBeam * 1.1;

  const traceHullPath = (inset: number) => {
    const l = halfLen - inset;
    const b = halfBeam - inset;
    ctx.beginPath();
    if (isSub) {
      // Sleek hydrodynamic cigar/teardrop pressure hull
      ctx.moveTo(l, 0);
      ctx.bezierCurveTo(l * 0.82, b * 0.95, l * 0.35, b, 0, b);
      ctx.bezierCurveTo(-l * 0.45, b, -l * 0.88, b * 0.55, -l, 0);
      ctx.bezierCurveTo(-l * 0.88, -b * 0.55, -l * 0.45, -b, 0, -b);
      ctx.bezierCurveTo(l * 0.35, -b, l * 0.82, -b * 0.95, l, 0);
    } else if (isZumwalt) {
      // Faceted tumblehome stealth wave-piercing hull
      ctx.moveTo(l, 0);
      ctx.lineTo(l * 0.25, b * 0.88);
      ctx.lineTo(-l * 0.35, b);
      ctx.lineTo(-l * 0.96, b * 0.68);
      ctx.lineTo(-l, 0);
      ctx.lineTo(-l * 0.96, -b * 0.68);
      ctx.lineTo(-l * 0.35, -b);
      ctx.lineTo(l * 0.25, -b * 0.88);
    } else if (isCarrier) {
      // Broad angled carrier hull + flight deck overhang
      ctx.moveTo(l, -b * 0.42);
      ctx.lineTo(l, b * 0.38);
      ctx.lineTo(l * 0.45, b * 0.65);
      ctx.lineTo(l * 0.12, b);
      ctx.lineTo(-l * 0.84, b * 0.88);
      ctx.lineTo(-l, b * 0.62);
      ctx.lineTo(-l, -b * 0.72);
      ctx.lineTo(-l * 0.58, -b * 0.95);
      ctx.lineTo(l * 0.28, -b * 0.68);
    } else {
      // Classic sharp naval cruiser/destroyer/battleship bow & transom stern
      ctx.moveTo(l, 0);
      ctx.bezierCurveTo(l * 0.72, b * 0.84, l * 0.22, b, 0, b);
      ctx.lineTo(-l * 0.76, b * 0.9);
      ctx.lineTo(-l, b * 0.58);
      ctx.lineTo(-l, -b * 0.58);
      ctx.lineTo(-l * 0.76, -b * 0.9);
      ctx.lineTo(0, -b);
      ctx.bezierCurveTo(l * 0.22, -b, l * 0.72, -b * 0.84, l, 0);
    }
    ctx.closePath();
  };

  // 1. Dynamic Hull Waterline Foam Collar & Instantaneous Bow Cutwater Crest
  // (Trailing Kelvin V-wake and stern prop-wash are simulated independently in world space)
  if (!isSinking && !isDeepSubmerged) {
    const wavePhase = waveOffset * 3.8 + ship.x * 0.015 + ship.y * 0.015;
    const speedFoamBoost = Math.min(1, speedAbs / 90);
    const lapExpand = 2.8 + Math.sin(wavePhase) * 1.1 + speedFoamBoost * 2.2;

    // Outer translucent ocean wash collar hugging hull
    traceHullPath(-lapExpand - 2.4);
    ctx.strokeStyle = `rgba(125, 211, 252, ${0.15 + speedFoamBoost * 0.14})`;
    ctx.lineWidth = 4.0;
    ctx.stroke();

    // Inner bright hull-hugging seafoam collar
    traceHullPath(-lapExpand * 0.6);
    ctx.strokeStyle = `rgba(224, 242, 254, ${0.22 + speedFoamBoost * 0.22})`;
    ctx.lineWidth = 2.0;
    ctx.stroke();

    // Animated frothy foam break sliding along the waterline from bow to stern
    ctx.save();
    traceHullPath(-lapExpand * 0.9);
    ctx.strokeStyle = `rgba(248, 250, 252, ${0.24 + speedFoamBoost * 0.28})`;
    ctx.lineWidth = 1.6;
    ctx.lineCap = 'round';
    ctx.setLineDash([8, 6, 4, 6]);
    ctx.lineDashOffset = -(waveOffset * (20 + speedFoamBoost * 62)) % 24;
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();

    // Instantaneous breaking bow wave crest right at the cutwater when underway
    if (ship.speed > 10) {
      const bowNorm = Math.min(1.2, ship.speed / 100);
      ctx.strokeStyle = `rgba(248, 250, 252, ${0.55 * bowNorm})`;
      ctx.lineWidth = 2.6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(halfLen * 0.56, halfBeam * 0.78);
      ctx.quadraticCurveTo(halfLen * 1.09, 0, halfLen * 0.56, -halfBeam * 0.78);
      ctx.stroke();
    }
  }

  // 1b. Diving/Surfacing or Sinking Whitewater Boil
  if ((isSub && diveDepth > 0.06 && diveDepth < 0.88) || (isSinking && sinkProg < 0.85)) {
    const boilPulse = (waveOffset * 2.1) % 1;
    ctx.strokeStyle = `rgba(224, 242, 254, ${0.42 * (1 - boilPulse)})`;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.ellipse(0, 0, halfLen * (0.85 + boilPulse * 0.25), halfBeam * (1.2 + boilPulse * 0.7), 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  // 2. Submerged Underwater Caustic Aura (when submarine dives)
  if (isSubmerged) {
    ctx.fillStyle = 'rgba(6, 182, 212, 0.16)';
    ctx.beginPath();
    ctx.ellipse(0, 0, halfLen + 11, halfBeam + 10, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // 3. Waterline Hull Shadow
  ctx.fillStyle = isSubmerged ? 'rgba(2, 6, 23, 0.22)' : 'rgba(2, 6, 23, 0.42)';
  ctx.beginPath();
  ctx.ellipse(4, 5, halfLen + 4, halfBeam + 4, 0, 0, Math.PI * 2);
  ctx.fill();

  // 4. Outer Hull Silhouette with Realistic Multi-Stop Metallic Shading
  const hullGrad = ctx.createLinearGradient(0, -halfBeam, 0, halfBeam);
  hullGrad.addColorStop(0, def.cabinColor);
  hullGrad.addColorStop(0.28, def.hullColor);
  hullGrad.addColorStop(0.75, def.hullColor);
  hullGrad.addColorStop(1, '#070b14');

  traceHullPath(0);
  ctx.fillStyle = hullGrad;
  ctx.fill();
  ctx.strokeStyle = isSubmerged ? '#22d3ee' : '#020617';
  ctx.lineWidth = isSubmerged ? 1.5 : 2.3;
  ctx.stroke();

  // Gunwale bulwark & metallic boot-top highlight along port/bow
  ctx.strokeStyle = 'rgba(226, 232, 240, 0.22)';
  ctx.lineWidth = 1.2;
  traceHullPath(1.4);
  ctx.stroke();

  // 5. Inner Weather Deck Surface with Directional Gradient
  const deckGrad = ctx.createLinearGradient(0, -halfBeam, 0, halfBeam);
  deckGrad.addColorStop(0, def.deckColor);
  deckGrad.addColorStop(0.6, def.hullColor);
  deckGrad.addColorStop(1, '#0b1220');
  traceHullPath(3.5);
  ctx.fillStyle = deckGrad;
  ctx.fill();

  // Non-skid perimeter safety walkway & forecastle anchor gear on surface warships
  if (!isSub && !isCarrier) {
    if (def.tier >= 2) {
      ctx.strokeStyle = 'rgba(203, 213, 225, 0.16)';
      ctx.lineWidth = 0.9;
      traceHullPath(5.2);
      ctx.stroke();

      // Bow anchor hawsepipes, anchor chains, twin windlass capstans & bow jackstaff
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.78)';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(halfLen * 0.85, -halfBeam * 0.21);
      ctx.lineTo(halfLen * 0.68, -halfBeam * 0.13);
      ctx.moveTo(halfLen * 0.85, halfBeam * 0.21);
      ctx.lineTo(halfLen * 0.68, halfBeam * 0.13);
      ctx.stroke();

      ctx.fillStyle = '#334155';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 0.8;
      for (const cy of [-halfBeam * 0.13, halfBeam * 0.13]) {
        ctx.beginPath();
        ctx.arc(halfLen * 0.68, cy, 1.9, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }

    // Bow jackstaff & stern ensign stanchion
    ctx.fillStyle = '#cbd5e1';
    ctx.beginPath();
    ctx.arc(halfLen * 0.94, 0, 1.1, 0, Math.PI * 2);
    ctx.arc(-halfLen * 0.94, 0, 1.0, 0, Math.PI * 2);
    ctx.fill();

    // Subtle bow hull pennant number for flagship cruisers, destroyers & battleships
    const hullNo = getHullPennant(def.id);
    if (hullNo) {
      ctx.save();
      ctx.translate(halfLen * 0.72, 0);
      ctx.rotate(Math.PI / 2);
      ctx.font = 'bold 6.5px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = 'rgba(241, 245, 249, 0.58)';
      ctx.fillText(hullNo, 0, 0);
      ctx.restore();
    }
  }

  // 6. Category & Class-Specific Architecture
  if (isSub) {
    drawSubmarineDetails(ctx, def, halfLen, halfBeam);
  } else if (isCarrier) {
    drawCarrierDetails(ctx, def, halfLen, halfBeam, waveOffset);
  } else {
    drawSurfaceWarshipDetails(ctx, def, halfLen, halfBeam, waveOffset);
  }

  // 7. Animated Submerged Water Caustic Glint across Submarine Hull
  if (isSubmerged) {
    ctx.save();
    traceHullPath(2);
    ctx.clip();
    ctx.strokeStyle = 'rgba(34, 211, 238, 0.22)';
    ctx.lineWidth = 3;
    const shift = ((waveOffset * 28) % 40) - 20;
    for (let cx = -halfLen; cx <= halfLen; cx += 24) {
      ctx.beginPath();
      ctx.moveTo(cx + shift, -halfBeam);
      ctx.quadraticCurveTo(cx + shift + 8, 0, cx + shift - 4, halfBeam);
      ctx.stroke();
    }
    ctx.restore();
  }

  // 8. Turrets, CIWS, VLS & Missile Bays
  def.turrets.forEach((turretDef, idx) => {
    const state = ship.turretStates[idx];
    if (!state) return;

    ctx.save();
    ctx.translate(turretDef.xOffset, turretDef.yOffset);
    const isFixedDeckMount =
      turretDef.type === 'missile_cell' ||
      turretDef.type === 'aa_missile' ||
      turretDef.type === 'nuclear_torpedo' ||
      (isSub && turretDef.type === 'torpedo_tube');
    if (!isFixedDeckMount) {
      const relAngle = state.angle - ship.heading;
      ctx.rotate(relAngle);
    }

    drawTurretSprite(ctx, turretDef, state, waveOffset, halfBeam, isSub);
    ctx.restore();
  });

  // 9. Spawn Protection Tactical Hexagonal Shield
  if (!isSinking && ship.isPlayer && ship.spawnProtectionTimer && ship.spawnProtectionTimer > 0) {
    const shieldR = Math.max(halfLen, halfBeam) + 18;
    ctx.save();
    ctx.rotate(waveOffset * 0.4);
    ctx.strokeStyle = `rgba(56, 189, 248, ${0.42 + Math.sin(waveOffset * 6) * 0.16})`;
    ctx.lineWidth = 2;
    ctx.setLineDash([12, 8]);
    ctx.beginPath();
    for (let v = 0; v < 6; v++) {
      const a = (v / 6) * Math.PI * 2;
      const sx = Math.cos(a) * shieldR;
      const sy = Math.sin(a) * shieldR * 0.68;
      if (v === 0) ctx.moveTo(sx, sy);
      else ctx.lineTo(sx, sy);
    }
    ctx.closePath();
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  ctx.restore();

  if (!isSinking) {
    drawShipOverheadUI(ctx, ship, def, player, waveOffset);
  }
}

function getHullPennant(id: string): string | null {
  switch (id) {
    case 'battleship':
      return '61';
    case 'burke_destroyer':
      return '125';
    case 'zumwalt_destroyer':
      return '1000';
    case 'rf_varyag':
      return '011';
    case 'arsenal_ship':
      return '099';
    case 'aircraft_carrier':
      return '41';
    case 'ford_carrier':
      return '78';
    case 'ohio_sub':
      return '726';
    default:
      return null;
  }
}

function drawSubmarineDetails(
  ctx: CanvasRenderingContext2D,
  def: (typeof SHIP_CLASSES)[keyof typeof SHIP_CLASSES],
  halfLen: number,
  halfBeam: number
) {
  // Stern cruciform hydroplanes + rudder & shrouded pump-jet / twin propellers
  ctx.fillStyle = '#0f172a';
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 1.2;
  ctx.fillRect(-halfLen + 2, -halfBeam * 0.82, 9, halfBeam * 1.64);
  ctx.strokeRect(-halfLen + 2, -halfBeam * 0.82, 9, halfBeam * 1.64);

  // Rudder fin spine
  ctx.fillStyle = '#334155';
  ctx.fillRect(-halfLen + 1, -1.2, 10, 2.4);

  // Shrouded brass/titanium stern propulsor cone (or Akula bulbous tail-fin sonar pod)
  ctx.fillStyle = '#b45309';
  ctx.beginPath();
  ctx.ellipse(-halfLen + 0.8, 0, 2.6, Math.max(2.4, halfBeam * 0.28), 0, 0, Math.PI * 2);
  ctx.fill();

  if (def.id === 'hunter_sub_ii') {
    // Akula signature towed-array pod mounted atop vertical tail stabilizer
    ctx.fillStyle = '#475569';
    ctx.strokeStyle = '#020617';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.ellipse(-halfLen + 7, 0, 7, 2.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // Bow sonar dome seam + forward loading hatch + twin torpedo shutter lines
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.28)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(halfLen * 0.72, 0, halfBeam * 0.56, -Math.PI * 0.45, Math.PI * 0.45);
  ctx.stroke();

  ctx.fillStyle = '#0f172a';
  ctx.strokeStyle = '#475569';
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.arc(halfLen * 0.58, 0, Math.max(1.8, halfBeam * 0.16), 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  if (def.tier >= 4) {
    // Retractable bow hydroplanes on modern nuclear boats
    ctx.fillStyle = '#1e293b';
    ctx.strokeStyle = '#020617';
    ctx.fillRect(halfLen * 0.46, -halfBeam * 1.12, 8, halfBeam * 2.24);
    ctx.strokeRect(halfLen * 0.46, -halfBeam * 1.12, 8, halfBeam * 2.24);
  }

  // Spine deck casing, flood/limber vents & anechoic hull panel seams
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.24)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(-halfLen * 0.78, 0);
  ctx.lineTo(halfLen * 0.78, 0);
  ctx.stroke();

  // Dorsal safety deck track rails
  ctx.strokeStyle = 'rgba(203, 213, 225, 0.15)';
  ctx.lineWidth = 0.7;
  ctx.beginPath();
  ctx.moveTo(-halfLen * 0.62, -halfBeam * 0.22);
  ctx.lineTo(halfLen * 0.52, -halfBeam * 0.22);
  ctx.moveTo(-halfLen * 0.62, halfBeam * 0.22);
  ctx.lineTo(halfLen * 0.52, halfBeam * 0.22);
  ctx.stroke();

  ctx.fillStyle = 'rgba(2, 6, 23, 0.68)';
  for (let x = -halfLen * 0.6; x <= halfLen * 0.58; x += 13) {
    ctx.beginPath();
    ctx.moveTo(x, -halfBeam * 0.68);
    ctx.lineTo(x, halfBeam * 0.68);
    ctx.stroke();

    // Limber flood vents along flanks
    ctx.fillRect(x - 2, -halfBeam * 0.78, 4, 1.5);
    ctx.fillRect(x - 2, halfBeam * 0.78 - 1.5, 4, 1.5);
  }

  // Type VII U-Boat classic aft 88mm deck gun platform & saddle tanks
  if (def.id === 'attack_sub_i') {
    ctx.fillStyle = '#334155';
    ctx.strokeStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(halfLen * 0.34, 0, 3.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(halfLen * 0.34, 0);
    ctx.lineTo(halfLen * 0.34 + 5.5, 0);
    ctx.stroke();
  }

  // Towed-array sonar fairing tube along aft starboard flank
  if (def.tier >= 4) {
    ctx.fillStyle = '#334155';
    ctx.fillRect(-halfLen * 0.8, halfBeam * 0.52, halfLen * 0.55, 2.2);
  }

  // Escape trunk hatch aft of sail
  ctx.fillStyle = '#475569';
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.arc(-halfLen * 0.14, 0, Math.max(2.0, halfBeam * 0.18), 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // USS Ohio 24-cell ballistic SLBM VLS missile silos + hull pennant 726
  if (def.id === 'ohio_sub') {
    ctx.fillStyle = '#020617';
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 0.8;
    for (let col = 0; col < 12; col++) {
      const hx = -halfLen * 0.45 + col * 6.5;
      ctx.fillRect(hx, -4.8, 4.2, 3.4);
      ctx.strokeRect(hx, -4.8, 4.2, 3.4);
      ctx.fillRect(hx, 1.4, 4.2, 3.4);
      ctx.strokeRect(hx, 1.4, 4.2, 3.4);
    }
    ctx.fillStyle = '#22d3ee';
    ctx.fillRect(halfLen - 22, -7.5, 6, 2.2);
    ctx.fillRect(halfLen - 22, 5.3, 6, 2.2);
  }

  // RF Belgorod Poseidon Nuclear Torpedo Bay & Dorsal Special-Ops Hangar
  if (def.id === 'rf_belgorod') {
    ctx.fillStyle = '#020617';
    ctx.strokeStyle = '#4ade80';
    ctx.lineWidth = 1.2;
    ctx.fillRect(halfLen - 30, -4.4, 18, 8.8);
    ctx.strokeRect(halfLen - 30, -4.4, 18, 8.8);

    // Glowing Cherenkov bay accent + 6 silo divider slits
    ctx.fillStyle = 'rgba(34, 211, 238, 0.58)';
    ctx.fillRect(halfLen - 26, -1.8, 10, 3.6);

    // Dorsal mission pod & Losharik dock cradle with twin mooring clamps
    ctx.fillStyle = '#0f172a';
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 1;
    ctx.fillRect(-32, -4.8, 46, 9.6);
    ctx.strokeRect(-32, -4.8, 46, 9.6);

    ctx.strokeStyle = '#94a3b8';
    ctx.beginPath();
    ctx.moveTo(-18, -5.2);
    ctx.lineTo(-18, 5.2);
    ctx.moveTo(0, -5.2);
    ctx.lineTo(0, 5.2);
    ctx.stroke();
  }

  // Streamlined Conning Tower (Sail) + Fairwater Planes + Multi-Mast Array
  const sailLen = halfLen * 0.24;
  const sailBeam = Math.max(5, halfBeam * 0.42);
  const sailX = halfLen * 0.16;

  // Fairwater planes on sail
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(sailX - 2, -sailBeam * 1.48, 7, sailBeam * 2.96);

  // Sail shadow + teardrop hull
  ctx.fillStyle = 'rgba(2, 6, 23, 0.45)';
  ctx.beginPath();
  ctx.ellipse(sailX + 2, 2, sailLen * 0.62, sailBeam * 0.56, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = def.cabinColor;
  ctx.strokeStyle = '#020617';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.ellipse(sailX, 0, sailLen * 0.6, sailBeam * 0.55, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Bridge cockpit notch + twin periscope/radar masts + red/green sail nav lights
  ctx.fillStyle = '#38bdf8';
  ctx.beginPath();
  ctx.arc(sailX + 4, 0, 1.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#cbd5e1';
  ctx.beginPath();
  ctx.arc(sailX - 2, 0, 1.3, 0, Math.PI * 2);
  ctx.arc(sailX - 5, 0, 1.0, 0, Math.PI * 2);
  ctx.fill();
}

function drawCarrierDetails(
  ctx: CanvasRenderingContext2D,
  def: (typeof SHIP_CLASSES)[keyof typeof SHIP_CLASSES],
  halfLen: number,
  halfBeam: number,
  waveOffset: number
) {
  // Subtle flight deck non-skid plating seams
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = -halfLen + 18; x < halfLen - 18; x += 22) {
    ctx.moveTo(x, -halfBeam * 0.74);
    ctx.lineTo(x, halfBeam * 0.74);
  }
  ctx.stroke();

  // Port & Starboard exterior perimeter safety catwalks + LSO platform
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
  ctx.lineWidth = 1.4;
  ctx.strokeRect(-halfLen * 0.9, -halfBeam * 0.85, halfLen * 0.75, 4);
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(-halfLen * 0.92, -halfBeam * 0.88, 10, 5); // LSO platform

  // Tire-skid rubber touchdown streak along angled recovery zone
  ctx.strokeStyle = 'rgba(2, 6, 23, 0.56)';
  ctx.lineWidth = 9.5;
  ctx.beginPath();
  ctx.moveTo(-halfLen + 26, halfBeam * 0.5);
  ctx.lineTo(halfLen * 0.18, -halfBeam * 0.3);
  ctx.stroke();

  // White & red flight deck foul-line perimeter stripes
  ctx.strokeStyle = 'rgba(248, 250, 252, 0.68)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(-halfLen + 14, -halfBeam * 0.75);
  ctx.lineTo(halfLen - 14, -halfBeam * 0.52);
  ctx.moveTo(-halfLen + 14, halfBeam * 0.79);
  ctx.lineTo(halfLen - 14, halfBeam * 0.52);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(239, 68, 68, 0.55)';
  ctx.lineWidth = 1.2;
  ctx.setLineDash([6, 6]);
  ctx.beginPath();
  ctx.moveTo(-halfLen + 18, halfBeam * 0.73);
  ctx.lineTo(halfLen * 0.65, halfBeam * 0.55);
  ctx.stroke();
  ctx.setLineDash([]);

  // Yellow dashed axial & angled recovery runway centerlines
  ctx.strokeStyle = '#facc15';
  ctx.lineWidth = 2;
  ctx.setLineDash([12, 8]);
  ctx.beginPath();
  ctx.moveTo(-halfLen + 20, -halfBeam * 0.12);
  ctx.lineTo(halfLen - 18, -halfBeam * 0.12);
  ctx.stroke();
  ctx.setLineDash([]);

  // Angled recovery runway edge lines + 4 arresting gear cables + sheave housings
  ctx.strokeStyle = 'rgba(248, 250, 252, 0.82)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(-halfLen + 22, halfBeam * 0.58);
  ctx.lineTo(halfLen * 0.36, -halfBeam * 0.44);
  ctx.moveTo(-halfLen + 16, halfBeam * 0.38);
  ctx.lineTo(halfLen * 0.22, -halfBeam * 0.62);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(226, 232, 240, 0.72)';
  ctx.lineWidth = 1.4;
  for (let w = 0; w < 4; w++) {
    const wx = -halfLen * 0.66 + w * 10;
    ctx.beginPath();
    ctx.moveTo(wx, halfBeam * 0.12);
    ctx.lineTo(wx + 6, halfBeam * 0.64);
    ctx.stroke();
  }

  // Catapult steam/EMALS launch tracks (2 bow + 1 waist) & jet blast deflectors
  const catColor = def.id === 'ford_carrier' ? '#38bdf8' : '#f59e0b';
  ctx.strokeStyle = catColor;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(halfLen * 0.24, -halfBeam * 0.28);
  ctx.lineTo(halfLen - 10, -halfBeam * 0.28);
  ctx.moveTo(halfLen * 0.24, halfBeam * 0.14);
  ctx.lineTo(halfLen - 10, halfBeam * 0.14);
  // Waist catapult track
  ctx.moveTo(-halfLen * 0.08, -halfBeam * 0.42);
  ctx.lineTo(halfLen * 0.42, -halfBeam * 0.48);
  ctx.stroke();

  ctx.fillStyle = '#334155';
  ctx.fillRect(halfLen * 0.2, -halfBeam * 0.35, 5.5, 10);
  ctx.fillRect(halfLen * 0.2, halfBeam * 0.08, 5.5, 10);
  ctx.fillRect(-halfLen * 0.11, -halfBeam * 0.47, 5, 9);

  // Stenciled white bow hull number (41 / 78) on flight deck
  const hullNo = getHullPennant(def.id);
  if (hullNo) {
    ctx.save();
    ctx.translate(halfLen * 0.78, -halfBeam * 0.05);
    ctx.rotate(Math.PI / 2);
    ctx.font = '900 10px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(248, 250, 252, 0.78)';
    ctx.fillText(hullNo, 0, 0);
    ctx.restore();
  }

  // Aircraft Deck-Edge Elevators (3 starboard, 1 aft port)
  ctx.fillStyle = 'rgba(15, 23, 42, 0.82)';
  ctx.strokeStyle = '#eab308';
  ctx.lineWidth = 1;
  const elevators = [
    { x: halfLen * 0.28, y: halfBeam * 0.72 },
    { x: halfLen * 0.02, y: halfBeam * 0.76 },
    { x: -halfLen * 0.28, y: halfBeam * 0.74 },
    { x: -halfLen * 0.64, y: -halfBeam * 0.84 },
  ];
  for (const el of elevators) {
    ctx.fillRect(el.x, el.y, 19, 8.5);
    ctx.strokeRect(el.x, el.y, 19, 8.5);
  }

  // Parked Air Wing on Deck: Swept-wing fighters, E-2 AWACS with radome, SH-60 helicopter & yellow tow tractors
  const parkedJets = [
    { x: halfLen * 0.56, y: halfBeam * 0.42, ang: -2.45, color: '#94a3b8' },
    { x: halfLen * 0.38, y: halfBeam * 0.52, ang: -2.35, color: '#cbd5e1' },
    { x: halfLen * 0.16, y: halfBeam * 0.54, ang: -2.25, color: '#94a3b8' },
  ];
  for (const spot of parkedJets) {
    ctx.save();
    ctx.translate(spot.x, spot.y);
    ctx.rotate(spot.ang);
    ctx.fillStyle = spot.color;
    ctx.beginPath();
    ctx.moveTo(8, 0);
    ctx.lineTo(-3.5, 6);
    ctx.lineTo(-2.5, 1.5);
    ctx.lineTo(-5.5, 2.8);
    ctx.lineTo(-5.5, -2.8);
    ctx.lineTo(-2.5, -1.5);
    ctx.lineTo(-3.5, -6);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(2.5, -1, 2.8, 2);
    ctx.restore();
  }

  // Parked E-2 Hawkeye AWACS aircraft with top radar saucer
  ctx.save();
  ctx.translate(-halfLen * 0.76, -halfBeam * 0.42);
  ctx.rotate(0.45);
  ctx.fillStyle = '#cbd5e1';
  ctx.fillRect(-5, -6.5, 3.2, 13);
  ctx.fillRect(-6, -1.5, 11, 3);
  ctx.fillStyle = '#334155';
  ctx.strokeStyle = '#f8fafc';
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.arc(-1.5, 0, 3.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // Parked Plane-Guard Rescue Helicopter on aft port spot + yellow deck tractors
  ctx.save();
  ctx.translate(-halfLen * 0.82, halfBeam * 0.35);
  ctx.fillStyle = '#64748b';
  ctx.fillRect(-4, -1.8, 8, 3.6);
  ctx.strokeStyle = 'rgba(226, 232, 240, 0.55)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(-5, -5);
  ctx.lineTo(5, 5);
  ctx.moveTo(-5, 5);
  ctx.lineTo(5, -5);
  ctx.stroke();
  ctx.restore();

  ctx.fillStyle = '#eab308';
  ctx.fillRect(halfLen * 0.48, halfBeam * 0.25, 3.5, 2.2);
  ctx.fillRect(-halfLen * 0.34, halfBeam * 0.45, 3.5, 2.2);

  // Starboard Offset Multi-Tier Carrier Island Superstructure + SPY Panels + Nav Lights + Dual Radars
  const islLen = halfLen * 0.22;
  const islBeam = halfBeam * 0.28;
  const islX = def.id === 'ford_carrier' ? -halfLen * 0.48 : -islLen * 0.2;
  const islY = halfBeam * 0.5;

  ctx.fillStyle = 'rgba(2, 6, 23, 0.5)';
  ctx.fillRect(islX + 4, islY + 4, islLen, islBeam);

  ctx.fillStyle = def.cabinColor;
  ctx.strokeStyle = '#020617';
  ctx.lineWidth = 1.6;
  ctx.fillRect(islX, islY, islLen, islBeam);
  ctx.strokeRect(islX, islY, islLen, islBeam);

  // Upper Pri-Fly flight control tower + overhanging deckhouse
  ctx.fillStyle = '#334155';
  ctx.fillRect(islX + islLen * 0.18, islY + 2, islLen * 0.62, islBeam * 0.72);
  ctx.strokeRect(islX + islLen * 0.18, islY + 2, islLen * 0.62, islBeam * 0.72);

  // SPY phased-array plaques on Ford island
  if (def.id === 'ford_carrier') {
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(islX + islLen * 0.25, islY - 1.2, 6, 2.2);
    ctx.fillRect(islX + islLen * 0.25, islY + islBeam - 1.0, 6, 2.2);
  }

  // Bridge & Pri-Fly glowing windows + island nav lights
  ctx.fillStyle = '#38bdf8';
  ctx.fillRect(islX + islLen - 3.5, islY + 2, 3, islBeam - 4);
  ctx.fillRect(islX + 2, islY + 2, 2.5, islBeam * 0.55);

  ctx.fillStyle = '#22c55e';
  ctx.beginPath();
  ctx.arc(islX + islLen * 0.65, islY + islBeam + 1, 1.4, 0, Math.PI * 2);
  ctx.fill();

  // Dual rotating radar arrays on island roof
  drawRotatingRadar(ctx, islX + islLen * 0.42, islY + islBeam * 0.5, 8.5, waveOffset);
  drawRotatingRadar(ctx, islX + islLen * 0.75, islY + islBeam * 0.45, 5.5, -waveOffset * 1.4);
}

function drawSurfaceWarshipDetails(
  ctx: CanvasRenderingContext2D,
  def: (typeof SHIP_CLASSES)[keyof typeof SHIP_CLASSES],
  halfLen: number,
  halfBeam: number,
  waveOffset: number
) {
  // 1. Realistic Deck Surface (Weathered Teak Plank Deck or Stealth Composite Seams)
  if (def.id === 'battleship' || def.id === 'battlecruiser' || def.id === 'heavy_cruiser') {
    // Classic warm weathered teakwood main deck overlay + plank seams
    ctx.fillStyle = 'rgba(161, 136, 102, 0.26)';
    ctx.beginPath();
    ctx.ellipse(0, 0, halfLen * 0.84, halfBeam * 0.74, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = 'rgba(15, 23, 42, 0.26)';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    for (let y = -halfBeam * 0.64; y <= halfBeam * 0.64; y += 4.2) {
      ctx.moveTo(-halfLen * 0.78, y);
      ctx.lineTo(halfLen * 0.76, y);
    }
    ctx.stroke();

    // Circular armored barbettes under heavy main battery positions
    ctx.fillStyle = '#1e293b';
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 1;
    for (const t of def.turrets) {
      if (t.type === 'main_battery') {
        ctx.beginPath();
        ctx.arc(t.xOffset, t.yOffset, Math.max(6, t.caliberMm * 0.025 + 4), 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }

    // Ringed 40mm/20mm AA splinter gun tubs along midship flanks
    ctx.strokeStyle = '#64748b';
    ctx.fillStyle = '#0f172a';
    ctx.lineWidth = 1;
    for (const side of [-1, 1]) {
      for (const tx of [-halfLen * 0.24, halfLen * 0.1]) {
        ctx.beginPath();
        ctx.arc(tx, side * halfBeam * 0.76, 3.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }

    // Stern floatplane catapult rails + reconnaissance aircraft
    const catX = -halfLen * 0.82;
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(catX - 8, 0);
    ctx.lineTo(catX + 10, 0);
    ctx.stroke();
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(catX - 2, -4.5, 2.6, 9);
    ctx.fillRect(catX - 4, -1.2, 7, 2.4);
  } else if (def.tier >= 3) {
    // Modern non-skid weather-deck walkways & expansion plate seams
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    for (let x = -halfLen * 0.65; x <= halfLen * 0.65; x += 20) {
      ctx.moveTo(x, -halfBeam * 0.66);
      ctx.lineTo(x, halfBeam * 0.66);
    }
    ctx.stroke();
  }

  // Forecastle V-breakwater on Tier 3+ surface ships
  if (def.tier >= 3 && def.id !== 'zumwalt_destroyer') {
    ctx.strokeStyle = 'rgba(226, 232, 240, 0.4)';
    ctx.lineWidth = 1.7;
    ctx.beginPath();
    ctx.moveTo(halfLen * 0.54, -halfBeam * 0.52);
    ctx.lineTo(halfLen * 0.69, 0);
    ctx.lineTo(halfLen * 0.54, halfBeam * 0.52);
    ctx.stroke();
  }

  // 2. Class-Specific Deck Signature Architecture & Ordnance Bays
  if (def.id === 'zumwalt_destroyer') {
    // 3D faceted tumblehome hull bevel shading + chines
    ctx.fillStyle = 'rgba(226, 232, 240, 0.08)';
    ctx.beginPath();
    ctx.moveTo(halfLen - 4, 0);
    ctx.lineTo(0, -(halfBeam - 4));
    ctx.lineTo(-halfLen + 8, -halfBeam * 0.55);
    ctx.lineTo(-halfLen + 8, 0);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(halfLen - 6, 0);
    ctx.lineTo(0, halfBeam - 5);
    ctx.lineTo(-halfLen + 10, halfBeam * 0.55);
    ctx.moveTo(halfLen - 6, 0);
    ctx.lineTo(0, -(halfBeam - 5));
    ctx.lineTo(-halfLen + 10, -halfBeam * 0.55);
    ctx.stroke();

    // Recessed peripheral PVLS cells along port/starboard gunwales (10+10 bays)
    ctx.fillStyle = '#020617';
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 0.9;
    for (let p = 0; p < 5; p++) {
      const px = halfLen * 0.34 - p * 14;
      ctx.fillRect(px, -halfBeam * 0.72, 9.5, 4.4);
      ctx.strokeRect(px, -halfBeam * 0.72, 9.5, 4.4);
      ctx.fillRect(px, halfBeam * 0.72 - 4.4, 9.5, 4.4);
      ctx.strokeRect(px, halfBeam * 0.72 - 4.4, 9.5, 4.4);
    }
  } else if (def.id === 'rf_varyag') {
    // 16 massive angled P-1000 Vulkan launch tubes (8 twin armored canisters) + blast deflectors + red nose caps
    ctx.fillStyle = '#18181b';
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 1.1;
    for (let t = 0; t < 4; t++) {
      const tx = 6 + t * 12;
      ctx.fillRect(tx, -halfBeam + 4, 9.5, 6);
      ctx.strokeRect(tx, -halfBeam + 4, 9.5, 6);
      ctx.fillRect(tx, halfBeam - 10, 9.5, 6);
      ctx.strokeRect(tx, halfBeam - 10, 9.5, 6);

      ctx.fillStyle = '#dc2626';
      ctx.fillRect(tx + 7.5, -halfBeam + 4.8, 2, 4.4);
      ctx.fillRect(tx + 7.5, halfBeam - 9.2, 2, 4.4);
      ctx.fillStyle = '#18181b';
    }
    // Forward RBU-6000 ASW rocket pods + aft rotary S-300F Fort missile drum rings
    ctx.fillStyle = '#334155';
    ctx.beginPath();
    ctx.arc(halfLen * 0.42, -halfBeam * 0.32, 3, 0, Math.PI * 2);
    ctx.arc(halfLen * 0.42, halfBeam * 0.32, 3, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = 'rgba(203, 213, 225, 0.38)';
    ctx.lineWidth = 1.2;
    for (let d = 0; d < 2; d++) {
      ctx.beginPath();
      ctx.arc(-halfLen * 0.44 - d * 12, 0, 5.2, 0, Math.PI * 2);
      ctx.stroke();
    }
  } else if (def.id === 'burke_destroyer' || def.id === 'missile_frigate') {
    // Forward & Aft Mk-41 VLS vertical missile cell grids + midship angled Harpoon quad canisters
    const vlsX = def.id === 'burke_destroyer' ? 32 : 24;
    ctx.fillStyle = '#0f172a';
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 1;
    ctx.fillRect(vlsX, -halfBeam * 0.42, 20, halfBeam * 0.84);
    ctx.strokeRect(vlsX, -halfBeam * 0.42, 20, halfBeam * 0.84);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.38)';
    ctx.lineWidth = 0.7;
    ctx.beginPath();
    for (let c = 1; c < 4; c++) {
      ctx.moveTo(vlsX + c * 5, -halfBeam * 0.42);
      ctx.lineTo(vlsX + c * 5, halfBeam * 0.42);
    }
    ctx.moveTo(vlsX, 0);
    ctx.lineTo(vlsX + 20, 0);
    ctx.stroke();

    // Angled Harpoon / NSM canister racks midship
    ctx.fillStyle = '#334155';
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 0.8;
    ctx.fillRect(-halfLen * 0.24, -halfBeam * 0.46, 9, 4);
    ctx.strokeRect(-halfLen * 0.24, -halfBeam * 0.46, 9, 4);
    ctx.fillRect(-halfLen * 0.24, halfBeam * 0.46 - 4, 9, 4);
    ctx.strokeRect(-halfLen * 0.24, halfBeam * 0.46 - 4, 9, 4);
  } else if (def.id === 'arsenal_ship') {
    // Extensive armored P-700 Granit tilted bay doors + aft S-300F drums
    ctx.fillStyle = '#0f172a';
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 1;
    ctx.fillRect(-5, -halfBeam * 0.48, 48, halfBeam * 0.96);
    ctx.strokeRect(-5, -halfBeam * 0.48, 48, halfBeam * 0.96);
    ctx.strokeStyle = 'rgba(245, 158, 11, 0.32)';
    ctx.beginPath();
    for (let hx = 3; hx < 40; hx += 8) {
      ctx.moveTo(hx, -halfBeam * 0.46);
      ctx.lineTo(hx, halfBeam * 0.46);
    }
    ctx.stroke();
  } else if (def.id === 'minelayer') {
    // Stern mine rails + horned naval mines + stern loading davit crane
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(-halfLen + 8, -4);
    ctx.lineTo(-halfLen * 0.45, -4);
    ctx.moveTo(-halfLen + 8, 4);
    ctx.lineTo(-halfLen * 0.45, 4);
    ctx.stroke();
    ctx.fillStyle = '#0f172a';
    for (let mx = -halfLen + 12; mx <= -halfLen * 0.5; mx += 9) {
      ctx.beginPath();
      ctx.arc(mx, -4, 2.7, 0, Math.PI * 2);
      ctx.arc(mx, 4, 2.7, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = '#eab308';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(-halfLen + 6, halfBeam * 0.5);
    ctx.lineTo(-halfLen + 14, 0);
    ctx.stroke();
  } else if (def.id === 'corvette') {
    // Stealth deck chines & stern waterjet shrouds
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.25)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(halfLen * 0.88, 0);
    ctx.lineTo(0, halfBeam * 0.85);
    ctx.moveTo(halfLen * 0.88, 0);
    ctx.lineTo(0, -halfBeam * 0.85);
    ctx.stroke();
  }

  // Stern Helipad Flight Deck + Hangar Bay Doors + Parked Helicopter on Modern Warships
  if (
    def.id === 'corvette' ||
    def.id === 'missile_frigate' ||
    def.id === 'burke_destroyer' ||
    def.id === 'arsenal_ship' ||
    def.id === 'rf_varyag' ||
    def.id === 'zumwalt_destroyer'
  ) {
    const padX = -halfLen * 0.74;
    const padR = Math.max(5, halfBeam * 0.44);

    // Dark non-skid flight deck apron + RAST recovery centerline
    ctx.fillStyle = 'rgba(15, 23, 42, 0.6)';
    ctx.beginPath();
    ctx.arc(padX, 0, padR + 2.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = 'rgba(250, 204, 21, 0.72)';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.arc(padX, 0, padR, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(248, 250, 252, 0.68)';
    ctx.beginPath();
    ctx.moveTo(padX - padR * 0.4, -padR * 0.4);
    ctx.lineTo(padX - padR * 0.4, padR * 0.4);
    ctx.moveTo(padX + padR * 0.4, -padR * 0.4);
    ctx.lineTo(padX + padR * 0.4, padR * 0.4);
    ctx.moveTo(padX - padR * 0.4, 0);
    ctx.lineTo(padX + padR * 0.4, 0);
    ctx.stroke();

    // Parked Seahawk / Ka-27 helicopter on Tier 6+ helipads
    if (def.tier >= 6) {
      ctx.save();
      ctx.translate(padX + 2, 0);
      ctx.fillStyle = '#475569';
      ctx.fillRect(-4, -1.6, 8, 3.2);
      ctx.strokeStyle = 'rgba(226, 232, 240, 0.55)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(-4.5, -4.5);
      ctx.lineTo(4.5, 4.5);
      ctx.moveTo(-4.5, 4.5);
      ctx.lineTo(4.5, -4.5);
      ctx.stroke();
      ctx.restore();
    }
  }

  // Midship Ship's Boats (RHIBs) / Life-Raft Canisters & UNREP Kingposts
  if (def.tier >= 3 && def.id !== 'zumwalt_destroyer') {
    ctx.fillStyle = '#ea580c';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.ellipse(-halfLen * 0.16, -halfBeam * 0.72, 5.5, 2.2, 0, 0, Math.PI * 2);
    ctx.ellipse(-halfLen * 0.16, halfBeam * 0.72, 5.5, 2.2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (def.tier <= 2) {
    // Open cockpit windshield + twin white life-raft canisters + stern depth charges
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(halfLen * 0.16, -halfBeam * 0.25, 3, halfBeam * 0.5);
    ctx.fillStyle = '#f8fafc';
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 0.8;
    ctx.fillRect(-halfLen * 0.45, -halfBeam * 0.56, 4.5, 2.6);
    ctx.fillRect(-halfLen * 0.45, halfBeam * 0.56 - 2.6, 4.5, 2.6);
    ctx.fillStyle = '#334155';
    ctx.fillRect(-halfLen * 0.82, -halfBeam * 0.34, 4, 2.2);
    ctx.fillRect(-halfLen * 0.82, halfBeam * 0.34 - 2.2, 4, 2.2);
  }

  // 3. Multi-Tiered Armored Superstructure + Aegis Panels + Rangefinders + Bridge Wings + Nav Lights + Funnels
  const cabinLen = halfLen * 0.42;
  const cabinBeam = halfBeam * 0.58;

  // Lower deckhouse shadow & hull
  ctx.fillStyle = 'rgba(2, 6, 23, 0.38)';
  ctx.fillRect(-cabinLen * 0.5 + 3, -cabinBeam * 0.5 + 3, cabinLen, cabinBeam);

  ctx.fillStyle = def.cabinColor;
  ctx.strokeStyle = '#020617';
  ctx.lineWidth = 1.5;
  if (def.id === 'zumwalt_destroyer') {
    // Chamfered stealth composite deckhouse + 4-face integrated SPY panels
    ctx.beginPath();
    ctx.moveTo(cabinLen * 0.58, 0);
    ctx.lineTo(cabinLen * 0.15, cabinBeam * 0.58);
    ctx.lineTo(-cabinLen * 0.55, cabinBeam * 0.45);
    ctx.lineTo(-cabinLen * 0.55, -cabinBeam * 0.45);
    ctx.lineTo(cabinLen * 0.15, -cabinBeam * 0.58);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#64748b';
    ctx.fillRect(cabinLen * 0.18, -cabinBeam * 0.42, 6, 2.5);
    ctx.fillRect(cabinLen * 0.18, cabinBeam * 0.42 - 2.5, 6, 2.5);
  } else {
    ctx.fillRect(-cabinLen * 0.5, -cabinBeam * 0.5, cabinLen, cabinBeam);
    ctx.strokeRect(-cabinLen * 0.5, -cabinBeam * 0.5, cabinLen, cabinBeam);

    // Bridge wings extending cleanly out
    ctx.fillStyle = def.cabinColor;
    ctx.fillRect(cabinLen * 0.16, -cabinBeam * 0.72, cabinLen * 0.16, cabinBeam * 1.44);
    ctx.strokeRect(cabinLen * 0.16, -cabinBeam * 0.72, cabinLen * 0.16, cabinBeam * 1.44);

    // Upper armored superstructure / radar tower
    const upLen = cabinLen * 0.58;
    const upBeam = cabinBeam * 0.72;
    ctx.fillStyle = def.deckColor;
    ctx.fillRect(-upLen * 0.35, -upBeam * 0.5, upLen, upBeam);
    ctx.strokeRect(-upLen * 0.35, -upBeam * 0.5, upLen, upBeam);

    // Optical director rangefinder arms on Dreadnought/Cruisers
    if (def.id === 'battleship' || def.id === 'battlecruiser' || def.id === 'heavy_cruiser') {
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.moveTo(upLen * 0.25, -upBeam * 0.85);
      ctx.lineTo(upLen * 0.25, upBeam * 0.85);
      ctx.stroke();
    }

    // Aegis SPY phased-array radar plaques on Burke/Cruisers
    if (def.id === 'burke_destroyer' || def.id === 'missile_frigate' || def.id === 'arsenal_ship') {
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(upLen * 0.05, -upBeam * 0.55, 5, 2);
      ctx.fillRect(upLen * 0.05, upBeam * 0.55 - 2, 5, 2);
    }

    // Port (red) and Starboard (green) navigation running lights on bridge wings
    if (def.tier >= 2) {
      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.arc(cabinLen * 0.24, -cabinBeam * 0.7, 1.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#22c55e';
      ctx.beginPath();
      ctx.arc(cabinLen * 0.24, cabinBeam * 0.7, 1.4, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Glowing Navigation Bridge Windows
  ctx.fillStyle = '#38bdf8';
  ctx.fillRect(cabinLen * 0.35, -cabinBeam * 0.38, 3, cabinBeam * 0.76);

  // Twin or Single Exhaust Funnel(s) with Dark Grates on Tier 3+ vessels
  if (def.tier >= 3) {
    const stackCount = def.tier >= 5 && def.id !== 'zumwalt_destroyer' ? 2 : 1;
    for (let s = 0; s < stackCount; s++) {
      const fx = -cabinLen * 0.22 - s * (cabinLen * 0.28);
      const rx = Math.max(3.2, cabinLen * 0.11);
      const ry = Math.max(3, cabinBeam * 0.2);

      ctx.fillStyle = '#1e293b';
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.ellipse(fx, 0, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#020617';
      ctx.beginPath();
      ctx.ellipse(fx, 0, rx * 0.62, ry * 0.58, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Spinning Air/Surface Search Radar Scanner on Tier 2+ warships (plus aft mast on T5+)
  if (def.tier >= 2) {
    drawRotatingRadar(ctx, cabinLen * 0.08, 0, Math.max(5, halfBeam * 0.34), waveOffset);
  }
  if (def.tier >= 5) {
    drawRotatingRadar(ctx, -cabinLen * 0.36, 0, Math.max(4, halfBeam * 0.24), -waveOffset * 1.3);
  }
}

function drawRotatingRadar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  waveOffset: number
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(waveOffset * 3.5);
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(-radius, 0);
  ctx.lineTo(radius, 0);
  ctx.stroke();

  ctx.fillStyle = '#38bdf8';
  ctx.beginPath();
  ctx.arc(0, 0, 1.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawTurretSprite(
  ctx: CanvasRenderingContext2D,
  def: (typeof SHIP_CLASSES)[keyof typeof SHIP_CLASSES]['turrets'][0],
  state: ShipEntity['turretStates'][0],
  waveOffset: number,
  halfBeam: number,
  isSub: boolean
) {
  const isReady = state.cooldownTimer <= 0;
  const radius = Math.max(5, Math.min(14, def.caliberMm * 0.026 + 4));
  const barrelLen = radius * 1.8;
  const deckHalf = Math.min(radius, Math.max(4.5, halfBeam * (isSub ? 0.38 : 0.56)));

  // Subtle barrel recoil kickback right after firing
  const elapsedSinceFire = Math.max(0, def.reloadTime - state.cooldownTimer);
  const isJustFired = state.cooldownTimer > 0 && elapsedSinceFire < 0.16 && def.reloadTime > 0.2;
  const recoil = isJustFired ? Math.max(0, 1 - elapsedSinceFire / 0.16) * Math.min(4.5, radius * 0.45) : 0;

  if (def.type === 'torpedo_tube') {
    const w = isSub ? deckHalf * 1.4 : radius * 2;
    const h = isSub ? deckHalf * 0.65 : radius * 1.24;
    ctx.fillStyle = '#1e293b';
    ctx.strokeStyle = isReady ? '#38bdf8' : '#475569';
    ctx.lineWidth = isSub ? 1.1 : 1.6;
    ctx.fillRect(-w * 0.5, -h * 0.5, w, h);
    ctx.strokeRect(-w * 0.5, -h * 0.5, w, h);
    if (!isSub) {
      ctx.strokeStyle = '#0f172a';
      ctx.beginPath();
      ctx.moveTo(-w * 0.5, 0);
      ctx.lineTo(w * 0.5, 0);
      ctx.stroke();
    }
    return;
  }

  if (def.type === 'nuclear_torpedo') {
    const w = deckHalf * 2.1;
    const h = deckHalf * 1.1;
    ctx.fillStyle = '#042f2e';
    ctx.fillRect(-w * 0.5, -h * 0.5, w, h);
    ctx.strokeStyle = isReady ? '#22d3ee' : '#64748b';
    ctx.lineWidth = 1.4;
    ctx.strokeRect(-w * 0.5, -h * 0.5, w, h);
    if (isReady) {
      const pulse = 0.6 + Math.sin(waveOffset * 6) * 0.35;
      ctx.fillStyle = `rgba(74, 222, 128, ${pulse})`;
    } else {
      ctx.fillStyle = '#475569';
    }
    ctx.beginPath();
    ctx.arc(0, 0, Math.max(2, h * 0.32), 0, Math.PI * 2);
    ctx.fill();
    return;
  }

  if (def.type === 'missile_cell') {
    const cellR = Math.min(deckHalf, 9);
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(-cellR, -cellR, cellR * 2, cellR * 2);
    ctx.strokeStyle = isReady ? '#f59e0b' : '#475569';
    ctx.lineWidth = 1.3;
    ctx.strokeRect(-cellR, -cellR, cellR * 2, cellR * 2);
    // VLS cell sub-grid
    ctx.strokeStyle = isReady ? 'rgba(251, 191, 36, 0.5)' : 'rgba(100, 116, 139, 0.35)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(-cellR, 0);
    ctx.lineTo(cellR, 0);
    ctx.moveTo(0, -cellR);
    ctx.lineTo(0, cellR);
    ctx.stroke();
    return;
  }

  if (def.type === 'aa_missile') {
    const samR = Math.min(deckHalf * 0.9, 8);
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(-samR, -samR, samR * 2, samR * 2);
    ctx.strokeStyle = isReady ? '#38bdf8' : '#64748b';
    ctx.lineWidth = 1.4;
    ctx.strokeRect(-samR, -samR, samR * 2, samR * 2);
    ctx.fillStyle = isReady ? '#38bdf8' : '#475569';
    ctx.beginPath();
    ctx.arc(0, 0, samR * 0.44, 0, Math.PI * 2);
    ctx.fill();
    return;
  }

  // CIWS / Main / Secondary Gun Barrels with Recoil, Trunnion Mantlets & Muzzle Brakes
  const isCiws = def.type === 'ciws';
  const barrelStroke = isCiws ? '#f8fafc' : isReady ? '#e2e8f0' : '#94a3b8';
  const barrelWidth = Math.max(1.6, radius * (isCiws ? 0.24 : 0.28));
  ctx.strokeStyle = barrelStroke;
  ctx.lineWidth = barrelWidth;
  ctx.lineCap = 'round';

  const bxStart = radius * 0.35 - recoil;
  const bxEnd = radius * 0.35 + barrelLen - recoil;

  const drawBarrel = (y: number) => {
    ctx.strokeStyle = barrelStroke;
    ctx.lineWidth = barrelWidth;
    ctx.beginPath();
    ctx.moveTo(bxStart, y);
    ctx.lineTo(bxEnd, y);
    ctx.stroke();

    // Blast bag / trunnion collar at gunhouse face
    if (!isCiws) {
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(bxStart - 1, y - barrelWidth * 0.65, 2.8, barrelWidth * 1.3);
    }
    // Bore evacuator / muzzle brake on medium-heavy & main batteries
    if (def.caliberMm >= 127 && !isCiws) {
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(bxEnd - 2.6, y - barrelWidth * 0.68, 2.4, barrelWidth * 1.36);
    }
  };

  if (def.barrels === 1) {
    drawBarrel(0);
  } else if (def.barrels === 2) {
    const spacing = radius * 0.36;
    drawBarrel(-spacing);
    drawBarrel(spacing);
  } else if (def.barrels === 3) {
    const spacing = radius * 0.42;
    drawBarrel(-spacing);
    drawBarrel(0);
    drawBarrel(spacing);
  }

  // Armored Barbette Shadow + Chamfered Gunhouse
  ctx.fillStyle = 'rgba(2, 6, 23, 0.45)';
  ctx.beginPath();
  ctx.arc(1.5, 1.5, radius + 1.5, 0, Math.PI * 2);
  ctx.fill();

  const turretGrad = ctx.createLinearGradient(0, -radius, 0, radius);
  turretGrad.addColorStop(0, isCiws ? '#f1f5f9' : '#64748b');
  turretGrad.addColorStop(1, isCiws ? '#64748b' : '#1e293b');
  ctx.fillStyle = turretGrad;
  ctx.strokeStyle = '#020617';
  ctx.lineWidth = 1.5;

  if (isCiws) {
    ctx.beginPath();
    ctx.arc(0, 0, radius * 0.85, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // R2-D2 Phalanx / Kashtan white radar dome cap
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.arc(-radius * 0.15, 0, radius * 0.36, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // Rangefinder optical ears on heavy cruiser/battleship turrets (>= 203mm)
    if (def.caliberMm >= 203) {
      ctx.fillStyle = '#475569';
      ctx.fillRect(-radius * 0.55, -radius * 1.04, 3.2, radius * 2.08);
    }

    // Chamfered polygonal gunhouse
    ctx.fillStyle = turretGrad;
    ctx.beginPath();
    ctx.moveTo(radius * 0.95, -radius * 0.55);
    ctx.lineTo(radius * 0.95, radius * 0.55);
    ctx.lineTo(-radius * 0.75, radius * 0.85);
    ctx.lineTo(-radius, 0);
    ctx.lineTo(-radius * 0.75, -radius * 0.85);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Gunhouse hatch highlight & roof optic slit
    ctx.fillStyle = 'rgba(226, 232, 240, 0.24)';
    ctx.beginPath();
    ctx.arc(-radius * 0.2, 0, radius * 0.35, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawShipOverheadUI(
  ctx: CanvasRenderingContext2D,
  ship: ShipEntity,
  def: (typeof SHIP_CLASSES)[keyof typeof SHIP_CLASSES],
  player: ShipEntity | null,
  waveOffset: number
) {
  const yOffset = -def.beam * 0.9 - 22;
  const barW = Math.max(52, def.length * 0.55);
  const barH = 5.5;

  ctx.font = '600 11px system-ui, sans-serif';
  ctx.textAlign = 'center';

  let nameColor = ship.isPlayer ? '#38bdf8' : '#e2e8f0';
  let teamTag = '';
  if (ship.team === 'blue') {
    nameColor = '#38bdf8';
    teamTag = ' [BLUE]';
  } else if (ship.team === 'red') {
    nameColor = '#f43f5e';
    teamTag = ' [RED]';
  }

  if (ship.isPlayer) {
    ctx.font = 'bold 12px monospace';
    const labelText = `★ [YOU · TIER ${def.tier}] ${ship.name.toUpperCase()}${teamTag}`;
    const textWidth = ctx.measureText(labelText).width;
    ctx.fillStyle = 'rgba(2, 6, 23, 0.88)';
    ctx.fillRect(ship.x - textWidth / 2 - 7, ship.y + yOffset - 21, textWidth + 14, 17);
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 1.2;
    ctx.strokeRect(ship.x - textWidth / 2 - 7, ship.y + yOffset - 21, textWidth + 14, 17);

    ctx.fillStyle = '#38bdf8';
    ctx.fillText(labelText, ship.x, ship.y + yOffset - 8);
  } else if (ship.isHuman) {
    ctx.font = 'bold 11px monospace';
    ctx.fillStyle = nameColor;
    ctx.fillText(`★ ${ship.name} [HUMAN · T${def.tier}]${teamTag}`, ship.x, ship.y + yOffset - 7);
  } else {
    ctx.fillStyle = nameColor;
    ctx.fillText(`${ship.name} [T${def.tier}]${teamTag}`, ship.x, ship.y + yOffset - 7);
  }

  const hasActiveShield = !!(ship.isPlayer && ship.spawnProtectionTimer && ship.spawnProtectionTimer > 0);
  if (hasActiveShield) {
    ctx.fillStyle = '#38bdf8';
    ctx.font = '700 9px system-ui, sans-serif';
    ctx.fillText(`[SHIELD: ${Math.ceil(ship.spawnProtectionTimer!)}s]`, ship.x, ship.y + yOffset - 28);
  }

  const allegiance = getShipAllegiance(ship, player);
  const arrowTipY = ship.isPlayer
    ? hasActiveShield
      ? ship.y + yOffset - 41
      : ship.y + yOffset - 26
    : ship.y + yOffset - 20;

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(ship.x, arrowTipY);
  ctx.lineTo(ship.x - 6, arrowTipY - 9);
  ctx.lineTo(ship.x, arrowTipY - 7);
  ctx.lineTo(ship.x + 6, arrowTipY - 9);
  ctx.closePath();
  ctx.fillStyle = allegiance === 'ally' ? '#38bdf8' : '#ef4444';
  ctx.fill();
  ctx.strokeStyle = '#020617';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.restore();

  // Beveled HP Bar
  const hpRatio = Math.max(0, Math.min(1, ship.hp / ship.maxHp));
  ctx.fillStyle = 'rgba(2, 6, 23, 0.85)';
  ctx.fillRect(ship.x - barW / 2, ship.y + yOffset, barW, barH);

  ctx.fillStyle = hpRatio > 0.5 ? '#22c55e' : hpRatio > 0.25 ? '#eab308' : '#ef4444';
  ctx.fillRect(ship.x - barW / 2, ship.y + yOffset, barW * hpRatio, barH);

  // Top highlight strip on HP bar
  ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
  ctx.fillRect(ship.x - barW / 2, ship.y + yOffset, barW * hpRatio, 1.5);

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.24)';
  ctx.lineWidth = 1;
  ctx.strokeRect(ship.x - barW / 2, ship.y + yOffset, barW, barH);

  if (ship.isSubmerged) {
    const oxyRatio = (ship.oxygen ?? 100) / 100;
    ctx.fillStyle = '#06b6d4';
    ctx.fillRect(ship.x - barW / 2, ship.y + yOffset + barH + 2, barW * oxyRatio, 2.5);
  }

  // Manual Air Strike Target Lock Dual-Ring Reticle
  if (player && player.manualTargetId === ship.id) {
    const pulse = 1 + Math.sin(waveOffset * 7) * 0.08;
    const lockR = Math.max(def.length * 0.6, 54) * pulse;
    ctx.save();
    ctx.translate(ship.x, ship.y);
    ctx.rotate(waveOffset * 1.4);
    ctx.strokeStyle = '#f43f5e';
    ctx.lineWidth = 2.4;
    ctx.setLineDash([12, 6]);
    ctx.beginPath();
    ctx.arc(0, 0, lockR, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.rotate(-waveOffset * 2.8);
    ctx.strokeStyle = 'rgba(251, 113, 133, 0.65)';
    ctx.lineWidth = 1.4;
    ctx.setLineDash([5, 7]);
    ctx.beginPath();
    ctx.arc(0, 0, lockR * 0.82, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.restore();

    ctx.save();
    ctx.translate(ship.x, ship.y);
    ctx.font = 'bold 10px monospace';
    ctx.fillStyle = '#fda4af';
    ctx.textAlign = 'center';
    ctx.fillText('AIR STRIKE LOCK', 0, lockR + 15);
    ctx.restore();
  }
}
