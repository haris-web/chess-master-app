import { getLevel } from '@/features/engine/difficultyConfig';
import { useStatsStore, type Outcome } from '@/store/statsStore';

import type { GameDocument } from './gamePersistence';

/**
 * Approximate strength of each computer level for the local rating.
 * Levels 4–7 use Stockfish's own UCI_Elo; 1–3 (Skill Level + depth caps)
 * and 8 (full strength, lite build on a phone) are estimates. See D-022.
 */
export const LEVEL_RATINGS: Record<number, number> = {
  1: 400,
  2: 700,
  3: 1000,
  4: 1400,
  5: 1700,
  6: 2000,
  7: 2400,
  8: 2800,
};

export function levelRating(level: number): number {
  const l = getLevel(level).level;
  const strength = getLevel(l).strength;
  return strength.mode === 'elo' ? strength.elo : (LEVEL_RATINGS[l] ?? 1200);
}

/**
 * Counts a finished game in the statistics once. Unfinished, abandoned-by-
 * new-game and aborted games are not counted; a Wi-Fi game the opponent left
 * counts as a win (and leaving counts as a loss).
 * Returns true when the game was counted now.
 */
export function recordFinishedGame(doc: GameDocument): boolean {
  const r = doc.record;
  if (doc.source !== 'played' && doc.source !== 'lan') return false;
  if (r.result === null || r.status === 'aborted') return false;
  const fullMoves = Math.ceil(r.uciMoves.length / 2);
  const whiteOutcome: Outcome = r.result === '1-0' ? 'win' : r.result === '0-1' ? 'loss' : 'draw';
  if (r.mode === 'friend') {
    return useStatsStore.getState().recordGame({
      id: r.id,
      kind: 'friend',
      outcome: whiteOutcome,
      fullMoves,
      level: null,
      opponentRating: null,
    });
  }
  const me = r.humanColor ?? 'w';
  const outcome: Outcome =
    whiteOutcome === 'draw' ? 'draw' : (whiteOutcome === 'win') === (me === 'w') ? 'win' : 'loss';
  const stats = useStatsStore.getState();
  return stats.recordGame({
    id: r.id,
    kind: r.mode === 'computer' ? 'computer' : 'lan',
    outcome,
    fullMoves,
    level: r.level,
    // A Wi-Fi opponent's strength is unknown: rated as an equal opponent.
    opponentRating: r.mode === 'computer' && r.level !== null ? levelRating(r.level) : stats.rating,
  });
}
