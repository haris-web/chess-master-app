/**
 * The ONLY module that imports chess.js. Everything else works with the plain
 * types in ./types. chess.js is the rules authority for move legality, check,
 * checkmate, stalemate and insufficient material.
 *
 * Note: chess.js's own isGameOver()/isDraw() treat threefold repetition and
 * the fifty-move rule as automatic. Under FIDE rules those are claimable, so
 * this adapter deliberately does not expose them; gameService decides.
 */
import { Chess, validateFen as chessValidateFen, type Move as ChessMove } from 'chess.js';

import {
  pieceCode,
  type BoardMap,
  type Color,
  type PieceCode,
  type PieceType,
  type PromotionPiece,
  type Square,
} from './types';

export interface MoveFlags {
  capture: boolean;
  enPassant: boolean;
  kingsideCastle: boolean;
  queensideCastle: boolean;
  promotion: boolean;
  bigPawn: boolean;
}

export interface MoveInfo {
  from: Square;
  to: Square;
  san: string;
  /** Long algebraic / UCI form, e.g. "e7e8q". */
  uci: string;
  color: Color;
  piece: PieceType;
  captured?: PieceType;
  promotion?: PromotionPiece;
  flags: MoveFlags;
  fenBefore: string;
  fenAfter: string;
}

export interface MoveRequest {
  from: Square;
  to: Square;
  promotion?: PromotionPiece;
}

export interface PositionInfo {
  fen: string;
  turn: Color;
  inCheck: boolean;
  isCheckmate: boolean;
  isStalemate: boolean;
  isInsufficientMaterial: boolean;
  halfmoveClock: number;
  fullmoveNumber: number;
  board: BoardMap;
}

const cache = new Map<string, Chess>();

/** chess.js instances are mutable; callers only read from cached ones. */
function load(fen: string): Chess {
  const hit = cache.get(fen);
  if (hit) return hit;
  const c = new Chess(fen);
  if (cache.size > 256) cache.clear();
  cache.set(fen, c);
  return c;
}

function toMoveInfo(m: ChessMove): MoveInfo {
  return {
    from: m.from as Square,
    to: m.to as Square,
    san: m.san,
    uci: m.lan,
    color: m.color,
    piece: m.piece,
    captured: m.captured,
    promotion: m.promotion as PromotionPiece | undefined,
    flags: {
      capture: m.isCapture(),
      enPassant: m.isEnPassant(),
      kingsideCastle: m.isKingsideCastle(),
      queensideCastle: m.isQueensideCastle(),
      promotion: m.isPromotion(),
      bigPawn: m.isBigPawn(),
    },
    fenBefore: m.before,
    fenAfter: m.after,
  };
}

export function validateFen(fen: string): { ok: true } | { ok: false; error: string } {
  const result = chessValidateFen(fen.trim());
  if (!result.ok) return { ok: false, error: result.error ?? 'Invalid FEN' };
  try {
    new Chess(fen.trim());
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'Invalid FEN' };
  }
}

/** Legal moves in a position, optionally only those starting on `from`. */
export function legalMoves(fen: string, from?: Square): MoveInfo[] {
  const c = load(fen);
  const moves = from ? c.moves({ verbose: true, square: from }) : c.moves({ verbose: true });
  return moves.map(toMoveInfo);
}

/** Applies a move if legal; returns null for illegal input. Never throws. */
export function playMove(fen: string, req: MoveRequest): MoveInfo | null {
  const c = new Chess(fen);
  try {
    const m = c.move({ from: req.from, to: req.to, promotion: req.promotion });
    return toMoveInfo(m);
  } catch {
    return null;
  }
}

/** Applies a move given in SAN (used for PGN import and tests). */
export function playSan(fen: string, san: string): MoveInfo | null {
  const c = new Chess(fen);
  try {
    return toMoveInfo(c.move(san));
  } catch {
    return null;
  }
}

/** Converts a UCI move ("e2e4", "e7e8q") to a legal move, or null if it is not legal here. */
export function uciToMove(fen: string, uci: string): MoveInfo | null {
  const m = /^([a-h][1-8])([a-h][1-8])([qrbn])?$/.exec(uci.trim());
  if (!m) return null;
  return playMove(fen, {
    from: m[1] as Square,
    to: m[2] as Square,
    promotion: m[3] as PromotionPiece | undefined,
  });
}

export function boardOf(fen: string): BoardMap {
  const board: BoardMap = {};
  for (const row of load(fen).board()) {
    for (const cell of row) {
      if (cell) board[cell.square as Square] = pieceCode(cell.color, cell.type);
    }
  }
  return board;
}

export function positionInfo(fen: string): PositionInfo {
  const c = load(fen);
  const fields = fen.trim().split(/\s+/);
  return {
    fen,
    turn: c.turn(),
    inCheck: c.inCheck(),
    isCheckmate: c.isCheckmate(),
    isStalemate: c.isStalemate(),
    isInsufficientMaterial: c.isInsufficientMaterial(),
    halfmoveClock: Number(fields[4] ?? 0),
    fullmoveNumber: Number(fields[5] ?? 1),
    board: boardOf(fen),
  };
}

export function kingSquare(fen: string, color: Color): Square | null {
  const found = load(fen).findPiece({ type: 'k', color });
  return (found[0] as Square | undefined) ?? null;
}

export function pieceAt(fen: string, square: Square): PieceCode | null {
  const p = load(fen).get(square);
  return p ? pieceCode(p.color, p.type) : null;
}

/** True when at least one legal en passant capture exists in this position. */
export function hasLegalEnPassant(fen: string): boolean {
  return legalMoves(fen).some((m) => m.flags.enPassant);
}

export interface PgnInput {
  initialFen: string;
  sanMoves: string[];
  headers: Record<string, string>;
}

/** Builds PGN text by replaying the SAN moves; throws if a move is illegal. */
export function buildPgn({ initialFen, sanMoves, headers }: PgnInput): string {
  const c = new Chess(initialFen);
  for (const [k, v] of Object.entries(headers)) c.setHeader(k, v);
  if (initialFen !== new Chess().fen()) {
    c.setHeader('SetUp', '1');
    c.setHeader('FEN', initialFen);
  }
  for (const san of sanMoves) c.move(san);
  return c.pgn();
}
