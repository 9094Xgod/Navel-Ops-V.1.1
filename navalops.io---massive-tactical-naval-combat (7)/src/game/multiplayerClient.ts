/**
 * Browser WebSocket Client for NavalOps.io Live Multiplayer
 */

import { GameMode, GameStats, ShipClassId, TeamId, ThrottleSetting } from './types';
import {
  ChatMessage,
  ClientActionType,
  ClientMessage,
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
  private inputSeq: number = 0;
  private lastInputSentAt: number = 0;
  private lastFiringState: boolean = false;
  private lastTorpState: boolean = false;
  private lastThrottle: ThrottleSetting = 0;
  private lastRudderIntent: number = 0;
  private isIntentionalClose: boolean = false;
  private hasJoined: boolean = false;

  constructor(handlers: MultiplayerClientHandlers) {
    this.handlers = handlers;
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
    const wsUrl = resolveWebSocketUrl(window.location.origin, isNativeCap);

    try {
      const ws = new WebSocket(wsUrl);
      this.ws = ws;

      // Fallback to Solo mode cleanly if WS fails to open within 4.5s
      this.connectTimeout = setTimeout(() => {
        if (!this.hasJoined && this.ws === ws) {
          ws.close();
          this.handlers.onStatusChange('fallback');
        }
      }, 4500);

      ws.onopen = () => {
        if (this.ws !== ws) return;
        this.send({
          type: 'join',
          name: params.name,
          roomId: params.roomId,
          mode: params.mode,
          team: params.team,
        });

        this.pingTimer = setInterval(() => {
          this.send({ type: 'ping', clientTime: Date.now() });
        }, 3000);
        this.send({ type: 'ping', clientTime: Date.now() });
      };

      ws.onmessage = (evt) => {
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
            if (this.connectTimeout) {
              clearTimeout(this.connectTimeout);
              this.connectTimeout = null;
            }
            this.handlers.onStatusChange('connected');
            this.handlers.onJoined(msg);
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
          case 'pong':
            this.handlers.onPingUpdate(Math.max(1, Date.now() - msg.clientTime));
            break;
          case 'error':
            this.handlers.onError?.(msg.message);
            break;
          default:
            break;
        }
      };

      ws.onerror = () => {
        if (!this.hasJoined && !this.isIntentionalClose) {
          this.handlers.onStatusChange('fallback');
        }
      };

      ws.onclose = () => {
        this.clearTimers();
        if (!this.isIntentionalClose) {
          this.handlers.onStatusChange(this.hasJoined ? 'disconnected' : 'fallback');
        }
      };
    } catch {
      this.handlers.onStatusChange('fallback');
    }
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

  private clearTimers(): void {
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    if (this.connectTimeout) {
      clearTimeout(this.connectTimeout);
      this.connectTimeout = null;
    }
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
