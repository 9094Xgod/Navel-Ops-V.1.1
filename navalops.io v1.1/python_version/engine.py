"""
Main Game Simulation Engine (Python Port)
"""

import math
import random
import time
from typing import Callable, List, Optional, Set, Tuple
from .audio import sound_manager
from .models import (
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
    TurretDef,
    TurretState,
)
from .physics import (
    WORLD_SIZE,
    angle_diff,
    calculate_hit_damage,
    dist,
    normalize_angle,
    point_inside_ship,
    update_ship_kinematics,
)
from .rules import (
    XP_PER_KILL,
    calculate_splash_damage,
    can_ship_fire,
    get_tier_upgrade_choices,
    is_friendly_target,
    ship_has_missiles,
    update_ai_ship_behavior,
)
from .ships import SHIP_CLASSES
from .world import (
    create_ai_ship,
    create_player_ship,
    generate_initial_crates,
    generate_oil_rigs,
    generate_world_islands,
    populate_initial_bots,
)


class NavalEngine:
    def __init__(self) -> None:
        self.player: Optional[ShipEntity] = None
        self.bots: List[ShipEntity] = []
        self.projectiles: List[Projectile] = []
        self.aircraft: List[Aircraft] = []
        self.islands: List[Island] = []
        self.oil_rigs: List[OilRig] = []
        self.crates: List[Crate] = []
        self.particles: List[Particle] = []
        self.killfeed: List[KillfeedEntry] = []

        # Match Configuration & Team Score
        self.game_mode: GameMode = "ffa"
        self.player_team: TeamId = "blue"
        self.blue_kills: int = 0
        self.red_kills: int = 0

        # Dev Cheats
        self.cheats = DevCheats()

        # Controls & Aim
        self.mouse_world: Tuple[float, float] = (WORLD_SIZE / 2, WORLD_SIZE / 2)
        self.keys_pressed: Set[str] = set()
        self.is_firing_main: bool = False
        self.is_firing_torpedo: bool = False
        self.mobile_rudder: float = 0.0

        # Timers & Stats
        self.game_time: float = 0.0
        self.sonar_phase: float = 0.0
        self.screen_shake: float = 0.0
        self.is_paused: bool = False
        self.is_game_over: bool = False
        self.upgrade_available: bool = False
        self.is_active: bool = False

        self.stats = GameStats()
        self._prev_player_pos: Tuple[float, float] = (0.0, 0.0)
        self._on_game_over_cb: Optional[Callable[[GameStats], None]] = None
        self._on_upgrade_available_cb: Optional[Callable[[List[ShipClassDef]], None]] = None

        self.reset()

    def reset(
        self,
        player_name: str = "Admiral",
        mode: GameMode = "ffa",
        team: TeamId = "blue",
    ) -> None:
        self.game_mode = mode
        self.player_team = team
        self.blue_kills = 0
        self.red_kills = 0
        self.islands = generate_world_islands()
        self.oil_rigs = generate_oil_rigs()
        self.crates = generate_initial_crates(160)
        self.bots = populate_initial_bots(36, mode, team)
        self.player = create_player_ship(player_name, team if mode == "team" else "none")
        self.projectiles = []
        self.aircraft = []
        self.particles = []
        self.killfeed = []
        self.game_time = 0.0
        self.sonar_phase = 0.0
        self.screen_shake = 0.0
        self.is_game_over = False
        self.is_paused = False
        self.upgrade_available = False

        self._prev_player_pos = (self.player.x, self.player.y)
        self.stats = GameStats(
            highest_class=SHIP_CLASSES[self.player.class_id].name
        )

    def set_callbacks(
        self,
        on_game_over: Callable[[GameStats], None],
        on_upgrade: Callable[[List[ShipClassDef]], None],
    ) -> None:
        self._on_game_over_cb = on_game_over
        self._on_upgrade_available_cb = on_upgrade

    def set_mobile_rudder(self, val: float) -> None:
        self.mobile_rudder = max(-1.0, min(1.0, val))

    def update(self, raw_dt: float) -> None:
        if self.is_paused:
            return

        dt = min(raw_dt, 0.05)

        if not self.is_active:
            self.game_time += dt
            self._update_particles(dt)
            return

        self.game_time += dt
        self.sonar_phase = (self.sonar_phase + dt * 0.3) % 1.0

        if self.screen_shake > 0:
            self.screen_shake = max(0.0, self.screen_shake - dt * 15.0)

        if self.player and self.player.sink_progress < 1.0:
            self.stats.time_survived_seconds = math.floor(self.game_time)
            self._handle_player_input(dt)

        # 1. Update Player Kinematics
        if self.player is not None:
            if self.player.spawn_protection_timer > 0:
                self.player.spawn_protection_timer = max(
                    0.0, self.player.spawn_protection_timer - dt
                )
                if self.is_firing_main or self.is_firing_torpedo:
                    self.player.spawn_protection_timer = 0.0

            if self.cheats.god_mode:
                self.player.hp = self.player.max_hp
                self.player.sink_progress = 0.0
            if self.cheats.infinite_oxygen:
                self.player.oxygen = 100.0

            p_def = SHIP_CLASSES[self.player.class_id]
            speed_mult = 2.5 if self.cheats.hyper_speed else 1.0
            update_ship_kinematics(self.player, p_def, dt, speed_mult)

            d = dist(
                self.player.x,
                self.player.y,
                self._prev_player_pos[0],
                self._prev_player_pos[1],
            )
            self.stats.distance_traveled += d
            self._prev_player_pos = (self.player.x, self.player.y)

            if abs(self.player.speed) > 20 and random.random() < 0.4:
                self._add_wake_particle(self.player, p_def)

            if (
                self.is_active
                and not self.cheats.god_mode
                and self.player.hp <= 0
                and self.player.sink_progress == 0.0
            ):
                self.player.sink_progress = 0.01
                self.player.sunk_time = self.game_time
                sound_manager.play_explosion(True)
                self.screen_shake = 25.0
                self.is_firing_main = False
                self.is_firing_torpedo = False

            if self.is_active and self.player.sink_progress >= 1.0 and not self.is_game_over:
                self.is_game_over = True
                if self._on_game_over_cb is not None:
                    self._on_game_over_cb(self.stats)

        # 2. Update Bots
        all_ships = ([self.player] if self.player else []) + list(self.bots)
        for i in range(len(self.bots) - 1, -1, -1):
            bot = self.bots[i]
            bot_def = SHIP_CLASSES[bot.class_id]

            update_ai_ship_behavior(
                bot,
                bot_def,
                all_ships,
                self.projectiles,
                self.islands,
                self.oil_rigs,
                self.crates,
                dt,
                self.game_mode,
            )
            update_ship_kinematics(bot, bot_def, dt)
            self._update_bot_firing(bot, bot_def, all_ships, dt)

            if abs(bot.speed) > 30 and random.random() < 0.2:
                self._add_wake_particle(bot, bot_def)

            if bot.hp <= 0 and bot.sink_progress == 0.0:
                bot.sink_progress = 0.01
                self._spawn_salvage_on_sink(bot)

            if bot.sink_progress >= 1.0:
                self.bots.pop(i)

        if len(self.bots) < 32 and random.random() < 0.05:
            bot_team: TeamId = (
                random.choice(("blue", "red")) if self.game_mode == "team" else "none"
            )
            self.bots.append(
                create_ai_ship(
                    f"bot_{int(time.time() * 1000)}_{random.randint(0, 999)}",
                    f"Warship {random.randint(100, 999)}",
                    team=bot_team,
                )
            )

        # 3. Update Projectiles, Aircraft, Particles, Oil Rigs, Crates
        self._update_projectiles(dt)
        self._update_aircraft(dt)
        self._update_particles(dt)
        self._update_oil_rigs(dt)
        self._check_crate_collisions()

        if len(self.crates) < 140 and random.random() < 0.1:
            self.crates.extend(generate_initial_crates(15))

    def _handle_player_input(self, dt: float) -> None:
        p = self.player
        if p is None:
            return

        if not can_ship_fire(p):
            self.is_firing_main = False
            self.is_firing_torpedo = False
            return

        p_def = SHIP_CLASSES[p.class_id]

        steer_intent = 0.0
        if "a" in self.keys_pressed or "left" in self.keys_pressed:
            steer_intent -= 1.0
        if "d" in self.keys_pressed or "right" in self.keys_pressed:
            steer_intent += 1.0
        if self.mobile_rudder != 0.0:
            steer_intent = max(-1.0, min(1.0, self.mobile_rudder))

        rudder_speed = p_def.rudder_response * 2.5
        if steer_intent != 0.0:
            p.rudder_angle = max(-1.0, min(1.0, p.rudder_angle + steer_intent * rudder_speed * dt))
        else:
            if abs(p.rudder_angle) < 0.05:
                p.rudder_angle = 0.0
            else:
                p.rudder_angle -= math.copysign(1.0, p.rudder_angle) * rudder_speed * dt

        cos_h = math.cos(p.heading)
        sin_h = math.sin(p.heading)
        for idx, turret_def in enumerate(p_def.turrets):
            if idx >= len(p.turret_states):
                continue
            state = p.turret_states[idx]
            world_tx = p.x + cos_h * turret_def.x_offset - sin_h * turret_def.y_offset
            world_ty = p.y + sin_h * turret_def.x_offset + cos_h * turret_def.y_offset
            angle_to_mouse = math.atan2(
                self.mouse_world[1] - world_ty, self.mouse_world[0] - world_tx
            )
            diff = angle_diff(state.angle, angle_to_mouse)
            max_turn = turret_def.rotation_speed * dt
            if abs(diff) < max_turn:
                state.angle = angle_to_mouse
            else:
                state.angle = normalize_angle(state.angle + math.copysign(1.0, diff) * max_turn)

            if state.cooldown_timer > 0:
                state.cooldown_timer = max(0.0, state.cooldown_timer - dt)

        if self.is_firing_main:
            for idx, turret_def in enumerate(p_def.turrets):
                if turret_def.type not in ("main_battery", "ciws"):
                    continue
                if idx < len(p.turret_states) and p.turret_states[idx].cooldown_timer <= 0:
                    self._fire_turret(p, p_def, turret_def, p.turret_states[idx], True)

        if self.is_firing_torpedo:
            for idx, turret_def in enumerate(p_def.turrets):
                if turret_def.type != "torpedo_tube":
                    continue
                if idx < len(p.turret_states) and p.turret_states[idx].cooldown_timer <= 0:
                    self._fire_torpedo(p, p_def, turret_def, p.turret_states[idx], True)

        if p.smoke_cooldown > 0:
            p.smoke_cooldown -= dt
        if p.smoke_duration > 0:
            p.smoke_duration -= dt
            if random.random() < 0.4:
                self.particles.append(
                    Particle(
                        x=p.x + (random.random() - 0.5) * 40,
                        y=p.y + (random.random() - 0.5) * 40,
                        vx=(random.random() - 0.5) * 10,
                        vy=(random.random() - 0.5) * 10,
                        life=0.0,
                        max_life=3.5,
                        size=35 + random.random() * 25,
                        color="rgba(203, 213, 225, 0.45)",
                        type="smoke",
                        alpha=0.8,
                    )
                )
        else:
            p.smoke_active = False

    def set_throttle(self, new_setting: ThrottleSetting) -> None:
        if self.player and self.player.throttle != new_setting:
            self.player.throttle = new_setting

    def toggle_submarine_dive(self) -> None:
        if not self.player:
            return
        p_def = SHIP_CLASSES[self.player.class_id]
        if p_def.can_dive:
            self.player.is_submerged = not self.player.is_submerged

    def deploy_smoke(self) -> None:
        if not self.player:
            return
        p_def = SHIP_CLASSES[self.player.class_id]
        if p_def.has_smoke and self.player.smoke_cooldown <= 0:
            self.player.smoke_active = True
            self.player.smoke_duration = 6.0
            self.player.smoke_cooldown = 22.0
            sound_manager.play_torpedo_launch()

    def launch_missiles(self) -> None:
        if not self.player or not can_ship_fire(self.player):
            return
        p_def = SHIP_CLASSES[self.player.class_id]
        if not ship_has_missiles(p_def):
            return

        fired_any = False
        for idx, turret_def in enumerate(p_def.turrets):
            if turret_def.type == "missile_cell" and idx < len(self.player.turret_states):
                state = self.player.turret_states[idx]
                reload = 0.3 if self.cheats.infinite_ammo else turret_def.reload_time
                if state.cooldown_timer <= 0:
                    state.cooldown_timer = reload
                    self._fire_missile(
                        self.player, p_def, turret_def, self.mouse_world, True
                    )
                    fired_any = True

        if fired_any:
            sound_manager.play_missile_launch()
            self.screen_shake = min(18.0, self.screen_shake + 6.0)

    def _fire_turret(
        self,
        ship: ShipEntity,
        ship_def: ShipClassDef,
        turret_def: TurretDef,
        state: TurretState,
        is_player: bool,
    ) -> None:
        if not can_ship_fire(ship):
            return
        reload = 0.04 if (is_player and self.cheats.infinite_ammo) else turret_def.reload_time
        state.cooldown_timer = reload

        cos_h = math.cos(ship.heading)
        sin_h = math.sin(ship.heading)
        world_tx = ship.x + cos_h * turret_def.x_offset - sin_h * turret_def.y_offset
        world_ty = ship.y + sin_h * turret_def.x_offset + cos_h * turret_def.y_offset

        for _ in range(turret_def.barrels):
            spread = (random.random() - 0.5) * turret_def.inaccuracy_rad
            angle = state.angle + spread
            speed = turret_def.projectile_speed
            self.projectiles.append(
                Projectile(
                    id=f"proj_{time.time()}_{random.random()}",
                    owner_id=ship.id,
                    is_player_owned=is_player,
                    team=ship.team,
                    type="shell",
                    x=world_tx + math.cos(angle) * 15,
                    y=world_ty + math.sin(angle) * 15,
                    vx=math.cos(angle) * speed,
                    vy=math.sin(angle) * speed,
                    heading=angle,
                    speed=speed,
                    damage=turret_def.damage,
                    range_remaining=turret_def.range,
                    caliber=turret_def.caliber_mm,
                    age=0.0,
                    max_age=turret_def.range / speed,
                )
            )

        if is_player:
            sound_manager.play_cannon_shot(turret_def.caliber_mm)
            self.screen_shake = min(12.0, self.screen_shake + turret_def.caliber_mm * 0.02)

    def _fire_torpedo(
        self,
        ship: ShipEntity,
        ship_def: ShipClassDef,
        turret_def: TurretDef,
        state: TurretState,
        is_player: bool,
    ) -> None:
        if not can_ship_fire(ship):
            return
        reload = 0.15 if (is_player and self.cheats.infinite_ammo) else turret_def.reload_time
        state.cooldown_timer = reload
        angle = state.angle
        speed = turret_def.projectile_speed

        self.projectiles.append(
            Projectile(
                id=f"torp_{time.time()}_{random.random()}",
                owner_id=ship.id,
                is_player_owned=is_player,
                team=ship.team,
                type="torpedo",
                x=ship.x + math.cos(angle) * (ship_def.length * 0.4),
                y=ship.y + math.sin(angle) * (ship_def.length * 0.4),
                vx=math.cos(angle) * speed,
                vy=math.sin(angle) * speed,
                heading=angle,
                speed=speed,
                damage=turret_def.damage,
                range_remaining=turret_def.range,
                caliber=turret_def.caliber_mm,
                age=0.0,
                max_age=turret_def.range / speed,
            )
        )
        if is_player:
            sound_manager.play_torpedo_launch()

    def _fire_missile(
        self,
        ship: ShipEntity,
        ship_def: ShipClassDef,
        turret_def: TurretDef,
        target_pos: Tuple[float, float],
        is_player: bool,
    ) -> None:
        if not can_ship_fire(ship):
            return
        angle = math.atan2(target_pos[1] - ship.y, target_pos[0] - ship.x)
        speed = turret_def.projectile_speed
        barrels = max(1, turret_def.barrels)
        cos_h = math.cos(ship.heading)
        sin_h = math.sin(ship.heading)
        cell_x = ship.x + cos_h * turret_def.x_offset - sin_h * turret_def.y_offset
        cell_y = ship.y + sin_h * turret_def.x_offset + cos_h * turret_def.y_offset

        for b in range(barrels):
            spread = (b - (barrels - 1) / 2.0) * 0.08 + (random.random() - 0.5) * 0.02
            launch_angle = angle + spread
            self.projectiles.append(
                Projectile(
                    id=f"missile_{time.time()}_{b}_{random.random()}",
                    owner_id=ship.id,
                    is_player_owned=is_player,
                    team=ship.team,
                    type="missile",
                    x=cell_x,
                    y=cell_y,
                    vx=math.cos(launch_angle) * speed,
                    vy=math.sin(launch_angle) * speed,
                    heading=launch_angle,
                    speed=speed,
                    damage=turret_def.damage,
                    range_remaining=turret_def.range,
                    caliber=turret_def.caliber_mm,
                    age=0.0,
                    max_age=turret_def.range / speed,
                )
            )
            self.particles.append(
                Particle(
                    x=cell_x,
                    y=cell_y,
                    vx=(random.random() - 0.5) * 30,
                    vy=(random.random() - 0.5) * 30,
                    life=0.0,
                    max_life=0.7,
                    size=8 + random.random() * 6,
                    color="#f97316",
                    type="spark",
                    alpha=1.0,
                )
            )

    def _update_bot_firing(
        self,
        bot: ShipEntity,
        bot_def: ShipClassDef,
        all_ships: List[ShipEntity],
        dt: float,
    ) -> None:
        if bot.hp <= 0:
            return

        for idx, _ in enumerate(bot_def.turrets):
            if idx < len(bot.turret_states) and bot.turret_states[idx].cooldown_timer > 0:
                bot.turret_states[idx].cooldown_timer -= dt

        if not bot.ai_target_id:
            return
        target = next((s for s in all_ships if s.id == bot.ai_target_id), None)
        if target is None or target.sink_progress > 0:
            return

        angle_to_target = math.atan2(target.y - bot.y, target.x - bot.x)
        d = dist(bot.x, bot.y, target.x, target.y)

        for idx, turret_def in enumerate(bot_def.turrets):
            if idx >= len(bot.turret_states):
                continue
            state = bot.turret_states[idx]
            state.angle = angle_to_target

            if state.cooldown_timer <= 0 and d <= turret_def.range:
                if turret_def.type in ("main_battery", "ciws"):
                    self._fire_turret(bot, bot_def, turret_def, state, False)
                elif turret_def.type == "torpedo_tube" and d < 1200:
                    self._fire_torpedo(bot, bot_def, turret_def, state, False)

    def _update_projectiles(self, dt: float) -> None:
        all_ships = ([self.player] if self.player else []) + list(self.bots)

        for i in range(len(self.projectiles) - 1, -1, -1):
            p = self.projectiles[i]
            p.x += p.vx * dt
            p.y += p.vy * dt
            p.range_remaining -= p.speed * dt
            p.age += dt

            if p.type == "torpedo" and random.random() < 0.4:
                self.particles.append(
                    Particle(
                        x=p.x,
                        y=p.y,
                        vx=(random.random() - 0.5) * 4,
                        vy=(random.random() - 0.5) * 4,
                        life=0.0,
                        max_life=0.8,
                        size=3 + random.random() * 3,
                        color="#ffffff",
                        type="bubble",
                        alpha=0.7,
                    )
                )

            if p.type == "missile":
                stern_x = p.x - math.cos(p.heading) * 14
                stern_y = p.y - math.sin(p.heading) * 14
                self.particles.append(
                    Particle(
                        x=stern_x,
                        y=stern_y,
                        vx=(random.random() - 0.5) * 20 - math.cos(p.heading) * 40,
                        vy=(random.random() - 0.5) * 20 - math.sin(p.heading) * 40,
                        life=0.0,
                        max_life=0.55,
                        size=5 + random.random() * 6,
                        color="#f97316" if random.random() < 0.4 else "#e2e8f0",
                        type="smoke",
                        alpha=0.85,
                    )
                )

                best_target: Optional[ShipEntity] = None
                best_dist = 1800.0
                for s in all_ships:
                    if s.id == p.owner_id or s.sink_progress > 0:
                        continue
                    if is_friendly_target(p.team, s.team, self.game_mode):
                        continue
                    d = dist(p.x, p.y, s.x, s.y)
                    if d < best_dist:
                        angle_to_ship = math.atan2(s.y - p.y, s.x - p.x)
                        if abs(angle_diff(p.heading, angle_to_ship)) < math.pi * 0.48:
                            best_dist = d
                            best_target = s

                if best_target is not None:
                    target_angle = math.atan2(best_target.y - p.y, best_target.x - p.x)
                    diff = angle_diff(p.heading, target_angle)
                    max_turn = 3.2 * dt
                    p.heading = normalize_angle(
                        p.heading + max(-max_turn, min(max_turn, diff))
                    )
                    p.vx = math.cos(p.heading) * p.speed
                    p.vy = math.sin(p.heading) * p.speed

            hit_island = any(dist(p.x, p.y, isl.x, isl.y) < isl.radius for isl in self.islands)
            if hit_island or p.range_remaining <= 0 or p.age >= p.max_age:
                if hit_island and p.type == "missile":
                    sound_manager.play_explosion(True)
                    self.screen_shake = min(22.0, self.screen_shake + 10.0)
                self.projectiles.pop(i)
                continue

            for ship in all_ships:
                if ship.id == p.owner_id or ship.sink_progress > 0:
                    continue
                if is_friendly_target(p.team, ship.team, self.game_mode):
                    continue
                ship_def = SHIP_CLASSES[ship.class_id]

                if point_inside_ship(p.x, p.y, ship, ship_def):
                    is_sub = ship.is_submerged and ship.dive_depth > 0.4
                    final_damage = calculate_hit_damage(
                        p.damage, p.type, ship_def.armor, is_sub
                    )

                    if final_damage > 0:
                        if ship.is_player and (not self.is_active or ship.spawn_protection_timer > 0):
                            self.projectiles.pop(i)
                            break

                        ship.hp = max(0.0, ship.hp - final_damage)
                        if p.type == "missile":
                            sound_manager.play_explosion(True)
                            self.screen_shake = min(26.0, self.screen_shake + 14.0)
                        elif ship.is_player:
                            self.stats.damage_taken += final_damage
                            self.screen_shake = min(20.0, self.screen_shake + 8.0)
                            sound_manager.play_explosion(False)
                        else:
                            sound_manager.play_explosion(False)

                        if p.is_player_owned:
                            self.stats.damage_dealt += final_damage
                            self.stats.score += round(final_damage * 0.8)
                            self._add_player_xp(round(final_damage * 0.4))

                        spark_count = 14 if p.type == "missile" else 6
                        for _ in range(spark_count):
                            self.particles.append(
                                Particle(
                                    x=p.x,
                                    y=p.y,
                                    vx=(random.random() - 0.5) * (160 if p.type == "missile" else 80),
                                    vy=(random.random() - 0.5) * (160 if p.type == "missile" else 80),
                                    life=0.0,
                                    max_life=0.6 if p.type == "missile" else 0.4,
                                    size=3 + random.random() * (6 if p.type == "missile" else 4),
                                    color="#f97316",
                                    type="spark",
                                    alpha=1.0,
                                )
                            )

                        if p.type == "missile":
                            splash_radius = 150.0
                            for other_ship in all_ships:
                                if other_ship.id in (p.owner_id, ship.id) or other_ship.sink_progress > 0:
                                    continue
                                if is_friendly_target(p.team, other_ship.team, self.game_mode):
                                    continue
                                d = dist(p.x, p.y, other_ship.x, other_ship.y)
                                if d < splash_radius:
                                    splash_dmg = calculate_splash_damage(
                                        d, splash_radius, p.damage * 0.45
                                    )
                                    if splash_dmg > 0:
                                        other_ship.hp = max(0.0, other_ship.hp - splash_dmg)
                                        if p.is_player_owned:
                                            self.stats.damage_dealt += splash_dmg
                                            self.stats.score += round(splash_dmg * 0.5)
                                        if other_ship.hp <= 0 and other_ship.sink_progress == 0.0:
                                            other_ship.sink_progress = 0.01
                                            if self.game_mode == "team":
                                                if p.team == "blue":
                                                    self.blue_kills += 1
                                                elif p.team == "red":
                                                    self.red_kills += 1
                                            k_name = (
                                                self.player.name
                                                if (p.is_player_owned and self.player)
                                                else "Warship"
                                            )
                                            self.killfeed.insert(
                                                0,
                                                KillfeedEntry(
                                                    id=f"kill_{time.time()}_splash",
                                                    killer_name=k_name,
                                                    victim_name=other_ship.name,
                                                    weapon="Cruise Missile Splash",
                                                    timestamp=time.time(),
                                                    is_player_involved=p.is_player_owned or other_ship.is_player,
                                                ),
                                            )
                                            if p.is_player_owned:
                                                self.stats.kills += 1
                                                self.stats.score += 1500
                                                self._add_player_xp(XP_PER_KILL)

                        if ship.hp <= 0 and ship.sink_progress == 0.0:
                            ship.sink_progress = 0.01
                            if self.game_mode == "team":
                                if p.team == "blue":
                                    self.blue_kills += 1
                                elif p.team == "red":
                                    self.red_kills += 1
                            killer_name = (
                                self.player.name
                                if (p.is_player_owned and self.player)
                                else "Warship"
                            )
                            weapon_label = (
                                "533mm Torpedo"
                                if p.type == "torpedo"
                                else "Cruise Missile"
                                if p.type == "missile"
                                else f"{p.caliber}mm Salvo"
                            )
                            self.killfeed.insert(
                                0,
                                KillfeedEntry(
                                    id=f"kill_{time.time()}_{random.randint(0, 999)}",
                                    killer_name=killer_name,
                                    victim_name=ship.name,
                                    weapon=weapon_label,
                                    timestamp=time.time(),
                                    is_player_involved=p.is_player_owned or ship.is_player,
                                ),
                            )
                            del self.killfeed[8:]

                            if p.is_player_owned:
                                self.stats.kills += 1
                                self.stats.score += 1500
                                self._add_player_xp(XP_PER_KILL)
                                sound_manager.play_level_up()

                    self.projectiles.pop(i)
                    break

    def _update_aircraft(self, dt: float) -> None:
        for plane in self.aircraft:
            plane.x += math.cos(plane.heading) * plane.speed * dt
            plane.y += math.sin(plane.heading) * plane.speed * dt

    def _update_oil_rigs(self, dt: float) -> None:
        if self.player is None:
            return
        for rig in self.oil_rigs:
            if dist(self.player.x, self.player.y, rig.x, rig.y) < rig.radius * 2.2:
                if rig.controller_id != self.player.id:
                    rig.capture_progress = min(100.0, rig.capture_progress + dt * 25.0)
                    if rig.capture_progress >= 100.0:
                        rig.controller_id = self.player.id
                        rig.controller_name = self.player.name
                        self.stats.oil_rigs_captured += 1
                        self.stats.score += 1000
                        self._add_player_xp(300)
                        sound_manager.play_level_up()
                else:
                    self._add_player_xp(dt * 15.0)
                    self.player.hp = min(self.player.max_hp, self.player.hp + dt * 20.0)

    def _check_crate_collisions(self) -> None:
        if self.player is None:
            return
        p = self.player
        p_def = SHIP_CLASSES[p.class_id]

        for i in range(len(self.crates) - 1, -1, -1):
            c = self.crates[i]
            if dist(p.x, p.y, c.x, c.y) < p_def.length * 0.4 + c.radius:
                self.crates.pop(i)
                self.stats.crates_collected += 1
                self.stats.score += c.xp_value * 2
                self._add_player_xp(c.xp_value)
                if c.hp_value > 0:
                    p.hp = min(p.max_hp, p.hp + c.hp_value)
                sound_manager.play_pickup()

    def _add_player_xp(self, amount: float) -> None:
        if self.player is None:
            return
        self.player.xp += amount
        current_def = SHIP_CLASSES[self.player.class_id]
        eligible = [
            u
            for u in get_tier_upgrade_choices(current_def, self.player.xp, SHIP_CLASSES)
            if self.player.xp >= u.unlocked_at_xp
        ]
        if eligible and not self.upgrade_available:
            self.upgrade_available = True
            if self._on_upgrade_available_cb is not None:
                self._on_upgrade_available_cb(eligible)

    def upgrade_player_ship(self, new_class_id: ShipClassId) -> None:
        if self.player is None or new_class_id not in SHIP_CLASSES:
            return
        new_def = SHIP_CLASSES[new_class_id]
        self.player.class_id = new_class_id
        self.player.max_hp = new_def.max_hp
        self.player.hp = new_def.max_hp
        self.player.level = new_def.tier
        self.player.turret_states = [
            TurretState(
                angle=self.player.heading,
                target_angle=self.player.heading,
                cooldown_timer=0.0,
            )
            for _ in new_def.turrets
        ]
        self.upgrade_available = False
        self.stats.highest_class = new_def.name
        sound_manager.play_level_up()

    def _add_wake_particle(self, ship: ShipEntity, ship_def: ShipClassDef) -> None:
        stern_x = ship.x - math.cos(ship.heading) * (ship_def.length * 0.45)
        stern_y = ship.y - math.sin(ship.heading) * (ship_def.length * 0.45)
        self.particles.append(
            Particle(
                x=stern_x + (random.random() - 0.5) * (ship_def.beam * 0.6),
                y=stern_y + (random.random() - 0.5) * (ship_def.beam * 0.6),
                vx=(random.random() - 0.5) * 5,
                vy=(random.random() - 0.5) * 5,
                life=0.0,
                max_life=1.8,
                size=4 + random.random() * 4,
                color="#ffffff",
                type="wake",
                alpha=0.6,
            )
        )

    def _update_particles(self, dt: float) -> None:
        for i in range(len(self.particles) - 1, -1, -1):
            p = self.particles[i]
            p.life += dt
            p.x += p.vx * dt
            p.y += p.vy * dt
            p.size += dt * 4
            p.alpha = max(0.0, 1.0 - p.life / p.max_life)
            if p.life >= p.max_life:
                self.particles.pop(i)

    def _spawn_salvage_on_sink(self, ship: ShipEntity) -> None:
        count = random.randint(3, 6)
        now_ms = int(time.time() * 1000)
        for s in range(count):
            self.crates.append(
                Crate(
                    id=f"salvage_{now_ms}_{s}",
                    x=ship.x + (random.random() - 0.5) * 120,
                    y=ship.y + (random.random() - 0.5) * 120,
                    type="gold_chest" if random.random() < 0.4 else "salvage",
                    xp_value=180,
                    hp_value=50,
                    radius=16.0,
                    bob_phase=random.random() * math.pi * 2,
                )
            )

    def set_cheat(self, key: str, value: bool) -> None:
        if hasattr(self.cheats, key):
            setattr(self.cheats, key, value)
        if key == "god_mode" and value and self.player:
            self.player.hp = self.player.max_hp
            self.player.sink_progress = 0.0
        if key == "infinite_oxygen" and value and self.player:
            self.player.oxygen = 100.0

    def insta_upgrade_next_tier(self) -> None:
        if self.player is None:
            return
        current = SHIP_CLASSES[self.player.class_id]
        if current.upgrade_options:
            self.upgrade_player_ship(current.upgrade_options[0])
        else:
            self.player.hp = self.player.max_hp

    def insta_set_ship_class(self, class_id: ShipClassId) -> None:
        self.upgrade_player_ship(class_id)

    def add_dev_xp(self, amount: int) -> None:
        self._add_player_xp(amount)
        if self.player is not None:
            self.stats.score += amount

    def heal_player_full(self) -> None:
        if self.player is not None:
            self.player.hp = self.player.max_hp
            self.player.sink_progress = 0.0
            self.player.oxygen = 100.0

    def nuke_nearby_enemies(self) -> None:
        if self.player is None:
            return
        for bot in self.bots:
            if is_friendly_target(self.player.team, bot.team, self.game_mode):
                continue
            if dist(self.player.x, self.player.y, bot.x, bot.y) < 3500:
                bot.hp = 0.0
                bot.sink_progress = 0.01
                self._spawn_salvage_on_sink(bot)
        sound_manager.play_explosion(True)
        self.screen_shake = 20.0
