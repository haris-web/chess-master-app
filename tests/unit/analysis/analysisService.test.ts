import { analysisKey, loadAnalysis } from '@/features/analysis/analysisCache';
import { analyseGame, summarise, type AnalysisEngine } from '@/features/analysis/analysisService';
import { EngineCancelledError, EngineManager } from '@/features/engine/engineManager';
import type { SearchRequest, SearchResult } from '@/features/engine/engineTypes';
import { GameplayActiveError, holdGameplay } from '@/features/engine/enginePriority';
import { fallbackEngine } from '@/features/engine/fallbackEngine';
import { createMemoryBackend } from '@/lib/storage/memoryStorage';
import { setStorageBackend } from '@/lib/storage/storage';
import { START_FEN } from '@/lib/chess/types';

import { HANGING_QUEEN, QUIET_OPENING, SCHOLARS_MATE } from '../../fixtures/analysis/games';
import { createNodeStockfishTransport } from '../../helpers/nodeStockfishTransport';

beforeEach(() => setStorageBackend(createMemoryBackend()));
afterAll(() => setStorageBackend(null));

/** Fake engine: instant answers, counts searches, can be held to test cancel. */
function fakeEngine(hold = false) {
  let next = 1;
  const pending = new Map<
    number,
    { resolve: (r: SearchResult) => void; reject: (e: Error) => void; req: SearchRequest }
  >();
  const searches: string[] = [];
  const engine: AnalysisEngine & { releaseAll: () => void; searches: string[] } = {
    searches,
    search: (req) => {
      const id = next++;
      searches.push(req.fen);
      const promise = new Promise<SearchResult>((resolve, reject) => {
        const answer = () =>
          resolve({
            requestId: id,
            bestmove: null,
            lines: [{ multipv: 1, depth: 8, score: { type: 'cp', value: 10 }, pv: [] }],
            source: 'stockfish',
          });
        if (hold) pending.set(id, { resolve: answer as never, reject, req });
        else answer();
      });
      return { id, promise };
    },
    cancel: (id) => {
      pending.get(id)?.reject(new EngineCancelledError());
      pending.delete(id);
    },
    releaseAll: () => {
      for (const [id, p] of pending) {
        pending.delete(id);
        (p.resolve as unknown as () => void)();
      }
    },
  };
  return engine;
}

const game = { gameId: 'g1', initialFen: START_FEN, uciMoves: ['e2e4', 'e7e5', 'g1f3'] };

describe('analysis jobs', () => {
  it('reports progress, caches by engine and preset, and reuses the cache', async () => {
    const engine = fakeEngine();
    const progress: number[] = [];
    const a = await analyseGame(game, 'quick', {
      engine,
      engineKind: 'stockfish',
      onProgress: (p) => progress.push(p.done),
    }).promise;
    expect(a.complete).toBe(true);
    expect(progress).toEqual([0, 1, 2, 3, 4]);
    expect(loadAnalysis(analysisKey('g1', 'stockfish', 'quick'))?.complete).toBe(true);
    expect(loadAnalysis(analysisKey('g1', 'fallback', 'quick'))).toBeNull();
    expect(loadAnalysis(analysisKey('g1', 'stockfish', 'deep'))).toBeNull();
    const again = fakeEngine();
    await analyseGame(game, 'quick', { engine: again, engineKind: 'stockfish' }).promise;
    expect(again.searches).toHaveLength(0);
  });

  it('cancel keeps the finished positions and the next run continues from them', async () => {
    const engine = fakeEngine(true);
    const job = analyseGame(game, 'standard', { engine, engineKind: 'stockfish' });
    await Promise.resolve();
    engine.releaseAll(); // position 0 done
    await new Promise((r) => setTimeout(r, 0));
    job.cancel();
    const partial = await job.promise;
    expect(partial.complete).toBe(false);
    expect(partial.positions.filter(Boolean)).toHaveLength(1);
    const resumed = fakeEngine();
    const full = await analyseGame(game, 'standard', { engine: resumed, engineKind: 'stockfish' })
      .promise;
    expect(full.complete).toBe(true);
    expect(resumed.searches).toHaveLength(3);
  });

  it('is refused while a game against the computer or on Wi-Fi is in progress', async () => {
    const release = holdGameplay();
    await expect(
      analyseGame(game, 'quick', { engine: fakeEngine(), engineKind: 'stockfish' }).promise,
    ).rejects.toBeInstanceOf(GameplayActiveError);
    release();
  });
});

describe('analysis with the real Stockfish build (slow)', () => {
  let manager: EngineManager;
  beforeAll(() => {
    manager = new EngineManager({
      createTransport: createNodeStockfishTransport,
      fallback: fallbackEngine,
    });
  });
  afterAll(() => manager.dispose());

  const analyse = async (name: string, uci: readonly string[]) => {
    const a = await analyseGame(
      { gameId: name, initialFen: START_FEN, uciMoves: uci },
      'standard',
      {
        engine: manager,
        engineKind: 'stockfish',
      },
    ).promise;
    expect(a.complete).toBe(true);
    return summarise(a);
  };

  it("Scholar's mate: 3...Nf6 allows mate, 4.Qxf7# is Best", async () => {
    const s = await analyse('scholar', SCHOLARS_MATE.uci);
    expect(s.moves[5]).toMatchObject({
      san: 'Nf6',
      classification: 'blunder',
      label: 'Allows mate',
    });
    expect(s.moves[6]).toMatchObject({ san: 'Qxf7#', classification: 'best' });
  }, 120000);

  it('leaving the queen hanging is a Blunder', async () => {
    const s = await analyse('queen', HANGING_QUEEN.uci);
    expect(s.moves[3]).toMatchObject({ san: 'Qh4', classification: 'blunder' });
  }, 120000);

  it('a master-level opening line has no Mistakes or Blunders', async () => {
    const s = await analyse('ruy', QUIET_OPENING.uci);
    const bad = s.moves.filter(
      (m) => m && (m.classification === 'mistake' || m.classification === 'blunder'),
    );
    expect(bad).toEqual([]);
    expect(s.accuracy.w).not.toBeNull();
    expect(s.accuracy.w!).toBeGreaterThan(80);
  }, 180000);
});
