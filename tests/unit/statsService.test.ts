import { levelRating, recordFinishedGame } from '@/features/game/statsService';
import type { GameDocument } from '@/features/game/gamePersistence';
import { createMemoryBackend } from '@/lib/storage/memoryStorage';
import { setStorageBackend } from '@/lib/storage/storage';
import { expectedScore, ratingAfter, useStatsStore } from '@/store/statsStore';

function doc(
  partial: Partial<GameDocument['record']>,
  source: GameDocument['source'] = 'played',
): GameDocument {
  return {
    schemaVersion: 1,
    source,
    live: null,
    record: {
      id: 'g1',
      mode: 'computer',
      result: '1-0',
      status: 'checkmate',
      uciMoves: ['e2e4', 'e7e5', 'd1h5', 'b8c6', 'f1c4', 'g8f6', 'h5f7'],
      level: 4,
      humanColor: 'w',
      ...partial,
    } as GameDocument['record'],
  };
}

describe('statistics', () => {
  beforeEach(() => {
    setStorageBackend(createMemoryBackend());
    useStatsStore.getState().resetStats();
  });
  afterAll(() => setStorageBackend(null));

  it('Elo maths', () => {
    expect(expectedScore(1200, 1200)).toBeCloseTo(0.5);
    expect(ratingAfter(1200, 1200, 'win', 0)).toBe(1220);
    expect(ratingAfter(1200, 1200, 'loss', 30)).toBe(1190);
    expect(ratingAfter(1200, 1400, 'draw', 30)).toBeGreaterThan(1200);
    expect(ratingAfter(110, 110, 'loss', 0)).toBe(100);
    expect(levelRating(4)).toBe(1400);
    expect(levelRating(1)).toBe(400);
  });

  it('counts a computer win once, with level and rating', () => {
    expect(recordFinishedGame(doc({}))).toBe(true);
    expect(recordFinishedGame(doc({}))).toBe(false);
    const s = useStatsStore.getState();
    expect(s.totals.wins).toBe(1);
    expect(s.vsComputer.wins).toBe(1);
    expect(s.byLevel['4']).toEqual({ wins: 1, losses: 0, draws: 0 });
    expect(s.rating).toBeGreaterThan(1200);
    expect(s.totalMoves).toBe(4);
  });

  it('a loss as Black against the computer lowers the rating', () => {
    recordFinishedGame(doc({ id: 'g2', humanColor: 'b', result: '1-0', level: 1 }));
    expect(useStatsStore.getState().vsComputer.losses).toBe(1);
    expect(useStatsStore.getState().rating).toBeLessThan(1200);
  });

  it('pass and play is counted separately and never rated', () => {
    recordFinishedGame(
      doc({ id: 'f1', mode: 'friend', result: '0-1', humanColor: null, level: null }),
    );
    recordFinishedGame(
      doc({ id: 'f2', mode: 'friend', result: '1/2-1/2', humanColor: null, level: null }),
    );
    const s = useStatsStore.getState();
    expect(s.passAndPlay).toEqual({ wins: 0, losses: 1, draws: 1 });
    expect(s.totals).toEqual({ wins: 0, losses: 0, draws: 0 });
    expect(s.rating).toBe(1200);
    expect(s.gamesCounted).toBe(2);
  });

  it('Wi-Fi games count; aborted, unfinished and imported games do not', () => {
    recordFinishedGame(
      doc(
        { id: 'l1', mode: 'lan', result: '0-1', humanColor: 'b', status: 'abandoned', level: null },
        'lan',
      ),
    );
    expect(useStatsStore.getState().lan.wins).toBe(1);
    expect(
      recordFinishedGame(doc({ id: 'a1', mode: 'lan', result: null, status: 'aborted' }, 'lan')),
    ).toBe(false);
    expect(recordFinishedGame(doc({ id: 'u1', result: null, status: 'playing' }))).toBe(false);
    expect(recordFinishedGame(doc({ id: 'i1' }, 'imported'))).toBe(false);
  });
});
