import { Pressable, StyleSheet, View } from 'react-native';

import { AppText } from '@/components/common/AppText';
import { pvToSan } from '@/features/analysis/liveAnalysis';
import type { EngineLine } from '@/features/engine/engineTypes';
import { useTheme } from '@/lib/theme/theme';
import { radii, spacing } from '@/lib/theme/tokens';

import { evalText } from './EvalBar';

interface EngineLinesProps {
  fen: string;
  lines: EngineLine[];
  /** Plays the first move of a line. */
  onPlay: (uci: string) => void;
}

/** Top engine lines with eval and SAN principal variation. */
export function EngineLines({ fen, lines, onPlay }: EngineLinesProps) {
  const { colors } = useTheme();
  return (
    <View style={styles.list} testID="engine-lines">
      {lines.map((line) => {
        const san = pvToSan(fen, line.pv);
        const first = line.pv[0];
        return (
          <Pressable
            key={line.multipv}
            onPress={() => first && onPlay(first)}
            disabled={!first}
            accessibilityRole="button"
            accessibilityLabel={`Line ${line.multipv}: ${evalText(line.score)}, ${san.join(' ')}. Tap to play ${san[0] ?? ''}`}
            testID={`engine-line-${line.multipv}`}
            style={({ pressed }) => [
              styles.row,
              { backgroundColor: pressed ? colors.surfaceAlt : colors.surface },
            ]}
          >
            <AppText variant="label" style={styles.eval}>
              {evalText(line.score)}
            </AppText>
            <AppText variant="caption" numberOfLines={1} style={styles.pv}>
              {san.join(' ')}
            </AppText>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: 2 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.sm,
    minHeight: 36,
    borderRadius: radii.sm,
  },
  eval: { width: 52 },
  pv: { flex: 1 },
});
