import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/common/AppText';
import type { AnalysisSummary as Summary } from '@/features/analysis/analysisService';
import { CLASSIFICATIONS } from '@/features/analysis/analysisTypes';
import type { Color } from '@/lib/chess/types';
import { useTheme } from '@/lib/theme/theme';
import { radii, spacing } from '@/lib/theme/tokens';

import { ClassificationBadge } from './ClassificationBadge';

export function accuracyText(value: number | null): string {
  return value === null ? 'Not enough moves' : `${value.toFixed(1)}%`;
}

export function AnalysisSummary({
  summary,
  names,
  onSelectPly,
}: {
  summary: Summary;
  names: Record<Color, string>;
  onSelectPly: (ply: number) => void;
}) {
  const { colors } = useTheme();
  return (
    <View style={[styles.wrap, { backgroundColor: colors.surface }]} testID="analysis-summary">
      <View style={styles.row}>
        {(['w', 'b'] as Color[]).map((c) => (
          <View key={c} style={styles.col}>
            <AppText variant="caption" tone="muted" numberOfLines={1}>
              {names[c]}
            </AppText>
            <AppText variant="heading" testID={`accuracy-${c}`}>
              {accuracyText(summary.accuracy[c])}
            </AppText>
            <AppText variant="caption" tone="muted">
              Accuracy
            </AppText>
          </View>
        ))}
      </View>
      {CLASSIFICATIONS.map((k) => (
        <View key={k} style={styles.countRow}>
          <AppText style={styles.count} testID={`count-w-${k}`}>
            {summary.counts.w[k]}
          </AppText>
          <View style={styles.badge}>
            <ClassificationBadge classification={k} />
          </View>
          <AppText style={styles.count} testID={`count-b-${k}`}>
            {summary.counts.b[k]}
          </AppText>
        </View>
      ))}
      {summary.missed.length > 0 ? (
        <View style={styles.missed}>
          <AppText variant="label">Missed opportunities</AppText>
          {summary.missed.map((m) => (
            <AppText
              key={m.ply}
              variant="caption"
              tone="primary"
              onPress={() => onSelectPly(m.ply)}
              accessibilityRole="button"
            >
              Move {Math.ceil(m.ply / 2)}
              {m.color === 'w' ? '.' : '...'} {m.san}
              {m.bestSan ? ` — ${m.bestSan} was stronger` : ''}
            </AppText>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: spacing.md, borderRadius: radii.lg, gap: spacing.xs },
  row: { flexDirection: 'row', marginBottom: spacing.sm },
  col: { flex: 1, alignItems: 'center' },
  countRow: { flexDirection: 'row', alignItems: 'center' },
  count: { width: 40, textAlign: 'center' },
  badge: { flex: 1, alignItems: 'center' },
  missed: { marginTop: spacing.sm, gap: 2 },
});
