import { memo } from 'react';
import { StyleSheet, View } from 'react-native';

/** Tint for the last move's from/to squares and for the selected square. */
function LastMoveHighlightComponent({ color }: { color: string }) {
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: color }]} />
  );
}

export const LastMoveHighlight = memo(LastMoveHighlightComponent);
