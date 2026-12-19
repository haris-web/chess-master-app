import { StyleSheet, View } from 'react-native';

import { AppButton } from '@/components/common/AppButton';
import { AppText } from '@/components/common/AppText';
import { useTheme } from '@/lib/theme/theme';
import { radii, spacing } from '@/lib/theme/tokens';

interface AnalysisProgressProps {
  done: number;
  total: number;
  /** Milliseconds left, estimated from the time per position so far. */
  etaMs: number | null;
  onCancel: () => void;
}

export function formatEta(ms: number | null): string {
  if (ms === null) return 'estimating…';
  const s = Math.max(1, Math.round(ms / 1000));
  return s < 60 ? `about ${s} s left` : `about ${Math.round(s / 60)} min left`;
}

export function AnalysisProgress({ done, total, etaMs, onCancel }: AnalysisProgressProps) {
  const { colors } = useTheme();
  const pct = total > 0 ? Math.min(100, (done / total) * 100) : 0;
  const ply = Math.max(0, done - 1);
  return (
    <View style={styles.wrap} testID="analysis-progress">
      <View style={styles.row}>
        <AppText variant="label" style={styles.flex} accessibilityLiveRegion="polite">
          Analysing move {Math.min(ply + 1, Math.max(1, total - 1))} / {Math.max(1, total - 1)}
        </AppText>
        <AppButton label="Cancel" variant="ghost" onPress={onCancel} testID="analysis-cancel" />
      </View>
      <View
        style={[styles.track, { backgroundColor: colors.surfaceAlt }]}
        accessibilityRole="progressbar"
        accessibilityValue={{ min: 0, max: total, now: done }}
      >
        <View style={[styles.fill, { width: `${pct}%`, backgroundColor: colors.primary }]} />
      </View>
      <AppText variant="caption" tone="muted">
        {formatEta(etaMs)}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.xs },
  row: { flexDirection: 'row', alignItems: 'center' },
  flex: { flex: 1 },
  track: { height: 6, borderRadius: radii.sm, overflow: 'hidden' },
  fill: { height: 6 },
});
