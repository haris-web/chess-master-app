import { useCallback, useRef, useState } from 'react';
import {
  FlatList,
  StyleSheet,
  useWindowDimensions,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { router } from 'expo-router';
import Svg, { Rect } from 'react-native-svg';

import { AppButton } from '@/components/common/AppButton';
import { AppText } from '@/components/common/AppText';
import { Icon, type IconName } from '@/components/common/Icon';
import { Screen } from '@/components/common/Screen';
import { useTheme } from '@/lib/theme/theme';
import { elevation, radii, spacing } from '@/lib/theme/tokens';
import { useSettingsStore } from '@/store/settingsStore';

interface Slide {
  key: string;
  icon: IconName;
  title: string;
  body: string;
}

export const onboardingSlides: Slide[] = [
  {
    key: 'computer',
    icon: 'computer',
    title: 'Play the computer',
    body: 'Face Stockfish at eight strength levels, from first steps to master. Everything runs on your phone, no internet needed.',
  },
  {
    key: 'friend',
    icon: 'friends',
    title: 'Play with a friend',
    body: 'Pass the phone across the table. Clocks, draw offers and the full move history are built in.',
  },
  {
    key: 'improve',
    icon: 'puzzle',
    title: 'Get better every day',
    body: 'Solve rated puzzles from real games and review your own games with engine analysis.',
  },
];

export default function OnboardingScreen() {
  const { width, height } = useWindowDimensions();
  const compact = height < 560;
  const completeOnboarding = useSettingsStore((s) => s.completeOnboarding);
  const listRef = useRef<FlatList<Slide>>(null);
  const [index, setIndex] = useState(0);
  const { colors } = useTheme();
  const isLast = index === onboardingSlides.length - 1;

  const finish = useCallback(() => {
    completeOnboarding();
    router.replace('/');
  }, [completeOnboarding]);

  const next = useCallback(() => {
    if (isLast) {
      finish();
      return;
    }
    const target = index + 1;
    listRef.current?.scrollToIndex({ index: target, animated: true });
    setIndex(target);
  }, [finish, index, isLast]);

  const onMomentumEnd = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      setIndex(Math.round(e.nativeEvent.contentOffset.x / width));
    },
    [width],
  );

  return (
    <Screen testID="onboarding-screen" contentStyle={styles.noPad}>
      <View style={styles.skipRow}>
        {!isLast ? (
          <AppButton label="Skip" variant="ghost" onPress={finish} testID="onboarding-skip" />
        ) : null}
      </View>
      <FlatList
        ref={listRef}
        data={onboardingSlides}
        keyExtractor={(s) => s.key}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={onMomentumEnd}
        getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
        renderItem={({ item }) => (
          <View style={[styles.slide, { width }]}>
            {compact ? null : <Illustration icon={item.icon} />}
            <AppText variant="display" align="center" accessibilityRole="header">
              {item.title}
            </AppText>
            <AppText tone="muted" align="center" style={styles.body}>
              {item.body}
            </AppText>
          </View>
        )}
      />
      <View style={styles.footer}>
        <View
          style={styles.dots}
          accessibilityLabel={`Page ${index + 1} of ${onboardingSlides.length}`}
        >
          {onboardingSlides.map((s, i) => (
            <View
              key={s.key}
              style={[
                styles.dot,
                {
                  backgroundColor: i === index ? colors.primary : colors.border,
                  width: i === index ? 22 : 8,
                },
              ]}
            />
          ))}
        </View>
        <AppButton
          label={isLast ? 'Get started' : 'Next'}
          onPress={next}
          fullWidth
          testID="onboarding-next"
        />
      </View>
    </Screen>
  );
}

function Illustration({ icon }: { icon: IconName }) {
  const { colors, board } = useTheme();
  const size = 168;
  const cell = size / 4;
  return (
    <View style={styles.art} accessible={false}>
      <View style={[styles.board, elevation(2, colors.shadow)]}>
        <Svg width={size} height={size}>
          {Array.from({ length: 16 }, (_, i) => {
            const r = Math.floor(i / 4);
            const c = i % 4;
            return (
              <Rect
                key={i}
                x={c * cell}
                y={r * cell}
                width={cell}
                height={cell}
                fill={(r + c) % 2 === 0 ? board.light : board.dark}
              />
            );
          })}
        </Svg>
      </View>
      <View
        style={[styles.badge, { backgroundColor: colors.primary }, elevation(3, colors.shadow)]}
      >
        <Icon name={icon} size={34} color={colors.onPrimary} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  noPad: { paddingHorizontal: 0, maxWidth: undefined },
  skipRow: {
    height: 56,
    alignItems: 'flex-end',
    justifyContent: 'center',
    paddingHorizontal: spacing.sm,
  },
  slide: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.xxl,
    gap: spacing.md,
  },
  body: { maxWidth: 340 },
  art: {
    width: 220,
    height: 220,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.xl,
  },
  board: { borderRadius: radii.lg, overflow: 'hidden', transform: [{ rotate: '-8deg' }] },
  badge: {
    position: 'absolute',
    right: 8,
    bottom: 12,
    width: 72,
    height: 72,
    borderRadius: radii.xl,
    alignItems: 'center',
    justifyContent: 'center',
  },
  footer: {
    paddingHorizontal: spacing.xl,
    gap: spacing.xl,
    paddingBottom: spacing.md,
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
  },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: spacing.sm },
  dot: { height: 8, borderRadius: 4 },
});
