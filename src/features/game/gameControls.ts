import type { Color } from '@/lib/chess/types';

import type { GameCore, GameStatusInfo, MoveRecord } from './gameTypes';

export type GameMode = 'friend' | 'computer' | 'lan';

/** The parts of game state the control rules depend on. */
export interface ControlState {
  mode: GameMode;
  core: GameCore;
  status: GameStatusInfo;
  /** Colour the local human plays (vs Computer / LAN). Unused for friend games. */
  humanColor: Color | null;
  /** True while the engine is searching for its move. */
  engineThinking: boolean;
  redoMoves: readonly MoveRecord[];
}

/** A final decision (resignation, timeout, agreement, claimed draw) cannot be undone. */
export function isFinalDecision(core: GameCore): boolean {
  return !!core.ended || !!core.claimed;
}

/**
 * How many plies Undo removes, or 0 when Undo is not available.
 * - Friend: one ply.
 * - Computer, engine thinking: the human's move (1); its search is discarded.
 * - Computer, engine replied: engine move + human move (2), back to the human's turn.
 * - Computer, human is Black and only the engine's first move exists: disabled.
 * - LAN: takebacks are not offered (they would need the opponent's consent).
 */
export function undoPlies(s: ControlState): number {
  const n = s.core.moves.length;
  if (n === 0 || isFinalDecision(s.core)) return 0;
  if (s.mode === 'lan') return 0;
  if (s.mode === 'friend') return 1;
  const human = s.humanColor;
  if (!human) return 0;
  const last = s.core.moves[n - 1]!;
  if (last.color === human) return 1;
  // Last move is the engine's: take back the pair, if the human has a move before it.
  if (n >= 2) return 2;
  return 0;
}

/**
 * How many plies Redo replays, or 0. Friend: one. Computer: the human move and,
 * when stored, the engine reply after it.
 */
export function redoPlies(s: ControlState): number {
  const stack = s.redoMoves;
  if (stack.length === 0 || s.status.isOver || s.mode === 'lan') return 0;
  if (s.mode === 'friend') return 1;
  if (s.engineThinking) return 0;
  // The stack top (last element) is the next move to replay.
  const next = stack[stack.length - 1]!;
  if (next.color !== s.humanColor) return 0;
  return stack.length >= 2 ? 2 : 1;
}

/** Friend games: the side to move resigns by default; either side may. */
export function defaultResigner(s: Pick<ControlState, 'mode' | 'status' | 'humanColor'>): Color {
  if (s.mode !== 'friend' && s.humanColor) return s.humanColor;
  return s.status.turn;
}

/**
 * Whether `color` may offer a draw now.
 * - Friend: only the side to move, at most once until the opponent has moved.
 * - Computer: only on the human's turn, and not during the cooldown after a decline.
 */
export function canOfferDraw(
  color: Color,
  s: Pick<ControlState, 'mode' | 'status' | 'humanColor'> & {
    plyCount: number;
    /** Ply count at this colour's last offer (friend) or decline (computer); null if none. */
    lastOfferPly: number | null;
    cooldownPlies: number;
    offerPending: boolean;
  },
): boolean {
  if (s.status.isOver || s.offerPending) return false;
  if (s.status.turn !== color) return false;
  if (s.mode === 'computer' && s.humanColor !== color) return false;
  if (s.lastOfferPly === null) return true;
  const wait = s.mode === 'computer' ? s.cooldownPlies : 2;
  return s.plyCount - s.lastOfferPly >= wait;
}
