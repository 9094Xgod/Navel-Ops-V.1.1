/**
 * NavalOps.io - Massive Tactical Naval Combat Types
 */

export type ShipClassId =
  // Tier 1
  | 'patrol_boat'
  // Tier 2
  | 'torpedo_boat'
  | 'gunboat'
  // Tier 3
  | 'corvette'
  | 'attack_sub_i'
  | 'minelayer'
  // Tier 4
  | 'destroyer'
  | 'missile_frigate'
  | 'hunter_sub_ii'
  // Tier 5
  | 'heavy_cruiser'
  | 'battlecruiser'
  // Tier 6 (Capital)
  | 'battleship'
  | 'aircraft_carrier'
  | 'arsenal_ship'
  // Tier 7 (Supremacy)
  | 'ford_carrier'
  | 'ohio_sub'
  | 'burke_destroyer'
  // Tier 8 (Apex)
  | 'zumwalt_destroyer'
  | 'rf_varyag'
  | 'rf_belgorod';

export type ShipCategory = 'surface' | 'submarine' | 'carrier';

export type AircraftType =
  | 'fighter'
  | 'torpedo_bomber'
  | 'seahawk_heli'
  | 'super_hornet';

export interface CarrierAirWingDef {
  helicopters: number;
  jets: number;
  helicopterType?: AircraftType;
  jetType: AircraftType;
  launchInterval: number; // seconds between deck launches
}

export interface TurretDef {
  xOffset: number; // offset from ship center along length (+ bow, - stern)
  yOffset: number; // offset across beam (+ right, - left)
  type: 'main_battery' | 'secondary' | 'torpedo_tube' | 'nuclear_torpedo' | 'missile_cell' | 'ciws' | 'aa_missile';
  label?: string; // optional launcher slot label e.g. 'Launcher A'
  caliberMm: number;
  barrels: number;
  rotationSpeed: number; // rad/s
  arcMin: number; // allowed firing angle relative to ship bow (e.g. -Math.PI to Math.PI)
  arcMax: number;
  reloadTime: number; // seconds
  damage: number;
  projectileSpeed: number;
  range: number;
  inaccuracyRad: number;
  burstCount?: number;
}

export interface ShipClassDef {
  id: ShipClassId;
  name: string;
  tier: number;
  category: ShipCategory;
  description: string;
  unlockedAtXp: number;
  upgradeOptions: ShipClassId[];
  // Physical dimensions & stats
  length: number;
  beam: number; // width
  maxHp: number;
  armor: number; // damage reduction multiplier (0.1 to 0.5)
  topSpeedKnots: number; // converted to world speed
  acceleration: number;
  reverseSpeedKnots: number;
  turnRate: number; // rad/sec
  rudderResponse: number;
  // Radar / Sonar
  viewRange: number;
  radarRange: number;
  sonarRange: number;
  // Visuals
  hullColor: string;
  deckColor: string;
  cabinColor: string;
  turrets: TurretDef[];
  hasSmoke: boolean;
  canDive?: boolean;
  maxSquadrons?: number; // legacy/summary aircraft count
  airWing?: CarrierAirWingDef;
  missileCapacity?: number; // e.g. 24 for USS Ohio
  missileReloadInterval?: number; // seconds to reload 1 missile
  canLaunchMissilesSubmerged?: boolean;
  hasDecoy?: boolean; // anti-guiding torpedo countermeasure
  decoyCapacity?: number; // e.g. 3 decoys for RF Belgorod
  decoyReloadInterval?: number; // seconds per decoy charge (e.g. 30s)
}

export interface TurretState {
  angle: number; // world angle
  targetAngle: number;
  cooldownTimer: number;
  burstRemaining?: number;
  burstIntervalTimer?: number;
}

export type ThrottleSetting = -1 | 0 | 1 | 2 | 3 | 4; // Astern, Stop, Slow, Half, Full, Flank

export type TeamId = 'none' | 'blue' | 'red';
export type GameMode = 'ffa' | 'team';

export interface DevCheats {
  godMode: boolean;
  infiniteAmmo: boolean;
  hyperSpeed: boolean;
  radarAlwaysVisible: boolean;
  infiniteOxygen: boolean;
}

export interface ShipEntity {
  id: string;
  name: string;
  isPlayer: boolean;
  isHuman?: boolean;
  isAi: boolean;
  team: TeamId;
  classId: ShipClassId;
  x: number;
  y: number;
  heading: number; // radians (0 = East, Math.PI/2 = South)
  speed: number;
  rudderAngle: number; // -1 (port) to +1 (starboard)
  throttle: ThrottleSetting;
  hp: number;
  maxHp: number;
  xp: number;
  level: number;
  score: number;
  kills: number;
  sunkTime?: number;
  sinkProgress?: number; // 0 (alive) to 1 (sunk underwater)
  listAngle?: number; // tilt roll angle as taking water
  
  // Submarine specific
  isSubmerged?: boolean;
  diveDepth?: number; // 0 (surface) to 1 (deep)
  oxygen?: number; // 100 max
  
  // Tactical tools & special magazines
  spawnProtectionTimer?: number;
  smokeCooldown: number;
  smokeActive: boolean;
  smokeDuration: number;
  missileAmmo?: number; // e.g., 24-missile rack on USS Ohio
  missileReloadTimer?: number;
  decoyCooldown?: number;
  decoyAmmo?: number; // multi-charge decoy magazine (e.g. 3 on RF Belgorod)
  decoyReloadTimer?: number;
  manualTargetId?: string; // Player-marked strike target for carrier aircraft
  collisionCooldown?: number; // Throttles enemy ramming damage ticks
  
  // Weapons
  turretStates: TurretState[];
  torpedoCooldown: number;
  missileCooldown: number;
  aircraftCooldown: number;

  // AI behavior variables
  aiTargetId?: string;
  aiPatrolTarget?: { x: number; y: number };
  aiStateTimer?: number;
  aiBehaviorMode?: 'patrol' | 'combat' | 'flee' | 'scavenge';
  aiEvadingTorpedo?: boolean;
}

export interface Projectile {
  id: string;
  ownerId: string;
  isPlayerOwned: boolean;
  team: TeamId;
  type: 'shell' | 'torpedo' | 'missile' | 'air_missile' | 'aa_missile' | 'decoy' | 'depth_charge';
  x: number;
  y: number;
  vx: number;
  vy: number;
  heading: number;
  speed: number;
  damage: number;
  rangeRemaining: number;
  caliber: number;
  targetDepth?: number; // for depth charges or torpedoes
  homingTargetId?: string; // target ship, aircraft, missile, or decoy ID
  homingKind?: 'ship' | 'aircraft' | 'missile' | 'decoy';
  isHoming?: boolean;
  isAa?: boolean;
  isNuclear?: boolean; // RF Belgorod nuclear-powered torpedo
  attractRadius?: number; // for anti-guiding decoy projectiles
  hp?: number; // Missile hit points (T3-5: 100, T6-7: 150, T8: 200)
  maxHp?: number;
  age: number;
  maxAge: number;
}

export interface Aircraft {
  id: string;
  carrierId: string;
  team: TeamId;
  isPlayerOwned: boolean;
  type: AircraftType;
  x: number;
  y: number;
  heading: number;
  speed: number;
  hp: number;
  maxHp: number;
  targetShipId?: string;
  weaponCooldown: number;
  orbitAngle: number;
  payloadLoaded: boolean;
  returningToCarrier: boolean;
  altitude: number; // 0 to 1
}

export interface Crate {
  id: string;
  x: number;
  y: number;
  type: 'ammo' | 'repair' | 'oil_barrel' | 'gold_chest' | 'salvage';
  xpValue: number;
  hpValue: number;
  radius: number;
  bobPhase: number;
}

export interface Island {
  id: string;
  x: number;
  y: number;
  radius: number;
  type: 'tropical' | 'atoll' | 'rock' | 'arctic_berg';
  points: { x: number; y: number }[]; // polygon vertices
  foliage?: { x: number; y: number; r: number; color: string }[];
}

export interface OilRig {
  id: string;
  name: string;
  x: number;
  y: number;
  radius: number;
  controllerId?: string;
  controllerName?: string;
  captureProgress: number; // -100 to +100
  turretsRemaining: number;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
  type: 'smoke' | 'fire' | 'wake' | 'splash' | 'bubble' | 'spark' | 'shockwave';
  alpha: number;
  expandRate?: number;
}

export interface KillfeedEntry {
  id: string;
  killerName: string;
  victimName: string;
  weapon: string;
  timestamp: number;
  isPlayerInvolved: boolean;
}

export interface GameStats {
  score: number;
  kills: number;
  damageDealt: number;
  damageTaken: number;
  cratesCollected: number;
  oilRigsCaptured: number;
  distanceTraveled: number;
  timeSurvivedSeconds: number;
  highestClass: string;
}
