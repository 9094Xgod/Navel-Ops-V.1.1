import express from 'express';
import http from 'http';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';
import {
  ClientMessage,
  LobbyStatsResponse,
  sanitizeCallsign,
  sanitizeRoomId,
  ServerMessage,
} from './src/game/multiplayerTypes';
import { RoomInstance } from './src/server/roomSimulation';
import { GameMode, TeamId } from './src/game/types';

const APP_DIR =
  typeof __dirname !== 'undefined'
    ? __dirname
    : path.dirname(fileURLToPath(import.meta.url));

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '0.0.0.0';
const IS_PROD = process.env.NODE_ENV === 'production';

// Active Ocean Rooms Registry
const rooms = new Map<string, RoomInstance>();

function getOrCreateRoom(rawRoomId: string, preferredMode: GameMode = 'team'): RoomInstance {
  const roomId = sanitizeRoomId(rawRoomId);
  let room = rooms.get(roomId);
  if (!room) {
    const mode: GameMode = preferredMode === 'ffa' ? 'ffa' : 'team';
    room = new RoomInstance(roomId, mode);
    room.start(20);
    rooms.set(roomId, room);
  }
  return room;
}

// Keep shared GLOBAL ocean warm
getOrCreateRoom('GLOBAL', 'team');

// Periodically reap idle custom invite rooms with 0 humans for > 90s
setInterval(() => {
  const now = Date.now();
  for (const [roomId, room] of rooms.entries()) {
    if (roomId === 'GLOBAL') continue;
    if (room.humanCount === 0 && now - room.lastHumanActivityAt > 90_000) {
      room.stop();
      rooms.delete(roomId);
    }
  }
}, 30_000);

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '64kb' }));

  // Allow cross-origin API calls from packaged Android APK (https://localhost) and desktop clients
  app.use('/api', (_req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    if (_req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  // REST Health & Live Room Telemetry
  app.get('/api/health', (_req, res) => {
    let totalHumans = 0;
    for (const r of rooms.values()) {
      totalHumans += r.humanCount;
    }
    res.json({
      ok: true,
      rooms: rooms.size,
      totalHumans,
    });
  });

  app.get('/api/rooms', (_req, res) => {
    let totalHumans = 0;
    let globalHumans = 0;
    const roomList = Array.from(rooms.values()).map(r => {
      totalHumans += r.humanCount;
      if (r.roomId === 'GLOBAL') globalHumans = r.humanCount;
      return {
        roomId: r.roomId,
        mode: r.mode,
        humans: r.humanCount,
        bots: r.bots.length,
      };
    });

    const payload: LobbyStatsResponse = {
      globalHumans,
      totalHumans,
      activeRooms: rooms.size,
      rooms: roomList,
    };
    res.json(payload);
  });

  // Frontend Serving (Vite middleware in dev, dist static bundle in prod)
  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: 'spa',
    });

    // Prevent Vite @vite/client from opening an unreachable HMR WebSocket on port 24678
    app.get('/@vite/client', async (_req, res, next) => {
      try {
        const result = await vite.transformRequest('/@vite/client');
        if (!result) return next();
        const patched = result.code.replace(
          'const createWebSocketModuleRunnerTransport = (options) => {',
          'const createWebSocketModuleRunnerTransport = () => ({ connect() {}, disconnect() {}, send() {} }); const _unusedCreateWebSocketModuleRunnerTransport = (options) => {'
        );
        res.type('application/javascript').send(patched);
      } catch (err) {
        next(err);
      }
    });

    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(APP_DIR, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  const server = http.createServer(app);

  // Attach Real-Time WebSocket Game Server at /ws (perMessageDeflate false avoids 0.1 vCPU zlib spikes)
  const wss = new WebSocketServer({
    server,
    path: '/ws',
    maxPayload: 32768,
    perMessageDeflate: false,
  });

  interface TrackedSocket extends WebSocket {
    isAlive?: boolean;
    playerId?: string;
    roomId?: string;
    _socket?: { setNoDelay?: (noDelay?: boolean) => void };
  }

  wss.on('connection', (ws: TrackedSocket) => {
    ws.isAlive = true;
    ws._socket?.setNoDelay?.(true);

    const sendSafe = (msg: ServerMessage) => {
      if (ws.readyState === WebSocket.OPEN) {
        // Prevent TCP send-buffer bloat on high-latency links: skip redundant snapshots if wire queue > 16KB
        if (msg.type === 'snapshot' && ws.bufferedAmount > 16384) {
          return;
        }
        try {
          ws.send(JSON.stringify(msg));
        } catch {
          // Socket closed mid-flush
        }
      }
    };

    ws.on('pong', () => {
      ws.isAlive = true;
    });

    ws.on('message', (rawData) => {
      let parsed: ClientMessage;
      try {
        parsed = JSON.parse(rawData.toString()) as ClientMessage;
      } catch {
        sendSafe({ type: 'error', message: 'Malformed JSON command' });
        return;
      }

      if (!parsed || typeof parsed.type !== 'string') return;

      if (parsed.type === 'join') {
        // Leave prior room if switching
        if (ws.playerId && ws.roomId) {
          const oldRoom = rooms.get(ws.roomId);
          oldRoom?.removePlayer(ws.playerId);
        }

        const roomId = sanitizeRoomId(parsed.roomId);
        const mode: GameMode = parsed.mode === 'ffa' ? 'ffa' : 'team';
        const team: TeamId = parsed.team === 'red' ? 'red' : parsed.team === 'blue' ? 'blue' : 'none';
        const playerId = `adm_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

        const room = getOrCreateRoom(roomId, mode);
        ws.playerId = playerId;
        ws.roomId = room.roomId;

        room.addPlayer(playerId, sanitizeCallsign(parsed.name), team, sendSafe);
        return;
      }

      if (!ws.playerId || !ws.roomId) {
        if (parsed.type === 'ping') {
          sendSafe({ type: 'pong', clientTime: parsed.clientTime, serverTime: Date.now() });
        }
        return;
      }

      const room = rooms.get(ws.roomId);
      if (!room) return;
      room.handleClientMessage(ws.playerId, parsed);
    });

    ws.on('close', () => {
      if (ws.playerId && ws.roomId) {
        const room = rooms.get(ws.roomId);
        room?.removePlayer(ws.playerId);
      }
    });

    ws.on('error', () => {
      if (ws.playerId && ws.roomId) {
        const room = rooms.get(ws.roomId);
        room?.removePlayer(ws.playerId);
      }
    });
  });

  // WebSocket heartbeat cleanup for dropped mobile connections
  const heartbeatInterval = setInterval(() => {
    wss.clients.forEach((client) => {
      const tracked = client as TrackedSocket;
      if (tracked.isAlive === false) {
        tracked.terminate();
        return;
      }
      tracked.isAlive = false;
      tracked.ping();
    });
  }, 25_000);

  wss.on('close', () => {
    clearInterval(heartbeatInterval);
  });

  server.listen(PORT, HOST, () => {
    console.log(`[NavalOps.io] Live Multiplayer & HTTP Server running on http://${HOST}:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
