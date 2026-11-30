import { ShipClassDef, ShipEntity } from './types';

export interface WakeNode {
  /** World-space starboard diverging Kelvin crest point */
  stbdX: number;
  stbdY: number;
  stbdVx: number;
  stbdVy: number;

  /** World-space port diverging Kelvin crest point */
  portX: number;
  portY: number;
  portVx: number;
  portVy: number;

  /** World-space stern propeller-wash centerline point */
  sternX: number;
  sternY: number;
  sternVx: number;
  sternVy: number;

  /** Ship heading & half-beam captured when stamped */
  heading: number;
  halfBeam: number;
  speedNorm: number;
  propRadius: number;
  age: number;
  maxAge: number;
  /** True when a teleport/spawn discontinuity precedes this node */
  gapBefore: boolean;
}

export interface ShipWakeTrail {
  shipId: string;
  lastEmitX: number;
  lastEmitY: number;
  hasLastEmit: boolean;
  nodes: WakeNode[];
}

export const MAX_WAKE_NODES_PER_SHIP = 44;
export const WAKE_TELEPORT_GAP_DIST = 260;

/**
 * Advances all world-space hydrodynamic wake nodes with independent wave propagation
 * and viscous fluid drag, then stamps new wake nodes from moving surface/periscope vessels.
 */
export function stepWakeTrails(
  trails: Map<string, ShipWakeTrail>,
  ships: ShipEntity[],
  shipDefs: Record<string, ShipClassDef>,
  dt: number
): void {
  const simDt = Math.min(0.05, Math.max(0, dt));
  const activeIds = new Set<string>();
  for (const s of ships) {
    activeIds.add(s.id);
  }

  // 1. Advance existing wake nodes purely in world-space water (decoupled from ship motion)
  if (simDt > 0) {
    const waveDispersionDrag = Math.exp(-0.55 * simDt);
    const propWashViscousDrag = Math.exp(-2.6 * simDt);

    for (const [shipId, trail] of trails.entries()) {
      const nodes = trail.nodes;
      let writeIdx = 0;
      for (let i = 0; i < nodes.length; i++) {
        const n = nodes[i];
        n.age += simDt;
        if (n.age >= n.maxAge) continue;

        n.stbdX += n.stbdVx * simDt;
        n.stbdY += n.stbdVy * simDt;
        n.stbdVx *= waveDispersionDrag;
        n.stbdVy *= waveDispersionDrag;

        n.portX += n.portVx * simDt;
        n.portY += n.portVy * simDt;
        n.portVx *= waveDispersionDrag;
        n.portVy *= waveDispersionDrag;

        n.sternX += n.sternVx * simDt;
        n.sternY += n.sternVy * simDt;
        n.sternVx *= propWashViscousDrag;
        n.sternVy *= propWashViscousDrag;

        n.propRadius += simDt * (3.6 + n.speedNorm * 5.2);

        nodes[writeIdx++] = n;
      }
      nodes.length = writeIdx;

      if (!activeIds.has(shipId) && nodes.length === 0) {
        trails.delete(shipId);
      }
    }
  }

  // 2. Stamp new world-space wake nodes for active moving vessels
  for (const ship of ships) {
    const def = shipDefs[ship.classId];
    if (!def) continue;

    const isSinking = (ship.sinkProgress ?? 0) > 0.25;
    const isDeepSub = def.category === 'submarine' && !!ship.isSubmerged && (ship.diveDepth ?? 0) > 0.6;
    const speedAbs = Math.abs(ship.speed);

    let trail = trails.get(ship.id);
    if (!trail) {
      trail = {
        shipId: ship.id,
        lastEmitX: ship.x,
        lastEmitY: ship.y,
        hasLastEmit: false,
        nodes: [],
      };
      trails.set(ship.id, trail);
    }

    if (isSinking || isDeepSub || speedAbs <= 6) {
      // Vessel stopped, sinking, or deep-dived: break continuity so restart doesn't stretch across
      if (isSinking || isDeepSub) {
        trail.hasLastEmit = false;
      }
      continue;
    }

    const fwdX = Math.cos(ship.heading);
    const fwdY = Math.sin(ship.heading);
    const stbdNormX = -fwdY;
    const stbdNormY = fwdX;

    const halfLen = def.length * 0.5;
    const halfBeam = def.beam * 0.5;
    const isReversing = ship.speed < -6;

    // Anchor emission at the vessel's aft/stern water contact point
    const sternBaseX = ship.x - fwdX * (halfLen * 0.88);
    const sternBaseY = ship.y - fwdY * (halfLen * 0.88);

    const dxFromLast = sternBaseX - trail.lastEmitX;
    const dyFromLast = sternBaseY - trail.lastEmitY;
    const distFromLast = Math.hypot(dxFromLast, dyFromLast);

    const emitSpacing = Math.max(8, Math.min(18, def.length * 0.13));
    const isTeleport = trail.hasLastEmit && distFromLast > WAKE_TELEPORT_GAP_DIST;

    if (!trail.hasLastEmit || isTeleport || distFromLast >= emitSpacing) {
      const speedNorm = Math.min(1.4, speedAbs / 105);
      const scaleFactor = Math.max(0.7, Math.min(1.5, def.length / 110));
      const maxAge = (isReversing ? 1.55 : 2.35 + speedNorm * 0.95) * (0.85 + scaleFactor * 0.25);

      // Diverging Kelvin bow/quarter wave origins
      const shoulderForward = isReversing ? -halfLen * 0.65 : halfLen * 0.28;
      const shoulderX = ship.x + fwdX * shoulderForward;
      const shoulderY = ship.y + fwdY * shoulderForward;
      const lateralOffset = halfBeam * (isReversing ? 0.62 : 0.78);

      // Kelvin diverging wave outward propagation (~19.5 deg wave pattern + slight aft slip)
      const outSpeed = (isReversing ? 5 : 9 + speedNorm * 22) * (0.85 + scaleFactor * 0.18);
      const backSlip = (isReversing ? -1 : 1) * (2.5 + speedNorm * 6);
      const rudderLat = (ship.rudderAngle || 0) * speedNorm * 6.5;

      // Twin-screw / stern prop-wash momentum pushed backward into water at stamp time
      const propBackSpeed = (isReversing ? -1 : 1) * (10 + speedNorm * 28);

      const node: WakeNode = {
        stbdX: shoulderX + stbdNormX * lateralOffset,
        stbdY: shoulderY + stbdNormY * lateralOffset,
        stbdVx: stbdNormX * outSpeed - fwdX * backSlip,
        stbdVy: stbdNormY * outSpeed - fwdY * backSlip,

        portX: shoulderX - stbdNormX * lateralOffset,
        portY: shoulderY - stbdNormY * lateralOffset,
        portVx: -stbdNormX * outSpeed - fwdX * backSlip,
        portVy: -stbdNormY * outSpeed - fwdY * backSlip,

        sternX: sternBaseX,
        sternY: sternBaseY,
        sternVx: -fwdX * propBackSpeed + stbdNormX * rudderLat,
        sternVy: -fwdY * propBackSpeed + stbdNormY * rudderLat,

        heading: ship.heading,
        halfBeam,
        speedNorm: isReversing ? speedNorm * 0.5 : speedNorm,
        propRadius: Math.max(2.6, halfBeam * 0.32),
        age: 0,
        maxAge,
        gapBefore: !trail.hasLastEmit || isTeleport,
      };

      trail.nodes.push(node);
      if (trail.nodes.length > MAX_WAKE_NODES_PER_SHIP) {
        trail.nodes.shift();
        if (trail.nodes.length > 0) {
          trail.nodes[0].gapBefore = true;
        }
      }

      trail.lastEmitX = sternBaseX;
      trail.lastEmitY = sternBaseY;
      trail.hasLastEmit = true;
    }
  }
}
