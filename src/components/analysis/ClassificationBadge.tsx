import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/common/AppText';
import { CLASSIFICATION_LABELS, type Classification } from '@/features/analysis/analysisTypes';
import { radii, spacing } from '@/lib/theme/tokens';

/** Symbol + text, never colour alone. */
export const CLASSIFICATION_SYMBOLS: Record<Classification, string> = {
  best: '★',
  excellent: '!',
  good: '✓',
  inaccuracy: '?!',
  mistake: '?',
  blunder: '??',
};

export const CLASSIFICATION_COLORS: Record<Classification, string> = {
  best: '#2E7D4F',
  excellent: '#4C9A6A',
  good: '#6E8B74',
  inaccuracy: '#C79A1E',
  mistake: '#D9711C',
  blunder: '#C23B2C',
};

export function ClassificationBadge({
  classification,
  compact = false,
  testID,
}: {
  classification: Classification;
  compact?: boolean;
  testID?: string;
}) {
  const label = CLASSIFICATION_LABELS[classification];
  return (
    <View
      style={[styles.badge, { backgroundColor: CLASSIFICATION_COLORS[classification] }]}
      accessibilityLabel={label}
      testID={testID}
    >
      <AppText variant="caption" style={styles.text}>
        {compact
          ? CLASSIFICATION_SYMBOLS[classification]
          : `${CLASSIFICATION_SYMBOLS[classification]} ${label}`}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    borderRadius: radii.sm,
    paddingHorizontal: spacing.xs,
    paddingVertical: 1,
    alignSelf: 'flex-start',
  },
  text: { color: '#FFFFFF', fontWeight: '700' },
});
