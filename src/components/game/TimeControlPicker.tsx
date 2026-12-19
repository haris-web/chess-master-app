import { useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { AppButton } from '@/components/common/AppButton';
import { AppText } from '@/components/common/AppText';
import type { TimeControl, TimeControlCategory } from '@/features/clock/clockTypes';
import {
  buildCustomControl,
  CATEGORY_LABELS,
  TIME_CONTROL_PRESETS,
} from '@/features/clock/timeControls';
import { useTheme } from '@/lib/theme/theme';
import { radii, spacing, touchTarget, typography } from '@/lib/theme/tokens';

interface TimeControlPickerProps {
  value: TimeControl;
  onChange: (tc: TimeControl) => void;
}

const GROUPS: TimeControlCategory[] = ['unlimited', 'bullet', 'blitz', 'rapid', 'classical'];

/** Presets grouped by category plus a validated custom clock. */
export function TimeControlPicker({ value, onChange }: TimeControlPickerProps) {
  const { colors } = useTheme();
  const [customOpen, setCustomOpen] = useState(value.category === 'custom');
  const [minutes, setMinutes] = useState(
    value.category === 'custom' ? String(Math.floor(value.initialMs / 60000)) : '7',
  );
  const [seconds, setSeconds] = useState(
    value.category === 'custom' ? String(Math.floor((value.initialMs % 60000) / 1000)) : '0',
  );
  const [increment, setIncrement] = useState(
    value.category === 'custom' ? String(value.incrementMs / 1000) : '5',
  );
  const [error, setError] = useState<string | null>(null);

  const chip = (tc: TimeControl) => {
    const selected = value.id === tc.id;
    return (
      <Pressable
        key={tc.id}
        testID={`tc-${tc.id}`}
        onPress={() => {
          setCustomOpen(false);
          onChange(tc);
        }}
        accessibilityRole="radio"
        accessibilityState={{ selected }}
        accessibilityLabel={
          tc.category === 'unlimited'
            ? 'No clock'
            : `${CATEGORY_LABELS[tc.category]} ${tc.initialMs / 60000} minutes plus ${tc.incrementMs / 1000} seconds`
        }
        style={[
          styles.chip,
          {
            backgroundColor: selected ? colors.primary : colors.surface,
            borderColor: selected ? colors.primary : colors.border,
          },
        ]}
      >
        <AppText variant="label" tone={selected ? 'onPrimary' : 'default'}>
          {tc.label}
        </AppText>
      </Pressable>
    );
  };

  const applyCustom = () => {
    const res = buildCustomControl({ minutes, seconds, increment });
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setError(null);
    onChange(res.control);
  };

  const input = [
    styles.input,
    typography.body,
    { color: colors.text, backgroundColor: colors.surface, borderColor: colors.border },
  ];

  return (
    <View style={styles.wrap} accessibilityRole="radiogroup" testID="time-control-picker">
      {GROUPS.map((cat) => (
        <View key={cat} style={styles.group}>
          <AppText variant="caption" tone="muted" style={styles.groupLabel}>
            {CATEGORY_LABELS[cat]}
          </AppText>
          <View style={styles.chips}>
            {TIME_CONTROL_PRESETS.filter((p) => p.category === cat).map(chip)}
          </View>
        </View>
      ))}
      <View style={styles.group}>
        <AppText variant="caption" tone="muted" style={styles.groupLabel}>
          Custom
        </AppText>
        <View style={styles.chips}>
          <Pressable
            testID="tc-custom"
            onPress={() => setCustomOpen(true)}
            accessibilityRole="radio"
            accessibilityState={{ selected: value.category === 'custom' }}
            accessibilityLabel="Custom time control"
            style={[
              styles.chip,
              {
                backgroundColor: value.category === 'custom' ? colors.primary : colors.surface,
                borderColor: value.category === 'custom' ? colors.primary : colors.border,
              },
            ]}
          >
            <AppText variant="label" tone={value.category === 'custom' ? 'onPrimary' : 'default'}>
              {value.category === 'custom' ? value.label : 'Custom…'}
            </AppText>
          </Pressable>
        </View>
      </View>
      {customOpen ? (
        <View style={[styles.custom, { borderColor: colors.border }]} testID="tc-custom-form">
          <View style={styles.customRow}>
            <View style={styles.customField}>
              <AppText variant="caption">Minutes</AppText>
              <TextInput
                testID="tc-minutes"
                value={minutes}
                onChangeText={setMinutes}
                keyboardType="number-pad"
                maxLength={3}
                accessibilityLabel="Initial minutes"
                style={input}
              />
            </View>
            <View style={styles.customField}>
              <AppText variant="caption">Seconds</AppText>
              <TextInput
                testID="tc-seconds"
                value={seconds}
                onChangeText={setSeconds}
                keyboardType="number-pad"
                maxLength={2}
                accessibilityLabel="Initial seconds"
                style={input}
              />
            </View>
            <View style={styles.customField}>
              <AppText variant="caption">Increment (s)</AppText>
              <TextInput
                testID="tc-increment"
                value={increment}
                onChangeText={setIncrement}
                keyboardType="number-pad"
                maxLength={2}
                accessibilityLabel="Increment in seconds"
                style={input}
              />
            </View>
          </View>
          {error ? (
            <AppText variant="caption" tone="danger" testID="tc-error" accessibilityRole="alert">
              {error}
            </AppText>
          ) : (
            <AppText variant="caption" tone="muted">
              30 seconds to 180 minutes, increment 0 to 60 seconds.
            </AppText>
          )}
          <AppButton
            label="Use custom clock"
            variant="secondary"
            onPress={applyCustom}
            testID="tc-apply"
          />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.sm },
  group: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  groupLabel: { width: 72 },
  chips: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  chip: {
    minHeight: 40,
    minWidth: 64,
    paddingHorizontal: spacing.md,
    borderRadius: radii.pill,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  custom: {
    gap: spacing.sm,
    padding: spacing.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radii.md,
  },
  customRow: { flexDirection: 'row', gap: spacing.sm },
  customField: { flex: 1, gap: 4 },
  input: {
    minHeight: touchTarget,
    borderWidth: 1,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
  },
});
