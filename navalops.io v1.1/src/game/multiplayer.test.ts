import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildEmailInviteHref,
  buildInviteUrl,
  generateInviteRoomCode,
  getWebSocketConnectTimeoutMs,
  PUBLIC_SHARED_APP_URL,
  resolvePublicShareOrigin,
  resolveServerOrigin,
  resolveWebSocketUrl,
  roundAngle,
  roundCoord,
  sanitizeCallsign,
  sanitizeChatText,
  sanitizeRoomId,
  ServerMessage,
} from './multiplayerTypes';
import { RoomInstance, TARGET_FLEET_SIZE } from '../server/roomSimulation';
import { NavalEngine } from './engine';

test('sanitizeRoomId normalizes valid invite codes and defaults to GLOBAL', () => {
  assert.equal(sanitizeRoomId(undefined), 'GLOBAL');
  assert.equal(sanitizeRoomId(''), 'GLOBAL');
  assert.equal(sanitizeRoomId('ab'), 'GLOBAL'); // too short (< 3 chars)
  assert.equal(sanitizeRoomId('global'), 'GLOBAL');
  assert.equal(sanitizeRoomId('fleet9'), 'FLEET9');
  assert.equal(sanitizeRoomId(' squad-12_!@# '), 'SQUAD-12_');
  assert.equal(sanitizeRoomId('ABCDEFGHIJKLMNOPQRSTUVWXYZ1234').length, 16);
});

test('generateInviteRoomCode creates a valid 6-character code', () => {
  const code = generateInviteRoomCode();
  assert.equal(code.length, 6);
  assert.equal(sanitizeRoomId(code), code);
  assert.notEqual(code, 'GLOBAL');
});

test('sanitizeCallsign & sanitizeChatText clean control characters and enforce length limits', () => {
  assert.equal(sanitizeCallsign('  \n\t '), 'Admiral');
  assert.equal(sanitizeCallsign('Captain\x00   Hook'), 'Captain Hook');
  assert.equal(sanitizeCallsign('A'.repeat(40)).length, 18);

  assert.equal(sanitizeChatText('   \x07  '), '');
  assert.equal(sanitizeChatText('Hello\n   Fleet!'), 'Hello Fleet!');
  assert.equal(sanitizeChatText('X'.repeat(250)).length, 160);
});

test('buildInviteUrl generates clean shareable URLs', () => {
  assert.equal(buildInviteUrl('https://example.com/', 'GLOBAL'), 'https://example.com');
  assert.equal(buildInviteUrl('https://example.com/', 'GLOBAL', true), 'https://example.com/?room=GLOBAL');
  assert.equal(buildInviteUrl('https://example.com/', 'fleet9'), 'https://example.com/?room=FLEET9');
});

test('resolvePublicShareOrigin converts localhost and preview URLs to the public shared URL', () => {
  assert.equal(PUBLIC_SHARED_APP_URL, 'https://navel-ops-v-1-1.onrender.com');
  assert.equal(resolvePublicShareOrigin('http://localhost:3000'), PUBLIC_SHARED_APP_URL);
  assert.equal(
    resolvePublicShareOrigin('https://ais-dev-3iypgk2uqfxcqplok6hama-785415043392.asia-northeast1.run.app'),
    PUBLIC_SHARED_APP_URL
  );
  assert.equal(
    resolvePublicShareOrigin('https://ais-pre-3iypgk2uqfxcqplok6hama-785415043392.asia-northeast1.run.app'),
    PUBLIC_SHARED_APP_URL
  );
  assert.equal(resolvePublicShareOrigin('https://my-naval-game.example.com/'), 'https://my-naval-game.example.com');
});

test('resolveServerOrigin, resolveWebSocketUrl, and timeout routing support Render cold-starts and local loopback', () => {
  assert.equal(resolveServerOrigin('http://localhost:3000'), 'http://localhost:3000');
  assert.equal(resolveWebSocketUrl('http://127.0.0.1:54321'), 'ws://127.0.0.1:54321/ws');
  assert.equal(resolveServerOrigin('https://localhost', false), PUBLIC_SHARED_APP_URL);
  assert.equal(resolveServerOrigin('capacitor://localhost', false), PUBLIC_SHARED_APP_URL);
  assert.equal(resolveServerOrigin('http://localhost:8080', true), PUBLIC_SHARED_APP_URL);
  assert.equal(
    resolveWebSocketUrl('https://localhost', true),
    'wss://navel-ops-v-1-1.onrender.com/ws'
  );
  assert.equal(getWebSocketConnectTimeoutMs('ws://127.0.0.1:3000/ws'), 4500);
  assert.equal(getWebSocketConnectTimeoutMs('wss://navel-ops-v-1-1.onrender.com/ws'), 35000);
});

test('buildEmailInviteHref creates a valid mailto invite with room code and link', () => {
  const url = 'https://example.com/?room=GLOBAL';
  const mailto = buildEmailInviteHref(url, 'GLOBAL', 'Captain');
  assert.ok(mailto.startsWith('mailto:?subject='));
  assert.ok(decodeURIComponent(mailto).includes(url));
  assert.ok(decodeURIComponent(mailto).includes('Invite Code: GLOBAL'));
  assert.ok(decodeURIComponent(mailto).includes('Android Mobile'));
});

test('RoomInstance allows multiple humans to join, chat, upgrade, and coexist with AI bots', () => {
  const room = new RoomInstance('FLEET9', 'team');
  const msgsA: ServerMessage[] = [];
  const msgsB: ServerMessage[] = [];

  const humanA = room.addPlayer('pA', 'Alpha', 'blue', m => msgsA.push(m));
  const humanB = room.addPlayer('pB', 'Bravo', 'red', m => msgsB.push(m));

  assert.equal(room.humanCount, 2);
  assert.equal(room.bots.length, TARGET_FLEET_SIZE);
  assert.equal(msgsA[0].type, 'joined');
  assert.equal(msgsB[0].type, 'joined');

  // Chat broadcast between A and B
  const okChat = room.handleChatMessage(humanA, 'Need backup at Central Rig!');
  assert.equal(okChat, true);
  const receivedByB = msgsB.find(m => m.type === 'chat' && m.message.senderId === 'pA');
  assert.ok(receivedByB);
  assert.equal(receivedByB.type === 'chat' ? receivedByB.message.text : '', 'Need backup at Central Rig!');

  // Rate limit kicks in after 5 rapid messages
  for (let i = 0; i < 4; i++) {
    assert.equal(room.handleChatMessage(humanA, `Msg ${i}`), true);
  }
  assert.equal(room.handleChatMessage(humanA, 'Spam 6th'), false);
  assert.ok(msgsA.some(m => m.type === 'error'));

  // Server-authoritative ship upgrade enforcement (Tier 2 requires 875 XP)
  assert.equal(room.handleUpgradeShip(humanA, 'gunboat'), false); // 0 XP < 875 XP
  humanA.ship.xp = 500;
  assert.equal(room.handleUpgradeShip(humanA, 'gunboat'), false); // 500 XP < 875 XP
  humanA.ship.xp = 900;
  assert.equal(room.handleUpgradeShip(humanA, 'battleship'), false); // invalid branch jump
  assert.equal(room.handleUpgradeShip(humanA, 'gunboat'), true); // valid branch + enough XP
  assert.equal(humanA.ship.classId, 'gunboat');

  // Simulation step + snapshot broadcast
  room.handleClientMessage('pA', {
    type: 'input',
    seq: 1,
    throttle: 4,
    rudderIntent: 0.5,
    aimWorldX: 7000,
    aimWorldY: 7000,
    firingMain: true,
    firingTorpedo: false,
  });
  room.step(0.05);
  room.broadcastSnapshots();

  const snapA = [...msgsA].reverse().find(m => m.type === 'snapshot');
  assert.ok(snapA && snapA.type === 'snapshot');
  assert.equal(snapA.ackSeq, 1);

  const snapB = [...msgsB].reverse().find(m => m.type === 'snapshot');
  assert.ok(snapB && snapB.type === 'snapshot');
  assert.equal(snapB.humanCount, 2);
  const aInBView = snapB.ships.find(s => s.id === 'pA');
  assert.ok(aInBView);
  assert.equal(aInBView.isHuman, true);
  assert.equal(aInBView.isPlayer, false);

  // Straight forward throttle with rudderIntent=0 moves straight North with zero left/right drift
  const startBx = humanB.ship.x;
  const startBy = humanB.ship.y;
  assert.ok(Math.abs(humanB.ship.heading - -Math.PI / 2) < 1e-5);
  room.handleClientMessage('pB', {
    type: 'input',
    seq: 7,
    throttle: 3,
    rudderIntent: 0,
    aimWorldX: startBx,
    aimWorldY: startBy - 500,
    firingMain: false,
    firingTorpedo: false,
  });
  for (let i = 0; i < 10; i++) room.step(0.05);
  assert.ok(Math.abs(humanB.ship.x - startBx) < 1e-4);
  assert.ok(humanB.ship.y < startBy - 5);

  // Clean departure
  room.removePlayer('pB');
  assert.equal(room.humanCount, 1);
  room.stop();
});

test('compact snapshot optimization filters distant projectiles, rounds floats, and omits unchanged rigs/killfeed', () => {
  assert.equal(roundCoord(1234.56789), 1234.6);
  assert.equal(roundAngle(1.234567), 1.235);

  const room = new RoomInstance('COMPACT1', 'team');
  const msgs: ServerMessage[] = [];
  const human = room.addPlayer('p1', 'Alpha', 'blue', m => msgs.push(m));
  human.ship.x = 2000;
  human.ship.y = 2000;

  room.projectiles.push(
    {
      id: 'near_shell',
      ownerId: 'p1',
      isPlayerOwned: true,
      team: 'blue',
      type: 'shell',
      x: 2450.123456,
      y: 2100.987654,
      vx: 300,
      vy: 0,
      heading: 0,
      speed: 300,
      damage: 50,
      rangeRemaining: 800,
      caliber: 127,
      age: 0.1,
      maxAge: 2,
    },
    {
      id: 'far_shell',
      ownerId: 'bot_1',
      isPlayerOwned: false,
      team: 'red',
      type: 'shell',
      x: 12000,
      y: 12000,
      vx: 300,
      vy: 0,
      heading: 0,
      speed: 300,
      damage: 50,
      rangeRemaining: 800,
      caliber: 127,
      age: 0.1,
      maxAge: 2,
    }
  );

  // Snapshot #1 includes oilRigs, crates, + killfeed and filters out far_shell (>3400m)
  room.broadcastSnapshots();
  const snap1 = [...msgs].reverse().find(m => m.type === 'snapshot');
  assert.ok(snap1 && snap1.type === 'snapshot');
  assert.ok(Array.isArray(snap1.oilRigs) && snap1.oilRigs.length > 0);
  assert.ok(Array.isArray(snap1.crates));
  assert.ok(Array.isArray(snap1.killfeed));
  assert.equal(snap1.projectiles.some(p => p.id === 'near_shell'), true);
  assert.equal(snap1.projectiles.some(p => p.id === 'far_shell'), false);
  const nearProj = snap1.projectiles.find(p => p.id === 'near_shell')!;
  assert.equal(nearProj.x, 2450.1);
  assert.equal(nearProj.y, 2101);
  // Bot AI internal fields are stripped from serialized ships
  const botShip = snap1.ships.find(s => s.isAi);
  assert.ok(botShip);
  assert.equal(botShip.aiBehaviorMode, undefined);
  assert.equal(botShip.aiPatrolTarget, undefined);

  // Snapshot #2 with no oilRigs/crates/killfeed changes omits redundant arrays
  room.broadcastSnapshots();
  const snap2 = [...msgs].reverse().find(m => m.type === 'snapshot');
  assert.ok(snap2 && snap2.type === 'snapshot');
  assert.equal(snap2.oilRigs, undefined);
  assert.equal(snap2.crates, undefined);
  assert.equal(snap2.killfeed, undefined);

  // Client engine preserves existing oilRigs/killfeed and smoothly extrapolates aircraft at 60 FPS
  const engine = new NavalEngine();
  engine.applyMultiplayerJoined(room.islands, room.oilRigs, 'team', 'blue');
  engine.applyMultiplayerSnapshot({
    ...snap1,
    aircraft: [
      {
        id: 'jet_1',
        carrierId: 'p1',
        team: 'blue',
        isPlayerOwned: true,
        type: 'super_hornet',
        x: 2200,
        y: 2200,
        heading: 0,
        speed: 400,
        hp: 100,
        maxHp: 100,
        weaponCooldown: 0,
        orbitAngle: 0,
        payloadLoaded: true,
        returningToCarrier: false,
        altitude: 1,
      },
    ],
  });
  engine.applyMultiplayerSnapshot(snap2);
  assert.equal(engine.oilRigs.length, room.oilRigs.length);

  // Re-supply aircraft snapshot moving right and verify smooth progression over dt frames
  engine.applyMultiplayerSnapshot({
    ...snap2,
    aircraft: [
      {
        id: 'jet_1',
        carrierId: 'p1',
        team: 'blue',
        isPlayerOwned: true,
        type: 'super_hornet',
        x: 2240,
        y: 2200,
        heading: 0,
        speed: 400,
        hp: 100,
        maxHp: 100,
        weaponCooldown: 0,
        orbitAngle: 0,
        payloadLoaded: true,
        returningToCarrier: false,
        altitude: 1,
      },
    ],
  });
  engine.update(0.05);
  assert.ok(engine.aircraft[0].x > 2245, 'Aircraft smoothly advances between server snapshots');

  room.stop();
});
