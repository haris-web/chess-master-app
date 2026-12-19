import type { Color } from '@/lib/chess/types';

import type { Score, UciScore } from './engineTypes';

/** UCI scores are relative to the side to move; the app always shows White's perspective. */
export function toWhitePerspective(score: UciScore | Score, sideToMove: Color): Score {
  const value = sideToMove === 'w' ? score.value : -score.value;
  return { type: score.type, value: value === 0 ? 0 : value };
}

/** Converts a White-perspective score back to the given side's perspective. */
export function forSide(score: Score, side: Color): Score {
  if (side === 'w') return score;
  const value = -score.value;
  return { type: score.type, value: value === 0 ? 0 : value };
}

const MINUS = '−';

/** "+0.45", "−1.20", "0.00", "M3", "−M2". */
export function formatScore(score: Score): string {
  if (score.type === 'mate') {
    if (score.value === 0) return '#';
    return score.value > 0 ? `M${score.value}` : `${MINUS}M${Math.abs(score.value)}`;
  }
  const pawns = score.value / 100;
  if (Math.abs(pawns) < 0.005) return '0.00';
  return pawns > 0 ? `+${pawns.toFixed(2)}` : `${MINUS}${Math.abs(pawns).toFixed(2)}`;
}

/** Short text for a hint, from the mover's point of view: "(+0.4)" or "Mate in 3". */
export function describeForMover(score: Score, mover: Color): string {
  const own = forSide(score, mover);
  if (own.type === 'mate') {
    if (own.value > 0) return `Mate in ${own.value}`;
    if (own.value < 0) return `Mated in ${Math.abs(own.value)}`;
    return 'Checkmate';
  }
  const pawns = own.value / 100;
  const text =
    Math.abs(pawns) < 0.05 ? '0.0' : `${pawns > 0 ? '+' : MINUS}${Math.abs(pawns).toFixed(1)}`;
  return `(${text})`;
}

/** Large finite number for sorting/graphing: mates beyond any centipawn value, nearer mates larger. */
export function scoreToCentipawns(score: Score): number {
  if (score.type === 'cp') return score.value;
  if (score.value === 0) return 0;
  return Math.sign(score.value) * (100000 - Math.abs(score.value) * 100);
}

/** White's winning chance 0..1 from a score (logistic on centipawns, as used for eval bars). */
export function whiteWinChance(score: Score): number {
  if (score.type === 'mate') return score.value > 0 ? 1 : score.value < 0 ? 0 : 0.5;
  const cp = Math.max(-2000, Math.min(2000, score.value));
  return 1 / (1 + Math.exp(-0.00368208 * cp));
}
