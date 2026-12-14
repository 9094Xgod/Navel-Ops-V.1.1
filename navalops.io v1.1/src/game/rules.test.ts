import test from 'node:test';
import assert from 'node:assert/strict';
import {
  angleDiff,
  calculateHitDamage,
  checkShipCollision,
  dist,
  getEligibleUpgrades,
  isPolarRegion,
  NORTH_POLE_Y,
  normalizeAngle,
  pointInsideShip,
  resolveObstacleCollisions,
  resolveShipCollisions,
  SOUTH_POLE_Y,
  updateShipKinematics,
  updateShipRudder,
} from './physics';
import {
  applyManualCarrierTarget,
  calculateScoreFromStats,
  calculateSplashDamage,
  canShipFire,
  computeLeadTargetPos,
  DECOY_ATTRACT_RANGE,
  findNearestDecoyTarget,
  getDemotedClassForTier,
  getMissileMaxHpForTier,
  getRankTitle,
  getShipAllegiance,
  getTierUpgradeChoices,
  isFriendlyTarget,
  maybeUpgradeBotShip,
  shipHasAaMissiles,
  shipHasMissiles,
  shouldPlayStudioIntro,
  tickShipSpecialMagazines,
  updateAiShipBehavior,
  verifyDevPassword,
} from './rules';
import { stepAntiAirDefenses, stepCarrierAirWings, stepSpecialProjectileMechanics } from './combatSim';
import { NavalEngine } from './engine';
import { createDemotedRespawnShip, generateOilRigs, generateWorldIslands, populateInitialBots } from './world';
import { SHIP_CLASSES } from './ships';
import { Aircraft, Projectile, ShipClassId, ShipEntity } from './types';

test('normalizeAngle keeps angles between -PI and PI', () => {
  assert.equal(normalizeAngle(0), 0);
  assert.ok(Math.abs(normalizeAngle(Math.PI * 3) - Math.PI) < 1e-5);
  assert.ok(Math.abs(normalizeAngle(-Math.PI * 3) - (-Math.PI)) < 1e-5);
});

test('angleDiff calculates shortest angular delta correctly', () => {
  const diff = angleDiff(0, Math.PI / 2);
  assert.ok(Math.abs(diff - Math.PI / 2) < 1e-5);

  const diffWrap = angleDiff(Math.PI * 0.9, -Math.PI * 0.9);
  assert.ok(Math.abs(diffWrap - Math.PI * 0.2) < 1e-5);
});

test('dist calculates Euclidean distance', () => {
  assert.equal(dist(0, 0, 3, 4), 5);
  assert.equal(dist(10, 10, 10, 10), 0);
});

test('calculateHitDamage applies armor and submarine mechanics', () => {
  // Surface target with 20% armor taking shell damage
  const shellDamage = calculateHitDamage(100, 'shell', 0.2, false);
  assert.equal(shellDamage, 80);

  // Submerged submarine is immune to surface artillery shells
  const subShellDamage = calculateHitDamage(100, 'shell', 0.2, true);
  assert.equal(subShellDamage, 0);

  // Torpedoes ignore armor belt and deal bonus damage
  const torpedoDamage = calculateHitDamage(100, 'torpedo', 0.45, false);
  assert.equal(torpedoDamage, 115);

  // Depth charges deal double damage against submerged submarines
  const depthChargeSub = calculateHitDamage(100, 'depth_charge', 0.2, true);
  assert.equal(depthChargeSub, 200);
});

test('pointInsideShip recognizes collisions along ship spine', () => {
  const patrolDef = SHIP_CLASSES.patrol_boat;
  const ship: ShipEntity = {
    id: 'test_ship',
    name: 'Test PT',
    isPlayer: true,
    isAi: false,
    team: 'blue',
    classId: 'patrol_boat',
    x: 500,
    y: 500,
    heading: 0,
    speed: 0,
    rudderAngle: 0,
    throttle: 0,
    hp: 380,
    maxHp: 380,
    xp: 0,
    level: 1,
    score: 0,
    kills: 0,
    smokeCooldown: 0,
    smokeActive: false,
    smokeDuration: 0,
    turretStates: [],
    torpedoCooldown: 0,
    missileCooldown: 0,
    aircraftCooldown: 0,
  };

  // Center point
  assert.equal(pointInsideShip(500, 500, ship, patrolDef), true);
  // Bow point along heading (heading 0 = +x)
  assert.equal(pointInsideShip(515, 500, ship, patrolDef), true);
  // Stern point
  assert.equal(pointInsideShip(485, 500, ship, patrolDef), true);
  // Way off target
  assert.equal(pointInsideShip(650, 500, ship, patrolDef), false);
});

test('getEligibleUpgrades unlocks classes only when XP threshold is met', () => {
  const patrol = SHIP_CLASSES.patrol_boat;
  
  // 0 XP -> No upgrades yet
  const upgrades0 = getEligibleUpgrades(patrol, 0, SHIP_CLASSES);
  assert.equal(upgrades0.length, 0);

  // 400 XP -> still locked (Tier 2 now requires 875 XP)
  const upgrades400 = getEligibleUpgrades(patrol, 400, SHIP_CLASSES);
  assert.equal(upgrades400.length, 0);

  // 900 XP -> Gunboat and Torpedo boat unlocked (unlockedAtXp: 875)
  const upgrades900 = getEligibleUpgrades(patrol, 900, SHIP_CLASSES);
  assert.equal(upgrades900.length, 2);
  const ids = upgrades900.map(u => u.id);
  assert.ok(ids.includes('torpedo_boat'));
  assert.ok(ids.includes('gunboat'));
});

test('score and rank title calculation work as expected', () => {
  const score = calculateScoreFromStats(3, 4000, 10, 120);
  assert.ok(score > 10000);
  assert.equal(getRankTitle(score), 'Commodore');
});

test('verifyDevPassword strictly enforces qwertyuiop', () => {
  assert.equal(verifyDevPassword('qwertyuiop'), true);
  assert.equal(verifyDevPassword('admin'), false);
  assert.equal(verifyDevPassword('password'), false);
  assert.equal(verifyDevPassword(''), false);
});

test('canShipFire prevents sunk or zero-health vessels from firing', () => {
  const liveShip: ShipEntity = {
    id: 'test',
    name: 'Alive',
    isPlayer: true,
    isAi: false,
    team: 'blue',
    classId: 'patrol_boat',
    x: 100,
    y: 100,
    heading: 0,
    speed: 10,
    rudderAngle: 0,
    throttle: 2,
    hp: 200,
    maxHp: 380,
    xp: 0,
    level: 1,
    score: 0,
    kills: 0,
    smokeCooldown: 0,
    smokeActive: false,
    smokeDuration: 0,
    turretStates: [],
    torpedoCooldown: 0,
    missileCooldown: 0,
    aircraftCooldown: 0,
  };

  assert.equal(canShipFire(liveShip), true);

  const deadHpShip = { ...liveShip, hp: 0 };
  assert.equal(canShipFire(deadHpShip), false);

  const sinkingShip = { ...liveShip, hp: 100, sinkProgress: 0.2 };
  assert.equal(canShipFire(sinkingShip), false);

  assert.equal(canShipFire(null), false);
});

test('isFriendlyTarget differentiates team vs FFA modes', () => {
  // In FFA mode, everyone is a hostile target
  assert.equal(isFriendlyTarget('blue', 'blue', 'ffa'), false);
  assert.equal(isFriendlyTarget('blue', 'red', 'ffa'), false);

  // In Team mode, same team is friendly
  assert.equal(isFriendlyTarget('blue', 'blue', 'team'), true);
  assert.equal(isFriendlyTarget('red', 'red', 'team'), true);
  assert.equal(isFriendlyTarget('blue', 'red', 'team'), false);
  assert.equal(isFriendlyTarget('none', 'blue', 'team'), false);
});

test('shipHasMissiles strictly restricts missiles to high-level ships', () => {
  // Low level ships MUST NOT have missiles
  assert.equal(shipHasMissiles(SHIP_CLASSES.patrol_boat), false);
  assert.equal(shipHasMissiles(SHIP_CLASSES.torpedo_boat), false);
  assert.equal(shipHasMissiles(SHIP_CLASSES.gunboat), false);
  assert.equal(shipHasMissiles(SHIP_CLASSES.corvette), false);
  assert.equal(shipHasMissiles(SHIP_CLASSES.attack_sub_i), false);

  // High tier ships (Tier 4+ / 6) HAVE missiles
  assert.equal(shipHasMissiles(SHIP_CLASSES.missile_frigate), true);
  assert.equal(shipHasMissiles(SHIP_CLASSES.arsenal_ship), true);
  assert.equal(shipHasMissiles(null), false);
});

test('getTierUpgradeChoices returns all 2 or 3 next-tier ship options accurately across Tiers 1-8', () => {
  // Tier 1 Patrol Boat -> Tier 2 (2 ships)
  const patrolChoices = getTierUpgradeChoices(SHIP_CLASSES.patrol_boat, 500, SHIP_CLASSES);
  assert.deepEqual(patrolChoices.map(c => c.id), ['torpedo_boat', 'gunboat']);

  // Tier 2 -> Tier 3 (3 ships)
  assert.deepEqual(
    getTierUpgradeChoices(SHIP_CLASSES.torpedo_boat, 2500, SHIP_CLASSES).map(c => c.id),
    ['corvette', 'attack_sub_i', 'minelayer']
  );

  // Tier 3 Corvette -> Tier 4 (3 ships)
  assert.deepEqual(
    getTierUpgradeChoices(SHIP_CLASSES.corvette, 2500, SHIP_CLASSES).map(c => c.id),
    ['destroyer', 'missile_frigate', 'hunter_sub_ii']
  );

  // Tier 4 -> Tier 5 (2 ships)
  assert.deepEqual(
    getTierUpgradeChoices(SHIP_CLASSES.destroyer, 99999, SHIP_CLASSES).map(c => c.id),
    ['heavy_cruiser', 'battlecruiser']
  );

  // Tier 5 -> Tier 6 (3 ships)
  assert.deepEqual(
    getTierUpgradeChoices(SHIP_CLASSES.heavy_cruiser, 99999, SHIP_CLASSES).map(c => c.id),
    ['battleship', 'aircraft_carrier', 'arsenal_ship']
  );

  // Tier 6 Battleship -> Tier 7 (3 ships)
  assert.deepEqual(
    getTierUpgradeChoices(SHIP_CLASSES.battleship, 99999, SHIP_CLASSES).map(c => c.id),
    ['burke_destroyer', 'ford_carrier', 'ohio_sub']
  );

  // Tier 7 ships -> Tier 8 Apex choices (all 3 ships)
  assert.deepEqual(
    getTierUpgradeChoices(SHIP_CLASSES.ford_carrier, 99999, SHIP_CLASSES).map(c => c.id),
    ['zumwalt_destroyer', 'rf_varyag', 'rf_belgorod']
  );
  assert.deepEqual(
    getTierUpgradeChoices(SHIP_CLASSES.ohio_sub, 99999, SHIP_CLASSES).map(c => c.id),
    ['rf_belgorod', 'rf_varyag', 'zumwalt_destroyer']
  );

  // Apex Tier 8 ships have no further upgrades
  assert.equal(getTierUpgradeChoices(SHIP_CLASSES.zumwalt_destroyer, 99999, SHIP_CLASSES).length, 0);
  assert.equal(getTierUpgradeChoices(SHIP_CLASSES.rf_varyag, 99999, SHIP_CLASSES).length, 0);
  assert.equal(getTierUpgradeChoices(SHIP_CLASSES.rf_belgorod, 99999, SHIP_CLASSES).length, 0);
});

test('calculateSplashDamage computes radial falloff correctly', () => {
  // Center blast (distance 0) deals 100% base damage
  assert.equal(calculateSplashDamage(0, 150, 400), 400);

  // Halfway blast (distance 75) deals 50% base damage
  assert.equal(calculateSplashDamage(75, 150, 400), 200);

  // At or beyond boundary deals 0 damage
  assert.equal(calculateSplashDamage(150, 150, 400), 0);
  assert.equal(calculateSplashDamage(200, 150, 400), 0);
});

test('getShipAllegiance separates allies and enemies from the viewer perspective', () => {
  const base: ShipEntity = {
    id: 'viewer',
    name: 'Viewer',
    isPlayer: true,
    isAi: false,
    team: 'blue',
    classId: 'patrol_boat',
    x: 0,
    y: 0,
    heading: 0,
    speed: 0,
    rudderAngle: 0,
    throttle: 0,
    hp: 100,
    maxHp: 100,
    xp: 0,
    level: 1,
    score: 0,
    kills: 0,
    smokeCooldown: 0,
    smokeActive: false,
    smokeDuration: 0,
    turretStates: [],
    torpedoCooldown: 0,
    missileCooldown: 0,
    aircraftCooldown: 0,
  };

  // Blue viewer: self & blue ships are allies, red ships are enemies
  assert.equal(getShipAllegiance(base, base), 'ally');
  assert.equal(getShipAllegiance({ ...base, id: 'b2', isPlayer: false, team: 'blue' }, base), 'ally');
  assert.equal(getShipAllegiance({ ...base, id: 'r1', isPlayer: false, team: 'red' }, base), 'enemy');

  // Red viewer: red ships are allies, blue ships are enemies
  const redViewer: ShipEntity = { ...base, team: 'red' };
  assert.equal(getShipAllegiance({ ...base, id: 'r2', isPlayer: false, team: 'red' }, redViewer), 'ally');
  assert.equal(getShipAllegiance({ ...base, id: 'b3', isPlayer: false, team: 'blue' }, redViewer), 'enemy');

  // FFA viewer (team === 'none'): only self is ally, every other ship is enemy
  const ffaViewer: ShipEntity = { ...base, team: 'none' };
  assert.equal(getShipAllegiance(ffaViewer, ffaViewer), 'ally');
  assert.equal(getShipAllegiance({ ...base, id: 'other', isPlayer: false, team: 'none' }, ffaViewer), 'enemy');
});

test('updateShipRudder steers on intent, crisply centers on release, and moves straight with zero drift', () => {
  const def = SHIP_CLASSES.patrol_boat;
  const ship: ShipEntity = {
    id: 'rudder_test',
    name: 'Tester',
    isPlayer: true,
    isAi: false,
    team: 'blue',
    classId: 'patrol_boat',
    x: 5000,
    y: 5000,
    heading: -Math.PI / 2,
    speed: 0,
    rudderAngle: 0,
    throttle: 3,
    hp: def.maxHp,
    maxHp: def.maxHp,
    xp: 0,
    level: 1,
    score: 0,
    kills: 0,
    smokeCooldown: 0,
    smokeActive: false,
    smokeDuration: 0,
    turretStates: [],
    torpedoCooldown: 0,
    missileCooldown: 0,
    aircraftCooldown: 0,
  };

  // Forward with 0 rudder intent produces zero horizontal drift and straight North travel
  for (let i = 0; i < 10; i++) {
    updateShipRudder(ship, def, 0, 0.016);
    updateShipKinematics(ship, def, 0.016);
  }
  assert.equal(ship.rudderAngle, 0);
  assert.ok(Math.abs(ship.x - 5000) < 1e-6);
  assert.ok(ship.y < 5000);

  // Turning left deflects rudder negative, then releasing snaps back to 0 cleanly
  for (let i = 0; i < 6; i++) {
    updateShipRudder(ship, def, -1, 0.05);
  }
  assert.ok(ship.rudderAngle < -0.5);
  for (let i = 0; i < 5; i++) {
    updateShipRudder(ship, def, 0, 0.05);
  }
  assert.equal(ship.rudderAngle, 0);
});

function makeTestShip(id: string, classId: ShipClassId, team: 'blue' | 'red' | 'none', x: number, y: number): ShipEntity {
  const def = SHIP_CLASSES[classId];
  return {
    id,
    name: id,
    isPlayer: id === 'player',
    isAi: id !== 'player',
    team,
    classId,
    x,
    y,
    heading: 0,
    speed: 100,
    rudderAngle: 0,
    throttle: 3,
    hp: def.maxHp,
    maxHp: def.maxHp,
    xp: 0,
    level: def.tier,
    score: 0,
    kills: 0,
    smokeCooldown: 0,
    smokeActive: false,
    smokeDuration: 0,
    missileAmmo: def.missileCapacity,
    missileReloadTimer: 0,
    decoyCooldown: 0,
    collisionCooldown: 0,
    torpedoCooldown: 0,
    missileCooldown: 0,
    aircraftCooldown: 0,
    turretStates: def.turrets.map(() => ({
      angle: 0,
      targetAngle: 0,
      cooldownTimer: 0,
    })),
  };
}

test('polar regions & icebergs generate cleanly at North & South Poles', () => {
  assert.equal(isPolarRegion(NORTH_POLE_Y - 10), true);
  assert.equal(isPolarRegion(SOUTH_POLE_Y + 10), true);
  assert.equal(isPolarRegion(7000), false);

  const islands = generateWorldIslands();
  const northBergs = islands.filter(i => i.type === 'arctic_berg' && i.y <= NORTH_POLE_Y);
  const southBergs = islands.filter(i => i.type === 'arctic_berg' && i.y >= SOUTH_POLE_Y);
  assert.ok(northBergs.length >= 3);
  assert.ok(southBergs.length >= 3);

  const rigs = generateOilRigs();
  assert.ok(rigs.some(r => r.name.includes('North Pole')));
  assert.ok(rigs.some(r => r.name.includes('South Pole')));
});

test('resolveObstacleCollisions blocks ships from passing through helipads and islands', () => {
  const ship = makeTestShip('s1', 'destroyer', 'blue', 5000, 5000);
  const def = SHIP_CLASSES.destroyer;
  const rigs = [{ id: 'rig_0', name: 'Test Rig', x: 5000, y: 5000, radius: 95, captureProgress: 0, turretsRemaining: 2 }];
  const islands = [{ id: 'isl_0', x: 7000, y: 7000, radius: 150, type: 'tropical' as const, points: [], foliage: [] }];

  const hitRig = resolveObstacleCollisions(ship, def, islands, rigs);
  assert.equal(hitRig, true);
  assert.ok(dist(ship.x, ship.y, rigs[0].x, rigs[0].y) >= rigs[0].radius * 0.72);

  ship.x = 7000;
  ship.y = 7000;
  ship.speed = 120;
  const hitIsl = resolveObstacleCollisions(ship, def, islands, rigs);
  assert.equal(hitIsl, true);
  assert.ok(dist(ship.x, ship.y, islands[0].x, islands[0].y) >= islands[0].radius * 0.88);
});

test('resolveShipCollisions stops overlap, brakes teammates with 0 dmg, and weights enemy dmg by armor', () => {
  // 1. Teammates colliding: push apart, sudden brake / mild backward speed, 0 damage
  const blueA = makeTestShip('bA', 'destroyer', 'blue', 5000, 5000);
  const blueB = makeTestShip('bB', 'destroyer', 'blue', 5015, 5000);
  const allyEvents = resolveShipCollisions([blueA, blueB], SHIP_CLASSES, 'team');
  assert.equal(allyEvents.length, 1);
  assert.equal(allyEvents[0].friendly, true);
  assert.equal(allyEvents[0].damageToA, 0);
  assert.equal(allyEvents[0].damageToB, 0);
  assert.ok(blueA.speed < 0 && blueB.speed < 0);
  assert.equal(checkShipCollision(blueA, SHIP_CLASSES.destroyer, blueB, SHIP_CLASSES.destroyer), false);

  // 2. Enemies colliding: weaker armor Patrol Boat takes noticeably higher damage than Battleship
  const patrol = makeTestShip('pt', 'patrol_boat', 'blue', 6000, 6000);
  const bb = makeTestShip('bb', 'battleship', 'red', 6015, 6000);
  const enemyEvents = resolveShipCollisions([patrol, bb], SHIP_CLASSES, 'team');
  assert.equal(enemyEvents.length, 1);
  assert.equal(enemyEvents[0].friendly, false);
  assert.ok(enemyEvents[0].damageToA > enemyEvents[0].damageToB * 2);
});

test('Tier 1 initial spawns, bot auto-upgrade, and -1 Tier death demotion work for players & bots', () => {
  const bots = populateInitialBots(12, 'team', 'blue');
  assert.ok(bots.every(b => b.classId === 'patrol_boat' && b.level === 1));

  // Bot requires full 875 XP before Tier 2 upgrade
  bots[0].xp = 400;
  assert.equal(maybeUpgradeBotShip(bots[0], SHIP_CLASSES), false);

  bots[0].xp = 900;
  const upgraded = maybeUpgradeBotShip(bots[0], SHIP_CLASSES);
  assert.equal(upgraded, true);
  assert.equal(bots[0].level, 2);

  // Demotion drops -1 Tier down to min Tier 1
  assert.equal(getDemotedClassForTier('patrol_boat', SHIP_CLASSES), 'patrol_boat');
  assert.equal(getDemotedClassForTier('ford_carrier', SHIP_CLASSES), 'aircraft_carrier');
  assert.equal(getDemotedClassForTier('ohio_sub', SHIP_CLASSES), 'arsenal_ship');

  const highBot = makeTestShip('high', 'ford_carrier', 'red', 3000, 3000);
  const respawned = createDemotedRespawnShip(highBot, 3200, 3200, 0);
  assert.equal(respawned.level, 6);
  assert.equal(respawned.classId, 'aircraft_carrier');
});

test('USS Ohio 24-missile magazine reloads 1 missile per 5s and decoy lures homing torpedoes within 1000m', () => {
  const ohioDef = SHIP_CLASSES.ohio_sub;
  assert.equal(ohioDef.missileCapacity, 24);
  assert.equal(ohioDef.missileReloadInterval, 5.0);
  assert.equal(ohioDef.canLaunchMissilesSubmerged, true);
  assert.equal(ohioDef.hasDecoy, true);

  const ohio = makeTestShip('ohio', 'ohio_sub', 'blue', 4000, 4000);
  ohio.missileAmmo = 20;
  ohio.missileReloadTimer = 0;

  tickShipSpecialMagazines(ohio, ohioDef, 5.0);
  assert.equal(ohio.missileAmmo, 21);

  tickShipSpecialMagazines(ohio, ohioDef, 10.0);
  assert.equal(ohio.missileAmmo, 23);

  // Decoy lures nearby enemy homing torpedo within DECOY_ATTRACT_RANGE (1000m)
  const decoy: Projectile = {
    id: 'decoy_1',
    ownerId: 'ohio',
    isPlayerOwned: true,
    team: 'blue',
    type: 'decoy',
    x: 4100,
    y: 4500,
    vx: 0,
    vy: 90,
    heading: Math.PI / 2,
    speed: 90,
    damage: 0,
    rangeRemaining: 5000,
    caliber: 300,
    attractRadius: DECOY_ATTRACT_RANGE,
    age: 0,
    maxAge: 9,
  };
  const torp: Projectile = {
    id: 'torp_enemy',
    ownerId: 'enemy_sub',
    isPlayerOwned: false,
    team: 'red',
    type: 'torpedo',
    x: 4100,
    y: 4100,
    vx: -300,
    vy: 0,
    heading: Math.PI,
    speed: 300,
    damage: 500,
    rangeRemaining: 2000,
    caliber: 533,
    isHoming: true,
    age: 0,
    maxAge: 8,
  };

  assert.equal(findNearestDecoyTarget(torp, [decoy, torp], 'team')?.id, 'decoy_1');
  const initialHeading = torp.heading;
  stepSpecialProjectileMechanics(torp, [ohio], [], [decoy, torp], 'team', 0.1);
  assert.notEqual(torp.heading, initialHeading);
  assert.equal(torp.homingKind, 'decoy');
});

test('USS Gerald R. Ford caps 4 Seahawks + 6 Super Hornets, obeys strike target & returns on kill, and 20s AA SAM intercepts', () => {
  const fordDef = SHIP_CLASSES.ford_carrier;
  assert.equal(shipHasAaMissiles(fordDef), true);
  assert.deepEqual(fordDef.airWing?.helicopters, 4);
  assert.deepEqual(fordDef.airWing?.jets, 6);

  const ford = makeTestShip('player', 'ford_carrier', 'blue', 5000, 5000);
  const enemy = makeTestShip('enemy_dd', 'destroyer', 'red', 5900, 5000);
  const aircraft: Aircraft[] = [];
  const projectiles: Projectile[] = [];

  // Step deck launches repeatedly until wing reaches exact cap of 4 helis + 6 jets
  for (let t = 0; t < 20; t++) {
    ford.aircraftCooldown = 0;
    stepCarrierAirWings([ford, enemy], aircraft, projectiles, 'team', 0.1);
  }
  const helis = aircraft.filter(a => a.carrierId === ford.id && a.type === 'seahawk_heli');
  const jets = aircraft.filter(a => a.carrierId === ford.id && a.type === 'super_hornet');
  assert.equal(helis.length, 4);
  assert.equal(jets.length, 6);

  // Manual strike lock assigns aircraft to enemy; move wing near target, then verify return-to-carrier on kill
  applyManualCarrierTarget(ford, enemy.id, aircraft);
  assert.ok(aircraft.every(a => a.targetShipId === enemy.id && !a.returningToCarrier));
  for (const a of aircraft) {
    a.x = enemy.x - 100;
    a.y = enemy.y;
  }

  enemy.hp = 0;
  enemy.sinkProgress = 0.2;
  stepCarrierAirWings([ford, enemy], aircraft, projectiles, 'team', 0.1);
  assert.equal(ford.manualTargetId, undefined);
  assert.ok(aircraft.every(a => a.returningToCarrier));

  // AA SAM (20s cooldown) intercepts an incoming hostile missile in air
  const incomingMissile: Projectile = {
    id: 'hostile_msl',
    ownerId: enemy.id,
    isPlayerOwned: false,
    team: 'red',
    type: 'missile',
    x: 5400,
    y: 5000,
    vx: -400,
    vy: 0,
    heading: Math.PI,
    speed: 400,
    damage: 500,
    rangeRemaining: 2000,
    caliber: 450,
    age: 0,
    maxAge: 6,
  };
  projectiles.push(incomingMissile);

  stepAntiAirDefenses([ford], aircraft, projectiles, 'team', 0.05);
  const aaSam = projectiles.find(p => p.type === 'aa_missile');
  assert.ok(aaSam);
  // First AA launcher entered 20s cooldown
  const firstAaIdx = fordDef.turrets.findIndex(t => t.type === 'aa_missile');
  assert.equal(ford.turretStates[firstAaIdx].cooldownTimer, 20.0);
});

test('all realistic surface ships and WW2 surfaced sub carry historical CIWS AA batteries while modern subs carry none', () => {
  const minCiwsCounts: Array<[ShipClassId, number]> = [
    ['patrol_boat', 1],
    ['torpedo_boat', 1],
    ['corvette', 1],
    ['minelayer', 1],
    ['attack_sub_i', 1],
    ['destroyer', 3],
    ['missile_frigate', 2],
    ['heavy_cruiser', 4],
    ['battlecruiser', 4],
    ['battleship', 4],
    ['aircraft_carrier', 3],
    ['arsenal_ship', 4],
    ['ford_carrier', 3],
    ['burke_destroyer', 2],
    ['zumwalt_destroyer', 3],
    ['rf_varyag', 6],
  ];
  for (const [id, minCount] of minCiwsCounts) {
    const count = SHIP_CLASSES[id].turrets.filter(t => t.type === 'ciws').length;
    assert.ok(count >= minCount, `${id} expected >= ${minCount} AA guns, got ${count}`);
  }

  for (const subId of ['hunter_sub_ii', 'ohio_sub', 'rf_belgorod'] as ShipClassId[]) {
    const count = SHIP_CLASSES[subId].turrets.filter(t => t.type === 'ciws').length;
    assert.equal(count, 0, `Modern deep-diving sub ${subId} should have 0 deck AA guns`);
  }

  const aaSamClasses: ShipClassId[] = [
    'corvette',
    'missile_frigate',
    'heavy_cruiser',
    'aircraft_carrier',
    'arsenal_ship',
    'ford_carrier',
    'zumwalt_destroyer',
    'rf_varyag',
  ];
  for (const id of aaSamClasses) {
    assert.equal(shipHasAaMissiles(SHIP_CLASSES[id]), true, `${id} should carry AA SAM launcher`);
  }
});

test('CIWS AA guns deal 10-30 light damage per hit against missile HP and destroy it once HP reaches zero', () => {
  const cruiser = makeTestShip('player', 'heavy_cruiser', 'blue', 5000, 5000);
  const incomingMissile: Projectile = {
    id: 'enemy_msl_1',
    ownerId: 'enemy_1',
    isPlayerOwned: false,
    team: 'red',
    type: 'missile',
    x: 5280,
    y: 5000,
    vx: -400,
    vy: 0,
    heading: Math.PI,
    speed: 400,
    damage: 450,
    hp: 100,
    maxHp: 100,
    rangeRemaining: 1600,
    caliber: 420,
    age: 0,
    maxAge: 5,
  };
  const projectiles: Projectile[] = [incomingMissile];

  // Put AA SAM on cooldown so CIWS engages incoming missile directly
  SHIP_CLASSES.heavy_cruiser.turrets.forEach((t, idx) => {
    if (t.type === 'aa_missile') cruiser.turretStates[idx].cooldownTimer = 10;
  });

  stepAntiAirDefenses([cruiser], [], projectiles, 'team', 0.05);
  const ciwsShell = projectiles.find(p => p.type === 'shell' && p.isAa);
  assert.ok(ciwsShell, 'CIWS should fire an isAa shell at incoming hostile missile');
  assert.ok(
    ciwsShell.damage >= 10 && ciwsShell.damage <= 30,
    `CIWS AA shell damage must stay within 10-30, got ${ciwsShell.damage}`
  );

  // First AA gun hit chips HP without deleting the 100 HP missile immediately
  ciwsShell.x = incomingMissile.x + 5;
  ciwsShell.y = incomingMissile.y;
  const consumed = stepSpecialProjectileMechanics(ciwsShell, [cruiser], [], projectiles, 'team', 0.016);
  assert.equal(consumed, true);
  assert.equal(incomingMissile.hp, 100 - ciwsShell.damage);
  assert.ok(incomingMissile.rangeRemaining > 0, 'Missile survives a single AA gun bullet while HP > 0');

  // Subsequent hits drain HP to 0 and destroy the missile mid-air
  while ((incomingMissile.hp ?? 0) > 0) {
    const followUpShell: Projectile = {
      ...ciwsShell,
      id: `follow_up_${Math.random()}`,
      x: incomingMissile.x + 4,
      y: incomingMissile.y,
      rangeRemaining: 400,
      age: 0,
    };
    stepSpecialProjectileMechanics(followUpShell, [cruiser], [], projectiles, 'team', 0.016);
  }
  assert.equal(incomingMissile.hp, 0);
  assert.equal(incomingMissile.rangeRemaining, 0, 'Missile expires once AA guns reduce HP to 0');
});

test('screenShake stays zero when another ship is hit by a missile and only shakes modestly when player is hit', () => {
  const engine = new NavalEngine();
  engine.reset('TestAdmiral', 'team', 'blue');
  assert.ok(engine.player);
  engine.isActive = true;
  engine.player.spawnProtectionTimer = 0;

  // Keep bots isolated and away from player; place an enemy bot far away getting hit by a missile
  const targetBot = makeTestShip('bot_target', 'destroyer', 'red', 9000, 9000);
  targetBot.aiTargetId = undefined;
  engine.bots = [targetBot];
  engine.player.x = 2000;
  engine.player.y = 2000;
  engine.screenShake = 0;

  engine.projectiles = [
    {
      id: 'remote_msl',
      ownerId: engine.player.id,
      isPlayerOwned: true,
      team: 'blue',
      type: 'missile',
      x: 9000,
      y: 9000,
      vx: 100,
      vy: 0,
      heading: 0,
      speed: 100,
      damage: 400,
      rangeRemaining: 1000,
      caliber: 400,
      age: 0,
      maxAge: 5,
    },
  ];

  engine.update(0.016);
  assert.equal(engine.screenShake, 0, 'Remote/bot missile impact must not shake player camera');

  // Now strike the player directly with an enemy shell -> modest bounded camera shake
  engine.projectiles = [
    {
      id: 'incoming_shell',
      ownerId: targetBot.id,
      isPlayerOwned: false,
      team: 'red',
      type: 'shell',
      x: engine.player.x,
      y: engine.player.y,
      vx: 100,
      vy: 0,
      heading: 0,
      speed: 100,
      damage: 80,
      rangeRemaining: 500,
      caliber: 127,
      age: 0,
      maxAge: 3,
    },
  ];
  engine.update(0.016);
  assert.ok(engine.screenShake > 0 && engine.screenShake <= 9, 'Direct hit on player produces bounded camera shake');
});

test('Tier 2-8 XP progression curve requires 2.5x higher XP and scales to Tier 8', () => {
  assert.equal(SHIP_CLASSES.torpedo_boat.unlockedAtXp, 875);
  assert.equal(SHIP_CLASSES.corvette.unlockedAtXp, 2400);
  assert.equal(SHIP_CLASSES.destroyer.unlockedAtXp, 5250);
  assert.equal(SHIP_CLASSES.heavy_cruiser.unlockedAtXp, 10500);
  assert.equal(SHIP_CLASSES.battleship.unlockedAtXp, 21250);
  assert.equal(SHIP_CLASSES.ford_carrier.unlockedAtXp, 37500);
  assert.equal(SHIP_CLASSES.ohio_sub.unlockedAtXp, 37500);
  assert.equal(SHIP_CLASSES.burke_destroyer.unlockedAtXp, 37500);
  assert.equal(SHIP_CLASSES.zumwalt_destroyer.unlockedAtXp, 62500);
  assert.equal(SHIP_CLASSES.rf_varyag.unlockedAtXp, 62500);
  assert.equal(SHIP_CLASSES.rf_belgorod.unlockedAtXp, 62500);
});

test('unassigned carrier aircraft stay orbiting near carrier and only engage close escort threats', () => {
  const ford = makeTestShip('player', 'ford_carrier', 'blue', 5000, 5000);
  ford.aircraftCooldown = 99;
  const farEnemy = makeTestShip('far_enemy', 'destroyer', 'red', 7100, 5000); // 2100px away (> 1050px escort range)
  const aircraft: Aircraft[] = [
    {
      id: 'cap_jet',
      carrierId: ford.id,
      team: 'blue',
      isPlayerOwned: true,
      type: 'super_hornet',
      x: 5340,
      y: 5000,
      heading: Math.PI / 2,
      speed: 345,
      hp: 240,
      maxHp: 240,
      weaponCooldown: 0,
      orbitAngle: 0,
      payloadLoaded: true,
      returningToCarrier: false,
      altitude: 1,
    },
  ];
  const projectiles: Projectile[] = [];

  for (let i = 0; i < 30; i++) {
    stepCarrierAirWings([ford, farEnemy], aircraft, projectiles, 'team', 0.1);
  }

  assert.equal(aircraft[0].targetShipId, undefined);
  assert.ok(dist(aircraft[0].x, aircraft[0].y, ford.x, ford.y) <= 520, 'Unassigned CAP plane stays near carrier');
  assert.equal(projectiles.length, 0, 'Unassigned plane does not fire at distant enemy');

  // Move enemy well within close escort defense range (600px <= 1050px)
  farEnemy.x = 5600;
  aircraft[0].weaponCooldown = 0;
  stepCarrierAirWings([ford, farEnemy], aircraft, projectiles, 'team', 0.1);
  assert.equal(aircraft[0].targetShipId, farEnemy.id);
  const firedAirMsl = projectiles.find(p => p.type === 'air_missile');
  assert.ok(firedAirMsl, 'Escort plane fires smaller air_missile on close threat');
  assert.ok(firedAirMsl.damage < 200 && firedAirMsl.caliber < 200, 'air_missile is smaller and lighter damage than ship cruise missiles');
});

test('smarter bot AI computes forward velocity lead and deploys defensive smoke when damaged', () => {
  const movingEnemy = makeTestShip('enemy_dd', 'destroyer', 'red', 5600, 5000);
  movingEnemy.heading = 0;
  movingEnemy.speed = 200;

  const lead = computeLeadTargetPos(5000, 5000, movingEnemy, 600);
  assert.ok(lead.x > movingEnemy.x + 120, 'Lead point projects ahead along enemy heading');
  assert.equal(lead.y, movingEnemy.y);

  const bot = makeTestShip('bot_smoke', 'destroyer', 'blue', 5000, 5000);
  const botDef = SHIP_CLASSES.destroyer;
  bot.hp = bot.maxHp * 0.2;
  bot.smokeCooldown = 0;

  updateAiShipBehavior(bot, botDef, [bot, movingEnemy], [], [], [], [], 0.1, 'team');
  assert.equal(bot.smokeActive, true, 'Critically damaged bot deploys defensive smoke screen');
  assert.equal(bot.throttle, 4, 'Critically damaged bot uses flank speed to disengage');
});

test('USS Ohio carries 2 torpedo launchers and Tier 8 vessels match exact armament & speed specs', () => {
  const ohioTorps = SHIP_CLASSES.ohio_sub.turrets.filter(t => t.type === 'torpedo_tube');
  assert.equal(ohioTorps.length, 2, 'USS Ohio has 2 bow torpedo launchers');

  const zum = SHIP_CLASSES.zumwalt_destroyer;
  assert.equal(zum.tier, 8);
  assert.equal(zum.topSpeedKnots, 35);
  assert.equal(zum.turrets.find(t => t.type === 'main_battery')?.barrels, 2);
  assert.equal(zum.turrets.filter(t => t.type === 'ciws').length, 3);
  assert.equal(zum.turrets.filter(t => t.type === 'aa_missile').length, 2);
  assert.deepEqual(
    zum.turrets.filter(t => t.type === 'missile_cell').map(m => m.barrels),
    [3, 2, 2]
  );

  const varyag = SHIP_CLASSES.rf_varyag;
  assert.equal(varyag.tier, 8);
  assert.equal(varyag.topSpeedKnots, 25);
  assert.equal(varyag.turrets.find(t => t.type === 'main_battery')?.barrels, 1);
  assert.equal(varyag.turrets.filter(t => t.type === 'ciws').length, 6);
  assert.equal(varyag.turrets.filter(t => t.type === 'aa_missile').length, 3);
  assert.deepEqual(
    varyag.turrets.filter(t => t.type === 'missile_cell').map(m => m.barrels),
    [5]
  );

  const belgorod = SHIP_CLASSES.rf_belgorod;
  assert.equal(belgorod.tier, 8);
  assert.equal(belgorod.canLaunchMissilesSubmerged, true);
  assert.equal(belgorod.turrets.filter(t => t.type === 'torpedo_tube').length, 2);
  assert.equal(belgorod.turrets.filter(t => t.type === 'nuclear_torpedo').length, 1);
  assert.deepEqual(
    belgorod.turrets.filter(t => t.type === 'missile_cell').map(m => m.barrels),
    [2, 2]
  );
  assert.equal(belgorod.decoyCapacity, 3);
  assert.equal(belgorod.decoyReloadInterval, 30.0);
});

test('RF Belgorod fires 1 or 2 torpedoes, launches nuclear torpedo AoE, and reloads 3 decoys at 30s each', () => {
  const engine = new NavalEngine();
  engine.reset('BelgorodCmdr', 'team', 'blue');
  assert.ok(engine.player);
  engine.isActive = true;
  engine.instaSetShipClass('rf_belgorod');
  engine.player.spawnProtectionTimer = 0;

  // 1. Fire 1 torpedo at a time with fireSingleTorpedo()
  engine.fireSingleTorpedo();
  const singleTorps = engine.projectiles.filter(p => p.type === 'torpedo' && !p.isNuclear);
  assert.equal(singleTorps.length, 1, 'fireSingleTorpedo launches 1 tube from Launcher A');

  // Fire second tube individually
  engine.fireSingleTorpedo();
  const bothSingleTorps = engine.projectiles.filter(p => p.type === 'torpedo' && !p.isNuclear);
  assert.equal(bothSingleTorps.length, 2, 'second fireSingleTorpedo launches the remaining ready tube');

  // 2. Decoy 3-charge magazine & 30s recharge
  assert.equal(engine.player.decoyAmmo, 3);
  engine.launchDecoy();
  assert.equal(engine.player.decoyAmmo, 2);
  tickShipSpecialMagazines(engine.player, SHIP_CLASSES.rf_belgorod, 30.0);
  assert.equal(engine.player.decoyAmmo, 3, 'Decoy charge reloads after 30s');

  // 3. Nuclear torpedo launches and inflicts AoE splash damage on nearby enemies
  engine.islands = [];
  engine.oilRigs = [];
  const enemyA = makeTestShip('enemy_a', 'destroyer', 'red', 9000, 9000);
  const enemyB = makeTestShip('enemy_b', 'destroyer', 'red', 9150, 9000);
  enemyA.speed = 0;
  enemyB.speed = 0;
  engine.bots = [enemyA, enemyB];
  engine.player.x = 8500;
  engine.player.y = 9000;
  engine.player.heading = 0;
  engine.launchNuclearTorpedo();
  const nukeTorp = engine.projectiles.find(p => p.type === 'torpedo' && p.isNuclear);
  assert.ok(nukeTorp, 'Launcher B spawns a nuclear torpedo projectile');

  // Place nuclear torpedo on top of enemyA and step update to trigger detonation + AoE on enemyB + shockwaves
  nukeTorp.x = enemyA.x;
  nukeTorp.y = enemyA.y;
  const hpBBefore = enemyB.hp;
  engine.update(0.016);
  assert.ok(enemyB.hp < hpBBefore, 'Nuclear torpedo splash damages nearby ships within 260px blast radius');
  const shockwaves = engine.particles.filter(p => p.type === 'shockwave');
  assert.ok(shockwaves.length >= 2, 'Nuclear torpedo detonation spawns expanding shockwave rings');
});

test('missile HP scales 100 / 150 / 200 by tier and AA SAMs one-shot even 200 HP Tier 8 missiles', () => {
  assert.equal(getMissileMaxHpForTier(3), 100);
  assert.equal(getMissileMaxHpForTier(5), 100);
  assert.equal(getMissileMaxHpForTier(6), 150);
  assert.equal(getMissileMaxHpForTier(7), 150);
  assert.equal(getMissileMaxHpForTier(8), 200);

  const engine = new NavalEngine();
  engine.reset('MissileHpCmdr', 'team', 'blue');
  assert.ok(engine.player);
  engine.isActive = true;
  engine.player.spawnProtectionTimer = 0;

  // Tier 4 Missile Frigate fires 100 HP missiles
  engine.instaSetShipClass('missile_frigate');
  engine.mouseWorld = { x: engine.player.x + 800, y: engine.player.y };
  engine.launchMissiles();
  const t4Msl = engine.projectiles.find(p => p.type === 'missile');
  assert.equal(t4Msl?.hp, 100);
  assert.equal(t4Msl?.maxHp, 100);

  // Tier 6 Kirov fires 150 HP missiles
  engine.projectiles = [];
  engine.instaSetShipClass('arsenal_ship');
  engine.mouseWorld = { x: engine.player.x + 800, y: engine.player.y };
  engine.launchMissiles();
  const t6Msl = engine.projectiles.find(p => p.type === 'missile');
  assert.equal(t6Msl?.hp, 150);
  assert.equal(t6Msl?.maxHp, 150);

  // Tier 8 Zumwalt fires 200 HP missiles
  engine.projectiles = [];
  engine.instaSetShipClass('zumwalt_destroyer');
  engine.mouseWorld = { x: engine.player.x + 800, y: engine.player.y };
  engine.launchMissiles();
  const t8Msl = engine.projectiles.find(p => p.type === 'missile');
  assert.equal(t8Msl?.hp, 200);
  assert.equal(t8Msl?.maxHp, 200);

  // Carrier Tier 7 Super Hornet fires 150 HP air_missile
  const ford = makeTestShip('ford_test', 'ford_carrier', 'blue', 5000, 5000);
  const enemy = makeTestShip('enemy_test', 'destroyer', 'red', 5400, 5000);
  const air: Aircraft[] = [{
    id: 'jet_1',
    carrierId: ford.id,
    team: 'blue',
    isPlayerOwned: true,
    type: 'super_hornet',
    x: 5200,
    y: 5000,
    heading: 0,
    speed: 345,
    hp: 240,
    maxHp: 240,
    weaponCooldown: 0,
    orbitAngle: 0,
    payloadLoaded: true,
    returningToCarrier: false,
    altitude: 1,
    targetShipId: enemy.id,
  }];
  const airProjectiles: Projectile[] = [];
  stepCarrierAirWings([ford, enemy], air, airProjectiles, 'team', 0.05);
  const airMsl = airProjectiles.find(p => p.type === 'air_missile');
  assert.equal(airMsl?.hp, 150);
  assert.equal(airMsl?.maxHp, 150);

  // AA SAM 1-shots a 200 HP Tier 8 missile
  const t8Hostile: Projectile = {
    id: 't8_hostile',
    ownerId: 'enemy_zumwalt',
    isPlayerOwned: false,
    team: 'red',
    type: 'missile',
    x: 5300,
    y: 5000,
    vx: -400,
    vy: 0,
    heading: Math.PI,
    speed: 400,
    damage: 500,
    hp: 200,
    maxHp: 200,
    rangeRemaining: 1600,
    caliber: 500,
    age: 0,
    maxAge: 6,
  };
  const sam: Projectile = {
    id: 'aa_sam_1',
    ownerId: ford.id,
    isPlayerOwned: true,
    team: 'blue',
    type: 'aa_missile',
    x: 5292,
    y: 5000,
    vx: 600,
    vy: 0,
    heading: 0,
    speed: 600,
    damage: 300,
    rangeRemaining: 900,
    caliber: 160,
    age: 0,
    maxAge: 2,
    homingTargetId: t8Hostile.id,
    homingKind: 'missile',
  };
  const samConsumed = stepSpecialProjectileMechanics(sam, [ford], [], [t8Hostile, sam], 'team', 0.016);
  assert.equal(samConsumed, true);
  assert.equal(t8Hostile.hp, 0);
  assert.equal(t8Hostile.rangeRemaining, 0, 'AA SAM one-shots 200 HP Tier 8 missile');
});

test('WW2 Type VII submarine fires deck AA gun only when surfaced', () => {
  const typeVii = makeTestShip('u_boat', 'attack_sub_i', 'blue', 5000, 5000);
  const hostileMsl: Projectile = {
    id: 'hostile_air_msl',
    ownerId: 'enemy_1',
    isPlayerOwned: false,
    team: 'red',
    type: 'missile',
    x: 5250,
    y: 5000,
    vx: -350,
    vy: 0,
    heading: Math.PI,
    speed: 350,
    damage: 250,
    hp: 100,
    maxHp: 100,
    rangeRemaining: 1200,
    caliber: 350,
    age: 0,
    maxAge: 5,
  };

  // Submerged -> deck AA gun must NOT fire
  typeVii.isSubmerged = true;
  typeVii.diveDepth = 1;
  const submergedProjectiles: Projectile[] = [hostileMsl];
  stepAntiAirDefenses([typeVii], [], submergedProjectiles, 'team', 0.05);
  assert.equal(
    submergedProjectiles.some(p => p.type === 'shell' && p.isAa),
    false,
    'Submerged WW2 sub cannot fire deck AA gun'
  );

  // Surfaced -> deck AA gun fires isAa shell
  typeVii.isSubmerged = false;
  typeVii.diveDepth = 0;
  const surfacedProjectiles: Projectile[] = [hostileMsl];
  stepAntiAirDefenses([typeVii], [], surfacedProjectiles, 'team', 0.05);
  assert.equal(
    surfacedProjectiles.some(p => p.type === 'shell' && p.isAa),
    true,
    'Surfaced WW2 sub fires its 20mm deck AA gun'
  );
});

test('shouldPlayStudioIntro enables studio intro on normal startup and honors skip/autostart flags', () => {
  assert.equal(shouldPlayStudioIntro(''), true);
  assert.equal(shouldPlayStudioIntro('?room=ALPHA'), true);
  assert.equal(shouldPlayStudioIntro('?skipintro=1'), false);
  assert.equal(shouldPlayStudioIntro('?autostart=1&solo=1'), false);
  assert.equal(shouldPlayStudioIntro('?autostart=1&intro=1'), true);
});



