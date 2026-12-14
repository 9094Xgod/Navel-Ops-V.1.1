/**
 * Game Rules, XP Progression & Tactical AI Logic
 */

import { Aircraft, Crate, Island, OilRig, Projectile, ShipClassDef, ShipClassId, ShipEntity } from './types';
import { angleDiff, dist, normalizeAngle } from './physics';

export const XP_PER_KILL = 500;
export const XP_PER_CRATE = 80;
export const XP_PER_DAMAGE = 0.5;
export const DECOY_ATTRACT_RANGE = 1000;

export function calculateScoreFromStats(kills: number, damageDealt: number, crates: number, survivalSeconds: number): number {
  return Math.floor(kills * 1000 + damageDealt * 1.2 + crates * 150 + survivalSeconds * 10);
}

export const DEV_CONSOLE_PASSWORD = 'qwertyuiop';

export function verifyDevPassword(input: string): boolean {
  return input === DEV_CONSOLE_PASSWORD;
}

export function shouldPlayStudioIntro(search: string): boolean {
  const params = new URLSearchParams(search);
  if (params.get('skipintro') === '1') return false;
  if (params.get('autostart') === '1' && params.get('intro') !== '1') return false;
  return true;
}

export function canShipFire(ship: ShipEntity | null): boolean {
  if (!ship) return false;
  if (ship.hp <= 0) return false;
  if (ship.sinkProgress !== undefined && ship.sinkProgress > 0) return false;
  return true;
}

export function isFriendlyTarget(
  sourceTeam: string,
  targetTeam: string,
  mode: string
): boolean {
  if (mode === 'ffa') return false;
  if (sourceTeam === 'none' || targetTeam === 'none') return false;
  return sourceTeam === targetTeam;
}

/**
 * Classifies a ship as 'ally' or 'enemy' from the active player's perspective.
 */
export function getShipAllegiance(
  ship: ShipEntity,
  viewer: ShipEntity | null
): 'ally' | 'enemy' {
  if (ship.isPlayer) return 'ally';
  if (!viewer) {
    return ship.team === 'red' ? 'enemy' : 'ally';
  }
  if (ship.id === viewer.id) return 'ally';
  if (viewer.team !== 'none' && ship.team === viewer.team) return 'ally';
  return 'enemy';
}

export function getRankTitle(score: number): string {
  if (score > 50000) return 'Fleet Admiral';
  if (score > 30000) return 'Vice Admiral';
  if (score > 18000) return 'Rear Admiral';
  if (score > 10000) return 'Commodore';
  if (score > 5000) return 'Captain';
  if (score > 2500) return 'Commander';
  if (score > 1000) return 'Lieutenant Commander';
  if (score > 400) return 'Lieutenant';
  return 'Ensign';
}

/**
 * Checks if a ship has missile cells installed (restricted to high-tier combatants like Tier 4+ Missile Frigates & Arsenal Ships)
 */
export function shipHasMissiles(shipDef: ShipClassDef | null | undefined): boolean {
  if (!shipDef || !shipDef.turrets) return false;
  return shipDef.turrets.some(t => t.type === 'missile_cell');
}

/**
 * Checks if a ship has anti-air missile interceptors installed (e.g. USS Gerald R. Ford)
 */
export function shipHasAaMissiles(shipDef: ShipClassDef | null | undefined): boolean {
  if (!shipDef || !shipDef.turrets) return false;
  return shipDef.turrets.some(t => t.type === 'aa_missile');
}

export function shipHasNuclearTorpedo(shipDef: ShipClassDef | null | undefined): boolean {
  if (!shipDef || !shipDef.turrets) return false;
  return shipDef.turrets.some(t => t.type === 'nuclear_torpedo');
}

/**
 * Tier-scaled missile hit points:
 * - Tiers 3-5 (and lower): 100 HP
 * - Tiers 6-7: 150 HP
 * - Tier 8: 200 HP
 */
export function getMissileMaxHpForTier(tier: number): number {
  if (tier >= 8) return 200;
  if (tier >= 6) return 150;
  return 100;
}

/**
 * Calculates explosive area-of-effect splash damage based on distance from blast center
 */
export function calculateSplashDamage(centerDist: number, maxRadius: number, baseDamage: number): number {
  if (centerDist >= maxRadius) return 0;
  const falloff = 1 - centerDist / maxRadius;
  return Math.round(baseDamage * falloff);
}

/**
 * Returns 2 or 3 ship options for the next tier upgrade depending on how many vessels exist at that tier
 */
export function getTierUpgradeChoices(
  currentDef: ShipClassDef,
  currentXp: number,
  allClasses: Record<string, ShipClassDef>
): ShipClassDef[] {
  if (!currentDef || !currentDef.upgradeOptions || currentDef.upgradeOptions.length === 0) {
    return [];
  }

  // Find all unique upgrade options defined for this ship (up to 3 options)
  const seen = new Set<string>();
  const options = currentDef.upgradeOptions
    .map(id => allClasses[id])
    .filter((def): def is ShipClassDef => {
      if (!def || seen.has(def.id)) return false;
      seen.add(def.id);
      return true;
    });

  return options.slice(0, 3);
}

/**
 * Demotes a ship by 1 tier on death (minimum Tier 1 patrol_boat).
 * Preserves parent tech branch / category where possible.
 */
export function getDemotedClassForTier(
  currentClassId: ShipClassId,
  allClasses: Record<ShipClassId, ShipClassDef>
): ShipClassId {
  const current = allClasses[currentClassId];
  if (!current || current.tier <= 1) {
    return 'patrol_boat';
  }
  const targetTier = current.tier - 1;
  const all = Object.values(allClasses);

  // 1. Direct parent class of same category in tech tree (e.g. Ford Carrier -> Midway Carrier)
  const sameCatParent = all.find(
    c => c.tier === targetTier && c.category === current.category && c.upgradeOptions.includes(currentClassId)
  );
  if (sameCatParent) return sameCatParent.id;

  // 2. Primary branch parent class (upgradeOptions[0] === currentClassId)
  const primaryParent = all.find(
    c => c.tier === targetTier && c.upgradeOptions[0] === currentClassId
  );
  if (primaryParent) return primaryParent.id;

  // 3. Any direct parent class in tech tree
  const directParent = all.find(
    c => c.tier === targetTier && c.upgradeOptions.includes(currentClassId)
  );
  if (directParent) return directParent.id;

  // 3. Same category at targetTier
  const sameCategory = all.find(
    c => c.tier === targetTier && c.category === current.category
  );
  if (sameCategory) return sameCategory.id;

  // 4. Any class at targetTier
  const anyTier = all.find(c => c.tier === targetTier);
  return anyTier ? anyTier.id : 'patrol_boat';
}

/**
 * Automatically upgrades an AI bot when its XP reaches the next tier threshold.
 */
export function maybeUpgradeBotShip(
  bot: ShipEntity,
  allClasses: Record<ShipClassId, ShipClassDef>
): boolean {
  if (!canShipFire(bot)) return false;
  const currentDef = allClasses[bot.classId];
  if (!currentDef) return false;

  const eligible = getTierUpgradeChoices(currentDef, bot.xp, allClasses).filter(
    u => bot.xp >= u.unlockedAtXp
  );
  if (eligible.length === 0) return false;

  const nextDef = eligible[Math.floor(Math.random() * eligible.length)];
  bot.classId = nextDef.id;
  bot.maxHp = nextDef.maxHp;
  bot.hp = nextDef.maxHp;
  bot.level = nextDef.tier;
  bot.isSubmerged = nextDef.canDive ? bot.isSubmerged : false;
  bot.missileAmmo = nextDef.missileCapacity;
  bot.missileReloadTimer = 0;
  bot.decoyCooldown = 0;
  bot.decoyAmmo = nextDef.decoyCapacity;
  bot.decoyReloadTimer = 0;
  bot.turretStates = nextDef.turrets.map(() => ({
    angle: bot.heading,
    targetAngle: bot.heading,
    cooldownTimer: 0,
  }));
  return true;
}

/**
 * Updates per-ship special magazines & tactical cooldowns (e.g. Ohio 24-missile 5s reload & Belgorod 3-decoy 30s reload).
 */
export function tickShipSpecialMagazines(
  ship: ShipEntity,
  def: ShipClassDef,
  dt: number
): void {
  if ((ship.decoyCooldown ?? 0) > 0) {
    ship.decoyCooldown = Math.max(0, (ship.decoyCooldown ?? 0) - dt);
  }

  if (def.decoyCapacity && def.decoyCapacity > 0) {
    if (ship.decoyAmmo === undefined) {
      ship.decoyAmmo = def.decoyCapacity;
    }
    const decoyInterval = def.decoyReloadInterval ?? 30.0;
    if (ship.decoyAmmo < def.decoyCapacity) {
      ship.decoyReloadTimer = (ship.decoyReloadTimer ?? 0) + dt;
      while (ship.decoyReloadTimer >= decoyInterval && ship.decoyAmmo < def.decoyCapacity) {
        ship.decoyReloadTimer -= decoyInterval;
        ship.decoyAmmo += 1;
      }
      if (ship.decoyAmmo >= def.decoyCapacity) {
        ship.decoyReloadTimer = 0;
      }
    } else {
      ship.decoyReloadTimer = 0;
    }
  }

  if (def.missileCapacity && def.missileCapacity > 0) {
    if (ship.missileAmmo === undefined) {
      ship.missileAmmo = def.missileCapacity;
    }
    const interval = def.missileReloadInterval ?? 5.0;
    if (ship.missileAmmo < def.missileCapacity) {
      ship.missileReloadTimer = (ship.missileReloadTimer ?? 0) + dt;
      while (ship.missileReloadTimer >= interval && ship.missileAmmo < def.missileCapacity) {
        ship.missileReloadTimer -= interval;
        ship.missileAmmo += 1;
      }
      if (ship.missileAmmo >= def.missileCapacity) {
        ship.missileReloadTimer = 0;
      }
    } else {
      ship.missileReloadTimer = 0;
    }
  }
}

/**
 * Finds the nearest hostile anti-guiding decoy within attraction range of a torpedo.
 */
export function findNearestDecoyTarget(
  torpedo: Projectile,
  projectiles: Projectile[],
  gameMode: string,
  defaultRange: number = DECOY_ATTRACT_RANGE
): Projectile | null {
  let best: Projectile | null = null;
  let bestDist = Infinity;

  for (const other of projectiles) {
    if (other.type !== 'decoy') continue;
    if (other.ownerId === torpedo.ownerId) continue;
    if (isFriendlyTarget(torpedo.team, other.team, gameMode)) continue;

    const range = other.attractRadius ?? defaultRange;
    const d = dist(torpedo.x, torpedo.y, other.x, other.y);
    if (d <= range && d < bestDist) {
      bestDist = d;
      best = other;
    }
  }

  return best;
}

/**
 * Sets or clears a carrier's manual air-wing strike target and updates airborne wing aircraft.
 */
export function applyManualCarrierTarget(
  carrier: ShipEntity,
  targetId: string | undefined,
  aircraft: Aircraft[]
): void {
  carrier.manualTargetId = targetId;
  for (const plane of aircraft) {
    if (plane.carrierId !== carrier.id) continue;
    if (targetId) {
      plane.targetShipId = targetId;
      plane.returningToCarrier = false;
    } else {
      plane.targetShipId = undefined;
      plane.returningToCarrier = true;
    }
  }
}

/**
 * Computes predicted future impact point for moving ship targets to give AI guns, torpedoes & missiles true lead aiming.
 */
export function computeLeadTargetPos(
  shooterX: number,
  shooterY: number,
  target: ShipEntity,
  projectileSpeed: number
): { x: number; y: number } {
  const d = dist(shooterX, shooterY, target.x, target.y);
  const travelSec = Math.min(2.2, d / Math.max(80, projectileSpeed));
  const vx = Math.cos(target.heading) * target.speed;
  const vy = Math.sin(target.heading) * target.speed;
  return {
    x: target.x + vx * travelSec * 0.85,
    y: target.y + vy * travelSec * 0.85,
  };
}

/**
 * AI Decision policy step: predictive evasion, lookahead obstacle avoidance, tactical smoke,
 * prioritized targeting, class standoff/kiting, and crate + oil-rig progression.
 */
export function updateAiShipBehavior(
  bot: ShipEntity,
  botDef: ShipClassDef,
  targets: ShipEntity[],
  incomingProjectiles: Projectile[],
  islands: Island[],
  oilRigs: OilRig[],
  crates: Crate[],
  dt: number,
  gameMode: string = 'ffa'
): void {
  if (bot.sinkProgress && bot.sinkProgress > 0) return;

  // Tick defensive smoke duration / cooldown smoothly for AI ships too
  if (bot.smokeCooldown > 0) bot.smokeCooldown = Math.max(0, bot.smokeCooldown - dt);
  if (bot.smokeDuration > 0) {
    bot.smokeDuration = Math.max(0, bot.smokeDuration - dt);
    if (bot.smokeDuration <= 0) bot.smokeActive = false;
  } else {
    bot.smokeActive = false;
  }

  // 1. World boundary avoidance
  if (bot.x < 420 || bot.x > 13580 || bot.y < 420 || bot.y > 13580) {
    const toCenter = Math.atan2(7000 - bot.y, 7000 - bot.x);
    const diff = angleDiff(bot.heading, toCenter);
    bot.rudderAngle = Math.max(-1, Math.min(1, diff * 2.5));
    bot.throttle = 3;
    return;
  }

  // 2. Evade incoming torpedoes & missiles proactively
  const threatProj = incomingProjectiles.find(
    p =>
      (p.type === 'torpedo' || p.type === 'missile' || p.type === 'air_missile') &&
      p.ownerId !== bot.id &&
      !isFriendlyTarget(bot.team, p.team, gameMode) &&
      dist(bot.x, bot.y, p.x, p.y) < 720
  );

  if (threatProj) {
    bot.aiEvadingTorpedo = true;
    const angleToThreat = Math.atan2(threatProj.y - bot.y, threatProj.x - bot.x);
    const evasionAngle = normalizeAngle(angleToThreat + Math.PI * 0.55);
    const diff = angleDiff(bot.heading, evasionAngle);
    bot.rudderAngle = Math.max(-1, Math.min(1, diff * 3.2));
    bot.throttle = 4; // Flank speed evasion
    if (botDef.hasSmoke && bot.smokeCooldown <= 0 && bot.hp / bot.maxHp < 0.75) {
      bot.smokeActive = true;
      bot.smokeDuration = 5.5;
      bot.smokeCooldown = 22.0;
    }
    return;
  }
  bot.aiEvadingTorpedo = false;

  // 3. Lookahead Island & Helipad (OilRig) avoidance (sample 2 points ahead along heading)
  const look1X = bot.x + Math.cos(bot.heading) * (botDef.length * 1.15);
  const look1Y = bot.y + Math.sin(bot.heading) * (botDef.length * 1.15);
  const look2X = bot.x + Math.cos(bot.heading) * (botDef.length * 2.25);
  const look2Y = bot.y + Math.sin(bot.heading) * (botDef.length * 2.25);

  for (const isl of islands) {
    const safeR = isl.radius + botDef.length * 1.15;
    if (
      dist(bot.x, bot.y, isl.x, isl.y) < safeR ||
      dist(look1X, look1Y, isl.x, isl.y) < safeR ||
      dist(look2X, look2Y, isl.x, isl.y) < isl.radius + botDef.length * 0.85
    ) {
      const angleFromIsland = Math.atan2(bot.y - isl.y, bot.x - isl.x);
      const diff = angleDiff(bot.heading, angleFromIsland);
      bot.rudderAngle = diff >= 0 ? 1 : -1;
      bot.throttle = 2;
      return;
    }
  }
  for (const rig of oilRigs) {
    const safeRigR = rig.radius * 0.85 + botDef.length * 0.85;
    if (
      dist(bot.x, bot.y, rig.x, rig.y) < safeRigR ||
      dist(look1X, look1Y, rig.x, rig.y) < safeRigR
    ) {
      const angleFromRig = Math.atan2(bot.y - rig.y, bot.x - rig.x);
      const diff = angleDiff(bot.heading, angleFromRig);
      bot.rudderAngle = diff >= 0 ? 1 : -1;
      bot.throttle = 2;
      return;
    }
  }

  // 4. Smart Priority Targeting (score visible enemies by proximity + finish-off bonus on low HP)
  let bestEnemy: ShipEntity | null = null;
  let bestEnemyScore = -Infinity;
  let bestEnemyDist = Infinity;

  for (const ship of targets) {
    if (ship.id === bot.id || (ship.sinkProgress && ship.sinkProgress > 0)) continue;
    if (isFriendlyTarget(bot.team, ship.team, gameMode)) continue;
    const d = dist(bot.x, bot.y, ship.x, ship.y);
    if (d > botDef.radarRange) continue;
    // Submerged subs stay hidden beyond sonar range
    if (ship.isSubmerged && (ship.diveDepth ?? 0) > 0.5 && d > botDef.sonarRange) continue;
    // Smoke partially conceals distant ships
    if (ship.smokeActive && d > 750) continue;

    const enemyHpRatio = ship.hp / Math.max(1, ship.maxHp);
    const finishBonus = enemyHpRatio < 0.4 ? (1 - enemyHpRatio) * 900 : 0;
    const targetScore = (botDef.radarRange - d) + finishBonus;
    if (targetScore > bestEnemyScore) {
      bestEnemyScore = targetScore;
      bestEnemy = ship;
      bestEnemyDist = d;
    }
  }

  const hpRatio = bot.hp / bot.maxHp;

  // 5. Tactical Retreat + Smoke Screen when critically damaged
  if (hpRatio < 0.28 && bestEnemy) {
    if (botDef.hasSmoke && bot.smokeCooldown <= 0) {
      bot.smokeActive = true;
      bot.smokeDuration = 6.0;
      bot.smokeCooldown = 22.0;
    }
    const fleeAngle = normalizeAngle(Math.atan2(bot.y - bestEnemy.y, bot.x - bestEnemy.x));
    const diff = angleDiff(bot.heading, fleeAngle);
    bot.rudderAngle = Math.max(-1, Math.min(1, diff * 2.4));
    bot.throttle = 4;
    bot.aiTargetId = bestEnemy.id;
    return;
  }

  if (bestEnemy) {
    bot.aiTargetId = bestEnemy.id;
    const targetAngle = Math.atan2(bestEnemy.y - bot.y, bestEnemy.x - bot.x);

    if (botDef.airWing) {
      // Carriers stay back at long standoff & direct air wing onto priority enemy
      bot.manualTargetId = bestEnemy.id;
      const desiredAngle =
        bestEnemyDist < 1350
          ? normalizeAngle(targetAngle + Math.PI * 0.88)
          : normalizeAngle(targetAngle + Math.PI * 0.45);
      const diff = angleDiff(bot.heading, desiredAngle);
      bot.rudderAngle = Math.max(-1, Math.min(1, diff * 2));
      bot.throttle = bestEnemyDist < 1350 ? 4 : 2;
    } else if (botDef.category === 'submarine') {
      // Submarine stalker policy: submerge on approach, surface before oxygen exhaustion
      if (bestEnemyDist < 1350 && (bot.oxygen ?? 100) > 28) {
        bot.isSubmerged = true;
      } else if ((bot.oxygen ?? 100) < 18) {
        bot.isSubmerged = false;
      }
      const idealSubRange = botDef.canLaunchMissilesSubmerged ? 950 : 620;
      const desiredAngle =
        bestEnemyDist < idealSubRange * 0.6
          ? normalizeAngle(targetAngle + Math.PI * 0.65)
          : targetAngle;
      const diff = angleDiff(bot.heading, desiredAngle);
      bot.rudderAngle = Math.max(-1, Math.min(1, diff * 2.2));
      bot.throttle = bestEnemyDist > idealSubRange ? 3 : 2;
    } else if (botDef.tier >= 3) {
      // Surface Combatants (T3-T7): Maintain optimal weapon standoff & broadside angling
      const mainRange = botDef.turrets.find(t => t.type === 'main_battery')?.range || 950;
      const idealRange = mainRange * 0.78;
      let desiredAngle = targetAngle;
      if (bestEnemyDist < idealRange * 0.58) {
        // Kiting away at angle to avoid point-blank torpedoes
        desiredAngle = normalizeAngle(targetAngle + Math.PI * 0.72);
      } else if (bestEnemyDist < idealRange) {
        // Broadside orbit
        desiredAngle = normalizeAngle(targetAngle + Math.PI * 0.46);
      } else {
        // Angled closing approach
        desiredAngle = normalizeAngle(targetAngle + Math.PI * 0.2);
      }
      const diff = angleDiff(bot.heading, desiredAngle);
      bot.rudderAngle = Math.max(-1, Math.min(1, diff * 2.2));
      bot.throttle = bestEnemyDist > idealRange * 1.15 ? 4 : 3;
    } else {
      // Light Tier 1-2 skirmishers: Strafe around optimal gun/torp range
      const desiredAngle =
        bestEnemyDist < 360 ? normalizeAngle(targetAngle + Math.PI * 0.48) : targetAngle;
      const diff = angleDiff(bot.heading, desiredAngle);
      bot.rudderAngle = Math.max(-1, Math.min(1, diff * 2.2));
      bot.throttle = bestEnemyDist > 420 ? 4 : 3;
    }
  } else {
    bot.aiTargetId = undefined;
    if (botDef.airWing) bot.manualTargetId = undefined;

    // 6. Scavenge nearby XP/repair crates OR contest uncaptured Oil Rigs
    let nearestCrate: Crate | null = null;
    let minCrateDist = 2200;
    for (const c of crates) {
      const d = dist(bot.x, bot.y, c.x, c.y);
      if (d < minCrateDist) {
        minCrateDist = d;
        nearestCrate = c;
      }
    }

    if (nearestCrate) {
      const crateAngle = Math.atan2(nearestCrate.y - bot.y, nearestCrate.x - bot.x);
      const diff = angleDiff(bot.heading, crateAngle);
      bot.rudderAngle = Math.max(-1, Math.min(1, diff * 2.2));
      bot.throttle = 3;
    } else {
      let targetRig: OilRig | null = null;
      let minRigDist = 3400;
      for (const rig of oilRigs) {
        if (rig.controllerId === bot.id) continue;
        const d = dist(bot.x, bot.y, rig.x, rig.y);
        if (d < minRigDist) {
          minRigDist = d;
          targetRig = rig;
        }
      }

      if (targetRig && minRigDist > targetRig.radius * 1.6) {
        const rigAngle = Math.atan2(targetRig.y - bot.y, targetRig.x - bot.x);
        const diff = angleDiff(bot.heading, rigAngle);
        bot.rudderAngle = Math.max(-1, Math.min(1, diff * 1.8));
        bot.throttle = 3;
      } else {
        if (!bot.aiPatrolTarget || dist(bot.x, bot.y, bot.aiPatrolTarget.x, bot.aiPatrolTarget.y) < 350) {
          bot.aiPatrolTarget = {
            x: Math.max(1200, Math.min(12800, 7000 + (Math.random() - 0.5) * 8500)),
            y: Math.max(1200, Math.min(12800, 7000 + (Math.random() - 0.5) * 8500)),
          };
        }
        const patrolAngle = Math.atan2(bot.aiPatrolTarget.y - bot.y, bot.aiPatrolTarget.x - bot.x);
        const diff = angleDiff(bot.heading, patrolAngle);
        bot.rudderAngle = Math.max(-1, Math.min(1, diff * 1.6));
        bot.throttle = 2;
      }
    }
  }
}
