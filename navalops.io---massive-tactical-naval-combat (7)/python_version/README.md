# NavalOps.io — Python Edition

Complete modular Python port of the NavalOps.io naval combat simulation, physics engine, AI fleet, weapon systems, and Pygame desktop client.

## Structure

- `models.py` — Dataclasses & types (`ShipEntity`, `ShipClassDef`, `TurretDef`, `Projectile`, `Island`, `OilRig`, `Crate`, `DevCheats`)
- `ships.py` — All 14 warship classes across Tiers 1–6 (Patrol Boats, Submarines, Guided Missile Frigates, Battleships, Carriers, Kirov Arsenal Ship)
- `physics.py` — Kinematics, turning inertia, spine hitbox geometry, damage & armor math
- `rules.py` — XP progression, mk48.io 2-ship upgrade branching, team friendly-fire rules, AOE missile splash, and AI behavior policies
- `world.py` — Procedural archipelago generation, 8 offshore oil rigs, salvage crates, and 36-ship AI fleet spawning
- `audio.py` — Zero-asset procedural WAV sound effects & naval bass theme synthesizer (`wave` + `pygame.mixer`)
- `engine.py` — Main 60Hz `NavalEngine` simulation loop, guided missile homing, submarine dive/oxygen mechanics, and Dev Console cheat hooks
- `main.py` — Full Pygame desktop game client + `--headless` simulation check
- `test_rules.py` — Pure `unittest` suite covering physics, rules, upgrades, missiles, and engine stepping

## How to Run (VS Code or Windows)

1. Install Python 3.10+ and Pygame:
   ```bash
   pip install -r python_version/requirements.txt
   ```
2. Launch the desktop game:
   ```bash
   python -m python_version.main
   ```
   *(Or double-click `launch_python_game.bat` on Windows)*

3. Run all unit tests (zero external dependencies required):
   ```bash
   python -m unittest discover -s python_version -p "test_*.py" -v
   ```

4. Run headless simulation verification:
   ```bash
   python -m python_version.main --headless
   ```
