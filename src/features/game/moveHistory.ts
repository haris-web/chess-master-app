import type { Color } from '@/lib/chess/types';

import type { MoveRecord } from './gameTypes';

export interface HistoryCell {
  san: string;
  /** Position index after this move (1 = after the first move). */
  ply: number;
}

export interface HistoryRow {
  number: number;
  white: HistoryCell | null;
  black: HistoryCell | null;
}

function fenSideAndNumber(fen: string): { side: Color; number: number } {
  const parts = fen.trim().split(/\s+/);
  return { side: parts[1] === 'b' ? 'b' : 'w', number: Number(parts[5] ?? 1) || 1 };
}

/**
 * Groups moves into numbered rows: "1. e4 e5", "2. Nf3 …". When the game
 * starts with Black to move, the first row has no White move ("1… e5").
 */
export function toMovePairs(moves: readonly MoveRecord[], initialFen: string): HistoryRow[] {
  const { side, number } = fenSideAndNumber(initialFen);
  const rows: HistoryRow[] = [];
  let row: HistoryRow | null = null;
  let moveNumber = number;
  moves.forEach((m, i) => {
    const cell = { san: m.san, ply: i + 1 };
    if (m.color === 'w') {
      row = { number: moveNumber, white: cell, black: null };
      rows.push(row);
    } else {
      if (!row || row.black !== null || (i === 0 && side === 'b')) {
        row = { number: moveNumber, white: null, black: cell };
        rows.push(row);
      } else {
        row.black = cell;
      }
      moveNumber++;
    }
  });
  return rows;
}

/** SAN text such as "1. e4 e5 2. Nf3 Nc6". */
export function formatSanLine(moves: readonly MoveRecord[], initialFen: string): string {
  return toMovePairs(moves, initialFen)
    .map((r) =>
      r.white
        ? `${r.number}. ${r.white.san}${r.black ? ` ${r.black.san}` : ''}`
        : `${r.number}… ${r.black?.san ?? ''}`,
    )
    .join(' ');
}

export function clampPly(ply: number, total: number): number {
  return Math.max(0, Math.min(ply, total));
}

/**
 * Review navigation. `viewPly` null means "live". Returns the new viewPly,
 * collapsing back to null when the live position is reached.
 */
export function stepView(viewPly: number | null, total: number, delta: number): number | null {
  const current = viewPly ?? total;
  const next = clampPly(current + delta, total);
  return next === total ? null : next;
}

export function jumpView(ply: number, total: number): number | null {
  const next = clampPly(ply, total);
  return next === total ? null : next;
}
