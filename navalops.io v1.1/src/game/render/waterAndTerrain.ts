/**
 * Next-Level Ocean Water, Polar Ice, Islands, Oil Rigs & Supply Crates Renderer
 */

import { Crate, Island, OilRig } from '../types';
import { isPolarRegion, NORTH_POLE_Y, SOUTH_POLE_Y, WORLD_SIZE } from '../physics';

export class WaterTerrainRenderer {
  private oceanPattern: CanvasPattern | null = null;
  private causticPattern: CanvasPattern | null = null;
  private interferencePattern: CanvasPattern | null = null;
  private patternInitAttempted = false;

  private ensurePatterns(ctx: CanvasRenderingContext2D) {
    if (this.patternInitAttempted) return;
    this.patternInitAttempted = true;
    if (typeof document === 'undefined') return;

    // 1. Deep ocean subtle swell & bathymetric mottling tile (256x256 seamless)
    const baseCanvas = document.createElement('canvas');
    baseCanvas.width = 256;
    baseCanvas.height = 256;
    const bctx = baseCanvas.getContext('2d');
    if (bctx) {
      bctx.fillStyle = '#081b33';
      bctx.fillRect(0, 0, 256, 256);

      // Soft organic depth pockets wrapped across edges for seamless tiling
      for (let i = 0; i < 12; i++) {
        const px = ((Math.sin(i * 19.31) * 0.5 + 0.5) * 256) % 256;
        const py = ((Math.cos(i * 31.73) * 0.5 + 0.5) * 256) % 256;
        const r = 34 + (i % 4) * 14;
        const tone = i % 2 === 0 ? 'rgba(14, 52, 92, 0.34)' : 'rgba(3, 12, 26, 0.32)';
        for (const ox of [-256, 0, 256]) {
          if (px + ox + r < 0 || px + ox - r > 256) continue;
          for (const oy of [-256, 0, 256]) {
            if (py + oy + r < 0 || py + oy - r > 256) continue;
            const grad = bctx.createRadialGradient(px + ox, py + oy, 2, px + ox, py + oy, r);
            grad.addColorStop(0, tone);
            grad.addColorStop(1, 'rgba(8, 27, 51, 0)');
            bctx.fillStyle = grad;
            bctx.beginPath();
            bctx.arc(px + ox, py + oy, r, 0, Math.PI * 2);
            bctx.fill();
          }
        }
      }

      // Subtle diagonal abyssal current streaks
      bctx.strokeStyle = 'rgba(56, 189, 248, 0.04)';
      bctx.lineWidth = 2;
      for (let y = 16; y < 256; y += 32) {
        bctx.beginPath();
        for (let x = 0; x <= 256; x += 16) {
          const wy = y + Math.sin((x / 256) * Math.PI * 2 + y * 0.05) * 5;
          if (x === 0) bctx.moveTo(x, wy);
          else bctx.lineTo(x, wy);
        }
        bctx.stroke();
      }
      this.oceanPattern = ctx.createPattern(baseCanvas, 'repeat');
    }

    // 2. Primary Volumetric Ocean Caustic Shader Tile (256x256 seamless)
    const caustCanvas = document.createElement('canvas');
    caustCanvas.width = 256;
    caustCanvas.height = 256;
    const cctx = caustCanvas.getContext('2d');
    if (cctx) {
      cctx.clearRect(0, 0, 256, 256);

      // Soft organic underwater light pools (no wireframe grid lines)
      for (let i = 0; i < 12; i++) {
        const cx = ((Math.sin(i * 23.17 + 0.4) * 0.5 + 0.5) * 256) % 256;
        const cy = ((Math.cos(i * 41.83 + 1.1) * 0.5 + 0.5) * 256) % 256;
        const rx = 28 + (i % 4) * 10;
        const ry = 18 + (i % 3) * 8;
        const angle = (i * 0.7) % Math.PI;
        for (const ox of [-256, 0, 256]) {
          if (cx + ox + rx < 0 || cx + ox - rx > 256) continue;
          for (const oy of [-256, 0, 256]) {
            if (cy + oy + rx < 0 || cy + oy - rx > 256) continue;
            cctx.save();
            cctx.translate(cx + ox, cy + oy);
            cctx.rotate(angle);
            cctx.scale(1, ry / rx);
            const g = cctx.createRadialGradient(0, 0, 2, 0, 0, rx);
            g.addColorStop(0, 'rgba(125, 211, 252, 0.065)');
            g.addColorStop(0.55, 'rgba(56, 189, 248, 0.032)');
            g.addColorStop(1, 'rgba(56, 189, 248, 0)');
            cctx.fillStyle = g;
            cctx.beginPath();
            cctx.arc(0, 0, rx, 0, Math.PI * 2);
            cctx.fill();
            cctx.restore();
          }
        }
      }

      // Soft diagonal wave ribbon caustics (feathered wide strokes + gentle crescents)
      cctx.lineCap = 'round';
      for (let i = 0; i < 8; i++) {
        const cx = (i * 79 + 17) % 256;
        const cy = (i * 131 + 37) % 256;
        const len = 36 + (i % 4) * 12;
        for (const ox of [-256, 0, 256]) {
          if (cx + ox + len < 0 || cx + ox - len > 256) continue;
          for (const oy of [-256, 0, 256]) {
            if (cy + oy + 20 < 0 || cy + oy - 20 > 256) continue;
            cctx.strokeStyle = 'rgba(186, 230, 253, 0.036)';
            cctx.lineWidth = 7;
            cctx.beginPath();
            cctx.moveTo(cx + ox - len * 0.5, cy + oy + 8);
            cctx.quadraticCurveTo(cx + ox - 4, cy + oy - 7, cx + ox + len * 0.5, cy + oy - 4);
            cctx.stroke();

            cctx.strokeStyle = 'rgba(224, 242, 254, 0.05)';
            cctx.lineWidth = 1.6;
            cctx.beginPath();
            cctx.moveTo(cx + ox - len * 0.35, cy + oy + 5);
            cctx.quadraticCurveTo(cx + ox - 2, cy + oy - 4, cx + ox + len * 0.35, cy + oy - 2);
            cctx.stroke();
          }
        }
      }
      this.causticPattern = ctx.createPattern(caustCanvas, 'repeat');
    }

    // 3. Counter-Drifting Deep Swell & Specular Interference Tile (256x256 seamless)
    const interCanvas = document.createElement('canvas');
    interCanvas.width = 256;
    interCanvas.height = 256;
    const ictx = interCanvas.getContext('2d');
    if (ictx) {
      ictx.clearRect(0, 0, 256, 256);

      // Soft teal-blue volumetric swell troughs & refractive crests
      for (let i = 0; i < 10; i++) {
        const gx = ((Math.cos(i * 17.43) * 0.5 + 0.5) * 256) % 256;
        const gy = ((Math.sin(i * 29.91) * 0.5 + 0.5) * 256) % 256;
        const gr = 32 + (i % 4) * 11;
        const isBright = i % 3 !== 0;
        for (const ox of [-256, 0, 256]) {
          if (gx + ox + gr < 0 || gx + ox - gr > 256) continue;
          for (const oy of [-256, 0, 256]) {
            if (gy + oy + gr < 0 || gy + oy - gr > 256) continue;
            const g = ictx.createRadialGradient(gx + ox, gy + oy, 2, gx + ox, gy + oy, gr);
            if (isBright) {
              g.addColorStop(0, 'rgba(56, 189, 248, 0.065)');
              g.addColorStop(0.6, 'rgba(14, 165, 233, 0.026)');
              g.addColorStop(1, 'rgba(14, 165, 233, 0)');
            } else {
              g.addColorStop(0, 'rgba(2, 10, 24, 0.1)');
              g.addColorStop(1, 'rgba(2, 10, 24, 0)');
            }
            ictx.fillStyle = g;
            ictx.beginPath();
            ictx.arc(gx + ox, gy + oy, gr, 0, Math.PI * 2);
            ictx.fill();
          }
        }
      }

      // Subtle curved surface ripple highlights aligned along natural wind fetch (~32 deg)
      ictx.lineCap = 'round';
      for (let i = 0; i < 12; i++) {
        const rx = (i * 89 + 43) % 256;
        const ry = (i * 151 + 19) % 256;
        const span = 18 + (i % 3) * 9;
        for (const ox of [-256, 0, 256]) {
          for (const oy of [-256, 0, 256]) {
            ictx.strokeStyle = 'rgba(125, 211, 252, 0.04)';
            ictx.lineWidth = 2.2;
            ictx.beginPath();
            ictx.moveTo(rx + ox - span * 0.5, ry + oy + 6);
            ictx.quadraticCurveTo(rx + ox + 2, ry + oy - 3, rx + ox + span * 0.5, ry + oy - 6);
            ictx.stroke();
          }
        }
      }
      this.interferencePattern = ctx.createPattern(interCanvas, 'repeat');
    }
  }

  public drawOcean(
    ctx: CanvasRenderingContext2D,
    l: number,
    r: number,
    t: number,
    b: number,
    waveOffset: number
  ) {
    this.ensurePatterns(ctx);

    const clampedL = Math.max(0, l);
    const clampedT = Math.max(0, t);
    const clampedR = Math.min(WORLD_SIZE, r);
    const clampedB = Math.min(WORLD_SIZE, b);
    const rectW = Math.max(0, clampedR - clampedL);
    const rectH = Math.max(0, clampedB - clampedT);
    if (rectW <= 0 || rectH <= 0) return;

    // 1. Base textured ocean fill
    if (this.oceanPattern) {
      ctx.fillStyle = this.oceanPattern;
      ctx.fillRect(clampedL, clampedT, rectW, rectH);
    } else {
      ctx.fillStyle = '#081b33';
      ctx.fillRect(clampedL, clampedT, rectW, rectH);
    }

    // 2. Polar Glacial Waters (North & South Poles)
    const northFadeEnd = NORTH_POLE_Y + 420;
    if (clampedT < northFadeEnd) {
      const gradN = ctx.createLinearGradient(0, 0, 0, northFadeEnd);
      gradN.addColorStop(0, 'rgba(14, 74, 110, 0.88)');
      gradN.addColorStop(0.7, 'rgba(19, 92, 132, 0.55)');
      gradN.addColorStop(1, 'rgba(8, 27, 51, 0)');
      ctx.fillStyle = gradN;
      const drawBot = Math.min(clampedB, northFadeEnd);
      ctx.fillRect(clampedL, clampedT, rectW, Math.max(0, drawBot - clampedT));
    }

    const southFadeStart = SOUTH_POLE_Y - 420;
    if (clampedB > southFadeStart) {
      const gradS = ctx.createLinearGradient(0, southFadeStart, 0, WORLD_SIZE);
      gradS.addColorStop(0, 'rgba(8, 27, 51, 0)');
      gradS.addColorStop(0.3, 'rgba(19, 92, 132, 0.55)');
      gradS.addColorStop(1, 'rgba(14, 74, 110, 0.88)');
      ctx.fillStyle = gradS;
      const drawTop = Math.max(clampedT, southFadeStart);
      ctx.fillRect(clampedL, drawTop, rectW, Math.max(0, clampedB - drawTop));
    }

    // 3. Dynamic Dual-Octave Water Shader (counter-drifting caustic & wave interference passes)
    if (this.causticPattern) {
      ctx.save();
      const shiftX = (waveOffset * 20 + Math.sin(waveOffset * 0.7) * 10) % 256;
      const shiftY = (waveOffset * 11 + Math.cos(waveOffset * 0.55) * 6) % 256;
      ctx.translate(shiftX, shiftY);
      ctx.fillStyle = this.causticPattern;
      ctx.fillRect(clampedL - shiftX, clampedT - shiftY, rectW, rectH);
      ctx.restore();
    }

    if (this.interferencePattern) {
      ctx.save();
      const shiftX2 = (-waveOffset * 14 + Math.cos(waveOffset * 0.65) * 8) % 256;
      const shiftY2 = (waveOffset * 16 + Math.sin(waveOffset * 0.5) * 8) % 256;
      ctx.translate(shiftX2, shiftY2);
      ctx.fillStyle = this.interferencePattern;
      ctx.fillRect(clampedL - shiftX2, clampedT - shiftY2, rectW, rectH);
      ctx.restore();
    }

    // 3b. Broad Travelling Ocean Swell Sheen Bands (subtle diagonal wave movement)
    const swellSpacing = 520;
    const swellTravel = (waveOffset * 48) % swellSpacing;
    const bandStart = Math.floor((clampedL + clampedT) / swellSpacing) * swellSpacing - swellSpacing;
    const bandEnd = clampedR + clampedB + swellSpacing;
    ctx.save();
    ctx.beginPath();
    ctx.rect(clampedL, clampedT, rectW, rectH);
    ctx.clip();
    for (let s = bandStart; s <= bandEnd; s += swellSpacing) {
      const bandCenter = s + swellTravel;
      const x1 = bandCenter - clampedT;
      const x2 = bandCenter - clampedB;
      const grad = ctx.createLinearGradient(x1 - 90, clampedT, x1 + 90, clampedT);
      grad.addColorStop(0, 'rgba(56, 189, 248, 0)');
      grad.addColorStop(0.5, 'rgba(56, 189, 248, 0.038)');
      grad.addColorStop(1, 'rgba(56, 189, 248, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(x1 - 110, clampedT);
      ctx.lineTo(x1 + 110, clampedT);
      ctx.lineTo(x2 + 110, clampedB);
      ctx.lineTo(x2 - 110, clampedB);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // 4. Subtle Nautical Chart Grid & Crosshair Intersections
    const gridSize = 240;
    const startX = Math.floor(clampedL / gridSize) * gridSize;
    const startY = Math.floor(clampedT / gridSize) * gridSize;

    ctx.strokeStyle = 'rgba(56, 189, 248, 0.04)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = startX; x <= clampedR; x += gridSize) {
      ctx.moveTo(x, clampedT);
      ctx.lineTo(x, clampedB);
    }
    for (let y = startY; y <= clampedB; y += gridSize) {
      ctx.moveTo(clampedL, y);
      ctx.lineTo(clampedR, y);
    }
    ctx.stroke();

    // Crisp + ticks at grid intersections
    ctx.strokeStyle = 'rgba(125, 211, 252, 0.1)';
    ctx.beginPath();
    for (let x = startX; x <= clampedR; x += gridSize) {
      for (let y = startY; y <= clampedB; y += gridSize) {
        ctx.moveTo(x - 5, y);
        ctx.lineTo(x + 5, y);
        ctx.moveTo(x, y - 5);
        ctx.lineTo(x, y + 5);
      }
    }
    ctx.stroke();

    // 5. Drifting Polar Ice Floes with submerged cyan ice shelves & animated surf shimmer
    const floeCell = 360;
    const floeStartX = Math.floor(clampedL / floeCell) * floeCell;
    const floeStartY = Math.floor(clampedT / floeCell) * floeCell;
    for (let fx = floeStartX; fx <= clampedR; fx += floeCell) {
      for (let fy = floeStartY; fy <= clampedB; fy += floeCell) {
        if (!isPolarRegion(fy)) continue;
        const hash = Math.abs(Math.sin(fx * 12.9898 + fy * 78.233) * 43758.5453) % 1;
        if (hash < 0.4) continue;

        const cx = fx + ((hash * 137) % 240);
        const cy = fy + ((hash * 293) % 240) + Math.sin(waveOffset * 0.7 + fx) * 4;
        const size = 24 + hash * 36;
        const rot = hash * Math.PI * 2;
        const foamScale = 1.12 + Math.sin(waveOffset * 2.4 + hash * 12) * 0.05;

        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(rot);

        // Animated icy waterline foam rim
        ctx.strokeStyle = 'rgba(224, 242, 254, 0.2)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(-size * 1.08 * foamScale, -size * 0.52 * foamScale);
        ctx.lineTo(size * 0.32 * foamScale, -size * 0.92 * foamScale);
        ctx.lineTo(size * 1.02 * foamScale, 0);
        ctx.lineTo(size * 0.42 * foamScale, size * 0.84 * foamScale);
        ctx.lineTo(-size * 0.82 * foamScale, size * 0.6 * foamScale);
        ctx.closePath();
        ctx.stroke();

        // Submerged icy rim
        ctx.fillStyle = 'rgba(34, 211, 238, 0.2)';
        ctx.beginPath();
        ctx.moveTo(-size * 1.08, -size * 0.52);
        ctx.lineTo(size * 0.32, -size * 0.92);
        ctx.lineTo(size * 1.02, 0);
        ctx.lineTo(size * 0.42, size * 0.84);
        ctx.lineTo(-size * 0.82, size * 0.6);
        ctx.closePath();
        ctx.fill();

        // Ice shelf bevel
        ctx.fillStyle = 'rgba(186, 230, 253, 0.55)';
        ctx.beginPath();
        ctx.moveTo(-size * 0.85, -size * 0.38);
        ctx.lineTo(size * 0.22, -size * 0.7);
        ctx.lineTo(size * 0.78, 0);
        ctx.lineTo(size * 0.32, size * 0.62);
        ctx.lineTo(-size * 0.62, size * 0.44);
        ctx.closePath();
        ctx.fill();

        // Sunlit crisp snow top
        ctx.fillStyle = 'rgba(248, 250, 252, 0.68)';
        ctx.beginPath();
        ctx.moveTo(-size * 0.62, -size * 0.26);
        ctx.lineTo(size * 0.16, -size * 0.48);
        ctx.lineTo(size * 0.52, -size * 0.04);
        ctx.lineTo(size * 0.14, size * 0.38);
        ctx.lineTo(-size * 0.45, size * 0.24);
        ctx.closePath();
        ctx.fill();

        ctx.restore();
      }
    }

    // 6. Spatially Jittered Phase-Modulated Wave Crests & Whitecap Micro-Foam
    const waveStep = 185;
    const wStartX = Math.floor(clampedL / waveStep) * waveStep;
    const wStartY = Math.floor(clampedT / waveStep) * waveStep;
    ctx.lineCap = 'round';

    // Base wave arcs (per-cell pseudo-random offset breaks any grid look)
    ctx.strokeStyle = 'rgba(186, 230, 253, 0.09)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    for (let x = wStartX; x <= clampedR; x += waveStep) {
      for (let y = wStartY; y <= clampedB; y += waveStep) {
        const jx = (Math.sin(x * 0.037 + y * 0.019) * 0.5) * 110;
        const jy = (Math.cos(x * 0.023 - y * 0.041) * 0.5) * 110;
        const phase = (x + jx) * 0.008 + (y + jy) * 0.011 + waveOffset * 1.45;
        const driftX = Math.sin(phase) * 18;
        const driftY = Math.cos(phase * 0.8) * 8;
        const crestAmp = 0.55 + 0.45 * Math.sin(phase * 1.35);
        const wx = x + jx + driftX;
        const wy = y + jy + driftY;
        const span = 12 + crestAmp * 9;
        ctx.moveTo(wx - span, wy + 2.5);
        ctx.quadraticCurveTo(wx, wy - 4.2 * crestAmp, wx + span, wy + 1.5);
      }
    }
    ctx.stroke();

    // Subtle cresting whitecap glints on peak swells only
    ctx.strokeStyle = 'rgba(240, 249, 255, 0.16)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    for (let x = wStartX; x <= clampedR; x += waveStep) {
      for (let y = wStartY; y <= clampedB; y += waveStep) {
        const jx = (Math.sin(x * 0.037 + y * 0.019) * 0.5) * 110;
        const jy = (Math.cos(x * 0.023 - y * 0.041) * 0.5) * 110;
        const phase = (x + jx) * 0.008 + (y + jy) * 0.011 + waveOffset * 1.45;
        const peak = Math.sin(phase * 1.7 + x * 0.004);
        if (peak < 0.5) continue;
        const driftX = Math.sin(phase) * 18;
        const driftY = Math.cos(phase * 0.8) * 8;
        const wx = x + jx + driftX;
        const wy = y + jy + driftY - 1.5;
        ctx.moveTo(wx - 7, wy + 1.2);
        ctx.quadraticCurveTo(wx, wy - 2.6, wx + 7, wy + 0.8);
      }
    }
    ctx.stroke();
  }

  public drawWorldBorder(ctx: CanvasRenderingContext2D, waveOffset: number) {
    // Glowing danger perimeter line + corner ticks
    ctx.save();
    ctx.strokeStyle = 'rgba(239, 68, 68, 0.55)';
    ctx.lineWidth = 8;
    ctx.strokeRect(0, 0, WORLD_SIZE, WORLD_SIZE);

    const pulse = 0.22 + Math.sin(waveOffset * 3) * 0.08;
    ctx.strokeStyle = `rgba(248, 113, 113, ${pulse})`;
    ctx.lineWidth = 2;
    ctx.setLineDash([28, 20]);
    ctx.strokeRect(24, 24, WORLD_SIZE - 48, WORLD_SIZE - 48);
    ctx.setLineDash([]);
    ctx.restore();
  }

  private traceSmoothPolygon(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    points: { x: number; y: number }[],
    deltaFn: (index: number) => number
  ) {
    if (points.length < 3) return;
    const expanded = points.map((pt, i) => {
      const angle = Math.atan2(pt.y - cy, pt.x - cx);
      const d = deltaFn(i);
      return {
        x: pt.x + Math.cos(angle) * d,
        y: pt.y + Math.sin(angle) * d,
      };
    });

    ctx.beginPath();
    const last = expanded[expanded.length - 1];
    const first = expanded[0];
    ctx.moveTo((last.x + first.x) * 0.5, (last.y + first.y) * 0.5);
    for (let i = 0; i < expanded.length; i++) {
      const curr = expanded[i];
      const next = expanded[(i + 1) % expanded.length];
      const midX = (curr.x + next.x) * 0.5;
      const midY = (curr.y + next.y) * 0.5;
      ctx.quadraticCurveTo(curr.x, curr.y, midX, midY);
    }
    ctx.closePath();
  }

  private traceSharpPolygon(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    points: { x: number; y: number }[],
    deltaFn: (index: number) => number
  ) {
    if (points.length < 3) return;
    ctx.beginPath();
    points.forEach((pt, i) => {
      const angle = Math.atan2(pt.y - cy, pt.x - cx);
      const d = deltaFn(i);
      const x = pt.x + Math.cos(angle) * d;
      const y = pt.y + Math.sin(angle) * d;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.closePath();
  }

  public drawIsland(ctx: CanvasRenderingContext2D, island: Island, waveOffset: number) {
    ctx.save();
    const isArctic = island.type === 'arctic_berg';
    const isRock = island.type === 'rock';
    const isAtoll = island.type === 'atoll';

    const trace = isArctic || isRock
      ? this.traceSharpPolygon.bind(this)
      : this.traceSmoothPolygon.bind(this);

    // 1. Deep Bathymetric Shelf & Abyssal Drop-off Shadow
    ctx.fillStyle = isArctic ? 'rgba(6, 78, 119, 0.32)' : 'rgba(2, 14, 30, 0.42)';
    trace(ctx, island.x + 8, island.y + 10, island.points, i => 34 + Math.sin(i * 1.7 + island.x) * 6);
    ctx.fill();

    // 2. Submerged Coral Reef / Continental Sandbar / Ice Keel
    ctx.fillStyle = isArctic ? 'rgba(34, 211, 238, 0.2)' : 'rgba(13, 148, 136, 0.24)';
    trace(ctx, island.x, island.y, island.points, i => 24 + Math.cos(i * 2.1 + island.y) * 5);
    ctx.fill();

    // 3. Shallow Emerald-Turquoise Coastal Shoals
    ctx.fillStyle = isArctic ? 'rgba(125, 211, 252, 0.32)' : 'rgba(45, 212, 191, 0.26)';
    trace(ctx, island.x, island.y, island.points, i => 13 + Math.sin(i * 2.7 + island.x) * 3);
    ctx.fill();

    // 4. Coastal Sea-Stacks & Half-Submerged Shoal Boulders
    const ptStep = Math.max(4, Math.floor(island.points.length / 6));
    for (let i = 0; i < island.points.length; i += ptStep) {
      const pt = island.points[i];
      const hash = Math.abs(Math.sin(pt.x * 0.13 + pt.y * 0.29) * 43758.5) % 1;
      if (hash < 0.42) continue;
      const ang = Math.atan2(pt.y - island.y, pt.x - island.x);
      const offsetOut = 10 + hash * 12;
      const rx = pt.x + Math.cos(ang) * offsetOut;
      const ry = pt.y + Math.sin(ang) * offsetOut;
      const rr = 4 + hash * 5.5;

      // Tiny surf ring around rock
      const rockPulse = (waveOffset * 1.4 + hash * 4) % 1;
      ctx.strokeStyle = `rgba(240, 249, 255, ${0.42 * (1 - rockPulse)})`;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(rx, ry, rr + 2 + rockPulse * 5, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = isArctic ? '#bae6fd' : '#475569';
      ctx.strokeStyle = isArctic ? '#f0f9ff' : '#1e293b';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(rx, ry, rr, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // 5. Dual Animated Breaking Surf Foam Rings hugging bays & headlands
    const surfPhase1 = (waveOffset * 1.05) % 1;
    const surfPhase2 = (waveOffset * 1.05 + 0.5) % 1;
    ctx.strokeStyle = isArctic
      ? `rgba(224, 242, 254, ${0.44 * (1 - surfPhase1)})`
      : `rgba(248, 250, 252, ${0.48 * (1 - surfPhase1)})`;
    ctx.lineWidth = 3.0;
    trace(ctx, island.x, island.y, island.points, i => 11 - surfPhase1 * 10 + Math.sin(i * 1.4 + waveOffset) * 2);
    ctx.stroke();

    ctx.strokeStyle = isArctic
      ? `rgba(224, 242, 254, ${0.34 * (1 - surfPhase2)})`
      : `rgba(248, 250, 252, ${0.38 * (1 - surfPhase2)})`;
    ctx.lineWidth = 2.0;
    trace(ctx, island.x, island.y, island.points, i => 11 - surfPhase2 * 10 + Math.cos(i * 1.3 + waveOffset) * 2);
    ctx.stroke();

    // 6. Wet Tidal Shoreline Rim (damp sand / dark basalt tide mark / blue ice shelf)
    ctx.fillStyle = isArctic ? '#7dd3fc' : isRock ? '#334155' : '#a88c64';
    trace(ctx, island.x, island.y, island.points, () => 2.5);
    ctx.fill();

    // 7. Primary Natural Coastal Beach / Basalt Cliff / Glacial Terrace
    const landGrad = ctx.createLinearGradient(
      island.x - island.radius,
      island.y - island.radius,
      island.x + island.radius,
      island.y + island.radius
    );
    if (isArctic) {
      landGrad.addColorStop(0, '#f8fafc');
      landGrad.addColorStop(0.5, '#cbe7fb');
      landGrad.addColorStop(1, '#7cc4f0');
    } else if (isRock) {
      landGrad.addColorStop(0, '#94a3b8');
      landGrad.addColorStop(0.55, '#64748b');
      landGrad.addColorStop(1, '#334155');
    } else {
      landGrad.addColorStop(0, '#e8dab8');
      landGrad.addColorStop(0.55, '#d5c194');
      landGrad.addColorStop(1, '#b69c6d');
    }
    ctx.fillStyle = landGrad;
    trace(ctx, island.x, island.y, island.points, () => -1);
    ctx.fill();
    ctx.strokeStyle = isArctic ? '#e0f2fe' : isRock ? '#1e293b' : '#967c52';
    ctx.lineWidth = 1.4;
    ctx.stroke();

    // 8. Coastal Bluff / Escarpment Rim & Lower Vegetated Scrub Shelf
    if (!isArctic && !isRock) {
      ctx.fillStyle = 'rgba(71, 85, 105, 0.35)';
      trace(ctx, island.x + 2, island.y + 2, island.points, i => -9 - (i % 3) * 1.5);
      ctx.fill();
    }

    const innerGrad = ctx.createLinearGradient(
      island.x - island.radius * 0.75,
      island.y - island.radius * 0.75,
      island.x + island.radius * 0.75,
      island.y + island.radius * 0.75
    );
    if (isArctic) {
      innerGrad.addColorStop(0, '#ffffff');
      innerGrad.addColorStop(1, '#bae6fd');
    } else if (isRock) {
      innerGrad.addColorStop(0, '#64748b');
      innerGrad.addColorStop(1, '#1e293b');
    } else {
      innerGrad.addColorStop(0, '#5a8443');
      innerGrad.addColorStop(0.55, '#3f6732');
      innerGrad.addColorStop(1, '#264420');
    }
    ctx.fillStyle = innerGrad;
    trace(ctx, island.x, island.y, island.points, i => -12 - (i % 2) * 2);
    ctx.fill();

    // 9. Mid-Elevation Forest Contour & Highland Summit Ridge
    if (island.radius > 135) {
      ctx.fillStyle = isArctic ? '#f8fafc' : isRock ? '#475569' : '#325629';
      trace(ctx, island.x - 3, island.y - 3, island.points, i => -25 - Math.sin(i * 1.5) * 3);
      ctx.fill();
      ctx.strokeStyle = isArctic ? 'rgba(186, 230, 253, 0.55)' : isRock ? 'rgba(15, 23, 42, 0.35)' : 'rgba(20, 40, 18, 0.25)';
      ctx.lineWidth = 1.1;
      ctx.stroke();
    }

    ctx.fillStyle = isArctic ? '#ffffff' : isRock ? '#334155' : '#284922';
    trace(ctx, island.x - 5, island.y - 5, island.points, () => -38);
    ctx.fill();

    if (isRock || isArctic) {
      // Craggy basalt / glacial ridge crest lines & crevasses
      ctx.strokeStyle = isArctic ? 'rgba(255, 255, 255, 0.8)' : 'rgba(203, 213, 225, 0.34)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      for (let i = 0; i < island.points.length; i += 4) {
        const pt = island.points[i];
        ctx.moveTo(island.x - 4, island.y - 4);
        ctx.lineTo((island.x + pt.x) * 0.5, (island.y + pt.y) * 0.5);
      }
      ctx.stroke();

      ctx.strokeStyle = isArctic ? 'rgba(56, 189, 248, 0.35)' : 'rgba(15, 23, 42, 0.45)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      for (let i = 2; i < island.points.length; i += 5) {
        const pt = island.points[i];
        ctx.moveTo(island.x + 3, island.y + 3);
        ctx.lineTo((island.x + pt.x) * 0.48 + 4, (island.y + pt.y) * 0.48 + 4);
      }
      ctx.stroke();
    }

    // 10. Tropical Atoll Central Emerald-Sapphire Lagoon & Tidal Channel
    if (isAtoll) {
      const lagR = island.radius * 0.28;
      // Warm inner sand spit
      ctx.fillStyle = '#dec99d';
      ctx.beginPath();
      ctx.arc(island.x, island.y, lagR + 8, 0, Math.PI * 2);
      ctx.fill();

      // Radial lagoon depth
      const lagGrad = ctx.createRadialGradient(island.x, island.y, 2, island.x, island.y, lagR);
      lagGrad.addColorStop(0, '#0c4a6e');
      lagGrad.addColorStop(0.55, '#0f766e');
      lagGrad.addColorStop(1, '#5eead4');
      ctx.fillStyle = lagGrad;
      ctx.beginPath();
      ctx.arc(island.x, island.y, lagR, 0, Math.PI * 2);
      ctx.fill();

      // Inner lagoon ripple ring
      ctx.strokeStyle = 'rgba(240, 253, 250, 0.38)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(island.x, island.y, lagR - 3 + Math.sin(waveOffset * 2) * 1.4, 0, Math.PI * 2);
      ctx.stroke();
    }

    // 11. Textured Natural Foliage Canopies (Multi-Lobe Tree Clusters, Palms, Highland Crags, Glacial Spires)
    if (island.foliage) {
      for (let idx = 0; idx < island.foliage.length; idx++) {
        const tree = island.foliage[idx];
        if (isAtoll && Math.hypot(tree.x - island.x, tree.y - island.y) < island.radius * 0.33) {
          continue;
        }

        // Southeast directional ground shadow
        ctx.fillStyle = 'rgba(2, 6, 23, 0.28)';
        ctx.beginPath();
        ctx.arc(tree.x + 4, tree.y + 4, tree.r * 0.92, 0, Math.PI * 2);
        ctx.fill();

        if (isArctic) {
          // Crystalline faceted ice spire
          ctx.fillStyle = tree.color;
          ctx.beginPath();
          for (let v = 0; v < 5; v++) {
            const a = (v / 5) * Math.PI * 2 + idx;
            const vr = tree.r * (v % 2 === 0 ? 1 : 0.65);
            const vx = tree.x + Math.cos(a) * vr;
            const vy = tree.y + Math.sin(a) * vr;
            if (v === 0) ctx.moveTo(vx, vy);
            else ctx.lineTo(vx, vy);
          }
          ctx.closePath();
          ctx.fill();
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
          ctx.lineWidth = 1;
          ctx.stroke();
        } else if (isRock) {
          // Jagged rock outcrop with sunlit NW face
          ctx.fillStyle = tree.color;
          ctx.beginPath();
          for (let v = 0; v < 6; v++) {
            const a = (v / 6) * Math.PI * 2 + idx * 0.7;
            const vr = tree.r * (0.72 + ((v + idx) % 3) * 0.14);
            const vx = tree.x + Math.cos(a) * vr;
            const vy = tree.y + Math.sin(a) * vr;
            if (v === 0) ctx.moveTo(vx, vy);
            else ctx.lineTo(vx, vy);
          }
          ctx.closePath();
          ctx.fill();
          ctx.fillStyle = 'rgba(226, 232, 240, 0.18)';
          ctx.beginPath();
          ctx.arc(tree.x - tree.r * 0.2, tree.y - tree.r * 0.2, tree.r * 0.42, 0, Math.PI * 2);
          ctx.fill();
        } else if (idx % 4 === 0) {
          // Detailed 7-frond Tropical Palm Tree with subtle breeze sway
          const sway = Math.sin(waveOffset * 1.4 + idx) * 0.06;
          ctx.fillStyle = '#2d5e27';
          for (let f = 0; f < 7; f++) {
            const fa = (f / 7) * Math.PI * 2 + idx * 0.5 + sway;
            ctx.save();
            ctx.translate(tree.x, tree.y);
            ctx.rotate(fa);
            ctx.beginPath();
            ctx.ellipse(tree.r * 0.5, 0, tree.r * 0.56, tree.r * 0.18, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
          }
          ctx.fillStyle = '#65a30d';
          ctx.beginPath();
          ctx.arc(tree.x - 1, tree.y - 1, tree.r * 0.24, 0, Math.PI * 2);
          ctx.fill();
        } else {
          // Multi-lobe realistic broadleaf forest canopy cluster
          ctx.fillStyle = tree.color;
          for (let lobe = 0; lobe < 3; lobe++) {
            const la = idx * 1.1 + lobe * ((Math.PI * 2) / 3);
            const lx = tree.x + Math.cos(la) * (tree.r * 0.28);
            const ly = tree.y + Math.sin(la) * (tree.r * 0.28);
            ctx.beginPath();
            ctx.arc(lx, ly, tree.r * 0.68, 0, Math.PI * 2);
            ctx.fill();
          }
          // Sunlit NW upper canopy crown
          ctx.fillStyle = 'rgba(163, 230, 53, 0.18)';
          ctx.beginPath();
          ctx.arc(tree.x - tree.r * 0.25, tree.y - tree.r * 0.25, tree.r * 0.48, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    ctx.restore();
  }

  public drawOilRig(ctx: CanvasRenderingContext2D, rig: OilRig, waveOffset: number) {
    ctx.save();
    ctx.translate(rig.x, rig.y);

    const isCaptured = !!rig.controllerId;
    const captureRadius = rig.radius * 2.2;

    // 1. Tactical Capture Perimeter Ring + Progress Arc
    ctx.fillStyle = isCaptured ? 'rgba(56, 189, 248, 0.05)' : 'rgba(234, 179, 8, 0.04)';
    ctx.beginPath();
    ctx.arc(0, 0, captureRadius, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = isCaptured ? 'rgba(56, 189, 248, 0.45)' : 'rgba(234, 179, 8, 0.35)';
    ctx.lineWidth = 2;
    ctx.setLineDash([10, 8]);
    ctx.beginPath();
    ctx.arc(0, 0, captureRadius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    if (rig.captureProgress > 0 && rig.captureProgress < 100) {
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(0, 0, captureRadius, -Math.PI / 2, -Math.PI / 2 + (rig.captureProgress / 100) * Math.PI * 2);
      ctx.stroke();
    }

    const deckHalf = rig.radius * 0.68;

    // 2. Water Shadow & 4 Submerged Steel Jacket Pylons with Foam Collars
    ctx.fillStyle = 'rgba(2, 6, 23, 0.45)';
    ctx.fillRect(-deckHalf + 8, -deckHalf + 10, deckHalf * 2, deckHalf * 2);

    const pylonOffset = deckHalf * 0.85;
    const pylons = [
      [-pylonOffset, -pylonOffset],
      [pylonOffset, -pylonOffset],
      [-pylonOffset, pylonOffset],
      [pylonOffset, pylonOffset],
    ];
    for (const [px, py] of pylons) {
      ctx.strokeStyle = 'rgba(224, 242, 254, 0.35)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(px, py, 14 + Math.sin(waveOffset * 2.5 + px) * 2, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = '#334155';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(px, py, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // 3. Cross-Braced Main Steel Platform
    const deckGrad = ctx.createLinearGradient(-deckHalf, -deckHalf, deckHalf, deckHalf);
    deckGrad.addColorStop(0, '#334155');
    deckGrad.addColorStop(0.5, '#1e293b');
    deckGrad.addColorStop(1, '#0f172a');
    ctx.fillStyle = deckGrad;
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 3;
    ctx.fillRect(-deckHalf, -deckHalf, deckHalf * 2, deckHalf * 2);
    ctx.strokeRect(-deckHalf, -deckHalf, deckHalf * 2, deckHalf * 2);

    // Steel grating panel lines & yellow caution rim
    ctx.strokeStyle = 'rgba(250, 204, 21, 0.45)';
    ctx.lineWidth = 2;
    ctx.strokeRect(-deckHalf + 5, -deckHalf + 5, deckHalf * 2 - 10, deckHalf * 2 - 10);

    // 4. Elevated Derrick / Piping & Storage Tanks
    ctx.fillStyle = '#475569';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.5;
    ctx.fillRect(-deckHalf + 10, -deckHalf + 10, 26, 20);
    ctx.strokeRect(-deckHalf + 10, -deckHalf + 10, 26, 20);

    // Cylindrical oil storage tanks
    ctx.fillStyle = '#94a3b8';
    ctx.beginPath();
    ctx.arc(deckHalf - 20, -deckHalf + 20, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(deckHalf - 20, -deckHalf + 40, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // 5. Helipad Deck & Glowing Perimeter Beacons
    const heliR = rig.radius * 0.34;
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(0, 6, heliR + 4, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, 6, heliR, 0, Math.PI * 2);
    ctx.stroke();

    ctx.font = '800 18px system-ui, sans-serif';
    ctx.fillStyle = '#facc15';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('H', 0, 7);

    // 6. Gas Flare Boom with Animated Flame
    const flareX = -deckHalf - 16;
    const flareY = -deckHalf - 10;
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-deckHalf + 8, -deckHalf + 8);
    ctx.lineTo(flareX, flareY);
    ctx.stroke();

    const flameSize = 8 + Math.sin(waveOffset * 16) * 2.5;
    const flareGrad = ctx.createRadialGradient(flareX, flareY, 1, flareX, flareY, flameSize * 2.2);
    flareGrad.addColorStop(0, '#fef08a');
    flareGrad.addColorStop(0.45, 'rgba(249, 115, 22, 0.85)');
    flareGrad.addColorStop(1, 'rgba(249, 115, 22, 0)');
    ctx.fillStyle = flareGrad;
    ctx.beginPath();
    ctx.arc(flareX, flareY, flameSize * 2.2, 0, Math.PI * 2);
    ctx.fill();

    // Blinking red aviation beacon on opposite corner
    if (Math.sin(waveOffset * 5) > 0) {
      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.arc(deckHalf - 6, deckHalf - 6, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }

    // 7. Station Name Plate
    ctx.font = '700 12px system-ui, sans-serif';
    const textW = ctx.measureText(rig.name).width;
    ctx.fillStyle = 'rgba(2, 6, 23, 0.78)';
    ctx.fillRect(-textW / 2 - 7, rig.radius * 0.9 + 6, textW + 14, 18);
    ctx.strokeStyle = isCaptured ? 'rgba(56, 189, 248, 0.5)' : 'rgba(250, 204, 21, 0.35)';
    ctx.lineWidth = 1;
    ctx.strokeRect(-textW / 2 - 7, rig.radius * 0.9 + 6, textW + 14, 18);
    ctx.fillStyle = isCaptured ? '#7dd3fc' : '#f8fafc';
    ctx.fillText(rig.name, 0, rig.radius * 0.9 + 16);

    ctx.restore();
  }

  public drawCrate(ctx: CanvasRenderingContext2D, crate: Crate, waveOffset: number) {
    ctx.save();
    const bob = Math.sin(waveOffset * 2.2 + crate.bobPhase) * 3;
    const tilt = Math.sin(waveOffset * 1.5 + crate.bobPhase) * 0.14;
    ctx.translate(crate.x, crate.y + bob);

    const r = crate.radius;

    // 1. Expanding ocean ripple ring + ambient pickup water halo
    const ripple = (waveOffset * 0.75 + crate.bobPhase) % 1;
    ctx.strokeStyle = `rgba(186, 230, 253, ${0.36 * (1 - ripple)})`;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.ellipse(0, 4, r * (1.15 + ripple * 0.85), r * (0.72 + ripple * 0.45), 0, 0, Math.PI * 2);
    ctx.stroke();

    const glowColor =
      crate.type === 'gold_chest'
        ? 'rgba(250, 204, 21, 0.28)'
        : crate.type === 'repair'
        ? 'rgba(74, 222, 128, 0.26)'
        : crate.type === 'oil_barrel'
        ? 'rgba(249, 115, 22, 0.24)'
        : crate.type === 'salvage'
        ? 'rgba(56, 189, 248, 0.28)'
        : 'rgba(245, 158, 11, 0.24)';

    const aura = ctx.createRadialGradient(0, 0, r * 0.25, 0, 0, r * 1.9);
    aura.addColorStop(0, glowColor);
    aura.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.9, 0, Math.PI * 2);
    ctx.fill();

    ctx.rotate(tilt);

    // 2. Sculpted Maritime Pickup Silhouette (distinct from flat boxes)
    if (crate.type === 'repair') {
      // Octagonal Floating Naval Repair Buoy & Rescue Ring
      ctx.fillStyle = 'rgba(2, 6, 23, 0.4)';
      ctx.beginPath();
      ctx.arc(3, 4, r * 1.05, 0, Math.PI * 2);
      ctx.fill();

      // Lifebuoy outer collar
      ctx.fillStyle = '#0f172a';
      ctx.strokeStyle = '#22c55e';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.92, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Inner white medical core
      ctx.fillStyle = '#f8fafc';
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.62, 0, Math.PI * 2);
      ctx.fill();

      // Crisp emerald repair cross
      ctx.fillStyle = '#16a34a';
      ctx.fillRect(-2.5, -r * 0.44, 5, r * 0.88);
      ctx.fillRect(-r * 0.44, -2.5, r * 0.88, 5);

      // Pulsing beacon dot
      if (Math.sin(waveOffset * 6 + crate.bobPhase) > 0) {
        ctx.fillStyle = '#86efac';
        ctx.beginPath();
        ctx.arc(0, -r * 0.78, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (crate.type === 'oil_barrel') {
      // Iridescent ocean fuel slick sheen around drum
      ctx.fillStyle = 'rgba(251, 146, 60, 0.14)';
      ctx.beginPath();
      ctx.ellipse(-2, 3, r * 1.35, r * 0.8, 0.4, 0, Math.PI * 2);
      ctx.fill();

      // Angled Cylindrical Pressurized Marine Fuel Drum
      ctx.rotate(-0.45);
      ctx.fillStyle = 'rgba(2, 6, 23, 0.45)';
      ctx.fillRect(-r * 0.65 + 3, -r * 0.92 + 4, r * 1.3, r * 1.84);

      const drumGrad = ctx.createLinearGradient(-r * 0.65, 0, r * 0.65, 0);
      drumGrad.addColorStop(0, '#1e293b');
      drumGrad.addColorStop(0.45, '#475569');
      drumGrad.addColorStop(1, '#0f172a');
      ctx.fillStyle = drumGrad;
      ctx.strokeStyle = '#fb923c';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.roundRect(-r * 0.62, -r * 0.92, r * 1.24, r * 1.84, 4);
      ctx.fill();
      ctx.stroke();

      // Center orange refinery hazard band & steel ribs
      ctx.fillStyle = '#ea580c';
      ctx.fillRect(-r * 0.58, -3.5, r * 1.16, 7);
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(-r * 0.64, -r * 0.45);
      ctx.lineTo(r * 0.64, -r * 0.45);
      ctx.moveTo(-r * 0.64, r * 0.45);
      ctx.lineTo(r * 0.64, r * 0.45);
      ctx.stroke();

      // Brass pressure valve cap
      ctx.fillStyle = '#facc15';
      ctx.beginPath();
      ctx.arc(3, -r * 0.68, 2.2, 0, Math.PI * 2);
      ctx.fill();
    } else if (crate.type === 'gold_chest') {
      // High-Value Armored Naval Bullion Vault / Command Cache (+350 XP)
      ctx.fillStyle = 'rgba(2, 6, 23, 0.46)';
      ctx.beginPath();
      ctx.moveTo(0, -r * 1.05 + 4);
      ctx.lineTo(r * 1.1 + 3, 4);
      ctx.lineTo(0, r * 1.05 + 4);
      ctx.lineTo(-r * 1.1 + 3, 4);
      ctx.closePath();
      ctx.fill();

      // Beveled hexagonal gold vault
      const vaultGrad = ctx.createLinearGradient(-r, -r, r, r);
      vaultGrad.addColorStop(0, '#fef08a');
      vaultGrad.addColorStop(0.5, '#eab308');
      vaultGrad.addColorStop(1, '#a16207');
      ctx.fillStyle = vaultGrad;
      ctx.strokeStyle = '#fef9c3';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      for (let v = 0; v < 6; v++) {
        const a = (v / 6) * Math.PI * 2 - Math.PI / 6;
        const vx = Math.cos(a) * r * 1.04;
        const vy = Math.sin(a) * r * 1.04;
        if (v === 0) ctx.moveTo(vx, vy);
        else ctx.lineTo(vx, vy);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Obsidian armored frame & glowing XP energy core
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.52, 0, Math.PI * 2);
      ctx.fill();

      const pulse = 0.65 + Math.sin(waveOffset * 5 + crate.bobPhase) * 0.35;
      ctx.fillStyle = `rgba(56, 189, 248, ${pulse})`;
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.38);
      ctx.lineTo(r * 0.32, 0);
      ctx.lineTo(0, r * 0.38);
      ctx.lineTo(-r * 0.32, 0);
      ctx.closePath();
      ctx.fill();
    } else if (crate.type === 'salvage') {
      // Warship Wreckage Salvage Pod & XP Recovery Beacon (non-box organic debris + glowing core)
      ctx.fillStyle = 'rgba(2, 6, 23, 0.44)';
      ctx.beginPath();
      ctx.ellipse(3, 4, r * 1.12, r * 0.78, 0.3, 0, Math.PI * 2);
      ctx.fill();

      // Jagged riveted armor plate hull wreckage fragment
      const hullPlateGrad = ctx.createLinearGradient(-r, -r * 0.6, r, r * 0.6);
      hullPlateGrad.addColorStop(0, '#64748b');
      hullPlateGrad.addColorStop(0.5, '#334155');
      hullPlateGrad.addColorStop(1, '#1e293b');
      ctx.fillStyle = hullPlateGrad;
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(-r * 1.05, -r * 0.32);
      ctx.lineTo(-r * 0.25, -r * 0.82);
      ctx.lineTo(r * 0.92, -r * 0.45);
      ctx.lineTo(r * 1.08, r * 0.32);
      ctx.lineTo(r * 0.18, r * 0.85);
      ctx.lineTo(-r * 0.88, r * 0.48);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Riveted plate seam & brass porthole ring
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(-r * 0.65, -r * 0.2);
      ctx.lineTo(r * 0.7, r * 0.22);
      ctx.stroke();

      // Glowing cyan XP recovery transponder core
      ctx.fillStyle = '#0f172a';
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.46, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      const beaconAlpha = 0.6 + Math.sin(waveOffset * 6 + crate.bobPhase) * 0.35;
      ctx.fillStyle = `rgba(125, 211, 252, ${beaconAlpha})`;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.24, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // 'ammo' -> Sleek Hexagonal Naval Ordnance & Missile Canister Pod
      ctx.rotate(-0.35);
      ctx.fillStyle = 'rgba(2, 6, 23, 0.44)';
      ctx.beginPath();
      ctx.roundRect(-r * 0.88 + 3, -r * 0.62 + 4, r * 1.76, r * 1.24, 5);
      ctx.fill();

      const podGrad = ctx.createLinearGradient(0, -r * 0.62, 0, r * 0.62);
      podGrad.addColorStop(0, '#4d7c0f');
      podGrad.addColorStop(0.5, '#365314');
      podGrad.addColorStop(1, '#1a2e05');
      ctx.fillStyle = podGrad;
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(-r * 0.88, -r * 0.62, r * 1.76, r * 1.24, 5);
      ctx.fill();
      ctx.stroke();

      // Twin brass shell/missile warhead tips protruding on right
      ctx.fillStyle = '#fbbf24';
      ctx.beginPath();
      ctx.arc(r * 0.56, -r * 0.26, 2.7, 0, Math.PI * 2);
      ctx.arc(r * 0.56, r * 0.26, 2.7, 0, Math.PI * 2);
      ctx.fill();

      // Stenciled yellow ordnance stripe
      ctx.fillStyle = '#facc15';
      ctx.fillRect(-r * 0.42, -r * 0.58, 4, r * 1.16);
    }

    ctx.restore();
  }
}
