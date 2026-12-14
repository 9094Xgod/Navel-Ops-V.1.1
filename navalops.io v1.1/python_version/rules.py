"""
Game Rules, XP Progression & Tactical AI Logic (Python Port)
"""

import math
import random
from typing import Dict, List, Optional
from .models import Crate, Island, OilRig, Projectile, ShipClassDef, ShipEntity
from .physics import angle_diff, dist, normalize_angle

XP_PER_KILL = 500
XP_PER_CRATE = 80
XP_PER_DAMAGE = 0.5
DEV_CONSOLE_PASSWORD = "qwertyuiop"


def calculate_score_from_stats(
    kills: int, damage_dealt: float, crates: int, survival_seconds: int
) -> int:
    return math.floor(
        kills * 1000 + damage_dealt * 1.2 + crates * 150 + survival_seconds * 10
    )


def verify_dev_password(input_str: str) -> bool:
    return input_str == DEV_CONSOLE_PASSWORD


def can_ship_fire(ship: Optional[ShipEntity]) -> bool:
    if ship is None:
        return False
    if ship.hp <= 0:
        return False
    if ship.sink_progress > 0:
        return False
    return True


def is_friendly_target(source_team: str, target_team: str, mode: str) -> bool:
    if mode == "ffa":
        return False
    if source_team == "none" or target_team == "none":
        return False
    return source_team == target_team


def get_rank_title(score: int) -> str:
    if score > 50000:
        return "Fleet Admiral"
    if score > 30000:
        return "Vice Admiral"
    if score > 18000:
        return "Rear Admiral"
    if score > 10000:
        return "Commodore"
    if score > 5000:
        return "Captain"
    if score > 2500:
        return "Commander"
    if score > 1000:
        return "Lieutenant Commander"
    if score > 400:
        return "Lieutenant"
    return "Ensign"


def ship_has_missiles(ship_def: Optional[ShipClassDef]) -> bool:
    """Checks if a ship has missile cells installed (Tier 4+ high-level ships)."""
    if ship_def is None or not ship_def.turrets:
        return False
    return any(t.type == "missile_cell" for t in ship_def.turrets)


def calculate_splash_damage(
    center_dist: float, max_radius: float, base_damage: float
) -> int:
    """Calculates explosive AOE splash damage based on distance from blast center."""
    if center_dist >= max_radius:
        return 0
    falloff = 1.0 - center_dist / max_radius
    return round(base_damage * falloff)


def get_tier_upgrade_choices(
    current_def: Optional[ShipClassDef],
    current_xp: float,
    all_classes: Dict[str, ShipClassDef],
) -> List[ShipClassDef]:
    """Returns up to 2 ship options for the next tier upgrade (mk48.io branching)."""
    if current_def is None or not current_def.upgrade_options:
        return []

    options = [
        all_classes[class_id]
        for class_id in current_def.upgrade_options
        if class_id in all_classes
    ]
    return options[:2]


def update_ai_ship_behavior(
    bot: ShipEntity,
    bot_def: ShipClassDef,
    targets: List[ShipEntity],
    incoming_projectiles: List[Projectile],
    islands: List[Island],
    oil_rigs: List[OilRig],
    crates: List[Crate],
    dt: float,
    game_mode: str = "ffa",
) -> None:
    """AI Decision policy step: updates bot rudder and throttle based on archetype."""
    if bot.sink_progress > 0:
        return

    # 1. Evade torpedoes and missiles
    threat_projectile: Optional[Projectile] = None
    for p in incoming_projectiles:
        if (
            p.type in ("torpedo", "missile")
            and p.owner_id != bot.id
            and not is_friendly_target(bot.team, p.team, game_mode)
            and dist(bot.x, bot.y, p.x, p.y) < 600
        ):
            threat_projectile = p
            break

    if threat_projectile is not None:
        bot.ai_evading_torpedo = True
        angle_to_threat = math.atan2(
            threat_projectile.y - bot.y, threat_projectile.x - bot.x
        )
        evasion_target_angle = normalize_angle(angle_to_threat + math.pi / 2)
        diff = angle_diff(bot.heading, evasion_target_angle)
        bot.rudder_angle = max(-1.0, min(1.0, diff * 3.0))
        bot.throttle = 4
        return
    bot.ai_evading_torpedo = False

    # 2. Island collision avoidance
    for isl in islands:
        d = dist(bot.x, bot.y, isl.x, isl.y)
        if d < isl.radius + bot_def.length * 1.5:
            angle_from_island = math.atan2(bot.y - isl.y, bot.x - isl.x)
            diff = angle_diff(bot.heading, angle_from_island)
            bot.rudder_angle = 1.0 if diff > 0 else -1.0
            bot.throttle = 2
            return

    # 3. Find closest visible target
    closest_enemy: Optional[ShipEntity] = None
    closest_dist = float("inf")

    for ship in targets:
        if ship.id == bot.id or ship.sink_progress > 0:
            continue
        if is_friendly_target(bot.team, ship.team, game_mode):
            continue
        d = dist(bot.x, bot.y, ship.x, ship.y)
        if ship.is_submerged and ship.dive_depth > 0.5:
            if d > bot_def.sonar_range:
                continue
        if d < closest_dist and d < bot_def.radar_range:
            closest_dist = d
            closest_enemy = ship

    hp_ratio = bot.hp / max(1.0, bot.max_hp)

    if hp_ratio < 0.25 and closest_enemy is not None:
        flee_angle = normalize_angle(
            math.atan2(bot.y - closest_enemy.y, bot.x - closest_enemy.x)
        )
        diff = angle_diff(bot.heading, flee_angle)
        bot.rudder_angle = max(-1.0, min(1.0, diff * 2.0))
        bot.throttle = 4
        return

    if closest_enemy is not None:
        bot.ai_target_id = closest_enemy.id
        target_angle = math.atan2(closest_enemy.y - bot.y, closest_enemy.x - bot.x)

        if bot_def.category == "submarine":
            if closest_dist < 1200 and bot.oxygen > 30:
                bot.is_submerged = True
            elif bot.oxygen < 20:
                bot.is_submerged = False
            diff = angle_diff(bot.heading, target_angle)
            bot.rudder_angle = max(-1.0, min(1.0, diff * 2.0))
            bot.throttle = 3 if closest_dist > 500 else 1
        elif bot_def.tier >= 4:
            first_range = bot_def.turrets[0].range * 0.7 if bot_def.turrets else 900
            if closest_dist < first_range:
                desired_angle = normalize_angle(target_angle + math.pi * 0.45)
            else:
                desired_angle = normalize_angle(target_angle + math.pi * 0.25)
            diff = angle_diff(bot.heading, desired_angle)
            bot.rudder_angle = max(-1.0, min(1.0, diff * 2.0))
            bot.throttle = 3
        else:
            diff = angle_diff(bot.heading, target_angle)
            bot.rudder_angle = max(-1.0, min(1.0, diff * 2.0))
            bot.throttle = 4 if closest_dist > 400 else 2
    else:
        nearest_crate: Optional[Crate] = None
        min_crate_dist = 1800.0
        for c in crates:
            d = dist(bot.x, bot.y, c.x, c.y)
            if d < min_crate_dist:
                min_crate_dist = d
                nearest_crate = c

        if nearest_crate is not None:
            crate_angle = math.atan2(nearest_crate.y - bot.y, nearest_crate.x - bot.x)
            diff = angle_diff(bot.heading, crate_angle)
            bot.rudder_angle = max(-1.0, min(1.0, diff * 2.0))
            bot.throttle = 3
        else:
            if (
                bot.ai_patrol_target is None
                or dist(bot.x, bot.y, bot.ai_patrol_target[0], bot.ai_patrol_target[1]) < 300
            ):
                bot.ai_patrol_target = (
                    max(1000.0, min(13000.0, bot.x + (random.random() - 0.5) * 3000)),
                    max(1000.0, min(13000.0, bot.y + (random.random() - 0.5) * 3000)),
                )
            patrol_angle = math.atan2(
                bot.ai_patrol_target[1] - bot.y, bot.ai_patrol_target[0] - bot.x
            )
            diff = angle_diff(bot.heading, patrol_angle)
            bot.rudder_angle = max(-1.0, min(1.0, diff * 1.5))
            bot.throttle = 2
