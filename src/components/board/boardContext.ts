import { createContext, useContext } from 'react';
import type { SharedValue } from 'react-native-reanimated';

/**
 * UI-thread drag state shared between the board's pan gesture and its pieces.
 * Strings use '' for "none" because shared values cross to the UI thread.
 */
export interface BoardDragState {
  /** Id of the piece under the finger, or ''. */
  dragId: SharedValue<string>;
  /** Finger position relative to the board's top-left corner. */
  dragX: SharedValue<number>;
  dragY: SharedValue<number>;
  /** Square under the finger while dragging, or ''. */
  hover: SharedValue<string>;
  /** Incremented on every release so the dragged piece can settle itself. */
  dropSeq: SharedValue<number>;
  dropId: SharedValue<string>;
  /** Top-left of the piece where it was released. */
  dropX: SharedValue<number>;
  dropY: SharedValue<number>;
  /** True when the piece should settle on the drop square (a legal, non-promotion move). */
  dropLegal: SharedValue<boolean>;
  dropTargetX: SharedValue<number>;
  dropTargetY: SharedValue<number>;
}

export const BoardDragContext = createContext<BoardDragState | null>(null);

export function useBoardDrag(): BoardDragState {
  const ctx = useContext(BoardDragContext);
  if (!ctx) throw new Error('useBoardDrag must be used inside <ChessBoard>');
  return ctx;
}
