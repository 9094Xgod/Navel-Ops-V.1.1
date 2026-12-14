import test from 'node:test';
import assert from 'node:assert/strict';
import { SHIP_CLASSES } from './ships';
import { ShipEntity } from './types';
import { ShipWakeTrail, stepWakeTrails } from './wakePhysics';

function createTestShip(overrides: Partial<ShipEntity> = {}): ShipEntity {
  const def = SHIP_CLASSES[overrides.classId ?? 'burke_destroyer'];
  return {
    id: 'test-ship',
    name: 'Test Ship',
    isPlayer: true,
    isHuman: true,
    isAi: false,
    team: 'blue',
    classId: def.id,
    x: 1000,
    y: 1000,
    heading: 0,
    speed: 90,
    rudderAngle: 0,
    throttle: 1,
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
    ...overrides,
  };
}

test('stepWakeTrails stamps world-space nodes decoupled from subsequent ship turns', () => {
  const trails = new Map<string, ShipWakeTrail>();
  const ship = createTestShip({ x: 1000, y: 1000, heading: 0, speed: 95 });

  // Sail east (+X)
  for (let i = 0; i < 15; i++) {
    ship.x += ship.speed * 0.04;
    stepWakeTrails(trails, [ship], SHIP_CLASSES, 0.04);
  }

  const trail = trails.get(ship.id);
  assert.ok(trail);
  assert.ok(trail.nodes.length >= 3, 'Expected multiple wake nodes stamped along path');

  const firstNodeSnapshot = { ...trail.nodes[0] };

  // Sharp 90-degree starboard turn (heading = PI/2, sailing south +Y)
  ship.heading = Math.PI / 2;
  for (let i = 0; i < 10; i++) {
    ship.y += ship.speed * 0.04;
    stepWakeTrails(trails, [ship], SHIP_CLASSES, 0.04);
  }

  // Original first node stayed near X ~ 1000 in world space (did not swing south to follow ship's new heading!)
  const updatedFirstNode = trail.nodes[0];
  assert.equal(updatedFirstNode.heading, 0, 'Stamped node preserves historical heading');
  assert.ok(Math.abs(updatedFirstNode.sternX - firstNodeSnapshot.sternX) < 35);
  assert.ok(Math.abs(updatedFirstNode.sternY - firstNodeSnapshot.sternY) < 10);
  // Diverging Kelvin arms spread laterally outward over time along original wave normal (Y axis)
  assert.ok(updatedFirstNode.stbdY > firstNodeSnapshot.stbdY, 'Starboard crest propagated outward');
  assert.ok(updatedFirstNode.portY < firstNodeSnapshot.portY, 'Port crest propagated outward');
});

test('stepWakeTrails applies viscous water drag and dissipates when ship stops', () => {
  const trails = new Map<string, ShipWakeTrail>();
  const ship = createTestShip({ x: 500, y: 500, heading: 0, speed: 85 });

  for (let i = 0; i < 10; i++) {
    ship.x += ship.speed * 0.04;
    stepWakeTrails(trails, [ship], SHIP_CLASSES, 0.04);
  }

  const trail = trails.get(ship.id)!;
  const countBeforeStop = trail.nodes.length;
  const initialPropSpeed = Math.hypot(trail.nodes[countBeforeStop - 1].sternVx, trail.nodes[countBeforeStop - 1].sternVy);

  // Stop ship completely
  ship.speed = 0;
  stepWakeTrails(trails, [ship], SHIP_CLASSES, 0.05);
  stepWakeTrails(trails, [ship], SHIP_CLASSES, 0.05);

  // No new nodes stamped while stopped
  assert.equal(trail.nodes.length, countBeforeStop);
  const laterPropSpeed = Math.hypot(trail.nodes[countBeforeStop - 1].sternVx, trail.nodes[countBeforeStop - 1].sternVy);
  assert.ok(laterPropSpeed < initialPropSpeed, 'Viscous water drag should slow stern prop-wash velocity');

  // Advance enough time for all stationary wake nodes to dissipate
  for (let t = 0; t < 90; t++) {
    stepWakeTrails(trails, [ship], SHIP_CLASSES, 0.05);
  }
  assert.equal(trail.nodes.length, 0, 'Wake dissipates naturally after ship stops');
});

test('stepWakeTrails marks teleport gaps and stops surface wake on deep submerge', () => {
  const trails = new Map<string, ShipWakeTrail>();
  const sub = createTestShip({
    id: 'sub-1',
    classId: 'ohio_sub',
    x: 1000,
    y: 1000,
    heading: 0,
    speed: 70,
    isSubmerged: false,
    diveDepth: 0,
  });

  stepWakeTrails(trails, [sub], SHIP_CLASSES, 0.04);
  sub.x += 50;
  stepWakeTrails(trails, [sub], SHIP_CLASSES, 0.04);
  const trail = trails.get(sub.id)!;
  assert.ok(trail.nodes.length >= 2);

  // Teleport across map -> should insert gapBefore on newly stamped node
  sub.x += 900;
  stepWakeTrails(trails, [sub], SHIP_CLASSES, 0.04);
  const lastNode = trail.nodes[trail.nodes.length - 1];
  assert.equal(lastNode.gapBefore, true, 'Teleport must mark gapBefore to avoid stretching across map');

  // Deep submerge -> ceases surface wake stamping
  const countBeforeDive = trail.nodes.length;
  sub.isSubmerged = true;
  sub.diveDepth = 0.9;
  sub.x += 60;
  stepWakeTrails(trails, [sub], SHIP_CLASSES, 0.04);
  assert.equal(trail.nodes.length, countBeforeDive, 'Deep submerged submarine should not stamp surface wake');
});
