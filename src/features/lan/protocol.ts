import {
  MAX_MESSAGE_BYTES,
  MESSAGE_TYPES,
  PROTOCOL_VERSION,
  type AnyLanMessage,
  type LanMessage,
  type MessageType,
  type Payloads,
} from './lanTypes';

/**
 * Wire format: newline-delimited JSON. Every incoming line is parsed with
 * JSON.parse and checked field by field against the schema of its type.
 * Nothing received is ever evaluated or executed.
 */

/** UTF-8 byte length without allocating a buffer. */
export function utf8Length(text: string): number {
  let bytes = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    if (c < 0x80) bytes += 1;
    else if (c < 0x800) bytes += 2;
    else if (c >= 0xd800 && c <= 0xdbff) {
      bytes += 4;
      i++;
    } else bytes += 3;
  }
  return bytes;
}

export class ProtocolError extends Error {}

/** Serialises one message as a line. Throws if it is too large to send. */
export function encodeMessage<T extends MessageType>(msg: LanMessage<T>): string {
  const line = JSON.stringify(msg);
  if (utf8Length(line) > MAX_MESSAGE_BYTES) throw new ProtocolError('Message too large');
  return `${line}\n`;
}

// ---- Schema helpers ---------------------------------------------------------

type Check = (v: unknown) => boolean;
const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const str =
  (max = 200): Check =>
  (v) =>
    typeof v === 'string' && v.length <= max;
const nonEmpty =
  (max = 200): Check =>
  (v) =>
    typeof v === 'string' && v.length > 0 && v.length <= max;
const int =
  (min = 0, max = Number.MAX_SAFE_INTEGER): Check =>
  (v) =>
    typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;
const bool: Check = (v) => typeof v === 'boolean';
const oneOf =
  (...values: readonly unknown[]): Check =>
  (v) =>
    values.includes(v);
const nullable =
  (check: Check): Check =>
  (v) =>
    v === null || check(v);
const color = oneOf('w', 'b');
const uci: Check = (v) => typeof v === 'string' && /^[a-h][1-8][a-h][1-8][qrbn]?$/.test(v);
const fen: Check = (v) =>
  typeof v === 'string' &&
  v.length <= 100 &&
  /^[pnbrqkPNBRQK1-8/]+ [wb] [KQkq-]+ [a-h1-8-]+ \d+ \d+$/.test(v);
const shape =
  (fields: Record<string, Check>): Check =>
  (v) =>
    isObj(v) &&
    Object.keys(v).every((k) => k in fields) &&
    Object.entries(fields).every(([k, check]) => check(v[k]));
const MS = int(0, 24 * 60 * 60 * 1000);
const timeControl = shape({
  id: nonEmpty(40),
  label: str(40),
  initialMs: MS,
  incrementMs: int(0, 60_000),
});
const termination: Check = (v) =>
  shape({ type: oneOf('resignation', 'abandoned'), loser: color })(v) ||
  shape({ type: oneOf('timeout'), loser: color, draw: bool })(v) ||
  shape({ type: oneOf('agreement') })(v) ||
  shape({ type: oneOf('aborted'), reason: str(100) })(v);
const empty = shape({});

const schemas: { [T in MessageType]: Check } = {
  HELLO: shape({
    deviceId: nonEmpty(64),
    name: nonEmpty(20),
    appVersion: str(20),
    protocolVersion: int(0, 1000),
    status: oneOf('available', 'busy'),
  }),
  CHALLENGE: shape({
    challengeId: nonEmpty(64),
    timeControl,
    color: oneOf('w', 'b', 'random'),
  }),
  CHALLENGE_CANCEL: shape({
    challengeId: nonEmpty(64),
    reason: oneOf('cancelled', 'expired', 'tie-break'),
  }),
  CHALLENGE_ACCEPT: shape({ challengeId: nonEmpty(64) }),
  CHALLENGE_DECLINE: shape({
    challengeId: nonEmpty(64),
    reason: oneOf('declined', 'busy', 'tie-break'),
  }),
  GAME_START: shape({
    challengeId: nonEmpty(64),
    white: nonEmpty(64),
    whiteName: nonEmpty(20),
    blackName: nonEmpty(20),
    timeControl,
    initialFen: fen,
  }),
  MOVE: shape({ uci, ply: int(1, 10_000), fen, remainingMs: nullable(MS) }),
  ACK: shape({ ackSeq: int() }),
  RESIGN: empty,
  DRAW_OFFER: shape({ ply: int(0, 10_000) }),
  DRAW_RESPONSE: shape({ accept: bool }),
  TAKEBACK_REQUEST: shape({ ply: int(1, 10_000) }),
  TAKEBACK_RESPONSE: shape({ accept: bool, ply: int(1, 10_000) }),
  FLAG: shape({ loser: color }),
  CLAIM_DRAW: shape({ claim: oneOf('repetition', 'fifty'), ply: int(0, 10_000) }),
  REMATCH_OFFER: empty,
  REMATCH_RESPONSE: shape({ accept: bool }),
  SYNC_REQUEST: shape({ ply: int(0, 10_000) }),
  SYNC_STATE: shape({
    initialFen: fen,
    uciMoves: (v) => Array.isArray(v) && v.length <= 1500 && v.every(uci),
    claimed: nullable(oneOf('repetition', 'fifty')),
    ended: nullable(termination),
    remaining: nullable(shape({ w: MS, b: MS })),
  }),
  PING: shape({ t: int() }),
  PONG: shape({ t: int() }),
  BYE: shape({ reason: oneOf('pause', 'resume', 'leave') }),
};

export type DecodeResult = { ok: true; message: AnyLanMessage } | { ok: false; error: string };

/** Validates one parsed line. */
export function validateMessage(json: unknown): DecodeResult {
  if (!isObj(json)) return { ok: false, error: 'Not an object' };
  if (json.v !== PROTOCOL_VERSION) return { ok: false, error: 'Wrong protocol version' };
  if (typeof json.type !== 'string' || !(MESSAGE_TYPES as readonly string[]).includes(json.type)) {
    return { ok: false, error: 'Unknown message type' };
  }
  const type = json.type as MessageType;
  const allowed = new Set(['v', 'type', 'gameId', 'token', 'seq', 'payload']);
  if (!Object.keys(json).every((k) => allowed.has(k))) {
    return { ok: false, error: 'Unexpected field' };
  }
  if (!int()(json.seq)) return { ok: false, error: 'Bad sequence number' };
  if (json.gameId !== undefined && !nonEmpty(64)(json.gameId)) {
    return { ok: false, error: 'Bad game id' };
  }
  if (json.token !== undefined && !nonEmpty(64)(json.token)) {
    return { ok: false, error: 'Bad token' };
  }
  if (!schemas[type](json.payload)) return { ok: false, error: `Invalid ${type} payload` };
  return {
    ok: true,
    message: {
      v: PROTOCOL_VERSION,
      type,
      seq: json.seq as number,
      ...(json.gameId !== undefined ? { gameId: json.gameId as string } : {}),
      ...(json.token !== undefined ? { token: json.token as string } : {}),
      payload: json.payload as Payloads[typeof type],
    } as AnyLanMessage,
  };
}

/** Parses and validates one line (without its newline). */
export function decodeLine(line: string): DecodeResult {
  if (utf8Length(line) > MAX_MESSAGE_BYTES) return { ok: false, error: 'Message too large' };
  let json: unknown;
  try {
    json = JSON.parse(line);
  } catch {
    return { ok: false, error: 'Malformed JSON' };
  }
  return validateMessage(json);
}

/**
 * Reassembles lines from TCP chunks, which may split a message or merge
 * several. A line that grows past the size limit is discarded up to its
 * newline and reported once.
 */
export class FrameDecoder {
  private buffer = '';
  private discarding = false;

  push(chunk: string): DecodeResult[] {
    const results: DecodeResult[] = [];
    let data = chunk;
    while (data.length > 0) {
      const nl = data.indexOf('\n');
      if (nl === -1) {
        if (!this.discarding) {
          this.buffer += data;
          if (utf8Length(this.buffer) > MAX_MESSAGE_BYTES) {
            this.buffer = '';
            this.discarding = true;
            results.push({ ok: false, error: 'Message too large' });
          }
        }
        break;
      }
      const part = data.slice(0, nl);
      data = data.slice(nl + 1);
      if (this.discarding) {
        this.discarding = false;
        this.buffer = '';
        continue;
      }
      const line = (this.buffer + part).replace(/\r$/, '');
      this.buffer = '';
      if (line.trim() === '') continue;
      results.push(decodeLine(line));
    }
    return results;
  }
}

/** Random identifier (device ids, challenge ids, game ids, session tokens). */
export function randomId(length = 24): string {
  const alphabet = 'abcdefghijklmnopqrstuvwxyz0123456789';
  const bytes = new Uint8Array(length);
  const c = (globalThis as { crypto?: { getRandomValues?: (a: Uint8Array) => Uint8Array } }).crypto;
  if (c?.getRandomValues) c.getRandomValues(bytes);
  else for (let i = 0; i < length; i++) bytes[i] = Math.floor(Math.random() * 256);
  let out = '';
  for (const b of bytes) out += alphabet[b % alphabet.length];
  return out;
}
