import { ShipWakeTrail, WakeNode } from '../wakePhysics';

/**
 * Renders physically simulated world-space Kelvin V-wakes, diverging wave crests,
 * transverse ripples, and twin-screw propeller wash decoupled from current ship heading.
 */
export function drawWakeTrails(
  ctx: CanvasRenderingContext2D,
  trails: Map<string, ShipWakeTrail>,
  viewLeft: number,
  viewRight: number,
  viewTop: number,
  viewBottom: number,
  waveOffset: number
): void {
  const pad = 140;

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  for (const trail of trails.values()) {
    const nodes = trail.nodes;
    if (nodes.length < 2) continue;

    // Quick bounding-box visibility check
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i];
      if (n.portX < minX) minX = n.portX;
      if (n.stbdX < minX) minX = n.stbdX;
      if (n.sternX < minX) minX = n.sternX;
      if (n.portX > maxX) maxX = n.portX;
      if (n.stbdX > maxX) maxX = n.stbdX;
      if (n.sternX > maxX) maxX = n.sternX;

      if (n.portY < minY) minY = n.portY;
      if (n.stbdY < minY) minY = n.stbdY;
      if (n.sternY < minY) minY = n.sternY;
      if (n.portY > maxY) maxY = n.portY;
      if (n.stbdY > maxY) maxY = n.stbdY;
      if (n.sternY > maxY) maxY = n.sternY;
    }

    if (
      maxX + pad < viewLeft ||
      minX - pad > viewRight ||
      maxY + pad < viewTop ||
      minY - pad > viewBottom
    ) {
      continue;
    }

    // Split nodes into continuous chains at teleport/dive gaps
    let segStart = 0;
    for (let i = 1; i <= nodes.length; i++) {
      const isEnd = i === nodes.length || nodes[i].gapBefore;
      if (!isEnd) continue;

      if (i - segStart >= 2) {
        drawWakeChain(ctx, nodes, segStart, i, waveOffset);
      }
      segStart = i;
    }
  }

  ctx.restore();
}

function drawWakeChain(
  ctx: CanvasRenderingContext2D,
  nodes: WakeNode[],
  startIdx: number,
  endIdx: number,
  waveOffset: number
): void {
  // 1. Feathered interior turbulent water sheet between port & starboard Kelvin arms
  for (let i = startIdx; i < endIdx - 1; i++) {
    const a = nodes[i];
    const b = nodes[i + 1];
    const fadeA = Math.max(0, 1 - a.age / a.maxAge);
    const fadeB = Math.max(0, 1 - b.age / b.maxAge);
    const fade = (fadeA + fadeB) * 0.5;
    if (fade <= 0.02) continue;

    const energy = Math.min(1, (a.speedNorm + b.speedNorm) * 0.5);
    const sheetAlpha = Math.pow(fade, 1.35) * 0.14 * energy;
    if (sheetAlpha > 0.005) {
      ctx.fillStyle = `rgba(125, 211, 252, ${sheetAlpha})`;
      ctx.beginPath();
      ctx.moveTo(a.portX, a.portY);
      ctx.lineTo(b.portX, b.portY);
      ctx.lineTo(b.stbdX, b.stbdY);
      ctx.lineTo(a.stbdX, a.stbdY);
      ctx.closePath();
      ctx.fill();
    }
  }

  // 2. Diverging Kelvin bow/shoulder wave crests (outer soft swell + inner crisp foam crest)
  for (let i = startIdx; i < endIdx - 1; i++) {
    const a = nodes[i];
    const b = nodes[i + 1];
    const fadeA = Math.max(0, 1 - a.age / a.maxAge);
    const fadeB = Math.max(0, 1 - b.age / b.maxAge);
    const fade = (fadeA + fadeB) * 0.5;
    if (fade <= 0.02) continue;

    const energy = Math.min(1.15, (a.speedNorm + b.speedNorm) * 0.55);
    const beamScale = Math.max(0.8, Math.min(1.7, a.halfBeam / 14));
    const outerWidth = (2.6 + (1 - fade) * 3.8) * beamScale;
    const innerWidth = (1.1 + (1 - fade) * 1.1) * beamScale;

    // Outer translucent swell refraction band
    const outerAlpha = Math.pow(fade, 1.25) * 0.24 * energy;
    ctx.strokeStyle = `rgba(125, 211, 252, ${outerAlpha})`;
    ctx.lineWidth = outerWidth;
    ctx.beginPath();
    ctx.moveTo(a.portX, a.portY);
    ctx.lineTo(b.portX, b.portY);
    ctx.moveTo(a.stbdX, a.stbdY);
    ctx.lineTo(b.stbdX, b.stbdY);
    ctx.stroke();

    // Inner bright seafoam crest along diverging wave arms
    const crestAlpha = Math.pow(fade, 1.45) * 0.44 * energy;
    ctx.strokeStyle = `rgba(224, 242, 254, ${crestAlpha})`;
    ctx.lineWidth = innerWidth;
    ctx.beginPath();
    ctx.moveTo(a.portX, a.portY);
    ctx.lineTo(b.portX, b.portY);
    ctx.moveTo(a.stbdX, a.stbdY);
    ctx.lineTo(b.stbdX, b.stbdY);
    ctx.stroke();
  }

  // 3. Twin-screw propeller-wash ribbons & churning aerated stern turbulence
  for (let i = startIdx; i < endIdx - 1; i++) {
    const a = nodes[i];
    const b = nodes[i + 1];
    const fadeA = Math.max(0, 1 - a.age / a.maxAge);
    const fadeB = Math.max(0, 1 - b.age / b.maxAge);
    const fade = (fadeA + fadeB) * 0.5;
    if (fade <= 0.03) continue;

    const energy = Math.min(1.2, (a.speedNorm + b.speedNorm) * 0.6);
    const aNormX = -Math.sin(a.heading);
    const aNormY = Math.cos(a.heading);
    const bNormX = -Math.sin(b.heading);
    const bNormY = Math.cos(b.heading);

    const spreadA = a.halfBeam * (0.28 + (1 - fadeA) * 0.34);
    const spreadB = b.halfBeam * (0.28 + (1 - fadeB) * 0.34);

    // Wide aerated turquoise prop-wash core
    const washAlpha = Math.pow(fade, 1.35) * 0.28 * energy;
    ctx.strokeStyle = `rgba(186, 230, 253, ${washAlpha})`;
    ctx.lineWidth = Math.max(3, (a.propRadius + b.propRadius) * 0.68);
    ctx.beginPath();
    ctx.moveTo(a.sternX, a.sternY);
    ctx.lineTo(b.sternX, b.sternY);
    ctx.stroke();

    // Twin aerated whitewater screw streams
    const twinAlpha = Math.pow(fade, 1.5) * 0.42 * energy;
    ctx.strokeStyle = `rgba(248, 250, 252, ${twinAlpha})`;
    ctx.lineWidth = Math.max(1.4, (a.propRadius + b.propRadius) * 0.24);
    ctx.beginPath();
    ctx.moveTo(a.sternX - aNormX * spreadA, a.sternY - aNormY * spreadA);
    ctx.lineTo(b.sternX - bNormX * spreadB, b.sternY - bNormY * spreadB);
    ctx.moveTo(a.sternX + aNormX * spreadA, a.sternY + aNormY * spreadA);
    ctx.lineTo(b.sternX + bNormX * spreadB, b.sternY + bNormY * spreadB);
    ctx.stroke();

    // Periodic transverse Kelvin wave ripple arc bridging the wake
    if (i % 3 === 0 && fade > 0.22 && fade < 0.94) {
      const shimmer = Math.sin(waveOffset * 3.5 + i * 0.9) * 1.5;
      const midX = (a.portX + a.stbdX) * 0.5;
      const midY = (a.portY + a.stbdY) * 0.5;
      const backX = midX - Math.cos(a.heading) * (a.halfBeam * 0.55 + shimmer);
      const backY = midY - Math.sin(a.heading) * (a.halfBeam * 0.55 + shimmer);

      ctx.strokeStyle = `rgba(186, 230, 253, ${Math.pow(fade, 1.4) * 0.22 * energy})`;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(a.portX * 0.72 + a.sternX * 0.28, a.portY * 0.72 + a.sternY * 0.28);
      ctx.quadraticCurveTo(backX, backY, a.stbdX * 0.72 + a.sternX * 0.28, a.stbdY * 0.72 + a.sternY * 0.28);
      ctx.stroke();
    }
  }
}
