import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Switch, View } from 'react-native';

import { useTheme } from '@/lib/theme/theme';
import { radii, spacing } from '@/lib/theme/tokens';

import { AppText } from './AppText';

export function SettingsSection({ title, children }: { title: string; children: ReactNode }) {
  const { colors } = useTheme();
  return (
    <View style={styles.section}>
      <AppText variant="overline" tone="muted" style={styles.title} accessibilityRole="header">
        {title.toUpperCase()}
      </AppText>
      <View style={[styles.card, { backgroundColor: colors.surface }]}>{children}</View>
    </View>
  );
}

interface SegmentedProps<T extends string> {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
}

export function SegmentedControl<T extends string>({
  label,
  value,
  options,
  onChange,
}: SegmentedProps<T>) {
  const { colors } = useTheme();
  return (
    <View style={styles.block}>
      <AppText variant="label">{label}</AppText>
      <View
        style={[styles.segmented, { backgroundColor: colors.surfaceAlt }]}
        accessibilityRole="radiogroup"
        accessibilityLabel={label}
      >
        {options.map((o) => {
          const selected = o.value === value;
          return (
            <Pressable
              key={o.value}
              onPress={() => onChange(o.value)}
              accessibilityRole="radio"
              accessibilityLabel={o.label}
              accessibilityState={{ checked: selected }}
              testID={`segment-${o.value}`}
              style={[styles.segment, selected && { backgroundColor: colors.surface }]}
            >
              <AppText variant="label" tone={selected ? 'default' : 'muted'}>
                {o.label}
              </AppText>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { marginTop: spacing.xl },
  title: { marginBottom: spacing.sm, marginLeft: spacing.xs },
  card: { borderRadius: radii.xl, overflow: 'hidden' },
  block: { padding: spacing.lg, gap: spacing.md },
  segmented: { flexDirection: 'row', borderRadius: radii.md, padding: spacing.xs, gap: spacing.xs },
  segment: {
    flex: 1,
    minHeight: 40,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radii.sm,
  },
});

/** A labelled switch row (whole row is tappable; min 48 dp). */
export function ToggleRow({
  label,
  description,
  value,
  onChange,
  testID,
  disabled = false,
  last = false,
}: {
  label: string;
  description?: string;
  value: boolean;
  onChange: (value: boolean) => void;
  testID?: string;
  disabled?: boolean;
  last?: boolean;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={() => !disabled && onChange(!value)}
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityHint={description}
      accessibilityState={{ checked: value, disabled }}
      testID={testID}
      style={({ pressed }) => [
        toggleStyles.row,
        pressed && !disabled && { backgroundColor: colors.surfaceAlt },
        !last && { borderBottomColor: colors.border, borderBottomWidth: StyleSheet.hairlineWidth },
        disabled && { opacity: 0.5 },
      ]}
    >
      <View style={toggleStyles.text}>
        <AppText variant="label">{label}</AppText>
        {description ? (
          <AppText variant="caption" tone="muted">
            {description}
          </AppText>
        ) : null}
      </View>
      <Switch
        value={value}
        onValueChange={onChange}
        disabled={disabled}
        importantForAccessibility="no-hide-descendants"
        trackColor={{ true: colors.primary, false: colors.border }}
      />
    </Pressable>
  );
}

const toggleStyles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    minHeight: 52,
  },
  text: { flex: 1, gap: 2 },
});
