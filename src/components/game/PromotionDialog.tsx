import { memo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Icon } from '@/components/common/Icon';
import { squareToGrid } from '@/lib/chess/boardGeometry';
import {
  PIECE_NAMES,
  pieceCode,
  type Color,
  type PromotionPiece,
  type Square,
} from '@/lib/chess/types';
import { useTheme } from '@/lib/theme/theme';

import { PieceGlyph } from '../board/ChessPiece';

export const PROMOTION_CHOICES: readonly PromotionPiece[] = ['q', 'r', 'b', 'n'];

interface PromotionDialogProps {
  to: Square;
  color: Color;
  orientation: Color;
  squareSize: number;
  onSelect: (piece: PromotionPiece) => void;
  onCancel: () => void;
}

/**
 * Promotion picker laid over the board: Q, R, B, N in the mover's colour,
 * stacked on the promotion file from the board edge inwards, then a cancel
 * cell. Tapping outside the column also cancels and returns the pawn.
 */
function PromotionDialogComponent({
  to,
  color,
  orientation,
  squareSize,
  onSelect,
  onCancel,
}: PromotionDialogProps) {
  const { colors } = useTheme();
  const { col, row } = squareToGrid(to, orientation);
  const fromTop = row === 0;
  const cellTop = (i: number) => (fromTop ? i : 7 - i) * squareSize;

  return (
    <View style={StyleSheet.absoluteFill} accessibilityViewIsModal testID="promotion-dialog">
      <Pressable
        style={[StyleSheet.absoluteFill, { backgroundColor: colors.overlay }]}
        onPress={onCancel}
        accessibilityRole="button"
        accessibilityLabel="Cancel promotion"
      />
      {PROMOTION_CHOICES.map((p, i) => (
        <Pressable
          key={p}
          testID={`promote-${p}`}
          accessibilityRole="button"
          accessibilityLabel={`Promote to ${PIECE_NAMES[p]}`}
          onPress={() => onSelect(p)}
          style={({ pressed }) => [
            styles.cell,
            {
              left: col * squareSize,
              top: cellTop(i),
              width: squareSize,
              height: squareSize,
              backgroundColor: pressed ? colors.primarySoft : colors.surface,
              borderColor: colors.border,
            },
          ]}
        >
          <PieceGlyph code={pieceCode(color, p)} size={squareSize * 0.92} />
        </Pressable>
      ))}
      <Pressable
        testID="promote-cancel"
        accessibilityRole="button"
        accessibilityLabel="Cancel promotion"
        onPress={onCancel}
        style={[
          styles.cell,
          {
            left: col * squareSize,
            top: cellTop(4) + (fromTop ? 0 : squareSize * 0.5),
            width: squareSize,
            height: squareSize * 0.5,
            backgroundColor: colors.surfaceAlt,
            borderColor: colors.border,
          },
        ]}
      >
        <Icon name="close" size={Math.min(22, squareSize * 0.4)} color={colors.textMuted} />
      </Pressable>
    </View>
  );
}

export const PromotionDialog = memo(PromotionDialogComponent);

const styles = StyleSheet.create({
  cell: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth,
  },
});
