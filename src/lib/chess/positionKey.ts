import { hasLegalEnPassant } from './chessAdapter';

/**
 * Identity of a position for repetition rules (FIDE 9.2): piece placement,
 * side to move, castling rights, and the en passant square ONLY when an en
 * passant capture is actually legal. Move counters are excluded.
 */
export function positionKey(fen: string): string {
  const [placement = '', side = 'w', castling = '-', ep = '-'] = fen.trim().split(/\s+/);
  const epPart = ep !== '-' && hasLegalEnPassant(fen) ? ep : '-';
  return `${placement} ${side} ${castling} ${epPart}`;
}

/** How many times `key` occurs in a sequence of position keys. */
export function countOccurrences(keys: readonly string[], key: string): number {
  let n = 0;
  for (const k of keys) if (k === key) n++;
  return n;
}
