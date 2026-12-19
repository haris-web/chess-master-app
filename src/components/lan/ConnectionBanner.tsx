import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/common/AppText';
import type { LanSnapshot } from '@/features/lan/lanSession';
import { useTheme } from '@/lib/theme/theme';
import { radii, spacing } from '@/lib/theme/tokens';

/** Text for the connection state, or null when everything is fine. */
export function connectionMessage(snap: LanSnapshot): string | null {
  const name = snap.game?.opponent.name ?? 'Your opponent';
  if (snap.opponentLeft) return `${name} left the game`;
  if (snap.connection === 'gave-up') return `${name} has not come back`;
  if (snap.connection === 'lost') return `${name} disconnected — waiting… (clocks paused)`;
  if (snap.opponentAway) return `${name} left the app — clocks paused`;
  return null;
}

export function ConnectionBanner({ snap }: { snap: LanSnapshot }) {
  const { colors } = useTheme();
  const message = connectionMessage(snap);
  if (!message) return null;
  return (
    <View
      style={[styles.banner, { backgroundColor: colors.surfaceAlt, borderColor: colors.danger }]}
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
      testID="connection-banner"
    >
      <AppText variant="label">{message}</AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    padding: spacing.sm,
    borderRadius: radii.md,
    borderWidth: 1,
  },
});
