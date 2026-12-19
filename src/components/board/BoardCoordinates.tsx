import { memo } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { gridToSquare, isLightSquare } from '@/lib/chess/boardGeometry';
import type { Color } from '@/lib/chess/types';
import type { BoardTheme } from '@/lib/theme/boardThemes';

interface BoardCoordinatesProps {
  size: number;
  orientation: Color;
  board: BoardTheme;
}

/**
 * Rank numbers in the left column and file letters on the bottom row, drawn
 * inside the edge squares in the opposite square colour for contrast.
 */
function BoardCoordinatesComponent({ size, orientation, board }: BoardCoordinatesProps) {
  const fontSize = Math.max(9, Math.round(size * 0.19));
  const pad = Math.max(2, Math.round(size * 0.05));
  const labels = [];
  for (let i = 0; i < 8; i++) {
    const rankSquare = gridToSquare(0, i, orientation)!;
    labels.push(
      <Text
        key={`r${i}`}
        allowFontScaling={false}
        style={[
          styles.label,
          {
            fontSize,
            left: pad,
            top: i * size + pad * 0.5,
            color: isLightSquare(rankSquare) ? board.dark : board.light,
          },
        ]}
      >
        {rankSquare[1]}
      </Text>,
    );
    const fileSquare = gridToSquare(i, 7, orientation)!;
    labels.push(
      <Text
        key={`f${i}`}
        allowFontScaling={false}
        style={[
          styles.label,
          {
            fontSize,
            left: (i + 1) * size - pad - fontSize * 0.6,
            top: 8 * size - fontSize * 1.3 - pad * 0.3,
            color: isLightSquare(fileSquare) ? board.dark : board.light,
          },
        ]}
      >
        {fileSquare[0]}
      </Text>,
    );
  }
  return (
    <View
      pointerEvents="none"
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      style={StyleSheet.absoluteFill}
    >
      {labels}
    </View>
  );
}

export const BoardCoordinates = memo(BoardCoordinatesComponent);

const styles = StyleSheet.create({
  label: { position: 'absolute', fontWeight: '700' },
});
