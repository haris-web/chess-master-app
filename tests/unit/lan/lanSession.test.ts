import { currentFen } from '@/features/game/gameService';
import { LAN_FLAG_GRACE_MS, RECONNECT_WINDOW_MS } from '@/features/lan/lanClock';
import { LanSession, takebackPlies } from '@/features/lan/lanSession';
import {
  LAN_PORT,
  PROTOCOL_VERSION,
  type LanPeer,
  type TimeControlSpec,
} from '@/features/lan/lanTypes';
import { createMemoryNetwork, type MemoryNetwork } from '@/features/lan/memoryTransport';
import { setMonotonicSource } from '@/lib/time/monotonic';
import { createGameStore } from '@/store/gameStore';

const UNTIMED: TimeControlSpec = {
  id: 'unlimited',
  label: 'Unlimited',
  initialMs: 0,
  incrementMs: 0,
};
const BLITZ: TimeControlSpec = {
  id: 'blitz-3+2',
  label: '3 + 2',
  initialMs: 180_000,
  incrementMs: 2_000,
};
const BULLET: TimeControlSpec = {
  id: 'bullet-1+0',
  label: '1 + 0',
  initialMs: 60_000,
  incrementMs: 0,
};

let now = 0;
let net: MemoryNetwork;

beforeAll(() => setMonotonicSource(() => now));
afterAll(() => setMonotonicSource(null));
beforeEach(() => {
  jest.useFakeTimers({ doNotFake: ['queueMicrotask', 'nextTick', 'setImmediate'] });
  now = 0;
  net = createMemoryNetwork();
});
afterEach(() => {
  for (const d of devices) d.session.stop();
  devices.length = 0;
  jest.useRealTimers();
});

const flush = async () => {
  for (let i = 0; i < 30; i++) await Promise.resolve();
};
async function advance(ms: number) {
  for (let t = 0; t < ms; t += 250) {
    now += 250;
    jest.advanceTimersByTime(250);
    await flush();
  }
}

interface Device {
  session: LanSession;
  store: ReturnType<typeof createGameStore>;
  peer: LanPeer;
  host: string;
}
const devices: Device[] = [];

async function device(host: string, deviceId: string, name: string): Promise<Device> {
  const store = createGameStore();
  const session = new LanSession({
    identity: { deviceId, name },
    transport: net.transport(host),
    store,
    appVersion: '1.0.0',
    random: () => 0.9,
  });
  await session.start();
  const peer: LanPeer = {
    deviceId,
    name,
    host,
    port: LAN_PORT,
    appVersion: '1.0.0',
    protocolVersion: PROTOCOL_VERSION,
    status: 'available',
  };
  const d = { session, store, peer, host };
  devices.push(d);
  return d;
}

/** A (lower deviceId, host) challenges B, B accepts. */
async function startGame(tc: TimeControlSpec = UNTIMED, color: 'w' | 'b' | 'random' = 'w') {
  const a = await device('10.0.0.1', 'aaaa', 'Ana');
  const b = await device('10.0.0.2', 'bbbb', 'Ben');
  expect(await a.session.challenge(b.peer, tc, color)).toBe(true);
  await flush();
  expect(b.session.getSnapshot().incoming).toMatchObject({ from: { name: 'Ana' }, color });
  b.session.acceptChallenge();
  await flush();
  return { a, b };
}

function play(d: Device, ...moves: string[]) {
  for (const uci of moves) {
    const s = d.store.getState();
    if (!s.applyEngineMove(uci, currentFen(s.core))) throw new Error(`could not play ${uci}`);
  }
}
const ucis = (d: Device) => d.store.getState().core.moves.map((m) => m.uci);

describe('challenges', () => {
  it('send and accept starts the same game on both devices', async () => {
    const { a, b } = await startGame(BLITZ, 'b');
    const ga = a.session.getSnapshot().game!;
    const gb = b.session.getSnapshot().game!;
    expect(ga).toMatchObject({ host: true, myColor: 'b', opponent: { name: 'Ben' } });
    expect(gb).toMatchObject({ host: false, myColor: 'w', opponent: { name: 'Ana' } });
    expect(gb.gameId).toBe(ga.gameId);
    expect(gb.token).toBe(ga.token);
    expect(a.store.getState()).toMatchObject({
      mode: 'lan',
      controllable: ['b'],
      orientation: 'b',
    });
    expect(b.store.getState().players).toEqual({ white: 'Ben', black: 'Ana' });
    expect(b.store.getState().timeControl.id).toBe('blitz-3+2');
  });

  it('resolves Random on the challenger', async () => {
    const { a } = await startGame(UNTIMED, 'random');
    expect(a.session.getSnapshot().game!.myColor).toBe('b');
  });

  it('decline, cancel and expiry', async () => {
    const a = await device('h1', 'aaaa', 'Ana');
    const b = await device('h2', 'bbbb', 'Ben');
    await a.session.challenge(b.peer, UNTIMED, 'w');
    await flush();
    b.session.declineChallenge();
    await flush();
    expect(a.session.getSnapshot()).toMatchObject({
      outgoing: null,
      notice: 'Ben declined the challenge',
    });

    await a.session.challenge(b.peer, UNTIMED, 'w');
    await flush();
    a.session.cancelChallenge();
    await flush();
    expect(b.session.getSnapshot()).toMatchObject({
      incoming: null,
      notice: 'Ana cancelled the challenge',
    });

    await a.session.challenge(b.peer, UNTIMED, 'w');
    await flush();
    await advance(30_000);
    expect(a.session.getSnapshot()).toMatchObject({
      outgoing: null,
      notice: 'Ben did not answer in time',
    });
    expect(b.session.getSnapshot()).toMatchObject({
      incoming: null,
      notice: 'The challenge from Ana expired',
    });
  });

  it('a player in a game declines automatically as busy', async () => {
    const { a } = await startGame();
    const c = await device('10.0.0.3', 'cccc', 'Cy');
    await c.session.challenge(a.peer, UNTIMED, 'w');
    await flush();
    expect(c.session.getSnapshot()).toMatchObject({
      outgoing: null,
      notice: 'Ana is busy right now',
    });
    expect(a.session.getSnapshot().incoming).toBeNull();
  });

  it('simultaneous challenges keep the one from the lower deviceId', async () => {
    const a = await device('h1', 'aaaa', 'Ana');
    const b = await device('h2', 'bbbb', 'Ben');
    await Promise.all([
      a.session.challenge(b.peer, UNTIMED, 'w'),
      b.session.challenge(a.peer, BLITZ, 'w'),
    ]);
    await flush();
    expect(b.session.getSnapshot().outgoing).toBeNull();
    expect(b.session.getSnapshot().incoming?.from.name).toBe('Ana');
    expect(a.session.getSnapshot().outgoing?.peer.name).toBe('Ben');
    expect(a.session.getSnapshot().incoming).toBeNull();
    expect(a.session.getSnapshot().notice).toContain('Your challenge was kept');
    expect(b.session.getSnapshot().notice).toContain("Ana's challenge was kept");
    b.session.acceptChallenge();
    await flush();
    expect(a.session.getSnapshot().game?.timeControl.id).toBe('unlimited');
  });

  it('refuses to challenge a player on another protocol version', async () => {
    const a = await device('h1', 'aaaa', 'Ana');
    const b = await device('h2', 'bbbb', 'Ben');
    expect(await a.session.challenge({ ...b.peer, protocolVersion: 99 }, UNTIMED, 'w')).toBe(false);
  });
});

describe('game sync', () => {
  it('plays a full game to checkmate with identical records', async () => {
    const { a, b } = await startGame(UNTIMED, 'b'); // Ben has White
    play(b, 'f2f3');
    await flush();
    play(a, 'e7e5');
    await flush();
    play(b, 'g2g4');
    await flush();
    play(a, 'd8h4');
    await flush();
    for (const d of [a, b]) {
      expect(d.store.getState().status).toMatchObject({ status: 'checkmate', result: '0-1' });
    }
    const ra = a.store.getState().getRecord();
    const rb = b.store.getState().getRecord();
    expect(ra.sanMoves).toEqual(['f3', 'e5', 'g4', 'Qh4#']);
    expect(rb.sanMoves).toEqual(ra.sanMoves);
    expect(rb.players).toEqual(ra.players);
    const body = (pgn: string) => pgn.split('\n\n')[1];
    expect(body(rb.pgn)).toBe(body(ra.pgn));
  });

  it('rejects an illegal move without changing state; the host resyncs the guest', async () => {
    const { a, b } = await startGame(); // Ana (host) White
    play(a, 'e2e4');
    await flush();
    net.filter = (from, data) =>
      from === b.host && data.includes('"MOVE"') ? data.replace('e7e5', 'e8e6') : true;
    play(b, 'e7e5');
    await flush();
    net.filter = null;
    expect(ucis(a)).toEqual(['e2e4']);
    expect(ucis(b)).toEqual(['e2e4']); // SYNC_STATE from the host undid the rejected move
    play(b, 'c7c5');
    await flush();
    expect(ucis(a)).toEqual(['e2e4', 'c7c5']);
  });

  it('a FEN mismatch triggers SYNC and restores the host state', async () => {
    const { a, b } = await startGame();
    net.filter = (from, data) =>
      from === a.host && data.includes('"MOVE"')
        ? data.replace('4P3/8/PPPP1PPP', '4P3/8/PPPP1PP1')
        : true;
    play(a, 'e2e4');
    await flush();
    net.filter = null;
    await flush();
    expect(ucis(b)).toEqual(['e2e4']);
    expect(b.store.getState().status.turn).toBe('b');
  });

  it('ignores a duplicate MOVE and resends an unacknowledged one', async () => {
    const { a, b } = await startGame();
    net.filter = (from, data) => (from === a.host && data.includes('"MOVE"') ? data + data : true);
    play(a, 'e2e4');
    await flush();
    expect(ucis(b)).toEqual(['e2e4']);
    let dropped = false;
    net.filter = (from, data) => {
      if (from === b.host && data.includes('"MOVE"') && !dropped) {
        dropped = true;
        return false;
      }
      return true;
    };
    play(b, 'e7e5');
    await flush();
    expect(ucis(a)).toEqual(['e2e4']);
    await advance(2_000);
    expect(ucis(a)).toEqual(['e2e4', 'e7e5']);
    net.filter = null;
  });

  it('ignores game messages with a wrong token', async () => {
    const { a, b } = await startGame();
    net.filter = (from, data) =>
      from === a.host && data.includes('"MOVE"')
        ? data.replace(/"token":"\w+"/, '"token":"forged"')
        : true;
    play(a, 'e2e4');
    await flush();
    expect(ucis(b)).toEqual([]);
    net.filter = null;
    await advance(2_000); // resent with the real token
    expect(ucis(b)).toEqual(['e2e4']);
  });
});

describe('game actions', () => {
  it('takeback request: decline, then accept', async () => {
    const { a, b } = await startGame();
    play(a, 'e2e4');
    await flush();
    play(b, 'e7e5');
    await flush();
    expect(a.session.requestTakeback()).toBe(true);
    await flush();
    expect(b.session.getSnapshot().takebackRequested).toBe(true);
    b.session.respondTakeback(false);
    await flush();
    expect(a.session.getSnapshot()).toMatchObject({
      takebackPending: false,
      notice: 'Ben declined the takeback',
    });
    a.session.requestTakeback();
    await flush();
    b.session.respondTakeback(true);
    await flush();
    expect(ucis(a)).toEqual([]);
    expect(ucis(b)).toEqual([]);
    expect(takebackPlies(1, 'w', 'w')).toBe(1);
  });

  it('resign ends the game on both devices', async () => {
    const { a, b } = await startGame();
    play(a, 'e2e4');
    await flush();
    b.store.getState().resign('b');
    await flush();
    expect(a.store.getState().status.reason).toBe('White wins by resignation');
  });

  it('draw offer: declined, then accepted', async () => {
    const { a, b } = await startGame();
    play(a, 'e2e4');
    await flush();
    expect(a.session.offerDraw()).toBe(true);
    await flush();
    b.session.respondDraw(false);
    await flush();
    expect(a.session.getSnapshot().notice).toBe('Ben declined the draw');
    expect(a.session.canOfferDraw()).toBe(false); // cooldown
    play(b, 'e7e5');
    await flush();
    play(a, 'g1f3');
    await flush();
    play(b, 'b8c6');
    await flush();
    play(a, 'f1c4');
    await flush();
    expect(b.session.offerDraw()).toBe(true);
    await flush();
    a.session.respondDraw(true);
    await flush();
    for (const d of [a, b]) expect(d.store.getState().status.status).toBe('draw_agreed');
  });

  it('claim draw by threefold repetition', async () => {
    const { a, b } = await startGame();
    const seq = ['g1f3', 'g8f6', 'f3g1', 'f6g8', 'g1f3', 'g8f6', 'f3g1', 'f6g8'];
    for (const [i, m] of seq.entries()) {
      play(i % 2 === 0 ? a : b, m);
      await flush();
    }
    expect(ucis(b)).toHaveLength(8);
    expect(a.store.getState().claimDraw()).toBe(true);
    await flush();
    expect(b.store.getState().status.status).toBe('draw_claimed_repetition');
  });

  it('rematch swaps colours', async () => {
    const { a, b } = await startGame();
    a.store.getState().resign('w');
    await flush();
    expect(b.session.offerRematch()).toBe(true);
    await flush();
    expect(a.session.getSnapshot().rematchOffered).toBe(true);
    a.session.respondRematch(true);
    await flush();
    expect(a.session.getSnapshot().game!.myColor).toBe('b');
    expect(b.session.getSnapshot().game!.myColor).toBe('w');
    expect(b.store.getState().status.isOver).toBe(false);
    play(b, 'e2e4');
    await flush();
    expect(ucis(a)).toEqual(['e2e4']);
  });

  it('leaving tells the opponent, who can claim the win', async () => {
    const { a, b } = await startGame();
    play(a, 'e2e4');
    await flush();
    b.session.leaveGame();
    await flush();
    expect(b.store.getState().status.reason).toBe('White wins — opponent left the game');
    expect(a.session.getSnapshot()).toMatchObject({ opponentLeft: true, connection: 'gave-up' });
    a.session.claimWinAbandoned();
    expect(a.store.getState().status.result).toBe('1-0');
  });
});

describe('clocks', () => {
  it('syncs the mover remaining time exactly', async () => {
    const { a, b } = await startGame(BLITZ);
    play(a, 'e2e4'); // starts Black's clock, no deduction
    await flush();
    await advance(5_000);
    play(b, 'e7e5');
    await flush();
    const ca = a.store.getState().clock!;
    const cb = b.store.getState().clock!;
    expect(cb.remaining.b).toBe(180_000 - 5_000 + 2_000);
    expect(ca.remaining.b).toBe(cb.remaining.b);
  });

  it('own flag ends the game and tells the opponent', async () => {
    const { a, b } = await startGame(BULLET);
    play(a, 'e2e4');
    await flush();
    await advance(60_500);
    expect(b.store.getState().status.status).toBe('timeout');
    expect(a.store.getState().status).toMatchObject({ status: 'timeout', result: '1-0' });
  });

  it('flags the opponent only after the grace period when their FLAG never arrives', async () => {
    const { a, b } = await startGame(BULLET);
    play(a, 'e2e4');
    await flush();
    net.filter = (from, data) => !(from === b.host && data.includes('"FLAG"'));
    await advance(60_000 + LAN_FLAG_GRACE_MS - 750);
    expect(a.store.getState().status.isOver).toBe(false);
    await advance(1_000);
    expect(a.store.getState().status).toMatchObject({ status: 'timeout', result: '1-0' });
    net.filter = null;
  });

  it('pauses on disconnect, reconnects, syncs and continues', async () => {
    const { a, b } = await startGame(BLITZ);
    play(a, 'e2e4');
    await flush();
    await advance(1_000);
    net.setOffline(b.host, true);
    await flush();
    expect(a.session.getSnapshot().connection).toBe('lost');
    expect(a.store.getState()).toMatchObject({ paused: true, inputLocked: true });
    expect(b.store.getState().paused).toBe(true);
    const frozen = b.store.getState().clock!.remaining.b;
    await advance(20_000);
    expect(b.store.getState().clock!.remaining.b).toBe(frozen);
    net.setOffline(b.host, false);
    await advance(3_000);
    expect(a.session.getSnapshot().connection).toBe('connected');
    expect(b.session.getSnapshot().connection).toBe('connected');
    expect(a.store.getState().paused).toBe(false);
    expect(b.store.getState()).toMatchObject({ paused: false, inputLocked: false });
    play(b, 'e7e5');
    await flush();
    expect(ucis(a)).toEqual(['e2e4', 'e7e5']);
  });

  it('after 60 s without the opponent offers to claim the win', async () => {
    const { a, b } = await startGame();
    play(a, 'e2e4');
    await flush();
    net.setOffline(b.host, true);
    await flush();
    await advance(RECONNECT_WINDOW_MS + 3_000);
    expect(a.session.getSnapshot().connection).toBe('gave-up');
    a.session.keepWaiting();
    expect(a.session.getSnapshot().connection).toBe('lost');
    a.session.abortGame();
    expect(a.store.getState().status).toMatchObject({ status: 'aborted', result: null });
  });

  it('opponent in background pauses clocks until they return', async () => {
    const { a, b } = await startGame(BLITZ);
    play(a, 'e2e4');
    await flush();
    b.session.setAppActive(false);
    await flush();
    expect(a.session.getSnapshot().opponentAway).toBe(true);
    expect(a.store.getState().paused).toBe(true);
    await advance(15_000);
    expect(a.session.getSnapshot().connection).toBe('connected');
    b.session.setAppActive(true);
    await flush();
    expect(a.store.getState().paused).toBe(false);
    expect(b.store.getState().paused).toBe(false);
  });
});
