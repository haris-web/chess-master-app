import { memo, useCallback } from 'react';
import { View, type AccessibilityActionEvent } from 'react-native';

import { selectPieceOn, selectSquareFlags, SquareFlag } from '@/features/game/gameSelectors';
import { isLightSquare } from '@/lib/chess/boardGeometry';
import {
  COLOR_NAMES,
  PIECE_NAMES,
  pieceColor,
  pieceType,
  type PieceCode,
  type Square,
} from '@/lib/chess/types';
import { useTheme } from '@/lib/theme/theme';
import { useBoardStore } from '@/store/gameStoreContext';
import { useSettingsStore } from '@/store/settingsStore';

import { CheckHighlight } from './CheckHighlight';
import { LastMoveHighlight } from './LastMoveHighlight';
import { MoveIndicators } from './MoveIndicators';

/** Screen-reader description, e.g. "e4, white knight" or "e4, empty, legal move". */
export function squareLabel(square: Square, piece: PieceCode | null, flags: number): string {
  const parts: string[] = [square];
  parts.push(
    piece
      ? `${COLOR_NAMES[pieceColor(piece)].toLowerCase()} ${PIECE_NAMES[pieceType(piece)]}`
      : 'empty',
  );
  if (flags & SquareFlag.selected) parts.push('selected');
  if (flags & SquareFlag.target) parts.push('legal move');
  if (flags & SquareFlag.captureTarget) parts.push('legal capture');
  if (flags & SquareFlag.check) parts.push('in check');
  if (flags & (SquareFlag.lastFrom | SquareFlag.lastTo)) parts.push('last move');
  return parts.join(', ');
}

const ACTIONS = [{ name: 'activate' as const }];

interface ChessSquareProps {
  square: Square;
  size: number;
}

/**
 * One board square. Subscribes only to its own flag bits and occupant, so a
 * move re-renders the handful of squares it touches, not all 64.
 */
/** Unmemoized square; exported for the render-count test. */
export function ChessSquareComponent({ square, size }: ChessSquareProps) {
  const flags = useBoardStore(selectSquareFlags(square));
  const piece = useBoardStore(selectPieceOn(square));
  const selectSquare = useBoardStore((s) => s.selectSquare);
  const showLegalMoves = useSettingsStore((s) => s.showLegalMoves);
  const { board } = useTheme();

  const onAction = useCallback(
    (e: AccessibilityActionEvent) => {
      if (e.nativeEvent.actionName === 'activate') selectSquare(square);
    },
    [selectSquare, square],
  );

  const highlighted =
    (flags & (SquareFlag.lastFrom | SquareFlag.lastTo | SquareFlag.selected)) !== 0;
  const target = (flags & SquareFlag.target) !== 0;
  const capture = (flags & SquareFlag.captureTarget) !== 0;

  return (
    <View
      testID={`square-${square}`}
      accessible
      accessibilityRole="button"
      accessibilityLabel={squareLabel(square, piece, flags)}
      accessibilityState={{ selected: (flags & SquareFlag.selected) !== 0 }}
      accessibilityActions={ACTIONS}
      onAccessibilityAction={onAction}
      style={{
        width: size,
        height: size,
        backgroundColor: isLightSquare(square) ? board.light : board.dark,
      }}
    >
      {highlighted ? <LastMoveHighlight color={board.highlight} /> : null}
      {flags & SquareFlag.check ? <CheckHighlight square={square} size={size} /> : null}
      {showLegalMoves && (target || capture) ? (
        <MoveIndicators kind={capture ? 'capture' : 'quiet'} size={size} color={board.moveHint} />
      ) : null}
    </View>
  );
}

export const ChessSquare = memo(ChessSquareComponent);
