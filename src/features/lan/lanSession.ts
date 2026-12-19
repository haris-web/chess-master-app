import { hasMatingMaterial } from '@/features/clock/clockService';
import type { TimeControl } from '@/features/clock/clockTypes';
import { timeControlFromId, UNLIMITED } from '@/features/clock/timeControls';
import { currentFen, getStatus } from '@/features/game/gameService';
import type { Termination } from '@/features/game/gameTypes';
import { uciToMove } from '@/lib/chess/chessAdapter';
import { opposite, START_FEN, type Color } from '@/lib/chess/types';
import { monotonicNow } from '@/lib/time/monotonic';
import type { GameStore, GameStoreApi } from '@/store/gameStore';

import {
  CHALLENGE_TIMEOUT_MS,
  MOVE_RESEND_MS,
  PING_INTERVAL_MS,
  PONG_TIMEOUT_MS,
  RECONNECT_RETRY_MS,
  RECONNECT_WINDOW_MS,
  remainingFor,
} from './lanClock';
import {
  LAN_PORT,
  PROTOCOL_VERSION,
  type AnyLanMessage,
  type ColorPick,
  type LanMessage,
  type LanPeer,
  type MessageType,
  type Payloads,
  type PeerStatus,
  type TimeControlSpec,
} from './lanTypes';
import { encodeMessage, FrameDecoder, randomId } from './protocol';
import type { LanConnection, LanTransport } from './transport';

export interface LanIdentity {
  deviceId: string;
  name: string;
}

export interface OutgoingChallenge {
  challengeId: string;
  peer: LanPeer;
  timeControl: TimeControlSpec;
  color: ColorPick;
}

export interface IncomingChallenge {
  challengeId: string;
  from: { deviceId: string; name: string };
  timeControl: TimeControlSpec;
  /** The challenger's colour choice. */
  color: ColorPick;
}

export interface LanGameInfo {
  gameId: string;
  token: string;
  /** The challenger: its state is the source of truth when the boards disagree. */
  host: boolean;
  myColor: Color;
  opponent: { deviceId: string; name: string };
  timeControl: TimeControlSpec;
  initialFen: string;
}

/** connected → lost (no message for 10 s / socket closed) → gave-up after 60 s. */
export type ConnectionState = 'connected' | 'lost' | 'gave-up';

export interface LanSnapshot {
  listening: boolean;
  port: number | null;
  outgoing: OutgoingChallenge | null;
  incoming: IncomingChallenge | null;
  game: LanGameInfo | null;
  connection: ConnectionState;
  /** The opponent sent their app to the background. */
  opponentAway: boolean;
  /** The opponent left the game (Back → Leave). */
  opponentLeft: boolean;
  drawOffered: boolean;
  drawPending: boolean;
  takebackRequested: boolean;
  takebackPending: boolean;
  rematchOffered: boolean;
  rematchPending: boolean;
  /** Last message for the user, e.g. "Ana declined the challenge". */
  notice: string | null;
  manualPeers: LanPeer[];
}

export interface Timers {
  setTimeout: (fn: () => void, ms: number) => unknown;
  clearTimeout: (id: unknown) => void;
  setInterval: (fn: () => void, ms: number) => unknown;
  clearInterval: (id: unknown) => void;
}

const realTimers: Timers = {
  setTimeout: (fn, ms) => setTimeout(fn, ms),
  clearTimeout: (id) => clearTimeout(id as ReturnType<typeof setTimeout>),
  setInterval: (fn, ms) => setInterval(fn, ms),
  clearInterval: (id) => clearInterval(id as ReturnType<typeof setInterval>),
};

export interface LanSessionOptions {
  identity: LanIdentity;
  transport: LanTransport;
  store: GameStoreApi;
  appVersion: string;
  port?: number;
  timers?: Timers;
  random?: () => number;
}

/** Messages that belong to a game and must carry its gameId and token. */
const GAME_MESSAGES = new Set<MessageType>([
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
  'BYE',
]);

/** Plies an accepted takeback removes so that `requester` is to move again. */
export function takebackPlies(
  moveCount: number,
  lastMover: Color | null,
  requester: Color,
): number {
  if (moveCount === 0 || lastMover === null) return 0;
  if (lastMover === requester) return 1;
  return moveCount >= 2 ? 2 : 0;
}

/** Same plies between two offers from one player. */
export const LAN_DRAW_COOLDOWN_PLIES = 4;
const MAX_SEEN_SEQ = 500;

export function lanTimeControl(spec: TimeControlSpec): TimeControl {
  if (spec.initialMs === 0) return UNLIMITED;
  const preset = timeControlFromId(spec.id);
  if (preset.initialMs === spec.initialMs && preset.incrementMs === spec.incrementMs) return preset;
  return {
    id: spec.id,
    category: 'custom',
    label: spec.label,
    initialMs: spec.initialMs,
    incrementMs: spec.incrementMs,
  };
}

interface Link {
  conn: LanConnection;
  decoder: FrameDecoder;
  deviceId: string | null;
  peer: LanPeer | null;
  helloSent: boolean;
  replaced: boolean;
  host: string;
}

/**
 * One device's side of Wi-Fi play: connections, challenges and a synchronised
 * game. It drives the game store like a local player would and mirrors local
 * moves, resignations, flags and claims to the opponent.
 */
export class LanSession {
  private readonly identity: LanIdentity;
  private readonly transport: LanTransport;
  private readonly store: GameStoreApi;
  private readonly appVersion: string;
  private readonly timers: Timers;
  private readonly random: () => number;
  private readonly portWanted: number;

  private snap: LanSnapshot = {
    listening: false,
    port: null,
    outgoing: null,
    incoming: null,
    game: null,
    connection: 'connected',
    opponentAway: false,
    opponentLeft: false,
    drawOffered: false,
    drawPending: false,
    takebackRequested: false,
    takebackPending: false,
    rematchOffered: false,
    rematchPending: false,
    notice: null,
    manualPeers: [],
  };
  private listeners = new Set<() => void>();

  private links = new Map<string, Link>();
  private pendingLinks = new Set<Link>();
  private spareLinks = new Set<Link>();
  private manualWaiters = new Map<Link, (peer: LanPeer) => void>();
  private knownPeers = new Map<string, LanPeer>();
  private seq = 0;
  private seen = new Map<string, number[]>();
  private pendingAcks = new Map<number, LanMessage<'MOVE'>>();
  private acceptedChallenge: { challengeId: string; from: string } | null = null;

  private outgoingTimer: unknown = null;
  private incomingTimer: unknown = null;
  private pingTimer: unknown = null;
  private clockTimer: unknown = null;
  private resendTimer: unknown = null;
  private reconnectTimer: unknown = null;
  private lastHeard = 0;
  private lostSince: number | null = null;
  private appActive = true;
  private applyingRemote = false;
  private unsubscribeStore: (() => void) | null = null;
  private lastDrawOfferPly: number | null = null;

  constructor(options: LanSessionOptions) {
    this.identity = options.identity;
    this.transport = options.transport;
    this.store = options.store;
    this.appVersion = options.appVersion;
    this.timers = options.timers ?? realTimers;
    this.random = options.random ?? Math.random;
    this.portWanted = options.port ?? LAN_PORT;
  }

  // ---- Observable state -----------------------------------------------------

  getSnapshot = (): LanSnapshot => this.snap;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  private update(patch: Partial<LanSnapshot>): void {
    this.snap = { ...this.snap, ...patch };
    for (const l of this.listeners) l();
  }

  get deviceId(): string {
    return this.identity.deviceId;
  }

  setName(name: string): void {
    this.identity.name = name;
  }

  clearNotice(): void {
    if (this.snap.notice !== null) this.update({ notice: null });
  }

  /** In a game that has not ended. */
  inGame(): boolean {
    return this.snap.game !== null && !this.state().status.isOver;
  }

  status(): PeerStatus {
    return this.inGame() || this.snap.outgoing !== null ? 'busy' : 'available';
  }

  private state(): GameStore {
    return this.store.getState();
  }

  // ---- Lifecycle ---------------------------------------------------------------

  /** Starts accepting connections. Only while the Wi-Fi screen or a Wi-Fi game is open. */
  async start(): Promise<number> {
    if (this.snap.listening && this.snap.port !== null) return this.snap.port;
    const port = await this.transport.listen(this.portWanted, (conn) => this.addLink(conn, null));
    this.update({ listening: true, port });
    return port;
  }

  /** Stops listening and closes everything unless a game is in progress. */
  stopIfIdle(): void {
    if (this.inGame()) return;
    this.stop();
  }

  stop(): void {
    this.transport.stopListening();
    this.clearChallengeTimers();
    this.stopGameTimers();
    this.unsubscribeStore?.();
    this.unsubscribeStore = null;
    for (const link of [...this.links.values(), ...this.pendingLinks, ...this.spareLinks]) {
      link.replaced = true;
      link.conn.close();
    }
    this.links.clear();
    this.pendingLinks.clear();
    this.spareLinks.clear();
    this.pendingAcks.clear();
    this.acceptedChallenge = null;
    this.update({
      listening: false,
      port: null,
      outgoing: null,
      incoming: null,
      game: null,
      connection: 'connected',
      opponentAway: false,
      opponentLeft: false,
      drawOffered: false,
      drawPending: false,
      takebackRequested: false,
      takebackPending: false,
      rematchOffered: false,
      rematchPending: false,
    });
  }

  // ---- Connections -------------------------------------------------------------

  private addLink(conn: LanConnection, host: string | null): Link {
    const link: Link = {
      conn,
      decoder: new FrameDecoder(),
      deviceId: null,
      peer: null,
      helloSent: false,
      replaced: false,
      host: host ?? conn.remoteAddress,
    };
    this.pendingLinks.add(link);
    conn.onData((chunk) => {
      for (const res of link.decoder.push(chunk)) {
        if (res.ok) this.receive(link, res.message);
      }
    });
    conn.onClose(() => this.onLinkClosed(link));
    return link;
  }

  private onLinkClosed(link: Link): void {
    this.pendingLinks.delete(link);
    this.manualWaiters.delete(link);
    this.spareLinks.delete(link);
    if (link.deviceId && this.links.get(link.deviceId) === link) {
      this.links.delete(link.deviceId);
      const spare = [...this.spareLinks].find((l) => l.deviceId === link.deviceId);
      if (spare) {
        this.spareLinks.delete(spare);
        this.links.set(link.deviceId, spare);
        return;
      }
    }
    if (link.replaced) return;
    const game = this.snap.game;
    if (game && link.deviceId === game.opponent.deviceId && this.inGame()) this.markLost();
  }

  private hello(link: Link): void {
    link.helloSent = true;
    this.sendOn(link, 'HELLO', {
      deviceId: this.identity.deviceId,
      name: this.identity.name,
      appVersion: this.appVersion,
      protocolVersion: PROTOCOL_VERSION,
      status: this.status(),
    });
  }

  private async linkTo(peer: { deviceId: string; host: string; port: number }): Promise<Link> {
    const existing = this.links.get(peer.deviceId);
    if (existing) return existing;
    const conn = await this.transport.connect(peer.host, peer.port);
    const link = this.addLink(conn, peer.host);
    link.deviceId = peer.deviceId;
    this.pendingLinks.delete(link);
    this.links.set(peer.deviceId, link);
    this.hello(link);
    return link;
  }

  /** Connects to an IP address typed by the user; resolves with the player found there. */
  connectManual(host: string, port: number = LAN_PORT, timeoutMs = 5_000): Promise<LanPeer> {
    return new Promise((resolve, reject) => {
      let done = false;
      const timer = this.timers.setTimeout(() => {
        if (done) return;
        done = true;
        reject(new Error('No answer from that address'));
      }, timeoutMs);
      this.transport
        .connect(host, port)
        .then((conn) => {
          const link = this.addLink(conn, host);
          this.manualWaiters.set(link, (peer) => {
            if (done) return;
            done = true;
            this.timers.clearTimeout(timer);
            const manual = { ...peer, host, port, manual: true };
            this.knownPeers.set(peer.deviceId, manual);
            this.update({
              manualPeers: [
                ...this.snap.manualPeers.filter((p) => p.deviceId !== peer.deviceId),
                manual,
              ],
            });
            resolve(manual);
          });
          this.hello(link);
        })
        .catch(() => {
          if (done) return;
          done = true;
          this.timers.clearTimeout(timer);
          reject(new Error('Could not connect to that address'));
        });
    });
  }

  /** Discovery saw a player (again); used to reconnect after an address change. */
  notePeer(peer: LanPeer): void {
    this.knownPeers.set(peer.deviceId, peer);
  }

  // ---- Sending ---------------------------------------------------------------------

  private sendOn<T extends MessageType>(link: Link, type: T, payload: Payloads[T]): LanMessage<T> {
    const game = this.snap.game;
    const msg: LanMessage<T> = {
      v: PROTOCOL_VERSION,
      type,
      seq: ++this.seq,
      payload,
      ...(game && (GAME_MESSAGES.has(type) || type === 'GAME_START')
        ? { gameId: game.gameId, token: game.token }
        : {}),
    };
    link.conn.send(encodeMessage(msg));
    return msg;
  }

  private sendToOpponent<T extends MessageType>(
    type: T,
    payload: Payloads[T],
  ): LanMessage<T> | null {
    const game = this.snap.game;
    if (!game) return null;
    const link = this.links.get(game.opponent.deviceId);
    if (!link) {
      // Still counts as sent: MOVEs are queued for resend, the rest is
      // reconciled by SYNC_STATE after the reconnect.
      const msg: LanMessage<T> = {
        v: PROTOCOL_VERSION,
        type,
        seq: ++this.seq,
        payload,
        gameId: game.gameId,
        token: game.token,
      };
      return msg;
    }
    return this.sendOn(link, type, payload);
  }

  // ---- Receiving -------------------------------------------------------------------

  private isDuplicate(deviceId: string, seq: number): boolean {
    const list = this.seen.get(deviceId) ?? [];
    if (list.includes(seq)) return true;
    list.push(seq);
    if (list.length > MAX_SEEN_SEQ) list.shift();
    this.seen.set(deviceId, list);
    return false;
  }

  private receive(link: Link, msg: AnyLanMessage): void {
    if (msg.type === 'HELLO') {
      this.onHello(link, msg.payload);
      return;
    }
    const from = link.deviceId;
    // Nothing but HELLO is accepted before the other side has introduced itself.
    if (!from || (this.links.get(from) !== link && !this.spareLinks.has(link))) return;
    const game = this.snap.game;
    const fromOpponent = game !== null && game.opponent.deviceId === from;
    if (fromOpponent) this.lastHeard = monotonicNow();
    if (GAME_MESSAGES.has(msg.type)) {
      if (!game || !fromOpponent || msg.gameId !== game.gameId || msg.token !== game.token) return;
    }
    if (this.isDuplicate(from, msg.seq)) {
      // A resent MOVE whose ACK was lost: acknowledge it again.
      if (msg.type === 'MOVE') this.sendOn(link, 'ACK', { ackSeq: msg.seq });
      return;
    }
    switch (msg.type) {
      case 'PING':
        this.sendOn(link, 'PONG', { t: msg.payload.t });
        return;
      case 'PONG':
        return;
      case 'CHALLENGE':
        this.onChallenge(link, msg.payload);
        return;
      case 'CHALLENGE_CANCEL':
        this.onChallengeCancel(from, msg.payload);
        return;
      case 'CHALLENGE_ACCEPT':
        this.onChallengeAccept(link, msg.payload);
        return;
      case 'CHALLENGE_DECLINE':
        this.onChallengeDecline(from, msg.payload);
        return;
      case 'GAME_START':
        this.onGameStart(link, msg as LanMessage<'GAME_START'>);
        return;
      case 'MOVE':
        this.onMove(link, msg as LanMessage<'MOVE'>);
        return;
      case 'ACK':
        this.pendingAcks.delete(msg.payload.ackSeq);
        return;
      case 'RESIGN':
        this.remote((s) => s.endWith({ type: 'resignation', loser: this.oppColor() }));
        return;
      case 'FLAG':
        this.onFlag(msg.payload.loser);
        return;
      case 'CLAIM_DRAW':
        this.onClaimDraw(msg.payload);
        return;
      case 'DRAW_OFFER':
        if (this.inGame()) this.update({ drawOffered: true });
        return;
      case 'DRAW_RESPONSE':
        this.onDrawResponse(msg.payload.accept);
        return;
      case 'TAKEBACK_REQUEST':
        if (this.inGame() && msg.payload.ply === this.state().core.moves.length) {
          this.update({ takebackRequested: true });
        }
        return;
      case 'TAKEBACK_RESPONSE':
        this.onTakebackResponse(msg.payload);
        return;
      case 'REMATCH_OFFER':
        if (!this.inGame()) this.update({ rematchOffered: true });
        return;
      case 'REMATCH_RESPONSE':
        this.onRematchResponse(msg.payload.accept);
        return;
      case 'SYNC_REQUEST':
        if (game?.host) this.sendSyncState();
        return;
      case 'SYNC_STATE':
        if (!game?.host) this.applySyncState(msg.payload);
        return;
      case 'BYE':
        this.onBye(msg.payload.reason);
        return;
    }
  }

  private onHello(link: Link, hello: Payloads['HELLO']): void {
    if (hello.deviceId === this.identity.deviceId) {
      link.replaced = true;
      link.conn.close();
      return;
    }
    const peer: LanPeer = {
      deviceId: hello.deviceId,
      name: hello.name,
      host: link.host,
      port: this.knownPeers.get(hello.deviceId)?.port ?? LAN_PORT,
      appVersion: hello.appVersion,
      protocolVersion: hello.protocolVersion,
      status: hello.status,
    };
    link.peer = peer;
    link.deviceId = hello.deviceId;
    this.pendingLinks.delete(link);
    const old = this.links.get(hello.deviceId);
    // Both sides may connect at once: keep the first link as primary and the
    // other as a spare (still read), promoted if the primary closes.
    if (old && old !== link) this.spareLinks.add(link);
    else this.links.set(hello.deviceId, link);
    if (!this.knownPeers.has(hello.deviceId)) this.knownPeers.set(hello.deviceId, peer);
    if (!link.helloSent) this.hello(link);
    const waiter = this.manualWaiters.get(link);
    if (waiter) {
      this.manualWaiters.delete(link);
      waiter(peer);
    }
    const game = this.snap.game;
    if (game && game.opponent.deviceId === hello.deviceId && this.snap.connection !== 'connected') {
      this.onReconnected();
    }
  }

  // ---- Challenges ------------------------------------------------------------------

  /** Sends a challenge. Resolves false if it could not be sent. */
  async challenge(peer: LanPeer, timeControl: TimeControlSpec, color: ColorPick): Promise<boolean> {
    if (this.inGame() || this.snap.outgoing || peer.protocolVersion !== PROTOCOL_VERSION)
      return false;
    const challengeId = randomId();
    this.knownPeers.set(peer.deviceId, peer);
    const outgoing: OutgoingChallenge = { challengeId, peer, timeControl, color };
    this.update({ outgoing, notice: null });
    let link: Link;
    try {
      link = await this.linkTo(peer);
    } catch {
      if (this.outgoingId() === challengeId) {
        this.update({ outgoing: null, notice: `Could not reach ${peer.name}` });
      }
      return false;
    }
    if (this.outgoingId() !== challengeId) return false;
    this.sendOn(link, 'CHALLENGE', { challengeId, timeControl, color });
    this.outgoingTimer = this.timers.setTimeout(() => {
      if (this.snap.outgoing?.challengeId !== challengeId) return;
      this.sendOn(link, 'CHALLENGE_CANCEL', { challengeId, reason: 'expired' });
      this.update({ outgoing: null, notice: `${peer.name} did not answer in time` });
    }, CHALLENGE_TIMEOUT_MS);
    return true;
  }

  /** Read through a method: property narrowing does not survive the await in challenge(). */
  private outgoingId(): string | null {
    return this.snap.outgoing?.challengeId ?? null;
  }

  cancelChallenge(): void {
    const out = this.snap.outgoing;
    if (!out) return;
    this.timers.clearTimeout(this.outgoingTimer);
    const link = this.links.get(out.peer.deviceId);
    if (link)
      this.sendOn(link, 'CHALLENGE_CANCEL', { challengeId: out.challengeId, reason: 'cancelled' });
    this.update({ outgoing: null });
  }

  acceptChallenge(): void {
    const inc = this.snap.incoming;
    if (!inc) return;
    const link = this.links.get(inc.from.deviceId);
    this.timers.clearTimeout(this.incomingTimer);
    if (!link) {
      this.update({ incoming: null, notice: `${inc.from.name} is no longer connected` });
      return;
    }
    this.acceptedChallenge = { challengeId: inc.challengeId, from: inc.from.deviceId };
    this.sendOn(link, 'CHALLENGE_ACCEPT', { challengeId: inc.challengeId });
    this.update({ incoming: null });
  }

  declineChallenge(): void {
    const inc = this.snap.incoming;
    if (!inc) return;
    this.timers.clearTimeout(this.incomingTimer);
    const link = this.links.get(inc.from.deviceId);
    if (link)
      this.sendOn(link, 'CHALLENGE_DECLINE', { challengeId: inc.challengeId, reason: 'declined' });
    this.update({ incoming: null });
  }

  private onChallenge(link: Link, c: Payloads['CHALLENGE']): void {
    const from = link.peer!;
    const decline = (reason: 'busy' | 'tie-break') =>
      this.sendOn(link, 'CHALLENGE_DECLINE', { challengeId: c.challengeId, reason });
    if (
      this.inGame() ||
      (this.snap.incoming && this.snap.incoming.from.deviceId !== from.deviceId)
    ) {
      decline('busy');
      return;
    }
    const out = this.snap.outgoing;
    let notice: string | null = null;
    if (out) {
      if (out.peer.deviceId !== from.deviceId) {
        decline('busy');
        return;
      }
      // Both challenged each other at once: the challenge from the lower deviceId stands.
      if (this.identity.deviceId < from.deviceId) {
        decline('tie-break');
        this.update({
          notice: `You and ${from.name} challenged each other at once. Your challenge was kept.`,
        });
        return;
      }
      this.timers.clearTimeout(this.outgoingTimer);
      notice = `You and ${from.name} challenged each other at once. ${from.name}'s challenge was kept.`;
    }
    this.timers.clearTimeout(this.incomingTimer);
    const incoming: IncomingChallenge = {
      challengeId: c.challengeId,
      from: { deviceId: from.deviceId, name: from.name },
      timeControl: c.timeControl,
      color: c.color,
    };
    this.update({ incoming, outgoing: null, notice });
    this.incomingTimer = this.timers.setTimeout(() => {
      if (this.snap.incoming?.challengeId !== c.challengeId) return;
      this.update({ incoming: null, notice: `The challenge from ${from.name} expired` });
    }, CHALLENGE_TIMEOUT_MS);
  }

  private onChallengeCancel(from: string, c: Payloads['CHALLENGE_CANCEL']): void {
    const inc = this.snap.incoming;
    if (!inc || inc.challengeId !== c.challengeId || inc.from.deviceId !== from) return;
    this.timers.clearTimeout(this.incomingTimer);
    this.update({
      incoming: null,
      notice:
        c.reason === 'expired'
          ? `The challenge from ${inc.from.name} expired`
          : `${inc.from.name} cancelled the challenge`,
    });
  }

  private onChallengeDecline(from: string, c: Payloads['CHALLENGE_DECLINE']): void {
    const out = this.snap.outgoing;
    if (!out || out.challengeId !== c.challengeId || out.peer.deviceId !== from) return;
    this.timers.clearTimeout(this.outgoingTimer);
    const notice =
      c.reason === 'busy'
        ? `${out.peer.name} is busy right now`
        : c.reason === 'tie-break'
          ? `You and ${out.peer.name} challenged each other at once. ${out.peer.name}'s challenge was kept.`
          : `${out.peer.name} declined the challenge`;
    this.update({ outgoing: null, notice });
  }

  private onChallengeAccept(link: Link, c: Payloads['CHALLENGE_ACCEPT']): void {
    const out = this.snap.outgoing;
    if (!out || out.challengeId !== c.challengeId || out.peer.deviceId !== link.deviceId) return;
    this.timers.clearTimeout(this.outgoingTimer);
    const myColor: Color = out.color === 'random' ? (this.random() < 0.5 ? 'w' : 'b') : out.color;
    const opponent = { deviceId: out.peer.deviceId, name: link.peer?.name ?? out.peer.name };
    this.startHostedGame(link, c.challengeId, myColor, opponent, out.timeControl);
  }

  private startHostedGame(
    link: Link,
    challengeId: string,
    myColor: Color,
    opponent: { deviceId: string; name: string },
    timeControl: TimeControlSpec,
  ): void {
    const info: LanGameInfo = {
      gameId: randomId(),
      token: randomId(32),
      host: true,
      myColor,
      opponent,
      timeControl,
      initialFen: START_FEN,
    };
    const white = myColor === 'w' ? this.identity : opponent;
    const black = myColor === 'w' ? opponent : this.identity;
    this.beginGame(info);
    this.sendOn(link, 'GAME_START', {
      challengeId,
      white: white.deviceId,
      whiteName: white.name,
      blackName: black.name,
      timeControl,
      initialFen: info.initialFen,
    });
  }

  private onGameStart(link: Link, msg: LanMessage<'GAME_START'>): void {
    const p = msg.payload;
    const from = link.deviceId!;
    const current = this.snap.game;
    const isAccepted =
      this.acceptedChallenge?.challengeId === p.challengeId && this.acceptedChallenge.from === from;
    const isRematch =
      current !== null &&
      !current.host &&
      current.opponent.deviceId === from &&
      !this.inGame() &&
      (this.snap.rematchPending ||
        this.snap.rematchOffered ||
        p.challengeId.startsWith('rematch-'));
    if ((!isAccepted && !isRematch) || !msg.gameId || !msg.token) return;
    this.acceptedChallenge = null;
    const myColor: Color = p.white === this.identity.deviceId ? 'w' : 'b';
    this.beginGame({
      gameId: msg.gameId,
      token: msg.token,
      host: false,
      myColor,
      opponent: { deviceId: from, name: myColor === 'w' ? p.blackName : p.whiteName },
      timeControl: p.timeControl,
      initialFen: p.initialFen,
    });
  }

  // ---- Game ------------------------------------------------------------------------

  private oppColor(): Color {
    return opposite(this.snap.game?.myColor ?? 'w');
  }

  private beginGame(info: LanGameInfo): void {
    this.stopGameTimers();
    this.unsubscribeStore?.();
    this.pendingAcks.clear();
    this.lastDrawOfferPly = null;
    const me = this.identity.name;
    const them = info.opponent.name;
    this.applyingRemote = true;
    this.state().newGame({
      mode: 'lan',
      players: info.myColor === 'w' ? { white: me, black: them } : { white: them, black: me },
      controllable: [info.myColor],
      humanColor: info.myColor,
      orientation: info.myColor,
      timeControl: lanTimeControl(info.timeControl),
      initialFen: info.initialFen,
      remoteColor: opposite(info.myColor),
    });
    this.applyingRemote = false;
    this.unsubscribeStore = this.store.subscribe((s, prev) => this.onStoreChange(s, prev));
    this.lastHeard = monotonicNow();
    this.lostSince = null;
    this.update({
      game: info,
      outgoing: null,
      incoming: null,
      connection: 'connected',
      opponentAway: false,
      opponentLeft: false,
      drawOffered: false,
      drawPending: false,
      takebackRequested: false,
      takebackPending: false,
      rematchOffered: false,
      rematchPending: false,
      notice: null,
    });
    this.pingTimer = this.timers.setInterval(() => this.pingTick(), PING_INTERVAL_MS);
    this.clockTimer = this.timers.setInterval(() => this.clockTick(), 500);
    this.resendTimer = this.timers.setInterval(() => this.resendTick(), MOVE_RESEND_MS);
  }

  private stopGameTimers(): void {
    for (const t of [this.pingTimer, this.clockTimer, this.resendTimer]) {
      if (t !== null) this.timers.clearInterval(t);
    }
    this.pingTimer = this.clockTimer = this.resendTimer = null;
    if (this.reconnectTimer !== null) this.timers.clearTimeout(this.reconnectTimer);
    this.reconnectTimer = null;
  }

  private clearChallengeTimers(): void {
    this.timers.clearTimeout(this.outgoingTimer);
    this.timers.clearTimeout(this.incomingTimer);
  }

  /** Runs a store change that came from the opponent (not mirrored back). */
  private remote(fn: (s: GameStore) => void): void {
    this.applyingRemote = true;
    try {
      fn(this.state());
    } finally {
      this.applyingRemote = false;
    }
    this.afterEnd();
  }

  /** Local actions in the store are mirrored to the opponent. */
  private onStoreChange(s: GameStore, prev: GameStore): void {
    const game = this.snap.game;
    if (!game || this.applyingRemote || s.gameId !== prev.gameId) return;
    const moves = s.core.moves;
    if (moves.length === prev.core.moves.length + 1 && moves.at(-1)!.color === game.myColor) {
      const move = moves.at(-1)!;
      const msg = this.sendToOpponent('MOVE', {
        uci: move.uci,
        ply: moves.length,
        fen: move.fenAfter,
        remainingMs: s.clock ? Math.max(0, Math.round(s.clock.remaining[game.myColor])) : null,
      });
      if (msg) this.pendingAcks.set(msg.seq, msg);
      // A move answers pending requests: an open draw offer or takeback request is declined.
      const patch: Partial<LanSnapshot> = {};
      if (this.snap.drawOffered) {
        this.sendToOpponent('DRAW_RESPONSE', { accept: false });
        patch.drawOffered = false;
      }
      if (this.snap.takebackRequested) {
        this.sendToOpponent('TAKEBACK_RESPONSE', { accept: false, ply: moves.length - 1 });
        patch.takebackRequested = false;
      }
      if (Object.keys(patch).length > 0) this.update(patch);
    }
    if (s.core.claimed && !prev.core.claimed) {
      this.sendToOpponent('CLAIM_DRAW', { claim: s.core.claimed, ply: moves.length });
    }
    const ended = s.core.ended;
    if (ended && !prev.core.ended) {
      if (ended.type === 'resignation' && ended.loser === game.myColor)
        this.sendToOpponent('RESIGN', {});
      if (ended.type === 'timeout') this.sendToOpponent('FLAG', { loser: ended.loser });
    }
    if (s.status.isOver && !prev.status.isOver) this.afterEnd();
  }

  /** After the game ends: no more pings or clock checks, but the link stays for a rematch. */
  private afterEnd(): void {
    if (!this.state().status.isOver) return;
    for (const t of [this.clockTimer]) if (t !== null) this.timers.clearInterval(t);
    this.clockTimer = null;
    if (this.reconnectTimer !== null) this.timers.clearTimeout(this.reconnectTimer);
    this.reconnectTimer = null;
    this.update({
      drawOffered: false,
      drawPending: false,
      takebackRequested: false,
      takebackPending: false,
      connection: this.links.has(this.snap.game?.opponent.deviceId ?? '')
        ? 'connected'
        : this.snap.connection,
    });
    const s = this.state();
    if (s.inputLocked) s.setInputLocked(false);
  }

  private onMove(link: Link, msg: LanMessage<'MOVE'>): void {
    const game = this.snap.game!;
    const s = this.state();
    const { uci, ply, fen, remainingMs } = msg.payload;
    const moves = s.core.moves;
    if (ply <= moves.length) {
      // Already have it (resent after a reconnect).
      if (moves[ply - 1]?.uci === uci) this.sendOn(link, 'ACK', { ackSeq: msg.seq });
      else this.outOfSync();
      return;
    }
    const before = currentFen(s.core);
    const legal = ply === moves.length + 1 && s.status.turn !== game.myColor && !s.status.isOver;
    const info = legal ? uciToMove(before, uci) : null;
    if (!info || info.fenAfter !== fen) {
      this.outOfSync();
      return;
    }
    let ok = false;
    this.remote((st) => {
      ok = st.applyRemoteMove(uci, before, remainingMs);
    });
    if (!ok) {
      this.outOfSync();
      return;
    }
    this.sendOn(link, 'ACK', { ackSeq: msg.seq });
    const patch: Partial<LanSnapshot> = {};
    if (this.snap.drawPending) patch.drawPending = false;
    if (this.snap.takebackPending) patch.takebackPending = false;
    if (Object.keys(patch).length > 0) this.update(patch);
  }

  /** The boards disagree: the host's state wins. */
  private outOfSync(): void {
    const game = this.snap.game;
    if (!game) return;
    if (game.host) this.sendSyncState();
    else this.sendToOpponent('SYNC_REQUEST', { ply: this.state().core.moves.length });
  }

  private syncPayload(): Payloads['SYNC_STATE'] {
    const s = this.state();
    const now = monotonicNow();
    const ended = (s.core.ended ?? null) as Termination | null;
    return {
      initialFen: s.core.initialFen,
      uciMoves: s.core.moves.map((m) => m.uci),
      claimed: s.core.claimed ?? null,
      ended,
      remaining: s.clock
        ? { w: remainingFor(s.clock, 'w', now) ?? 0, b: remainingFor(s.clock, 'b', now) ?? 0 }
        : null,
    };
  }

  private sendSyncState(): void {
    this.sendToOpponent('SYNC_STATE', this.syncPayload());
  }

  private applySyncState(p: Payloads['SYNC_STATE']): void {
    const game = this.snap.game!;
    const s = this.state();
    const now = monotonicNow();
    // My own clock stays mine.
    const remaining =
      p.remaining && s.clock
        ? { ...p.remaining, [game.myColor]: remainingFor(s.clock, game.myColor, now) ?? 0 }
        : p.remaining;
    let ok = false;
    this.remote((st) => {
      ok = st.syncTo({
        initialFen: p.initialFen,
        uciMoves: p.uciMoves,
        claimed: p.claimed,
        ended: p.ended,
        remaining,
      });
    });
    this.pendingAcks.clear();
    if (!ok) {
      // The host's moves do not replay here: give up on this game.
      this.remote((st) => st.endWith({ type: 'aborted', reason: 'out of sync' }));
      this.sendToOpponent('BYE', { reason: 'leave' });
      this.update({ notice: 'The game went out of sync and was aborted.' });
      return;
    }
    this.applyPauseState();
  }

  private onFlag(loser: Color): void {
    const s = this.state();
    if (s.status.isOver) return;
    const fen = currentFen(s.core);
    this.remote((st) =>
      st.endWith({ type: 'timeout', loser, draw: !hasMatingMaterial(fen, opposite(loser)) }),
    );
  }

  private onClaimDraw(p: Payloads['CLAIM_DRAW']): void {
    const s = this.state();
    if (s.status.isOver) return;
    if (p.ply !== s.core.moves.length || getStatus(s.core).claimable !== p.claim) {
      this.outOfSync();
      return;
    }
    this.remote((st) => {
      st.claimDraw();
    });
  }

  // ---- Player actions during a game ---------------------------------------------------

  canOfferDraw(): boolean {
    const moves = this.state().core.moves.length;
    return (
      this.inGame() &&
      this.snap.connection === 'connected' &&
      !this.snap.drawPending &&
      !this.snap.drawOffered &&
      (this.lastDrawOfferPly === null || moves - this.lastDrawOfferPly >= LAN_DRAW_COOLDOWN_PLIES)
    );
  }

  offerDraw(): boolean {
    if (!this.canOfferDraw()) return false;
    const ply = this.state().core.moves.length;
    this.lastDrawOfferPly = ply;
    this.sendToOpponent('DRAW_OFFER', { ply });
    this.update({ drawPending: true });
    return true;
  }

  respondDraw(accept: boolean): void {
    if (!this.snap.drawOffered) return;
    this.sendToOpponent('DRAW_RESPONSE', { accept });
    this.update({ drawOffered: false });
    if (accept) this.remote((s) => s.endWith({ type: 'agreement' }));
  }

  private onDrawResponse(accept: boolean): void {
    if (!this.snap.drawPending) return;
    const name = this.snap.game?.opponent.name ?? 'Your opponent';
    this.update({ drawPending: false, notice: accept ? null : `${name} declined the draw` });
    if (accept) this.remote((s) => s.endWith({ type: 'agreement' }));
  }

  canRequestTakeback(): boolean {
    const s = this.state();
    const game = this.snap.game;
    if (!game || !this.inGame() || this.snap.connection !== 'connected') return false;
    if (this.snap.takebackPending || this.snap.takebackRequested) return false;
    const last = s.core.moves.at(-1)?.color ?? null;
    return takebackPlies(s.core.moves.length, last, game.myColor) > 0;
  }

  requestTakeback(): boolean {
    if (!this.canRequestTakeback()) return false;
    this.sendToOpponent('TAKEBACK_REQUEST', { ply: this.state().core.moves.length });
    this.update({ takebackPending: true });
    return true;
  }

  respondTakeback(accept: boolean): void {
    if (!this.snap.takebackRequested) return;
    const s = this.state();
    const ply = s.core.moves.length;
    this.update({ takebackRequested: false });
    this.sendToOpponent('TAKEBACK_RESPONSE', { accept, ply });
    if (accept) this.applyTakeback(this.oppColor());
  }

  private onTakebackResponse(p: Payloads['TAKEBACK_RESPONSE']): void {
    if (!this.snap.takebackPending) return;
    const name = this.snap.game?.opponent.name ?? 'Your opponent';
    this.update({
      takebackPending: false,
      notice: p.accept ? null : `${name} declined the takeback`,
    });
    if (!p.accept) return;
    if (p.ply !== this.state().core.moves.length) {
      this.outOfSync();
      return;
    }
    this.applyTakeback(this.snap.game!.myColor);
  }

  private applyTakeback(requester: Color): void {
    const s = this.state();
    const last = s.core.moves.at(-1)?.color ?? null;
    const n = takebackPlies(s.core.moves.length, last, requester);
    if (n === 0) return;
    this.remote((st) => {
      if (st.viewPly !== null) st.goToLive();
      st.undo(n);
    });
    // Align clocks after the takeback; the host's state is authoritative.
    if (this.snap.game?.host) this.sendSyncState();
  }

  offerRematch(): boolean {
    if (!this.snap.game || this.inGame() || this.snap.rematchPending) return false;
    if (this.snap.rematchOffered) {
      this.respondRematch(true);
      return true;
    }
    this.sendToOpponent('REMATCH_OFFER', {});
    this.update({ rematchPending: true });
    return true;
  }

  respondRematch(accept: boolean): void {
    if (!this.snap.rematchOffered) return;
    this.sendToOpponent('REMATCH_RESPONSE', { accept });
    this.update({ rematchOffered: false });
    if (accept && this.snap.game?.host) this.startRematch();
  }

  private onRematchResponse(accept: boolean): void {
    if (!this.snap.rematchPending) return;
    const name = this.snap.game?.opponent.name ?? 'Your opponent';
    this.update({ rematchPending: false, notice: accept ? null : `${name} declined the rematch` });
    if (accept && this.snap.game?.host) this.startRematch();
  }

  /** Host only: same time control, colours swapped. */
  private startRematch(): void {
    const game = this.snap.game!;
    const link = this.links.get(game.opponent.deviceId);
    if (!link) {
      this.update({ notice: `${game.opponent.name} is no longer connected` });
      return;
    }
    this.startHostedGame(
      link,
      `rematch-${randomId(16)}`,
      opposite(game.myColor),
      game.opponent,
      game.timeControl,
    );
  }

  /** Back → Leave: the game is lost by abandonment and the opponent is told. */
  leaveGame(): void {
    if (!this.snap.game) return;
    if (this.inGame()) {
      this.sendToOpponent('BYE', { reason: 'leave' });
      this.remote((s) => s.endWith({ type: 'abandoned', loser: this.snap.game!.myColor }));
    }
  }

  private onBye(reason: Payloads['BYE']['reason']): void {
    if (reason === 'leave') {
      if (!this.inGame()) return;
      this.update({ opponentLeft: true, opponentAway: false, connection: 'gave-up' });
      this.applyPauseState();
      return;
    }
    this.update({ opponentAway: reason === 'pause' });
    if (reason === 'pause') this.lostSince = monotonicNow();
    else this.lostSince = null;
    this.applyPauseState();
  }

  /** This device's app went to the background (false) or came back (true). */
  setAppActive(active: boolean): void {
    if (this.appActive === active) return;
    this.appActive = active;
    if (!this.inGame()) return;
    this.sendToOpponent('BYE', { reason: active ? 'resume' : 'pause' });
    this.applyPauseState();
  }

  /** "Keep waiting" after 60 s without the opponent. */
  keepWaiting(): void {
    if (!this.inGame() || this.snap.opponentLeft) return;
    this.lostSince = monotonicNow();
    this.update({
      connection: this.links.has(this.snap.game!.opponent.deviceId) ? 'connected' : 'lost',
    });
    if (!this.links.has(this.snap.game!.opponent.deviceId)) this.scheduleReconnect();
  }

  /** "Claim win (opponent left)". */
  claimWinAbandoned(): void {
    if (!this.inGame()) return;
    this.remote((s) => s.endWith({ type: 'abandoned', loser: this.oppColor() }));
  }

  /** "Abort game": no result. */
  abortGame(): void {
    if (!this.inGame()) return;
    this.remote((s) => s.endWith({ type: 'aborted', reason: 'opponent disconnected' }));
  }

  // ---- Liveness ---------------------------------------------------------------------

  private pingTick(): void {
    if (!this.snap.game) return;
    const now = monotonicNow();
    if (this.links.has(this.snap.game.opponent.deviceId))
      this.sendToOpponent('PING', { t: Math.round(now) });
    if (!this.inGame()) return;
    if (
      this.snap.connection === 'connected' &&
      !this.snap.opponentAway &&
      now - this.lastHeard > PONG_TIMEOUT_MS
    ) {
      this.markLost();
    }
    if (
      this.lostSince !== null &&
      (this.snap.connection === 'lost' || this.snap.opponentAway) &&
      now - this.lostSince >= RECONNECT_WINDOW_MS
    ) {
      this.update({ connection: 'gave-up' });
    }
  }

  private clockTick(): void {
    if (!this.inGame()) return;
    this.state().checkTime();
  }

  private resendTick(): void {
    const game = this.snap.game;
    if (!game) return;
    const link = this.links.get(game.opponent.deviceId);
    if (!link) return;
    for (const msg of this.pendingAcks.values()) link.conn.send(encodeMessage(msg));
  }

  private markLost(): void {
    if (this.snap.connection !== 'connected') return;
    const game = this.snap.game!;
    const link = this.links.get(game.opponent.deviceId);
    if (link) {
      link.replaced = true;
      link.conn.close();
      this.links.delete(game.opponent.deviceId);
    }
    for (const spare of [...this.spareLinks]) {
      if (spare.deviceId !== game.opponent.deviceId) continue;
      spare.replaced = true;
      this.spareLinks.delete(spare);
      spare.conn.close();
    }
    this.lostSince = monotonicNow();
    this.update({ connection: 'lost' });
    this.applyPauseState();
    this.scheduleReconnect();
  }

  /** The host reconnects to the opponent's last known (or newly discovered) address. */
  private scheduleReconnect(): void {
    const game = this.snap.game;
    if (!game || !game.host || this.reconnectTimer !== null) return;
    this.reconnectTimer = this.timers.setTimeout(() => {
      this.reconnectTimer = null;
      const g = this.snap.game;
      if (!g || !this.inGame() || this.links.has(g.opponent.deviceId) || this.snap.opponentLeft)
        return;
      const peer = this.knownPeers.get(g.opponent.deviceId);
      if (!peer) {
        this.scheduleReconnect();
        return;
      }
      this.linkTo(peer)
        .catch(() => undefined)
        .finally(() => {
          if (!this.links.has(g.opponent.deviceId)) this.scheduleReconnect();
        });
    }, RECONNECT_RETRY_MS);
  }

  private onReconnected(): void {
    this.lastHeard = monotonicNow();
    this.lostSince = null;
    this.update({ connection: 'connected', notice: null });
    if (this.snap.game?.host) this.sendSyncState();
    this.applyPauseState();
  }

  /** Clocks run and the board takes input only while both sides are here and connected. */
  private applyPauseState(): void {
    const s = this.state();
    if (s.status.isOver) return;
    const hold = this.snap.connection !== 'connected' || this.snap.opponentAway || !this.appActive;
    this.applyingRemote = true;
    try {
      if (hold) {
        if (!s.paused) s.pause();
        if (!s.inputLocked) s.setInputLocked(true);
      } else {
        if (s.paused) s.resume();
        if (s.inputLocked) s.setInputLocked(false);
      }
    } finally {
      this.applyingRemote = false;
    }
  }
}
