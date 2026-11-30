/**
 * Next-Level Weapons, Projectiles, Nuclear Torpedoes, Aircraft, Particles & Reticle Renderer
 */

import { Aircraft, Particle, Projectile, ShipEntity } from '../types';

export function drawSonarSweep(ctx: CanvasRenderingContext2D, ships: ShipEntity[], phase: number) {
  const normPhase = ((phase % 1) + 1) % 1;
  const pulseR = Math.max(1, normPhase * 720);
  const alpha = Math.max(0, (1 - normPhase) * 0.32);

  for (const ship of ships) {
    if (
      ship.classId === 'attack_sub_i' ||
      ship.classId === 'hunter_sub_ii' ||
      ship.classId === 'ohio_sub' ||
      ship.classId === 'rf_belgorod' ||
      ship.classId === 'burke_destroyer' ||
      ship.classId === 'corvette'
    ) {
      ctx.strokeStyle = `rgba(34, 211, 238, ${alpha})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(ship.x, ship.y, pulseR, 0, Math.PI * 2);
      ctx.stroke();

      if (pulseR > 45) {
        ctx.strokeStyle = `rgba(34, 211, 238, ${alpha * 0.38})`;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(ship.x, ship.y, pulseR - 22, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
  }
}

export function drawProjectileSprite(
  ctx: CanvasRenderingContext2D,
  p: Projectile,
  waveOffset: number
) {
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(p.heading);

  if (p.type === 'torpedo') {
    if (p.isNuclear) {
      // Poseidon Nuclear-Powered Heavy Torpedo
      const radPulse = (waveOffset * 2.4) % 1;
      const ringR = 20 + radPulse * 16;

      // Cherenkov underwater glow aura
      const auraGrad = ctx.createRadialGradient(0, 0, 2, 0, 0, 28);
      auraGrad.addColorStop(0, 'rgba(74, 222, 128, 0.34)');
      auraGrad.addColorStop(0.55, 'rgba(34, 211, 238, 0.16)');
      auraGrad.addColorStop(1, 'rgba(34, 211, 238, 0)');
      ctx.fillStyle = auraGrad;
      ctx.beginPath();
      ctx.arc(0, 0, 28, 0, Math.PI * 2);
      ctx.fill();

      // Expanding radiation pulse ring
      ctx.strokeStyle = `rgba(74, 222, 128, ${Math.max(0.18, 0.78 - radPulse * 0.6)})`;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(0, 0, ringR, 0, Math.PI * 2);
      ctx.stroke();

      // Counter-rotating radiation hazard dashed ring
      ctx.save();
      ctx.rotate(waveOffset * 2.5);
      ctx.strokeStyle = 'rgba(34, 211, 238, 0.65)';
      ctx.lineWidth = 1.6;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.arc(0, 0, 20, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();

      // Shrouded pump-jet & cruciform tail fins
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(-22, -8, 6, 16);
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(-23, -3.5, 2.5, 7);

      // Armored stealth hull (36x10)
      const hullGrad = ctx.createLinearGradient(0, -5, 0, 5);
      hullGrad.addColorStop(0, '#1e293b');
      hullGrad.addColorStop(0.5, '#090f1d');
      hullGrad.addColorStop(1, '#020617');
      ctx.fillStyle = hullGrad;
      ctx.strokeStyle = '#22d3ee';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(-18, -4.5);
      ctx.lineTo(15, -5);
      ctx.lineTo(23.5, 0);
      ctx.lineTo(15, 5);
      ctx.lineTo(-18, 4.5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Cherenkov green-cyan reactor coolant vents
      ctx.fillStyle = '#4ade80';
      ctx.fillRect(-9, -3.2, 7, 6.4);
      ctx.fillStyle = '#22d3ee';
      ctx.fillRect(1, -3.2, 4.5, 6.4);

      // Nuclear warhead hazard nosecone
      ctx.fillStyle = '#f97316';
      ctx.beginPath();
      ctx.moveTo(15, -4.6);
      ctx.lineTo(23.5, 0);
      ctx.lineTo(15, 4.6);
      ctx.closePath();
      ctx.fill();
    } else {
      // Standard 533mm Heavyweight Torpedo
      ctx.fillStyle = 'rgba(186, 230, 253, 0.28)';
      ctx.beginPath();
      ctx.ellipse(-16, 0, 7, 3.2, 0, 0, Math.PI * 2);
      ctx.fill();

      // Brass propeller blades
      const propSpin = Math.sin(waveOffset * 32) * 3.8;
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(-14, -propSpin);
      ctx.lineTo(-14, propSpin);
      ctx.stroke();

      // Metallic torpedo body
      const tGrad = ctx.createLinearGradient(0, -3, 0, 3);
      tGrad.addColorStop(0, '#7dd3fc');
      tGrad.addColorStop(0.5, '#38bdf8');
      tGrad.addColorStop(1, '#0369a1');
      ctx.fillStyle = tGrad;
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 0.9;
      ctx.fillRect(-12, -3, 22, 6);
      ctx.strokeRect(-12, -3, 22, 6);

      // Red acoustic warhead cap
      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.moveTo(10, -3);
      ctx.arc(10, 0, 3, -Math.PI / 2, Math.PI / 2);
      ctx.closePath();
      ctx.fill();
    }
  } else if (p.type === 'air_missile') {
    // Air-to-Surface Micro-Missile with swept fins & flame diamond
    const flameLen = 6 + ((Math.sin(waveOffset * 48 + p.x) * 0.5 + 0.5) * 4);
    ctx.fillStyle = '#fb923c';
    ctx.beginPath();
    ctx.moveTo(-6, -1.8);
    ctx.lineTo(-6 - flameLen, 0);
    ctx.lineTo(-6, 1.8);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#fef08a';
    ctx.beginPath();
    ctx.moveTo(-6, -0.9);
    ctx.lineTo(-6 - flameLen * 0.55, 0);
    ctx.lineTo(-6, 0.9);
    ctx.closePath();
    ctx.fill();

    // Swept mid-body wings
    ctx.fillStyle = '#64748b';
    ctx.beginPath();
    ctx.moveTo(1, -1.5);
    ctx.lineTo(-3, -4.5);
    ctx.lineTo(-4.5, -1.5);
    ctx.moveTo(1, 1.5);
    ctx.lineTo(-3, 4.5);
    ctx.lineTo(-4.5, 1.5);
    ctx.fill();

    ctx.fillStyle = '#f8fafc';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 0.8;
    ctx.fillRect(-6, -1.6, 11.5, 3.2);
    ctx.strokeRect(-6, -1.6, 11.5, 3.2);

    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.moveTo(5.5, -1.6);
    ctx.lineTo(9.2, 0);
    ctx.lineTo(5.5, 1.6);
    ctx.closePath();
    ctx.fill();
  } else if (p.type === 'missile') {
    // Supersonic Anti-Ship Cruise Missile with Mach Shock Diamonds
    const flicker = Math.sin(waveOffset * 55 + p.x * 0.1) * 0.5 + 0.5;
    const plumeLen = 12 + flicker * 8;

    // Outer booster glow
    const flameGrad = ctx.createRadialGradient(-18, 0, 1, -18, 0, plumeLen + 4);
    flameGrad.addColorStop(0, 'rgba(250, 204, 21, 0.75)');
    flameGrad.addColorStop(0.5, 'rgba(249, 115, 22, 0.45)');
    flameGrad.addColorStop(1, 'rgba(249, 115, 22, 0)');
    ctx.fillStyle = flameGrad;
    ctx.beginPath();
    ctx.arc(-18, 0, plumeLen + 4, 0, Math.PI * 2);
    ctx.fill();

    // Outer orange flame cone
    ctx.fillStyle = '#f97316';
    ctx.beginPath();
    ctx.moveTo(-16, -3.2);
    ctx.lineTo(-16 - plumeLen, 0);
    ctx.lineTo(-16, 3.2);
    ctx.closePath();
    ctx.fill();

    // Incandescent shock diamond inner core
    ctx.fillStyle = '#fef08a';
    ctx.beginPath();
    ctx.moveTo(-16, -1.7);
    ctx.lineTo(-16 - plumeLen * 0.58, 0);
    ctx.lineTo(-16, 1.7);
    ctx.closePath();
    ctx.fill();

    // Swept mid-body cruise wings
    ctx.fillStyle = '#64748b';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(3, -3);
    ctx.lineTo(-4, -9.5);
    ctx.lineTo(-7, -9.5);
    ctx.lineTo(-4, -3);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(3, 3);
    ctx.lineTo(-4, 9.5);
    ctx.lineTo(-7, 9.5);
    ctx.lineTo(-4, 3);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Delta guidance tail fins
    ctx.fillStyle = '#334155';
    ctx.beginPath();
    ctx.moveTo(-14, -3);
    ctx.lineTo(-18.5, -7.2);
    ctx.lineTo(-10.5, -3);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-14, 3);
    ctx.lineTo(-18.5, 7.2);
    ctx.lineTo(-10.5, 3);
    ctx.fill();

    // Sculpted supersonic fuselage
    const mGrad = ctx.createLinearGradient(0, -3.2, 0, 3.2);
    mGrad.addColorStop(0, '#ffffff');
    mGrad.addColorStop(0.6, '#e2e8f0');
    mGrad.addColorStop(1, '#94a3b8');
    ctx.fillStyle = mGrad;
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1;
    ctx.fillRect(-16, -3.2, 26, 6.4);
    ctx.strokeRect(-16, -3.2, 26, 6.4);

    // Tactical orange warhead band
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(5, -3.1, 3, 6.2);

    // Radome nosecone
    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.moveTo(10, -3.2);
    ctx.lineTo(18.5, 0);
    ctx.lineTo(10, 3.2);
    ctx.closePath();
    ctx.fill();
  } else if (p.type === 'aa_missile') {
    // High-Velocity Cyan-White SAM Interceptor
    const plume = 8 + (Math.sin(waveOffset * 52 + p.y) * 0.5 + 0.5) * 5;
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.moveTo(-12, -2.2);
    ctx.lineTo(-12 - plume, 0);
    ctx.lineTo(-12, 2.2);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#f0f9ff';
    ctx.beginPath();
    ctx.moveTo(-12, -1);
    ctx.lineTo(-12 - plume * 0.5, 0);
    ctx.lineTo(-12, 1);
    ctx.closePath();
    ctx.fill();

    // Stabilizer fins
    ctx.fillStyle = '#0284c7';
    ctx.beginPath();
    ctx.moveTo(-9, -2);
    ctx.lineTo(-13, -5);
    ctx.lineTo(-6, -2);
    ctx.moveTo(-9, 2);
    ctx.lineTo(-13, 5);
    ctx.lineTo(-6, 2);
    ctx.fill();

    ctx.fillStyle = '#e0f2fe';
    ctx.fillRect(-12, -2, 20, 4);
    ctx.fillStyle = '#0284c7';
    ctx.beginPath();
    ctx.moveTo(8, -2);
    ctx.lineTo(14.5, 0);
    ctx.lineTo(8, 2);
    ctx.closePath();
    ctx.fill();
  } else if (p.type === 'decoy') {
    // Acoustic Anti-Guiding Sonar Decoy Buoy
    const pulse = (waveOffset * 1.9) % 1;
    ctx.strokeStyle = `rgba(34, 211, 238, ${Math.max(0.14, 0.72 - pulse * 0.6)})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 12 + pulse * 36, 0, Math.PI * 2);
    ctx.stroke();

    ctx.save();
    ctx.rotate(-waveOffset * 3);
    ctx.strokeStyle = 'rgba(34, 211, 238, 0.5)';
    ctx.lineWidth = 1.3;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.arc(0, 0, 26, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();

    ctx.fillStyle = '#0f172a';
    ctx.strokeStyle = '#22d3ee';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(0, 0, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#67e8f9';
    ctx.beginPath();
    ctx.arc(0, 0, 2.2, 0, Math.PI * 2);
    ctx.fill();
  } else if (p.type === 'depth_charge') {
    ctx.fillStyle = '#334155';
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 1.4;
    ctx.fillRect(-5, -3.5, 10, 7);
    ctx.strokeRect(-5, -3.5, 10, 7);
  } else {
    // Incandescent Artillery Shell & Rapid CIWS Tracer
    const isCiws = p.caliber <= 35;
    const tracerLen = Math.min(28, p.caliber * 0.085 + 9);
    const width = Math.max(2, p.caliber * 0.02);

    // Tapered glowing tracer streak
    const grad = ctx.createLinearGradient(-tracerLen, 0, tracerLen * 0.45, 0);
    if (isCiws) {
      grad.addColorStop(0, 'rgba(250, 204, 21, 0)');
      grad.addColorStop(0.55, 'rgba(253, 224, 71, 0.85)');
      grad.addColorStop(1, '#ffffff');
    } else {
      grad.addColorStop(0, 'rgba(249, 115, 22, 0)');
      grad.addColorStop(0.45, 'rgba(251, 146, 60, 0.92)');
      grad.addColorStop(0.82, '#fde047');
      grad.addColorStop(1, '#ffffff');
    }

    ctx.strokeStyle = grad;
    ctx.lineWidth = width;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-tracerLen, 0);
    ctx.lineTo(tracerLen * 0.45, 0);
    ctx.stroke();

    // Hot incandescent tip
    ctx.fillStyle = '#fffbeb';
    ctx.beginPath();
    ctx.arc(tracerLen * 0.42, 0, Math.max(1.3, width * 0.48), 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();

  // Unrotated micro health bar above damaged incoming missiles
  if ((p.type === 'missile' || p.type === 'air_missile') && p.maxHp && p.hp !== undefined && p.hp < p.maxHp) {
    const ratio = Math.max(0, Math.min(1, p.hp / p.maxHp));
    const barW = p.type === 'air_missile' ? 18 : 24;
    const barH = 3;
    ctx.save();
    ctx.fillStyle = 'rgba(2, 6, 23, 0.88)';
    ctx.fillRect(p.x - barW / 2, p.y - 14, barW, barH);
    ctx.fillStyle = ratio > 0.5 ? '#22c55e' : ratio > 0.25 ? '#eab308' : '#ef4444';
    ctx.fillRect(p.x - barW / 2, p.y - 14, barW * ratio, barH);
    ctx.restore();
  }
}

export function drawAircraftSprite(
  ctx: CanvasRenderingContext2D,
  plane: Aircraft,
  waveOffset: number
) {
  ctx.save();
  ctx.translate(plane.x, plane.y);

  const altOffset = 6 + (plane.altitude ?? 0.6) * 6;

  // Sea-surface altitude shadow
  ctx.fillStyle = 'rgba(2, 6, 23, 0.26)';
  ctx.beginPath();
  ctx.ellipse(altOffset, altOffset + 2, 13, 8, plane.heading, 0, Math.PI * 2);
  ctx.fill();

  ctx.save();
  ctx.rotate(plane.heading);

  const primaryColor = plane.isPlayerOwned ? '#38bdf8' : '#f43f5e';
  const bodyColor = plane.isPlayerOwned ? '#e2e8f0' : '#475569';
  const trimColor = plane.isPlayerOwned ? '#0284c7' : '#9f1239';

  if (plane.type === 'seahawk_heli') {
    // MH-60R Seahawk ASW Helicopter
    ctx.fillStyle = bodyColor;
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.2;

    // Tail boom & vertical fin
    ctx.fillRect(-14, -1.6, 8, 3.2);
    ctx.strokeRect(-14, -1.6, 8, 3.2);
    ctx.fillRect(-15, -4.5, 2.2, 9);

    // Sculpted fuselage pod
    ctx.beginPath();
    ctx.ellipse(2, 0, 10.5, 4.8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Naval insignia stripe
    ctx.fillStyle = trimColor;
    ctx.fillRect(-4, -3.5, 3, 7);

    // Tinted cockpit canopy + chin FLIR pod
    ctx.fillStyle = primaryColor;
    ctx.beginPath();
    ctx.arc(7.5, 0, 3.1, -Math.PI / 2, Math.PI / 2);
    ctx.fill();
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(11.8, 0, 1.3, 0, Math.PI * 2);
    ctx.fill();

    // Translucent blurred main rotor disc
    ctx.fillStyle = 'rgba(226, 232, 240, 0.14)';
    ctx.strokeStyle = 'rgba(226, 232, 240, 0.28)';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.arc(1, 0, 15, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Spinning 4-blade rotor
    ctx.save();
    ctx.translate(1, 0);
    ctx.rotate(waveOffset * 20);
    ctx.strokeStyle = 'rgba(241, 245, 249, 0.88)';
    ctx.lineWidth = 1.7;
    ctx.beginPath();
    ctx.moveTo(-14.5, 0);
    ctx.lineTo(14.5, 0);
    ctx.moveTo(0, -14.5);
    ctx.lineTo(0, 14.5);
    ctx.stroke();
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(0, 0, 2.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  } else if (plane.type === 'super_hornet') {
    // F/A-18E/F Super Hornet Twin-Jet Carrier Strike Fighter
    const burner = 6 + (Math.sin(waveOffset * 46 + plane.x) * 0.5 + 0.5) * 4;

    // Twin afterburners
    ctx.fillStyle = '#f97316';
    for (const ey of [-2.1, 2.1]) {
      ctx.beginPath();
      ctx.moveTo(-12, ey - 1.3);
      ctx.lineTo(-12 - burner, ey);
      ctx.lineTo(-12, ey + 1.3);
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillStyle = '#fde047';
    for (const ey of [-2.1, 2.1]) {
      ctx.beginPath();
      ctx.moveTo(-12, ey - 0.6);
      ctx.lineTo(-12 - burner * 0.55, ey);
      ctx.lineTo(-12, ey + 0.6);
      ctx.closePath();
      ctx.fill();
    }

    // Swept main wings + wingtip Sidewinder rails
    ctx.fillStyle = bodyColor;
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(6, 0);
    ctx.lineTo(-5, -16);
    ctx.lineTo(-9.5, -16);
    ctx.lineTo(-6.5, 0);
    ctx.lineTo(-9.5, 16);
    ctx.lineTo(-5, 16);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Horizontal rear stabilizers
    ctx.beginPath();
    ctx.moveTo(-9, 0);
    ctx.lineTo(-13.5, -7);
    ctx.lineTo(-15.5, -7);
    ctx.lineTo(-12.5, 0);
    ctx.lineTo(-15.5, 7);
    ctx.lineTo(-13.5, 7);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Wingtip missile rails
    ctx.fillStyle = primaryColor;
    ctx.fillRect(-9.5, -16.8, 6.5, 1.4);
    ctx.fillRect(-9.5, 15.4, 6.5, 1.4);

    // Fuselage & nose radome
    ctx.fillStyle = bodyColor;
    ctx.beginPath();
    ctx.moveTo(-12.5, -2.8);
    ctx.lineTo(10, -2.2);
    ctx.lineTo(18.5, 0);
    ctx.lineTo(10, 2.2);
    ctx.lineTo(-12.5, 2.8);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Squadron stripe + canted twin vertical tails
    ctx.fillStyle = trimColor;
    ctx.fillRect(-11.5, -3.5, 4, 1.5);
    ctx.fillRect(-11.5, 2.0, 4, 1.5);

    // Bubble canopy glass
    ctx.fillStyle = primaryColor;
    ctx.beginPath();
    ctx.ellipse(7, 0, 4.2, 1.4, 0, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // Classic Midway Carrier Prop Fighter / Torpedo Bomber
    const isTorp = plane.type === 'torpedo_bomber';
    const wingSpan = isTorp ? 17 : 14;

    // Propeller blur arc
    ctx.strokeStyle = 'rgba(226, 232, 240, 0.55)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(12.5, -5.5);
    ctx.lineTo(12.5, 5.5);
    ctx.stroke();

    // Tapered wings + tailplane
    ctx.fillStyle = bodyColor;
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(4, -wingSpan);
    ctx.lineTo(-1, -wingSpan);
    ctx.lineTo(-3, -2.5);
    ctx.lineTo(-3, 2.5);
    ctx.lineTo(-1, wingSpan);
    ctx.lineTo(4, wingSpan);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Rear stabilizer
    ctx.fillRect(-12, -5.5, 3, 11);

    // Fuselage
    ctx.fillStyle = primaryColor;
    ctx.beginPath();
    ctx.ellipse(0, 0, 11.5, 2.8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Canopy
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.ellipse(2, 0, 3.2, 1.5, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();

  // Compact aircraft HP bar when damaged
  if (plane.hp < plane.maxHp) {
    const ratio = Math.max(0, plane.hp / plane.maxHp);
    ctx.fillStyle = 'rgba(2, 6, 23, 0.88)';
    ctx.fillRect(-10, -19, 20, 3);
    ctx.fillStyle = ratio > 0.5 ? '#22c55e' : '#ef4444';
    ctx.fillRect(-10, -19, 20 * ratio, 3);
  }

  ctx.restore();
}

export function drawParticlesBatch(ctx: CanvasRenderingContext2D, particles: Particle[]) {
  ctx.save();
  for (const p of particles) {
    if (p.alpha <= 0.01) continue;
    const r = Math.max(0.6, p.size);

    if (p.type === 'shockwave') {
      ctx.globalAlpha = p.alpha;
      ctx.strokeStyle = p.color;
      ctx.lineWidth = 3.8;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.stroke();

      if (r > 12) {
        ctx.globalAlpha = p.alpha * 0.45;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(p.x, p.y, r * 0.84, 0, Math.PI * 2);
        ctx.stroke();
      }
    } else if (p.type === 'wake') {
      // Soft frothy seafoam puff + partial wave-crest wisp (no hard bubble circles)
      ctx.globalAlpha = p.alpha * 0.28;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r * 0.92, 0, Math.PI * 2);
      ctx.fill();

      ctx.globalAlpha = p.alpha * 0.48;
      ctx.strokeStyle = '#e0f2fe';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      const arcStart = (p.x + p.y) * 0.05;
      ctx.arc(p.x, p.y, r, arcStart, arcStart + Math.PI * 0.85);
      ctx.stroke();
    } else if (p.type === 'splash') {
      // Water-column miss or impact splash: bright foam center + expanding surf ring
      ctx.globalAlpha = p.alpha * 0.75;
      ctx.strokeStyle = 'rgba(186, 230, 253, 0.88)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r * 1.15, 0, Math.PI * 2);
      ctx.stroke();

      ctx.globalAlpha = p.alpha * 0.9;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, Math.max(1.5, r * 0.42), 0, Math.PI * 2);
      ctx.fill();
    } else if (p.type === 'fire') {
      // Soft radial fireball / muzzle blast
      ctx.globalAlpha = p.alpha;
      const grad = ctx.createRadialGradient(p.x, p.y, 0.5, p.x, p.y, r);
      grad.addColorStop(0, '#fffbeb');
      grad.addColorStop(0.38, p.color);
      grad.addColorStop(1, 'rgba(249, 115, 22, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.fill();
    } else if (p.type === 'spark') {
      ctx.globalAlpha = p.alpha;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.fill();

      ctx.globalAlpha = p.alpha * 0.85;
      ctx.fillStyle = '#fef9c3';
      ctx.beginPath();
      ctx.arc(p.x, p.y, Math.max(1, r * 0.42), 0, Math.PI * 2);
      ctx.fill();
    } else if (p.type === 'bubble') {
      ctx.globalAlpha = p.alpha * 0.85;
      ctx.strokeStyle = p.color;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      // Smoke cloud
      ctx.globalAlpha = p.alpha * 0.8;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

export function drawAimReticle(
  ctx: CanvasRenderingContext2D,
  player: ShipEntity,
  reticle: { x: number; y: number }
) {
  const dx = reticle.x - player.x;
  const dy = reticle.y - player.y;
  const distMeters = Math.round(Math.hypot(dx, dy));

  ctx.save();
  // Tactical dotted fire-control vector line
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.26)';
  ctx.lineWidth = 1.2;
  ctx.setLineDash([6, 7]);
  ctx.beginPath();
  ctx.moveTo(player.x, player.y);
  ctx.lineTo(reticle.x, reticle.y);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.translate(reticle.x, reticle.y);

  // Outer rangefinder circle
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.88)';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.arc(0, 0, 17, 0, Math.PI * 2);
  ctx.stroke();

  // Inner precision dot
  ctx.fillStyle = '#7dd3fc';
  ctx.beginPath();
  ctx.arc(0, 0, 2, 0, Math.PI * 2);
  ctx.fill();

  // Crosshair ticks
  const tickLen = 7;
  ctx.beginPath();
  ctx.moveTo(0, -23); ctx.lineTo(0, -23 + tickLen);
  ctx.moveTo(0, 23); ctx.lineTo(0, 23 - tickLen);
  ctx.moveTo(-23, 0); ctx.lineTo(-23 + tickLen, 0);
  ctx.moveTo(23, 0); ctx.lineTo(23 - tickLen, 0);
  ctx.stroke();

  // Crisp tactical range readout
  ctx.font = '700 10px monospace';
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(2, 6, 23, 0.72)';
  ctx.fillRect(-24, 26, 48, 13);
  ctx.fillStyle = '#7dd3fc';
  ctx.fillText(`${distMeters}m`, 0, 36);

  ctx.restore();
}
