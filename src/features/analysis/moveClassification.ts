import type { Color } from '@/lib/chess/types';
import { opposite } from '@/lib/chess/types';

import type { Classification, MateLabel, PositionEval } from './analysisTypes';
import { forColor, hasMateFor, positionWinPercent } from './winProbability';

/**
 * Move classification (DECISIONS D-020). Win % is from the mover's side,
 * before vs after the move.
 *
 * Bands by win % loss: Best ≤ 0.5 (or the engine's best move), Excellent < 2,
 * Good < 5, Inaccuracy < 10, Mistake < 20, Blunder ≥ 20.
 *
 * Overrides, in this order:
 * 1. A move that delivers checkmate is Best.
 * 2. Mover had a forced mate and still has one → never worse than Good.
 * 3. Mover had a forced mate and lost it → at least Mistake ("Missed mate");
 *    Blunder if the position is no longer winning (win % < 70).
 * 4. The move allows a forced mate against the mover while they were not
 *    already lost (win % > 10 before) → Blunder ("Allows mate").
 * 5. Completely lost (< 2) or completely won (> 98) before the move: capped
 *    at Inaccuracy unless the result flips (won → below 70).
 */
export const BEST_MAX_LOSS = 0.5;
export const EXCELLENT_MAX_LOSS = 2;
export const GOOD_MAX_LOSS = 5;
export const INACCURACY_MAX_LOSS = 10;
export const MISTAKE_MAX_LOSS = 20;
export const STILL_WINNING = 70;
export const NOT_LOST_BEFORE = 10;
export const DECIDED_LOW = 2;
export const DECIDED_HIGH = 98;

const ORDER: Classification[] = ['best', 'excellent', 'good', 'inaccuracy', 'mistake', 'blunder'];
const worse = (a: Classification, b: Classification) =>
  ORDER.indexOf(a) >= ORDER.indexOf(b) ? a : b;
const better = (a: Classification, b: Classification) =>
  ORDER.indexOf(a) <= ORDER.indexOf(b) ? a : b;

export function classifyLoss(loss: number): Classification {
  if (loss <= BEST_MAX_LOSS) return 'best';
  if (loss < EXCELLENT_MAX_LOSS) return 'excellent';
  if (loss < GOOD_MAX_LOSS) return 'good';
  if (loss < INACCURACY_MAX_LOSS) return 'inaccuracy';
  if (loss < MISTAKE_MAX_LOSS) return 'mistake';
  return 'blunder';
}

export interface ClassifyInput {
  before: PositionEval;
  after: PositionEval;
  mover: Color;
  played: string;
}

export interface ClassifyResult {
  classification: Classification;
  label: MateLabel | null;
  loss: number;
  winBefore: number;
  winAfter: number;
}

export function classifyMove({ before, after, mover, played }: ClassifyInput): ClassifyResult {
  const winBefore = forColor(positionWinPercent(before), mover);
  const winAfter = forColor(positionWinPercent(after), mover);
  const loss = Math.max(0, winBefore - winAfter);
  const result = (classification: Classification, label: MateLabel | null = null) => ({
    classification,
    label,
    loss,
    winBefore,
    winAfter,
  });

  if (after.terminal === 'checkmate') return result('best');

  let c: Classification = played === before.bestmove ? 'best' : classifyLoss(loss);
  const opponent = opposite(mover);
  if (hasMateFor(before, mover)) {
    if (hasMateFor(after, mover)) return result(better(c, 'good'));
    c = worse(c, 'mistake');
    if (winAfter < STILL_WINNING) c = 'blunder';
    return result(c, 'Missed mate');
  }
  if (hasMateFor(after, opponent) && !hasMateFor(before, opponent) && winBefore > NOT_LOST_BEFORE) {
    return result('blunder', 'Allows mate');
  }
  if (winBefore < DECIDED_LOW || winBefore > DECIDED_HIGH) {
    const flipped = winBefore > DECIDED_HIGH && winAfter < STILL_WINNING;
    if (!flipped) c = better(c, 'inaccuracy');
  }
  return result(c);
}
