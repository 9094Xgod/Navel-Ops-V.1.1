/**
 * World Generation & Entity Population
 */

import { Crate, Island, OilRig, ShipClassId, ShipEntity } from './types';
import { SHIP_CLASSES } from './ships';
import { dist, isPolarRegion, NORTH_POLE_Y, SOUTH_POLE_Y, WORLD_SIZE } from './physics';
import { getDemotedClassForTier } from './rules';

const BOT_NAMES = [
  'USS Missouri',
  'HMS Warspite',
  'IJN Yamato',
  'KMS Bismarck',
  'USS Enterprise',
  'HMS Dreadnought',
  'KMS Prinz Eugen',
  'USS Fletcher',
  'Red October',
  'HMS Hood',
  'USS Iowa',
  'USS Seawolf',
  'K-19 Widowmaker',
  'IJN Musashi',
  'HMS Vanguard',
  'USS Wisconsin',
  'USS Nautilus',
  'Ghost Cruiser',
  'Corsair Raider',
  'Iron Duke',
  'USS Zumwalt',
  'HMS Defiance',
  'Leviathan 9',
  'Poseidon Prime',
  'Sovereign Wave',
  'Viper Strike',
  'Neptune Wrath',
  'Kraken Claw',
  'Shadow Stalker',
  'Northern Storm',
  'Pacific Sentinel',
  'Atlantic Guard',
  'Corsair 7',
  'Nautilus-X',
  'Ticonderoga',
  'USS Gerald R. Ford',
  'USS Ohio',
  'Arctic Wolf',
];

function buildIslandAt(
  id: string,
  x: number,
  y: number,
  radius: number,
  seed: number
): Island {
  // High-resolution organic archipelago shoreline vertices (bays, headlands & coves)
  const vertexCount = 36 + (seed % 9);
  const points: { x: number; y: number }[] = [];
  for (let i = 0; i < vertexCount; i++) {
    const angle = (i / vertexCount) * Math.PI * 2;
    const harmonic1 = Math.sin(angle * 2 + seed * 0.6) * 0.14;
    const harmonic2 = Math.cos(angle * 3 - seed * 1.1) * 0.11;
    const harmonic3 = Math.sin(angle * 5 + seed * 1.9) * 0.065;
    const harmonic4 = Math.cos(angle * 8 - seed * 0.4) * 0.032;
    const jitter = (Math.random() - 0.5) * 0.06;
    const r = radius * Math.max(0.56, Math.min(1.22, 0.9 + harmonic1 + harmonic2 + harmonic3 + harmonic4 + jitter));
    points.push({
      x: x + Math.cos(angle) * r,
      y: y + Math.sin(angle) * r,
    });
  }

  let type: Island['type'] = 'tropical';
  if (isPolarRegion(y)) {
    type = 'arctic_berg';
  } else if (Math.random() < 0.28) {
    type = 'atoll';
  } else if (Math.random() < 0.25) {
    type = 'rock';
  }

  // Dense natural canopy clusters, coastal pines, or glacial outcrops
  const foliageCount =
    type === 'arctic_berg' ? 8 + Math.floor(Math.random() * 6) : 16 + Math.floor(Math.random() * 14);
  const foliage: { x: number; y: number; r: number; color: string }[] = [];
  const palette =
    type === 'arctic_berg'
      ? ['#f8fafc', '#e0f2fe', '#bae6fd', '#cbd5e1']
      : type === 'rock'
      ? ['#475569', '#64748b', '#3f6212', '#365314']
      : ['#2d5a27', '#35682d', '#1e4620', '#4a7c38', '#234f23'];

  for (let f = 0; f < foliageCount; f++) {
    const distRatio = 0.06 + Math.random() * 0.56;
    const a = Math.random() * Math.PI * 2;
    foliage.push({
      x: x + Math.cos(a) * (radius * distRatio),
      y: y + Math.sin(a) * (radius * distRatio),
      r: (type === 'arctic_berg' ? 11 : 9) + Math.random() * 14,
      color: palette[Math.floor(Math.random() * palette.length)],
    });
  }

  return {
    id,
    x,
    y,
    radius,
    type,
    points,
    foliage,
  };
}

export function generateWorldIslands(): Island[] {
  const islands: Island[] = [];
  const targetNorth = 6;
  const targetSouth = 6;
  const targetTotal = 34;
  const minSpacing = 1150;

  const tryPlace = (minY: number, maxY: number, minR: number, maxR: number) => {
    for (let attempt = 0; attempt < 80; attempt++) {
      const x = 900 + Math.random() * (WORLD_SIZE - 1800);
      const y = minY + Math.random() * Math.max(200, maxY - minY);
      const radius = minR + Math.random() * (maxR - minR);

      let tooClose = false;
      for (const other of islands) {
        if (Math.hypot(x - other.x, y - other.y) < minSpacing + radius + other.radius) {
          tooClose = true;
          break;
        }
      }
      if (!tooClose) {
        islands.push(buildIslandAt(`island_${islands.length}`, x, y, radius, islands.length * 17 + attempt));
        return true;
      }
    }
    return false;
  };

  // North Pole icy glaciers & polar islands
  for (let i = 0; i < targetNorth; i++) {
    tryPlace(550, NORTH_POLE_Y - 120, 130, 290);
  }
  // South Pole icy glaciers & polar islands
  for (let i = 0; i < targetSouth; i++) {
    tryPlace(SOUTH_POLE_Y + 120, WORLD_SIZE - 550, 130, 290);
  }
  // Central temperate/tropical archipelago
  let safety = 0;
  while (islands.length < targetTotal && safety < 500) {
    safety++;
    tryPlace(NORTH_POLE_Y + 250, SOUTH_POLE_Y - 250, 120, 270);
  }

  return islands;
}

export function generateOilRigs(): OilRig[] {
  const positions = [
    { x: WORLD_SIZE * 0.25, y: WORLD_SIZE * 0.27, name: 'Deepsea Platform Alpha' },
    { x: WORLD_SIZE * 0.75, y: WORLD_SIZE * 0.27, name: 'Naval Outpost Bravo' },
    { x: WORLD_SIZE * 0.5, y: WORLD_SIZE * 0.5, name: 'Central Citadel Rig' },
    { x: WORLD_SIZE * 0.25, y: WORLD_SIZE * 0.73, name: 'Reef Station Charlie' },
    { x: WORLD_SIZE * 0.75, y: WORLD_SIZE * 0.73, name: 'Southern Bastion Delta' },
    { x: WORLD_SIZE * 0.5, y: WORLD_SIZE * 0.12, name: 'North Pole Ice Station' },
    { x: WORLD_SIZE * 0.5, y: WORLD_SIZE * 0.88, name: 'South Pole Ice Station' },
    { x: WORLD_SIZE * 0.2, y: WORLD_SIZE * 0.5, name: 'Archipelago Terminal' },
    { x: WORLD_SIZE * 0.8, y: WORLD_SIZE * 0.5, name: 'East Maritime Fortress' },
  ];

  return positions.map((pos, i) => ({
    id: `rig_${i}`,
    name: pos.name,
    x: pos.x,
    y: pos.y,
    radius: 95,
    captureProgress: 0,
    turretsRemaining: 2,
  }));
}

export function generateInitialCrates(count: number = 180): Crate[] {
  const crates: Crate[] = [];
  const types: Crate['type'][] = ['ammo', 'repair', 'oil_barrel', 'gold_chest', 'salvage'];

  for (let i = 0; i < count; i++) {
    const type = types[Math.floor(Math.random() * types.length)];
    let xp = 80;
    let hp = 0;
    if (type === 'repair') {
      hp = 180;
      xp = 40;
    } else if (type === 'gold_chest') {
      xp = 350;
    } else if (type === 'oil_barrel') {
      xp = 150;
    }

    crates.push({
      id: `crate_${i}_${Date.now()}_${Math.random()}`,
      x: 600 + Math.random() * (WORLD_SIZE - 1200),
      y: 600 + Math.random() * (WORLD_SIZE - 1200),
      type,
      xpValue: xp,
      hpValue: hp,
      radius: 16,
      bobPhase: Math.random() * Math.PI * 2,
    });
  }

  return crates;
}

export function createPlayerShip(playerName: string = 'Admiral', team: 'none' | 'blue' | 'red' = 'blue'): ShipEntity {
  const def = SHIP_CLASSES.patrol_boat;
  return {
    id: 'player',
    name: playerName || 'Admiral',
    isPlayer: true,
    isAi: false,
    team,
    classId: 'patrol_boat',
    x: WORLD_SIZE * 0.48 + (Math.random() - 0.5) * 400,
    y: WORLD_SIZE * 0.52 + (Math.random() - 0.5) * 400,
    heading: -Math.PI / 2, // Facing North into open water
    speed: 0,
    rudderAngle: 0,
    throttle: 0,
    hp: def.maxHp,
    maxHp: def.maxHp,
    xp: 0,
    level: 1,
    score: 0,
    kills: 0,
    spawnProtectionTimer: 10.0,
    smokeCooldown: 0,
    smokeActive: false,
    smokeDuration: 0,
    missileAmmo: def.missileCapacity,
    missileReloadTimer: 0,
    decoyCooldown: 0,
    decoyAmmo: def.decoyCapacity,
    decoyReloadTimer: 0,
    collisionCooldown: 0,
    torpedoCooldown: 0,
    missileCooldown: 0,
    aircraftCooldown: 0,
    turretStates: def.turrets.map(() => ({
      angle: -Math.PI / 2,
      targetAngle: -Math.PI / 2,
      cooldownTimer: 0,
    })),
  };
}

/**
 * Respawns a sunk player or bot at -1 tier (minimum Tier 1 patrol_boat).
 */
export function createDemotedRespawnShip(
  previous: ShipEntity,
  spawnX: number,
  spawnY: number,
  heading: number
): ShipEntity {
  const nextClassId = getDemotedClassForTier(previous.classId, SHIP_CLASSES);
  const def = SHIP_CLASSES[nextClassId];
  return {
    ...previous,
    classId: nextClassId,
    x: spawnX,
    y: spawnY,
    heading,
    speed: 0,
    rudderAngle: 0,
    throttle: previous.isAi ? 2 : 0,
    hp: def.maxHp,
    maxHp: def.maxHp,
    xp: def.unlockedAtXp,
    level: def.tier,
    sunkTime: undefined,
    sinkProgress: 0,
    listAngle: 0,
    isSubmerged: false,
    diveDepth: 0,
    oxygen: 100,
    spawnProtectionTimer: previous.isAi ? 2.0 : 8.0,
    smokeCooldown: 0,
    smokeActive: false,
    smokeDuration: 0,
    missileAmmo: def.missileCapacity,
    missileReloadTimer: 0,
    decoyCooldown: 0,
    decoyAmmo: def.decoyCapacity,
    decoyReloadTimer: 0,
    manualTargetId: undefined,
    collisionCooldown: 0,
    torpedoCooldown: 0,
    missileCooldown: 0,
    aircraftCooldown: 0,
    aiTargetId: undefined,
    aiPatrolTarget: undefined,
    turretStates: def.turrets.map(() => ({
      angle: heading,
      targetAngle: heading,
      cooldownTimer: 0,
    })),
  };
}

export function createAiShip(
  id: string,
  name: string,
  preferredClassId: ShipClassId = 'patrol_boat',
  team: 'none' | 'blue' | 'red' = 'none'
): ShipEntity {
  // All bots start at Tier 1 ('patrol_boat') by default unless explicitly overridden
  const classId = preferredClassId || 'patrol_boat';
  const def = SHIP_CLASSES[classId];
  const xp = def.unlockedAtXp;

  return {
    id,
    name: name || BOT_NAMES[Math.floor(Math.random() * BOT_NAMES.length)],
    isPlayer: false,
    isAi: true,
    team,
    classId,
    x: 800 + Math.random() * (WORLD_SIZE - 1600),
    y: 800 + Math.random() * (WORLD_SIZE - 1600),
    heading: Math.random() * Math.PI * 2,
    speed: def.topSpeedKnots * 2.0,
    rudderAngle: 0,
    throttle: 2,
    hp: def.maxHp,
    maxHp: def.maxHp,
    xp,
    level: def.tier,
    score: xp * 2,
    kills: 0,
    smokeCooldown: 0,
    smokeActive: false,
    smokeDuration: 0,
    missileAmmo: def.missileCapacity,
    missileReloadTimer: 0,
    decoyCooldown: 0,
    decoyAmmo: def.decoyCapacity,
    decoyReloadTimer: 0,
    collisionCooldown: 0,
    torpedoCooldown: 0,
    missileCooldown: 0,
    aircraftCooldown: 0,
    turretStates: def.turrets.map(t => ({
      angle: Math.random() * Math.PI * 2,
      targetAngle: Math.random() * Math.PI * 2,
      cooldownTimer: Math.random() * t.reloadTime,
    })),
    aiBehaviorMode: 'patrol',
    aiStateTimer: 0,
  };
}

export function populateInitialBots(
  count: number = 38,
  mode: 'ffa' | 'team' = 'ffa',
  _playerTeam: 'none' | 'blue' | 'red' = 'blue'
): ShipEntity[] {
  const bots: ShipEntity[] = [];

  for (let i = 0; i < count; i++) {
    // Every bot starts at Tier 1 (patrol_boat) and climbs tiers through gameplay
    const name = BOT_NAMES[i % BOT_NAMES.length] || `Warship ${i + 1}`;
    let botTeam: 'none' | 'blue' | 'red' = 'none';
    if (mode === 'team') {
      botTeam = i % 2 === 0 ? 'blue' : 'red';
    }
    bots.push(createAiShip(`bot_${i}`, name, 'patrol_boat', botTeam));
  }

  return bots;
}

/**
 * Finds an open-water spawn position away from islands and oil rig helipads.
 */
export function findSafeWaterPosition(
  islands: Island[],
  oilRigs: OilRig[],
  baseX: number = WORLD_SIZE * 0.5,
  baseY: number = WORLD_SIZE * 0.5,
  spread: number = 1400
): { x: number; y: number } {
  for (let attempt = 0; attempt < 30; attempt++) {
    const s = attempt === 0 ? spread : Math.max(spread, 2800);
    const x = Math.max(900, Math.min(WORLD_SIZE - 900, baseX + (Math.random() - 0.5) * s));
    const y = Math.max(900, Math.min(WORLD_SIZE - 900, baseY + (Math.random() - 0.5) * s));

    let clear = true;
    for (const isl of islands) {
      if (dist(x, y, isl.x, isl.y) < isl.radius + 220) {
        clear = false;
        break;
      }
    }
    if (!clear) continue;
    for (const rig of oilRigs) {
      if (dist(x, y, rig.x, rig.y) < rig.radius + 180) {
        clear = false;
        break;
      }
    }
    if (clear) return { x, y };
  }
  return { x: baseX, y: baseY };
}
