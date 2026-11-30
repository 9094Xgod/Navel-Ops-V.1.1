"""
Pure Naval Physics & Mathematical Utilities (Python Port)
"""

import math
from typing import Dict, List
from .models import ProjectileType, ShipClassDef, ShipEntity, ThrottleSetting

WORLD_SIZE = 14000  # 14000 x 14000 ocean arena

THROTTLE_MULTIPLIERS: Dict[ThrottleSetting, float] = {
    -1: -0.35,  # Reverse
    0: 0.0,     # Stop
    1: 0.25,    # Slow
    2: 0.55,    # Half
    3: 0.85,    # Full
    4: 1.0,     # Flank Speed
}


def normalize_angle(angle: float) -> float:
    """Normalizes angle to range [-pi, pi]."""
    while angle > math.pi:
        angle -= math.pi * 2
    while angle < -math.pi:
        angle += math.pi * 2
    return angle


def angle_diff(a: float, b: float) -> float:
    """Calculate shortest angular difference from a to b."""
    return normalize_angle(b - a)


def dist(x1: float, y1: float, x2: float, y2: float) -> float:
    """Euclidean distance between two points."""
    return math.hypot(x2 - x1, y2 - y1)


def update_ship_kinematics(
    ship: ShipEntity,
    class_def: ShipClassDef,
    dt: float,
    speed_multiplier: float = 1.0,
) -> None:
    """Update ship kinematics for a discrete dt."""
    if ship.sink_progress > 0:
        ship.speed *= max(0.0, 1.0 - dt * 1.5)
        ship.x += math.cos(ship.heading) * ship.speed * dt
        ship.y += math.sin(ship.heading) * ship.speed * dt
        ship.sink_progress = min(1.0, ship.sink_progress + dt * 0.22)
        ship.list_angle += dt * 0.15
        return

    target_speed_ratio = THROTTLE_MULTIPLIERS[ship.throttle]
    if ship.is_submerged:
        target_speed_ratio *= 0.65
        ship.dive_depth = min(1.0, ship.dive_depth + dt * 0.4)
        ship.oxygen = max(0.0, ship.oxygen - dt * 2.5)
        if ship.oxygen <= 0:
            ship.is_submerged = False
    else:
        ship.dive_depth = max(0.0, ship.dive_depth - dt * 0.5)
        ship.oxygen = min(100.0, ship.oxygen + dt * 6.0)

    target_speed = target_speed_ratio * (class_def.top_speed_knots * 4.2) * speed_multiplier

    accel = class_def.acceleration * 4.0
    if ship.speed < target_speed:
        ship.speed = min(target_speed, ship.speed + accel * dt)
    elif ship.speed > target_speed:
        ship.speed = max(target_speed, ship.speed - accel * 1.2 * dt)

    speed_factor = min(1.0, abs(ship.speed) / (class_def.top_speed_knots * 1.8) + 0.15)
    effective_turn_rate = class_def.turn_rate * ship.rudder_angle * speed_factor

    reverse_dir = -1 if ship.speed < -1 else 1
    ship.heading = normalize_angle(ship.heading + effective_turn_rate * reverse_dir * dt)

    ship.x += math.cos(ship.heading) * ship.speed * dt
    ship.y += math.sin(ship.heading) * ship.speed * dt

    margin = class_def.length * 0.5 + 20
    ship.x = max(margin, min(WORLD_SIZE - margin, ship.x))
    ship.y = max(margin, min(WORLD_SIZE - margin, ship.y))


def point_inside_ship(
    px: float,
    py: float,
    ship: ShipEntity,
    class_def: ShipClassDef,
) -> bool:
    """Checks if a point is inside an oriented ship hull along its spine."""
    cos_h = math.cos(ship.heading)
    sin_h = math.sin(ship.heading)
    half_len = class_def.length * 0.5
    radius = class_def.beam * 0.55

    for s in (-0.35, 0.0, 0.35):
        cx = ship.x + cos_h * (half_len * s * 2)
        cy = ship.y + sin_h * (half_len * s * 2)
        if dist(px, py, cx, cy) <= radius:
            return True
    return False


def check_ship_collision(
    ship_a: ShipEntity,
    def_a: ShipClassDef,
    ship_b: ShipEntity,
    def_b: ShipClassDef,
) -> bool:
    """Check if two ships collide with each other."""
    if (ship_a.dive_depth > 0.6) != (ship_b.dive_depth > 0.6):
        return False

    combined_radius = (def_a.length + def_b.length) * 0.35
    return dist(ship_a.x, ship_a.y, ship_b.x, ship_b.y) < combined_radius


def calculate_hit_damage(
    raw_damage: float,
    weapon_type: ProjectileType,
    target_armor: float,
    is_submerged: bool,
) -> int:
    """Calculate damage inflicted on ship."""
    if is_submerged and weapon_type == "shell":
        return 0

    if weapon_type == "torpedo":
        return round(raw_damage * 1.15)

    if weapon_type == "depth_charge":
        if is_submerged:
            return round(raw_damage * 2.0)
        return round(raw_damage * 0.5)

    effective_reduction = min(0.65, target_armor)
    return round(raw_damage * (1.0 - effective_reduction))


def get_eligible_upgrades(
    current_class: ShipClassDef,
    current_xp: float,
    all_classes: Dict[str, ShipClassDef],
) -> List[ShipClassDef]:
    """Checks if target can upgrade given current XP."""
    results: List[ShipClassDef] = []
    for class_id in current_class.upgrade_options:
        target = all_classes.get(class_id)
        if target and current_xp >= target.unlocked_at_xp:
            results.append(target)
    return results
