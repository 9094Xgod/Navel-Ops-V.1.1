"""
Comprehensive Unit & Simulation Test Suite for NavalOps.io Python Port
Run with: python3 -m unittest discover -s python_version -p "test_*.py" -v
"""

import math
import unittest

from python_version.engine import NavalEngine
from python_version.models import ShipEntity
from python_version.physics import (
    angle_diff,
    calculate_hit_damage,
    dist,
    get_eligible_upgrades,
    normalize_angle,
    point_inside_ship,
)
from python_version.rules import (
    calculate_score_from_stats,
    calculate_splash_damage,
    can_ship_fire,
    get_rank_title,
    get_tier_upgrade_choices,
    is_friendly_target,
    ship_has_missiles,
    verify_dev_password,
)
from python_version.ships import SHIP_CLASSES


class TestNavalOpsPython(unittest.TestCase):
    def test_normalize_angle(self) -> None:
        self.assertAlmostEqual(normalize_angle(0), 0)
        self.assertLess(abs(normalize_angle(math.pi * 2) - 0), 1e-6)
        self.assertLess(abs(normalize_angle(math.pi * 3) - math.pi), 1e-6)
        self.assertLess(abs(normalize_angle(-math.pi * 3) - (-math.pi)), 1e-6)

    def test_angle_diff(self) -> None:
        self.assertLess(abs(angle_diff(0, math.pi / 2) - math.pi / 2), 1e-6)
        self.assertLess(abs(angle_diff(math.pi - 0.1, -math.pi + 0.1) - 0.2), 1e-6)

    def test_dist(self) -> None:
        self.assertEqual(dist(0, 0, 3, 4), 5)
        self.assertEqual(dist(10, 10, 10, 10), 0)

    def test_calculate_hit_damage(self) -> None:
        self.assertEqual(calculate_hit_damage(100, "shell", 0.2, True), 0)
        self.assertEqual(calculate_hit_damage(100, "shell", 0.2, False), 80)
        self.assertEqual(calculate_hit_damage(100, "torpedo", 0.5, True), 115)
        self.assertEqual(calculate_hit_damage(100, "depth_charge", 0.3, True), 200)

    def test_point_inside_ship(self) -> None:
        patrol_def = SHIP_CLASSES["patrol_boat"]
        ship = ShipEntity(
            id="s1",
            name="Test",
            is_player=False,
            is_ai=True,
            team="none",
            class_id="patrol_boat",
            x=100,
            y=100,
            heading=0,
            speed=0,
            rudder_angle=0,
            throttle=0,
            hp=100,
            max_hp=100,
            xp=0,
            level=1,
            score=0,
            kills=0,
        )
        self.assertTrue(point_inside_ship(100, 100, ship, patrol_def))
        self.assertTrue(point_inside_ship(115, 100, ship, patrol_def))
        self.assertFalse(point_inside_ship(200, 200, ship, patrol_def))

    def test_get_eligible_upgrades(self) -> None:
        patrol_def = SHIP_CLASSES["patrol_boat"]
        self.assertEqual(len(get_eligible_upgrades(patrol_def, 100, SHIP_CLASSES)), 0)
        self.assertEqual(len(get_eligible_upgrades(patrol_def, 400, SHIP_CLASSES)), 2)

    def test_score_and_rank_title(self) -> None:
        score = calculate_score_from_stats(3, 2500, 4, 120)
        self.assertEqual(score, 3000 + 3000 + 600 + 1200)
        self.assertEqual(get_rank_title(500), "Lieutenant")
        self.assertEqual(get_rank_title(60000), "Fleet Admiral")

    def test_verify_dev_password(self) -> None:
        self.assertTrue(verify_dev_password("qwertyuiop"))
        self.assertFalse(verify_dev_password("wrongpass"))
        self.assertFalse(verify_dev_password("qwertyuio"))

    def test_can_ship_fire(self) -> None:
        alive_ship = ShipEntity(
            id="p1",
            name="Alive",
            is_player=True,
            is_ai=False,
            team="blue",
            class_id="patrol_boat",
            x=0,
            y=0,
            heading=0,
            speed=0,
            rudder_angle=0,
            throttle=0,
            hp=100,
            max_hp=100,
            xp=0,
            level=1,
            score=0,
            kills=0,
            sink_progress=0,
        )
        self.assertTrue(can_ship_fire(alive_ship))

        sinking_ship = ShipEntity(
            **{**alive_ship.__dict__, "sink_progress": 0.1}
        )
        self.assertFalse(can_ship_fire(sinking_ship))

        zero_hp_ship = ShipEntity(
            **{**alive_ship.__dict__, "hp": 0}
        )
        self.assertFalse(can_ship_fire(zero_hp_ship))
        self.assertFalse(can_ship_fire(None))

    def test_is_friendly_target(self) -> None:
        self.assertTrue(is_friendly_target("blue", "blue", "team"))
        self.assertFalse(is_friendly_target("blue", "red", "team"))
        self.assertFalse(is_friendly_target("blue", "blue", "ffa"))
        self.assertFalse(is_friendly_target("none", "none", "team"))

    def test_ship_has_missiles(self) -> None:
        self.assertFalse(ship_has_missiles(SHIP_CLASSES["patrol_boat"]))
        self.assertFalse(ship_has_missiles(SHIP_CLASSES["torpedo_boat"]))
        self.assertFalse(ship_has_missiles(SHIP_CLASSES["corvette"]))
        self.assertFalse(ship_has_missiles(SHIP_CLASSES["destroyer"]))
        self.assertTrue(ship_has_missiles(SHIP_CLASSES["missile_frigate"]))
        self.assertTrue(ship_has_missiles(SHIP_CLASSES["arsenal_ship"]))
        self.assertTrue(ship_has_missiles(SHIP_CLASSES["aircraft_carrier"]))

    def test_tier_upgrade_choices(self) -> None:
        choices = get_tier_upgrade_choices(
            SHIP_CLASSES["patrol_boat"], 400, SHIP_CLASSES
        )
        self.assertEqual(len(choices), 2)
        ids = {c.id for c in choices}
        self.assertIn("torpedo_boat", ids)
        self.assertIn("gunboat", ids)

    def test_calculate_splash_damage(self) -> None:
        self.assertEqual(calculate_splash_damage(0, 150, 200), 200)
        self.assertEqual(calculate_splash_damage(75, 150, 200), 100)
        self.assertEqual(calculate_splash_damage(160, 150, 200), 0)

    def test_full_engine_simulation_and_missiles(self) -> None:
        engine = NavalEngine()
        engine.reset("AdmiralTest", mode="team", team="blue")
        engine.is_active = True
        assert engine.player is not None

        # Upgrade straight to Arsenal Ship (Tier 6 with missile cells)
        engine.insta_set_ship_class("arsenal_ship")
        self.assertEqual(engine.player.class_id, "arsenal_ship")
        self.assertEqual(engine.player.level, 6)

        # Fire missiles and step simulation
        engine.launch_missiles()
        missiles = [p for p in engine.projectiles if p.type == "missile"]
        self.assertEqual(len(missiles), 8)  # 2 quad-barrel missile cells = 8 missiles

        for _ in range(30):
            engine.update(1 / 60.0)


if __name__ == "__main__":
    unittest.main()
