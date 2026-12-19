import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppButton } from '@/components/common/AppButton';
import { AppHeader } from '@/components/common/AppHeader';
import { AppText } from '@/components/common/AppText';
import { Icon } from '@/components/common/Icon';
import { Screen } from '@/components/common/Screen';
import { SettingsSection } from '@/components/common/SettingsSection';
import {
  dailyPuzzle,
  dateKey,
  nextPuzzle,
  PUZZLES,
  puzzleById,
} from '@/features/puzzles/puzzleService';
import { THEME_LABELS } from '@/features/puzzles/puzzleTypes';
import { useTheme } from '@/lib/theme/theme';
import { radii, spacing } from '@/lib/theme/tokens';
import { usePuzzleStore } from '@/store/puzzleStore';
import { useStatsStore } from '@/store/statsStore';

const HISTORY_SHOWN = 30;

export default function PuzzlesScreen() {
  const { colors } = useTheme();
  const rating = usePuzzleStore((s) => s.rating);
  const history = usePuzzleStore((s) => s.history);
  const dailySolvedOn = usePuzzleStore((s) => s.dailySolvedOn);
  const streak = useStatsStore((s) => s.puzzleStreak);
  const best = useStatsStore((s) => s.bestPuzzleStreak);
  const solved = useStatsStore((s) => s.puzzlesSolved);
  const [today] = useState(() => dateKey());
  const daily = dailyPuzzle(today);
  const dailyDone = dailySolvedOn === today;
  const tried = new Set(history.map((h) => h.id));

  const start = () => {
    const next = nextPuzzle(
      rating,
      history.map((h) => h.id),
      Date.now(),
    );
    router.push({ pathname: '/puzzles/[id]', params: { id: next.id } });
  };

  return (
    <Screen scroll header={<AppHeader title="Puzzles" />} testID="puzzles-screen">
      <View style={styles.hero}>
        <View style={styles.stat}>
          <AppText variant="display" testID="puzzles-rating">
            {rating}
          </AppText>
          <AppText variant="caption" tone="muted">
            Puzzle rating
          </AppText>
        </View>
        <View style={styles.stat}>
          <AppText variant="display" testID="puzzles-streak">
            {streak}
          </AppText>
          <AppText variant="caption" tone="muted">
            Streak (best {best})
          </AppText>
        </View>
      </View>

      <AppButton
        label="Solve puzzles"
        icon="puzzle"
        onPress={start}
        fullWidth
        testID="puzzles-start"
      />

      <Pressable
        onPress={() => router.push({ pathname: '/puzzles/[id]', params: { id: 'daily' } })}
        accessibilityRole="button"
        accessibilityLabel={`Daily puzzle, rated ${daily.rating}${dailyDone ? ', solved today' : ''}`}
        testID="puzzles-daily"
        style={({ pressed }) => [
          styles.daily,
          {
            backgroundColor: pressed ? colors.surfaceAlt : colors.surface,
            borderColor: colors.border,
          },
        ]}
      >
        <Icon name={dailyDone ? 'check' : 'trophy'} size={28} color={colors.primary} />
        <View style={styles.fill}>
          <AppText variant="heading">Daily puzzle</AppText>
          <AppText variant="caption" tone="muted">
            {dailyDone
              ? 'Solved today — come back tomorrow'
              : `Rated ${daily.rating} · ${daily.nbMoves} move${daily.nbMoves > 1 ? 's' : ''}`}
          </AppText>
        </View>
        <Icon name="chevron-right" size={20} color={colors.textMuted} />
      </Pressable>

      <AppText variant="caption" tone="muted" align="center">
        {PUZZLES.length} bundled puzzles · {tried.size} tried · {solved} solved
      </AppText>

      <SettingsSection title="History">
        {history.length === 0 ? (
          <AppText tone="muted" style={styles.empty}>
            Puzzles you try appear here.
          </AppText>
        ) : (
          [...history]
            .reverse()
            .slice(0, HISTORY_SHOWN)
            .map((h, i) => {
              const p = puzzleById(h.id);
              const delta = h.ratingAfter - h.ratingBefore;
              return (
                <Pressable
                  key={`${h.id}-${h.at}`}
                  onPress={() => router.push({ pathname: '/puzzles/[id]', params: { id: h.id } })}
                  accessibilityRole="button"
                  accessibilityLabel={`Puzzle ${h.id}, ${h.solved && !h.assisted ? 'solved' : 'failed'}, rating ${delta >= 0 ? 'plus' : 'minus'} ${Math.abs(delta)}`}
                  testID={`puzzle-history-${i}`}
                  style={[
                    styles.historyRow,
                    {
                      borderBottomColor: colors.border,
                      borderBottomWidth: StyleSheet.hairlineWidth,
                    },
                  ]}
                >
                  <Icon
                    name={h.solved && !h.assisted ? 'check' : 'close'}
                    size={18}
                    color={h.solved && !h.assisted ? colors.success : colors.danger}
                  />
                  <View style={styles.fill}>
                    <AppText variant="label">
                      {h.id} · {p ? p.rating : '?'}
                    </AppText>
                    <AppText variant="caption" tone="muted" numberOfLines={1}>
                      {p ? p.themes.map((t) => THEME_LABELS[t] ?? t).join(', ') : ''}
                      {h.assisted ? ' · hint used' : ''}
                    </AppText>
                  </View>
                  <AppText variant="label" tone={delta >= 0 ? 'primary' : 'danger'}>
                    {delta >= 0 ? '+' : ''}
                    {delta}
                  </AppText>
                </Pressable>
              );
            })
        )}
      </SettingsSection>

      <AppText variant="caption" tone="muted" align="center" style={styles.note}>
        Puzzles are generated on our side from Stockfish self-play games and verified by Stockfish
        and chess.js. Difficulty ratings are estimates. Works fully offline.
      </AppText>
    </Screen>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  hero: { flexDirection: 'row', paddingVertical: spacing.lg },
  stat: { flex: 1, alignItems: 'center' },
  daily: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radii.lg,
    borderWidth: StyleSheet.hairlineWidth,
    marginVertical: spacing.md,
  },
  empty: { padding: spacing.lg },
  historyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    minHeight: 56,
  },
  note: { marginTop: spacing.lg },
});
