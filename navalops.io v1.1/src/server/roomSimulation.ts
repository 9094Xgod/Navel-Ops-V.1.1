/**
 * Authoritative Multiplayer Room Simulation
 * Runs shared NavalOps physics, combat rules, AI bot backfill, chat & killfeed on the server.
 */

import {
  Aircraft,
  Crate,
  GameMode,
  GameStats,
  Island,
  KillfeedEntry,
  OilRig,
  Projectile,
  ShipClassDef,
  ShipClassId,
  ShipEntity,
  TeamId,
  ThrottleSetting,
} from '../game/types';
import { SHIP_CLASSES } from '../game/ships';
import {
  angleDiff,
  calculateHitDamage,
  dist,
  normalizeAngle,
  pointInsideShip,
  resolveObstacleCollisions,
  resolveShipCollisions,
  updateShipKinematics,
  updateShipRudder,
  WORLD_SIZE,
} from '../game/physics';
import {
  applyManualCarrierTarget,
  calculateSplashDamage,
  canShipFire,
  computeLeadTargetPos,
  DECOY_ATTRACT_RANGE,
  getMissileMaxHpForTier,
  getTierUpgradeChoices,
  isFriendlyTarget,
  maybeUpgradeBotShip,
  shipHasMissiles,
  tickShipSpecialMagazines,
  updateAiShipBehavior,
  XP_PER_KILL,
} from '../game/rules';
import {
  createAiShip,
  createDemotedRespawnShip,
  findSafeWaterPosition,
  generateInitialCrates,
  generateOilRigs,
  generateWorldIslands,
  populateInitialBots,
} from '../game/world';
import {
  SimSoundTrigger,
  stepAntiAirDefenses,
  stepCarrierAirWings,
  stepSpecialProjectileMechanics,
} from '../game/combatSim';
import {
  ChatMessage,
  ClientActionType,
  ClientMessage,
  roundAngle,
  roundCoord,
  sanitizeCallsign,
  sanitizeChatText,
  ServerMessage,
  ServerSoundEvent,
} from '../game/multiplayerTypes';

export interface PlayerInputState {
  seq: number;
  throttle: ThrottleSetting;
  rudderIntent: number;
  aimWorldX: number;
  aimWorldY: number;
  firingMain: boolean;
  firingTorpedo: boolean;
}

export interface ConnectedHuman {
  id: string;
  name: string;
  team: TeamId;
  ship: ShipEntity;
  input: PlayerInputState;
  stats: GameStats;
  prevPos: { x: number; y: number };
  spawnTime: number;
  gameOverSent: boolean;
  lastKillerName?: string;
  chatTimestamps: number[];
  lastOilRigsSig?: string;
  lastKillfeedSig?: string;
  lastCratesSig?: string;
  snapshotSeq?: number;
  send: (msg: ServerMessage) => void;
}

export const TARGET_FLEET_SIZE = 28;
export const SERVER_TICK_HZ = 20;
export const MAX_CHAT_HISTORY = 30;

export class RoomInstance {
  public readonly roomId: string;
  public readonly mode: GameMode;
  public islands: Island[];
  public oilRigs: OilRig[];
  public crates: Crate[];
  public bots: ShipEntity[];
  public projectiles: Projectile[] = [];
  public aircraft: Aircraft[] = [];
  public killfeed: KillfeedEntry[] = [];
  public chatHistory: ChatMessage[] = [];
  public blueKills: number = 0;
  public redKills: number = 0;
  public gameTime: number = 0;
  public lastHumanActivityAt: number = Date.now();

  public humans: Map<string, ConnectedHuman> = new Map();
  private tickTimer: ReturnType<typeof setInterval> | null = null;
  private botCounter: number = 100;

  constructor(roomId: string, mode: GameMode = 'team') {
    this.roomId = roomId;
    this.mode = mode;
    this.islands = generateWorldIslands().map(isl => ({
      ...isl,
      x: Math.round(isl.x),
      y: Math.round(isl.y),
      radius: Math.round(isl.radius),
      points: isl.points.map(pt => ({ x: Math.round(pt.x), y: Math.round(pt.y) })),
      foliage: isl.foliage?.map(f => ({
        x: Math.round(f.x),
        y: Math.round(f.y),
        r: Math.round(f.r),
        color: f.color,
      })),
    }));
    this.oilRigs = generateOilRigs();
    this.crates = generateInitialCrates(150);
    this.bots = populateInitialBots(TARGET_FLEET_SIZE, mode, 'blue');
    this.bots.forEach(b => {
      b.isHuman = false;
    });
  }

  public start(hz: number = SERVER_TICK_HZ): void {
    if (this.tickTimer) return;
    const dt = 1 / hz;
    this.tickTimer = setInterval(() => {
      // Save CPU quota when no human commanders are inside this room
      if (this.humans.size === 0) return;
      this.step(dt);
      this.broadcastSnapshots();
    }, Math.round(1000 / hz));
  }

  public stop(): void {
    if (this.tickTimer) {
      clearInterval(this.tickTimer);
      this.tickTimer = null;
    }
  }

  public get humanCount(): number {
    return this.humans.size;
  }

  private findSafeSpawnPos(team: TeamId): { x: number; y: number; heading: number } {
    let baseX = WORLD_SIZE * 0.5;
    let baseY = WORLD_SIZE * 0.5;
    // Face straight North (-PI/2) across all teams so pressing W forward sails straight ahead
    const heading = -Math.PI / 2;

    if (this.mode === 'team') {
      if (team === 'blue') {
        baseX = WORLD_SIZE * 0.28;
        baseY = WORLD_SIZE * 0.72;
      } else if (team === 'red') {
        baseX = WORLD_SIZE * 0.72;
        baseY = WORLD_SIZE * 0.28;
      }
    }

    const pos = findSafeWaterPosition(this.islands, this.oilRigs, baseX, baseY, 1600);
    return { x: pos.x, y: pos.y, heading };
  }

  private createHumanShip(playerId: string, name: string, team: TeamId): ShipEntity {
    const def = SHIP_CLASSES.patrol_boat;
    const spawn = this.findSafeSpawnPos(team);
    return {
      id: playerId,
      name,
      isPlayer: false,
      isHuman: true,
      isAi: false,
      team,
      classId: 'patrol_boat',
      x: spawn.x,
      y: spawn.y,
      heading: spawn.heading,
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
        angle: spawn.heading,
        targetAngle: spawn.heading,
        cooldownTimer: 0,
      })),
    };
  }

  public addPlayer(
    playerId: string,
    rawName: string,
    requestedTeam: TeamId,
    send: (msg: ServerMessage) => void
  ): ConnectedHuman {
    this.lastHumanActivityAt = Date.now();
    const name = sanitizeCallsign(rawName);
    let resolvedTeam: TeamId = 'none';
    if (this.mode === 'team') {
      resolvedTeam = requestedTeam === 'red' ? 'red' : 'blue';
    }

    const ship = this.createHumanShip(playerId, name, resolvedTeam);
    const human: ConnectedHuman = {
      id: playerId,
      name,
      team: resolvedTeam,
      ship,
      input: {
        seq: 0,
        throttle: 0,
        rudderIntent: 0,
        aimWorldX: ship.x + Math.cos(ship.heading) * 300,
        aimWorldY: ship.y + Math.sin(ship.heading) * 300,
        firingMain: false,
        firingTorpedo: false,
      },
      stats: {
        score: 0,
        kills: 0,
        damageDealt: 0,
        damageTaken: 0,
        cratesCollected: 0,
        oilRigsCaptured: 0,
        distanceTraveled: 0,
        timeSurvivedSeconds: 0,
        highestClass: SHIP_CLASSES.patrol_boat.name,
      },
      prevPos: { x: ship.x, y: ship.y },
      spawnTime: this.gameTime,
      gameOverSent: false,
      chatTimestamps: [],
      send,
    };

    this.humans.set(playerId, human);

    // Send initial joined payload
    send({
      type: 'joined',
      playerId,
      roomId: this.roomId,
      mode: this.mode,
      team: resolvedTeam,
      islands: this.islands,
      oilRigs: this.oilRigs,
      chatHistory: this.chatHistory,
    });

    // Announce arrival in chat
    this.pushChatMessage({
      id: `sys_${Date.now()}_${Math.random()}`,
      senderId: 'system',
      senderName: 'FLEET HQ',
      team: resolvedTeam,
      text: `${name} deployed to the battlefield.`,
      timestamp: Date.now(),
      isSystem: true,
    });

    return human;
  }

  public removePlayer(playerId: string): void {
    const existing = this.humans.get(playerId);
    if (!existing) return;
    this.humans.delete(playerId);
    this.lastHumanActivityAt = Date.now();

    this.pushChatMessage({
      id: `sys_${Date.now()}_${Math.random()}`,
      senderId: 'system',
      senderName: 'FLEET HQ',
      team: existing.team,
      text: `${existing.name} departed the ocean.`,
      timestamp: Date.now(),
      isSystem: true,
    });
  }

  public handleClientMessage(playerId: string, msg: ClientMessage): void {
    const human = this.humans.get(playerId);
    if (!human) return;
    this.lastHumanActivityAt = Date.now();

    switch (msg.type) {
      case 'ping': {
        human.send({
          type: 'pong',
          clientTime: msg.clientTime,
          serverTime: Date.now(),
        });
        break;
      }
      case 'input': {
        const clampedThrottle = Math.max(-1, Math.min(4, Math.round(msg.throttle))) as ThrottleSetting;
        const clampedRudder = Math.max(-1, Math.min(1, Number(msg.rudderIntent) || 0));
        const aimX = Number.isFinite(msg.aimWorldX) ? Math.max(0, Math.min(WORLD_SIZE, msg.aimWorldX)) : human.input.aimWorldX;
        const aimY = Number.isFinite(msg.aimWorldY) ? Math.max(0, Math.min(WORLD_SIZE, msg.aimWorldY)) : human.input.aimWorldY;
        human.input = {
          seq: msg.seq || 0,
          throttle: clampedThrottle,
          rudderIntent: clampedRudder,
          aimWorldX: aimX,
          aimWorldY: aimY,
          firingMain: !!msg.firingMain,
          firingTorpedo: !!msg.firingTorpedo,
        };
        if (canShipFire(human.ship)) {
          human.ship.throttle = clampedThrottle;
        }
        break;
      }
      case 'action': {
        this.handlePlayerAction(human, msg.action, msg.aimWorldX, msg.aimWorldY, msg.launcherIndex);
        break;
      }
      case 'upgrade_ship': {
        this.handleUpgradeShip(human, msg.classId);
        break;
      }
      case 'chat': {
        this.handleChatMessage(human, msg.text);
        break;
      }
      default:
        break;
    }
  }

  private handlePlayerAction(
    human: ConnectedHuman,
    action: ClientActionType,
    aimX?: number,
    aimY?: number,
    launcherIndex?: number
  ): void {
    const ship = human.ship;

    if (action === 'respawn') {
      const spawn = this.findSafeSpawnPos(human.team);
      const demoted = createDemotedRespawnShip(human.ship, spawn.x, spawn.y, spawn.heading);
      this.aircraft = this.aircraft.filter(a => a.carrierId !== demoted.id);
      human.ship = demoted;
      human.prevPos = { x: demoted.x, y: demoted.y };
      human.spawnTime = this.gameTime;
      human.gameOverSent = false;
      human.lastKillerName = undefined;
      human.stats.timeSurvivedSeconds = 0;
      human.stats.highestClass = SHIP_CLASSES[demoted.classId].name;
      return;
    }

    if (!canShipFire(ship)) return;
    const def = SHIP_CLASSES[ship.classId];

    if (action === 'toggle_dive' && def.canDive) {
      ship.isSubmerged = !ship.isSubmerged;
      this.emitSoundNear(ship.x, ship.y, 'dive');
    } else if (action === 'deploy_smoke' && def.hasSmoke && ship.smokeCooldown <= 0) {
      ship.smokeActive = true;
      ship.smokeDuration = 6.0;
      ship.smokeCooldown = 22.0;
      this.emitSoundNear(ship.x, ship.y, 'torpedo');
    } else if (action === 'launch_missiles' && shipHasMissiles(def)) {
      const isSubmerged = !!(ship.isSubmerged && (ship.diveDepth ?? 0) > 0.35);
      if (isSubmerged && !def.canLaunchMissilesSubmerged) return;
      if (def.missileCapacity && (ship.missileAmmo ?? def.missileCapacity) <= 0) return;

      const targetPos = {
        x: Number.isFinite(aimX) ? (aimX as number) : human.input.aimWorldX,
        y: Number.isFinite(aimY) ? (aimY as number) : human.input.aimWorldY,
      };
      let launched = false;
      def.turrets.forEach((turretDef, idx) => {
        if (turretDef.type === 'missile_cell') {
          if (launcherIndex !== undefined && idx !== launcherIndex) return;
          if (def.missileCapacity && (ship.missileAmmo ?? 0) <= 0) return;
          const state = ship.turretStates[idx];
          if (state && state.cooldownTimer <= 0) {
            state.cooldownTimer = turretDef.reloadTime;
            if (def.missileCapacity) {
              ship.missileAmmo = Math.max(0, (ship.missileAmmo ?? def.missileCapacity) - 1);
            }
            this.fireMissile(ship, turretDef, targetPos);
            launched = true;
          }
        }
      });
      if (launched) {
        ship.spawnProtectionTimer = 0;
        this.emitSoundNear(ship.x, ship.y, 'missile_launch');
      }
    } else if (action === 'fire_single_torp') {
      for (let idx = 0; idx < def.turrets.length; idx++) {
        const turretDef = def.turrets[idx];
        if (turretDef.type !== 'torpedo_tube') continue;
        const state = ship.turretStates[idx];
        if (state && state.cooldownTimer <= 0) {
          ship.spawnProtectionTimer = 0;
          this.fireTorpedo(ship, def, turretDef, state);
          break;
        }
      }
    } else if (action === 'launch_nuclear_torpedo') {
      for (let idx = 0; idx < def.turrets.length; idx++) {
        const turretDef = def.turrets[idx];
        if (turretDef.type !== 'nuclear_torpedo') continue;
        const state = ship.turretStates[idx];
        if (state && state.cooldownTimer <= 0) {
          ship.spawnProtectionTimer = 0;
          this.fireTorpedo(ship, def, turretDef, state);
          break;
        }
      }
    } else if (
      action === 'launch_decoy' &&
      def.hasDecoy &&
      (ship.decoyCooldown ?? 0) <= 0 &&
      (!def.decoyCapacity || (ship.decoyAmmo ?? def.decoyCapacity) > 0)
    ) {
      if (def.decoyCapacity) {
        ship.decoyAmmo = Math.max(0, (ship.decoyAmmo ?? def.decoyCapacity) - 1);
        ship.decoyCooldown = 1.5;
      } else {
        ship.decoyCooldown = 12.0;
      }
      const angle = ship.heading + Math.PI;
      const decoySpeed = 95;
      this.projectiles.push({
        id: `d_${Date.now()}_${Math.random()}`,
        ownerId: ship.id,
        isPlayerOwned: true,
        team: ship.team,
        type: 'decoy',
        x: ship.x + Math.cos(angle) * (def.length * 0.4),
        y: ship.y + Math.sin(angle) * (def.length * 0.4),
        vx: Math.cos(angle) * decoySpeed,
        vy: Math.sin(angle) * decoySpeed,
        heading: angle,
        speed: decoySpeed,
        damage: 0,
        rangeRemaining: 9000,
        caliber: 300,
        attractRadius: DECOY_ATTRACT_RANGE,
        age: 0,
        maxAge: 9.0,
      });
      this.emitSoundNear(ship.x, ship.y, 'decoy');
    } else if (action === 'select_target' && def.airWing) {
      const tx = Number.isFinite(aimX) ? (aimX as number) : human.input.aimWorldX;
      const ty = Number.isFinite(aimY) ? (aimY as number) : human.input.aimWorldY;
      const allShips = this.getAllShips();
      let best: ShipEntity | null = null;
      let bestDist = 360;
      for (const s of allShips) {
        if (s.id === ship.id || !canShipFire(s)) continue;
        if (isFriendlyTarget(ship.team, s.team, this.mode)) continue;
        const d = dist(tx, ty, s.x, s.y);
        if (d < bestDist) {
          bestDist = d;
          best = s;
        }
      }
      const nextTargetId = best && ship.manualTargetId === best.id ? undefined : best?.id;
      applyManualCarrierTarget(ship, nextTargetId, this.aircraft);
    }
  }

  public handleUpgradeShip(human: ConnectedHuman, targetClassId: ShipClassId): boolean {
    const ship = human.ship;
    if (!canShipFire(ship)) return false;

    const currentDef = SHIP_CLASSES[ship.classId];
    const targetDef = SHIP_CLASSES[targetClassId];
    if (!currentDef || !targetDef) return false;

    // Server-authoritative validation: class must be in upgradeOptions and XP threshold met
    if (!currentDef.upgradeOptions.includes(targetClassId)) return false;
    if (ship.xp < targetDef.unlockedAtXp) return false;

    this.aircraft = this.aircraft.filter(a => a.carrierId !== ship.id);
    ship.classId = targetClassId;
    ship.maxHp = targetDef.maxHp;
    ship.hp = targetDef.maxHp;
    ship.level = targetDef.tier;
    ship.isSubmerged = targetDef.canDive ? ship.isSubmerged : false;
    ship.missileAmmo = targetDef.missileCapacity;
    ship.missileReloadTimer = 0;
    ship.decoyCooldown = 0;
    ship.decoyAmmo = targetDef.decoyCapacity;
    ship.decoyReloadTimer = 0;
    ship.manualTargetId = undefined;
    ship.turretStates = targetDef.turrets.map(() => ({
      angle: ship.heading,
      targetAngle: ship.heading,
      cooldownTimer: 0,
    }));
    human.stats.highestClass = targetDef.name;
    human.send({ type: 'event', event: 'level_up' });
    return true;
  }

  public handleChatMessage(human: ConnectedHuman, rawText: string): boolean {
    const clean = sanitizeChatText(rawText);
    if (!clean) return false;

    // Per-connection burst rate limit: max 5 messages per 6 seconds
    const now = Date.now();
    human.chatTimestamps = human.chatTimestamps.filter(ts => now - ts < 6000);
    if (human.chatTimestamps.length >= 5) {
      human.send({ type: 'error', message: 'Comms rate limit exceeded. Wait a moment.' });
      return false;
    }
    human.chatTimestamps.push(now);

    this.pushChatMessage({
      id: `chat_${now}_${Math.random()}`,
      senderId: human.id,
      senderName: human.name,
      team: human.team,
      text: clean,
      timestamp: now,
    });
    return true;
  }

  private pushChatMessage(msg: ChatMessage): void {
    this.chatHistory = [...this.chatHistory, msg].slice(-MAX_CHAT_HISTORY);
    for (const human of this.humans.values()) {
      human.send({ type: 'chat', message: msg });
    }
  }

  private getAllShips(): ShipEntity[] {
    const list: ShipEntity[] = [];
    for (const h of this.humans.values()) {
      list.push(h.ship);
    }
    for (const b of this.bots) {
      list.push(b);
    }
    return list;
  }

  public step(rawDt: number): void {
    const dt = Math.min(rawDt, 0.08);
    this.gameTime += dt;

    // 1. Update every human commander's ship
    for (const human of this.humans.values()) {
      const ship = human.ship;
      const def = SHIP_CLASSES[ship.classId];

      if ((ship.spawnProtectionTimer ?? 0) > 0) {
        ship.spawnProtectionTimer = Math.max(0, (ship.spawnProtectionTimer ?? 0) - dt);
        if (human.input.firingMain || human.input.firingTorpedo) {
          ship.spawnProtectionTimer = 0;
        }
      }

      if (canShipFire(ship)) {
        human.stats.timeSurvivedSeconds = Math.floor(this.gameTime - human.spawnTime);
        tickShipSpecialMagazines(ship, def, dt);

        // Rudder smoothing using shared physics helper
        updateShipRudder(ship, def, human.input.rudderIntent, dt);

        // Turret rotation toward client aim point
        def.turrets.forEach((turretDef, idx) => {
          const state = ship.turretStates[idx];
          if (!state) return;

          const cos = Math.cos(ship.heading);
          const sin = Math.sin(ship.heading);
          const worldTurretX = ship.x + cos * turretDef.xOffset - sin * turretDef.yOffset;
          const worldTurretY = ship.y + sin * turretDef.xOffset + cos * turretDef.yOffset;

          const angleToMouse = Math.atan2(
            human.input.aimWorldY - worldTurretY,
            human.input.aimWorldX - worldTurretX
          );
          const diff = angleDiff(state.angle, angleToMouse);
          const maxTurn = turretDef.rotationSpeed * dt;
          if (Math.abs(diff) < maxTurn) {
            state.angle = angleToMouse;
          } else {
            state.angle = normalizeAngle(state.angle + Math.sign(diff) * maxTurn);
          }
          if (state.cooldownTimer > 0) {
            state.cooldownTimer = Math.max(0, state.cooldownTimer - dt);
          }
        });

        // Main Battery firing
        if (human.input.firingMain) {
          def.turrets.forEach((turretDef, idx) => {
            if (turretDef.type !== 'main_battery' && turretDef.type !== 'ciws') return;
            const state = ship.turretStates[idx];
            if (state && state.cooldownTimer <= 0) {
              this.fireTurret(ship, turretDef, state);
            }
          });
        }

        // Torpedo firing
        if (human.input.firingTorpedo) {
          def.turrets.forEach((turretDef, idx) => {
            if (turretDef.type !== 'torpedo_tube') return;
            const state = ship.turretStates[idx];
            if (state && state.cooldownTimer <= 0) {
              this.fireTorpedo(ship, def, turretDef, state);
            }
          });
        }

        // Smoke cooldowns
        if (ship.smokeCooldown > 0) ship.smokeCooldown = Math.max(0, ship.smokeCooldown - dt);
        if (ship.smokeDuration > 0) {
          ship.smokeDuration = Math.max(0, ship.smokeDuration - dt);
          if (ship.smokeDuration <= 0) ship.smokeActive = false;
        } else {
          ship.smokeActive = false;
        }
      }

      updateShipKinematics(ship, def, dt);
      resolveObstacleCollisions(ship, def, this.islands, this.oilRigs);

      // Track distance traveled while alive
      if (!ship.sinkProgress || ship.sinkProgress === 0) {
        human.stats.distanceTraveled += dist(ship.x, ship.y, human.prevPos.x, human.prevPos.y);
        human.prevPos = { x: ship.x, y: ship.y };
      }

      // Check game over completion
      if (ship.sinkProgress && ship.sinkProgress >= 1 && !human.gameOverSent) {
        human.gameOverSent = true;
        human.send({
          type: 'game_over',
          stats: { ...human.stats },
          killedBy: human.lastKillerName,
        });
      }
    }

    // 2. Update AI Bots (start Tier 1, advance tiers with XP, demote -1 tier on sink)
    const allShips = this.getAllShips();
    for (let i = this.bots.length - 1; i >= 0; i--) {
      const bot = this.bots[i];
      const botDef = SHIP_CLASSES[bot.classId];

      if (canShipFire(bot)) {
        tickShipSpecialMagazines(bot, botDef, dt);
      }
      updateAiShipBehavior(
        bot,
        botDef,
        allShips,
        this.projectiles,
        this.islands,
        this.oilRigs,
        this.crates,
        dt,
        this.mode
      );
      updateShipKinematics(bot, botDef, dt);
      resolveObstacleCollisions(bot, botDef, this.islands, this.oilRigs);
      this.updateBotFiring(bot, botDef, allShips, dt);

      if (bot.hp <= 0 && (!bot.sinkProgress || bot.sinkProgress === 0)) {
        bot.sinkProgress = 0.01;
        this.spawnSalvageOnSink(bot);
      }

      if (bot.sinkProgress && bot.sinkProgress >= 1) {
        const safe = findSafeWaterPosition(this.islands, this.oilRigs, WORLD_SIZE * 0.5, WORLD_SIZE * 0.5, 9500);
        const demoted = createDemotedRespawnShip(bot, safe.x, safe.y, Math.random() * Math.PI * 2);
        demoted.isHuman = false;
        this.bots[i] = demoted;
      }
    }

    // Balance bot population cleanly at Tier 1 based on human count
    const desiredBots = Math.max(6, TARGET_FLEET_SIZE - this.humans.size);
    if (this.bots.length < desiredBots && Math.random() < 0.15) {
      this.botCounter++;
      let botTeam: TeamId = 'none';
      if (this.mode === 'team') {
        const blueCount = this.bots.filter(b => b.team === 'blue').length +
          Array.from(this.humans.values()).filter(h => h.team === 'blue').length;
        const redCount = this.bots.filter(b => b.team === 'red').length +
          Array.from(this.humans.values()).filter(h => h.team === 'red').length;
        botTeam = blueCount <= redCount ? 'blue' : 'red';
      }
      const newBot = createAiShip(`bot_${Date.now()}_${this.botCounter}`, `Warship ${this.botCounter}`, 'patrol_boat', botTeam);
      const pos = findSafeWaterPosition(this.islands, this.oilRigs, WORLD_SIZE * 0.5, WORLD_SIZE * 0.5, 9500);
      newBot.x = pos.x;
      newBot.y = pos.y;
      newBot.isHuman = false;
      this.bots.push(newBot);
    }

    // 2.5 Solid Ship-to-Ship Collisions
    const activeFleet = this.getAllShips();
    const colEvents = resolveShipCollisions(activeFleet, SHIP_CLASSES, this.mode);
    for (const ev of colEvents) {
      const defA = SHIP_CLASSES[ev.shipA.classId];
      const defB = SHIP_CLASSES[ev.shipB.classId];
      if (defA) resolveObstacleCollisions(ev.shipA, defA, this.islands, this.oilRigs);
      if (defB) resolveObstacleCollisions(ev.shipB, defB, this.islands, this.oilRigs);
      if (ev.friendly) continue;

      const applyDmg = (victim: ShipEntity, attacker: ShipEntity, dmg: number) => {
        if (dmg <= 0) return;
        if (victim.isHuman && victim.spawnProtectionTimer && victim.spawnProtectionTimer > 0) return;
        victim.hp = Math.max(0, victim.hp - dmg);
        const vHuman = this.humans.get(victim.id);
        const aHuman = this.humans.get(attacker.id);
        if (vHuman) vHuman.stats.damageTaken += dmg;
        if (aHuman) {
          aHuman.stats.damageDealt += dmg;
          aHuman.stats.score += Math.round(dmg * 0.6);
          aHuman.ship.score = aHuman.stats.score;
          aHuman.ship.xp += Math.round(dmg * 0.35);
        } else if (attacker.isAi) {
          attacker.xp += Math.round(dmg * 0.35);
          maybeUpgradeBotShip(attacker, SHIP_CLASSES);
        }
        if (victim.hp <= 0 && (!victim.sinkProgress || victim.sinkProgress === 0)) {
          this.handleShipSunk(victim, attacker.id, attacker.team, 'Hull Ramming');
        }
      };
      applyDmg(ev.shipA, ev.shipB, ev.damageToA);
      applyDmg(ev.shipB, ev.shipA, ev.damageToB);
      if (ev.damageToA > 0 || ev.damageToB > 0) {
        this.emitSoundNear(ev.contactX, ev.contactY, 'explosion');
      }
    }

    // 3. Carrier Air Wings, AA Defenses, Projectiles, Oil Rigs, Crates
    const soundCb = (s: SimSoundTrigger) => this.emitSoundNear(s.x, s.y, s.event as ServerSoundEvent, s.caliber);
    stepCarrierAirWings(activeFleet, this.aircraft, this.projectiles, this.mode, dt, soundCb);
    stepAntiAirDefenses(activeFleet, this.aircraft, this.projectiles, this.mode, dt, soundCb);
    this.updateProjectiles(dt, activeFleet, soundCb);
    this.updateOilRigs(dt);
    this.checkCrateCollisions();

    if (this.crates.length < 130 && Math.random() < 0.15) {
      this.crates.push(...generateInitialCrates(12));
    }

    const now = Date.now();
    this.killfeed = this.killfeed.filter(k => now - k.timestamp < 7000).slice(0, 8);
  }

  private fireTurret(
    ship: ShipEntity,
    turretDef: ShipClassDef['turrets'][0],
    state: ShipEntity['turretStates'][0]
  ): void {
    if (!canShipFire(ship)) return;
    state.cooldownTimer = turretDef.reloadTime;

    const cos = Math.cos(ship.heading);
    const sin = Math.sin(ship.heading);
    const worldTurretX = ship.x + cos * turretDef.xOffset - sin * turretDef.yOffset;
    const worldTurretY = ship.y + sin * turretDef.xOffset + cos * turretDef.yOffset;

    for (let b = 0; b < turretDef.barrels; b++) {
      const spread = (Math.random() - 0.5) * turretDef.inaccuracyRad;
      const angle = state.angle + spread;
      const speed = turretDef.projectileSpeed;

      this.projectiles.push({
        id: `p_${Date.now()}_${Math.random()}`,
        ownerId: ship.id,
        isPlayerOwned: !!ship.isHuman,
        team: ship.team,
        type: 'shell',
        x: worldTurretX + Math.cos(angle) * 15,
        y: worldTurretY + Math.sin(angle) * 15,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        heading: angle,
        speed,
        damage: turretDef.damage,
        rangeRemaining: turretDef.range,
        caliber: turretDef.caliberMm,
        age: 0,
        maxAge: turretDef.range / speed,
      });
    }

    if (ship.isHuman) {
      this.emitSoundNear(
        ship.x,
        ship.y,
        turretDef.caliberMm <= 30 ? 'ciws' : 'cannon',
        turretDef.caliberMm
      );
    }
  }

  private fireTorpedo(
    ship: ShipEntity,
    shipDef: ShipClassDef,
    turretDef: ShipClassDef['turrets'][0],
    state: ShipEntity['turretStates'][0]
  ): void {
    if (!canShipFire(ship)) return;
    state.cooldownTimer = turretDef.reloadTime;
    const angle = state.angle;
    const speed = turretDef.projectileSpeed;
    const cos = Math.cos(ship.heading);
    const sin = Math.sin(ship.heading);
    const worldTurretX = ship.x + cos * turretDef.xOffset - sin * turretDef.yOffset;
    const worldTurretY = ship.y + sin * turretDef.xOffset + cos * turretDef.yOffset;
    const isNuclear = turretDef.type === 'nuclear_torpedo';

    this.projectiles.push({
      id: `t_${Date.now()}_${Math.random()}`,
      ownerId: ship.id,
      isPlayerOwned: !!ship.isHuman,
      team: ship.team,
      type: 'torpedo',
      x: worldTurretX + Math.cos(angle) * 12,
      y: worldTurretY + Math.sin(angle) * 12,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      heading: angle,
      speed,
      damage: turretDef.damage,
      rangeRemaining: turretDef.range,
      caliber: turretDef.caliberMm,
      isHoming: isNuclear || shipDef.id === 'ohio_sub' || shipDef.id === 'rf_belgorod' || shipDef.tier >= 5,
      isNuclear,
      age: 0,
      maxAge: turretDef.range / speed,
    });

    if (ship.isHuman) {
      this.emitSoundNear(ship.x, ship.y, 'torpedo');
    }
  }

  private fireMissile(
    ship: ShipEntity,
    turretDef: ShipClassDef['turrets'][0],
    targetPos: { x: number; y: number }
  ): void {
    if (!canShipFire(ship)) return;
    const angle = Math.atan2(targetPos.y - ship.y, targetPos.x - ship.x);
    const speed = turretDef.projectileSpeed;
    const barrels = turretDef.barrels || 1;

    const missileMaxHp = getMissileMaxHpForTier(SHIP_CLASSES[ship.classId]?.tier ?? 5);

    for (let b = 0; b < barrels; b++) {
      const spread = (b - (barrels - 1) / 2) * 0.08 + (Math.random() - 0.5) * 0.02;
      const launchAngle = angle + spread;
      const cos = Math.cos(ship.heading);
      const sin = Math.sin(ship.heading);
      const cellX = ship.x + cos * turretDef.xOffset - sin * turretDef.yOffset;
      const cellY = ship.y + sin * turretDef.xOffset + cos * turretDef.yOffset;

      this.projectiles.push({
        id: `m_${Date.now()}_${b}_${Math.random()}`,
        ownerId: ship.id,
        isPlayerOwned: !!ship.isHuman,
        team: ship.team,
        type: 'missile',
        x: cellX,
        y: cellY,
        vx: Math.cos(launchAngle) * speed,
        vy: Math.sin(launchAngle) * speed,
        heading: launchAngle,
        speed,
        damage: turretDef.damage,
        rangeRemaining: turretDef.range,
        caliber: turretDef.caliberMm,
        hp: missileMaxHp,
        maxHp: missileMaxHp,
        age: 0,
        maxAge: turretDef.range / speed,
      });
    }
  }

  private updateBotFiring(
    bot: ShipEntity,
    botDef: ShipClassDef,
    allShips: ShipEntity[],
    dt: number
  ): void {
    if (!canShipFire(bot)) return;

    botDef.turrets.forEach((_, idx) => {
      const state = bot.turretStates[idx];
      if (state && state.cooldownTimer > 0) {
        state.cooldownTimer = Math.max(0, state.cooldownTimer - dt);
      }
    });

    if (botDef.hasDecoy && (bot.decoyCooldown ?? 0) <= 0 && (!botDef.decoyCapacity || (bot.decoyAmmo ?? botDef.decoyCapacity) > 0)) {
      const threat = this.projectiles.find(
        p => p.type === 'torpedo' && p.ownerId !== bot.id && !isFriendlyTarget(bot.team, p.team, this.mode) && dist(bot.x, bot.y, p.x, p.y) < 750
      );
      if (threat) {
        if (botDef.decoyCapacity) {
          bot.decoyAmmo = Math.max(0, (bot.decoyAmmo ?? botDef.decoyCapacity) - 1);
          bot.decoyCooldown = 2.5;
        } else {
          bot.decoyCooldown = 14.0;
        }
        const backAngle = bot.heading + Math.PI;
        this.projectiles.push({
          id: `db_${Date.now()}_${Math.random()}`,
          ownerId: bot.id,
          isPlayerOwned: false,
          team: bot.team,
          type: 'decoy',
          x: bot.x + Math.cos(backAngle) * (botDef.length * 0.4),
          y: bot.y + Math.sin(backAngle) * (botDef.length * 0.4),
          vx: Math.cos(backAngle) * 90,
          vy: Math.sin(backAngle) * 90,
          heading: backAngle,
          speed: 90,
          damage: 0,
          rangeRemaining: 9000,
          caliber: 300,
          attractRadius: DECOY_ATTRACT_RANGE,
          age: 0,
          maxAge: 9.0,
        });
      }
    }

    if (!bot.aiTargetId) return;
    const target = allShips.find(s => s.id === bot.aiTargetId);
    if (!target || (target.sinkProgress && target.sinkProgress > 0)) return;

    const d = dist(bot.x, bot.y, target.x, target.y);

    botDef.turrets.forEach((turretDef, idx) => {
      const state = bot.turretStates[idx];
      if (!state) return;

      const lead = computeLeadTargetPos(bot.x, bot.y, target, turretDef.projectileSpeed);
      state.angle = Math.atan2(lead.y - bot.y, lead.x - bot.x);

      if (state.cooldownTimer <= 0 && d <= turretDef.range) {
        if (turretDef.type === 'main_battery' || turretDef.type === 'ciws') {
          this.fireTurret(bot, turretDef, state);
        } else if (turretDef.type === 'torpedo_tube' && d < 1400) {
          this.fireTorpedo(bot, botDef, turretDef, state);
        } else if (turretDef.type === 'nuclear_torpedo' && d < 2400) {
          this.fireTorpedo(bot, botDef, turretDef, state);
        } else if (turretDef.type === 'missile_cell' && d < 2000 && Math.random() < 0.65) {
          const submerged = !!(bot.isSubmerged && (bot.diveDepth ?? 0) > 0.35);
          if (submerged && !botDef.canLaunchMissilesSubmerged) return;
          if (botDef.missileCapacity && (bot.missileAmmo ?? 0) <= 0) return;
          state.cooldownTimer = turretDef.reloadTime;
          if (botDef.missileCapacity) {
            bot.missileAmmo = Math.max(0, (bot.missileAmmo ?? botDef.missileCapacity) - 1);
          }
          this.fireMissile(bot, turretDef, lead);
        }
      }
    });
  }

  private updateProjectiles(
    dt: number,
    allShips: ShipEntity[],
    onSound?: (s: SimSoundTrigger) => void
  ): void {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      if (!p) continue;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rangeRemaining -= p.speed * dt;
      p.age += dt;

      if (stepSpecialProjectileMechanics(p, allShips, this.aircraft, this.projectiles, this.mode, dt, onSound)) {
        const attackerHuman = this.humans.get(p.ownerId);
        if (attackerHuman) {
          attackerHuman.stats.score += 180;
          attackerHuman.ship.score = attackerHuman.stats.score;
          attackerHuman.ship.xp += 80;
        }
        const idx = this.projectiles.indexOf(p);
        if (idx >= 0) this.projectiles.splice(idx, 1);
        continue;
      }

      // Active missile homing (cruise & air micro-missiles)
      if (p.type === 'missile' || p.type === 'air_missile') {
        let bestTarget: ShipEntity | null = null;
        let bestDist = 1800;
        for (const s of allShips) {
          if (s.id === p.ownerId || (s.sinkProgress && s.sinkProgress > 0)) continue;
          if (isFriendlyTarget(p.team, s.team, this.mode)) continue;
          const d = dist(p.x, p.y, s.x, s.y);
          if (d < bestDist) {
            const angleToShip = Math.atan2(s.y - p.y, s.x - p.x);
            if (Math.abs(angleDiff(p.heading, angleToShip)) < Math.PI * 0.48) {
              bestDist = d;
              bestTarget = s;
            }
          }
        }
        if (bestTarget) {
          const targetAngle = Math.atan2(bestTarget.y - p.y, bestTarget.x - p.x);
          const diff = angleDiff(p.heading, targetAngle);
          const maxTurn = 3.2 * dt;
          p.heading = normalizeAngle(p.heading + Math.max(-maxTurn, Math.min(maxTurn, diff)));
          p.vx = Math.cos(p.heading) * p.speed;
          p.vy = Math.sin(p.heading) * p.speed;
        }
      }

      // Island collision (decoy & AA SAMs skip island collision)
      let hitIsland = false;
      if (p.type !== 'decoy' && p.type !== 'aa_missile') {
        for (const isl of this.islands) {
          if (dist(p.x, p.y, isl.x, isl.y) < isl.radius) {
            hitIsland = true;
            break;
          }
        }
      }
      if (hitIsland || p.rangeRemaining <= 0 || p.age >= p.maxAge) {
        if (hitIsland && (p.type === 'missile' || p.type === 'air_missile')) {
          this.emitSoundNear(p.x, p.y, 'missile_hit');
        }
        const curIdx = this.projectiles.indexOf(p);
        if (curIdx >= 0) this.projectiles.splice(curIdx, 1);
        continue;
      }

      if (p.type === 'decoy' || p.type === 'aa_missile') {
        continue;
      }

      // Ship collision
      for (const ship of allShips) {
        if (ship.id === p.ownerId || (ship.sinkProgress && ship.sinkProgress > 0)) continue;
        if (isFriendlyTarget(p.team, ship.team, this.mode)) continue;
        const shipDef = SHIP_CLASSES[ship.classId];

        if (pointInsideShip(p.x, p.y, ship, shipDef)) {
          const isSubmerged = !!(ship.isSubmerged && (ship.diveDepth ?? 0) > 0.4);
          const finalDamage = calculateHitDamage(p.damage, p.type, shipDef.armor, isSubmerged);

          if (finalDamage > 0) {
            if (ship.isHuman && ship.spawnProtectionTimer && ship.spawnProtectionTimer > 0) {
              const spIdx = this.projectiles.indexOf(p);
              if (spIdx >= 0) this.projectiles.splice(spIdx, 1);
              break;
            }

            const isAnyMissile = p.type === 'missile' || p.type === 'air_missile';
            const isAirMsl = p.type === 'air_missile';
            const isNukeTorp = p.type === 'torpedo' && !!p.isNuclear;

            ship.hp = Math.max(0, ship.hp - finalDamage);
            this.emitSoundNear(p.x, p.y, isNukeTorp ? 'nuclear_hit' : isAnyMissile ? 'missile_hit' : 'explosion');

            const attackerHuman = this.humans.get(p.ownerId);
            const victimHuman = this.humans.get(ship.id);
            if (victimHuman) {
              victimHuman.stats.damageTaken += finalDamage;
            }
            if (attackerHuman) {
              attackerHuman.stats.damageDealt += finalDamage;
              attackerHuman.stats.score += Math.round(finalDamage * 0.8);
              attackerHuman.ship.score = attackerHuman.stats.score;
              attackerHuman.ship.xp += Math.round(finalDamage * 0.4);
            } else {
              const ownerBot = this.bots.find(b => b.id === p.ownerId);
              if (ownerBot) {
                ownerBot.xp += Math.round(finalDamage * 0.4);
                maybeUpgradeBotShip(ownerBot, SHIP_CLASSES);
              }
            }

            // Missile / Nuclear Torpedo AoE splash damage
            if (isAnyMissile || isNukeTorp) {
              const splashRadius = isNukeTorp ? 260 : isAirMsl ? 70 : 150;
              const splashBase = p.damage * (isNukeTorp ? 0.65 : isAirMsl ? 0.35 : 0.45);
              for (const otherShip of allShips) {
                if (otherShip.id === p.ownerId || otherShip.id === ship.id) continue;
                if (otherShip.sinkProgress && otherShip.sinkProgress > 0) continue;
                if (isFriendlyTarget(p.team, otherShip.team, this.mode)) continue;
                const d = dist(p.x, p.y, otherShip.x, otherShip.y);
                if (d < splashRadius) {
                  const splashDmg = calculateSplashDamage(d, splashRadius, splashBase);
                  if (splashDmg > 0) {
                    if (otherShip.isHuman && otherShip.spawnProtectionTimer && otherShip.spawnProtectionTimer > 0) {
                      continue;
                    }
                    otherShip.hp = Math.max(0, otherShip.hp - splashDmg);
                    const otherHuman = this.humans.get(otherShip.id);
                    if (otherHuman) otherHuman.stats.damageTaken += splashDmg;
                    if (attackerHuman) {
                      attackerHuman.stats.damageDealt += splashDmg;
                      attackerHuman.stats.score += Math.round(splashDmg * 0.5);
                      attackerHuman.ship.score = attackerHuman.stats.score;
                    }
                    if (otherShip.hp <= 0 && (!otherShip.sinkProgress || otherShip.sinkProgress === 0)) {
                      this.handleShipSunk(
                        otherShip,
                        p.ownerId,
                        p.team,
                        isNukeTorp
                          ? 'Nuclear Torpedo Shockwave'
                          : isAirMsl
                          ? 'Air Missile Splash'
                          : 'Cruise Missile Splash'
                      );
                    }
                  }
                }
              }
            }

            if (ship.hp <= 0 && (!ship.sinkProgress || ship.sinkProgress === 0)) {
              const weaponName = isNukeTorp
                ? 'Nuclear Poseidon Torpedo'
                : p.type === 'torpedo'
                ? '533mm Torpedo'
                : isAirMsl
                ? 'Air Micro-Missile'
                : p.type === 'missile'
                ? 'Cruise Missile'
                : `${p.caliber}mm Salvo`;
              this.handleShipSunk(ship, p.ownerId, p.team, weaponName);
            }
          }

          const hitIdx = this.projectiles.indexOf(p);
          if (hitIdx >= 0) this.projectiles.splice(hitIdx, 1);
          break;
        }
      }
    }
  }

  private handleShipSunk(
    victim: ShipEntity,
    killerId: string,
    killerTeam: TeamId,
    weapon: string
  ): void {
    victim.sinkProgress = 0.01;
    victim.sunkTime = this.gameTime;

    if (this.mode === 'team') {
      if (killerTeam === 'blue') this.blueKills++;
      else if (killerTeam === 'red') this.redKills++;
    }

    const attackerHuman = this.humans.get(killerId);
    const attackerShip = attackerHuman?.ship || this.bots.find(b => b.id === killerId);
    const killerName = attackerShip?.name || 'Warship';

    const victimHuman = this.humans.get(victim.id);
    if (victimHuman) {
      victimHuman.lastKillerName = killerName;
    }

    if (attackerHuman) {
      attackerHuman.stats.kills++;
      attackerHuman.stats.score += 1500;
      attackerHuman.ship.kills++;
      attackerHuman.ship.score = attackerHuman.stats.score;
      attackerHuman.ship.xp += XP_PER_KILL;
      attackerHuman.send({ type: 'event', event: 'level_up' });
    } else if (attackerShip && attackerShip.isAi) {
      attackerShip.kills++;
      attackerShip.xp += XP_PER_KILL;
      maybeUpgradeBotShip(attackerShip, SHIP_CLASSES);
    }

    if (victim.isAi) {
      this.spawnSalvageOnSink(victim);
    }

    this.emitSoundNear(victim.x, victim.y, 'sink');

    this.killfeed.unshift({
      id: `kill_${Date.now()}_${Math.random()}`,
      killerName,
      victimName: victim.name,
      weapon,
      timestamp: Date.now(),
      isPlayerInvolved: !!(attackerHuman || victimHuman),
    });
  }

  private updateOilRigs(dt: number): void {
    for (const rig of this.oilRigs) {
      for (const human of this.humans.values()) {
        const ship = human.ship;
        if (!canShipFire(ship)) continue;
        const d = dist(ship.x, ship.y, rig.x, rig.y);
        if (d < rig.radius * 2.2) {
          if (rig.controllerId !== ship.id) {
            rig.captureProgress = Math.min(100, rig.captureProgress + dt * 25);
            if (rig.captureProgress >= 100) {
              rig.controllerId = ship.id;
              rig.controllerName = ship.name;
              human.stats.oilRigsCaptured++;
              human.stats.score += 1000;
              ship.score = human.stats.score;
              ship.xp += 300;
              human.send({ type: 'event', event: 'level_up' });
            }
          } else {
            ship.xp += dt * 15;
            ship.hp = Math.min(ship.maxHp, ship.hp + dt * 20);
          }
        }
      }
    }
  }

  private checkCrateCollisions(): void {
    for (let i = this.crates.length - 1; i >= 0; i--) {
      const c = this.crates[i];
      let collected = false;

      for (const human of this.humans.values()) {
        const ship = human.ship;
        if (!canShipFire(ship)) continue;
        const def = SHIP_CLASSES[ship.classId];
        if (dist(ship.x, ship.y, c.x, c.y) < def.length * 0.4 + c.radius) {
          collected = true;
          human.stats.cratesCollected++;
          human.stats.score += c.xpValue * 2;
          ship.score = human.stats.score;
          ship.xp += c.xpValue;
          if (c.hpValue > 0) {
            ship.hp = Math.min(ship.maxHp, ship.hp + c.hpValue);
          }
          human.send({ type: 'event', event: 'pickup' });
          break;
        }
      }

      if (!collected) {
        for (const bot of this.bots) {
          if (!canShipFire(bot)) continue;
          const bDef = SHIP_CLASSES[bot.classId];
          if (dist(bot.x, bot.y, c.x, c.y) < bDef.length * 0.4 + c.radius) {
            collected = true;
            bot.xp += c.xpValue;
            bot.score += c.xpValue * 2;
            if (c.hpValue > 0) {
              bot.hp = Math.min(bot.maxHp, bot.hp + c.hpValue);
            }
            maybeUpgradeBotShip(bot, SHIP_CLASSES);
            break;
          }
        }
      }

      if (collected) {
        this.crates.splice(i, 1);
      }
    }
  }

  private spawnSalvageOnSink(ship: ShipEntity): void {
    const salvageCount = 3 + Math.floor(Math.random() * 3);
    for (let s = 0; s < salvageCount; s++) {
      this.crates.push({
        id: `salvage_${Date.now()}_${s}_${Math.random()}`,
        x: ship.x + (Math.random() - 0.5) * 120,
        y: ship.y + (Math.random() - 0.5) * 120,
        type: Math.random() < 0.4 ? 'gold_chest' : 'salvage',
        xpValue: 180,
        hpValue: 50,
        radius: 16,
        bobPhase: Math.random() * Math.PI * 2,
      });
    }
  }

  private emitSoundNear(x: number, y: number, event: ServerSoundEvent, caliber?: number): void {
    for (const human of this.humans.values()) {
      if (dist(human.ship.x, human.ship.y, x, y) <= 2400) {
        human.send({ type: 'event', event, x, y, caliber });
      }
    }
  }

  public broadcastSnapshots(): void {
    if (this.humans.size === 0) return;

    const allShips = this.getAllShips();
    const now = Date.now();
    const oilRigsSig = this.oilRigs
      .map(r => `${r.id}:${r.controllerId ?? ''}:${Math.round(r.captureProgress)}`)
      .join('|');
    const killfeedSig = `${this.killfeed.length}:${this.killfeed[0]?.id ?? ''}`;

    for (const human of this.humans.values()) {
      human.snapshotSeq = (human.snapshotSeq ?? 0) + 1;
      const hx = human.ship.x;
      const hy = human.ship.y;
      const currentDef = SHIP_CLASSES[human.ship.classId];
      const eligible = getTierUpgradeChoices(currentDef, human.ship.xp, SHIP_CLASSES)
        .filter(u => human.ship.xp >= u.unlockedAtXp)
        .map(u => u.id);

      // Filter crates within 2100m and round positions to trim JSON payload
      const nearbyCrates: Crate[] = [];
      let cratesSigParts = '';
      for (const c of this.crates) {
        if (dist(hx, hy, c.x, c.y) <= 2100) {
          nearbyCrates.push({
            ...c,
            x: roundCoord(c.x),
            y: roundCoord(c.y),
            bobPhase: roundAngle(c.bobPhase),
          });
          cratesSigParts += c.id + ',';
        }
      }
      const includeCrates =
        human.lastCratesSig !== cratesSigParts || human.snapshotSeq % 20 === 1;
      if (includeCrates) human.lastCratesSig = cratesSigParts;

      // Filter projectiles within 3400m (well outside viewport & 2500m radar) and round floats
      const nearbyProjectiles: Projectile[] = [];
      for (const p of this.projectiles) {
        if (dist(hx, hy, p.x, p.y) <= 3400) {
          nearbyProjectiles.push({
            id: p.id,
            ownerId: p.ownerId,
            isPlayerOwned: p.isPlayerOwned,
            team: p.team,
            type: p.type,
            x: roundCoord(p.x),
            y: roundCoord(p.y),
            vx: roundCoord(p.vx),
            vy: roundCoord(p.vy),
            heading: roundAngle(p.heading),
            speed: roundCoord(p.speed),
            damage: p.damage,
            rangeRemaining: Math.round(p.rangeRemaining),
            caliber: p.caliber,
            ...(p.targetDepth !== undefined ? { targetDepth: p.targetDepth } : {}),
            ...(p.homingTargetId ? { homingTargetId: p.homingTargetId } : {}),
            ...(p.homingKind ? { homingKind: p.homingKind } : {}),
            ...(p.isHoming ? { isHoming: true } : {}),
            ...(p.isAa ? { isAa: true } : {}),
            ...(p.isNuclear ? { isNuclear: true } : {}),
            ...(p.attractRadius !== undefined ? { attractRadius: p.attractRadius } : {}),
            ...(p.hp !== undefined ? { hp: Math.round(p.hp) } : {}),
            ...(p.maxHp !== undefined ? { maxHp: p.maxHp } : {}),
            age: roundAngle(p.age),
            maxAge: p.maxAge,
          });
        }
      }

      // Filter aircraft within 4200m OR belonging to player's own carrier
      const nearbyAircraft: Aircraft[] = [];
      for (const a of this.aircraft) {
        if (a.carrierId === human.id || dist(hx, hy, a.x, a.y) <= 4200) {
          nearbyAircraft.push({
            ...a,
            x: roundCoord(a.x),
            y: roundCoord(a.y),
            heading: roundAngle(a.heading),
            speed: roundCoord(a.speed),
            orbitAngle: roundAngle(a.orbitAngle),
            altitude: roundAngle(a.altitude),
          });
        }
      }

      // Serialize compact ShipEntity payloads: strip bot AI internals & private cooldowns on remote ships
      const serializedShips: ShipEntity[] = allShips.map(s => {
        const isSelf = s.id === human.id;
        const near = isSelf || dist(hx, hy, s.x, s.y) <= 2400;
        const base: ShipEntity = {
          id: s.id,
          name: s.name,
          isPlayer: isSelf,
          isHuman: !s.isAi,
          isAi: s.isAi,
          team: s.team,
          classId: s.classId,
          x: roundCoord(s.x),
          y: roundCoord(s.y),
          heading: roundAngle(s.heading),
          speed: roundCoord(s.speed),
          rudderAngle: roundAngle(s.rudderAngle),
          throttle: s.throttle,
          hp: Math.round(s.hp),
          maxHp: s.maxHp,
          xp: Math.round(s.xp),
          level: s.level,
          score: s.score,
          kills: s.kills,
          smokeCooldown: isSelf ? Math.round(s.smokeCooldown * 100) / 100 : 0,
          smokeActive: s.smokeActive,
          smokeDuration: isSelf ? Math.round(s.smokeDuration * 100) / 100 : 0,
          torpedoCooldown: isSelf ? Math.round(s.torpedoCooldown * 100) / 100 : 0,
          missileCooldown: isSelf ? Math.round(s.missileCooldown * 100) / 100 : 0,
          aircraftCooldown: isSelf ? Math.round(s.aircraftCooldown * 100) / 100 : 0,
          turretStates: near
            ? s.turretStates.map(t => ({
                angle: roundAngle(t.angle),
                targetAngle: isSelf ? roundAngle(t.targetAngle) : roundAngle(t.angle),
                cooldownTimer: isSelf ? Math.round(t.cooldownTimer * 100) / 100 : 0,
              }))
            : [],
        };

        if (s.sinkProgress && s.sinkProgress > 0) base.sinkProgress = roundAngle(s.sinkProgress);
        if (s.listAngle) base.listAngle = roundAngle(s.listAngle);
        if (s.isSubmerged) base.isSubmerged = true;
        if (s.diveDepth !== undefined && s.diveDepth > 0) base.diveDepth = roundAngle(s.diveDepth);
        if ((s.spawnProtectionTimer ?? 0) > 0) {
          base.spawnProtectionTimer = Math.round((s.spawnProtectionTimer ?? 0) * 10) / 10;
        }
        if (isSelf) {
          if (s.oxygen !== undefined) base.oxygen = Math.round(s.oxygen);
          if (s.missileAmmo !== undefined) base.missileAmmo = s.missileAmmo;
          if (s.missileReloadTimer) base.missileReloadTimer = Math.round(s.missileReloadTimer * 10) / 10;
          if (s.decoyCooldown) base.decoyCooldown = Math.round(s.decoyCooldown * 10) / 10;
          if (s.decoyAmmo !== undefined) base.decoyAmmo = s.decoyAmmo;
          if (s.decoyReloadTimer) base.decoyReloadTimer = Math.round(s.decoyReloadTimer * 10) / 10;
          if (s.manualTargetId) base.manualTargetId = s.manualTargetId;
        }

        return base;
      });

      const includeOilRigs =
        human.lastOilRigsSig !== oilRigsSig || human.snapshotSeq % 40 === 1;
      const includeKillfeed =
        human.lastKillfeedSig !== killfeedSig || human.snapshotSeq % 40 === 1;

      if (includeOilRigs) human.lastOilRigsSig = oilRigsSig;
      if (includeKillfeed) human.lastKillfeedSig = killfeedSig;

      human.send({
        type: 'snapshot',
        serverTime: now,
        ackSeq: human.input.seq,
        ships: serializedShips,
        projectiles: nearbyProjectiles,
        aircraft: nearbyAircraft,
        ...(includeOilRigs
          ? {
              oilRigs: this.oilRigs.map(r => ({
                ...r,
                captureProgress: Math.round(r.captureProgress),
              })),
            }
          : {}),
        ...(includeCrates ? { crates: nearbyCrates } : {}),
        ...(includeKillfeed ? { killfeed: this.killfeed } : {}),
        blueKills: this.blueKills,
        redKills: this.redKills,
        humanCount: this.humans.size,
        stats: {
          ...human.stats,
          damageDealt: Math.round(human.stats.damageDealt),
          damageTaken: Math.round(human.stats.damageTaken),
          distanceTraveled: Math.round(human.stats.distanceTraveled),
          timeSurvivedSeconds: Math.round(human.stats.timeSurvivedSeconds),
        },
        upgradeChoices: eligible,
      });
    }
  }
}
