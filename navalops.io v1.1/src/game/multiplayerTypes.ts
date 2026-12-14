/**
 * Shared Multiplayer Protocol, Room Sanitization & Chat Types
 */

import {
  Aircraft,
  Crate,
  GameMode,
  GameStats,
  Island,
  KillfeedEntry,
  OilRig,
  Projectile,
  ShipClassId,
  ShipEntity,
  TeamId,
  ThrottleSetting,
} from './types';

export interface ChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  team: TeamId;
  text: string;
  timestamp: number;
  isSystem?: boolean;
}

export interface RoomSummary {
  roomId: string;
  mode: GameMode;
  humans: number;
  bots: number;
}

export interface LobbyStatsResponse {
  globalHumans: number;
  totalHumans: number;
  activeRooms: number;
  rooms: RoomSummary[];
}

export type ClientActionType =
  | 'launch_missiles'
  | 'fire_single_torp'
  | 'launch_nuclear_torpedo'
  | 'toggle_dive'
  | 'deploy_smoke'
  | 'launch_decoy'
  | 'select_target'
  | 'respawn';

export type ClientMessage =
  | {
      type: 'join';
      name: string;
      roomId: string;
      mode: GameMode;
      team: TeamId;
    }
  | {
      type: 'input';
      seq: number;
      throttle: ThrottleSetting;
      rudderIntent: number;
      aimWorldX: number;
      aimWorldY: number;
      firingMain: boolean;
      firingTorpedo: boolean;
    }
  | {
      type: 'action';
      action: ClientActionType;
      aimWorldX?: number;
      aimWorldY?: number;
      launcherIndex?: number;
    }
  | {
      type: 'upgrade_ship';
      classId: ShipClassId;
    }
  | {
      type: 'chat';
      text: string;
    }
  | {
      type: 'ping';
      clientTime: number;
    };

export type ServerSoundEvent =
  | 'cannon'
  | 'ciws'
  | 'torpedo'
  | 'missile_launch'
  | 'missile_hit'
  | 'nuclear_hit'
  | 'aa_intercept'
  | 'decoy'
  | 'explosion'
  | 'sink'
  | 'level_up'
  | 'pickup'
  | 'dive'
  | 'bell';

export type ServerMessage =
  | {
      type: 'joined';
      playerId: string;
      roomId: string;
      mode: GameMode;
      team: TeamId;
      islands: Island[];
      oilRigs: OilRig[];
      chatHistory: ChatMessage[];
    }
  | {
      type: 'snapshot';
      serverTime: number;
      ackSeq?: number;
      ships: ShipEntity[];
      projectiles: Projectile[];
      aircraft: Aircraft[];
      oilRigs?: OilRig[];
      crates?: Crate[];
      killfeed?: KillfeedEntry[];
      blueKills: number;
      redKills: number;
      humanCount: number;
      stats: GameStats;
      upgradeChoices: ShipClassId[];
    }
  | {
      type: 'event';
      event: ServerSoundEvent;
      x?: number;
      y?: number;
      caliber?: number;
    }
  | {
      type: 'chat';
      message: ChatMessage;
    }
  | {
      type: 'game_over';
      stats: GameStats;
      killedBy?: string;
    }
  | {
      type: 'pong';
      clientTime: number;
      serverTime: number;
    }
  | {
      type: 'error';
      message: string;
    };

/**
 * Sanitizes a room code to safe uppercase alphanumeric/hyphen/underscore (3..16 chars),
 * returning 'GLOBAL' if empty or invalid.
 */
export function sanitizeRoomId(raw: string | null | undefined): string {
  if (!raw || typeof raw !== 'string') return 'GLOBAL';
  const cleaned = raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '')
    .slice(0, 16);
  if (cleaned.length < 3 || cleaned === 'GLOBAL') return 'GLOBAL';
  return cleaned;
}

/**
 * Generates a crisp, easy-to-share 6-character squad invite room code
 */
export function generateInviteRoomCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return code;
}

/**
 * Sanitizes commander callsign (strips control chars, trims, max 18 chars)
 */
export function sanitizeCallsign(raw: string | null | undefined): string {
  if (!raw || typeof raw !== 'string') return 'Admiral';
  const cleaned = raw
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 18);
  return cleaned || 'Admiral';
}

/**
 * Sanitizes live match chat text (strips control chars, trims, max 160 chars)
 */
export function sanitizeChatText(raw: string | null | undefined): string {
  if (!raw || typeof raw !== 'string') return '';
  return raw
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 160);
}

export function roundCoord(val: number): number {
  return Math.round(val * 10) / 10;
}

export function roundAngle(val: number): number {
  return Math.round(val * 1000) / 1000;
}

export const PUBLIC_SHARED_APP_URL =
  'https://navel-ops-v-1-1.onrender.com';

/**
 * Resolves a browser-reachable public URL origin so invite links shared from localhost
 * or private dev previews still open cleanly in friends' Android Chrome browsers.
 */
export function resolvePublicShareOrigin(currentOrigin?: string): string {
  const clean = (currentOrigin || '').trim().replace(/\/+$/, '');
  if (!clean) return PUBLIC_SHARED_APP_URL;

  try {
    const parsed = new URL(clean);
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host.startsWith('ais-dev-') ||
      host.startsWith('ais-pre-')
    ) {
      return PUBLIC_SHARED_APP_URL;
    }
    return clean;
  } catch {
    return PUBLIC_SHARED_APP_URL;
  }
}

/**
 * Resolves the multiplayer API origin for HTTP/WebSocket calls.
 * Packaged Android APK WebViews (`capacitor://`, `file://`, or Capacitor `https://localhost` without a port)
 * route to the live shared server, while local Express dev/Electron servers keep using currentOrigin.
 */
export function resolveServerOrigin(
  currentOrigin?: string,
  isNativeContainer: boolean = false
): string {
  const clean = (currentOrigin || '').trim().replace(/\/+$/, '');
  if (!clean || isNativeContainer) {
    return PUBLIC_SHARED_APP_URL;
  }
  try {
    const parsed = new URL(clean);
    if (
      parsed.protocol === 'capacitor:' ||
      parsed.protocol === 'ionic:' ||
      parsed.protocol === 'file:'
    ) {
      return PUBLIC_SHARED_APP_URL;
    }
    const host = parsed.hostname.toLowerCase();
    if ((host === 'localhost' || host === '127.0.0.1') && !parsed.port) {
      return PUBLIC_SHARED_APP_URL;
    }
    return clean;
  } catch {
    return PUBLIC_SHARED_APP_URL;
  }
}

export function resolveWebSocketUrl(
  currentOrigin?: string,
  isNativeContainer: boolean = false
): string {
  const origin = resolveServerOrigin(currentOrigin, isNativeContainer);
  const parsed = new URL(origin);
  const wsProto = parsed.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${wsProto}//${parsed.host}/ws`;
}

/**
 * Remote Render free-tier hosts can take ~25-35s to wake from sleep,
 * whereas local dev/Electron loopback servers respond within ~4.5s.
 */
export function getWebSocketConnectTimeoutMs(wsUrl: string): number {
  try {
    const parsed = new URL(wsUrl);
    const host = parsed.hostname.toLowerCase();
    if (host === 'localhost' || host === '127.0.0.1' || host === '0.0.0.0') {
      return 4500;
    }
    return 35000;
  } catch {
    return 4500;
  }
}

/**
 * Builds a shareable invite URL from an origin and roomId
 */
export function buildInviteUrl(
  origin: string,
  roomId: string,
  includeGlobalQuery: boolean = false
): string {
  const safeOrigin = (origin || '').replace(/\/+$/, '');
  const normalizedRoom = sanitizeRoomId(roomId);
  if (normalizedRoom === 'GLOBAL' && !includeGlobalQuery) {
    return safeOrigin || '/';
  }
  return `${safeOrigin}/?room=${encodeURIComponent(normalizedRoom)}`;
}

/**
 * Builds a pre-filled mailto: link for inviting friends via email with Android Chrome instructions
 */
export function buildEmailInviteHref(
  inviteUrl: string,
  roomCode: string,
  hostName: string = 'Admiral'
): string {
  const code = sanitizeRoomId(roomCode);
  const sender = sanitizeCallsign(hostName);
  const subject =
    code === 'GLOBAL'
      ? `Join me in NavalOps.io Global Ocean!`
      : `Join my NavalOps.io battle! (Code: ${code})`;

  const baseAppUrl = inviteUrl.split('?')[0] || PUBLIC_SHARED_APP_URL;
  const bodyLines = [
    `${sender} invited you to play NavalOps.io live multiplayer!`,
    '',
    'How to play on Android Mobile (opens directly in Chrome - no download needed):',
    `1. Tap this invite link: ${inviteUrl}`,
    '2. When the game opens in Chrome, tap "JOIN GLOBAL OCEAN" (or Battle Stations).',
    `3. If prompted for a room code, enter: ${code}`,
    '',
    `Game URL: ${baseAppUrl}`,
    `Invite Code: ${code}`,
  ];

  return `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(bodyLines.join('\n'))}`;
}

/**
 * Safely copies text to the clipboard using async Clipboard API with a DOM textarea fallback.
 */
export async function copyTextSafely(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback below when Permissions-Policy blocks async clipboard API
    }
  }
  if (typeof document !== 'undefined') {
    try {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.setAttribute('readonly', '');
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(textarea);
      return ok;
    } catch {
      return false;
    }
  }
  return false;
}
