import { positionInfo, uciToMove } from '@/lib/chess/chessAdapter';
import { expectedScore } from '@/store/statsStore';

import rawPuzzles from './data/puzzles.json';
import type { MoveVerdict, Puzzle } from './puzzleTypes';

export const PUZZLES: readonly Puzzle[] = rawPuzzles as Puzzle[];

export function puzzleById(id: string): Puzzle | null {
  return PUZZLES.find((p) => p.id === id) ?? null;
}

/**
 * Judges the solver's move at solution index `ply` (always even).
 * The listed move is correct; on the last move any other checkmate also
 * counts (Lichess behaviour), since mate cannot be improved on.
 */
export function checkMove(p: Puzzle, ply: number, fen: string, uci: string): MoveVerdict {
  const expected = p.moves[ply];
  const last = ply >= p.moves.length - 1;
  const normalised = uci.toLowerCase();
  if (normalised === expected) {
    return last ? { kind: 'solved' } : { kind: 'correct', reply: p.moves[ply + 1] ?? null };
  }
  const move = uciToMove(fen, normalised);
  if (move && positionInfo(move.fenAfter).isCheckmate) return { kind: 'solved' };
  return { kind: 'wrong' };
}

/** Local date key, e.g. "2026-12-18". */
export function dateKey(d: Date = new Date()): string {
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}

/** Same puzzle for everyone on the same day, from the bundled set. */
export function dailyPuzzle(key: string = dateKey(), list: readonly Puzzle[] = PUZZLES): Puzzle {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return list[(h >>> 0) % list.length]!;
}

/**
 * Next puzzle near the solver's rating: unattempted puzzles first, the
 * closest few by rating, varied by `salt`. When every puzzle was tried,
 * the least recently tried come back.
 */
export function nextPuzzle(
  rating: number,
  attemptedIds: readonly string[],
  salt: number,
  excludeId: string | null = null,
  list: readonly Puzzle[] = PUZZLES,
): Puzzle {
  const tried = new Set(attemptedIds);
  let pool = list.filter((p) => !tried.has(p.id) && p.id !== excludeId);
  if (pool.length === 0) {
    const order = new Map(attemptedIds.map((id, i) => [id, i]));
    pool = [...list]
      .filter((p) => p.id !== excludeId)
      .sort((a, b) => (order.get(a.id) ?? -1) - (order.get(b.id) ?? -1))
      .slice(0, Math.max(1, Math.ceil(list.length / 3)));
    if (pool.length === 0) pool = [...list];
  }
  const near = [...pool]
    .sort((a, b) => Math.abs(a.rating - rating) - Math.abs(b.rating - rating))
    .slice(0, 5);
  return near[Math.abs(Math.floor(salt)) % near.length]!;
}

/** Puzzle rating update: Elo against the puzzle's rating, K 32 (48 for the first 20). */
export function puzzleRatingAfter(
  rating: number,
  puzzleRating: number,
  solved: boolean,
  attempts: number,
): number {
  const k = attempts < 20 ? 48 : 32;
  return Math.max(
    100,
    Math.round(rating + k * ((solved ? 1 : 0) - expectedScore(rating, puzzleRating))),
  );
}
