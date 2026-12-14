/**
 * Naval Combat Game Engine Simulator
 */

import {
  Aircraft,
  Crate,
  DevCheats,
  GameMode,
  GameStats,
  Island,
  KillfeedEntry,
  OilRig,
  Particle,
  Projectile,
  ShipClassDef,
  ShipClassId,
  ShipEntity,
  TeamId,
  ThrottleSetting,
} from './types';
import { SHIP_CLASSES } from './ships';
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
} from './physics';
import {
  applyManualCarrierTarget,
  canShipFire,
  calculateSplashDamage,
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
} from './rules';
import { soundManager } from './audio';
import {
  createAiShip,
  createDemotedRespawnShip,
  createPlayerShip,
  findSafeWaterPosition,
  generateInitialCrates,
  generateOilRigs,
  generateWorldIslands,
  populateInitialBots,
} from './world';
import {
  SimSoundTrigger,
  stepAntiAirDefenses,
  stepCarrierAirWings,
  stepSpecialProjectileMechanics,
} from './combatSim';

export class NavalEngine {
  public player: ShipEntity | null = null;
  public bots: ShipEntity[] = [];
  public projectiles: Projectile[] = [];
  public aircraft: Aircraft[] = [];
  public islands: Island[] = [];
  public oilRigs: OilRig[] = [];
  public crates: Crate[] = [];
  public particles: Particle[] = [];
  public killfeed: KillfeedEntry[] = [];
  private readonly MAX_PARTICLES = 900;

  // Team Battle state
  public gameMode: GameMode = 'ffa';
  public playerTeam: TeamId = 'blue';
  public blueKills: number = 0;
  public redKills: number = 0;

  // Dev Cheats
  public cheats: DevCheats = {
    godMode: false,
    infiniteAmmo: false,
    hyperSpeed: false,
    radarAlwaysVisible: false,
    infiniteOxygen: false,
  };

  // Controls & Aim
  public mouseWorld = { x: WORLD_SIZE / 2, y: WORLD_SIZE / 2 };
  public keysPressed = new Set<string>();
  public isFiringMain: boolean = false;
  public isFiringTorpedo: boolean = false;

  // Timers & Stats
  public gameTime: number = 0;
  public sonarPhase: number = 0;
  public screenShake: number = 0;
  public isPaused: boolean = false;
  public isGameOver: boolean = false;
  public upgradeAvailable: boolean = false;
  public isActive: boolean = false;
  public isMultiplayer: boolean = false;
  public remoteHumanCount: number = 1;
  private lastUpgradeSignature: string = '';
  private localThrottle: ThrottleSetting = 0;
  private predictionHistory: {
    seq: number;
    x: number;
    y: number;
    heading: number;
    speed: number;
    rudderAngle: number;
  }[] = [];
  private remoteTargets = new Map<
    string,
    { x: number; y: number; heading: number; speed: number; rudderAngle: number; age: number }
  >();
  private aircraftTargets = new Map<
    string,
    { x: number; y: number; heading: number; speed: number; age: number }
  >();

  // Run stats tracking
  public stats: GameStats = {
    score: 0,
    kills: 0,
    damageDealt: 0,
    damageTaken: 0,
    cratesCollected: 0,
    oilRigsCaptured: 0,
    distanceTraveled: 0,
    timeSurvivedSeconds: 0,
    highestClass: 'PT-109 Patrol Boat',
  };

  private prevPlayerPos = { x: 0, y: 0 };
  private onGameOverCb?: (stats: GameStats) => void;
  private onUpgradeAvailableCb?: (eligible: ShipClassDef[]) => void;

  constructor() {
    this.reset();
  }

  public reset(playerName: string = 'Admiral', mode: GameMode = 'ffa', team: TeamId = 'blue') {
    this.gameMode = mode;
    this.playerTeam = team;
    this.blueKills = 0;
    this.redKills = 0;
    this.islands = generateWorldIslands();
    this.oilRigs = generateOilRigs();
    this.crates = generateInitialCrates(160);
    this.bots = populateInitialBots(36, mode, team);
    this.player = createPlayerShip(playerName, mode === 'team' ? team : 'none');
    this.projectiles = [];
    this.aircraft = [];
    this.particles = [];
    this.killfeed = [];
    this.gameTime = 0;
    this.sonarPhase = 0;
    this.screenShake = 0;
    this.isGameOver = false;
    this.isPaused = false;
    this.upgradeAvailable = false;
    this.clearInputState();
    this.localThrottle = 0;
    this.predictionHistory = [];
    this.remoteTargets.clear();

    this.prevPlayerPos = { x: this.player.x, y: this.player.y };
    this.stats = {
      score: 0,
      kills: 0,
      damageDealt: 0,
      damageTaken: 0,
      cratesCollected: 0,
      oilRigsCaptured: 0,
      distanceTraveled: 0,
      timeSurvivedSeconds: 0,
      highestClass: SHIP_CLASSES[this.player.classId].name,
    };
  }

  /**
   * In-match respawn after sinking: demotes player by -1 Tier (minimum Tier 1).
   * Leaving the match uses reset() for full progress wipe.
   */
  public respawnPlayerDemoted() {
    if (!this.player) {
      this.reset();
      return;
    }
    const basePos =
      this.gameMode === 'team'
        ? this.playerTeam === 'blue'
          ? { x: WORLD_SIZE * 0.28, y: WORLD_SIZE * 0.72 }
          : { x: WORLD_SIZE * 0.72, y: WORLD_SIZE * 0.28 }
        : { x: WORLD_SIZE * 0.5, y: WORLD_SIZE * 0.5 };
    const safePos = findSafeWaterPosition(this.islands, this.oilRigs, basePos.x, basePos.y, 1200);
    const demoted = createDemotedRespawnShip(this.player, safePos.x, safePos.y, -Math.PI / 2);

    this.aircraft = this.aircraft.filter(a => a.carrierId !== demoted.id);
    this.player = demoted;
    this.isGameOver = false;
    this.isPaused = false;
    this.upgradeAvailable = false;
    this.lastUpgradeSignature = '';
    this.clearInputState();
    this.localThrottle = 0;
    this.prevPlayerPos = { x: demoted.x, y: demoted.y };
    this.stats.highestClass = SHIP_CLASSES[demoted.classId].name;
    this.isActive = true;
  }

  public setCallbacks(
    onGameOver: (stats: GameStats) => void,
    onUpgrade: (eligible: ShipClassDef[]) => void
  ) {
    this.onGameOverCb = onGameOver;
    this.onUpgradeAvailableCb = onUpgrade;
  }

  public mobileRudder: number = 0;

  public setMobileRudder(val: number) {
    this.mobileRudder = Math.max(-1, Math.min(1, val));
  }

  public update(rawDt: number) {
    if (this.isPaused) return;

    // Simulation clamping
    const dt = Math.min(rawDt, 0.05);

    // If on title screen (not active match), skip heavy bot AI and collision loops for instant startup
    if (!this.isActive) {
      this.gameTime += dt;
      this.updateParticles(dt);
      return;
    }

    this.gameTime += dt;
    this.sonarPhase = (this.sonarPhase + dt * 0.3) % 1;

    if (this.screenShake > 0) {
      this.screenShake = Math.max(0, this.screenShake - dt * 15);
    }

    if (this.isMultiplayer) {
      this.updateMultiplayerClient(dt);
      return;
    }

    if (this.player && (!this.player.sinkProgress || this.player.sinkProgress < 1)) {
      this.stats.timeSurvivedSeconds = Math.floor(this.gameTime);
      this.handlePlayerInput(dt);
    }

    // 1. Update Player Kinematics
    if (this.player) {
      if ((this.player.spawnProtectionTimer ?? 0) > 0) {
        this.player.spawnProtectionTimer = Math.max(0, (this.player.spawnProtectionTimer ?? 0) - dt);
        if (this.isFiringMain || this.isFiringTorpedo) {
          this.player.spawnProtectionTimer = 0;
        }
      }

      if (this.cheats.godMode) {
        this.player.hp = this.player.maxHp;
        this.player.sinkProgress = 0;
      }
      if (this.cheats.infiniteOxygen) {
        this.player.oxygen = 100;
      }

      const pDef = SHIP_CLASSES[this.player.classId];
      if (canShipFire(this.player)) {
        tickShipSpecialMagazines(this.player, pDef, dt);
      }
      const speedMult = this.cheats.hyperSpeed ? 2.5 : 1.0;
      updateShipKinematics(this.player, pDef, dt, speedMult);
      resolveObstacleCollisions(this.player, pDef, this.islands, this.oilRigs);

      // Distance tracking
      const d = dist(this.player.x, this.player.y, this.prevPlayerPos.x, this.prevPlayerPos.y);
      this.stats.distanceTraveled += d;
      this.prevPlayerPos = { x: this.player.x, y: this.player.y };

      // Wake particles
      if (Math.abs(this.player.speed) > 20 && Math.random() < 0.4) {
        this.addWakeParticle(this.player, pDef);
      }

      // Check sinking state
      if (this.isActive && !this.cheats.godMode && this.player.hp <= 0 && (!this.player.sinkProgress || this.player.sinkProgress === 0)) {
        this.player.sinkProgress = 0.01;
        this.player.sunkTime = this.gameTime;
        soundManager.playExplosion(true);
        this.screenShake = 12;
        this.isFiringMain = false;
        this.isFiringTorpedo = false;
      }

      if (this.isActive && this.player.sinkProgress && this.player.sinkProgress >= 1 && !this.isGameOver) {
        this.isGameOver = true;
        if (this.onGameOverCb) {
          this.onGameOverCb({ ...this.stats });
        }
      }
    }

    // 2. Update Bots (every bot starts Tier 1, climbs tiers, demotes -1 tier on sink)
    const allShips = this.player ? [this.player, ...this.bots] : [...this.bots];
    for (let i = this.bots.length - 1; i >= 0; i--) {
      const bot = this.bots[i];
      const botDef = SHIP_CLASSES[bot.classId];

      if (canShipFire(bot)) {
        tickShipSpecialMagazines(bot, botDef, dt);
      }
      updateAiShipBehavior(bot, botDef, allShips, this.projectiles, this.islands, this.oilRigs, this.crates, dt, this.gameMode);
      updateShipKinematics(bot, botDef, dt);
      resolveObstacleCollisions(bot, botDef, this.islands, this.oilRigs);

      // AI firing logic (including missiles & defensive decoy)
      this.updateBotFiring(bot, botDef, allShips, dt);

      // Bot wake particles
      if (Math.abs(bot.speed) > 30 && Math.random() < 0.2) {
        this.addWakeParticle(bot, botDef);
      }

      // Sinking clean-up & -1 tier demoted respawn
      if (bot.hp <= 0 && (!bot.sinkProgress || bot.sinkProgress === 0)) {
        bot.sinkProgress = 0.01;
        this.spawnSalvageOnSink(bot);
      }

      if (bot.sinkProgress && bot.sinkProgress >= 1) {
        const safePos = findSafeWaterPosition(this.islands, this.oilRigs, WORLD_SIZE * 0.5, WORLD_SIZE * 0.5, 9500);
        this.bots[i] = createDemotedRespawnShip(bot, safePos.x, safePos.y, Math.random() * Math.PI * 2);
      }
    }

    // Respawn bots at Tier 1 if fleet count is low
    if (this.bots.length < 32 && Math.random() < 0.05) {
      let botTeam: TeamId = 'none';
      if (this.gameMode === 'team') {
        const blueCount = this.bots.filter(b => b.team === 'blue').length + (this.playerTeam === 'blue' ? 1 : 0);
        const redCount = this.bots.filter(b => b.team === 'red').length + (this.playerTeam === 'red' ? 1 : 0);
        botTeam = blueCount <= redCount ? 'blue' : 'red';
      }
      const newBot = createAiShip(`bot_${Date.now()}_${Math.random()}`, `Warship ${Math.floor(Math.random() * 900)}`, 'patrol_boat', botTeam);
      const pos = findSafeWaterPosition(this.islands, this.oilRigs, WORLD_SIZE * 0.5, WORLD_SIZE * 0.5, 9500);
      newBot.x = pos.x;
      newBot.y = pos.y;
      this.bots.push(newBot);
    }

    // 2.5 Solid Ship-to-Ship Collision Resolution (teammate brake + 0 dmg vs enemy armor-weighted dmg)
    const activeFleet = this.player ? [this.player, ...this.bots] : [...this.bots];
    this.handleFleetCollisions(activeFleet);

    // 3. Update Carrier Air Wings, AA Missiles, Projectiles, Crates & Rigs
    const soundCb = (s: SimSoundTrigger) => this.handleSimSoundTrigger(s);
    stepCarrierAirWings(activeFleet, this.aircraft, this.projectiles, this.gameMode, dt, soundCb);
    stepAntiAirDefenses(activeFleet, this.aircraft, this.projectiles, this.gameMode, dt, soundCb);
    this.updateProjectiles(dt, soundCb);
    this.updateParticles(dt);
    this.updateOilRigs(dt);
    this.checkCrateCollisions();

    // Respawn crates if count drops
    if (this.crates.length < 140 && Math.random() < 0.1) {
      this.crates.push(...generateInitialCrates(15));
    }

    // Clean old killfeed entries
    const now = Date.now();
    this.killfeed = this.killfeed.filter(k => now - k.timestamp < 6000);
  }

  private handleSimSoundTrigger(s: SimSoundTrigger) {
    if (!this.player) return;
    if (dist(this.player.x, this.player.y, s.x, s.y) > 2200 && s.ownerId !== this.player.id) {
      return;
    }
    this.handleMultiplayerSoundEvent(s.event, s.x, s.y, s.caliber);
  }

  private handleFleetCollisions(fleet: ShipEntity[]) {
    const events = resolveShipCollisions(fleet, SHIP_CLASSES, this.gameMode);
    for (const ev of events) {
      // Re-clamp against obstacles after push-apart
      const defA = SHIP_CLASSES[ev.shipA.classId];
      const defB = SHIP_CLASSES[ev.shipB.classId];
      if (defA) resolveObstacleCollisions(ev.shipA, defA, this.islands, this.oilRigs);
      if (defB) resolveObstacleCollisions(ev.shipB, defB, this.islands, this.oilRigs);

      if (ev.friendly) {
        continue;
      }

      const applyColDmg = (victim: ShipEntity, attacker: ShipEntity, dmg: number) => {
        if (dmg <= 0) return;
        if (victim.isPlayer && (this.cheats.godMode || !this.isActive || (victim.spawnProtectionTimer ?? 0) > 0)) {
          return;
        }
        victim.hp = Math.max(0, victim.hp - dmg);
        if (victim.isPlayer) {
          this.stats.damageTaken += dmg;
          this.screenShake = Math.min(8, this.screenShake + 4);
          soundManager.playExplosion(false);
        } else if (attacker.isPlayer) {
          this.stats.damageDealt += dmg;
          this.stats.score += Math.round(dmg * 0.6);
          this.addPlayerXp(Math.round(dmg * 0.35));
          soundManager.playExplosion(false);
        } else if (attacker.isAi) {
          attacker.xp += Math.round(dmg * 0.35);
          maybeUpgradeBotShip(attacker, SHIP_CLASSES);
        }

        if (victim.hp <= 0 && (!victim.sinkProgress || victim.sinkProgress === 0)) {
          victim.sinkProgress = 0.01;
          if (!victim.isPlayer) this.spawnSalvageOnSink(victim);
          if (this.gameMode === 'team') {
            if (attacker.team === 'blue') this.blueKills++;
            else if (attacker.team === 'red') this.redKills++;
          }
          this.killfeed.unshift({
            id: `kill_ram_${Date.now()}_${Math.random()}`,
            killerName: attacker.name,
            victimName: victim.name,
            weapon: 'Hull Ramming',
            timestamp: Date.now(),
            isPlayerInvolved: attacker.isPlayer || victim.isPlayer,
          });
          if (attacker.isPlayer) {
            this.stats.kills++;
            this.stats.score += 1500;
            this.addPlayerXp(XP_PER_KILL);
            soundManager.playLevelUp();
          } else if (attacker.isAi) {
            attacker.kills++;
            attacker.xp += XP_PER_KILL;
            maybeUpgradeBotShip(attacker, SHIP_CLASSES);
          }
        }
      };

      applyColDmg(ev.shipA, ev.shipB, ev.damageToA);
      applyColDmg(ev.shipB, ev.shipA, ev.damageToB);

      if (ev.damageToA > 0 || ev.damageToB > 0) {
        for (let sp = 0; sp < 6; sp++) {
          this.particles.push({
            x: ev.contactX,
            y: ev.contactY,
            vx: (Math.random() - 0.5) * 110,
            vy: (Math.random() - 0.5) * 110,
            life: 0,
            maxLife: 0.45,
            size: 3 + Math.random() * 4,
            color: '#f97316',
            type: 'spark',
            alpha: 1,
          });
        }
      }
    }
  }

  private handlePlayerInput(dt: number) {
    if (!this.player) return;
    const p = this.player;

    // Strictly forbid actions and firing if ship is dead or sinking
    if (!canShipFire(p)) {
      this.isFiringMain = false;
      this.isFiringTorpedo = false;
      return;
    }

    const pDef = SHIP_CLASSES[p.classId];

    // Rudder Steering (A/D or Left/Right or Mobile Joystick)
    let steerIntent = 0;
    if (this.keysPressed.has('KeyA') || this.keysPressed.has('ArrowLeft')) steerIntent -= 1;
    if (this.keysPressed.has('KeyD') || this.keysPressed.has('ArrowRight')) steerIntent += 1;
    if (this.mobileRudder !== 0) {
      steerIntent = Math.max(-1, Math.min(1, this.mobileRudder));
    }

    // Smooth rudder deflection using shared physics helper
    updateShipRudder(p, pDef, steerIntent, dt);

    // Aim Turrets at Mouse
    pDef.turrets.forEach((turretDef, idx) => {
      const state = p.turretStates[idx];
      if (!state) return;

      const cos = Math.cos(p.heading);
      const sin = Math.sin(p.heading);
      const worldTurretX = p.x + cos * turretDef.xOffset - sin * turretDef.yOffset;
      const worldTurretY = p.y + sin * turretDef.xOffset + cos * turretDef.yOffset;

      const angleToMouse = Math.atan2(this.mouseWorld.y - worldTurretY, this.mouseWorld.x - worldTurretX);
      const diff = angleDiff(state.angle, angleToMouse);

      // Clamp turret rotation speed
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

    // Firing Main Battery
    if (this.isFiringMain) {
      pDef.turrets.forEach((turretDef, idx) => {
        if (turretDef.type !== 'main_battery' && turretDef.type !== 'ciws') return;
        const state = p.turretStates[idx];
        if (state && state.cooldownTimer <= 0) {
          this.fireTurret(p, pDef, turretDef, state, true);
        }
      });
    }

    // Firing Torpedo Tubes
    if (this.isFiringTorpedo) {
      pDef.turrets.forEach((turretDef, idx) => {
        if (turretDef.type !== 'torpedo_tube') return;
        const state = p.turretStates[idx];
        if (state && state.cooldownTimer <= 0) {
          this.fireTorpedo(p, pDef, turretDef, state, true);
        }
      });
    }

    // Smoke Screen Cooldown
    if (p.smokeCooldown > 0) p.smokeCooldown -= dt;
    if (p.smokeDuration > 0) {
      p.smokeDuration -= dt;
      if (Math.random() < 0.4) {
        this.particles.push({
          x: p.x + (Math.random() - 0.5) * 40,
          y: p.y + (Math.random() - 0.5) * 40,
          vx: (Math.random() - 0.5) * 10,
          vy: (Math.random() - 0.5) * 10,
          life: 0,
          maxLife: 3.5,
          size: 35 + Math.random() * 25,
          color: 'rgba(203, 213, 225, 0.45)',
          type: 'smoke',
          alpha: 0.8,
        });
      }
    } else {
      p.smokeActive = false;
    }
  }

  public setThrottle(newSetting: ThrottleSetting) {
    this.localThrottle = newSetting;
    if (!this.player) return;
    if (this.player.throttle !== newSetting) {
      this.player.throttle = newSetting;
      soundManager.playEngineBell();
    }
  }

  public toggleSubmarineDive() {
    if (!this.player) return;
    const pDef = SHIP_CLASSES[this.player.classId];
    if (pDef.canDive) {
      this.player.isSubmerged = !this.player.isSubmerged;
      soundManager.playKlaxon();
    }
  }

  public deploySmoke() {
    if (!this.player) return;
    const pDef = SHIP_CLASSES[this.player.classId];
    if (pDef.hasSmoke && this.player.smokeCooldown <= 0) {
      this.player.smokeActive = true;
      this.player.smokeDuration = 6.0;
      this.player.smokeCooldown = 22.0;
      soundManager.playTorpedoLaunch();
    }
  }

  public launchMissiles(launcherIndex?: number) {
    if (!this.player || !canShipFire(this.player)) return;
    const pDef = SHIP_CLASSES[this.player.classId];
    if (!shipHasMissiles(pDef)) return; // Strictly for high level ships with missiles!

    // Non-SSBN subs cannot launch missiles while submerged
    const isSubmerged = !!(this.player.isSubmerged && (this.player.diveDepth ?? 0) > 0.35);
    if (isSubmerged && !pDef.canLaunchMissilesSubmerged) return;

    // 24-missile magazine check (Ohio SSBN reloads 1 missile per 5s)
    if (pDef.missileCapacity && !this.cheats.infiniteAmmo) {
      const ammo = this.player.missileAmmo ?? pDef.missileCapacity;
      if (ammo <= 0) return;
    }

    let firedAny = false;
    pDef.turrets.forEach((turretDef, idx) => {
      if (turretDef.type === 'missile_cell') {
        if (launcherIndex !== undefined && idx !== launcherIndex) return;
        if (pDef.missileCapacity && !this.cheats.infiniteAmmo && (this.player!.missileAmmo ?? 0) <= 0) {
          return;
        }
        const state = this.player!.turretStates[idx];
        const reload = this.cheats.infiniteAmmo ? 0.14 : turretDef.reloadTime;
        if (state && state.cooldownTimer <= 0) {
          state.cooldownTimer = reload;
          if (pDef.missileCapacity && !this.cheats.infiniteAmmo) {
            this.player!.missileAmmo = Math.max(0, (this.player!.missileAmmo ?? pDef.missileCapacity) - 1);
          }
          this.fireMissile(this.player!, pDef, turretDef, this.mouseWorld, true);
          firedAny = true;
        }
      }
    });

    if (firedAny) {
      soundManager.playMissileLaunch();
      this.screenShake = Math.min(3, this.screenShake + 1.5);
    }
  }

  public fireSingleTorpedo() {
    if (!this.player || !canShipFire(this.player)) return;
    const pDef = SHIP_CLASSES[this.player.classId];
    for (let idx = 0; idx < pDef.turrets.length; idx++) {
      const turretDef = pDef.turrets[idx];
      if (turretDef.type !== 'torpedo_tube') continue;
      const state = this.player.turretStates[idx];
      if (state && state.cooldownTimer <= 0) {
        this.fireTorpedo(this.player, pDef, turretDef, state, true);
        return;
      }
    }
  }

  public launchNuclearTorpedo() {
    if (!this.player || !canShipFire(this.player)) return;
    const pDef = SHIP_CLASSES[this.player.classId];
    for (let idx = 0; idx < pDef.turrets.length; idx++) {
      const turretDef = pDef.turrets[idx];
      if (turretDef.type !== 'nuclear_torpedo') continue;
      const state = this.player.turretStates[idx];
      if (state && state.cooldownTimer <= 0) {
        this.fireTorpedo(this.player, pDef, turretDef, state, true);
        this.screenShake = Math.min(4, this.screenShake + 2);
        return;
      }
    }
  }

  public launchDecoy() {
    if (!this.player || !canShipFire(this.player)) return;
    const pDef = SHIP_CLASSES[this.player.classId];
    if (!pDef.hasDecoy) return;
    if (pDef.decoyCapacity) {
      const ammo = this.player.decoyAmmo ?? pDef.decoyCapacity;
      if (!this.cheats.infiniteAmmo && (ammo <= 0 || (this.player.decoyCooldown ?? 0) > 0)) return;
      if (!this.cheats.infiniteAmmo) {
        this.player.decoyAmmo = Math.max(0, ammo - 1);
      }
      this.player.decoyCooldown = this.cheats.infiniteAmmo ? 0.5 : 1.5;
    } else {
      if ((this.player.decoyCooldown ?? 0) > 0 && !this.cheats.infiniteAmmo) return;
      this.player.decoyCooldown = this.cheats.infiniteAmmo ? 1.5 : 12.0;
    }

    const angle = this.player.heading + Math.PI;
    const decoySpeed = 95;
    this.projectiles.push({
      id: `decoy_${Date.now()}_${Math.random()}`,
      ownerId: this.player.id,
      isPlayerOwned: true,
      team: this.player.team,
      type: 'decoy',
      x: this.player.x + Math.cos(angle) * (pDef.length * 0.4),
      y: this.player.y + Math.sin(angle) * (pDef.length * 0.4),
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
    soundManager.playTorpedoLaunch();
  }

  public selectStrikeTarget(worldX: number, worldY: number) {
    if (!this.player || !canShipFire(this.player)) return;
    const pDef = SHIP_CLASSES[this.player.classId];
    if (!pDef.airWing) return;

    const allShips = [this.player, ...this.bots];
    let best: ShipEntity | null = null;
    let bestDist = 360;
    for (const s of allShips) {
      if (s.id === this.player.id || !canShipFire(s)) continue;
      if (isFriendlyTarget(this.player.team, s.team, this.gameMode)) continue;
      const d = dist(worldX, worldY, s.x, s.y);
      if (d < bestDist) {
        bestDist = d;
        best = s;
      }
    }

    const nextTargetId =
      best && this.player.manualTargetId === best.id ? undefined : best?.id;
    applyManualCarrierTarget(this.player, nextTargetId, this.aircraft);
    soundManager.playSonarPing();
  }

  private fireTurret(
    ship: ShipEntity,
    shipDef: ShipClassDef,
    turretDef: (typeof SHIP_CLASSES)[keyof typeof SHIP_CLASSES]['turrets'][0],
    state: ShipEntity['turretStates'][0],
    isPlayer: boolean
  ) {
    if (!canShipFire(ship)) return;
    const reload = (isPlayer && this.cheats.infiniteAmmo) ? 0.04 : turretDef.reloadTime;
    state.cooldownTimer = reload;

    const cos = Math.cos(ship.heading);
    const sin = Math.sin(ship.heading);
    const worldTurretX = ship.x + cos * turretDef.xOffset - sin * turretDef.yOffset;
    const worldTurretY = ship.y + sin * turretDef.xOffset + cos * turretDef.yOffset;

    for (let b = 0; b < turretDef.barrels; b++) {
      const spread = (Math.random() - 0.5) * turretDef.inaccuracyRad;
      const angle = state.angle + spread;
      const speed = turretDef.projectileSpeed;

      this.projectiles.push({
        id: `proj_${Date.now()}_${Math.random()}`,
        ownerId: ship.id,
        isPlayerOwned: isPlayer,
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

      // Muzzle flash & gunsmoke scaled by turret caliber
      const muzzleX = worldTurretX + Math.cos(angle) * 16;
      const muzzleY = worldTurretY + Math.sin(angle) * 16;
      if (turretDef.caliberMm <= 35) {
        if (Math.random() < 0.65) {
          this.pushParticle({
            x: muzzleX,
            y: muzzleY,
            vx: Math.cos(angle) * 45 + (Math.random() - 0.5) * 20,
            vy: Math.sin(angle) * 45 + (Math.random() - 0.5) * 20,
            life: 0,
            maxLife: 0.14,
            size: 3.5,
            color: '#fde047',
            type: 'spark',
            alpha: 0.95,
          });
        }
      } else {
        const flashSize = Math.min(18, 6 + turretDef.caliberMm * 0.032);
        this.pushParticle({
          x: muzzleX,
          y: muzzleY,
          vx: Math.cos(angle) * 32,
          vy: Math.sin(angle) * 32,
          life: 0,
          maxLife: 0.22,
          size: flashSize,
          color: '#fb923c',
          type: 'fire',
          alpha: 0.95,
          expandRate: 24,
        });
        this.pushParticle({
          x: muzzleX,
          y: muzzleY,
          vx: Math.cos(angle) * 24 + (Math.random() - 0.5) * 14,
          vy: Math.sin(angle) * 24 + (Math.random() - 0.5) * 14,
          life: 0,
          maxLife: 0.65,
          size: flashSize * 0.75,
          color: 'rgba(203, 213, 225, 0.55)',
          type: 'smoke',
          alpha: 0.65,
        });
      }
    }

    if (isPlayer) {
      if (turretDef.caliberMm <= 30) soundManager.playCiwsShot();
      else soundManager.playCannonShot(turretDef.caliberMm);
      if (turretDef.caliberMm >= 200) {
        this.screenShake = Math.min(3.5, this.screenShake + 1.5);
      }
    }
  }

  private fireTorpedo(
    ship: ShipEntity,
    shipDef: ShipClassDef,
    turretDef: (typeof SHIP_CLASSES)[keyof typeof SHIP_CLASSES]['turrets'][0],
    state: ShipEntity['turretStates'][0],
    isPlayer: boolean
  ) {
    if (!canShipFire(ship)) return;
    const reload = (isPlayer && this.cheats.infiniteAmmo) ? 0.15 : turretDef.reloadTime;
    state.cooldownTimer = reload;
    const angle = state.angle;
    const speed = turretDef.projectileSpeed;
    const cos = Math.cos(ship.heading);
    const sin = Math.sin(ship.heading);
    const worldTurretX = ship.x + cos * turretDef.xOffset - sin * turretDef.yOffset;
    const worldTurretY = ship.y + sin * turretDef.xOffset + cos * turretDef.yOffset;
    const isNuclear = turretDef.type === 'nuclear_torpedo';

    this.projectiles.push({
      id: `torp_${Date.now()}_${Math.random()}`,
      ownerId: ship.id,
      isPlayerOwned: isPlayer,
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

    // Torpedo water-entry froth & cavitation bubbles
    const launchX = worldTurretX + Math.cos(angle) * 14;
    const launchY = worldTurretY + Math.sin(angle) * 14;
    this.pushParticle({
      x: launchX,
      y: launchY,
      vx: Math.cos(angle) * 18,
      vy: Math.sin(angle) * 18,
      life: 0,
      maxLife: 0.45,
      size: isNuclear ? 12 : 7,
      color: isNuclear ? 'rgba(74, 222, 128, 0.7)' : 'rgba(224, 242, 254, 0.75)',
      type: 'splash',
      alpha: 0.85,
      expandRate: 16,
    });

    if (isPlayer) {
      soundManager.playTorpedoLaunch();
    }
  }

  private fireMissile(
    ship: ShipEntity,
    shipDef: ShipClassDef,
    turretDef: (typeof SHIP_CLASSES)[keyof typeof SHIP_CLASSES]['turrets'][0],
    targetPos: { x: number; y: number },
    isPlayer: boolean
  ) {
    if (!canShipFire(ship)) return;
    const angle = Math.atan2(targetPos.y - ship.y, targetPos.x - ship.x);
    const speed = turretDef.projectileSpeed;
    const barrels = turretDef.barrels || 1;

    const missileMaxHp = getMissileMaxHpForTier(shipDef.tier);

    for (let b = 0; b < barrels; b++) {
      const spread = (b - (barrels - 1) / 2) * 0.08 + (Math.random() - 0.5) * 0.02;
      const launchAngle = angle + spread;
      const cos = Math.cos(ship.heading);
      const sin = Math.sin(ship.heading);
      const cellX = ship.x + cos * turretDef.xOffset - sin * turretDef.yOffset;
      const cellY = ship.y + sin * turretDef.xOffset + cos * turretDef.yOffset;

      this.projectiles.push({
        id: `missile_${Date.now()}_${b}_${Math.random()}`,
        ownerId: ship.id,
        isPlayerOwned: isPlayer,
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

      // VLS booster flash and exhaust cloud at missile cell
      this.pushParticle({
        x: cellX,
        y: cellY,
        vx: (Math.random() - 0.5) * 24,
        vy: (Math.random() - 0.5) * 24,
        life: 0,
        maxLife: 0.35,
        size: 13 + Math.random() * 5,
        color: '#f97316',
        type: 'fire',
        alpha: 0.95,
        expandRate: 22,
      });
      this.pushParticle({
        x: cellX,
        y: cellY,
        vx: (Math.random() - 0.5) * 22,
        vy: (Math.random() - 0.5) * 22,
        life: 0,
        maxLife: 0.9,
        size: 10 + Math.random() * 6,
        color: 'rgba(226, 232, 240, 0.72)',
        type: 'smoke',
        alpha: 0.8,
      });
    }
  }

  private updateBotFiring(
    bot: ShipEntity,
    botDef: ShipClassDef,
    allShips: ShipEntity[],
    dt: number
  ) {
    if (!canShipFire(bot)) return;

    // Advance cooldowns
    botDef.turrets.forEach((_, idx) => {
      const state = bot.turretStates[idx];
      if (state && state.cooldownTimer > 0) {
        state.cooldownTimer = Math.max(0, state.cooldownTimer - dt);
      }
    });

    // Sub bot launches decoy when enemy torpedo approaches
    if (botDef.hasDecoy && (bot.decoyCooldown ?? 0) <= 0 && (!botDef.decoyCapacity || (bot.decoyAmmo ?? botDef.decoyCapacity) > 0)) {
      const threat = this.projectiles.find(
        p => p.type === 'torpedo' && p.ownerId !== bot.id && !isFriendlyTarget(bot.team, p.team, this.gameMode) && dist(bot.x, bot.y, p.x, p.y) < 750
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
          id: `decoy_bot_${Date.now()}_${Math.random()}`,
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
          this.fireTurret(bot, botDef, turretDef, state, false);
        } else if (turretDef.type === 'torpedo_tube' && d < 1400) {
          this.fireTorpedo(bot, botDef, turretDef, state, false);
        } else if (turretDef.type === 'nuclear_torpedo' && d < 2400) {
          this.fireTorpedo(bot, botDef, turretDef, state, false);
        } else if (turretDef.type === 'missile_cell' && d < 2000 && Math.random() < 0.65) {
          const submerged = !!(bot.isSubmerged && (bot.diveDepth ?? 0) > 0.35);
          if (submerged && !botDef.canLaunchMissilesSubmerged) return;
          if (botDef.missileCapacity && (bot.missileAmmo ?? 0) <= 0) return;
          state.cooldownTimer = turretDef.reloadTime;
          if (botDef.missileCapacity) {
            bot.missileAmmo = Math.max(0, (bot.missileAmmo ?? botDef.missileCapacity) - 1);
          }
          this.fireMissile(bot, botDef, turretDef, lead, false);
        }
      }
    });
  }

  private updateProjectiles(dt: number, onSound?: (s: SimSoundTrigger) => void) {
    const allShips = this.player ? [this.player, ...this.bots] : [...this.bots];

    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      if (!p) continue;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rangeRemaining -= p.speed * dt;
      p.age += dt;

      // Special projectile guidance & interceptions (decoy attraction, torpedo homing, AA SAM, CIWS AA)
      if (stepSpecialProjectileMechanics(p, allShips, this.aircraft, this.projectiles, this.gameMode, dt, onSound)) {
        for (let sp = 0; sp < 6; sp++) {
          this.particles.push({
            x: p.x,
            y: p.y,
            vx: (Math.random() - 0.5) * 120,
            vy: (Math.random() - 0.5) * 120,
            life: 0,
            maxLife: 0.45,
            size: 3 + Math.random() * 4,
            color: p.type === 'aa_missile' ? '#38bdf8' : '#f97316',
            type: 'spark',
            alpha: 1,
          });
        }
        if (p.isPlayerOwned) {
          this.stats.score += 180;
          this.addPlayerXp(80);
        }
        const idx = this.projectiles.indexOf(p);
        if (idx >= 0) this.projectiles.splice(idx, 1);
        continue;
      }

      // Torpedo bubble trail
      if (p.type === 'torpedo' && Math.random() < (p.isNuclear ? 0.65 : 0.4)) {
        this.particles.push({
          x: p.x,
          y: p.y,
          vx: (Math.random() - 0.5) * 6,
          vy: (Math.random() - 0.5) * 6,
          life: 0,
          maxLife: p.isNuclear ? 1.0 : 0.8,
          size: p.isNuclear ? 4.5 + Math.random() * 4 : 3 + Math.random() * 3,
          color: p.isNuclear ? 'rgba(34, 211, 238, 0.78)' : 'rgba(255, 255, 255, 0.7)',
          type: 'bubble',
          alpha: p.isNuclear ? 0.85 : 0.7,
        });
      }

      // Supersonic Cruise & Air Micro-Missile Rocket Trail + Active Homing Guidance
      if (p.type === 'missile' || p.type === 'air_missile') {
        const isAirMsl = p.type === 'air_missile';
        const sternX = p.x - Math.cos(p.heading) * (isAirMsl ? 6 : 14);
        const sternY = p.y - Math.sin(p.heading) * (isAirMsl ? 6 : 14);

        this.particles.push({
          x: sternX,
          y: sternY,
          vx: (Math.random() - 0.5) * 16 - Math.cos(p.heading) * 32,
          vy: (Math.random() - 0.5) * 16 - Math.sin(p.heading) * 32,
          life: 0,
          maxLife: isAirMsl ? 0.35 : 0.55,
          size: isAirMsl ? 2.4 + Math.random() * 2.2 : 5 + Math.random() * 6,
          color: Math.random() < 0.4 ? '#f97316' : 'rgba(226, 232, 240, 0.8)',
          type: 'smoke',
          alpha: isAirMsl ? 0.7 : 0.85,
        });

        // Active terminal radar homing guidance towards closest hostile within tracking cone
        let bestTarget: ShipEntity | null = null;
        let bestDist = 1800;
        for (const s of allShips) {
          if (s.id === p.ownerId || (s.sinkProgress && s.sinkProgress > 0)) continue;
          if (isFriendlyTarget(p.team, s.team, this.gameMode)) continue;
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

      // Check collision with islands (decoy & AA SAMs skip island collision check)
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
          soundManager.playMissileDetonation();
          this.pushParticle({
            x: p.x,
            y: p.y,
            vx: 0,
            vy: 0,
            life: 0,
            maxLife: 0.45,
            size: 16,
            color: '#f97316',
            type: 'fire',
            alpha: 0.95,
            expandRate: 30,
          });
        } else if (!hitIsland && p.type === 'shell' && p.caliber > 35) {
          // Shell water-column miss splash at end of ballistic arc
          const splashSize = Math.min(18, 6 + p.caliber * 0.03);
          this.pushParticle({
            x: p.x,
            y: p.y,
            vx: 0,
            vy: 0,
            life: 0,
            maxLife: 0.52,
            size: splashSize,
            color: 'rgba(240, 249, 255, 0.85)',
            type: 'splash',
            alpha: 0.85,
            expandRate: 24,
          });
        }
        const curIdx = this.projectiles.indexOf(p);
        if (curIdx >= 0) this.projectiles.splice(curIdx, 1);
        continue;
      }

      // Decoy & AA SAMs do not strike ship hulls directly
      if (p.type === 'decoy' || p.type === 'aa_missile') {
        continue;
      }

      // Check collision with ships
      for (const ship of allShips) {
        if (ship.id === p.ownerId || (ship.sinkProgress && ship.sinkProgress > 0)) continue;
        if (isFriendlyTarget(p.team, ship.team, this.gameMode)) continue;
        const shipDef = SHIP_CLASSES[ship.classId];

        if (pointInsideShip(p.x, p.y, ship, shipDef)) {
          // Hit!
          const isSubmerged = !!(ship.isSubmerged && (ship.diveDepth ?? 0) > 0.4);
          const finalDamage = calculateHitDamage(p.damage, p.type, shipDef.armor, isSubmerged);

          if (finalDamage > 0) {
            if (ship.isPlayer && (!this.isActive || (ship.spawnProtectionTimer && ship.spawnProtectionTimer > 0))) {
              // Player invulnerable in menu / title screen or during initial spawn protection
              this.projectiles.splice(i, 1);
              break;
            }
            ship.hp = Math.max(0, ship.hp - finalDamage);

            const isAnyMissile = p.type === 'missile' || p.type === 'air_missile';
            const isAirMsl = p.type === 'air_missile';
            const isNukeTorp = p.type === 'torpedo' && !!p.isNuclear;

            // Audio & Screen Feedback (shake ONLY when the player's own ship is hit)
            if (isNukeTorp) {
              soundManager.playExplosion(true);
              if (ship.isPlayer) {
                this.stats.damageTaken += finalDamage;
                this.screenShake = Math.min(12, this.screenShake + 8);
              }
            } else if (isAnyMissile) {
              soundManager.playMissileDetonation();
              if (ship.isPlayer) {
                this.stats.damageTaken += finalDamage;
                this.screenShake = Math.min(9, this.screenShake + (isAirMsl ? 3 : 6));
              }
            } else if (ship.isPlayer) {
              this.stats.damageTaken += finalDamage;
              this.screenShake = Math.min(7, this.screenShake + 3);
              soundManager.playExplosion(false);
            } else {
              soundManager.playExplosion(false);
            }

            if (p.isPlayerOwned) {
              this.stats.damageDealt += finalDamage;
              this.stats.score += Math.round(finalDamage * 0.8);
              this.addPlayerXp(Math.round(finalDamage * 0.4));
            } else {
              const ownerBot = this.bots.find(b => b.id === p.ownerId);
              if (ownerBot) {
                ownerBot.xp += Math.round(finalDamage * 0.4);
                maybeUpgradeBotShip(ownerBot, SHIP_CLASSES);
              }
            }

            // Explosion fireballs, water plumes, sparks & nuclear shockwave rings
            if (p.type === 'torpedo' && !isNukeTorp) {
              this.pushParticle({
                x: p.x,
                y: p.y,
                vx: 0,
                vy: 0,
                life: 0,
                maxLife: 0.65,
                size: 16,
                color: 'rgba(224, 242, 254, 0.9)',
                type: 'splash',
                alpha: 0.92,
                expandRate: 42,
              });
            }
            if (isAnyMissile || isNukeTorp || p.caliber >= 120) {
              this.pushParticle({
                x: p.x,
                y: p.y,
                vx: 0,
                vy: 0,
                life: 0,
                maxLife: isNukeTorp ? 0.85 : isAirMsl ? 0.32 : 0.48,
                size: isNukeTorp ? 34 : isAirMsl ? 12 : isAnyMissile ? 20 : 12,
                color: isNukeTorp ? '#4ade80' : '#f97316',
                type: 'fire',
                alpha: 1.0,
                expandRate: isNukeTorp ? 65 : 34,
              });
            }
            const sparkCount = isNukeTorp ? 28 : isAirMsl ? 7 : isAnyMissile ? 14 : 6;
            for (let sp = 0; sp < sparkCount; sp++) {
              this.pushParticle({
                x: p.x,
                y: p.y,
                vx: (Math.random() - 0.5) * (isNukeTorp ? 280 : isAirMsl ? 95 : isAnyMissile ? 160 : 80),
                vy: (Math.random() - 0.5) * (isNukeTorp ? 280 : isAirMsl ? 95 : isAnyMissile ? 160 : 80),
                life: 0,
                maxLife: isNukeTorp ? 1.15 : isAirMsl ? 0.42 : isAnyMissile ? 0.6 : 0.4,
                size: 3 + Math.random() * (isNukeTorp ? 12 : isAirMsl ? 3.5 : isAnyMissile ? 6 : 4),
                color: isNukeTorp
                  ? (sp % 3 === 0 ? '#22d3ee' : sp % 3 === 1 ? '#4ade80' : '#f97316')
                  : '#f97316',
                type: 'spark',
                alpha: 1.0,
              });
            }
            if (isNukeTorp) {
              this.spawnNuclearShockwave(p.x, p.y);
            } else if (isAnyMissile && !isAirMsl) {
              this.pushParticle({
                x: p.x,
                y: p.y,
                vx: 0,
                vy: 0,
                life: 0,
                maxLife: 0.45,
                size: 10,
                color: 'rgba(251, 146, 60, 0.85)',
                type: 'shockwave',
                alpha: 0.9,
                expandRate: 150,
              });
            }

            // Area of effect splash damage (missiles & nuclear torpedoes)
            if (isAnyMissile || isNukeTorp) {
              const splashRadius = isNukeTorp ? 260 : isAirMsl ? 70 : 150;
              const splashBase = p.damage * (isNukeTorp ? 0.65 : isAirMsl ? 0.35 : 0.45);
              for (const otherShip of allShips) {
                if (otherShip.id === p.ownerId || otherShip.id === ship.id) continue;
                if (otherShip.sinkProgress && otherShip.sinkProgress > 0) continue;
                if (isFriendlyTarget(p.team, otherShip.team, this.gameMode)) continue;
                const d = dist(p.x, p.y, otherShip.x, otherShip.y);
                if (d < splashRadius) {
                  const splashDmg = calculateSplashDamage(d, splashRadius, splashBase);
                  if (splashDmg > 0) {
                    if (otherShip.isPlayer && (!this.isActive || (otherShip.spawnProtectionTimer && otherShip.spawnProtectionTimer > 0))) {
                      continue;
                    }
                    otherShip.hp = Math.max(0, otherShip.hp - splashDmg);
                    if (otherShip.isPlayer) {
                      this.stats.damageTaken += splashDmg;
                      if (isNukeTorp) this.screenShake = Math.min(12, this.screenShake + 5);
                    }
                    if (p.isPlayerOwned) {
                      this.stats.damageDealt += splashDmg;
                      this.stats.score += Math.round(splashDmg * 0.5);
                    }
                    if (otherShip.hp <= 0 && (!otherShip.sinkProgress || otherShip.sinkProgress === 0)) {
                      otherShip.sinkProgress = 0.01;
                      if (!otherShip.isPlayer) this.spawnSalvageOnSink(otherShip);
                      if (this.gameMode === 'team') {
                        if (p.team === 'blue') this.blueKills++;
                        else if (p.team === 'red') this.redKills++;
                      }
                      const kName = p.isPlayerOwned ? (this.player?.name || 'Admiral') : 'Warship';
                      this.killfeed.unshift({
                        id: `kill_${Date.now()}_splash_${Math.random()}`,
                        killerName: kName,
                        victimName: otherShip.name,
                        weapon: isNukeTorp
                          ? 'Nuclear Torpedo Shockwave'
                          : isAirMsl
                          ? 'Air Missile Splash'
                          : 'Cruise Missile Splash',
                        timestamp: Date.now(),
                        isPlayerInvolved: p.isPlayerOwned || otherShip.isPlayer,
                      });
                      if (p.isPlayerOwned) {
                        this.stats.kills++;
                        this.stats.score += 1500;
                        this.addPlayerXp(XP_PER_KILL);
                      } else {
                        const ownerBot = this.bots.find(b => b.id === p.ownerId);
                        if (ownerBot) {
                          ownerBot.kills++;
                          ownerBot.xp += XP_PER_KILL;
                          maybeUpgradeBotShip(ownerBot, SHIP_CLASSES);
                        }
                      }
                    }
                  }
                }
              }
            }

            // Did this blow sink the target ship?
            if (ship.hp <= 0 && (!ship.sinkProgress || ship.sinkProgress === 0)) {
              ship.sinkProgress = 0.01;
              if (!ship.isPlayer) this.spawnSalvageOnSink(ship);
              if (this.gameMode === 'team') {
                if (p.team === 'blue') this.blueKills++;
                else if (p.team === 'red') this.redKills++;
              }
              const killerName = p.isPlayerOwned ? (this.player?.name || 'Admiral') : 'Warship';
              this.killfeed.unshift({
                id: `kill_${Date.now()}`,
                killerName,
                victimName: ship.name,
                weapon: isNukeTorp
                  ? 'Nuclear Poseidon Torpedo'
                  : p.type === 'torpedo'
                  ? '533mm Torpedo'
                  : isAirMsl
                  ? 'Air Micro-Missile'
                  : p.type === 'missile'
                  ? 'Cruise Missile'
                  : `${p.caliber}mm Salvo`,
                timestamp: Date.now(),
                isPlayerInvolved: p.isPlayerOwned || ship.isPlayer,
              });

              if (p.isPlayerOwned) {
                this.stats.kills++;
                this.stats.score += 1500;
                this.addPlayerXp(XP_PER_KILL);
                soundManager.playLevelUp();
              } else {
                const ownerBot = this.bots.find(b => b.id === p.ownerId);
                if (ownerBot) {
                  ownerBot.kills++;
                  ownerBot.xp += XP_PER_KILL;
                  maybeUpgradeBotShip(ownerBot, SHIP_CLASSES);
                }
              }
            }
          }

          const hitIdx = this.projectiles.indexOf(p);
          if (hitIdx >= 0) this.projectiles.splice(hitIdx, 1);
          break;
        }
      }
    }
  }

  private updateOilRigs(dt: number) {
    if (!this.player) return;
    for (const rig of this.oilRigs) {
      const d = dist(this.player.x, this.player.y, rig.x, rig.y);
      if (d < rig.radius * 2.2) {
        if (rig.controllerId !== this.player.id) {
          rig.captureProgress = Math.min(100, rig.captureProgress + dt * 25);
          if (rig.captureProgress >= 100) {
            rig.controllerId = this.player.id;
            rig.controllerName = this.player.name;
            this.stats.oilRigsCaptured++;
            this.stats.score += 1000;
            this.addPlayerXp(300);
            soundManager.playLevelUp();
          }
        } else {
          // Controlled rig gives steady XP and heals player slowly
          this.addPlayerXp(dt * 15);
          this.player.hp = Math.min(this.player.maxHp, this.player.hp + dt * 20);
        }
      }
    }
  }

  private checkCrateCollisions() {
    for (let i = this.crates.length - 1; i >= 0; i--) {
      const c = this.crates[i];
      let collected = false;

      if (this.player && canShipFire(this.player)) {
        const pDef = SHIP_CLASSES[this.player.classId];
        if (dist(this.player.x, this.player.y, c.x, c.y) < pDef.length * 0.4 + c.radius) {
          collected = true;
          this.stats.cratesCollected++;
          this.stats.score += c.xpValue * 2;
          this.addPlayerXp(c.xpValue);
          if (c.hpValue > 0) {
            this.player.hp = Math.min(this.player.maxHp, this.player.hp + c.hpValue);
          }
          soundManager.playPickup();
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

  private addPlayerXp(amount: number) {
    if (!this.player) return;
    this.player.xp += amount;
    const currentDef = SHIP_CLASSES[this.player.classId];

    // Check if multi-choice tier upgrade options are unlocked
    const eligible = getTierUpgradeChoices(currentDef, this.player.xp, SHIP_CLASSES)
      .filter(u => u && this.player!.xp >= u.unlockedAtXp);

    if (eligible.length > 0 && !this.upgradeAvailable) {
      this.upgradeAvailable = true;
      if (this.onUpgradeAvailableCb) {
        this.onUpgradeAvailableCb(eligible);
      }
    }
  }

  public upgradePlayerShip(newClassId: ShipClassId) {
    if (!this.player) return;
    const newDef = SHIP_CLASSES[newClassId];
    if (!newDef) return;

    this.aircraft = this.aircraft.filter(a => a.carrierId !== this.player!.id);
    this.player.classId = newClassId;
    this.player.maxHp = newDef.maxHp;
    this.player.hp = newDef.maxHp;
    this.player.level = newDef.tier;
    this.player.isSubmerged = newDef.canDive ? this.player.isSubmerged : false;
    this.player.missileAmmo = newDef.missileCapacity;
    this.player.missileReloadTimer = 0;
    this.player.decoyCooldown = 0;
    this.player.decoyAmmo = newDef.decoyCapacity;
    this.player.decoyReloadTimer = 0;
    this.player.manualTargetId = undefined;
    this.player.turretStates = newDef.turrets.map(() => ({
      angle: this.player!.heading,
      targetAngle: this.player!.heading,
      cooldownTimer: 0,
    }));
    this.upgradeAvailable = false;
    this.stats.highestClass = newDef.name;
    soundManager.playLevelUp();
  }

  private pushParticle(p: Particle) {
    if (this.particles.length >= this.MAX_PARTICLES) {
      this.particles.shift();
    }
    this.particles.push(p);
  }

  private addWakeParticle(ship: ShipEntity, def: ShipClassDef) {
    if (def.category === 'submarine' && ship.isSubmerged && (ship.diveDepth ?? 0) > 0.6) {
      return;
    }
    const fwdX = Math.cos(ship.heading);
    const fwdY = Math.sin(ship.heading);
    const latX = -fwdY;
    const latY = fwdX;
    const sternX = ship.x - fwdX * (def.length * 0.47);
    const sternY = ship.y - fwdY * (def.length * 0.47);

    const speedSign = ship.speed < 0 ? -1 : 1;
    const washSpeed = Math.min(46, 10 + Math.abs(ship.speed) * 0.34) * speedSign;
    const twinSide = Math.random() < 0.5 ? -1 : 1;
    const lateralOffset = twinSide * def.beam * (0.14 + Math.random() * 0.14);

    this.pushParticle({
      x: sternX + latX * lateralOffset + (Math.random() - 0.5) * 3,
      y: sternY + latY * lateralOffset + (Math.random() - 0.5) * 3,
      vx: -fwdX * washSpeed + latX * (twinSide * (3 + Math.random() * 5)) + (Math.random() - 0.5) * 4,
      vy: -fwdY * washSpeed + latY * (twinSide * (3 + Math.random() * 5)) + (Math.random() - 0.5) * 4,
      life: 0,
      maxLife: 1.45 + Math.random() * 0.55,
      size: 3.2 + Math.random() * 3.8,
      color: 'rgba(224, 242, 254, 0.42)',
      type: 'wake',
      alpha: 0.55,
      expandRate: 5.5,
    });
  }

  private spawnNuclearShockwave(x: number, y: number) {
    const waveSpecs = [
      { color: '#4ade80', maxLife: 0.95, startSize: 18, expandRate: 285 },
      { color: '#22d3ee', maxLife: 0.78, startSize: 12, expandRate: 240 },
      { color: '#f97316', maxLife: 0.62, startSize: 8, expandRate: 195 },
    ];
    for (const w of waveSpecs) {
      this.pushParticle({
        x,
        y,
        vx: 0,
        vy: 0,
        life: 0,
        maxLife: w.maxLife,
        size: w.startSize,
        color: w.color,
        type: 'shockwave',
        alpha: 0.95,
        expandRate: w.expandRate,
      });
    }
  }

  private updateParticles(dt: number) {
    const waterDrag = Math.exp(-2.6 * dt);
    const airDrag = Math.exp(-0.9 * dt);
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.type === 'wake' || p.type === 'bubble' || p.type === 'splash') {
        p.vx *= waterDrag;
        p.vy *= waterDrag;
      } else if (p.type === 'smoke' || p.type === 'fire') {
        p.vx *= airDrag;
        p.vy *= airDrag;
      }
      p.size += dt * (p.expandRate ?? (p.type === 'shockwave' ? 260 : 4));
      p.alpha = Math.max(0, 1 - p.life / p.maxLife);

      if (p.life >= p.maxLife) {
        this.particles.splice(i, 1);
      }
    }
  }

  private spawnSalvageOnSink(ship: ShipEntity) {
    const salvageCount = 3 + Math.floor(Math.random() * 4);
    for (let s = 0; s < salvageCount; s++) {
      this.crates.push({
        id: `salvage_${Date.now()}_${s}`,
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

  public setCheat(key: keyof DevCheats, value: boolean) {
    this.cheats[key] = value;
    if (key === 'godMode' && value && this.player) {
      this.player.hp = this.player.maxHp;
      this.player.sinkProgress = 0;
    }
    if (key === 'infiniteOxygen' && value && this.player) {
      this.player.oxygen = 100;
    }
  }

  public instaUpgradeNextTier() {
    if (!this.player) return;
    const current = SHIP_CLASSES[this.player.classId];
    if (current.upgradeOptions.length > 0) {
      this.upgradePlayerShip(current.upgradeOptions[0]);
    } else {
      this.player.hp = this.player.maxHp;
    }
  }

  public instaSetShipClass(classId: ShipClassId) {
    this.upgradePlayerShip(classId);
  }

  public addDevXp(amount: number) {
    this.addPlayerXp(amount);
    if (this.player) {
      this.stats.score += amount;
    }
  }

  public healPlayerFull() {
    if (this.player) {
      this.player.hp = this.player.maxHp;
      this.player.sinkProgress = 0;
      this.player.oxygen = 100;
    }
  }

  public nukeNearbyEnemies() {
    if (!this.player) return;
    for (const bot of this.bots) {
      if (isFriendlyTarget(this.player.team, bot.team, this.gameMode)) continue;
      const d = dist(this.player.x, this.player.y, bot.x, bot.y);
      if (d < 3500) {
        bot.hp = 0;
        bot.sinkProgress = 0.01;
        this.spawnSalvageOnSink(bot);
      }
    }
    soundManager.playExplosion(true);
    this.screenShake = 8;
  }

  // ================= MULTIPLAYER CLIENT RECONCILIATION =================

  public setMultiplayerMode(enabled: boolean) {
    this.isMultiplayer = enabled;
    this.lastUpgradeSignature = '';
    this.predictionHistory = [];
    this.remoteTargets.clear();
    this.aircraftTargets.clear();
  }

  public clearInputState(): void {
    this.keysPressed.clear();
    this.mobileRudder = 0;
    this.isFiringMain = false;
    this.isFiringTorpedo = false;
  }

  public setLocalThrottle(t: ThrottleSetting): void {
    this.localThrottle = t;
    if (this.player && canShipFire(this.player)) {
      this.player.throttle = t;
    }
  }

  public recordPredictedInputSeq(seq: number): void {
    if (!this.player) return;
    this.predictionHistory.push({
      seq,
      x: this.player.x,
      y: this.player.y,
      heading: this.player.heading,
      speed: this.player.speed,
      rudderAngle: this.player.rudderAngle,
    });
    if (this.predictionHistory.length > 60) {
      this.predictionHistory.splice(0, this.predictionHistory.length - 60);
    }
  }

  public getLocalRudderIntent(): number {
    let steerIntent = 0;
    if (this.keysPressed.has('KeyA') || this.keysPressed.has('ArrowLeft')) steerIntent -= 1;
    if (this.keysPressed.has('KeyD') || this.keysPressed.has('ArrowRight')) steerIntent += 1;
    if (this.mobileRudder !== 0) {
      steerIntent = Math.max(-1, Math.min(1, this.mobileRudder));
    }
    return steerIntent;
  }

  public applyMultiplayerJoined(islands: Island[], oilRigs: OilRig[], mode: GameMode, team: TeamId) {
    this.isMultiplayer = true;
    this.gameMode = mode;
    this.playerTeam = team;
    this.islands = islands;
    this.oilRigs = oilRigs;
    this.projectiles = [];
    this.particles = [];
    this.killfeed = [];
    this.isGameOver = false;
    this.isPaused = false;
    this.upgradeAvailable = false;
    this.lastUpgradeSignature = '';
    this.clearInputState();
    this.localThrottle = 0;
    this.predictionHistory = [];
    this.remoteTargets.clear();
    this.aircraftTargets.clear();
    this.isActive = true;
  }

  public applyMultiplayerSnapshot(snap: {
    ackSeq?: number;
    ships: ShipEntity[];
    projectiles: Projectile[];
    aircraft: Aircraft[];
    oilRigs?: OilRig[];
    crates?: Crate[];
    killfeed?: KillfeedEntry[];
    blueKills: number;
    redKills: number;
    humanCount: number;
    stats: GameStats;
    upgradeChoices: ShipClassId[];
  }) {
    const prevById = new Map<string, ShipEntity>();
    if (this.player) prevById.set(this.player.id, this.player);
    for (const b of this.bots) prevById.set(b.id, b);

    const nextBots: ShipEntity[] = [];
    const activeIds = new Set<string>();
    let nextPlayer: ShipEntity | null = null;

    for (const incoming of snap.ships) {
      activeIds.add(incoming.id);
      if (incoming.isPlayer) {
        const prev = this.player;
        const isFirstOrTeleport =
          !prev ||
          prev.id !== incoming.id ||
          (incoming.sinkProgress ?? 0) > 0 ||
          dist(prev.x, prev.y, incoming.x, incoming.y) > 320;

        if (isFirstOrTeleport) {
          this.predictionHistory = [];
          nextPlayer = {
            ...incoming,
            throttle: canShipFire(incoming) ? this.localThrottle : 0,
          };
        } else {
          // Sequence-matched reconciliation: compare server state against client state at ackSeq
          let errX = 0;
          let errY = 0;
          let errH = 0;
          let errS = 0;

          if (snap.ackSeq && snap.ackSeq > 0) {
            const matchIdx = this.predictionHistory.findIndex(h => h.seq === snap.ackSeq);
            if (matchIdx >= 0) {
              const hist = this.predictionHistory[matchIdx];
              errX = incoming.x - hist.x;
              errY = incoming.y - hist.y;
              errH = angleDiff(hist.heading, incoming.heading);
              errS = incoming.speed - hist.speed;
              this.predictionHistory.splice(0, matchIdx + 1);
            } else {
              this.predictionHistory = this.predictionHistory.filter(h => h.seq > snap.ackSeq!);
            }
          } else {
            // Fallback gentle check before first input ack
            const d = dist(prev.x, prev.y, incoming.x, incoming.y);
            if (d > 25) {
              errX = incoming.x - prev.x;
              errY = incoming.y - prev.y;
              errH = angleDiff(prev.heading, incoming.heading);
              errS = incoming.speed - prev.speed;
            }
          }

          const errDist = Math.hypot(errX, errY);
          let resolvedX = prev.x;
          let resolvedY = prev.y;
          let resolvedHeading = prev.heading;
          let resolvedSpeed = prev.speed;
          let resolvedRudder = prev.rudderAngle;

          if (errDist > 140) {
            // Large desync (e.g. obstacle push): snap cleanly
            resolvedX = incoming.x;
            resolvedY = incoming.y;
            resolvedHeading = incoming.heading;
            resolvedSpeed = incoming.speed;
            resolvedRudder = incoming.rudderAngle;
            this.predictionHistory = [];
          } else if (errDist > 3 || Math.abs(errH) > 0.03) {
            // Smoothly bleed out small drift without backward jitter
            resolvedX += errX * 0.25;
            resolvedY += errY * 0.25;
            resolvedHeading = normalizeAngle(resolvedHeading + errH * 0.25);
            resolvedSpeed += errS * 0.25;
          }

          // Preserve local smooth turret aim angles while taking authoritative reload cooldowns
          const sameClass = prev.classId === incoming.classId;
          const mergedTurrets =
            sameClass && prev.turretStates.length === incoming.turretStates.length
              ? incoming.turretStates.map((st, idx) => ({
                  ...st,
                  angle: prev.turretStates[idx]?.angle ?? st.angle,
                }))
              : incoming.turretStates;

          if (prev && incoming.hp < prev.hp && (!incoming.sinkProgress || incoming.sinkProgress === 0)) {
            this.screenShake = Math.min(8, this.screenShake + 4);
          }

          nextPlayer = {
            ...incoming,
            x: resolvedX,
            y: resolvedY,
            heading: resolvedHeading,
            speed: resolvedSpeed,
            rudderAngle: resolvedRudder,
            throttle: canShipFire(incoming) ? this.localThrottle : 0,
            turretStates: mergedTurrets,
          };
        }
      } else {
        // Store authoritative target for smooth 60 FPS remote interpolation
        this.remoteTargets.set(incoming.id, {
          x: incoming.x,
          y: incoming.y,
          heading: incoming.heading,
          speed: incoming.speed,
          rudderAngle: incoming.rudderAngle,
          age: 0,
        });

        const prev = prevById.get(incoming.id);
        if (!prev || dist(prev.x, prev.y, incoming.x, incoming.y) > 320) {
          nextBots.push(incoming);
        } else {
          nextBots.push({
            ...incoming,
            x: prev.x,
            y: prev.y,
            heading: prev.heading,
          });
        }
      }
    }

    for (const id of this.remoteTargets.keys()) {
      if (!activeIds.has(id)) {
        this.remoteTargets.delete(id);
      }
    }

    // Smooth projectile convergence instead of snapping positions every server packet
    const prevProjById = new Map<string, Projectile>();
    for (const p of this.projectiles) prevProjById.set(p.id, p);
    const nextProjectiles = snap.projectiles.map(incoming => {
      const prev = prevProjById.get(incoming.id);
      if (!prev || dist(prev.x, prev.y, incoming.x, incoming.y) > 120) {
        return incoming;
      }
      return {
        ...incoming,
        x: prev.x + (incoming.x - prev.x) * 0.45,
        y: prev.y + (incoming.y - prev.y) * 0.45,
      };
    });

    // Smooth aircraft convergence for carrier jets and helicopters
    const prevAirById = new Map<string, Aircraft>();
    for (const a of this.aircraft) prevAirById.set(a.id, a);
    const activeAirIds = new Set<string>();
    const nextAircraft = snap.aircraft.map(incoming => {
      activeAirIds.add(incoming.id);
      this.aircraftTargets.set(incoming.id, {
        x: incoming.x,
        y: incoming.y,
        heading: incoming.heading,
        speed: incoming.speed,
        age: 0,
      });
      const prev = prevAirById.get(incoming.id);
      if (!prev || dist(prev.x, prev.y, incoming.x, incoming.y) > 260) {
        return incoming;
      }
      return {
        ...incoming,
        x: prev.x,
        y: prev.y,
        heading: prev.heading,
      };
    });
    for (const id of this.aircraftTargets.keys()) {
      if (!activeAirIds.has(id)) {
        this.aircraftTargets.delete(id);
      }
    }

    this.player = nextPlayer ?? this.player;
    this.bots = nextBots;
    this.projectiles = nextProjectiles;
    this.aircraft = nextAircraft;
    if (snap.oilRigs) this.oilRigs = snap.oilRigs;
    if (snap.crates) this.crates = snap.crates;
    if (snap.killfeed) this.killfeed = snap.killfeed;
    this.blueKills = snap.blueKills;
    this.redKills = snap.redKills;
    this.remoteHumanCount = snap.humanCount;
    this.stats = snap.stats;

    const sig = snap.upgradeChoices.join(',');
    const hasChoices = snap.upgradeChoices.length > 0;
    this.upgradeAvailable = hasChoices;
    if (hasChoices && sig !== this.lastUpgradeSignature) {
      this.lastUpgradeSignature = sig;
      const defs = snap.upgradeChoices
        .map(id => SHIP_CLASSES[id])
        .filter((d): d is ShipClassDef => !!d);
      if (defs.length > 0 && this.onUpgradeAvailableCb) {
        this.onUpgradeAvailableCb(defs);
      }
    } else if (!hasChoices) {
      this.lastUpgradeSignature = '';
    }
  }

  public handleMultiplayerSoundEvent(
    event: string,
    x?: number,
    y?: number,
    caliber?: number
  ) {
    switch (event) {
      case 'cannon':
        soundManager.playCannonShot(caliber || 127);
        break;
      case 'ciws':
        soundManager.playCiwsShot();
        break;
      case 'torpedo':
        soundManager.playTorpedoLaunch();
        break;
      case 'missile_launch':
        soundManager.playMissileLaunch();
        break;
      case 'missile_hit':
        soundManager.playMissileDetonation();
        if (x !== undefined && y !== undefined) {
          this.pushParticle({
            x,
            y,
            vx: 0,
            vy: 0,
            life: 0,
            maxLife: 0.46,
            size: 18,
            color: '#f97316',
            type: 'fire',
            alpha: 1.0,
            expandRate: 34,
          });
          this.pushParticle({
            x,
            y,
            vx: 0,
            vy: 0,
            life: 0,
            maxLife: 0.42,
            size: 10,
            color: 'rgba(251, 146, 60, 0.85)',
            type: 'shockwave',
            alpha: 0.9,
            expandRate: 150,
          });
          for (let sp = 0; sp < 10; sp++) {
            this.pushParticle({
              x,
              y,
              vx: (Math.random() - 0.5) * 140,
              vy: (Math.random() - 0.5) * 140,
              life: 0,
              maxLife: 0.55,
              size: 4 + Math.random() * 5,
              color: '#f97316',
              type: 'spark',
              alpha: 1.0,
            });
          }
        }
        break;
      case 'nuclear_hit':
        soundManager.playExplosion(true);
        if (x !== undefined && y !== undefined) {
          this.spawnNuclearShockwave(x, y);
          this.pushParticle({
            x,
            y,
            vx: 0,
            vy: 0,
            life: 0,
            maxLife: 0.85,
            size: 32,
            color: '#4ade80',
            type: 'fire',
            alpha: 1.0,
            expandRate: 62,
          });
          for (let sp = 0; sp < 26; sp++) {
            this.pushParticle({
              x,
              y,
              vx: (Math.random() - 0.5) * 260,
              vy: (Math.random() - 0.5) * 260,
              life: 0,
              maxLife: 1.05,
              size: 4 + Math.random() * 10,
              color: sp % 3 === 0 ? '#22d3ee' : sp % 3 === 1 ? '#4ade80' : '#f97316',
              type: 'spark',
              alpha: 1.0,
            });
          }
        }
        break;
      case 'explosion':
        soundManager.playExplosion(false);
        if (x !== undefined && y !== undefined) {
          this.pushParticle({
            x,
            y,
            vx: 0,
            vy: 0,
            life: 0,
            maxLife: 0.34,
            size: 10,
            color: '#f97316',
            type: 'fire',
            alpha: 0.95,
            expandRate: 26,
          });
          for (let sp = 0; sp < 5; sp++) {
            this.pushParticle({
              x,
              y,
              vx: (Math.random() - 0.5) * 80,
              vy: (Math.random() - 0.5) * 80,
              life: 0,
              maxLife: 0.4,
              size: 3 + Math.random() * 4,
              color: '#f97316',
              type: 'spark',
              alpha: 1.0,
            });
          }
        }
        break;
      case 'sink':
        soundManager.playExplosion(true);
        break;
      case 'level_up':
        soundManager.playLevelUp();
        break;
      case 'pickup':
        soundManager.playPickup();
        break;
      case 'dive':
        soundManager.playKlaxon();
        break;
      case 'bell':
        soundManager.playEngineBell();
        break;
      case 'aa_intercept':
        soundManager.playCiwsShot();
        if (x !== undefined && y !== undefined) {
          for (let sp = 0; sp < 6; sp++) {
            this.particles.push({
              x,
              y,
              vx: (Math.random() - 0.5) * 120,
              vy: (Math.random() - 0.5) * 120,
              life: 0,
              maxLife: 0.45,
              size: 3 + Math.random() * 4,
              color: '#38bdf8',
              type: 'spark',
              alpha: 1,
            });
          }
        }
        break;
      case 'decoy':
        soundManager.playTorpedoLaunch();
        break;
      default:
        break;
    }
  }

  private updateMultiplayerClient(dt: number) {
    // 1. Local Player Ship: full 60 FPS client-side prediction using shared physics
    if (this.player) {
      const p = this.player;
      const def = SHIP_CLASSES[p.classId];
      if (def) {
        if (p.sinkProgress && p.sinkProgress > 0) {
          p.sinkProgress = Math.min(1, p.sinkProgress + dt * 0.22);
          p.listAngle = (p.listAngle ?? 0) + dt * 0.15;
        } else {
          if (canShipFire(p)) {
            p.throttle = this.localThrottle;
            updateShipRudder(p, def, this.getLocalRudderIntent(), dt);
            if ((p.spawnProtectionTimer ?? 0) > 0) {
              p.spawnProtectionTimer = Math.max(0, (p.spawnProtectionTimer ?? 0) - dt);
            }
          }
          updateShipKinematics(p, def, dt);
          resolveObstacleCollisions(p, def, this.islands, this.oilRigs);
          if (Math.abs(p.speed) > 25 && Math.random() < 0.35) {
            this.addWakeParticle(p, def);
          }
          if (p.smokeActive && Math.random() < 0.35) {
            this.particles.push({
              x: p.x + (Math.random() - 0.5) * 40,
              y: p.y + (Math.random() - 0.5) * 40,
              vx: (Math.random() - 0.5) * 10,
              vy: (Math.random() - 0.5) * 10,
              life: 0,
              maxLife: 2.5,
              size: 32 + Math.random() * 20,
              color: 'rgba(203, 213, 225, 0.45)',
              type: 'smoke',
              alpha: 0.75,
            });
          }
        }

        // Smoothly aim local player's turrets immediately toward cursor
        if (canShipFire(p)) {
          def.turrets.forEach((turretDef, idx) => {
            const st = p.turretStates[idx];
            if (!st) return;
            const cos = Math.cos(p.heading);
            const sin = Math.sin(p.heading);
            const wx = p.x + cos * turretDef.xOffset - sin * turretDef.yOffset;
            const wy = p.y + sin * turretDef.xOffset + cos * turretDef.yOffset;
            const targetA = Math.atan2(this.mouseWorld.y - wy, this.mouseWorld.x - wx);
            const diff = angleDiff(st.angle, targetA);
            const maxTurn = turretDef.rotationSpeed * dt;
            st.angle = Math.abs(diff) < maxTurn ? targetA : normalizeAngle(st.angle + Math.sign(diff) * maxTurn);
          });
        }
      }
    }

    // 2. Remote Ships (Humans & AI): smooth 60 FPS extrapolation + convergence to latest server target
    const convergeAlpha = 1 - Math.exp(-12 * dt);
    for (const s of this.bots) {
      const def = SHIP_CLASSES[s.classId];
      if (!def) continue;
      if (s.sinkProgress && s.sinkProgress > 0) {
        s.sinkProgress = Math.min(1, s.sinkProgress + dt * 0.22);
        s.listAngle = (s.listAngle ?? 0) + dt * 0.15;
      } else {
        const target = this.remoteTargets.get(s.id);
        if (target) {
          if (target.age < 0.25) {
            const stepDt = Math.min(dt, 0.25 - target.age);
            target.age += stepDt;
            target.x = Math.max(20, Math.min(WORLD_SIZE - 20, target.x + Math.cos(target.heading) * target.speed * stepDt));
            target.y = Math.max(20, Math.min(WORLD_SIZE - 20, target.y + Math.sin(target.heading) * target.speed * stepDt));
          }
          s.x += (target.x - s.x) * convergeAlpha;
          s.y += (target.y - s.y) * convergeAlpha;
          const hDiff = angleDiff(s.heading, target.heading);
          s.heading = normalizeAngle(s.heading + hDiff * convergeAlpha);
        } else {
          s.x = Math.max(20, Math.min(WORLD_SIZE - 20, s.x + Math.cos(s.heading) * s.speed * dt));
          s.y = Math.max(20, Math.min(WORLD_SIZE - 20, s.y + Math.sin(s.heading) * s.speed * dt));
        }

        if (Math.abs(s.speed) > 25 && Math.random() < 0.15) {
          this.addWakeParticle(s, def);
        }
        if (s.smokeActive && Math.random() < 0.35) {
          this.particles.push({
            x: s.x + (Math.random() - 0.5) * 40,
            y: s.y + (Math.random() - 0.5) * 40,
            vx: (Math.random() - 0.5) * 10,
            vy: (Math.random() - 0.5) * 10,
            life: 0,
            maxLife: 2.5,
            size: 32 + Math.random() * 20,
            color: 'rgba(203, 213, 225, 0.45)',
            type: 'smoke',
            alpha: 0.75,
          });
        }
      }
    }

    // 3. Smooth 60 FPS extrapolation + convergence for carrier helicopters & jets
    const airAlpha = 1 - Math.exp(-15 * dt);
    for (const a of this.aircraft) {
      const target = this.aircraftTargets.get(a.id);
      if (target) {
        if (target.age < 0.25) {
          const stepDt = Math.min(dt, 0.25 - target.age);
          target.age += stepDt;
          target.x = Math.max(0, Math.min(WORLD_SIZE, target.x + Math.cos(target.heading) * target.speed * stepDt));
          target.y = Math.max(0, Math.min(WORLD_SIZE, target.y + Math.sin(target.heading) * target.speed * stepDt));
        }
        a.x += (target.x - a.x) * airAlpha;
        a.y += (target.y - a.y) * airAlpha;
        a.heading = normalizeAngle(a.heading + angleDiff(a.heading, target.heading) * airAlpha);
      } else {
        a.x += Math.cos(a.heading) * a.speed * dt;
        a.y += Math.sin(a.heading) * a.speed * dt;
      }
    }

    for (const p of this.projectiles) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.type === 'torpedo' && Math.random() < (p.isNuclear ? 0.6 : 0.35)) {
        this.particles.push({
          x: p.x,
          y: p.y,
          vx: (Math.random() - 0.5) * 6,
          vy: (Math.random() - 0.5) * 6,
          life: 0,
          maxLife: p.isNuclear ? 0.9 : 0.7,
          size: p.isNuclear ? 4.2 + Math.random() * 3.5 : 3 + Math.random() * 3,
          color: p.isNuclear ? 'rgba(34, 211, 238, 0.75)' : 'rgba(255, 255, 255, 0.7)',
          type: 'bubble',
          alpha: p.isNuclear ? 0.85 : 0.7,
        });
      } else if (p.type === 'missile' || p.type === 'air_missile') {
        const isAirMsl = p.type === 'air_missile';
        this.particles.push({
          x: p.x - Math.cos(p.heading) * (isAirMsl ? 6 : 14),
          y: p.y - Math.sin(p.heading) * (isAirMsl ? 6 : 14),
          vx: (Math.random() - 0.5) * 16 - Math.cos(p.heading) * 32,
          vy: (Math.random() - 0.5) * 16 - Math.sin(p.heading) * 32,
          life: 0,
          maxLife: isAirMsl ? 0.35 : 0.5,
          size: isAirMsl ? 2.4 + Math.random() * 2 : 5 + Math.random() * 5,
          color: Math.random() < 0.4 ? '#f97316' : 'rgba(226, 232, 240, 0.8)',
          type: 'smoke',
          alpha: isAirMsl ? 0.7 : 0.85,
        });
      }
    }

    this.updateParticles(dt);
  }
}
