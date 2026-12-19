import type { Color } from '@/lib/chess/types';

/** Bump when messages change incompatibly; players on other versions cannot be challenged. */
export const PROTOCOL_VERSION = 1;
/** mDNS / Android NSD service: `_chessmaster._tcp`. */
export const LAN_SERVICE_TYPE = 'chessmaster';
export const LAN_SERVICE_PROTOCOL = 'tcp';
/** Fixed TCP port, so manual connect only needs the IP address. */
export const LAN_PORT = 47653;
/** Any single message (one line of JSON) above this size is rejected. */
export const MAX_MESSAGE_BYTES = 16 * 1024;

export const MESSAGE_TYPES = [
  'HELLO',
  'CHALLENGE',
  'CHALLENGE_CANCEL',
  'CHALLENGE_ACCEPT',
  'CHALLENGE_DECLINE',
  'GAME_START',
  'MOVE',
  'ACK',
  'RESIGN',
  'DRAW_OFFER',
  'DRAW_RESPONSE',
  'TAKEBACK_REQUEST',
  'TAKEBACK_RESPONSE',
  'FLAG',
  'CLAIM_DRAW',
  'REMATCH_OFFER',
  'REMATCH_RESPONSE',
  'SYNC_REQUEST',
  'SYNC_STATE',
  'PING',
  'PONG',
  'BYE',
] as const;

export type MessageType = (typeof MESSAGE_TYPES)[number];

export type PeerStatus = 'available' | 'busy';
export type ColorPick = Color | 'random';

export interface TimeControlSpec {
  id: string;
  label: string;
  initialMs: number;
  incrementMs: number;
}

export interface Payloads {
  HELLO: {
    deviceId: string;
    name: string;
    appVersion: string;
    protocolVersion: number;
    status: PeerStatus;
  };
  CHALLENGE: { challengeId: string; timeControl: TimeControlSpec; color: ColorPick };
  CHALLENGE_CANCEL: { challengeId: string; reason: 'cancelled' | 'expired' | 'tie-break' };
  CHALLENGE_ACCEPT: { challengeId: string };
  CHALLENGE_DECLINE: { challengeId: string; reason: 'declined' | 'busy' | 'tie-break' };
  GAME_START: {
    challengeId: string;
    /** deviceId of the player with White. */
    white: string;
    whiteName: string;
    blackName: string;
    timeControl: TimeControlSpec;
    initialFen: string;
  };
  MOVE: { uci: string; ply: number; fen: string; remainingMs: number | null };
  ACK: { ackSeq: number };
  RESIGN: Record<string, never>;
  DRAW_OFFER: { ply: number };
  DRAW_RESPONSE: { accept: boolean };
  TAKEBACK_REQUEST: { ply: number };
  TAKEBACK_RESPONSE: { accept: boolean; ply: number };
  FLAG: { loser: Color };
  CLAIM_DRAW: { claim: 'repetition' | 'fifty'; ply: number };
  REMATCH_OFFER: Record<string, never>;
  REMATCH_RESPONSE: { accept: boolean };
  SYNC_REQUEST: { ply: number };
  SYNC_STATE: {
    initialFen: string;
    uciMoves: string[];
    claimed: 'repetition' | 'fifty' | null;
    ended: SyncTermination | null;
    remaining: Record<Color, number> | null;
  };
  PING: { t: number };
  PONG: { t: number };
  BYE: { reason: 'pause' | 'resume' | 'leave' };
}

export type SyncTermination =
  | { type: 'resignation'; loser: Color }
  | { type: 'timeout'; loser: Color; draw: boolean }
  | { type: 'agreement' }
  | { type: 'abandoned'; loser: Color }
  | { type: 'aborted'; reason: string };

/** One message on the wire: a single line of JSON. */
export interface LanMessage<T extends MessageType = MessageType> {
  v: number;
  type: T;
  /** Present on every in-game message (after GAME_START). */
  gameId?: string;
  token?: string;
  /** Per-sender sequence number, increasing. */
  seq: number;
  payload: Payloads[T];
}

export type AnyLanMessage = { [T in MessageType]: LanMessage<T> }[MessageType];

/** A player seen on the network (discovery or manual connect). */
export interface LanPeer {
  deviceId: string;
  name: string;
  host: string;
  port: number;
  appVersion: string;
  protocolVersion: number;
  status: PeerStatus;
  /** Found by typing the IP address rather than by discovery. */
  manual?: boolean;
}
