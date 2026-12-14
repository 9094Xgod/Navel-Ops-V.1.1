"""
NavalOps.io - Massive Tactical Naval Combat Data Models (Python Port)
"""

from dataclasses import dataclass, field
from typing import Dict, List, Literal, Optional, Tuple

ShipClassId = Literal[
    "patrol_boat",
    "torpedo_boat",
    "gunboat",
    "corvette",
    "attack_sub_i",
    "minelayer",
    "destroyer",
    "missile_frigate",
    "hunter_sub_ii",
    "heavy_cruiser",
    "battlecruiser",
    "battleship",
    "aircraft_carrier",
    "arsenal_ship",
]

ShipCategory = Literal["surface", "submarine", "carrier"]
TurretType = Literal["main_battery", "secondary", "torpedo_tube", "missile_cell", "ciws"]
ThrottleSetting = Literal[-1, 0, 1, 2, 3, 4]
TeamId = Literal["none", "blue", "red"]
GameMode = Literal["ffa", "team"]
ProjectileType = Literal["shell", "torpedo", "missile", "depth_charge"]


@dataclass
class TurretDef:
    x_offset: float
    y_offset: float
    type: TurretType
    caliber_mm: int
    barrels: int
    rotation_speed: float
    arc_min: float
    arc_max: float
    reload_time: float
    damage: float
    projectile_speed: float
    range: float
    inaccuracy_rad: float
    burst_count: Optional[int] = None


@dataclass
class ShipClassDef:
    id: ShipClassId
    name: str
    tier: int
    category: ShipCategory
    description: str
    unlocked_at_xp: int
    upgrade_options: List[ShipClassId]
    length: float
    beam: float
    max_hp: float
    armor: float
    top_speed_knots: float
    acceleration: float
    reverse_speed_knots: float
    turn_rate: float
    rudder_response: float
    view_range: float
    radar_range: float
    sonar_range: float
    hull_color: str
    deck_color: str
    cabin_color: str
    turrets: List[TurretDef]
    has_smoke: bool
    can_dive: bool = False
    max_squadrons: int = 0


@dataclass
class TurretState:
    angle: float
    target_angle: float
    cooldown_timer: float = 0.0
    burst_remaining: int = 0
    burst_interval_timer: float = 0.0


@dataclass
class DevCheats:
    god_mode: bool = False
    infinite_ammo: bool = False
    hyper_speed: bool = False
    radar_always_visible: bool = False
    infinite_oxygen: bool = False


@dataclass
class ShipEntity:
    id: str
    name: str
    is_player: bool
    is_ai: bool
    team: TeamId
    class_id: ShipClassId
    x: float
    y: float
    heading: float
    speed: float
    rudder_angle: float
    throttle: ThrottleSetting
    hp: float
    max_hp: float
    xp: float
    level: int
    score: int
    kills: int
    smoke_cooldown: float = 0.0
    smoke_active: bool = False
    smoke_duration: float = 0.0
    turret_states: List[TurretState] = field(default_factory=list)
    torpedo_cooldown: float = 0.0
    missile_cooldown: float = 0.0
    aircraft_cooldown: float = 0.0
    sunk_time: Optional[float] = None
    sink_progress: float = 0.0
    list_angle: float = 0.0
    is_submerged: bool = False
    dive_depth: float = 0.0
    oxygen: float = 100.0
    spawn_protection_timer: float = 0.0
    ai_target_id: Optional[str] = None
    ai_patrol_target: Optional[Tuple[float, float]] = None
    ai_state_timer: float = 0.0
    ai_behavior_mode: str = "patrol"
    ai_evading_torpedo: bool = False


@dataclass
class Projectile:
    id: str
    owner_id: str
    is_player_owned: bool
    team: TeamId
    type: ProjectileType
    x: float
    y: float
    vx: float
    vy: float
    heading: float
    speed: float
    damage: float
    range_remaining: float
    caliber: int
    age: float
    max_age: float
    target_depth: Optional[float] = None
    homing_target_id: Optional[str] = None


@dataclass
class Aircraft:
    id: str
    carrier_id: str
    is_player_owned: bool
    type: Literal["fighter", "torpedo_bomber"]
    x: float
    y: float
    heading: float
    speed: float
    hp: float
    max_hp: float
    payload_loaded: bool = True
    returning_to_carrier: bool = False
    altitude: float = 1.0
    target_ship_id: Optional[str] = None


@dataclass
class Crate:
    id: str
    x: float
    y: float
    type: Literal["ammo", "repair", "oil_barrel", "gold_chest", "salvage"]
    xp_value: int
    hp_value: int
    radius: float
    bob_phase: float


@dataclass
class Island:
    id: str
    x: float
    y: float
    radius: float
    type: Literal["tropical", "atoll", "rock", "arctic_berg"]
    points: List[Tuple[float, float]]
    foliage: List[Tuple[float, float, float, str]] = field(default_factory=list)


@dataclass
class OilRig:
    id: str
    name: str
    x: float
    y: float
    radius: float
    capture_progress: float = 0.0
    turrets_remaining: int = 2
    controller_id: Optional[str] = None
    controller_name: Optional[str] = None


@dataclass
class Particle:
    x: float
    y: float
    vx: float
    vy: float
    life: float
    max_life: float
    size: float
    color: str
    type: Literal["smoke", "fire", "wake", "splash", "bubble", "spark"]
    alpha: float


@dataclass
class KillfeedEntry:
    id: str
    killer_name: str
    victim_name: str
    weapon: str
    timestamp: float
    is_player_involved: bool


@dataclass
class GameStats:
    score: int = 0
    kills: int = 0
    damage_dealt: float = 0.0
    damage_taken: float = 0.0
    crates_collected: int = 0
    oil_rigs_captured: int = 0
    distance_traveled: float = 0.0
    time_survived_seconds: int = 0
    highest_class: str = "PT-109 Patrol Boat"
