import {
  gameAccuracy,
  moveAccuracy,
  volatilityWeights,
} from '@/features/analysis/accuracyCalculator';
import type { PositionEval } from '@/features/analysis/analysisTypes';
import { classifyLoss, classifyMove } from '@/features/analysis/moveClassification';
import {
  positionWinPercent,
  winPercent,
  winPercentFromCp,
} from '@/features/analysis/winProbability';
import type { Score } from '@/features/engine/engineTypes';

const W = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const B = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';
const pos = (score: Score, fen = W, bestmove: string | null = 'e2e4'): PositionEval => ({
  fen,
  score,
  terminal: null,
  bestmove,
  pv: bestmove ? [bestmove] : [],
  depth: 10,
});
const cp = (v: number) => ({ type: 'cp' as const, value: v });
const mate = (v: number) => ({ type: 'mate' as const, value: v });

/** Centipawns giving White exactly `w` win %. */
function cpForWin(w: number): number {
  const x = (w - 50) / 50; // = 2/(1+e^-kc) - 1
  return -Math.log(2 / (x + 1) - 1) / 0.00368208;
}

describe('win probability', () => {
  it('maps cp 0 to 50 % and is symmetric', () => {
    expect(winPercentFromCp(0)).toBe(50);
    for (const c of [35, 120, 480, 900]) {
      expect(winPercentFromCp(c) + winPercentFromCp(-c)).toBeCloseTo(100, 10);
    }
    expect(winPercentFromCp(100)).toBeCloseTo(59.1, 1);
  });
  it('clamps to ±1000 cp and maps mates to 100 / 0', () => {
    expect(winPercentFromCp(5000)).toBe(winPercentFromCp(1000));
    expect(winPercent(mate(3))).toBe(100);
    expect(winPercent(mate(-1))).toBe(0);
    expect(positionWinPercent({ ...pos(cp(0)), score: null, terminal: 'checkmate' })).toBe(0);
    expect(positionWinPercent({ ...pos(cp(0), B), score: null, terminal: 'checkmate' })).toBe(100);
    expect(positionWinPercent({ ...pos(cp(0)), score: null, terminal: 'draw' })).toBe(50);
  });
});

describe('accuracy', () => {
  it('per move formula', () => {
    expect(moveAccuracy(0)).toBeCloseTo(99.9999, 3);
    expect(moveAccuracy(10)).toBeCloseTo(103.1668 * Math.exp(-0.4354) - 3.1669, 6);
    expect(moveAccuracy(100)).toBe(0);
  });
  it('game accuracy needs 5 moves per player', () => {
    const moves = Array.from({ length: 8 }, (_, i) => ({
      color: (i % 2 ? 'b' : 'w') as 'w' | 'b',
      accuracy: 90,
    }));
    expect(gameAccuracy(moves, Array(9).fill(50))).toEqual({ w: null, b: null });
  });
  it('averages the weighted and harmonic means', () => {
    const accs = [100, 50, 100, 50, 100, 50, 100, 50, 100, 50];
    const moves = accs.map((a, i) => ({ color: (i % 2 ? 'b' : 'w') as 'w' | 'b', accuracy: a }));
    const res = gameAccuracy(moves, Array(11).fill(50));
    // Flat win % → equal weights → weighted mean = plain mean.
    expect(res.w).toBeCloseTo(100, 6);
    expect(res.b).toBeCloseTo(50, 6);
    const uneven = [90, 30, 90, 90, 90].map((a) => ({ color: 'w' as const, accuracy: a }));
    const harmonic = 5 / (4 / 90 + 1 / 30);
    const r2 = gameAccuracy(uneven, Array(6).fill(50));
    expect(r2.w).toBeCloseTo((78 + harmonic) / 2, 6);
    expect(volatilityWeights([50, 50, 50])).toEqual([0.5, 0.5]);
  });
});

describe('classification', () => {
  it.each([
    [0.5, 'best'],
    [0.51, 'excellent'],
    [1.99, 'excellent'],
    [2, 'good'],
    [4.99, 'good'],
    [5, 'inaccuracy'],
    [9.99, 'inaccuracy'],
    [10, 'mistake'],
    [19.99, 'mistake'],
    [20, 'blunder'],
  ])('loss %d → %s', (loss, c) => expect(classifyLoss(loss)).toBe(c));

  it('uses band boundaries on real win % changes', () => {
    const before = pos(cp(0), W, 'd2d4');
    const after = (lossPct: number) => pos(cp(Math.round(cpForWin(50 - lossPct) * 1000) / 1000), B);
    expect(
      classifyMove({ before, after: after(4), mover: 'w', played: 'e2e4' }).classification,
    ).toBe('good');
    expect(
      classifyMove({ before, after: after(12), mover: 'w', played: 'e2e4' }).classification,
    ).toBe('mistake');
    expect(
      classifyMove({ before, after: after(25), mover: 'w', played: 'e2e4' }).classification,
    ).toBe('blunder');
  });

  it('the engine best move is Best even with a small loss', () => {
    const r = classifyMove({
      before: pos(cp(30)),
      after: pos(cp(-20), B),
      mover: 'w',
      played: 'e2e4',
    });
    expect(r.classification).toBe('best');
  });

  it('mate rules', () => {
    // Kept a (longer) mate → never worse than Good.
    expect(
      classifyMove({ before: pos(mate(2)), after: pos(mate(5), B), mover: 'w', played: 'a2a3' })
        .classification,
    ).toBe('best');
    // Lost the mate but still winning → Mistake, "Missed mate".
    expect(
      classifyMove({ before: pos(mate(2)), after: pos(cp(900), B), mover: 'w', played: 'a2a3' }),
    ).toMatchObject({
      classification: 'mistake',
      label: 'Missed mate',
    });
    // Lost the mate and no longer winning → Blunder.
    expect(
      classifyMove({ before: pos(mate(2)), after: pos(cp(50), B), mover: 'w', played: 'a2a3' }),
    ).toMatchObject({
      classification: 'blunder',
      label: 'Missed mate',
    });
    // Allows mate from an equal position → Blunder, "Allows mate".
    expect(
      classifyMove({ before: pos(cp(0)), after: pos(mate(-3), B), mover: 'w', played: 'a2a3' }),
    ).toMatchObject({
      classification: 'blunder',
      label: 'Allows mate',
    });
    // Already lost (≤ 10 %): allowing mate is not singled out.
    expect(
      classifyMove({ before: pos(cp(-900)), after: pos(mate(-3), B), mover: 'w', played: 'a2a3' })
        .label,
    ).toBeNull();
    // The mating move is always Best.
    const mated: PositionEval = {
      ...pos(cp(0), B),
      score: null,
      terminal: 'checkmate',
      bestmove: null,
    };
    expect(
      classifyMove({ before: pos(cp(-50)), after: mated, mover: 'w', played: 'a2a3' })
        .classification,
    ).toBe('best');
  });

  it('caps decided positions at Inaccuracy unless the result flips', () => {
    // With cp clamped to ±1000 a centipawn score stays below 98 %, so only
    // forced mates make a position "decided".
    expect(winPercentFromCp(1000)).toBeLessThan(98);
    expect(
      classifyMove({ before: pos(cp(1000)), after: pos(cp(0), B), mover: 'w', played: 'a2a3' })
        .classification,
    ).toBe('blunder');
    // Already mated-in-N against the mover: nothing they play is worse than Inaccuracy.
    expect(
      classifyMove({ before: pos(mate(-6)), after: pos(mate(-2), B), mover: 'w', played: 'a2a3' })
        .classification,
    ).toBe('best');
  });
});
