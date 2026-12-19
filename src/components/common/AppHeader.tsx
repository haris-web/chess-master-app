import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';

import { useTheme } from '@/lib/theme/theme';
import { radii, spacing, touchTarget } from '@/lib/theme/tokens';

import { AppText } from './AppText';
import { Icon } from './Icon';

interface AppHeaderProps {
  title: string;
  /** Defaults to router.back(). Pass null to hide the back button. */
  onBack?: (() => void) | null;
  right?: ReactNode;
}

export function AppHeader({ title, onBack, right }: AppHeaderProps) {
  const { colors } = useTheme();
  const handleBack = onBack === undefined ? () => router.back() : onBack;
  return (
    <View style={styles.bar}>
      <View style={styles.side}>
        {handleBack ? (
          <Pressable
            onPress={handleBack}
            accessibilityRole="button"
            accessibilityLabel="Go back"
            hitSlop={8}
            style={({ pressed }) => [
              styles.iconButton,
              pressed && { backgroundColor: colors.surfaceAlt },
            ]}
          >
            <Icon name="back" color={colors.text} />
          </Pressable>
        ) : null}
      </View>
      <AppText variant="heading" accessibilityRole="header" numberOfLines={1} style={styles.title}>
        {title}
      </AppText>
      <View style={[styles.side, styles.right]}>{right}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 56,
    paddingHorizontal: spacing.sm,
  },
  side: { width: touchTarget + spacing.sm, justifyContent: 'center' },
  right: { alignItems: 'flex-end' },
  title: { flex: 1, textAlign: 'center' },
  iconButton: {
    width: touchTarget,
    height: touchTarget,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
