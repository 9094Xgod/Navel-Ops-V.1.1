/**
 * Browser WebSocket Client for NavalOps.io Live Multiplayer
 */

import { GameMode, GameStats, ShipClassId, TeamId, ThrottleSetting } from './types';
import {
  ChatMessage,
  ClientActionType,
  ClientMessage,
  getWebSocketConnectTimeoutMs,
  resolveServerOrigin,
  resolveWebSocketUrl,
  ServerMessage,
} from './multiplayerTypes';

export interface MultiplayerClientHandlers {
  onJoined: (msg: Extract<ServerMessage, { type: 'joined' }>) => void;
  onSnapshot: (msg: Extract<ServerMessage, { type: 'snapshot' }>) => void;
  onEvent: (msg: Extract<ServerMessage, { type: 'event' }>) => void;
  onChat: (msg: ChatMessage) => void;
  onGameOver: (stats: GameStats, killedBy?: string) => void;
  onPingUpdate: (pingMs: number) => void;
  onStatusChange: (status: 'connecting' | 'connected' | 'disconnected' | 'fallback') => void;
  onError?: (message: string) => void;
}

export class NavalMultiplayerClient {
  private ws: WebSocket | null = null;
  private handlers: MultiplayerClientHandlers;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private connectTimeout: ReturnType<typeof setTimeout> | null = null;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private inputSeq: number = 0;
  private lastInputSentAt: number = 0;
  private lastFiringState: boolean = false;
  private lastTorpState: boolean = false;
  private lastThrottle: ThrottleSetting = 0;
  private lastRudderIntent: number = 0;
  private isIntentionalClose: boolean = false;
  private hasJoined: boolean = false;
  private pendingPings = new Map<number, number>();
  private recentRtts: number[] = [];
  private warmupPingTimer: ReturnType<typeof setTimeout> | null = null;
  private reconnectAttempts: number = 0;
  private lastJoinParams: { name: string; roomId: string; mode: GameMode; team: TeamId } | null = null;

  constructor(handlers: MultiplayerClientHandlers) {
    this.handlers = handlers;
  }

  private sendPing(): void {
    const clientTime = Date.now();
    this.pendingPings.set(clientTime, performance.now());
    if (this.pendingPings.size > 10) {
      const oldestKey = this.pendingPings.keys().next().value;
      if (oldestKey !== undefined) this.pendingPings.delete(oldestKey);
    }
    this.send({ type: 'ping', clientTime });
  }

  public connectAndJoin(params: {
    name: string;
    roomId: string;
    mode: GameMode;
    team: TeamId;
  }): void {
    this.disconnect();
    this.isIntentionalClose = false;
    this.hasJoined = false;
    this.reconnectAttempts = 0;
    this.recentRtts = [];
    this.lastJoinParams = { ...params };
    this.inputSeq = 0;
    this.lastInputSentAt = 0;
    this.lastFiringState = false;
    this.lastTorpState = false;
    this.lastThrottle = 0;
    this.lastRudderIntent = 0;
    this.handlers.onStatusChange('connecting');

    if (typeof window === 'undefined') {
      this.handlers.onStatusChange('fallback');
      return;
    }

    const isNativeCap = Boolean(
      (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.()
    );
    const serverOrigin = resolveServerOrigin(window.location.origin, isNativeCap);
    const wsUrl = resolveWebSocketUrl(window.location.origin, isNativeCap);
    const totalTimeoutMs = getWebSocketConnectTimeoutMs(wsUrl);
    const deadline = Date.now() + totalTimeoutMs;

    // Warm up sleeping Render instances over HTTP while establishing WebSocket
    if (totalTimeoutMs > 5000 && typeof fetch === 'function') {
      void fetch(`${serverOrigin}/api/health`).catch(() => {});
    }

    this.connectTimeout = setTimeout(() => {
      if (!this.hasJoined && !this.isIntentionalClose) {
        this.clearRetryTimer();
        if (this.ws) {
          try {
            this.ws.close();
          } catch {
            // Ignore
          }
          this.ws = null;
        }
        this.handlers.onStatusChange('fallback');
      }
    }, totalTimeoutMs);

    const openSocketAttempt = () => {
      if (this.isIntentionalClose || this.hasJoined) return;

      let ws: WebSocket;
      try {
        ws = new WebSocket(wsUrl);
      } catch {
        this.clearTimers();
        this.handlers.onStatusChange('fallback');
        return;
      }

      this.ws = ws;
      let retryScheduled = false;

      const scheduleRetryOrFallback = () => {
        if (this.isIntentionalClose || this.hasJoined || this.ws !== ws || retryScheduled) {
          return;
        }
        this.ws = null;
        if (this.pingTimer) {
          clearInterval(this.pingTimer);
          this.pingTimer = null;
        }

        const remainingMs = deadline - Date.now();
        if (totalTimeoutMs > 5000 && remainingMs > 2200) {
          retryScheduled = true;
          this.retryTimer = setTimeout(() => {
            this.retryTimer = null;
            openSocketAttempt();
          }, 2000);
        } else {
          this.clearTimers();
          this.handlers.onStatusChange('fallback');
        }
      };

      ws.onopen = () => {
        if (this.ws !== ws || this.isIntentionalClose) return;
        this.send({
          type: 'join',
          name: params.name,
          roomId: params.roomId,
          mode: params.mode,
          team: params.team,
        });
      };

      ws.onmessage = (evt) => {
        if (this.ws !== ws) return;
        let msg: ServerMessage;
        try {
          msg = JSON.parse(String(evt.data)) as ServerMessage;
        } catch {
          return;
        }
        if (!msg || typeof msg.type !== 'string') return;

        switch (msg.type) {
          case 'joined':
            this.hasJoined = true;
            this.reconnectAttempts = 0;
            if (this.connectTimeout) {
              clearTimeout(this.connectTimeout);
              this.connectTimeout = null;
            }
            this.clearRetryTimer();
            if (this.pingTimer) {
              clearInterval(this.pingTimer);
              this.pingTimer = null;
            }
            this.handlers.onStatusChange('connected');
            this.handlers.onJoined(msg);
            // Wait 600ms so initial map JSON & canvas tile setup never skew the first RTT probe
            this.warmupPingTimer = setTimeout(() => {
              this.warmupPingTimer = null;
              if (this.hasJoined && this.ws === ws) {
                this.sendPing();
                this.pingTimer = setInterval(() => {
                  this.sendPing();
                }, 2500);
              }
            }, 600);
            break;
          case 'snapshot':
            this.handlers.onSnapshot(msg);
            break;
          case 'event':
            this.handlers.onEvent(msg);
            break;
          case 'chat':
            this.handlers.onChat(msg.message);
            break;
          case 'game_over':
            this.handlers.onGameOver(msg.stats, msg.killedBy);
            break;
          case 'pong': {
            const sentPerf = this.pendingPings.get(msg.clientTime);
            this.pendingPings.delete(msg.clientTime);
            const rawRtt =
              sentPerf !== undefined
                ? Math.round(performance.now() - sentPerf)
                : Date.now() - msg.clientTime;
            const rtt = Math.max(1, rawRtt);
            this.recentRtts.push(rtt);
            if (this.recentRtts.length > 3) this.recentRtts.shift();
            const sorted = [...this.recentRtts].sort((a, b) => a - b);
            const medianRtt = sorted[Math.floor(sorted.length / 2)];
            this.handlers.onPingUpdate(medianRtt);
            break;
          }
          case 'error':
            this.handlers.onError?.(msg.message);
            break;
          default:
            break;
        }
      };

      ws.onerror = () => {
        if (!this.hasJoined && !this.isIntentionalClose) {
          scheduleRetryOrFallback();
        }
      };

      ws.onclose = () => {
        if (this.isIntentionalClose) return;
        if (!this.hasJoined) {
          scheduleRetryOrFallback();
          return;
        }
        if (this.ws === ws) {
          this.clearTimers();
          this.ws = null;
          if (this.reconnectAttempts < 3 && this.lastJoinParams) {
            this.reconnectAttempts += 1;
            this.hasJoined = false;
            this.handlers.onStatusChange('connecting');
            this.retryTimer = setTimeout(() => {
              this.retryTimer = null;
              if (!this.isIntentionalClose) openSocketAttempt();
            }, 1500);
          } else {
            this.handlers.onStatusChange('fallback');
          }
        }
      };
    };

    openSocketAttempt();
  }

  public sendInput(input: {
    throttle: ThrottleSetting;
    rudderIntent: number;
    aimWorldX: number;
    aimWorldY: number;
    firingMain: boolean;
    firingTorpedo: boolean;
  }): number | null {
    const now = performance.now();
    const importantChange =
      input.firingMain !== this.lastFiringState ||
      input.firingTorpedo !== this.lastTorpState ||
      input.throttle !== this.lastThrottle ||
      Math.abs(input.rudderIntent - this.lastRudderIntent) > 0.04;

    // Stream at ~20Hz unless fire/throttle/rudder state just changed
    if (!importantChange && now - this.lastInputSentAt < 45) {
      return null;
    }

    this.lastInputSentAt = now;
    this.lastFiringState = input.firingMain;
    this.lastTorpState = input.firingTorpedo;
    this.lastThrottle = input.throttle;
    this.lastRudderIntent = input.rudderIntent;
    this.inputSeq += 1;

    this.send({
      type: 'input',
      seq: this.inputSeq,
      ...input,
    });
    return this.inputSeq;
  }

  public sendAction(
    action: ClientActionType,
    aimWorldX?: number,
    aimWorldY?: number,
    launcherIndex?: number
  ): void {
    this.send({
      type: 'action',
      action,
      aimWorldX,
      aimWorldY,
      launcherIndex,
    });
  }

  public sendUpgradeShip(classId: ShipClassId): void {
    this.send({
      type: 'upgrade_ship',
      classId,
    });
  }

  public sendChat(text: string): void {
    this.send({
      type: 'chat',
      text,
    });
  }

  private send(msg: ClientMessage): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      try {
        this.ws.send(JSON.stringify(msg));
      } catch {
        // Ignore transient write errors
      }
    }
  }

  private clearRetryTimer(): void {
    if (this.retryTimer) {
      clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
  }

  private clearTimers(): void {
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    if (this.connectTimeout) {
      clearTimeout(this.connectTimeout);
      this.connectTimeout = null;
    }
    if (this.warmupPingTimer) {
      clearTimeout(this.warmupPingTimer);
      this.warmupPingTimer = null;
    }
    this.pendingPings.clear();
    this.clearRetryTimer();
  }

  public disconnect(): void {
    this.isIntentionalClose = true;
    this.hasJoined = false;
    this.clearTimers();
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // Ignore
      }
      this.ws = null;
    }
  }
}
