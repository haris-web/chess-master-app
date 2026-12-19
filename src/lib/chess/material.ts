import { pieceColor, pieceType, type BoardMap, type Color, type PieceType } from './types';

export const PIECE_VALUES: Record<PieceType, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

/** Display order for captured pieces. */
export const CAPTURE_ORDER: readonly PieceType[] = ['p', 'n', 'b', 'r', 'q'];

export interface CapturedPieces {
  /** Black pieces captured by White. */
  byWhite: PieceType[];
  /** White pieces captured by Black. */
  byBlack: PieceType[];
}

/** Captured pieces from the moves played, grouped and sorted P, N, B, R, Q. */
export function capturedFromMoves(
  moves: readonly { color: Color; captured?: PieceType }[],
): CapturedPieces {
  const byWhite: PieceType[] = [];
  const byBlack: PieceType[] = [];
  for (const m of moves) {
    if (!m.captured) continue;
    (m.color === 'w' ? byWhite : byBlack).push(m.captured);
  }
  const sort = (list: PieceType[]) =>
    list.sort((a, b) => CAPTURE_ORDER.indexOf(a) - CAPTURE_ORDER.indexOf(b));
  return { byWhite: sort(byWhite), byBlack: sort(byBlack) };
}

/** Material on the board for one side (P1 N3 B3 R5 Q9). */
export function materialOf(board: BoardMap, color: Color): number {
  let total = 0;
  for (const code of Object.values(board)) {
    if (code && pieceColor(code) === color) total += PIECE_VALUES[pieceType(code)];
  }
  return total;
}

/** White material minus Black material. Positive = White is ahead. */
export function materialBalance(board: BoardMap): number {
  return materialOf(board, 'w') - materialOf(board, 'b');
}
