import type { Color } from '@/lib/chess/types';

/**
 * Accuracy, following Lichess's published method (lila `AccuracyPercent`):
 * - Per move: 103.1668 × exp(−0.04354 × winPercentLoss) − 3.1669, clamped 0–100.
 * - Per player: the average of (a) the volatility-weighted mean and (b) the
 *   harmonic mean of that player's move accuracies.
 *   Weights: sliding windows over the game's win % series (White's view, one
 *   value per position) of size clamp(moves / 10, 2, 8); each move's weight is
 *   the standard deviation of its window, clamped to 0.5–12. The first moves
 *   reuse the first full window.
 *   Simplification (documented): accuracies below 1 count as 1 in the
 *   harmonic mean so a single 0 cannot make it undefined.
 * - Fewer than 5 moves by a player → no number ("Not enough moves").
 */
export const MIN_MOVES_FOR_ACCURACY = 5;

export function moveAccuracy(winPercentLoss: number): number {
  const raw = 103.1668 * Math.exp(-0.04354 * Math.max(0, winPercentLoss)) - 3.1669;
  return Math.max(0, Math.min(100, raw));
}

function stdDev(values: number[]): number {
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  const variance = values.reduce((a, b) => a + (b - mean) ** 2, 0) / values.length;
  return Math.sqrt(variance);
}

/** Per-move volatility weights; `winPercents` has one entry per position (moves + 1). */
export function volatilityWeights(winPercents: number[]): number[] {
  const moves = winPercents.length - 1;
  if (moves <= 0) return [];
  const size = Math.max(2, Math.min(8, Math.floor(moves / 10)));
  const weights: number[] = [];
  for (let i = 0; i < moves; i++) {
    const start = Math.max(0, Math.min(i + 2 - size, winPercents.length - size));
    const window = winPercents.slice(start, start + size);
    weights.push(Math.max(0.5, Math.min(12, stdDev(window))));
  }
  return weights;
}

export interface MoveScore {
  color: Color;
  accuracy: number;
}

/** Game accuracy for each player, or null when they made too few moves. */
export function gameAccuracy(
  moves: MoveScore[],
  winPercents: number[],
): Record<Color, number | null> {
  const weights = volatilityWeights(winPercents);
  const forColor = (color: Color): number | null => {
    const mine = moves
      .map((m, i) => ({ ...m, w: weights[i] ?? 1 }))
      .filter((m) => m.color === color);
    if (mine.length < MIN_MOVES_FOR_ACCURACY) return null;
    const weighted =
      mine.reduce((a, m) => a + m.accuracy * m.w, 0) / mine.reduce((a, m) => a + m.w, 0);
    const harmonic = mine.length / mine.reduce((a, m) => a + 1 / Math.max(1, m.accuracy), 0);
    return (weighted + harmonic) / 2;
  };
  return { w: forColor('w'), b: forColor('b') };
}
