import { memo, useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import { AppText } from '@/components/common/AppText';
import { useTheme } from '@/lib/theme/theme';

function Dot({ delay, color }: { delay: number; color: string }) {
  const v = useSharedValue(0.3);
  useEffect(() => {
    v.set(
      withDelay(
        delay,
        withRepeat(
          withSequence(withTiming(1, { duration: 320 }), withTiming(0.3, { duration: 320 })),
          -1,
        ),
      ),
    );
  }, [delay, v]);
  const style = useAnimatedStyle(() => ({ opacity: v.get() }));
  return <Animated.View style={[styles.dot, { backgroundColor: color }, style]} />;
}

/** "Thinking…" label with three pulsing dots, shown while the engine searches. */
function ThinkingIndicatorComponent({ label = 'Thinking' }: { label?: string }) {
  const { colors } = useTheme();
  return (
    <View
      style={styles.row}
      accessible
      accessibilityLabel={`${label}…`}
      accessibilityLiveRegion="polite"
      testID="thinking-indicator"
    >
      <AppText variant="caption" tone="primary">
        {label}
      </AppText>
      <Dot delay={0} color={colors.primary} />
      <Dot delay={160} color={colors.primary} />
      <Dot delay={320} color={colors.primary} />
    </View>
  );
}

export const ThinkingIndicator = memo(ThinkingIndicatorComponent);

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  dot: { width: 5, height: 5, borderRadius: 2.5 },
});
