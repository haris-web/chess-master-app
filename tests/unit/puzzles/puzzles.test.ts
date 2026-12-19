import {
  checkMove,
  dailyPuzzle,
  nextPuzzle,
  PUZZLES,
  puzzleRatingAfter,
} from '@/features/puzzles/puzzleService';
import type { Puzzle } from '@/features/puzzles/puzzleTypes';
import { fenAfter, validatePuzzle } from '@/features/puzzles/puzzleValidator';
import { positionInfo, uciToMove } from '@/lib/chess/chessAdapter';
import { createMemoryBackend } from '@/lib/storage/memoryStorage';
import { setStorageBackend } from '@/lib/storage/storage';
import { usePuzzleStore } from '@/store/puzzleStore';
import { useStatsStore } from '@/store/statsStore';

/** Back-rank position with two different mates in one (Ra8# and Qe8#). */
const TWO_MATES = '6k1/5ppp/8/8/8/8/5PPP/R3Q1K1 w - - 0 1';
const sample: Puzzle = {
  id: 't1',
  fen: TWO_MATES,
  lastMove: null,
  moves: ['a1a8'],
  rating: 1000,
  themes: ['mateIn1'],
  nbMoves: 1,
  source: { origin: 'test', engine: 'test', generated: '2026-12-18' },
};

describe('bundled puzzles', () => {
  it('has at least 100 puzzles', () => {
    expect(PUZZLES.length).toBeGreaterThanOrEqual(100);
  });

  it('every puzzle is valid with chess.js and ids are unique', () => {
    const ids = new Set<string>();
    for (const p of PUZZLES) {
      expect({ id: p.id, errors: validatePuzzle(p) }).toEqual({ id: p.id, errors: [] });
      expect(ids.has(p.id)).toBe(false);
      ids.add(p.id);
      expect(p.source.origin).toBeTruthy();
      expect(p.themes.length).toBeGreaterThan(0);
    }
  });

  it('mate puzzles end in checkmate', () => {
    for (const p of PUZZLES.filter((x) => x.themes.some((t) => t.startsWith('mateIn')))) {
      expect(positionInfo(fenAfter(p, p.moves.length)).isCheckmate).toBe(true);
    }
  });

  it('the last move of each puzzle is the side to move’s opponent (when given)', () => {
    for (const p of PUZZLES) {
      if (!p.lastMove) continue;
      const to = p.lastMove.slice(2, 4);
      const piece = positionInfo(p.fen).board[to as keyof ReturnType<typeof positionInfo>['board']];
      expect(piece?.[0]).not.toBe(positionInfo(p.fen).turn);
    }
  });
});

describe('puzzle service', () => {
  it('judges moves: correct with the reply, wrong, solved', () => {
    const real = PUZZLES.find((x) => x.moves.length >= 3)!;
    expect(checkMove(real, 0, real.fen, real.moves[0]!)).toEqual({
      kind: 'correct',
      reply: real.moves[1],
    });
    const lastPly = real.moves.length - 1;
    expect(checkMove(real, lastPly, fenAfter(real, lastPly), real.moves[lastPly]!)).toEqual({
      kind: 'solved',
    });
    expect(checkMove(real, 0, real.fen, 'a1a1')).toEqual({ kind: 'wrong' });
  });

  it('accepts an alternative checkmate on the last move', () => {
    expect(validatePuzzle(sample)).toEqual([]);
    expect(checkMove(sample, 0, TWO_MATES, 'a1a8')).toEqual({ kind: 'solved' });
    expect(uciToMove(TWO_MATES, 'e1e8')).not.toBeNull();
    expect(checkMove(sample, 0, TWO_MATES, 'e1e8')).toEqual({ kind: 'solved' });
    expect(checkMove(sample, 0, TWO_MATES, 'a1a7')).toEqual({ kind: 'wrong' });
  });

  it('rejects broken puzzles', () => {
    expect(validatePuzzle({ ...sample, moves: ['a1a8', 'g8h8'] })).toContain(
      'solution must end on the solver move',
    );
    expect(validatePuzzle({ ...sample, moves: ['a1b3'] })[0]).toMatch(/illegal/);
    expect(validatePuzzle({ ...sample, fen: 'nonsense' })[0]).toMatch(/invalid FEN/);
  });

  it('daily puzzle is stable per day', () => {
    expect(dailyPuzzle('2026-12-18').id).toBe(dailyPuzzle('2026-12-18').id);
    const days = new Set(
      ['2026-12-18', '2026-12-19', '2026-12-20', '2026-12-21'].map((d) => dailyPuzzle(d).id),
    );
    expect(days.size).toBeGreaterThan(1);
  });

  it('next puzzle prefers untried puzzles near the rating', () => {
    const first = nextPuzzle(1200, [], 0);
    const second = nextPuzzle(1200, [first.id], 0);
    expect(second.id).not.toBe(first.id);
    const all = PUZZLES.map((p) => p.id);
    const again = nextPuzzle(1200, all, 3);
    expect(all).toContain(again.id);
  });

  it('rating moves up on success and down on failure, more against harder puzzles', () => {
    expect(puzzleRatingAfter(1200, 1200, true, 50)).toBe(1216);
    expect(puzzleRatingAfter(1200, 1200, false, 50)).toBe(1184);
    expect(puzzleRatingAfter(1200, 1600, true, 50)).toBeGreaterThan(
      puzzleRatingAfter(1200, 800, true, 50),
    );
    expect(puzzleRatingAfter(100, 2000, false, 50)).toBe(100);
  });
});

describe('puzzle store', () => {
  beforeEach(() => {
    setStorageBackend(createMemoryBackend());
    usePuzzleStore.getState().resetPuzzles();
    useStatsStore.getState().resetStats();
  });
  afterAll(() => setStorageBackend(null));

  it('records attempts, streaks and rating', () => {
    const p = PUZZLES[0]!;
    usePuzzleStore.getState().recordAttempt(p, true, false, 1);
    usePuzzleStore.getState().recordAttempt(p, true, false, 2);
    expect(useStatsStore.getState().puzzleStreak).toBe(2);
    expect(usePuzzleStore.getState().rating).toBeGreaterThan(1200 - 1);
    usePuzzleStore.getState().recordAttempt(p, true, true, 3); // hint used: not a success
    expect(useStatsStore.getState().puzzleStreak).toBe(0);
    expect(useStatsStore.getState().bestPuzzleStreak).toBe(2);
    expect(useStatsStore.getState().puzzlesSolved).toBe(2);
    expect(usePuzzleStore.getState().history).toHaveLength(3);
  });
});
