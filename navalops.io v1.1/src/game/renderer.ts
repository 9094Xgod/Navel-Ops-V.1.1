/**
 * High-Performance Next-Level Tactical Naval Canvas 2D Renderer
 */

import { Aircraft, Crate, Island, OilRig, Particle, Projectile, ShipEntity } from './types';
import { SHIP_CLASSES } from './ships';
import { WORLD_SIZE } from './physics';
import { WaterTerrainRenderer } from './render/waterAndTerrain';
import { drawShipSprite } from './render/shipSprites';
import { drawWakeTrails } from './render/wakeRenderer';
import { ShipWakeTrail, stepWakeTrails } from './wakePhysics';
import {
  drawAimReticle,
  drawAircraftSprite,
  drawParticlesBatch,
  drawProjectileSprite,
  drawSonarSweep,
} from './render/weaponsAndAir';

export class NavalRenderer {
  public zoom: number = 0.9;
  public cameraX: number = WORLD_SIZE / 2;
  public cameraY: number = WORLD_SIZE / 2;
  private waveOffset: number = 0;
  private waterTerrain = new WaterTerrainRenderer();
  private wakeTrails = new Map<string, ShipWakeTrail>();

  public render(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    player: ShipEntity | null,
    ships: ShipEntity[],
    projectiles: Projectile[],
    aircraft: Aircraft[],
    islands: Island[],
    oilRigs: OilRig[],
    crates: Crate[],
    particles: Particle[],
    reticleWorld: { x: number; y: number },
    sonarSweepPhase: number,
    dt: number
  ) {
    this.waveOffset += dt * 0.8;

    // Follow player crisply and snap immediately on spawn/teleport jumps
    if (player && (!player.sinkProgress || player.sinkProgress < 1)) {
      const camDist = Math.hypot(player.x - this.cameraX, player.y - this.cameraY);
      if (camDist > 420) {
        this.cameraX = player.x;
        this.cameraY = player.y;
      } else {
        const follow = 1 - Math.exp(-16 * dt);
        this.cameraX += (player.x - this.cameraX) * follow;
        this.cameraY += (player.y - this.cameraY) * follow;
      }
    }

    ctx.save();
    // Clear screen with deep ocean tone
    ctx.fillStyle = '#07172b';
    ctx.fillRect(0, 0, width, height);

    // Camera transform
    ctx.translate(width / 2, height / 2);
    ctx.scale(this.zoom, this.zoom);
    ctx.translate(-this.cameraX, -this.cameraY);

    // Compute visible viewport bounds in world coordinates for culling
    const halfW = (width / 2) / this.zoom + 240;
    const halfH = (height / 2) / this.zoom + 240;
    const viewLeft = this.cameraX - halfW;
    const viewRight = this.cameraX + halfW;
    const viewTop = this.cameraY - halfH;
    const viewBottom = this.cameraY + halfH;

    // Step world-space hydrodynamic ship wakes decoupled from ship heading/position
    stepWakeTrails(this.wakeTrails, ships, SHIP_CLASSES, dt);

    // 1. Dynamic Ocean Water Shader & Hull Wave Displacements
    this.drawDynamicWaterShader(ctx, viewLeft, viewRight, viewTop, viewBottom, ships);

    // 2. World Bounds Perimeter
    this.waterTerrain.drawWorldBorder(ctx, this.waveOffset);

    // 3. Oil Rigs & Offshore Bases
    for (const rig of oilRigs) {
      if (this.isVisible(rig.x, rig.y, rig.radius + 140, viewLeft, viewRight, viewTop, viewBottom)) {
        this.waterTerrain.drawOilRig(ctx, rig, this.waveOffset);
      }
    }

    // 4. Crates & Salvage Pickups
    for (const crate of crates) {
      if (this.isVisible(crate.x, crate.y, crate.radius + 32, viewLeft, viewRight, viewTop, viewBottom)) {
        this.waterTerrain.drawCrate(ctx, crate, this.waveOffset);
      }
    }

    // 5. World-Space Hydrodynamic Wakes & Water Particles
    drawWakeTrails(ctx, this.wakeTrails, viewLeft, viewRight, viewTop, viewBottom, this.waveOffset);
    drawParticlesBatch(ctx, particles);

    // 6. Active Sonar Sweep Rings
    drawSonarSweep(ctx, ships, sonarSweepPhase);

    // 7. Ships (Sorted so sinking ships are below, surface ships above)
    const sortedShips = [...ships].sort((a, b) => {
      const aSink = a.sinkProgress || 0;
      const bSink = b.sinkProgress || 0;
      return aSink - bSink;
    });

    for (const ship of sortedShips) {
      const def = SHIP_CLASSES[ship.classId];
      if (!def) continue;
      if (this.isVisible(ship.x, ship.y, def.length + 140, viewLeft, viewRight, viewTop, viewBottom)) {
        drawShipSprite(ctx, ship, def, player, this.waveOffset);
      }
    }

    // 8. Projectiles (Shells, Torpedoes, Nuclear Poseidon, Missiles, SAMs, Decoys)
    for (const p of projectiles) {
      if (this.isVisible(p.x, p.y, 65, viewLeft, viewRight, viewTop, viewBottom)) {
        drawProjectileSprite(ctx, p, this.waveOffset);
      }
    }

    // 9. Aircraft Squadrons
    for (const plane of aircraft) {
      if (this.isVisible(plane.x, plane.y, 70, viewLeft, viewRight, viewTop, viewBottom)) {
        drawAircraftSprite(ctx, plane, this.waveOffset);
      }
    }

    // 10. Islands, Lagoons, Icebergs & Shoreline Surf
    for (const island of islands) {
      if (this.isVisible(island.x, island.y, island.radius + 170, viewLeft, viewRight, viewTop, viewBottom)) {
        this.waterTerrain.drawIsland(ctx, island, this.waveOffset);
      }
    }

    // 11. Mouse Aim Reticle & Tactical Rangefinder (for player)
    if (player && (!player.sinkProgress || player.sinkProgress < 0.5)) {
      drawAimReticle(ctx, player, reticleWorld);
    }

    ctx.restore();

    // 12. Subtle Atmospheric Deep-Sea Screen Vignette
    const outerR = Math.max(width, height) * 0.72;
    const vig = ctx.createRadialGradient(
      width * 0.5,
      height * 0.5,
      outerR * 0.45,
      width * 0.5,
      height * 0.5,
      outerR
    );
    vig.addColorStop(0, 'rgba(2, 6, 23, 0)');
    vig.addColorStop(1, 'rgba(2, 6, 23, 0.36)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, width, height);
  }

  private drawDynamicWaterShader(
    ctx: CanvasRenderingContext2D,
    l: number,
    r: number,
    t: number,
    b: number,
    ships: ShipEntity[]
  ) {
    // Multi-octave procedural water shader, caustic interference, swells & wave crests
    this.waterTerrain.drawOcean(ctx, l, r, t, b, this.waveOffset);

    // Hydrodynamic hull-conforming displacement ripple rings radiating around visible surface/shallow ships
    for (const ship of ships) {
      if ((ship.sinkProgress ?? 0) >= 0.9) continue;
      if (ship.isSubmerged && (ship.diveDepth ?? 0) > 0.65) continue;

      const def = SHIP_CLASSES[ship.classId];
      if (!def || !this.isVisible(ship.x, ship.y, def.length + 140, l, r, t, b)) continue;

      const halfLen = def.length * 0.5;
      const halfBeam = def.beam * 0.5;
      const speedNorm = Math.min(1, Math.abs(ship.speed) / 110);
      const basePhase = (this.waveOffset * (0.72 + speedNorm * 0.65) + (ship.x + ship.y) * 0.002) % 1;

      ctx.save();
      ctx.translate(ship.x, ship.y);
      ctx.rotate(ship.heading);

      // Two subtle hull-hugging waterline bobbing ripples (real trailing wake is handled in world space)
      const rippleVis = Math.max(0.28, 1 - speedNorm * 0.55);
      for (let ring = 0; ring < 2; ring++) {
        const phase = (basePhase + ring * 0.5) % 1;
        const alpha = (1 - phase) * (0.14 + speedNorm * 0.08) * rippleVis;
        const rl = halfLen * (1.03 + phase * 0.16);
        const rb = halfBeam * (1.14 + phase * 0.48);

        ctx.strokeStyle = `rgba(186, 230, 253, ${alpha})`;
        ctx.lineWidth = 1.4 - phase * 0.4;
        ctx.beginPath();
        ctx.moveTo(rl, 0);
        ctx.bezierCurveTo(rl * 0.5, rb * 0.86, -rl * 0.25, rb, -rl * 1.02, rb * 0.68);
        ctx.bezierCurveTo(-rl * 1.08, 0, -rl * 1.08, 0, -rl * 1.02, -rb * 0.68);
        ctx.bezierCurveTo(-rl * 0.25, -rb, rl * 0.5, -rb * 0.86, rl, 0);
        ctx.closePath();
        ctx.stroke();
      }

      ctx.restore();
    }
  }

  private isVisible(x: number, y: number, radius: number, l: number, r: number, t: number, b: number): boolean {
    return x + radius >= l && x - radius <= r && y + radius >= t && y - radius <= b;
  }
}
