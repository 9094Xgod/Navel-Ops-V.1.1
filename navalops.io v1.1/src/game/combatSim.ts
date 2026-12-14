/**
 * Shared Combat Simulation Helpers for Carrier Air Wings, AA Interception & Guided Weapons
 * Used identically by both Solo (NavalEngine) and Authoritative Multiplayer (RoomInstance).
 */

import { Aircraft, AircraftType, Projectile, ShipClassDef, ShipEntity } from './types';
import { SHIP_CLASSES } from './ships';
import { angleDiff, dist, normalizeAngle } from './physics';
import {
  canShipFire,
  findNearestDecoyTarget,
  getMissileMaxHpForTier,
  isFriendlyTarget,
  applyManualCarrierTarget,
} from './rules';

export interface SimSoundTrigger {
  event: 'cannon' | 'ciws' | 'torpedo' | 'missile_launch' | 'missile_hit' | 'aa_intercept' | 'decoy' | 'explosion';
  x: number;
  y: number;
  caliber?: number;
  ownerId: string;
}

export function getAircraftStats(type: AircraftType): {
  speed: number;
  maxHp: number;
  weaponType: 'torpedo' | 'air_missile';
  damage: number;
  weaponSpeed: number;
  weaponRange: number;
  cooldown: number;
} {
  switch (type) {
    case 'seahawk_heli':
      return {
        speed: 225,
        maxHp: 210,
        weaponType: 'torpedo',
        damage: 250,
        weaponSpeed: 310,
        weaponRange: 1450,
        cooldown: 5.2,
      };
    case 'super_hornet':
      return {
        speed: 345,
        maxHp: 240,
        weaponType: 'air_missile',
        damage: 115,
        weaponSpeed: 540,
        weaponRange: 1600,
        cooldown: 4.4,
      };
    case 'torpedo_bomber':
      return {
        speed: 235,
        maxHp: 190,
        weaponType: 'torpedo',
        damage: 230,
        weaponSpeed: 295,
        weaponRange: 1350,
        cooldown: 5.8,
      };
    case 'fighter':
    default:
      return {
        speed: 325,
        maxHp: 200,
        weaponType: 'air_missile',
        damage: 85,
        weaponSpeed: 500,
        weaponRange: 1400,
        cooldown: 4.8,
      };
  }
}

/**
 * Spawns capped air-wing units for alive carriers and updates all airborne aircraft AI.
 */
export function stepCarrierAirWings(
  allShips: ShipEntity[],
  aircraft: Aircraft[],
  projectiles: Projectile[],
  gameMode: string,
  dt: number,
  onSound?: (s: SimSoundTrigger) => void
): void {
  const shipById = new Map<string, ShipEntity>();
  for (const s of allShips) {
    shipById.set(s.id, s);
  }

  // 1. Carrier Deck Launching (respecting simultaneous per-type caps)
  for (const carrier of allShips) {
    if (!canShipFire(carrier)) continue;
    const def = SHIP_CLASSES[carrier.classId];
    if (!def?.airWing) continue;

    if (carrier.aircraftCooldown > 0) {
      carrier.aircraftCooldown = Math.max(0, carrier.aircraftCooldown - dt);
    }
    if (carrier.aircraftCooldown > 0) continue;

    const wing = def.airWing;
    const heliType = wing.helicopterType || 'seahawk_heli';
    const jetType = wing.jetType || 'super_hornet';

    let activeHelis = 0;
    let activeJets = 0;
    for (const a of aircraft) {
      if (a.carrierId !== carrier.id) continue;
      if (a.type === heliType) activeHelis++;
      else if (a.type === jetType) activeJets++;
    }

    let spawnType: AircraftType | null = null;
    if (activeHelis < wing.helicopters && activeJets < wing.jets) {
      // Alternate launching helicopters and jets cleanly
      spawnType = activeHelis <= activeJets ? heliType : jetType;
    } else if (activeHelis < wing.helicopters) {
      spawnType = heliType;
    } else if (activeJets < wing.jets) {
      spawnType = jetType;
    }

    if (spawnType) {
      const stats = getAircraftStats(spawnType);
      const launchOffset = (Math.random() - 0.5) * 18;
      const cos = Math.cos(carrier.heading);
      const sin = Math.sin(carrier.heading);
      aircraft.push({
        id: `air_${carrier.id}_${Date.now()}_${Math.random()}`,
        carrierId: carrier.id,
        team: carrier.team,
        isPlayerOwned: carrier.isPlayer || !!carrier.isHuman,
        type: spawnType,
        x: carrier.x + cos * 30 - sin * launchOffset,
        y: carrier.y + sin * 30 + cos * launchOffset,
        heading: carrier.heading,
        speed: stats.speed,
        hp: stats.maxHp,
        maxHp: stats.maxHp,
        targetShipId: carrier.manualTargetId,
        weaponCooldown: 1.5,
        orbitAngle: Math.random() * Math.PI * 2,
        payloadLoaded: true,
        returningToCarrier: !carrier.manualTargetId,
        altitude: 1,
      });
      carrier.aircraftCooldown = wing.launchInterval;
    }
  }

  // Clear dead/invalid manual strike targets once so the entire carrier air wing returns together
  for (const carrier of allShips) {
    if (!carrier.manualTargetId) continue;
    const manual = shipById.get(carrier.manualTargetId);
    if (!manual || !canShipFire(manual) || isFriendlyTarget(carrier.team, manual.team, gameMode)) {
      applyManualCarrierTarget(carrier, undefined, aircraft);
    }
  }

  // 2. Update airborne aircraft flight, strike targeting, weapon release, and return-to-carrier
  for (let i = aircraft.length - 1; i >= 0; i--) {
    const plane = aircraft[i];
    const carrier = shipById.get(plane.carrierId);

    // Destroyed or carrier sunk -> remove aircraft
    if (plane.hp <= 0 || !carrier || !canShipFire(carrier)) {
      aircraft.splice(i, 1);
      continue;
    }

    const carrierDef = SHIP_CLASSES[carrier.classId];
    const stats = getAircraftStats(plane.type);

    if (plane.weaponCooldown > 0) {
      plane.weaponCooldown = Math.max(0, plane.weaponCooldown - dt);
    }

    // Check carrier manual strike target first
    let manualTarget: ShipEntity | null = null;
    if (carrier.manualTargetId) {
      const manual = shipById.get(carrier.manualTargetId);
      if (manual && canShipFire(manual) && !isFriendlyTarget(carrier.team, manual.team, gameMode)) {
        manualTarget = manual;
        plane.targetShipId = manual.id;
        plane.returningToCarrier = false;
      }
    }

    // Defensive close-escort scan: only defend threats close to the carrier (1050m) while staying in carrier orbit
    const ESCORT_DEFENSE_RANGE = 1050;
    let escortThreat: ShipEntity | null = null;
    if (!manualTarget && !plane.returningToCarrier) {
      let bestDist = ESCORT_DEFENSE_RANGE;
      for (const s of allShips) {
        if (s.id === carrier.id || !canShipFire(s)) continue;
        if (isFriendlyTarget(carrier.team, s.team, gameMode)) continue;
        // Submerged submarines can only be hunted by Seahawk ASW helicopters / torpedo bombers
        if (s.isSubmerged && (s.diveDepth ?? 0) > 0.5 && plane.type !== 'seahawk_heli' && plane.type !== 'torpedo_bomber') {
          continue;
        }
        const d = dist(carrier.x, carrier.y, s.x, s.y);
        if (d < bestDist) {
          bestDist = d;
          escortThreat = s;
        }
      }
      plane.targetShipId = escortThreat?.id;
    }

    let goalX: number;
    let goalY: number;

    if (manualTarget) {
      // Manual Strike Order [T]: Fly out to locked enemy and orbit strike perimeter
      const dToTarget = dist(plane.x, plane.y, manualTarget.x, manualTarget.y);
      const attackStandOff = stats.weaponType === 'torpedo' ? 560 : 820;

      if (dToTarget > attackStandOff) {
        goalX = manualTarget.x;
        goalY = manualTarget.y;
      } else {
        plane.orbitAngle = normalizeAngle(plane.orbitAngle + dt * 0.9);
        goalX = manualTarget.x + Math.cos(plane.orbitAngle) * attackStandOff;
        goalY = manualTarget.y + Math.sin(plane.orbitAngle) * attackStandOff;
      }

      const fireRange = stats.weaponType === 'torpedo' ? 920 : 1220;
      if (plane.weaponCooldown <= 0 && dToTarget <= fireRange) {
        plane.weaponCooldown = stats.cooldown;
        const aimAngle = Math.atan2(manualTarget.y - plane.y, manualTarget.x - plane.x);
        releaseAircraftWeapon(plane, carrier, manualTarget, aimAngle, stats, projectiles, onSound);
      }
    } else {
      // Unassigned CAP Escort: Stay orbiting near carrier ship & defend close-in threats without flying away
      const orbitRadius = plane.type === 'seahawk_heli' || plane.type === 'torpedo_bomber' ? 220 : 340;
      plane.orbitAngle = normalizeAngle(plane.orbitAngle + dt * (plane.type === 'seahawk_heli' ? 0.65 : 0.85));
      goalX = carrier.x + Math.cos(plane.orbitAngle) * orbitRadius;
      goalY = carrier.y + Math.sin(plane.orbitAngle) * orbitRadius;

      if (plane.returningToCarrier && dist(plane.x, plane.y, carrier.x, carrier.y) <= 420) {
        plane.returningToCarrier = false;
      }

      if (escortThreat && !plane.returningToCarrier) {
        const dToThreat = dist(plane.x, plane.y, escortThreat.x, escortThreat.y);
        const fireRange = stats.weaponType === 'torpedo' ? 950 : 1200;
        if (plane.weaponCooldown <= 0 && dToThreat <= fireRange) {
          plane.weaponCooldown = stats.cooldown;
          const aimAngle = Math.atan2(escortThreat.y - plane.y, escortThreat.x - plane.x);
          releaseAircraftWeapon(plane, carrier, escortThreat, aimAngle, stats, projectiles, onSound);
        }
      }
    }

    // Smooth steering toward goal
    const desiredHeading = Math.atan2(goalY - plane.y, goalX - plane.x);
    const diff = angleDiff(plane.heading, desiredHeading);
    const maxTurn = (plane.type === 'seahawk_heli' ? 3.2 : 2.5) * dt;
    plane.heading = normalizeAngle(plane.heading + Math.max(-maxTurn, Math.min(maxTurn, diff)));
    plane.x += Math.cos(plane.heading) * plane.speed * dt;
    plane.y += Math.sin(plane.heading) * plane.speed * dt;
  }
}

function releaseAircraftWeapon(
  plane: Aircraft,
  carrier: ShipEntity,
  targetShip: ShipEntity,
  aimAngle: number,
  stats: ReturnType<typeof getAircraftStats>,
  projectiles: Projectile[],
  onSound?: (s: SimSoundTrigger) => void
): void {
  if (stats.weaponType === 'torpedo') {
    projectiles.push({
      id: `air_torp_${Date.now()}_${Math.random()}`,
      ownerId: carrier.id,
      isPlayerOwned: carrier.isPlayer || !!carrier.isHuman,
      team: carrier.team,
      type: 'torpedo',
      x: plane.x,
      y: plane.y,
      vx: Math.cos(aimAngle) * stats.weaponSpeed,
      vy: Math.sin(aimAngle) * stats.weaponSpeed,
      heading: aimAngle,
      speed: stats.weaponSpeed,
      damage: stats.damage,
      rangeRemaining: stats.weaponRange,
      caliber: 450,
      isHoming: true,
      homingTargetId: targetShip.id,
      homingKind: 'ship',
      age: 0,
      maxAge: stats.weaponRange / stats.weaponSpeed,
    });
    onSound?.({ event: 'torpedo', x: plane.x, y: plane.y, ownerId: carrier.id });
  } else {
    const carrierTier = SHIP_CLASSES[carrier.classId]?.tier ?? 6;
    const missileHp = getMissileMaxHpForTier(carrierTier);
    projectiles.push({
      id: `air_msl_${Date.now()}_${Math.random()}`,
      ownerId: carrier.id,
      isPlayerOwned: carrier.isPlayer || !!carrier.isHuman,
      team: carrier.team,
      type: 'air_missile',
      x: plane.x,
      y: plane.y,
      vx: Math.cos(aimAngle) * stats.weaponSpeed,
      vy: Math.sin(aimAngle) * stats.weaponSpeed,
      heading: aimAngle,
      speed: stats.weaponSpeed,
      damage: stats.damage,
      rangeRemaining: stats.weaponRange,
      caliber: 130,
      hp: missileHp,
      maxHp: missileHp,
      isHoming: true,
      homingTargetId: targetShip.id,
      homingKind: 'ship',
      age: 0,
      maxAge: stats.weaponRange / stats.weaponSpeed,
    });
    onSound?.({ event: 'missile_launch', x: plane.x, y: plane.y, ownerId: carrier.id });
  }
}

/**
 * Automated AA Missile Launcher (20s cooldown) & CIWS Air-Defense loop.
 * Shoots down enemy aircraft AND incoming enemy missiles mid-air.
 */
export function stepAntiAirDefenses(
  allShips: ShipEntity[],
  aircraft: Aircraft[],
  projectiles: Projectile[],
  gameMode: string,
  dt: number,
  onSound?: (s: SimSoundTrigger) => void
): void {
  for (const ship of allShips) {
    if (!canShipFire(ship)) continue;
    const def = SHIP_CLASSES[ship.classId];
    if (!def) continue;

    const isSubmerged = !!(ship.isSubmerged && (ship.diveDepth ?? 0) > 0.35);
    if (isSubmerged) continue;

    def.turrets.forEach((turretDef, idx) => {
      const state = ship.turretStates[idx];
      if (!state) return;

      // Advance cooldown for AI/AA turrets that might not tick in manual gun input
      if (turretDef.type === 'aa_missile' && state.cooldownTimer > 0) {
        state.cooldownTimer = Math.max(0, state.cooldownTimer - dt);
      }

      if (turretDef.type === 'aa_missile' && state.cooldownTimer <= 0) {
        // Priority 1: Intercept incoming enemy missile in range
        let bestMissile: Projectile | null = null;
        let bestMissileDist = turretDef.range;
        for (const p of projectiles) {
          if (p.type !== 'missile' && p.type !== 'air_missile') continue;
          if (p.ownerId === ship.id) continue;
          if (isFriendlyTarget(ship.team, p.team, gameMode)) continue;
          const d = dist(ship.x, ship.y, p.x, p.y);
          if (d < bestMissileDist) {
            bestMissileDist = d;
            bestMissile = p;
          }
        }

        // Priority 2: Shoot down enemy aircraft in range
        let bestPlane: Aircraft | null = null;
        let bestPlaneDist = turretDef.range;
        if (!bestMissile) {
          for (const a of aircraft) {
            if (a.carrierId === ship.id || a.hp <= 0) continue;
            if (isFriendlyTarget(ship.team, a.team, gameMode)) continue;
            const d = dist(ship.x, ship.y, a.x, a.y);
            if (d < bestPlaneDist) {
              bestPlaneDist = d;
              bestPlane = a;
            }
          }
        }

        const targetX = bestMissile ? bestMissile.x : bestPlane ? bestPlane.x : null;
        const targetY = bestMissile ? bestMissile.y : bestPlane ? bestPlane.y : null;
        const targetId = bestMissile ? bestMissile.id : bestPlane ? bestPlane.id : null;
        const targetKind: 'missile' | 'aircraft' = bestMissile ? 'missile' : 'aircraft';

        if (targetX !== null && targetY !== null && targetId) {
          state.cooldownTimer = turretDef.reloadTime; // 20s cooldown
          const cos = Math.cos(ship.heading);
          const sin = Math.sin(ship.heading);
          const wx = ship.x + cos * turretDef.xOffset - sin * turretDef.yOffset;
          const wy = ship.y + sin * turretDef.xOffset + cos * turretDef.yOffset;
          const launchAngle = Math.atan2(targetY - wy, targetX - wx);
          state.angle = launchAngle;

          projectiles.push({
            id: `aam_${Date.now()}_${Math.random()}`,
            ownerId: ship.id,
            isPlayerOwned: ship.isPlayer || !!ship.isHuman,
            team: ship.team,
            type: 'aa_missile',
            x: wx,
            y: wy,
            vx: Math.cos(launchAngle) * turretDef.projectileSpeed,
            vy: Math.sin(launchAngle) * turretDef.projectileSpeed,
            heading: launchAngle,
            speed: turretDef.projectileSpeed,
            damage: turretDef.damage,
            rangeRemaining: turretDef.range * 1.25,
            caliber: turretDef.caliberMm,
            homingTargetId: targetId,
            homingKind: targetKind,
            isHoming: true,
            age: 0,
            maxAge: (turretDef.range * 1.25) / turretDef.projectileSpeed,
          });
          onSound?.({ event: 'missile_launch', x: wx, y: wy, ownerId: ship.id });
        }
      } else if (turretDef.type === 'ciws' && state.cooldownTimer <= 0) {
        // Automated CIWS anti-aircraft & missile point defense
        let nearestPlane: Aircraft | null = null;
        let minPlaneDist = turretDef.range;
        for (const a of aircraft) {
          if (a.carrierId === ship.id || a.hp <= 0) continue;
          if (isFriendlyTarget(ship.team, a.team, gameMode)) continue;
          const d = dist(ship.x, ship.y, a.x, a.y);
          if (d < minPlaneDist) {
            minPlaneDist = d;
            nearestPlane = a;
          }
        }

        let nearestMissile: Projectile | null = null;
        if (!nearestPlane) {
          let minMissileDist = turretDef.range * 0.9;
          for (const m of projectiles) {
            if ((m.type !== 'missile' && m.type !== 'air_missile') || m.ownerId === ship.id || m.rangeRemaining <= 0) continue;
            if (isFriendlyTarget(ship.team, m.team, gameMode)) continue;
            const d = dist(ship.x, ship.y, m.x, m.y);
            if (d < minMissileDist) {
              minMissileDist = d;
              nearestMissile = m;
            }
          }
        }

        const targetX = nearestPlane ? nearestPlane.x : nearestMissile ? nearestMissile.x : null;
        const targetY = nearestPlane ? nearestPlane.y : nearestMissile ? nearestMissile.y : null;

        if (targetX !== null && targetY !== null) {
          state.cooldownTimer = Math.max(0.14, turretDef.reloadTime * 1.4);
          const cos = Math.cos(ship.heading);
          const sin = Math.sin(ship.heading);
          const wx = ship.x + cos * turretDef.xOffset - sin * turretDef.yOffset;
          const wy = ship.y + sin * turretDef.xOffset + cos * turretDef.yOffset;
          const aim = Math.atan2(targetY - wy, targetX - wx) + (Math.random() - 0.5) * 0.06;
          state.angle = aim;

          const aaShellDamage = Math.max(10, Math.min(30, Math.round(turretDef.damage * 1.15)));
          projectiles.push({
            id: `aa_ciws_${Date.now()}_${Math.random()}`,
            ownerId: ship.id,
            isPlayerOwned: ship.isPlayer || !!ship.isHuman,
            team: ship.team,
            type: 'shell',
            isAa: true,
            x: wx + Math.cos(aim) * 10,
            y: wy + Math.sin(aim) * 10,
            vx: Math.cos(aim) * turretDef.projectileSpeed,
            vy: Math.sin(aim) * turretDef.projectileSpeed,
            heading: aim,
            speed: turretDef.projectileSpeed,
            damage: aaShellDamage,
            rangeRemaining: turretDef.range,
            caliber: turretDef.caliberMm,
            age: 0,
            maxAge: turretDef.range / turretDef.projectileSpeed,
          });
          onSound?.({ event: 'ciws', x: wx, y: wy, ownerId: ship.id });
        }
      }
    });
  }
}

/**
 * Updates guidance and mid-air / decoy interceptions for torpedoes, AA missiles, and aircraft AA shell hits.
 * Returns true if the projectile at index `projIndex` was consumed/removed.
 */
export function stepSpecialProjectileMechanics(
  p: Projectile,
  allShips: ShipEntity[],
  aircraft: Aircraft[],
  projectiles: Projectile[],
  gameMode: string,
  dt: number,
  onSound?: (s: SimSoundTrigger) => void
): boolean {
  // 1. Decoy slows smoothly in water
  if (p.type === 'decoy') {
    p.vx *= Math.max(0, 1 - dt * 1.8);
    p.vy *= Math.max(0, 1 - dt * 1.8);
    p.speed = Math.hypot(p.vx, p.vy);
    return false;
  }

  // 2. Torpedo: Check anti-guiding Decoy attraction FIRST, then optional torpedo homing
  if (p.type === 'torpedo') {
    const decoy = findNearestDecoyTarget(p, projectiles, gameMode);
    if (decoy) {
      p.homingTargetId = decoy.id;
      p.homingKind = 'decoy';
      const targetAngle = Math.atan2(decoy.y - p.y, decoy.x - p.x);
      const diff = angleDiff(p.heading, targetAngle);
      const maxTurn = 4.4 * dt;
      p.heading = normalizeAngle(p.heading + Math.max(-maxTurn, Math.min(maxTurn, diff)));
      p.vx = Math.cos(p.heading) * p.speed;
      p.vy = Math.sin(p.heading) * p.speed;

      // Detonate torpedo harmlessly on the decoy
      if (dist(p.x, p.y, decoy.x, decoy.y) <= 28) {
        onSound?.({ event: 'explosion', x: p.x, y: p.y, ownerId: p.ownerId });
        return true;
      }
      return false;
    }

    // Light homing torpedoes (Ohio, Seahawk, Akula, etc.) steer inside narrow forward cone
    if (p.isHoming) {
      let bestTarget: ShipEntity | null = null;
      let bestDist = 1350;
      for (const s of allShips) {
        if (s.id === p.ownerId || !canShipFire(s)) continue;
        if (isFriendlyTarget(p.team, s.team, gameMode)) continue;
        const d = dist(p.x, p.y, s.x, s.y);
        if (d < bestDist) {
          const angleToShip = Math.atan2(s.y - p.y, s.x - p.x);
          if (Math.abs(angleDiff(p.heading, angleToShip)) < Math.PI * 0.36) {
            bestDist = d;
            bestTarget = s;
          }
        }
      }
      if (bestTarget) {
        const targetAngle = Math.atan2(bestTarget.y - p.y, bestTarget.x - p.x);
        const diff = angleDiff(p.heading, targetAngle);
        const maxTurn = 1.65 * dt;
        p.heading = normalizeAngle(p.heading + Math.max(-maxTurn, Math.min(maxTurn, diff)));
        p.vx = Math.cos(p.heading) * p.speed;
        p.vy = Math.sin(p.heading) * p.speed;
      }
    }
    return false;
  }

  // 3. AA Missile: Track & intercept target aircraft OR incoming enemy missile mid-air
  if (p.type === 'aa_missile') {
    let targetX: number | null = null;
    let targetY: number | null = null;

    if (p.homingKind === 'missile' && p.homingTargetId) {
      const m = projectiles.find(
        other => other.id === p.homingTargetId && (other.type === 'missile' || other.type === 'air_missile')
      );
      if (m) {
        targetX = m.x;
        targetY = m.y;
        if (dist(p.x, p.y, m.x, m.y) <= 34) {
          // AA SAMs destroy targeted hostile missiles in a single intercept!
          m.hp = 0;
          m.rangeRemaining = 0;
          m.age = m.maxAge;
          onSound?.({ event: 'aa_intercept', x: m.x, y: m.y, ownerId: p.ownerId });
          return true;
        }
      }
    }

    if (targetX === null && p.homingTargetId) {
      const plane = aircraft.find(a => a.id === p.homingTargetId && a.hp > 0);
      if (plane) {
        targetX = plane.x;
        targetY = plane.y;
        if (dist(p.x, p.y, plane.x, plane.y) <= 32) {
          plane.hp = Math.max(0, plane.hp - p.damage);
          onSound?.({ event: 'aa_intercept', x: plane.x, y: plane.y, ownerId: p.ownerId });
          return true;
        }
      }
    }

    // Re-acquire nearest enemy missile or aircraft if original target vanished
    if (targetX === null) {
      for (const m of projectiles) {
        if ((m.type === 'missile' || m.type === 'air_missile') && m.ownerId !== p.ownerId && !isFriendlyTarget(p.team, m.team, gameMode)) {
          if (dist(p.x, p.y, m.x, m.y) < 1200) {
            p.homingTargetId = m.id;
            p.homingKind = 'missile';
            targetX = m.x;
            targetY = m.y;
            break;
          }
        }
      }
      if (targetX === null) {
        for (const a of aircraft) {
          if (a.carrierId !== p.ownerId && a.hp > 0 && !isFriendlyTarget(p.team, a.team, gameMode)) {
            if (dist(p.x, p.y, a.x, a.y) < 1400) {
              p.homingTargetId = a.id;
              p.homingKind = 'aircraft';
              targetX = a.x;
              targetY = a.y;
              break;
            }
          }
        }
      }
    }

    if (targetX !== null && targetY !== null) {
      const desired = Math.atan2(targetY - p.y, targetX - p.x);
      const diff = angleDiff(p.heading, desired);
      const maxTurn = 6.5 * dt;
      p.heading = normalizeAngle(p.heading + Math.max(-maxTurn, Math.min(maxTurn, diff)));
      p.vx = Math.cos(p.heading) * p.speed;
      p.vy = Math.sin(p.heading) * p.speed;
    }

    return false;
  }

  // 4. CIWS / light AA shells hitting enemy aircraft or incoming hostile missiles
  if (p.type === 'shell' && (p.isAa || p.caliber <= 40)) {
    for (const a of aircraft) {
      if (a.carrierId === p.ownerId || a.hp <= 0) continue;
      if (isFriendlyTarget(p.team, a.team, gameMode)) continue;
      if (dist(p.x, p.y, a.x, a.y) <= 22) {
        a.hp = Math.max(0, a.hp - p.damage);
        onSound?.({ event: 'aa_intercept', x: a.x, y: a.y, ownerId: p.ownerId });
        return true;
      }
    }
    if (p.isAa) {
      for (const m of projectiles) {
        if ((m.type !== 'missile' && m.type !== 'air_missile') || m.ownerId === p.ownerId || m.rangeRemaining <= 0) continue;
        if (isFriendlyTarget(p.team, m.team, gameMode)) continue;
        if (dist(p.x, p.y, m.x, m.y) <= 26) {
          const currentHp = m.hp ?? 100;
          const nextHp = Math.max(0, currentHp - p.damage);
          m.hp = nextHp;
          if (nextHp <= 0) {
            m.rangeRemaining = 0;
            m.age = m.maxAge;
            onSound?.({ event: 'aa_intercept', x: m.x, y: m.y, ownerId: p.ownerId });
          } else {
            onSound?.({ event: 'ciws', x: m.x, y: m.y, ownerId: p.ownerId });
          }
          return true;
        }
      }
    }
  }

  return false;
}
