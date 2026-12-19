import { StyleSheet, View } from 'react-native';

import { AppHeader } from '@/components/common/AppHeader';
import { AppText } from '@/components/common/AppText';
import { EmptyState } from '@/components/common/EmptyState';
import { Screen } from '@/components/common/Screen';
import { SettingsSection } from '@/components/common/SettingsSection';
import { useTheme } from '@/lib/theme/theme';
import { spacing } from '@/lib/theme/tokens';
import { gamesPlayed, useStatsStore, winRate, type ResultTally } from '@/store/statsStore';

export default function StatsScreen() {
  const stats = useStatsStore();
  const played = stats.gamesCounted;
  const averageMoves = played === 0 ? null : Math.round(stats.totalMoves / played);
  const levels = Object.keys(stats.byLevel)
    .map(Number)
    .sort((a, b) => a - b);
  const attempts = stats.puzzlesSolved + stats.puzzlesFailed;

  return (
    <Screen scroll header={<AppHeader title="Statistics" />} testID="stats-screen">
      <View style={styles.hero} accessible accessibilityLabel={`Local rating ${stats.rating}`}>
        <AppText variant="overline" tone="muted">
          LOCAL RATING
        </AppText>
        <AppText variant="display" testID="stats-rating">
          {stats.rating}
        </AppText>
        <AppText variant="caption" tone="muted" align="center">
          Calculated on this device from your results against the computer and on Wi-Fi. Not a FIDE
          or online rating.{stats.ratedGames > 0 ? ` Best: ${stats.bestRating}.` : ''}
        </AppText>
      </View>

      {played === 0 ? (
        <EmptyState
          icon="stats"
          title="No games yet"
          message="Finished games are counted here automatically."
        />
      ) : (
        <>
          <SettingsSection title="Your games">
            <TallyRows tally={stats.totals} testID="stats-totals" />
            <Row
              label="Average moves per game"
              value={averageMoves === null ? '—' : String(averageMoves)}
              last
            />
          </SettingsSection>
          <SettingsSection title="Against the computer">
            <TallyRows tally={stats.vsComputer} last={levels.length === 0} />
            {levels.map((l, i) => {
              const t = stats.byLevel[String(l)]!;
              return (
                <Row
                  key={l}
                  label={`Level ${l}`}
                  value={`${t.wins} W · ${t.draws} D · ${t.losses} L`}
                  last={i === levels.length - 1}
                />
              );
            })}
          </SettingsSection>
          <SettingsSection title="On Wi-Fi">
            <TallyRows tally={stats.lan} last />
          </SettingsSection>
          <SettingsSection title="Pass and play">
            <Row label="Games" value={String(gamesPlayed(stats.passAndPlay))} />
            <Row label="White won" value={String(stats.passAndPlay.wins)} />
            <Row label="Black won" value={String(stats.passAndPlay.losses)} />
            <Row label="Draws" value={String(stats.passAndPlay.draws)} last />
          </SettingsSection>
        </>
      )}

      <SettingsSection title="Puzzles">
        <Row label="Solved" value={String(stats.puzzlesSolved)} />
        <Row
          label="Success rate"
          value={attempts === 0 ? '—' : `${Math.round((stats.puzzlesSolved / attempts) * 100)}%`}
        />
        <Row label="Current streak" value={String(stats.puzzleStreak)} />
        <Row label="Best streak" value={String(stats.bestPuzzleStreak)} last />
      </SettingsSection>
    </Screen>
  );
}

function TallyRows({
  tally,
  last = false,
  testID,
}: {
  tally: ResultTally;
  last?: boolean;
  testID?: string;
}) {
  const rate = winRate(tally);
  return (
    <>
      <Row label="Games" value={String(gamesPlayed(tally))} testID={testID} />
      <Row label="Wins" value={String(tally.wins)} />
      <Row label="Draws" value={String(tally.draws)} />
      <Row label="Losses" value={String(tally.losses)} />
      <Row label="Win rate" value={rate === null ? '—' : `${rate}%`} last={last} />
    </>
  );
}

function Row({
  label,
  value,
  last = false,
  testID,
}: {
  label: string;
  value: string;
  last?: boolean;
  testID?: string;
}) {
  const { colors } = useTheme();
  return (
    <View
      accessible
      accessibilityLabel={`${label}: ${value}`}
      testID={testID}
      style={[
        styles.row,
        !last && { borderBottomColor: colors.border, borderBottomWidth: StyleSheet.hairlineWidth },
      ]}
    >
      <AppText>{label}</AppText>
      <AppText variant="heading">{value}</AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  hero: { alignItems: 'center', paddingVertical: spacing.xl, gap: spacing.xs },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    minHeight: 48,
  },
});
