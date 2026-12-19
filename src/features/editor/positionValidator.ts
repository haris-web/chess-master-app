import { validateFen } from '@/lib/chess/chessAdapter';
import { FILES, type BoardMap, type Color, type PieceCode, type Square } from '@/lib/chess/types';

import { buildFen, type CastlingRights, type EditorPosition } from './fenBuilder';

const NAME: Record<Color, string> = { w: 'White', b: 'Black' };

function find(board: BoardMap, code: PieceCode): Square[] {
  return (Object.keys(board) as Square[]).filter((sq) => board[sq] === code);
}

function coords(sq: Square): [number, number] {
  return [sq.charCodeAt(0) - 97, Number(sq[1]) - 1];
}

const KNIGHT = [
  [1, 2],
  [2, 1],
  [-1, 2],
  [-2, 1],
  [1, -2],
  [2, -1],
  [-1, -2],
  [-2, -1],
];

/** Squares of pieces of `by` that attack `target`. */
export function attackersOf(board: BoardMap, target: Square, by: Color): Square[] {
  const [tf, tr] = coords(target);
  const out: Square[] = [];
  const at = (f: number, r: number): PieceCode | undefined =>
    f < 0 || f > 7 || r < 0 || r > 7 ? undefined : board[`${FILES[f]}${r + 1}` as Square];
  const sq = (f: number, r: number) => `${FILES[f]}${r + 1}` as Square;
  // Pawns
  const dir = by === 'w' ? -1 : 1;
  for (const df of [-1, 1]) {
    if (at(tf + df, tr + dir) === `${by}P`) out.push(sq(tf + df, tr + dir));
  }
  for (const [df, dr] of KNIGHT) {
    if (at(tf + df!, tr + dr!) === `${by}N`) out.push(sq(tf + df!, tr + dr!));
  }
  for (let df = -1; df <= 1; df++) {
    for (let dr = -1; dr <= 1; dr++) {
      if ((df || dr) && at(tf + df, tr + dr) === `${by}K`) out.push(sq(tf + df, tr + dr));
    }
  }
  const rays: [number, number, string][] = [
    [1, 0, 'RQ'],
    [-1, 0, 'RQ'],
    [0, 1, 'RQ'],
    [0, -1, 'RQ'],
    [1, 1, 'BQ'],
    [1, -1, 'BQ'],
    [-1, 1, 'BQ'],
    [-1, -1, 'BQ'],
  ];
  for (const [df, dr, kinds] of rays) {
    let f = tf + df;
    let r = tr + dr;
    while (f >= 0 && f <= 7 && r >= 0 && r <= 7) {
      const p = at(f, r);
      if (p) {
        if (p[0] === by && kinds.includes(p[1]!)) out.push(sq(f, r));
        break;
      }
      f += df;
      r += dr;
    }
  }
  return out;
}

/** Castling options that are possible with the kings and rooks on their home squares. */
export function availableCastling(board: BoardMap): CastlingRights {
  return {
    K: board.e1 === 'wK' && board.h1 === 'wR',
    Q: board.e1 === 'wK' && board.a1 === 'wR',
    k: board.e8 === 'bK' && board.h8 === 'bR',
    q: board.e8 === 'bK' && board.a8 === 'bR',
  };
}

/**
 * En passant squares that could follow a double pawn push by the side that
 * just moved: the pushed pawn stands in front of the square, both squares
 * behind it are empty.
 */
export function possibleEnPassant(board: BoardMap, turn: Color): Square[] {
  const out: Square[] = [];
  const mover: Color = turn === 'w' ? 'b' : 'w';
  const pawnRank = mover === 'b' ? '5' : '4';
  const epRank = mover === 'b' ? '6' : '3';
  const fromRank = mover === 'b' ? '7' : '2';
  for (const f of FILES) {
    if (
      board[`${f}${pawnRank}` as Square] === `${mover}P` &&
      !board[`${f}${epRank}` as Square] &&
      !board[`${f}${fromRank}` as Square]
    ) {
      out.push(`${f}${epRank}` as Square);
    }
  }
  return out;
}

/** Every problem with the position, in words. Empty when it can be played. */
export function validatePosition(p: EditorPosition): string[] {
  const errors: string[] = [];
  const b = p.board;
  for (const c of ['w', 'b'] as Color[]) {
    const kings = find(b, `${c}K`).length;
    if (kings === 0) errors.push(`${NAME[c]} king missing`);
    if (kings > 1) errors.push(`${NAME[c]} has more than one king`);
    const pieces = (Object.values(b) as PieceCode[]).filter((x) => x[0] === c);
    const pawns = pieces.filter((x) => x[1] === 'P').length;
    if (pieces.length > 16) errors.push(`${NAME[c]} has more than 16 pieces`);
    if (pawns > 8) errors.push(`${NAME[c]} has more than 8 pawns`);
    // Extra pieces beyond the starting set must come from promotions (missing pawns).
    const count = (t: string) => pieces.filter((x) => x[1] === t).length;
    const extra =
      Math.max(0, count('Q') - 1) +
      Math.max(0, count('R') - 2) +
      Math.max(0, count('B') - 2) +
      Math.max(0, count('N') - 2);
    if (extra > 8 - pawns) {
      errors.push(`${NAME[c]} has more promoted pieces than missing pawns`);
    }
  }
  for (const sq of Object.keys(b) as Square[]) {
    const code = b[sq]!;
    if (code[1] === 'P' && (sq[1] === '1' || sq[1] === '8')) {
      errors.push(`Pawn on ${sq[1] === '1' ? '1st' : '8th'} rank (${sq})`);
    }
  }
  const wk = find(b, 'wK');
  const bk = find(b, 'bK');
  if (wk.length === 1 && bk.length === 1) {
    const [af, ar] = coords(wk[0]!);
    const [bf, br] = coords(bk[0]!);
    if (Math.abs(af - bf) <= 1 && Math.abs(ar - br) <= 1) errors.push('Kings are adjacent');
    const notToMove: Color = p.turn === 'w' ? 'b' : 'w';
    const nk = notToMove === 'w' ? wk[0]! : bk[0]!;
    if (attackersOf(b, nk, p.turn).length > 0) {
      errors.push(`Side not to move (${NAME[notToMove]}) is in check`);
    }
    const mk = p.turn === 'w' ? wk[0]! : bk[0]!;
    if (attackersOf(b, mk, notToMove).length > 2) {
      errors.push(`${NAME[p.turn]} is in check from more than two pieces, which is impossible`);
    }
  }
  const allowed = availableCastling(b);
  for (const k of ['K', 'Q', 'k', 'q'] as const) {
    if (p.castling[k] && !allowed[k]) {
      errors.push(`Castling right ${k} needs the king and rook on their home squares`);
    }
  }
  if (p.enPassant && !possibleEnPassant(b, p.turn).includes(p.enPassant)) {
    errors.push(`En passant square ${p.enPassant} is not possible in this position`);
  }
  if (errors.length === 0) {
    // Final safety net: chess.js must accept it too.
    const check = validateFen(buildFen(p));
    if (!check.ok) errors.push(check.error);
  }
  return errors;
}
