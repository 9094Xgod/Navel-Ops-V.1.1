# NavalOps.io Live Multiplayer & Invite Rooms

Upgrade **NavalOps.io** from a single-player arena into a real-time, cross-platform online multiplayer naval battlefield where **PC, tablet, and mobile Chrome players** battle together in the same live ocean—complete with one-click shareable invite links, AI bot fleet backfill, live fleet killfeed, and cross-device match chat.

## User Review & Critical Decisions

> [!IMPORTANT]
> All core multiplayer decisions were confirmed during clarification. Review the summary and architectural defaults below before approving execution.

- **Confirmed Decision 1 — Cross-Platform Play (PC, Mobile & Tablet)**: Every match runs over a unified real-time connection hosted alongside the web app on port 3000, allowing desktop keyboard/mouse commanders and mobile/tablet touch commanders to share the exact same ocean seamlessly.
- **Confirmed Decision 2 — Shared Global Ocean + Shareable Invite Links**: By default, players drop straight into the live **Global Ocean** (`global`) to find active opponents immediately, or can generate/paste a **Room Code** to launch a private/squad ocean and copy an instant invite URL (`?room=CODE`) to send to friends.
- **Confirmed Decision 3 — AI Bots Retained Alongside Humans**: Each ocean room dynamically balances human players with AI naval bots up to a comfortable target fleet size (~24–30 ships) so the 14,000m ocean stays lively during off-peak hours without overwhelming mobile bandwidth.
- **Confirmed Decision 4 — Live Match Chat & Fleet Killfeed**: Players get an unobtrusive, collapsible **Tactical Comms Chat** drawer plus a live server-broadcast **Fleet Killfeed** showing who sank whom (human or bot) and with which weapon system.
- **Recommended Default — Server-Authoritative Combat & Offline Solo Fallback**: Combat hit detection, hull HP, XP progression, oil rig capture, and ship tier upgrades are validated on the multiplayer server to keep matches fair across devices; if the server connection is temporarily unavailable, the client automatically preserves solo bot play so the game never locks up.

---

## 1. Overview & Core Concept

- **What It Does**: Adds real-time multiplayer rooms over WebSockets directly into the existing naval combat arena. Any player opening the web URL can enter their call-sign and deploy immediately into the shared Global Ocean, or create/join a dedicated room via a short alphanumeric code or one-click invite link. All ships—both human commanders and AI bots—coexist in the same 14,000m × 14,000m battlefield with synchronized cannon shells, torpedoes, guided missiles, smoke screens, submarines, offshore oil rigs, and supply crates.
- **Target Audience & Context**: Friends sharing a quick browser link over chat/WhatsApp/Discord to play together across Windows laptops, tablets, and Android/iOS mobile Chrome, as well as solo players dropping into a live public ocean.
- **Key Value**: Zero downloads, zero accounts required, instant link-to-battlefield joining, active oceans at any hour thanks to smart AI bot fill, and built-in tactical text comms and killfeed.

---

## 2. User Experience & Visual Design

### Key User Flows

1. **Joining via Global Ocean or Invite Link (Zero-State to Deploy)**:
   - Opening the app URL without parameters selects **Shared Global Ocean** (`GLOBAL`) and displays live online commander counts pulled from the server.
   - Opening an invite link containing `?room=ALPHA7` automatically switches the lobby selector to **Private / Squad Room (`ALPHA7`)**, displays a clear `"INVITE LINK DETECTED"` banner with the room code pre-filled, and locks in that room so the player drops straight alongside their friend when pressing **Battle Stations**.
   - On the Title Lobby, a **Create Room / Copy Invite Link** bar lets a host generate a crisp 6-character room code (e.g., `FLEET9`) and copy the full shareable URL (`https://.../?room=FLEET9`) with visual `"LINK COPIED"` feedback—or paste a friend's code into a compact Room Code field.
2. **Active Multiplayer Combat & Invite Sharing In-Match**:
   - Inside the match HUD, a compact **Comms & Room Status** chip shows the active room badge (e.g., `GLOBAL` or `ROOM: FLEET9`), live human player count + ping indicator (e.g., `4 HUMANS · 24ms`), and a one-tap **Copy Invite** button (`>= 44×44px` hitbox) so players can invite more friends mid-battle without leaving the ocean.
   - Other human commanders appear on the canvas and CRT radar with distinct **Human Admiral** call-sign plates (plus team color badges in Team Battle), clearly distinguishable from AI bot vessels.
   - When the **Operations & Status Console** is opened, the Hosting & Telemetry view updates in real time to show live connected human players, room ID, server tick latency, and one-click invite link copying.
3. **Live Match Chat & Fleet Killfeed**:
   - **Desktop**: Press `Enter` or click the **Comms** toggle button in the top-left/bottom-left safe zone to open a compact semi-transparent chat box (`All` or quick messages), type a message, and press `Enter` to send. Keyboard steering and pause hotkeys (`W/A/S/D`, `P`, `Space`, `F`) are automatically suspended while the chat input has focus so typing never steers the ship or pauses the game.
   - **Mobile & Tablet**: A thumb-reachable `44×44px` **Comms** toggle button opens a compact slide-up/docked chat overlay that respects the mobile virtual joystick and fire buttons, staying well below the 15% sticky viewport footprint when collapsed and dismissing cleanly on tap outside or send.
   - **Fleet Killfeed**: Displays real-time sinkings across all connected players with killer call-sign, victim call-sign, human/bot distinction, and weapon type (`[MAIN GUN]`, `[TORPEDO]`, `[MISSILE]`).
4. **Tier Upgrades, Respawn & Rematch**:
   - Earning XP from crates, oil rigs, and sinkings triggers the dual-choice **Drydock Refit** prompt; picking a new ship sends an authoritative upgrade request to the server so every player sees your hull morph into the new vessel class immediately.
   - If sunk, the Battle Summary modal lets you **Redeploy** back into the exact same multiplayer room without losing your chat history or disconnecting friends.

### Visual Identity & Theme

- **Aesthetic Direction**: Tactical Naval Command & CRT Telemetry—preserving the existing deep-sea slate atmosphere (`#020617` / `#0f172a` translucent HUD panels) paired with crisp luminous accents rather than decorative clutter.
- **Color Palette & Mood**:
  - **60% Arena Surface**: Deep oceanic backdrop (`#020617`–`#0a192f`) keeping maximum unobstructed visibility for combat.
  - **30% Structural HUD & Drawers**: High-contrast dark slate panels (`#0f172a` at 85–90% opacity) with crisp 1px borders (`#1e293b` / `#38bdf8` at 40% opacity).
  - **10% Focal Accents**: Sky cyan (`#38bdf8`) for player identity, Blue Fleet, and invite CTAs; Emerald (`#10b981`) for live WebSocket connectivity & radar; Amber (`#f59e0b`) for refit alerts & missiles; Rose/Red (`#ef4444` / `#f43f5e`) for Red Armada and sink alerts.
- **Typography & Hierarchy**: Monospace telemetry (`tabular-nums`) for scores, ping, knot speed, room codes, and chat timestamps; bold uppercase condensed labels (`tracking-wider`) for ship tiers, human tags, and action buttons.
- **Touch & Responsive Ergonomics**: Every new interactive control (Copy Invite button, Room switcher, Chat toggle, Send button) meets a minimum `44×44px` interactive hitbox on mobile/tablet viewports, avoids overlapping the bottom-left virtual joystick and bottom-right fire cluster, and leaves at least 85% of the screen completely open for naval maneuvering.

---

## 3. Key Product Decisions & Trade-Offs

- **Decision 1 — Integrated WebSocket Game Server vs. Client-Only / Database Polling**:
  - *Chosen Approach*: Run a dedicated full-stack HTTP + WebSocket server on port 3000 serving both the web client and real-time room state.
  - *Why*: Naval combat involves dozens of fast-moving projectiles, steering physics, and missile trajectories updating every frame. WebSockets deliver sub-50ms bidirectional updates, whereas database polling would introduce sluggish lag on mobile networks.
  - *Alternatives Considered*: Serverless REST polling or external third-party game relays; rejected because they either add unacceptable latency or external credential dependencies.

- **Decision 2 — Authoritative Server Tick + Smooth Client Interpolation**:
  - *Chosen Approach*: Clients stream compact control inputs (desired rudder, throttle step, aim coordinates, fire/missile/dive/smoke triggers) over WebSockets. The server executes the shared naval physics and combat rules at a steady ~20Hz tick rate, broadcasts compressed world snapshots (`ships`, `projectiles`, `aircraft`, `crates`, `oilRigs`, `killfeed`), and the client renders at a smooth 60 FPS with position/heading interpolation and local visual feedback.
  - *Why*: Guarantees identical ship capabilities, prevents client-side tampering with HP/XP/damage, and keeps network bandwidth low enough for mobile LTE/4G Chrome players.

- **Decision 3 — Dynamic AI Bot Backfill Inside Multiplayer Rooms**:
  - *Chosen Approach*: Each room targets ~28 active ships in the ocean. As real human commanders join a room, excess AI bots gracefully retire when sunk (or rebalance teams in Team Battle) so human slots seamlessly replace bots while keeping total ocean density lively and predictable.
  - *Why*: Ensures a solo player testing a private room or waiting for friends still has active targets and XP progression, while capped entity counts keep canvas rendering fast on mid-range mobile phones.

---

## 4. Technical Architecture & Data Strategy *(Technical Reference)*

### Architecture & Component Diagram

```text
┌─────────────────────────────────────────────────────────────────────────┐
│                CROSS-PLATFORM CLIENT (PC / TABLET / MOBILE)             │
│                                                                         │
│  ┌──────────────────────┐   ┌────────────────────────────────────────┐  │
│  │     Title Lobby      │   │        Active Battlefield HUD          │  │
│  │ • Call-Sign & Mode   │   │ • Ship Tier & HP/XP Telemetry          │  │
│  │ • Room / Invite URL  │   │ • Invite Copy Chip & Ping Indicator    │  │
│  │ • Copy Invite Link   │   │ • Collapsible Chat Drawer & Killfeed   │  │
│  └──────────┬───────────┘   │ • Touch Joystick / Fire (Mobile/Tablet)│  │
│             │               └───────────────────┬────────────────────┘  │
│             ▼                                   ▼                       │
│  ┌───────────────────────────────────────────────────────────────────┐  │
│  │              Client Sync Controller & 60 FPS Renderer             │  │
│  │ • Streams input state (throttle, aim, fire, dive, smoke, upgrade) │  │
│  │ • Interpolates server snapshots + renders particles & Web Audio   │  │
│  │ • Automatic Solo-Engine fallback if offline / disconnected        │  │
│  └──────────────────────────────┬────────────────────────────────────┘  │
└─────────────────────────────────┼───────────────────────────────────────┘
                                  │  WebSocket (ws:// / wss:// on Port 3000)
                                  │  Input Packets ↑   Snapshots, Events, Chat ↓
┌─────────────────────────────────▼───────────────────────────────────────┐
│              AUTHORITATIVE GAME SERVER (PORT 3000 HTTP + WS)            │
│                                                                         │
│  ┌──────────────────────────┐    ┌───────────────────────────────────┐  │
│  │   Room & Lobby Registry  │───▶│     Room Simulation Instances     │  │
│  │ • 'global' Shared Ocean  │    │ • Shared Pure Physics, Rules &    │  │
│  │ • Custom '?room=' Rooms  │    │   14-Class Ship Catalog           │  │
│  │ • Auto-cleanup idle rooms│    │ • Human + AI Bot Fleet Balancer   │  │
│  └──────────────────────────┘    │ • Authoritative Hit/XP/Upgrade    │  │
│                                  │ • Chat & Killfeed Broadcaster     │  │
│                                  └───────────────────────────────────┘  │
└─────────────────────────────────────────────────────────────────────────┘
```

### Data Model & State

- **Room State**: `roomId` (`'global'` or validated 3–16 char alphanumeric invite code), `mode` (`'team' | 'ffa'`), `blueKills`, `redKills`, `ships` (map of human players + AI bots with `isHuman` flag and `ownerId`), `projectiles`, `aircraft`, `oilRigs`, `crates`, `killfeed` (rolling recent entries), and `chatHistory` (recent messages).
- **Client Input Packet**: Compact JSON message sent on input change or 20Hz heartbeat containing `throttle`, `turnInput`, `aimWorldX`, `aimWorldY`, `firingMain`, `firingTorpedo`, and discrete actions (`launchMissiles`, `toggleDive`, `deploySmoke`, `upgradeClass`).
- **Server Snapshot Packet**: High-frequency delta/snapshot containing visible/active ships, projectiles, aircraft, rig ownership, nearby crates, scoreboards, player-specific HUD stats, and timestamp for RTT ping calculation.

### Interactive Component & State Mapping

- **Lobby Room Selector & Invite Copy**: Parses `?room=` from the browser URL on load; validates/normalizes custom room codes (`A-Z`, `0-9`, `-`, `_`, uppercase); updates the shareable invite URL dynamically and copies via clipboard API with immediate visual confirmation.
- **WebSocket Lifecycle & Reconnect**: Connects using `wss://` on HTTPS origins (such as the live public URL) or `ws://` on local HTTP; sends a `join` handshake with call-sign, room code, mode, and preferred team; updates live status badges and gracefully falls back to local solo mode if socket transport fails.
- **Chat Drawer & Keyboard Guard**: Clicking **Comms** or pressing `Enter` opens the chat drawer and focuses the input. While focused, window-level ship steering/combat/pause hotkeys yield cleanly to typing; submitting sends a chat packet and clears focus so combat controls resume immediately.
- **Upgrade & Respawn Handshake**: When server XP crosses a tier threshold, the HUD displays the refit prompt; choosing one of the two class options emits an `upgrade_ship` command verified server-side against current XP and valid branch paths. Selecting **Redeploy** after sinking sends a `respawn` command into the same room.
- **Security & Fair-Play Safeguards**:
  - *Strict Input & Room Validation*: Server validates and truncates call-signs (<=18 chars), room IDs (`[A-Z0-9_-]{3,16}`), and chat messages (<=160 chars), enforcing per-connection rate limits to prevent chat spam or packet flooding.
  - *Safe Rendering*: All remote player names and chat messages render strictly through escaped React text nodes (never raw HTML injection).
  - *Server Authority*: Damage, kills, XP rewards, and tier upgrades are computed exclusively by the room simulation loop; client-only simulation overrides are disabled in live multiplayer rooms so public matches remain fair.
