import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AppState,
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AnalysisProgress } from '@/components/analysis/AnalysisProgress';
import { AnalysisSummary } from '@/components/analysis/AnalysisSummary';
import { ClassificationBadge } from '@/components/analysis/ClassificationBadge';
import { EvalBar } from '@/components/analysis/EvalBar';
import { EvalGraph } from '@/components/analysis/EvalGraph';
import { MoveExplanation } from '@/components/analysis/MoveExplanation';
import { BoardControls, ControlButton } from '@/components/board/BoardControls';
import { ChessBoard } from '@/components/board/ChessBoard';
import { arrowOf, type BoardArrow } from '@/components/board/MoveArrows';
import { AppButton } from '@/components/common/AppButton';
import { AppHeader } from '@/components/common/AppHeader';
import { AppModal } from '@/components/common/AppModal';
import { AppText } from '@/components/common/AppText';
import { EmptyState } from '@/components/common/EmptyState';
import { findAnalysis } from '@/features/analysis/analysisCache';
import { analyseGame, PRESETS, summarise } from '@/features/analysis/analysisService';
import type { DepthPreset, GameAnalysis } from '@/features/analysis/analysisTypes';
import { currentEngineKind } from '@/features/analysis/liveAnalysis';
import { engine } from '@/features/engine/engine';
import { loadSavedGame, type GameDocument } from '@/features/game/gamePersistence';
import { selectDisplayPly } from '@/features/game/gameSelectors';
import type { Color } from '@/lib/chess/types';
import { useTheme } from '@/lib/theme/theme';
import { radii, spacing } from '@/lib/theme/tokens';
import { createGameStore } from '@/store/gameStore';
import { GameStoreProvider, useBoardStore } from '@/store/gameStoreContext';

/**
 * Post-game review (a separate screen from saved-games/[id], which stays a
 * plain read-only viewer). Analysis results live in their own cache; the
 * saved game is never changed.
 */
export default function ReviewScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [doc] = useState<GameDocument | null>(() => (id ? loadSavedGame(id) : null));
  const [store] = useState(() => {
    const s = createGameStore();
    if (doc) {
      s.getState().restore({ ...doc, live: null });
      s.setState({ controllable: [], paused: false, clock: null });
      s.getState().goToMove(0);
    }
    return s;
  });
  const { colors } = useTheme();
  if (!doc) {
    return (
      <SafeAreaView style={[styles.fill, { backgroundColor: colors.background }]}>
        <AppHeader title="Game review" />
        <EmptyState
          icon="analysis"
          title="Game not found"
          message="This game could not be read. It may have been deleted."
          actionLabel="Back"
          onAction={() => router.back()}
        />
      </SafeAreaView>
    );
  }
  return (
    <GameStoreProvider store={store}>
      <Review doc={doc} store={store} />
    </GameStoreProvider>
  );
}

function Review({ doc, store }: { doc: GameDocument; store: ReturnType<typeof createGameStore> }) {
  const { colors } = useTheme();
  const { width, height } = useWindowDimensions();
  const landscape = width > height && width >= 560;
  const r = doc.record;
  const engineKind = currentEngineKind();
  const [analysis, setAnalysis] = useState<GameAnalysis | null>(() =>
    findAnalysis(r.id, engineKind),
  );
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<{
    done: number;
    total: number;
    etaMs: number | null;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [infoOpen, setInfoOpen] = useState(false);
  const cancelRef = useRef<(() => void) | null>(null);
  const ply = useBoardStore(selectDisplayPly);
  const orientation = useBoardStore((s) => s.orientation);

  const start = useCallback(
    (preset: DepthPreset) => {
      cancelRef.current?.();
      setError(null);
      setRunning(true);
      const t0 = Date.now();
      let firstDone: number | null = null;
      engine.init().catch(() => undefined);
      const job = analyseGame(
        { gameId: r.id, initialFen: r.initialFen, uciMoves: r.uciMoves },
        preset,
        {
          engine,
          engineKind: currentEngineKind(),
          onProgress: ({ done, total, analysis: a }) => {
            if (firstDone === null) firstDone = done;
            const fresh = done - firstDone;
            const per = fresh > 0 ? (Date.now() - t0) / fresh : null;
            setProgress({ done, total, etaMs: per === null ? null : per * (total - done) });
            setAnalysis(a);
          },
        },
      );
      cancelRef.current = job.cancel;
      job.promise
        .then((a) => setAnalysis(a))
        .catch((e: unknown) => setError(e instanceof Error ? e.message : 'Analysis failed'))
        .finally(() => {
          if (cancelRef.current === job.cancel) cancelRef.current = null;
          setRunning(false);
          setProgress(null);
        });
    },
    [r.id, r.initialFen, r.uciMoves],
  );

  // Leaving the screen or the app cancels the job; partial results stay cached.
  useFocusEffect(useCallback(() => () => cancelRef.current?.(), []));
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s !== 'active') cancelRef.current?.();
    });
    return () => sub.remove();
  }, []);

  const summary = useMemo(() => (analysis ? summarise(analysis) : null), [analysis]);
  const move = ply > 0 ? (summary?.moves[ply - 1] ?? null) : null;
  const before = ply > 0 ? (analysis?.positions[ply - 1] ?? null) : null;
  const here = analysis?.positions[ply] ?? null;
  const goTo = (p: number) => store.getState().goToMove(p);

  const arrows: BoardArrow[] = [];
  if (move) {
    const played = arrowOf(move.uci, 'played');
    if (played) arrows.push(played);
    if (move.bestUci && move.bestUci !== move.uci) {
      // Best move is drawn on the position before the played move.
      const best = arrowOf(move.bestUci, 'best');
      if (best) arrows.push(best);
    }
  }

  const jumpMistake = (color: Color, dir: 1 | -1) => {
    if (!summary) return;
    const list = summary.moves
      .filter(
        (m) =>
          m &&
          m.color === color &&
          (m.classification === 'mistake' || m.classification === 'blunder'),
      )
      .map((m) => m!.ply);
    const target = dir === 1 ? list.find((p) => p > ply) : [...list].reverse().find((p) => p < ply);
    if (target !== undefined) goTo(target);
  };

  const partial = analysis && !analysis.complete && !running;
  const board = (
    <View style={[styles.boardRow, landscape && styles.boardRowLandscape]}>
      <EvalBar score={here?.score ?? null} orientation={orientation} />
      <ChessBoard style={styles.board} arrows={arrows} />
    </View>
  );

  const panel = (
    <ScrollView contentContainerStyle={styles.panel}>
      <AppText variant="heading">
        {r.players.white} vs {r.players.black} · {r.result ?? '*'}
      </AppText>
      {engineKind === 'fallback' ? (
        <AppText variant="caption" tone="danger" testID="basic-engine-warning">
          Basic engine — results are less accurate
        </AppText>
      ) : null}
      {error ? (
        <AppText variant="caption" tone="danger" testID="review-error">
          {error}
        </AppText>
      ) : null}
      {running && progress ? (
        <AnalysisProgress
          done={progress.done}
          total={progress.total}
          etaMs={progress.etaMs}
          onCancel={() => cancelRef.current?.()}
        />
      ) : null}
      {!analysis && !running ? (
        <View style={styles.row}>
          {(Object.keys(PRESETS) as DepthPreset[]).map((p) => (
            <AppButton
              key={p}
              label={`Analyse (${PRESETS[p].label})`}
              variant={p === 'standard' ? 'primary' : 'secondary'}
              onPress={() => start(p)}
              testID={`analyse-${p}`}
            />
          ))}
        </View>
      ) : null}
      {partial ? (
        <View style={styles.row}>
          <AppText variant="caption" tone="muted" style={styles.flex}>
            Partial analysis ({analysis.positions.filter(Boolean).length} /{' '}
            {analysis.positions.length} positions)
          </AppText>
          <AppButton
            label="Continue"
            variant="secondary"
            onPress={() => start(analysis.preset)}
            testID="analysis-continue"
          />
        </View>
      ) : null}
      {summary ? (
        <>
          <EvalGraph
            series={summary.winSeries}
            moves={summary.moves}
            current={ply}
            onSelect={goTo}
          />
          <MoveExplanation move={move} before={before} after={here} />
        </>
      ) : null}
      <BoardControls />
      {summary ? (
        <View style={styles.row}>
          <ControlButton
            icon="prev"
            label="Previous White mistake"
            onPress={() => jumpMistake('w', -1)}
            testID="prev-mistake-w"
          />
          <AppText variant="caption" tone="muted">
            White mistakes
          </AppText>
          <ControlButton
            icon="next"
            label="Next White mistake"
            onPress={() => jumpMistake('w', 1)}
            testID="next-mistake-w"
          />
          <ControlButton
            icon="prev"
            label="Previous Black mistake"
            onPress={() => jumpMistake('b', -1)}
            testID="prev-mistake-b"
          />
          <AppText variant="caption" tone="muted">
            Black
          </AppText>
          <ControlButton
            icon="next"
            label="Next Black mistake"
            onPress={() => jumpMistake('b', 1)}
            testID="next-mistake-b"
          />
        </View>
      ) : null}
      <View style={[styles.moves, { backgroundColor: colors.surface }]} testID="review-moves">
        {r.sanMoves.map((san, i) => {
          const m = summary?.moves[i] ?? null;
          const selected = ply === i + 1;
          return (
            <Pressable
              key={i}
              onPress={() => goTo(i + 1)}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              accessibilityLabel={`${Math.floor(i / 2) + 1}${i % 2 === 0 ? '.' : '...'} ${san}${m ? `, ${m.classification}` : ''}`}
              testID={`review-move-${i + 1}`}
              style={[styles.move, selected && { backgroundColor: colors.primarySoft }]}
            >
              <AppText variant="caption" tone="muted">
                {i % 2 === 0 ? `${Math.floor(i / 2) + 1}.` : ''}
              </AppText>
              <AppText variant="label">{san}</AppText>
              {m ? <ClassificationBadge classification={m.classification} compact /> : null}
            </Pressable>
          );
        })}
      </View>
      {summary ? (
        <AnalysisSummary
          summary={summary}
          names={{ w: r.players.white, b: r.players.black }}
          onSelectPly={goTo}
        />
      ) : null}
      <View style={styles.row}>
        <AppButton
          label="Analyse this position"
          variant="secondary"
          onPress={() =>
            router.push({ pathname: '/game/analysis', params: { id: r.id, ply: String(ply) } })
          }
          testID="review-open-board"
        />
        {analysis?.complete && analysis.preset !== 'deep' && !running ? (
          <AppButton
            label="Re-analyse deeper"
            variant="secondary"
            onPress={() => start(analysis.preset === 'quick' ? 'standard' : 'deep')}
            testID="analysis-deeper"
          />
        ) : null}
        <AppButton
          label="How ratings work"
          variant="ghost"
          onPress={() => setInfoOpen(true)}
          testID="classification-info"
        />
      </View>
    </ScrollView>
  );

  return (
    <SafeAreaView
      style={[styles.fill, { backgroundColor: colors.background }]}
      testID="review-screen"
    >
      <AppHeader title="Game review" />
      {landscape ? (
        <View style={styles.landscape}>
          {board}
          <View style={styles.fill}>{panel}</View>
        </View>
      ) : (
        <View style={styles.fill}>
          {board}
          {panel}
        </View>
      )}
      <AppModal
        visible={infoOpen}
        title="How classification works"
        onDismiss={() => setInfoOpen(false)}
        actions={[{ label: 'Close', variant: 'primary', onPress: () => setInfoOpen(false) }]}
      >
        <AppText variant="caption">
          Each move is rated by how much winning chance it gave away, using Stockfish at full
          strength and Lichess&apos;s published win-percentage formula. Loss in win %: Best ≤ 0.5
          (or the engine&apos;s move), Excellent &lt; 2, Good &lt; 5, Inaccuracy &lt; 10, Mistake
          &lt; 20, Blunder ≥ 20. Losing a forced mate is at least a Mistake (“Missed mate”);
          allowing a forced mate from a position that was not lost is a Blunder (“Allows mate”); the
          mating move is always Best. Accuracy uses Lichess&apos;s published method. These are not
          Chess.com numbers.
        </AppText>
      </AppModal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  landscape: { flex: 1, flexDirection: 'row', gap: spacing.md, padding: spacing.sm },
  boardRow: {
    flexDirection: 'row',
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    height: '44%',
    maxHeight: 520,
  },
  boardRowLandscape: { height: '100%', maxHeight: undefined, aspectRatio: 1.06 },
  board: { flex: 1 },
  panel: { gap: spacing.sm, padding: spacing.md },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.xs },
  flex: { flex: 1 },
  moves: { flexDirection: 'row', flexWrap: 'wrap', borderRadius: radii.lg, padding: spacing.xs },
  move: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 5,
    paddingVertical: 3,
    borderRadius: radii.sm,
  },
});
