"""
NavalOps.io - Pygame Desktop Game Client & Headless Simulation Runner (Python Port)

Controls:
  W / Up Arrow       : Increase Throttle / Forward
  S / Down Arrow     : Decrease Throttle / Reverse
  A / D or Left/Right: Steer Rudder (Port / Starboard)
  Mouse Move         : Aim Turrets
  Left Click         : Fire Main Guns
  Right Click / Space: Fire Torpedoes
  F                  : Launch Guided Missiles (Tier 4+ Missile Ships)
  C                  : Dive / Surface (Submarines)
  X                  : Deploy Smoke Screen
  U / 1 / 2          : Select mk48.io 2-Ship Upgrade when Ready
  ~ or Backquote     : Open Dev Console (Password: qwertyuiop)
  P / Esc            : Pause Game
  Mouse Wheel        : Zoom Camera
"""

import argparse
import math
import sys
import traceback
from typing import List, Tuple

from .audio import sound_manager
from .engine import NavalEngine
from .models import GameMode, ShipClassDef, ShipEntity, TeamId, ThrottleSetting
from .physics import WORLD_SIZE
from .rules import get_rank_title, ship_has_missiles, verify_dev_password
from .ships import SHIP_CLASSES


def hex_to_rgb(hex_str: str) -> Tuple[int, int, int]:
    h = hex_str.lstrip("#")
    if len(h) != 6:
        return (100, 116, 139)
    return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16))


def run_headless_verification() -> int:
    """Runs a deterministic 120-frame headless simulation smoke test."""
    engine = NavalEngine()
    engine.reset("AdmiralPython", mode="team", team="blue")
    engine.is_active = True
    assert engine.player is not None
    engine.set_throttle(4)
    engine.is_firing_main = True

    for _ in range(120):
        engine.update(1 / 60.0)

    assert engine.player.speed > 0, "Ship failed to accelerate under Flank throttle"
    assert len(engine.bots) > 0, "Bots failed to spawn"
    assert len(engine.islands) == 32, "World islands count mismatch"
    assert len(engine.oil_rigs) == 8, "Oil rigs count mismatch"
    print(
        f"[HEADLESS OK] Simulated 120 frames | "
        f"Ship={engine.player.class_id} Speed={engine.player.speed:.1f} | "
        f"Bots={len(engine.bots)} Projectiles={len(engine.projectiles)}"
    )
    return 0


def run_pygame_client() -> int:
    try:
        import pygame
    except ImportError:
        print(
            "[ERROR] 'pygame' is not installed.\n"
            "Install it with: pip install pygame\n"
            "Or run unit tests without pygame: python3 -m unittest discover -s python_version -p 'test_*.py' -v\n"
            "Or run headless verification: python3 -m python_version.main --headless"
        )
        return 1

    pygame.init()
    sound_manager.init_audio()
    sound_manager.start_theme_song()

    WIDTH, HEIGHT = 1280, 760
    screen = pygame.display.set_mode((WIDTH, HEIGHT), pygame.RESIZABLE)
    pygame.display.set_caption("NavalOps.io - Python Tactical Fleet Combat")
    clock = pygame.time.Clock()

    font_xs = pygame.font.SysFont("consolas", 12)
    font_sm = pygame.font.SysFont("consolas", 14, bold=True)
    font_md = pygame.font.SysFont("consolas", 18, bold=True)
    font_lg = pygame.font.SysFont("consolas", 34, bold=True)

    engine = NavalEngine()
    game_state = "title"  # title | playing | paused | gameover
    callsign = "Admiral"
    selected_mode: GameMode = "team"
    selected_team: TeamId = "blue"

    camera_x = WORLD_SIZE / 2
    camera_y = WORLD_SIZE / 2
    zoom = 0.85

    upgrade_choices: List[ShipClassDef] = []
    show_upgrade_modal = False

    show_dev_console = False
    dev_password = ""
    dev_unlocked = False
    dev_error = ""
    runtime_logs: List[str] = ["[INIT] NavalOps.io Python Pygame Engine Ready."]

    def on_game_over(_stats) -> None:
        nonlocal game_state
        game_state = "gameover"

    def on_upgrade_ready(choices: List[ShipClassDef]) -> None:
        nonlocal upgrade_choices, show_upgrade_modal
        upgrade_choices = choices
        show_upgrade_modal = True

    engine.set_callbacks(on_game_over, on_upgrade_ready)

    def start_match() -> None:
        nonlocal game_state, show_upgrade_modal, camera_x, camera_y
        engine.reset(callsign.strip() or "Admiral", selected_mode, selected_team)
        engine.is_active = True
        show_upgrade_modal = False
        if engine.player:
            camera_x, camera_y = engine.player.x, engine.player.y
        game_state = "playing"

    def world_to_screen(wx: float, wy: float, w: int, h: int) -> Tuple[float, float]:
        sx = (wx - camera_x) * zoom + w / 2
        sy = (wy - camera_y) * zoom + h / 2
        return sx, sy

    def screen_to_world(sx: float, sy: float, w: int, h: int) -> Tuple[float, float]:
        wx = (sx - w / 2) / zoom + camera_x
        wy = (sy - h / 2) / zoom + camera_y
        return wx, wy

    running = True
    while running:
        raw_dt = clock.tick(60) / 1000.0
        w, h = screen.get_size()

        for event in pygame.event.get():
            if event.type == pygame.QUIT:
                running = False
                break

            if event.type == pygame.MOUSEWHEEL and game_state == "playing":
                zoom = max(0.45, min(1.5, zoom + event.y * 0.08))

            if event.type == pygame.KEYDOWN:
                # Dev console toggle
                if event.unicode in ("`", "~"):
                    show_dev_console = not show_dev_console
                    continue

                if show_dev_console:
                    if event.key == pygame.K_ESCAPE:
                        show_dev_console = False
                    elif not dev_unlocked:
                        if event.key == pygame.K_RETURN:
                            if verify_dev_password(dev_password.strip()):
                                dev_unlocked = True
                                dev_error = ""
                                runtime_logs.insert(0, "[AUTH] Dev Console Unlocked.")
                            else:
                                dev_error = "Invalid Password!"
                        elif event.key == pygame.K_BACKSPACE:
                            dev_password = dev_password[:-1]
                        elif event.unicode and event.unicode.isprintable():
                            dev_password += event.unicode
                    else:
                        if event.key == pygame.K_1:
                            engine.set_cheat("god_mode", not engine.cheats.god_mode)
                        elif event.key == pygame.K_2:
                            engine.set_cheat("infinite_ammo", not engine.cheats.infinite_ammo)
                        elif event.key == pygame.K_3:
                            engine.set_cheat("hyper_speed", not engine.cheats.hyper_speed)
                        elif event.key == pygame.K_4:
                            engine.add_dev_xp(5000)
                        elif event.key == pygame.K_5:
                            engine.insta_upgrade_next_tier()
                        elif event.key == pygame.K_6:
                            engine.nuke_nearby_enemies()
                    continue

                if game_state == "title":
                    if event.key == pygame.K_RETURN:
                        start_match()
                    elif event.key == pygame.K_BACKSPACE:
                        callsign = callsign[:-1]
                    elif event.key == pygame.K_TAB:
                        selected_mode = "ffa" if selected_mode == "team" else "team"
                    elif event.unicode and event.unicode.isprintable() and len(callsign) < 16:
                        callsign += event.unicode
                    continue

                if game_state == "gameover":
                    if event.key == pygame.K_r or event.key == pygame.K_RETURN:
                        start_match()
                    elif event.key == pygame.K_ESCAPE:
                        game_state = "title"
                        engine.is_active = False
                    continue

                if event.key in (pygame.K_p, pygame.K_ESCAPE):
                    if game_state == "playing":
                        game_state = "paused"
                        engine.is_paused = True
                    elif game_state == "paused":
                        game_state = "playing"
                        engine.is_paused = False
                    continue

                if game_state == "playing" and engine.player:
                    if event.key in (pygame.K_a, pygame.K_LEFT):
                        engine.keys_pressed.add("a")
                    elif event.key in (pygame.K_d, pygame.K_RIGHT):
                        engine.keys_pressed.add("d")
                    elif event.key in (pygame.K_w, pygame.K_UP):
                        nxt = min(4, engine.player.throttle + 1)
                        engine.set_throttle(nxt)  # type: ignore[arg-type]
                    elif event.key in (pygame.K_s, pygame.K_DOWN):
                        prv = max(-1, engine.player.throttle - 1)
                        engine.set_throttle(prv)  # type: ignore[arg-type]
                    elif event.key == pygame.K_SPACE:
                        engine.is_firing_torpedo = True
                    elif event.key == pygame.K_f:
                        engine.launch_missiles()
                    elif event.key == pygame.K_c:
                        engine.toggle_submarine_dive()
                    elif event.key == pygame.K_x:
                        engine.deploy_smoke()
                    elif event.key == pygame.K_m:
                        sound_manager.set_enabled(not sound_manager.enabled)
                    elif event.key == pygame.K_n:
                        sound_manager.set_music_enabled(not sound_manager.music_enabled)
                    elif show_upgrade_modal and upgrade_choices:
                        if event.key == pygame.K_1 and len(upgrade_choices) >= 1:
                            engine.upgrade_player_ship(upgrade_choices[0].id)
                            show_upgrade_modal = False
                        elif event.key == pygame.K_2 and len(upgrade_choices) >= 2:
                            engine.upgrade_player_ship(upgrade_choices[1].id)
                            show_upgrade_modal = False

            if event.type == pygame.KEYUP:
                if event.key in (pygame.K_a, pygame.K_LEFT):
                    engine.keys_pressed.discard("a")
                elif event.key in (pygame.K_d, pygame.K_RIGHT):
                    engine.keys_pressed.discard("d")
                elif event.key == pygame.K_SPACE:
                    engine.is_firing_torpedo = False

            if event.type == pygame.MOUSEBUTTONDOWN and game_state == "playing":
                if event.button == 1:
                    engine.is_firing_main = True
                elif event.button == 3:
                    engine.is_firing_torpedo = True

            if event.type == pygame.MOUSEBUTTONUP:
                if event.button == 1:
                    engine.is_firing_main = False
                elif event.button == 3:
                    engine.is_firing_torpedo = False

        # Aim update
        mx, my = pygame.mouse.get_pos()
        engine.mouse_world = screen_to_world(mx, my, w, h)

        try:
            engine.update(raw_dt)
        except Exception as exc:
            runtime_logs.insert(0, f"[ERROR] {exc}\n{traceback.format_exc(limit=1)}")
            del runtime_logs[30:]

        # Camera follow
        if engine.player and engine.player.sink_progress < 1.0:
            camera_x += (engine.player.x - camera_x) * min(1.0, raw_dt * 6.0)
            camera_y += (engine.player.y - camera_y) * min(1.0, raw_dt * 6.0)

        # ================= RENDER =================
        screen.fill((12, 35, 64))  # Deep Ocean

        # Grid lines
        grid = 160
        left_w, top_w = screen_to_world(0, 0, w, h)
        right_w, bot_w = screen_to_world(w, h, w, h)
        gx0 = int(max(0, left_w) // grid) * grid
        gy0 = int(max(0, top_w) // grid) * grid

        for gx in range(gx0, int(min(WORLD_SIZE, right_w)) + grid, grid):
            sx, _ = world_to_screen(gx, 0, w, h)
            pygame.draw.line(screen, (18, 52, 92), (sx, 0), (sx, h), 1)
        for gy in range(gy0, int(min(WORLD_SIZE, bot_w)) + grid, grid):
            _, sy = world_to_screen(0, gy, w, h)
            pygame.draw.line(screen, (18, 52, 92), (0, sy), (w, sy), 1)

        # World border
        bx0, by0 = world_to_screen(0, 0, w, h)
        bx1, by1 = world_to_screen(WORLD_SIZE, WORLD_SIZE, w, h)
        pygame.draw.rect(
            screen,
            (220, 38, 38),
            pygame.Rect(bx0, by0, bx1 - bx0, by1 - by0),
            3,
        )

        # Crates
        for c in engine.crates:
            if left_w - 40 <= c.x <= right_w + 40 and top_w - 40 <= c.y <= bot_w + 40:
                sx, sy = world_to_screen(c.x, c.y, w, h)
                color = (
                    (250, 204, 21)
                    if c.type == "gold_chest"
                    else (16, 185, 129)
                    if c.type == "repair"
                    else (245, 158, 11)
                )
                sz = max(4, int(10 * zoom))
                pygame.draw.rect(screen, color, pygame.Rect(sx - sz, sy - sz, sz * 2, sz * 2))

        # Oil Rigs
        for rig in engine.oil_rigs:
            if left_w - 160 <= rig.x <= right_w + 160 and top_w - 160 <= rig.y <= bot_w + 160:
                sx, sy = world_to_screen(rig.x, rig.y, w, h)
                rad = max(12, int(rig.radius * zoom))
                pygame.draw.circle(screen, (30, 41, 59), (int(sx), int(sy)), rad)
                pygame.draw.circle(screen, (245, 158, 11), (int(sx), int(sy)), rad, 2)

        # Particles
        for part in engine.particles:
            if left_w - 60 <= part.x <= right_w + 60 and top_w - 60 <= part.y <= bot_w + 60:
                sx, sy = world_to_screen(part.x, part.y, w, h)
                rad = max(2, int(part.size * zoom))
                col = (249, 115, 22) if part.type == "spark" else (200, 220, 240)
                pygame.draw.circle(screen, col, (int(sx), int(sy)), rad)

        # Ships
        all_ships: List[ShipEntity] = ([engine.player] if engine.player else []) + engine.bots
        for ship in all_ships:
            sdef = SHIP_CLASSES[ship.class_id]
            margin = sdef.length + 120
            if not (left_w - margin <= ship.x <= right_w + margin and top_w - margin <= ship.y <= bot_w + margin):
                continue

            sx, sy = world_to_screen(ship.x, ship.y, w, h)
            hl = sdef.length * 0.5 * zoom
            hb = sdef.beam * 0.5 * zoom
            cos_h = math.cos(ship.heading)
            sin_h = math.sin(ship.heading)

            # Bow-pointed diamond hull polygon
            local_pts = [
                (hl * 1.08, 0.0),
                (hl * 0.45, hb),
                (-hl * 0.9, hb * 0.85),
                (-hl, 0.0),
                (-hl * 0.9, -hb * 0.85),
                (hl * 0.45, -hb),
            ]
            world_pts = [
                (sx + px * cos_h - py * sin_h, sy + px * sin_h + py * cos_h)
                for px, py in local_pts
            ]

            hull_rgb = hex_to_rgb(sdef.hull_color)
            outline_rgb = (
                (56, 189, 248)
                if (ship.is_player or ship.team == "blue")
                else (244, 63, 94)
                if ship.team == "red"
                else (148, 163, 184)
            )
            pygame.draw.polygon(screen, hull_rgb, world_pts)
            pygame.draw.polygon(screen, outline_rgb, world_pts, 2)

            # HP bar above non-submerged ships
            bar_w = max(30, int(44 * zoom))
            hp_pct = max(0.0, min(1.0, ship.hp / max(1.0, ship.max_hp)))
            pygame.draw.rect(
                screen, (15, 23, 42), pygame.Rect(sx - bar_w / 2, sy - hb - 16, bar_w, 5)
            )
            pygame.draw.rect(
                screen,
                (16, 185, 129) if hp_pct > 0.5 else (239, 68, 68),
                pygame.Rect(sx - bar_w / 2, sy - hb - 16, bar_w * hp_pct, 5),
            )

            label_surf = font_xs.render(
                f"{ship.name} [T{sdef.tier}]", True, (226, 232, 240)
            )
            screen.blit(label_surf, (sx - label_surf.get_width() / 2, sy - hb - 32))

        # Projectiles
        for p in engine.projectiles:
            if left_w - 40 <= p.x <= right_w + 40 and top_w - 40 <= p.y <= bot_w + 40:
                sx, sy = world_to_screen(p.x, p.y, w, h)
                col = (
                    (245, 158, 11)
                    if p.type == "missile"
                    else (34, 211, 238)
                    if p.type == "torpedo"
                    else (253, 224, 71)
                )
                pygame.draw.circle(screen, col, (int(sx), int(sy)), max(3, int(4 * zoom)))

        # Islands
        for isl in engine.islands:
            if left_w - isl.radius - 50 <= isl.x <= right_w + isl.radius + 50 and top_w - isl.radius - 50 <= isl.y <= bot_w + isl.radius + 50:
                pts = [world_to_screen(px, py, w, h) for px, py in isl.points]
                col = (203, 213, 225) if isl.type == "arctic_berg" else (21, 128, 61)
                pygame.draw.polygon(screen, (217, 195, 140), pts)
                pygame.draw.polygon(screen, col, pts, 3)

        # ================= OVERLAYS =================
        if game_state == "title":
            overlay = pygame.Surface((w, h), pygame.SRCALPHA)
            overlay.fill((2, 6, 23, 200))
            screen.blit(overlay, (0, 0))

            title_surf = font_lg.render("NAVALOPS.IO · PYTHON EDITION", True, (56, 189, 248))
            screen.blit(title_surf, (w // 2 - title_surf.get_width() // 2, 130))

            sub_surf = font_md.render(
                f"Callsign: {callsign}_   |   Mode: {selected_mode.upper()} (TAB to switch)",
                True,
                (226, 232, 240),
            )
            screen.blit(sub_surf, (w // 2 - sub_surf.get_width() // 2, 240))

            hint_surf = font_md.render(
                "PRESS [ENTER] TO DEPLOY INTO BATTLE", True, (16, 185, 129)
            )
            screen.blit(hint_surf, (w // 2 - hint_surf.get_width() // 2, 320))

            ctrl_surf = font_sm.render(
                "WASD: Steer/Throttle | L-Click: Guns | Space/R-Click: Torpedoes | F: Missiles | ~: Dev Console",
                True,
                (148, 163, 184),
            )
            screen.blit(ctrl_surf, (w // 2 - ctrl_surf.get_width() // 2, 400))

        elif game_state == "playing" and engine.player:
            p = engine.player
            p_def = SHIP_CLASSES[p.class_id]

            # Top-Left Vessel & Tier Status Panel
            pygame.draw.rect(screen, (15, 23, 42), pygame.Rect(16, 16, 330, 124), border_radius=8)
            pygame.draw.rect(screen, (56, 189, 248), pygame.Rect(16, 16, 330, 124), 2, border_radius=8)
            screen.blit(
                font_md.render(f"TIER {p_def.tier}/6 · {p_def.name}", True, (56, 189, 248)),
                (28, 24),
            )
            screen.blit(
                font_sm.render(
                    f"HP: {int(p.hp)}/{int(p.max_hp)}  |  XP: {int(p.xp)}  |  THROTTLE: {p.throttle}",
                    True,
                    (226, 232, 240),
                ),
                (28, 54),
            )
            screen.blit(
                font_xs.render(
                    f"SCORE: {engine.stats.score}  |  KILLS: {engine.stats.kills}  |  MISSILES: {'READY [F]' if ship_has_missiles(p_def) else 'TIER 4+'}",
                    True,
                    (148, 163, 184),
                ),
                (28, 82),
            )
            screen.blit(
                font_xs.render(
                    f"[~] Dev Console | [P] Pause | Ships Alive: {len(all_ships)}",
                    True,
                    (16, 185, 129),
                ),
                (28, 108),
            )

            # Top-Center Team Scoreboard
            if engine.game_mode == "team":
                pygame.draw.rect(screen, (15, 23, 42), pygame.Rect(w // 2 - 140, 16, 280, 42), border_radius=6)
                score_txt = font_md.render(
                    f"BLUE {engine.blue_kills}  VS  {engine.red_kills} RED",
                    True,
                    (248, 250, 252),
                )
                screen.blit(score_txt, (w // 2 - score_txt.get_width() // 2, 26))

            # Bottom-Right Tactical Mini-Map
            mm_size = 156
            mm_x, mm_y = w - mm_size - 16, h - mm_size - 16
            pygame.draw.rect(screen, (8, 27, 51), pygame.Rect(mm_x, mm_y, mm_size, mm_size))
            pygame.draw.rect(screen, (56, 189, 248), pygame.Rect(mm_x, mm_y, mm_size, mm_size), 2)
            for isl in engine.islands:
                ix = mm_x + (isl.x / WORLD_SIZE) * mm_size
                iy = mm_y + (isl.y / WORLD_SIZE) * mm_size
                pygame.draw.circle(screen, (34, 197, 94), (int(ix), int(iy)), max(2, int((isl.radius / WORLD_SIZE) * mm_size)))
            for rig in engine.oil_rigs:
                rx = mm_x + (rig.x / WORLD_SIZE) * mm_size
                ry = mm_y + (rig.y / WORLD_SIZE) * mm_size
                pygame.draw.rect(screen, (245, 158, 11), pygame.Rect(rx - 2, ry - 2, 4, 4))
            for b in engine.bots:
                bx = mm_x + (b.x / WORLD_SIZE) * mm_size
                by = mm_y + (b.y / WORLD_SIZE) * mm_size
                b_col = (56, 189, 248) if (engine.game_mode == "team" and b.team == "blue") else (239, 68, 68)
                pygame.draw.circle(screen, b_col, (int(bx), int(by)), 2)
            px_m = mm_x + (p.x / WORLD_SIZE) * mm_size
            py_m = mm_y + (p.y / WORLD_SIZE) * mm_size
            pygame.draw.circle(screen, (255, 255, 255), (int(px_m), int(py_m)), 4)

            # 2-Ship mk48.io Upgrade Banner
            if show_upgrade_modal and upgrade_choices:
                pygame.draw.rect(screen, (15, 23, 42), pygame.Rect(w // 2 - 260, h - 130, 520, 110), border_radius=8)
                pygame.draw.rect(screen, (245, 158, 11), pygame.Rect(w // 2 - 260, h - 130, 520, 110), 2, border_radius=8)
                screen.blit(font_md.render("DRYDOCK UPGRADE READY! PRESS [1] OR [2]:", True, (245, 158, 11)), (w // 2 - 220, h - 118))
                for idx, ch in enumerate(upgrade_choices[:2]):
                    screen.blit(
                        font_sm.render(f"[{idx + 1}] {ch.name} (Tier {ch.tier}, HP {ch.max_hp})", True, (226, 232, 240)),
                        (w // 2 - 230, h - 85 + idx * 26),
                    )

        elif game_state == "gameover":
            overlay = pygame.Surface((w, h), pygame.SRCALPHA)
            overlay.fill((2, 6, 23, 210))
            screen.blit(overlay, (0, 0))
            go_surf = font_lg.render("VESSEL SUNK!", True, (239, 68, 68))
            screen.blit(go_surf, (w // 2 - go_surf.get_width() // 2, 180))
            st_surf = font_md.render(
                f"Score: {engine.stats.score}  |  Rank: {get_rank_title(engine.stats.score)}  |  Kills: {engine.stats.kills}",
                True,
                (226, 232, 240),
            )
            screen.blit(st_surf, (w // 2 - st_surf.get_width() // 2, 250))
            re_surf = font_md.render("PRESS [R] TO REDEPLOY  |  [ESC] TITLE", True, (56, 189, 248))
            screen.blit(re_surf, (w // 2 - re_surf.get_width() // 2, 320))

        # Dev Console Modal
        if show_dev_console:
            pygame.draw.rect(screen, (15, 23, 42), pygame.Rect(w // 2 - 300, 90, 600, 420), border_radius=10)
            pygame.draw.rect(screen, (16, 185, 129), pygame.Rect(w // 2 - 300, 90, 600, 420), 2, border_radius=10)
            screen.blit(font_md.render("DEVELOPER OPERATIONS CONSOLE", True, (16, 185, 129)), (w // 2 - 275, 108))

            if not dev_unlocked:
                screen.blit(font_sm.render("Enter Password (qwertyuiop):", True, (226, 232, 240)), (w // 2 - 275, 160))
                screen.blit(font_md.render("*" * len(dev_password) + "_", True, (56, 189, 248)), (w // 2 - 275, 195))
                if dev_error:
                    screen.blit(font_sm.render(dev_error, True, (239, 68, 68)), (w // 2 - 275, 235))
            else:
                lines = [
                    f"[1] God Mode: {engine.cheats.god_mode}   [2] Bullet Spam: {engine.cheats.infinite_ammo}",
                    f"[3] Hyper Speed 2.5x: {engine.cheats.hyper_speed}",
                    "[4] +5,000 XP   [5] Instant Tier Upgrade   [6] Nuke Nearby Bots",
                    f"Status: {game_state.upper()} | Total Ships: {(1 if engine.player else 0) + len(engine.bots)} | Projectiles: {len(engine.projectiles)}",
                    "--- RECENT LOGS ---",
                ] + runtime_logs[:8]
                for idx, line in enumerate(lines):
                    screen.blit(font_xs.render(line[:76], True, (226, 232, 240)), (w // 2 - 275, 150 + idx * 24))

        pygame.display.flip()

    pygame.quit()
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description="NavalOps.io Python Edition")
    parser.add_argument(
        "--headless",
        action="store_true",
        help="Run a deterministic 120-frame headless simulation test and exit",
    )
    args = parser.parse_args()
    if args.headless:
        return run_headless_verification()
    return run_pygame_client()


if __name__ == "__main__":
    sys.exit(main())
