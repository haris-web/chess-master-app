import { positionInfo, kingSquare } from '@/lib/chess/chessAdapter';
import { capturedFromMoves, materialBalance, type CapturedPieces } from '@/lib/chess/material';
import type { Color, PieceCode, Square } from '@/lib/chess/types';

import { fenAt } from './gameService';
import type { GameCore, GameStatusInfo, LegalTarget, PieceLayout } from './gameTypes';

/** Per-square highlight bits. A square subscribes to one number, so unrelated squares never re-render. */
export const SquareFlag = {
  selected: 1,
  target: 2,
  captureTarget: 4,
  lastFrom: 8,
  lastTo: 16,
  check: 32,
  hintFrom: 64,
  hintTo: 128,
} as const;

export type SquareFlags = Partial<Record<Square, number>>;

export interface FlagInputs {
  core: GameCore;
  status: GameStatusInfo;
  viewPly: number | null;
  selected: Square | null;
  targets: readonly LegalTarget[];
  hint?: { from: Square; to: Square } | null;
}

export function displayPly(core: GameCore, viewPly: number | null): number {
  return viewPly ?? core.moves.length;
}

export function computeSquareFlags({
  core,
  status,
  viewPly,
  selected,
  targets,
  hint,
}: FlagInputs): SquareFlags {
  const flags: SquareFlags = {};
  const add = (sq: Square, bit: number) => {
    flags[sq] = (flags[sq] ?? 0) | bit;
  };
  const ply = displayPly(core, viewPly);
  const last = ply > 0 ? core.moves[ply - 1] : undefined;
  if (last) {
    add(last.from, SquareFlag.lastFrom);
    add(last.to, SquareFlag.lastTo);
  }
  if (viewPly === null) {
    if (status.checkedKingSquare) add(status.checkedKingSquare, SquareFlag.check);
    if (selected) add(selected, SquareFlag.selected);
    for (const t of targets) add(t.to, t.capture ? SquareFlag.captureTarget : SquareFlag.target);
    if (hint) {
      add(hint.from, SquareFlag.hintFrom);
      add(hint.to, SquareFlag.hintTo);
    }
  } else {
    const fen = fenAt(core, ply);
    const info = positionInfo(fen);
    if (info.inCheck) {
      const k = kingSquare(fen, info.turn);
      if (k) add(k, SquareFlag.check);
    }
  }
  return flags;
}

export interface MaterialSummary {
  captured: CapturedPieces;
  /** White minus Black, in pawns. */
  balance: number;
}

export function materialSummary(core: GameCore, ply: number): MaterialSummary {
  const moves = core.moves.slice(0, ply);
  return {
    captured: capturedFromMoves(moves),
    balance: materialBalance(positionInfo(fenAt(core, ply)).board),
  };
}

/** Shape of the store slices that selectors read. */
export interface SelectableGame {
  core: GameCore;
  layouts: PieceLayout[];
  status: GameStatusInfo;
  viewPly: number | null;
  squareFlags: SquareFlags;
  pendingPromotion: { from: Square; to: Square } | null;
  controllable: readonly Color[];
  inputLocked: boolean;
}

export const selectDisplayPly = (s: SelectableGame) => displayPly(s.core, s.viewPly);

export const selectLayout = (s: SelectableGame): PieceLayout =>
  s.layouts[selectDisplayPly(s)] ?? s.layouts[0]!;

export const selectPieceIdsKey = (s: SelectableGame): string =>
  Object.keys(selectLayout(s)).sort().join(',');

export const selectPiece = (id: string) => (s: SelectableGame) => selectLayout(s)[id];

/** Piece shown on a square at the displayed ply, or null. Returns a primitive so squares re-render only when it changes. */
export const selectPieceOn =
  (square: Square) =>
  (s: SelectableGame): PieceCode | null => {
    for (const p of Object.values(selectLayout(s))) if (p.square === square) return p.code;
    return null;
  };

export const selectSquareFlags = (square: Square) => (s: SelectableGame) =>
  s.squareFlags[square] ?? 0;

export const selectIsReviewing = (s: SelectableGame) => s.viewPly !== null;

/** The board accepts input only at the live position of a running game. */
export const selectCanInteract = (s: SelectableGame) =>
  !s.status.isOver && s.viewPly === null && s.pendingPromotion === null && !s.inputLocked;

/** Whether the piece colour `color` may be moved by the local user right now. */
export const selectCanMoveColor = (color: Color) => (s: SelectableGame) =>
  selectCanInteract(s) && s.status.turn === color && s.controllable.includes(color);
