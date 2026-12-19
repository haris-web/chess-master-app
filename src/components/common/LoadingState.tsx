import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { useTheme } from '@/lib/theme/theme';
import { spacing } from '@/lib/theme/tokens';

import { AppText } from './AppText';

export function LoadingState({ message }: { message: string }) {
  const { colors } = useTheme();
  return (
    <View style={styles.wrap} accessibilityRole="progressbar" accessibilityLabel={message}>
      <ActivityIndicator size="large" color={colors.primary} />
      <AppText tone="muted">{message}</AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.md,
    padding: spacing.xl,
  },
});
