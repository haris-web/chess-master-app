import type { Score } from '@/features/engine/engineTypes';
import type { Color } from '@/lib/chess/types';

import type { PositionEval } from './analysisTypes';

/**
 * Win probability from centipawns, the formula published in Lichess's
 * open-source code (lila, `WinPercent`):
 *   win% = 50 + 50 × (2 / (1 + exp(−0.00368208 × cp)) − 1), cp clamped to ±1000.
 * These are Lichess's numbers, not Chess.com's (whose method is proprietary).
 */
export const WIN_CP_CLAMP = 1000;
const K = 0.00368208;

export function winPercentFromCp(cp: number): number {
  const c = Math.max(-WIN_CP_CLAMP, Math.min(WIN_CP_CLAMP, cp));
  return 50 + 50 * (2 / (1 + Math.exp(-K * c)) - 1);
}

/** White's win % for a White-perspective score. Mate for White → 100, for Black → 0. */
export function winPercent(score: Score): number {
  if (score.type === 'mate') {
    if (score.value > 0) return 100;
    if (score.value < 0) return 0;
    return 50;
  }
  return winPercentFromCp(score.value);
}

/** White's win % for an analysed position, including finished positions. */
export function positionWinPercent(p: PositionEval): number {
  if (p.terminal === 'checkmate') {
    // The side to move is mated.
    return p.fen.split(' ')[1] === 'w' ? 0 : 100;
  }
  if (p.terminal === 'draw' || !p.score) return 50;
  return winPercent(p.score);
}

export function forColor(whiteWin: number, color: Color): number {
  return color === 'w' ? whiteWin : 100 - whiteWin;
}

/** Mate score in favour of `color`? */
export function hasMateFor(p: PositionEval, color: Color): boolean {
  if (p.terminal === 'checkmate') return p.fen.split(' ')[1] !== color;
  if (!p.score || p.score.type !== 'mate' || p.score.value === 0) return false;
  return color === 'w' ? p.score.value > 0 : p.score.value < 0;
}
