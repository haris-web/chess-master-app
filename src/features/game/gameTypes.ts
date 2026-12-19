import type { MoveFlags } from '@/lib/chess/chessAdapter';
import type { Color, PieceCode, PieceType, PromotionPiece, Square } from '@/lib/chess/types';

export interface MoveRecord {
  san: string;
  uci: string;
  from: Square;
  to: Square;
  color: Color;
  piece: PieceType;
  captured?: PieceType;
  promotion?: PromotionPiece;
  flags: MoveFlags;
  fenBefore: string;
  fenAfter: string;
  /** Repetition identity of the position AFTER this move (see positionKey.ts). */
  positionKey: string;
}

export type GameStatus =
  | 'playing'
  | 'checkmate'
  | 'stalemate'
  | 'insufficient_material'
  | 'fivefold_repetition'
  | 'seventy_five_move'
  | 'draw_claimed_repetition'
  | 'draw_claimed_fifty'
  | 'resignation'
  | 'timeout'
  | 'timeout_insufficient'
  | 'draw_agreed'
  | 'abandoned'
  | 'aborted';

export type GameResult = '1-0' | '0-1' | '1/2-1/2' | null;

export type DrawClaim = 'repetition' | 'fifty';

/**
 * A result decided outside the board position. These are final: undo is not
 * allowed afterwards (Phase 4 brief, Section 7).
 */
export type Termination =
  | { type: 'resignation'; loser: Color }
  | { type: 'timeout'; loser: Color; /** Opponent cannot mate (FIDE 6.9). */ draw: boolean }
  | { type: 'agreement' }
  /** Wi-Fi game: the opponent left or did not come back. */
  | { type: 'abandoned'; loser: Color }
  /** Wi-Fi game stopped without a result, e.g. out of sync. */
  | { type: 'aborted'; reason: string };

/** Immutable core of a game. Everything else is derived from it. */
export interface GameCore {
  initialFen: string;
  initialKey: string;
  moves: MoveRecord[];
  claimed: DrawClaim | null;
  /** Resignation, timeout or agreed draw. Absent while the board decides. */
  ended?: Termination | null;
}

export interface GameStatusInfo {
  status: GameStatus;
  result: GameResult;
  /** Human-readable result reason, e.g. "White wins by checkmate". Null while playing. */
  reason: string | null;
  isOver: boolean;
  turn: Color;
  inCheck: boolean;
  checkedKingSquare: Square | null;
  /** A draw the side to move may claim right now (FIDE 9.2 / 9.3). */
  claimable: DrawClaim | null;
  repetitionCount: number;
  halfmoveClock: number;
}

export interface LegalTarget {
  to: Square;
  capture: boolean;
  promotion: boolean;
}

export interface Players {
  white: string;
  black: string;
}

/** A piece with a stable identity, so the UI can animate it between squares. */
export interface TrackedPiece {
  id: string;
  square: Square;
  code: PieceCode;
}

/** All pieces of one position keyed by id. Unchanged entries keep their object identity. */
export type PieceLayout = Readonly<Record<string, TrackedPiece>>;
