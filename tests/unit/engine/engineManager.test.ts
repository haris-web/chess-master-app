import {
  EngineCancelledError,
  EngineManager,
  type FallbackSearcher,
} from '@/features/engine/engineManager';
import type { EngineTransport, EngineTransportHandlers } from '@/features/engine/engineTypes';
import { fallbackEngine } from '@/features/engine/fallbackEngine';
import { START_FEN } from '@/lib/chess/types';

import { createNodeStockfishTransport } from '../../helpers/nodeStockfishTransport';

/** Scriptable fake UCI engine (tests only). */
class FakeEngine implements EngineTransport {
  sent: string[] = [];
  handlers: EngineTransportHandlers | null = null;
  respondToUci = true;
  /** When set, `go` is answered automatically with this move. */
  autoBestmove: string | null = 'e2e4';
  searching = false;
  starts = 0;

  start(h: EngineTransportHandlers) {
    this.starts++;
    this.handlers = h;
  }
  stop() {
    this.handlers = null;
  }
  emit(line: string) {
    const h = this.handlers;
    setTimeout(() => h?.onLine(line), 0);
  }
  send(line: string) {
    this.sent.push(line);
    if (line === 'uci' && this.respondToUci) {
      this.emit('id name FakeFish');
      this.emit('option name Skill Level type spin default 20 min 0 max 20');
      this.emit('option name UCI_LimitStrength type check default false');
      this.emit('option name UCI_Elo type spin default 1320 min 1320 max 3190');
      this.emit('option name MultiPV type spin default 1 min 1 max 5');
      this.emit('option name Hash type spin default 16 min 1 max 1024');
      this.emit('uciok');
    } else if (line === 'isready') {
      this.emit('readyok');
    } else if (line.startsWith('go')) {
      this.searching = true;
      this.emit('info depth 10 score cp 30 pv e2e4 e7e5');
      if (this.autoBestmove) this.finish(this.autoBestmove);
    } else if (line === 'stop' && this.searching) {
      this.finish('d2d4');
    }
  }
  finish(move: string) {
    this.searching = false;
    this.emit(`bestmove ${move}`);
  }
}

async function until(cond: () => boolean, ms = 2000) {
  const end = Date.now() + ms;
  while (!cond()) {
    if (Date.now() > end) throw new Error('condition not met');
    await new Promise((r) => setTimeout(r, 5));
  }
}

const noFallback: FallbackSearcher = {
  search: async () => ({ bestmove: 'g1f3', score: { type: 'cp', value: 0 } }),
};

function make(fake: FakeEngine, fallback: FallbackSearcher = noFallback, extra = {}) {
  return new EngineManager({
    createTransport: () => fake,
    fallback,
    handshakeTimeoutMs: 200,
    readyTimeoutMs: 200,
    searchGraceMs: 200,
    ...extra,
  });
}

const req = (fen = START_FEN) => ({
  fen,
  limits: { movetime: 50 },
  strength: { mode: 'skill' as const, skill: 3 },
});

describe('EngineManager', () => {
  it('performs the handshake in order and reaches ready', async () => {
    const fake = new FakeEngine();
    const m = make(fake);
    await m.init();
    expect(fake.sent.slice(0, 1)).toEqual(['uci']);
    expect(fake.sent).toContain('isready');
    expect(fake.sent.indexOf('uci')).toBeLessThan(fake.sent.indexOf('isready'));
    expect(m.getSnapshot()).toMatchObject({ state: 'ready', engineName: 'FakeFish' });
    expect(m.getAdvertisedOptions().get('UCI_Elo')?.min).toBe(1320);
  });

  it('starts a game with ucinewgame and sends options, position and go', async () => {
    const fake = new FakeEngine();
    const m = make(fake);
    const r = await m.search(req()).promise;
    expect(r).toMatchObject({ bestmove: 'e2e4', source: 'stockfish' });
    expect(r.lines[0]).toMatchObject({ depth: 10, score: { type: 'cp', value: 30 } });
    const after = fake.sent.slice(fake.sent.indexOf('ucinewgame'));
    expect(after).toEqual(
      expect.arrayContaining([
        'setoption name UCI_LimitStrength value false',
        'setoption name Skill Level value 3',
        'position startpos',
        'go movetime 50',
      ]),
    );
  });

  it('queues requests and runs them one at a time', async () => {
    const fake = new FakeEngine();
    const m = make(fake);
    const a = m.search(req());
    const b = m.search(req());
    await expect(a.promise).resolves.toMatchObject({ requestId: a.id });
    await expect(b.promise).resolves.toMatchObject({ requestId: b.id });
    expect(fake.sent.filter((l) => l.startsWith('go'))).toHaveLength(2);
  });

  it('discards a stale bestmove after stop and never hands it to the next request', async () => {
    const fake = new FakeEngine();
    fake.autoBestmove = null;
    const m = make(fake);
    const first = m.search(req());
    await until(() => fake.searching);
    const second = m.search({
      ...req('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1'),
    });
    m.cancel(first.id);
    await expect(first.promise).rejects.toBeInstanceOf(EngineCancelledError);
    expect(fake.sent).toContain('stop');
    // The stale "d2d4" answer arrives; only then may the second search start.
    await new Promise((r) => setTimeout(r, 30));
    expect(fake.sent.filter((l) => l.startsWith('go'))).toHaveLength(2);
    fake.finish('e7e5');
    await expect(second.promise).resolves.toMatchObject({ bestmove: 'e7e5' });
  });

  it('cancels everything when the app goes to the background', async () => {
    const fake = new FakeEngine();
    fake.autoBestmove = null;
    const m = make(fake);
    const s = m.search(req());
    await until(() => fake.searching);
    m.handleAppState('background');
    await expect(s.promise).rejects.toBeInstanceOf(EngineCancelledError);
    expect(fake.sent).toContain('stop');
  });

  it('restarts after a search timeout and retries the request', async () => {
    const fake = new FakeEngine();
    fake.autoBestmove = null;
    const m = make(fake);
    const s = m.search(req());
    // First attempt hangs (no bestmove within movetime + grace); answer the retry.
    await new Promise((r) => setTimeout(r, 300));
    fake.autoBestmove = 'e2e4';
    await new Promise((r) => setTimeout(r, 100));
    if (fake.searching) fake.finish('e2e4');
    await expect(s.promise).resolves.toMatchObject({ bestmove: 'e2e4', source: 'stockfish' });
    expect(fake.starts).toBe(2);
  });

  it('switches to the fallback engine when Stockfish cannot start', async () => {
    const fake = new FakeEngine();
    fake.respondToUci = false;
    const m = make(fake);
    const r = await m.search(req()).promise;
    expect(r).toMatchObject({ bestmove: 'g1f3', source: 'fallback' });
    expect(m.getSnapshot()).toMatchObject({ usingFallback: true, state: 'fallback' });
    expect(fake.starts).toBe(2);
  });

  it('treats an illegal engine move as an error and never returns it', async () => {
    const fake = new FakeEngine();
    fake.autoBestmove = 'e2e5';
    const m = make(fake);
    const r = await m.search(req()).promise;
    expect(r.source).toBe('fallback');
    expect(r.bestmove).toBe('g1f3');
  });

  it('honours the developer switch that forces fallback', async () => {
    const fake = new FakeEngine();
    const m = make(fake);
    m.setForceFallback(true);
    const r = await m.search(req()).promise;
    expect(r.source).toBe('fallback');
    expect(fake.starts).toBe(0);
  });
});

describe('EngineManager with real Stockfish (Node)', () => {
  it('plays a legal move and reports a principal variation', async () => {
    const m = new EngineManager({
      createTransport: createNodeStockfishTransport,
      fallback: fallbackEngine,
    });
    const r = await m.search({
      fen: START_FEN,
      limits: { movetime: 200 },
      strength: { mode: 'full' },
    }).promise;
    expect(r.source).toBe('stockfish');
    expect(r.bestmove).toMatch(/^[a-h][1-8][a-h][1-8]$/);
    expect(r.lines[0]!.pv.length).toBeGreaterThan(0);
    const mate = await m.search({
      fen: '6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1',
      limits: { depth: 6 },
      strength: { mode: 'full' },
    }).promise;
    expect(mate.bestmove).toBe('a1a8');
    expect(mate.lines[0]!.score).toEqual({ type: 'mate', value: 1 });
    m.dispose();
  }, 30000);
});
