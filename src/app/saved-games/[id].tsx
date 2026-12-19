import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BoardControls } from '@/components/board/BoardControls';
import { ChessBoard } from '@/components/board/ChessBoard';
import { AppButton } from '@/components/common/AppButton';
import { AppHeader } from '@/components/common/AppHeader';
import { AppModal } from '@/components/common/AppModal';
import { AppText } from '@/components/common/AppText';
import { EmptyState } from '@/components/common/EmptyState';
import { ExportSheet } from '@/components/game/ExportSheet';
import { MoveHistory } from '@/components/game/MoveHistory';
import { loadSavedGame, type GameDocument } from '@/features/game/gamePersistence';
import { getFen } from '@/features/game/gameService';
import { selectDisplayPly } from '@/features/game/gameSelectors';
import { toMovePairs } from '@/features/game/moveHistory';
import { useTheme } from '@/lib/theme/theme';
import { radii, spacing } from '@/lib/theme/tokens';
import { useGameStore } from '@/store/gameStore';

/** Loads a saved game into the board store, read-only. */
function openForReview(doc: GameDocument): boolean {
  const ok = useGameStore.getState().restore({ ...doc, live: doc.live ? { ...doc.live } : null });
  if (!ok) return false;
  useGameStore.setState({ controllable: [], paused: false, clock: null });
  const total = useGameStore.getState().core.moves.length;
  useGameStore.getState().goToMove(total);
  return true;
}

export default function SavedGameReview() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [doc] = useState<GameDocument | null>(() => {
    const loaded = id ? loadSavedGame(id) : null;
    return loaded && openForReview(loaded) ? loaded : null;
  });
  const { colors } = useTheme();
  const { width, height } = useWindowDimensions();
  const landscape = width > height && width >= 560;
  const core = useGameStore((s) => s.core);
  const ply = useGameStore(selectDisplayPly);
  const rows = useMemo(() => toMovePairs(core.moves, core.initialFen), [core]);
  const [exporting, setExporting] = useState(false);
  const [choosing, setChoosing] = useState(false);

  if (!doc) {
    return (
      <SafeAreaView style={[styles.fill, { backgroundColor: colors.background }]}>
        <AppHeader title="Saved game" />
        <EmptyState
          icon="saved"
          title="Game not found"
          message="This game could not be read. It may have been deleted."
          actionLabel="Back to Saved Games"
          onAction={() => router.back()}
        />
      </SafeAreaView>
    );
  }

  const r = doc.record;
  const fenHere = getFen(core, ply);
  const banner = (
    <View
      style={[styles.banner, { backgroundColor: colors.primarySoft, borderColor: colors.primary }]}
      testID="review-banner"
    >
      <AppText variant="heading">
        {r.players.white} vs {r.players.black}
      </AppText>
      <AppText testID="review-result">
        {r.result ?? '*'} · {doc.abandoned ? 'Abandoned' : (r.reason ?? 'Unfinished')}
      </AppText>
      <AppText variant="caption" tone="muted">
        {new Date(r.startedAt).toLocaleString()} · {r.timeControl.label}
        {doc.source === 'imported' ? ' · Imported' : ''}
      </AppText>
    </View>
  );
  const actions = (
    <View style={styles.actions}>
      <AppButton
        label="Export"
        variant="secondary"
        icon="share"
        onPress={() => setExporting(true)}
        testID="review-export"
        style={styles.flex}
      />
      <AppButton
        label="Analyze"
        variant="secondary"
        icon="analysis"
        onPress={() =>
          router.push({ pathname: '/game/review/[id]', params: { id: doc.record.id } })
        }
        testID="review-analyze"
        style={styles.flex}
      />
      <AppButton
        label="Play from here"
        variant="secondary"
        onPress={() => setChoosing(true)}
        testID="review-play-from"
        style={styles.flex}
      />
    </View>
  );
  const goToMove = (p: number) => useGameStore.getState().goToMove(p);

  return (
    <SafeAreaView
      style={[styles.fill, { backgroundColor: colors.background }]}
      testID="saved-review"
    >
      {landscape ? (
        <View style={styles.landscape}>
          <ChessBoard style={styles.landscapeBoard} />
          <View style={styles.panel}>
            <AppHeader title="Review" />
            {banner}
            <View style={styles.fill}>
              <MoveHistory rows={rows} currentPly={ply} onSelect={goToMove} variant="list" />
            </View>
            <BoardControls />
            {actions}
          </View>
        </View>
      ) : (
        <View style={styles.portrait}>
          <AppHeader title="Review" />
          {banner}
          <ChessBoard style={styles.portraitBoard} />
          <BoardControls />
          <MoveHistory rows={rows} currentPly={ply} onSelect={goToMove} variant="strip" />
          {actions}
        </View>
      )}
      <ExportSheet
        visible={exporting}
        doc={doc}
        fen={fenHere}
        onClose={() => setExporting(false)}
      />
      <AppModal
        visible={choosing}
        title="Play from this position"
        message="Start a new game from the position on the board."
        onDismiss={() => setChoosing(false)}
        testID="play-from-dialog"
        actions={[
          {
            label: 'vs Friend',
            variant: 'secondary',
            testID: 'play-from-friend',
            onPress: () => {
              setChoosing(false);
              router.push({ pathname: '/game/friend', params: { fen: fenHere } });
            },
          },
          {
            label: 'vs Computer',
            variant: 'primary',
            testID: 'play-from-computer',
            onPress: () => {
              setChoosing(false);
              router.push({ pathname: '/game/computer', params: { fen: fenHere } });
            },
          },
        ]}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  portrait: {
    flex: 1,
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.sm,
    width: '100%',
    maxWidth: 720,
    alignSelf: 'center',
  },
  portraitBoard: { flex: 1, alignSelf: 'stretch', minHeight: 200 },
  landscape: { flex: 1, flexDirection: 'row', gap: spacing.md, padding: spacing.sm },
  landscapeBoard: { height: '100%', aspectRatio: 1 },
  panel: { flex: 1, gap: spacing.sm, maxWidth: 480 },
  banner: {
    gap: 2,
    padding: spacing.md,
    borderRadius: radii.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  actions: { flexDirection: 'row', gap: spacing.sm },
  flex: { flex: 1 },
});
