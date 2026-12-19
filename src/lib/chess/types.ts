/** Chess primitives shared by the whole app. No chess.js types leak past the adapter. */
export type Color = 'w' | 'b';
export type PieceType = 'p' | 'n' | 'b' | 'r' | 'q' | 'k';
export type PromotionPiece = 'q' | 'r' | 'b' | 'n';
export type File = 'a' | 'b' | 'c' | 'd' | 'e' | 'f' | 'g' | 'h';
export type Rank = '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8';
export type Square = `${File}${Rank}`;
export type PieceCode = `${Color}${'P' | 'N' | 'B' | 'R' | 'Q' | 'K'}`;

export const FILES: readonly File[] = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
export const RANKS: readonly Rank[] = ['1', '2', '3', '4', '5', '6', '7', '8'];

/** All squares, a8 → h1 (FEN order). */
export const SQUARES: readonly Square[] = [...RANKS]
  .reverse()
  .flatMap((r) => FILES.map((f) => `${f}${r}` as Square));

export const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

/** Board contents keyed by square; empty squares are absent. */
export type BoardMap = Partial<Record<Square, PieceCode>>;

export function pieceCode(color: Color, type: PieceType): PieceCode {
  return `${color}${type.toUpperCase()}` as PieceCode;
}

export function pieceColor(code: PieceCode): Color {
  return code[0] as Color;
}

export function pieceType(code: PieceCode): PieceType {
  return code[1]!.toLowerCase() as PieceType;
}

export function opposite(color: Color): Color {
  return color === 'w' ? 'b' : 'w';
}

export function isSquare(value: string): value is Square {
  return /^[a-h][1-8]$/.test(value);
}

export const PIECE_NAMES: Record<PieceType, string> = {
  p: 'pawn',
  n: 'knight',
  b: 'bishop',
  r: 'rook',
  q: 'queen',
  k: 'king',
};

export const COLOR_NAMES: Record<Color, string> = { w: 'White', b: 'Black' };
