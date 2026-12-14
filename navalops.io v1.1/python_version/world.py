"""
World Generation & Entity Population (Python Port)
"""

import math
import random
import time
from typing import List, Optional, Tuple
from .models import Crate, GameMode, Island, OilRig, ShipClassId, ShipEntity, TeamId, TurretState
from .physics import WORLD_SIZE
from .ships import SHIP_CLASSES

BOT_NAMES = [
    "USS Missouri",
    "HMS Warspite",
    "IJN Yamato",
    "KMS Bismarck",
    "USS Enterprise",
    "HMS Dreadnought",
    "KMS Prinz Eugen",
    "USS Fletcher",
    "Red October",
    "HMS Hood",
    "USS Iowa",
    "USS Seawolf",
    "K-19 Widowmaker",
    "IJN Musashi",
    "HMS Vanguard",
    "USS Wisconsin",
    "USS Nautilus",
    "Ghost Cruiser",
    "Corsair Raider",
    "Iron Duke",
    "USS Zumwalt",
    "HMS Defiance",
    "Leviathan 9",
    "Poseidon Prime",
    "Sovereign Wave",
    "Viper Strike",
    "Neptune Wrath",
    "Kraken Claw",
    "Shadow Stalker",
    "Northern Storm",
    "Pacific Sentinel",
    "Atlantic Guard",
    "Corsair 7",
    "Nautilus-X",
    "Ticonderoga",
]


def generate_world_islands() -> List[Island]:
    islands: List[Island] = []
    island_count = 32
    min_spacing = 1200.0
    attempts = 0

    while len(islands) < island_count and attempts < 1000:
        attempts += 1
        x = 1200.0 + random.random() * (WORLD_SIZE - 2400)
        y = 1200.0 + random.random() * (WORLD_SIZE - 2400)
        radius = 120.0 + random.random() * 260

        too_close = False
        for other in islands:
            if math.hypot(x - other.x, y - other.y) < min_spacing + radius + other.radius:
                too_close = True
                break
        if too_close:
            continue

        vertex_count = 12 + random.randint(0, 7)
        points: List[Tuple[float, float]] = []
        for i in range(vertex_count):
            angle = (i / vertex_count) * math.pi * 2
            r = radius * (
                0.8
                + math.sin(angle * 3 + attempts) * 0.2
                + (random.random() - 0.5) * 0.15
            )
            points.append((x + math.cos(angle) * r, y + math.sin(angle) * r))

        foliage_count = 8 + random.randint(0, 11)
        tree_colors = ["#15803d", "#166534", "#14532d", "#22c55e"]
        foliage: List[Tuple[float, float, float, str]] = []
        for _ in range(foliage_count):
            dist_ratio = random.random() * 0.7
            a = random.random() * math.pi * 2
            foliage.append(
                (
                    x + math.cos(a) * (radius * dist_ratio),
                    y + math.sin(a) * (radius * dist_ratio),
                    14.0 + random.random() * 16,
                    random.choice(tree_colors),
                )
            )

        island_type: str = "tropical"
        if y < WORLD_SIZE * 0.2:
            island_type = "arctic_berg"
        elif random.random() < 0.3:
            island_type = "atoll"
        elif random.random() < 0.25:
            island_type = "rock"

        islands.append(
            Island(
                id=f"island_{len(islands)}",
                x=x,
                y=y,
                radius=radius,
                type=island_type,  # type: ignore[arg-type]
                points=points,
                foliage=foliage,
            )
        )

    return islands


def generate_oil_rigs() -> List[OilRig]:
    positions = [
        (WORLD_SIZE * 0.25, WORLD_SIZE * 0.25, "Deepsea Platform Alpha"),
        (WORLD_SIZE * 0.75, WORLD_SIZE * 0.25, "Naval Outpost Bravo"),
        (WORLD_SIZE * 0.5, WORLD_SIZE * 0.5, "Central Citadel Rig"),
        (WORLD_SIZE * 0.25, WORLD_SIZE * 0.75, "Reef Station Charlie"),
        (WORLD_SIZE * 0.75, WORLD_SIZE * 0.75, "Southern Bastion Delta"),
        (WORLD_SIZE * 0.5, WORLD_SIZE * 0.2, "Arctic Drill Station"),
        (WORLD_SIZE * 0.2, WORLD_SIZE * 0.5, "Archipelago Terminal"),
        (WORLD_SIZE * 0.8, WORLD_SIZE * 0.5, "East Maritime Fortress"),
    ]

    rigs: List[OilRig] = []
    for i, (x, y, name) in enumerate(positions):
        rigs.append(
            OilRig(
                id=f"rig_{i}",
                name=name,
                x=x,
                y=y,
                radius=95.0,
                capture_progress=0.0,
                turrets_remaining=2,
            )
        )
    return rigs


def generate_initial_crates(count: int = 180) -> List[Crate]:
    crates: List[Crate] = []
    crate_types = ("ammo", "repair", "oil_barrel", "gold_chest", "salvage")
    now_ms = int(time.time() * 1000)

    for i in range(count):
        ctype = random.choice(crate_types)
        xp = 80
        hp = 0
        if ctype == "repair":
            hp = 180
            xp = 40
        elif ctype == "gold_chest":
            xp = 350
        elif ctype == "oil_barrel":
            xp = 150

        crates.append(
            Crate(
                id=f"crate_{i}_{now_ms}",
                x=600.0 + random.random() * (WORLD_SIZE - 1200),
                y=600.0 + random.random() * (WORLD_SIZE - 1200),
                type=ctype,  # type: ignore[arg-type]
                xp_value=xp,
                hp_value=hp,
                radius=16.0,
                bob_phase=random.random() * math.pi * 2,
            )
        )
    return crates


def create_player_ship(
    player_name: str = "Admiral", team: TeamId = "blue"
) -> ShipEntity:
    ship_def = SHIP_CLASSES["patrol_boat"]
    return ShipEntity(
        id="player",
        name=player_name or "Admiral",
        is_player=True,
        is_ai=False,
        team=team,
        class_id="patrol_boat",
        x=WORLD_SIZE * 0.48 + (random.random() - 0.5) * 400,
        y=WORLD_SIZE * 0.52 + (random.random() - 0.5) * 400,
        heading=-math.pi / 2,
        speed=0.0,
        rudder_angle=0.0,
        throttle=0,
        hp=ship_def.max_hp,
        max_hp=ship_def.max_hp,
        xp=0.0,
        level=1,
        score=0,
        kills=0,
        spawn_protection_timer=10.0,
        turret_states=[
            TurretState(angle=-math.pi / 2, target_angle=-math.pi / 2, cooldown_timer=0.0)
            for _ in ship_def.turrets
        ],
    )


def create_ai_ship(
    ship_id: str,
    name: str,
    preferred_class_id: Optional[ShipClassId] = None,
    team: TeamId = "none",
) -> ShipEntity:
    possible_classes: List[ShipClassId] = list(SHIP_CLASSES.keys())
    class_id = preferred_class_id or random.choice(possible_classes)
    ship_def = SHIP_CLASSES[class_id]
    xp = ship_def.unlocked_at_xp + random.randint(0, 399)

    return ShipEntity(
        id=ship_id,
        name=name or random.choice(BOT_NAMES),
        is_player=False,
        is_ai=True,
        team=team,
        class_id=class_id,
        x=800.0 + random.random() * (WORLD_SIZE - 1600),
        y=800.0 + random.random() * (WORLD_SIZE - 1600),
        heading=random.random() * math.pi * 2,
        speed=ship_def.top_speed_knots * 2.0,
        rudder_angle=0.0,
        throttle=2,
        hp=ship_def.max_hp,
        max_hp=ship_def.max_hp,
        xp=float(xp),
        level=ship_def.tier,
        score=xp * 2,
        kills=random.randint(0, max(1, ship_def.tier * 2)),
        turret_states=[
            TurretState(
                angle=random.random() * math.pi * 2,
                target_angle=random.random() * math.pi * 2,
                cooldown_timer=random.random() * t.reload_time,
            )
            for t in ship_def.turrets
        ],
        ai_behavior_mode="patrol",
        ai_state_timer=0.0,
    )


def populate_initial_bots(
    count: int = 36, mode: GameMode = "ffa", player_team: TeamId = "blue"
) -> List[ShipEntity]:
    bots: List[ShipEntity] = []
    class_distribution: List[ShipClassId] = [
        "patrol_boat", "patrol_boat", "patrol_boat",
        "torpedo_boat", "torpedo_boat", "gunboat", "gunboat",
        "corvette", "corvette", "corvette",
        "attack_sub_i", "attack_sub_i",
        "minelayer",
        "destroyer", "destroyer", "destroyer",
        "missile_frigate", "missile_frigate",
        "hunter_sub_ii",
        "heavy_cruiser", "heavy_cruiser",
        "battlecruiser", "battlecruiser",
        "battleship", "battleship",
        "aircraft_carrier",
        "arsenal_ship",
    ]

    for i in range(count):
        class_id = class_distribution[i % len(class_distribution)]
        name = BOT_NAMES[i % len(BOT_NAMES)]
        bot_team: TeamId = "none"
        if mode == "team":
            bot_team = "blue" if i % 2 == 0 else "red"
        bots.append(create_ai_ship(f"bot_{i}", name, class_id, bot_team))
    return bots
