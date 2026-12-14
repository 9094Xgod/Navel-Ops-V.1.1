/**
 * Pure Naval Physics & Mathematical Utilities
 */

import { Island, OilRig, ShipClassDef, ShipEntity, ThrottleSetting } from './types';

export const WORLD_SIZE = 14000; // 14000 x 14000 ocean arena
export const NORTH_POLE_Y = WORLD_SIZE * 0.16; // 0..2240
export const SOUTH_POLE_Y = WORLD_SIZE * 0.84; // 11760..14000

export function isPolarRegion(y: number): boolean {
  return y <= NORTH_POLE_Y || y >= SOUTH_POLE_Y;
}

export const THROTTLE_MULTIPLIERS: Record<ThrottleSetting, number> = {
  [-1]: -0.35, // Reverse
  0: 0.0,      // Stop
  1: 0.25,     // Slow
  2: 0.55,     // Half
  3: 0.85,     // Full
  4: 1.0,      // Flank Speed
};

/**
 * Normalizes angle to range [-PI, PI]
 */
export function normalizeAngle(angle: number): number {
  while (angle > Math.PI) angle -= Math.PI * 2;
  while (angle < -Math.PI) angle += Math.PI * 2;
  return angle;
}

/**
 * Calculate shortest angular difference from a to b
 */
export function angleDiff(a: number, b: number): number {
  return normalizeAngle(b - a);
}

/**
 * Distance between two points
 */
export function dist(x1: number, y1: number, x2: number, y2: number): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  return Math.hypot(dx, dy);
}

/**
 * Smoothly updates ship rudder angle from steering intent (-1..1) with crisp auto-centering
 */
export function updateShipRudder(
  ship: ShipEntity,
  classDef: ShipClassDef,
  steerIntent: number,
  dt: number
): void {
  const clampedIntent = Math.max(-1, Math.min(1, steerIntent));
  const rudderSpeed = classDef.rudderResponse * 2.8;
  if (Math.abs(clampedIntent) > 0.01) {
    ship.rudderAngle = Math.max(
      -1,
      Math.min(1, ship.rudderAngle + clampedIntent * rudderSpeed * dt)
    );
  } else {
    // Crisp return-to-center so releasing A/D stops turning promptly without residual drift
    const centerSpeed = classDef.rudderResponse * 5.0;
    if (Math.abs(ship.rudderAngle) <= Math.max(0.04, centerSpeed * dt)) {
      ship.rudderAngle = 0;
    } else {
      ship.rudderAngle -= Math.sign(ship.rudderAngle) * centerSpeed * dt;
    }
  }
}

/**
 * Update ship kinematics for a discrete dt
 */
export function updateShipKinematics(
  ship: ShipEntity,
  classDef: ShipClassDef,
  dt: number,
  speedMultiplier: number = 1.0
): void {
  if ((ship.collisionCooldown ?? 0) > 0) {
    ship.collisionCooldown = Math.max(0, (ship.collisionCooldown ?? 0) - dt);
  }

  if (ship.sinkProgress && ship.sinkProgress > 0) {
    // Sinking ship slows down to halt and lists
    ship.speed *= Math.max(0, 1 - dt * 1.5);
    ship.x += Math.cos(ship.heading) * ship.speed * dt;
    ship.y += Math.sin(ship.heading) * ship.speed * dt;
    ship.sinkProgress = Math.min(1.0, ship.sinkProgress + dt * 0.22);
    ship.listAngle = (ship.listAngle ?? 0) + dt * 0.15;
    return;
  }

  // Submarine dive state adjustments
  let targetSpeedRatio = THROTTLE_MULTIPLIERS[ship.throttle];
  if (ship.isSubmerged) {
    targetSpeedRatio *= 0.65; // Slower while underwater
    ship.diveDepth = Math.min(1.0, (ship.diveDepth ?? 0) + dt * 0.4);
    ship.oxygen = Math.max(0, (ship.oxygen ?? 100) - dt * 2.5);
    if (ship.oxygen <= 0) {
      // Out of air! Force surface
      ship.isSubmerged = false;
    }
  } else {
    ship.diveDepth = Math.max(0, (ship.diveDepth ?? 0) - dt * 0.5);
    ship.oxygen = Math.min(100, (ship.oxygen ?? 100) + dt * 6.0);
  }

  const targetSpeed = targetSpeedRatio * (classDef.topSpeedKnots * 4.2) * speedMultiplier;

  // Speed transition with inertia
  const accel = classDef.acceleration * 4.0;
  if (ship.speed < targetSpeed) {
    ship.speed = Math.min(targetSpeed, ship.speed + accel * dt);
  } else if (ship.speed > targetSpeed) {
    ship.speed = Math.max(targetSpeed, ship.speed - accel * 1.2 * dt);
  }

  // Turn rate depends on current speed (ships need water flow over rudder to steer effectively)
  const speedFactor = Math.min(1.0, Math.abs(ship.speed) / (classDef.topSpeedKnots * 1.8) + 0.15);
  const effectiveTurnRate = classDef.turnRate * ship.rudderAngle * speedFactor;

  // If in reverse, rudder turns in reverse direction
  const reverseDir = ship.speed < -1 ? -1 : 1;
  ship.heading = normalizeAngle(ship.heading + effectiveTurnRate * reverseDir * dt);

  // Apply displacement
  ship.x += Math.cos(ship.heading) * ship.speed * dt;
  ship.y += Math.sin(ship.heading) * ship.speed * dt;

  // Clamp within world bounds
  const margin = classDef.length * 0.5 + 20;
  ship.x = Math.max(margin, Math.min(WORLD_SIZE - margin, ship.x));
  ship.y = Math.max(margin, Math.min(WORLD_SIZE - margin, ship.y));
}

/**
 * Checks if a point is inside an oriented ship hull (represented as circles along the ship's spine)
 */
export function pointInsideShip(
  px: number,
  py: number,
  ship: ShipEntity,
  classDef: ShipClassDef
): boolean {
  const cos = Math.cos(ship.heading);
  const sin = Math.sin(ship.heading);
  const halfLen = classDef.length * 0.5;
  const radius = classDef.beam * 0.55;

  // Use 3 overlapping collision circles along ship spine from bow to stern
  const samplePoints = [-0.35, 0, 0.35];
  for (const s of samplePoints) {
    const cx = ship.x + cos * (halfLen * s * 2);
    const cy = ship.y + sin * (halfLen * s * 2);
    if (dist(px, py, cx, cy) <= radius) {
      return true;
    }
  }
  return false;
}

function getShipSpineCircles(ship: ShipEntity, def: ShipClassDef): { x: number; y: number; r: number }[] {
  const cos = Math.cos(ship.heading);
  const sin = Math.sin(ship.heading);
  const offset = def.length * 0.3;
  const r = Math.max(8, def.beam * 0.52);
  return [
    { x: ship.x - cos * offset, y: ship.y - sin * offset, r },
    { x: ship.x, y: ship.y, r: r * 1.05 },
    { x: ship.x + cos * offset, y: ship.y + sin * offset, r },
  ];
}

/**
 * Prevents ships from sailing through OilRig helipads or solid Islands
 */
export function resolveObstacleCollisions(
  ship: ShipEntity,
  def: ShipClassDef,
  islands: Island[],
  oilRigs: OilRig[]
): boolean {
  if (ship.sinkProgress && ship.sinkProgress > 0) return false;
  let collided = false;

  // Solid helipads (OilRigs): platform physical radius is rig.radius * 0.72
  // (outer capture zone remains rig.radius * 2.2)
  for (const rig of oilRigs) {
    const solidRadius = rig.radius * 0.72;
    const spine = getShipSpineCircles(ship, def);
    for (const seg of spine) {
      const dx = seg.x - rig.x;
      const dy = seg.y - rig.y;
      const d = Math.hypot(dx, dy);
      const minD = solidRadius + seg.r;
      if (d < minD) {
        collided = true;
        const nx = d > 0.001 ? dx / d : Math.cos(ship.heading + Math.PI);
        const ny = d > 0.001 ? dy / d : Math.sin(ship.heading + Math.PI);
        const push = minD - d + 0.5;
        ship.x += nx * push;
        ship.y += ny * push;
        // Halt inward momentum
        const vDotN = Math.cos(ship.heading) * ship.speed * nx + Math.sin(ship.heading) * ship.speed * ny;
        if (vDotN < 0) {
          ship.speed = -Math.min(18, Math.abs(ship.speed) * 0.15);
        }
      }
    }
  }

  // Solid Islands
  for (const isl of islands) {
    const solidRadius = isl.radius * 0.88;
    const spine = getShipSpineCircles(ship, def);
    for (const seg of spine) {
      const dx = seg.x - isl.x;
      const dy = seg.y - isl.y;
      const d = Math.hypot(dx, dy);
      const minD = solidRadius + seg.r;
      if (d < minD) {
        collided = true;
        const nx = d > 0.001 ? dx / d : Math.cos(ship.heading + Math.PI);
        const ny = d > 0.001 ? dy / d : Math.sin(ship.heading + Math.PI);
        const push = minD - d + 0.5;
        ship.x += nx * push;
        ship.y += ny * push;
        const vDotN = Math.cos(ship.heading) * ship.speed * nx + Math.sin(ship.heading) * ship.speed * ny;
        if (vDotN < 0) {
          ship.speed = -Math.min(15, Math.abs(ship.speed) * 0.12);
        }
      }
    }
  }

  return collided;
}

/**
 * Check if two ships collide with each other (using spine circles)
 */
export function checkShipCollision(
  shipA: ShipEntity,
  defA: ShipClassDef,
  shipB: ShipEntity,
  defB: ShipClassDef
): boolean {
  // If one is deep submerged and other is surface, they pass under each other!
  if ((shipA.diveDepth && shipA.diveDepth > 0.6) !== (shipB.diveDepth && shipB.diveDepth > 0.6)) {
    return false;
  }

  // Quick bounding check
  const maxDist = (defA.length + defB.length) * 0.55;
  if (dist(shipA.x, shipA.y, shipB.x, shipB.y) > maxDist) {
    return false;
  }

  const spineA = getShipSpineCircles(shipA, defA);
  const spineB = getShipSpineCircles(shipB, defB);
  for (const a of spineA) {
    for (const b of spineB) {
      if (dist(a.x, a.y, b.x, b.y) < a.r + b.r) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Computes armor-weighted enemy collision damage so weaker armor receives noticeably higher damage.
 */
export function calculateCollisionDamagePair(
  shipA: ShipEntity,
  defA: ShipClassDef,
  shipB: ShipEntity,
  defB: ShipClassDef
): { damageToA: number; damageToB: number } {
  const vax = Math.cos(shipA.heading) * shipA.speed;
  const vay = Math.sin(shipA.heading) * shipA.speed;
  const vbx = Math.cos(shipB.heading) * shipB.speed;
  const vby = Math.sin(shipB.heading) * shipB.speed;
  const relSpeed = Math.hypot(vax - vbx, vay - vby);

  const kineticBase = Math.max(70, relSpeed * 1.45) + (defA.tier + defB.tier) * 18;

  // Higher armor reduces collision damage taken; weaker armor takes higher damage
  const vulnA = Math.max(0.18, 1.05 - defA.armor * 1.45);
  const vulnB = Math.max(0.18, 1.05 - defB.armor * 1.45);

  const massRatioA = Math.max(0.65, Math.min(1.75, Math.sqrt(defB.maxHp / Math.max(100, defA.maxHp))));
  const massRatioB = Math.max(0.65, Math.min(1.75, Math.sqrt(defA.maxHp / Math.max(100, defB.maxHp))));

  return {
    damageToA: Math.round(kineticBase * vulnA * massRatioA),
    damageToB: Math.round(kineticBase * vulnB * massRatioB),
  };
}

export interface ShipCollisionEvent {
  shipA: ShipEntity;
  shipB: ShipEntity;
  friendly: boolean;
  damageToA: number;
  damageToB: number;
  contactX: number;
  contactY: number;
}

/**
 * Resolves solid ship-to-ship collisions across a fleet:
 * - Ships never pass through each other (unless one is deep submerged vs surface)
 * - Teammate collision: sudden brake + gentle backward pull, 0 damage
 * - Enemy collision: solid pushback + armor-weighted damage to both ships
 */
export function resolveShipCollisions(
  ships: ShipEntity[],
  allClasses: Record<string, ShipClassDef>,
  gameMode: string
): ShipCollisionEvent[] {
  const events: ShipCollisionEvent[] = [];

  for (let i = 0; i < ships.length; i++) {
    const a = ships[i];
    if (a.sinkProgress && a.sinkProgress > 0) continue;
    const defA = allClasses[a.classId];
    if (!defA) continue;

    for (let j = i + 1; j < ships.length; j++) {
      const b = ships[j];
      if (b.sinkProgress && b.sinkProgress > 0) continue;
      const defB = allClasses[b.classId];
      if (!defB) continue;

      // Deep submerged submarine can pass beneath surface ships
      if ((a.diveDepth && a.diveDepth > 0.6) !== (b.diveDepth && b.diveDepth > 0.6)) {
        continue;
      }

      const maxCheck = (defA.length + defB.length) * 0.56;
      if (dist(a.x, a.y, b.x, b.y) > maxCheck) continue;

      const spineA = getShipSpineCircles(a, defA);
      const spineB = getShipSpineCircles(b, defB);

      let maxOverlap = 0;
      let bestNx = 0;
      let bestNy = 0;
      let contactX = (a.x + b.x) * 0.5;
      let contactY = (a.y + b.y) * 0.5;

      for (const sa of spineA) {
        for (const sb of spineB) {
          const dx = sb.x - sa.x;
          const dy = sb.y - sa.y;
          const d = Math.hypot(dx, dy);
          const minD = sa.r + sb.r;
          if (d < minD) {
            const overlap = minD - d;
            if (overlap > maxOverlap) {
              maxOverlap = overlap;
              if (d > 0.001) {
                bestNx = dx / d;
                bestNy = dy / d;
              } else {
                const cdx = b.x - a.x;
                const cdy = b.y - a.y;
                const cd = Math.hypot(cdx, cdy);
                bestNx = cd > 0.001 ? cdx / cd : 1;
                bestNy = cd > 0.001 ? cdy / cd : 0;
              }
              contactX = (sa.x + sb.x) * 0.5;
              contactY = (sa.y + sb.y) * 0.5;
            }
          }
        }
      }

      if (maxOverlap <= 0) continue;

      const friendly =
        gameMode === 'team' && a.team !== 'none' && b.team !== 'none' && a.team === b.team;

      // Resolve overlap completely across spine circles (up to 10 passes for deep collinear overlap)
      const cdx = b.x - a.x;
      const cdy = b.y - a.y;
      const cd = Math.hypot(cdx, cdy);
      if (cd > 0.001) {
        const dot = bestNx * cdx + bestNy * cdy;
        if (dot < 0) {
          bestNx = cdx / cd;
          bestNy = cdy / cd;
        }
      }

      const totalHp = Math.max(1, defA.maxHp + defB.maxHp);
      const shareA = defB.maxHp / totalHp;
      const shareB = defA.maxHp / totalHp;

      let passOverlap = maxOverlap;
      for (let pass = 0; pass < 10 && passOverlap > 0; pass++) {
        const extraPull = pass === 0 ? (friendly ? 3.0 : 4.5) : 1.0;
        const totalSep = passOverlap + extraPull;

        a.x = Math.max(20, Math.min(WORLD_SIZE - 20, a.x - bestNx * totalSep * shareA));
        a.y = Math.max(20, Math.min(WORLD_SIZE - 20, a.y - bestNy * totalSep * shareA));
        b.x = Math.max(20, Math.min(WORLD_SIZE - 20, b.x + bestNx * totalSep * shareB));
        b.y = Math.max(20, Math.min(WORLD_SIZE - 20, b.y + bestNy * totalSep * shareB));

        passOverlap = 0;
        const sA = getShipSpineCircles(a, defA);
        const sB = getShipSpineCircles(b, defB);
        for (const sa of sA) {
          for (const sb of sB) {
            const d = dist(sa.x, sa.y, sb.x, sb.y);
            const ov = sa.r + sb.r - d;
            if (ov > passOverlap) passOverlap = ov;
          }
        }
      }

      if (friendly) {
        // Teammate collision: sudden brake + mild backward pull, NO damage
        a.speed = -Math.min(22, Math.max(6, Math.abs(a.speed) * 0.22));
        b.speed = -Math.min(22, Math.max(6, Math.abs(b.speed) * 0.22));
        events.push({
          shipA: a,
          shipB: b,
          friendly: true,
          damageToA: 0,
          damageToB: 0,
          contactX,
          contactY,
        });
      } else {
        // Enemy collision: pushback + armor-weighted damage on cooldown
        a.speed *= 0.4;
        b.speed *= 0.4;

        let dmgA = 0;
        let dmgB = 0;
        if ((a.collisionCooldown ?? 0) <= 0 && (b.collisionCooldown ?? 0) <= 0) {
          const { damageToA, damageToB } = calculateCollisionDamagePair(a, defA, b, defB);
          dmgA = (a.spawnProtectionTimer ?? 0) > 0 ? 0 : damageToA;
          dmgB = (b.spawnProtectionTimer ?? 0) > 0 ? 0 : damageToB;
          a.collisionCooldown = 0.5;
          b.collisionCooldown = 0.5;
        }

        events.push({
          shipA: a,
          shipB: b,
          friendly: false,
          damageToA: dmgA,
          damageToB: dmgB,
          contactX,
          contactY,
        });
      }
    }
  }

  return events;
}

/**
 * Calculate damage inflicted on ship
 */
export function calculateHitDamage(
  rawDamage: number,
  weaponType: 'shell' | 'torpedo' | 'missile' | 'air_missile' | 'aa_missile' | 'decoy' | 'depth_charge',
  targetArmor: number,
  isSubmerged: boolean
): number {
  if (weaponType === 'decoy') return 0;

  // Submerged submarine immunity to shells
  if (isSubmerged && weaponType === 'shell') {
    return 0; // Shells skip or dissipate in water
  }

  if (weaponType === 'torpedo') {
    // Torpedoes ignore armor belt and punch below waterline
    return Math.round(rawDamage * 1.15);
  }

  if (weaponType === 'depth_charge') {
    if (isSubmerged) {
      // Double damage to submerged submarines!
      return Math.round(rawDamage * 2.0);
    }
    return Math.round(rawDamage * 0.5);
  }

  // Shells & Missiles subject to armor reduction
  const effectiveReduction = Math.min(0.65, targetArmor);
  return Math.round(rawDamage * (1 - effectiveReduction));
}

/**
 * Checks if target can upgrade given current XP
 */
export function getEligibleUpgrades(
  currentClass: ShipClassDef,
  currentXp: number,
  allClasses: Record<string, ShipClassDef>
): ShipClassDef[] {
  return currentClass.upgradeOptions
    .map(id => allClasses[id])
    .filter(targetClass => targetClass && currentXp >= targetClass.unlockedAtXp);
}
