import { memo, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/common/AppText';
import { Icon } from '@/components/common/Icon';
import {
  formatClock,
  lowTimeThreshold,
  spokenClock,
  timeLeft,
} from '@/features/clock/clockService';
import type { ClockState } from '@/features/clock/clockTypes';
import { COLOR_NAMES, type Color } from '@/lib/chess/types';
import { monotonicNow } from '@/lib/time/monotonic';
import { useTheme } from '@/lib/theme/theme';
import { radii, spacing } from '@/lib/theme/tokens';
import { useGameStore } from '@/store/gameStore';

interface ChessClockViewProps {
  color: Color;
  ms: number;
  active: boolean;
  low: boolean;
}

/** Pure clock face (tested directly). Active state uses a border, an icon and weight, not colour alone. */
export function ChessClockView({ color, ms, active, low }: ChessClockViewProps) {
  const { colors } = useTheme();
  const bg = low ? colors.dangerSoft : active ? colors.text : colors.surfaceAlt;
  const fg = low ? colors.danger : active ? colors.background : colors.textMuted;
  return (
    <View
      testID={`clock-${color}`}
      accessible
      accessibilityRole="timer"
      accessibilityLabel={`${COLOR_NAMES[color]}, ${spokenClock(ms)} remaining${active ? ', running' : ''}${low ? ', low time' : ''}`}
      style={[
        styles.clock,
        {
          backgroundColor: bg,
          borderColor: low ? colors.danger : active ? colors.text : colors.border,
          borderWidth: active ? 2 : StyleSheet.hairlineWidth,
        },
      ]}
    >
      {active ? <Icon name="clock" size={14} color={fg} /> : null}
      <AppText
        variant="label"
        style={[styles.time, { color: fg, fontWeight: active ? '700' : '500' }]}
        testID={`clock-${color}-time`}
      >
        {formatClock(ms)}
      </AppText>
    </View>
  );
}

/** Live clock for one side. Only this component re-renders on ticks, never the board. */
function ChessClockComponent({ color }: { color: Color }) {
  const clock = useGameStore((s) => s.clock);
  const [now, setNow] = useState(monotonicNow);
  const running = clock?.status === 'running' && clock.active === color;

  useEffect(() => {
    if (!running || !clock) return;
    let timer: ReturnType<typeof setTimeout>;
    const tick = () => {
      const t = monotonicNow();
      setNow(t);
      const left = timeLeft(clock, color, t);
      timer = setTimeout(tick, left < 20_000 ? 100 : 250);
    };
    timer = setTimeout(tick, 0);
    return () => clearTimeout(timer);
  }, [running, clock, color]);

  // Before the first tick `now` may predate the turn start; never show more than remaining.
  const ms = clock ? timeLeft(clock, color, Math.max(now, clock.turnStartedAt ?? 0)) : 0;
  const low =
    clock !== null && clock.status !== 'notStarted' && ms <= lowTimeThreshold(clock.initialMs);

  useEffect(() => {
    if (low) useGameStore.getState().markLowTime(color);
  }, [low, color]);

  if (!clock) return null;
  return <ChessClockView color={color} ms={ms} active={running} low={low} />;
}

export const ChessClock = memo(ChessClockComponent);

/** Ends the game exactly when the running side reaches zero, independent of rendering. */
export function useFlagTimer(clock: ClockState | null) {
  useEffect(() => {
    if (!clock || clock.status !== 'running') return;
    const left = timeLeft(clock, clock.active, monotonicNow());
    const timer = setTimeout(() => {
      useGameStore.getState().checkTime();
    }, left + 1);
    return () => clearTimeout(timer);
  }, [clock]);
}

const styles = StyleSheet.create({
  clock: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minWidth: 76,
    justifyContent: 'center',
    paddingHorizontal: spacing.sm,
    paddingVertical: 6,
    borderRadius: radii.sm,
  },
  time: { fontVariant: ['tabular-nums'], fontSize: 18 },
});
