import type { Score } from '@/features/engine/engineTypes';
import { forSide } from '@/features/engine/evaluation';
import { boardOf } from '@/lib/chess/chessAdapter';
import type { Color } from '@/lib/chess/types';

/** Plies the human must wait after a declined offer before offering again (10 moves). */
export const DRAW_OFFER_COOLDOWN_PLIES = 20;

/** Fixed search used to judge a draw offer, independent of the opponent level. */
export const DRAW_EVAL_SEARCH_MS = 800;

const PIECE_POINTS: Record<string, number> = { N: 3, B: 3, R: 5, Q: 9 };

/** Non-pawn material of one side in points (N/B 3, R 5, Q 9). */
export function nonPawnMaterial(fen: string, color: Color): number {
  let total = 0;
  for (const code of Object.values(boardOf(fen))) {
    if (code && code[0] === color) total += PIECE_POINTS[code[1]!] ?? 0;
  }
  return total;
}

export interface DrawDecisionInput {
  /** Engine score in White's perspective. */
  score: Score;
  engineColor: Color;
  /** Full-move number of the position the offer was made in. */
  moveNumber: number;
  fen: string;
}

/**
 * Accept or decline a draw offer (D-016):
 * - forced mate for the engine → decline; forced mate against it → accept
 * - eval ≤ −1.00 for the engine → accept
 * - −1.00 < eval ≤ +0.30 → accept only from move 30, or when both sides have
 *   at most 13 points of non-pawn material
 * - eval > +0.30 → decline
 */
export function shouldAcceptDraw({
  score,
  engineColor,
  moveNumber,
  fen,
}: DrawDecisionInput): boolean {
  const own = forSide(score, engineColor);
  if (own.type === 'mate') return own.value < 0;
  if (own.value <= -100) return true;
  if (own.value > 30) return false;
  const simplified = nonPawnMaterial(fen, 'w') <= 13 && nonPawnMaterial(fen, 'b') <= 13;
  return moveNumber >= 30 || simplified;
}
