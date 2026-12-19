import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { AppText } from '@/components/common/AppText';
import type { Score } from '@/features/engine/engineTypes';
import { winPercent } from '@/features/analysis/winProbability';
import type { Color } from '@/lib/chess/types';
import { radii } from '@/lib/theme/tokens';

/** "+1.4", "−0.3", "M3", "−M2" from a White-perspective score. */
export function evalText(score: Score | null): string {
  if (!score) return '–';
  if (score.type === 'mate') return `${score.value < 0 ? '−' : ''}M${Math.abs(score.value)}`;
  const pawns = score.value / 100;
  if (Math.abs(pawns) < 0.05) return '0.0';
  return `${pawns > 0 ? '+' : '−'}${Math.abs(pawns).toFixed(1)}`;
}

/** "White better by 1.4 pawns", "Black mates in 2", "Equal position". */
export function evalLabel(score: Score | null): string {
  if (!score) return 'No evaluation yet';
  if (score.type === 'mate') {
    if (score.value === 0) return 'Checkmate';
    return `${score.value > 0 ? 'White' : 'Black'} mates in ${Math.abs(score.value)}`;
  }
  const pawns = Math.abs(score.value) / 100;
  if (pawns < 0.05) return 'Equal position';
  return `${score.value > 0 ? 'White' : 'Black'} better by ${pawns.toFixed(1)} pawns`;
}

interface EvalBarProps {
  score: Score | null;
  orientation: Color;
  horizontal?: boolean;
  testID?: string;
}

/** Bar height follows White's win %; White's side is at the bottom from White's view. */
export function EvalBar({
  score,
  orientation,
  horizontal = false,
  testID = 'eval-bar',
}: EvalBarProps) {
  const white = score ? winPercent(score) : 50;
  const share = useSharedValue(white);
  useEffect(() => {
    share.set(withTiming(white, { duration: 250 }));
  }, [white, share]);
  const whiteAtStart = orientation === 'b';
  const fill = useAnimatedStyle(() => {
    const pct = `${share.get()}%` as const;
    return horizontal ? { width: pct } : { height: pct };
  });
  return (
    <View
      style={[
        styles.bar,
        horizontal ? styles.horizontal : styles.vertical,
        { backgroundColor: '#3A3A3A' },
      ]}
      accessibilityRole="progressbar"
      accessibilityLabel={evalLabel(score)}
      testID={testID}
    >
      <Animated.View
        style={[
          styles.white,
          horizontal
            ? whiteAtStart
              ? { left: 0, top: 0, bottom: 0 }
              : { right: 0, top: 0, bottom: 0 }
            : whiteAtStart
              ? { top: 0, left: 0, right: 0 }
              : { bottom: 0, left: 0, right: 0 },
          fill,
        ]}
      />
      <AppText
        variant="caption"
        style={[styles.text, horizontal ? styles.textH : styles.textV]}
        testID={`${testID}-text`}
      >
        {evalText(score)}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    borderRadius: radii.sm,
    overflow: 'hidden',
    justifyContent: 'center',
    alignItems: 'center',
  },
  vertical: { width: 22, alignSelf: 'stretch' },
  horizontal: { height: 22, alignSelf: 'stretch' },
  white: { position: 'absolute', backgroundColor: '#F2F2F2' },
  text: { color: '#8A8A8A', fontSize: 10 },
  textV: { transform: [{ rotate: '-90deg' }], width: 60, textAlign: 'center' },
  textH: { textAlign: 'center' },
});
