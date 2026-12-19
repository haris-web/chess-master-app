import { boardOf } from '@/lib/chess/chessAdapter';
import { pieceCode, type Square } from '@/lib/chess/types';

import type { MoveRecord, PieceLayout, TrackedPiece } from './gameTypes';

/**
 * Gives every piece a stable id so the board can animate only the pieces that
 * move. Ids survive moves and promotions; captured pieces disappear.
 */
export function initialLayout(fen: string): PieceLayout {
  const layout: Record<string, TrackedPiece> = {};
  for (const [square, code] of Object.entries(boardOf(fen))) {
    const id = `${code}@${square}`;
    layout[id] = { id, square: square as Square, code };
  }
  return layout;
}

function idAt(layout: PieceLayout, square: Square): string | undefined {
  for (const p of Object.values(layout)) if (p.square === square) return p.id;
  return undefined;
}

/** Layout after `move`. Entries that do not change keep their object identity. */
export function nextLayout(layout: PieceLayout, move: MoveRecord): PieceLayout {
  const next: Record<string, TrackedPiece> = { ...layout };

  // Remove the captured piece first (en passant captures behind the target square).
  if (move.flags.enPassant) {
    const victim = `${move.to[0]}${move.from[1]}` as Square;
    const id = idAt(layout, victim);
    if (id) delete next[id];
  } else if (move.captured) {
    const id = idAt(layout, move.to);
    if (id) delete next[id];
  }

  const moverId = idAt(layout, move.from);
  if (moverId) {
    const code = move.promotion ? pieceCode(move.color, move.promotion) : next[moverId]!.code;
    next[moverId] = { id: moverId, square: move.to, code };
  }

  if (move.flags.kingsideCastle || move.flags.queensideCastle) {
    const rank = move.from[1];
    const rookFrom = `${move.flags.kingsideCastle ? 'h' : 'a'}${rank}` as Square;
    const rookTo = `${move.flags.kingsideCastle ? 'f' : 'd'}${rank}` as Square;
    const rookId = idAt(layout, rookFrom);
    if (rookId) next[rookId] = { ...next[rookId]!, square: rookTo };
  }
  return next;
}

/** Layouts for every ply: index 0 is the start, index n is after n moves. */
export function buildLayouts(initialFen: string, moves: readonly MoveRecord[]): PieceLayout[] {
  const layouts: PieceLayout[] = [initialLayout(initialFen)];
  for (const m of moves) layouts.push(nextLayout(layouts.at(-1)!, m));
  return layouts;
}
