import { memo } from 'react';
import { StyleSheet, View } from 'react-native';

export type MoveIndicatorKind = 'quiet' | 'capture';

interface MoveIndicatorsProps {
  kind: MoveIndicatorKind;
  size: number;
  color: string;
}

/** Legal-move marker drawn on a square: a dot for quiet moves, a ring for captures. */
function MoveIndicatorsComponent({ kind, size, color }: MoveIndicatorsProps) {
  if (kind === 'quiet') {
    const d = Math.round(size * 0.3);
    return (
      <View pointerEvents="none" style={styles.center}>
        <View style={{ width: d, height: d, borderRadius: d / 2, backgroundColor: color }} />
      </View>
    );
  }
  const border = Math.max(3, Math.round(size * 0.085));
  return (
    <View
      pointerEvents="none"
      style={[
        StyleSheet.absoluteFill,
        { borderRadius: size / 2, borderWidth: border, borderColor: color },
      ]}
    />
  );
}

export const MoveIndicators = memo(MoveIndicatorsComponent);

const styles = StyleSheet.create({
  center: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
});
