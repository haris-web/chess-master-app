import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ChessBoard } from '@/components/board/ChessBoard';
import { arrowOf, type BoardArrow } from '@/components/board/MoveArrows';
import { AppButton } from '@/components/common/AppButton';
import { AppHeader } from '@/components/common/AppHeader';
import { AppText } from '@/components/common/AppText';
import { EmptyState } from '@/components/common/EmptyState';
import { feedback } from '@/features/feedback/feedback';
import {
  checkMove,
  dailyPuzzle,
  dateKey,
  nextPuzzle,
  puzzleById,
} from '@/features/puzzles/puzzleService';
import { THEME_LABELS, type Puzzle } from '@/features/puzzles/puzzleTypes';
import { fenAfter } from '@/features/puzzles/puzzleValidator';
import { positionInfo } from '@/lib/chess/chessAdapter';
import { useTheme } from '@/lib/theme/theme';
import { radii, spacing } from '@/lib/theme/tokens';
import { createGameStore } from '@/store/gameStore';
import { GameStoreProvider } from '@/store/gameStoreContext';
import { usePuzzleStore } from '@/store/puzzleStore';
import { useStatsStore } from '@/store/statsStore';

export const OPPONENT_DELAY_MS = 450;
export const WRONG_RESET_MS = 800;
export const SOLUTION_STEP_MS = 700;

type Phase = 'solving' | 'opponent' | 'wrong' | 'solved' | 'showing';

export default function PuzzleScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const puzzle = id === 'daily' ? dailyPuzzle() : id ? puzzleById(id) : null;
  const { colors } = useTheme();
  if (!puzzle) {
    return (
      <SafeAreaView style={[styles.fill, { backgroundColor: colors.background }]}>
        <AppHeader title="Puzzle" />
        <EmptyState
          icon="puzzle"
          title="Puzzle not found"
          message="This puzzle is not in the bundled set."
          actionLabel="Back"
          onAction={() => router.back()}
        />
      </SafeAreaView>
    );
  }
  return <PuzzleSolver key={puzzle.id} puzzle={puzzle} daily={id === 'daily'} />;
}

function PuzzleSolver({ puzzle, daily }: { puzzle: Puzzle; daily: boolean }) {
  const { colors } = useTheme();
  const { width, height } = useWindowDimensions();
  const landscape = width > height && width >= 560;
  const solver = positionInfo(puzzle.fen).turn;
  const [store] = useState(() => {
    const s = createGameStore();
    s.getState().newGame({
      mode: 'friend',
      initialFen: puzzle.fen,
      controllable: [solver],
      orientation: solver,
      players: { white: 'White', black: 'Black' },
      allowConfirm: false,
    });
    return s;
  });
  const [ply, setPly] = useState(0);
  const [phase, setPhase] = useState<Phase>('solving');
  const [hint, setHint] = useState(false);
  const [recorded, setRecorded] = useState<{ solved: boolean; delta: number } | null>(null);
  const rating = usePuzzleStore((s) => s.rating);
  const streak = useStatsStore((s) => s.puzzleStreak);
  const applying = useRef(false);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const state = useRef({ ply, phase, recorded, hint });
  useLayoutEffect(() => {
    state.current = { ply, phase, recorded, hint };
  });

  const later = (fn: () => void, ms: number) => {
    timers.current.push(setTimeout(fn, ms));
  };
  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  const showLine = (plies: number, movable: boolean) => {
    applying.current = true;
    store.getState().syncTo({
      initialFen: puzzle.fen,
      uciMoves: puzzle.moves.slice(0, plies),
      claimed: null,
      ended: null,
      remaining: null,
    });
    store.setState({ controllable: movable ? [solver] : [] });
    applying.current = false;
  };

  const record = (solved: boolean, assisted: boolean) => {
    if (state.current.recorded) return;
    const a = usePuzzleStore.getState().recordAttempt(puzzle, solved, assisted);
    if (solved && daily) usePuzzleStore.getState().markDailySolved(dateKey());
    setRecorded({ solved: solved && !assisted, delta: a.ratingAfter - a.ratingBefore });
  };

  // Judge each move the solver makes on the board.
  useEffect(
    () =>
      store.subscribe((s, prev) => {
        if (applying.current || s.core.moves.length !== prev.core.moves.length + 1) return;
        const { ply: at, hint: hinted } = state.current;
        const uci = s.core.moves.at(-1)!.uci;
        const fenBefore = fenAfter(puzzle, at);
        const verdict = checkMove(puzzle, at, fenBefore, uci);
        if (verdict.kind === 'wrong') {
          feedback.invalid();
          store.setState({ controllable: [] });
          setPhase('wrong');
          record(false, hinted);
          later(() => {
            showLine(at, true);
            setPhase('solving');
          }, WRONG_RESET_MS);
          return;
        }
        if (verdict.kind === 'solved') {
          store.setState({ controllable: [] });
          setPly(puzzle.moves.length);
          setPhase('solved');
          setHint(false);
          record(true, hinted);
          // A mating solution already plays the game-end sound.
          if (!s.status.isOver) feedback.gameEnd();
          return;
        }
        store.setState({ controllable: [] });
        setPhase('opponent');
        setHint(false);
        later(() => {
          applying.current = true;
          const fen = fenAfter(puzzle, at + 1);
          store.getState().applyEngineMove(verdict.reply!, fen);
          store.setState({ controllable: [solver] });
          applying.current = false;
          setPly(at + 2);
          setPhase('solving');
        }, OPPONENT_DELAY_MS);
      }),
    // Handlers read the latest values through `state`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [store, puzzle],
  );

  const retry = () => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
    setPly(0);
    setHint(false);
    setPhase('solving');
    showLine(0, true);
  };

  const showSolution = () => {
    record(false, true);
    timers.current.forEach(clearTimeout);
    timers.current = [];
    setPhase('showing');
    setHint(false);
    const from = state.current.ply;
    showLine(from, false);
    for (let i = from; i < puzzle.moves.length; i++) {
      later(
        () => {
          showLine(i + 1, false);
          if (i === puzzle.moves.length - 1) {
            setPly(puzzle.moves.length);
            setPhase('solved');
          }
        },
        SOLUTION_STEP_MS * (i - from + 1),
      );
    }
  };

  const goNext = () => {
    const s = usePuzzleStore.getState();
    const next = nextPuzzle(
      s.rating,
      s.history.map((h) => h.id),
      Date.now(),
      puzzle.id,
    );
    router.replace({ pathname: '/puzzles/[id]', params: { id: next.id } });
  };

  const arrows: BoardArrow[] = [];
  if (ply === 0 && phase === 'solving' && !hint) {
    const last = arrowOf(puzzle.lastMove, 'played');
    if (last) arrows.push(last);
  }
  if (hint && phase === 'solving') {
    const a = arrowOf(puzzle.moves[ply], 'best');
    if (a) arrows.push(a);
  }

  const done = phase === 'solved';
  const message =
    phase === 'wrong'
      ? { text: 'Not the move — try again', tone: 'danger' as const }
      : phase === 'opponent'
        ? { text: 'Correct! Keep going…', tone: 'primary' as const }
        : phase === 'showing'
          ? { text: 'Showing the solution', tone: 'muted' as const }
          : done
            ? recorded?.solved
              ? { text: 'Solved! Well done.', tone: 'primary' as const }
              : { text: 'Puzzle complete', tone: 'default' as const }
            : {
                text: `${solver === 'w' ? 'White' : 'Black'} to move — find the best move`,
                tone: 'default' as const,
              };

  const panel = (
    <ScrollView contentContainerStyle={styles.panel}>
      <View style={[styles.card, { backgroundColor: colors.surface }]}>
        <AppText
          variant="heading"
          tone={message.tone}
          testID="puzzle-message"
          accessibilityLiveRegion="polite"
        >
          {message.text}
        </AppText>
        <AppText variant="caption" tone="muted" testID="puzzle-meta">
          {daily ? 'Daily puzzle · ' : ''}Puzzle {puzzle.id} · rated {puzzle.rating} ·{' '}
          {puzzle.themes.map((t) => THEME_LABELS[t] ?? t).join(', ')}
        </AppText>
        <AppText variant="caption" tone="muted" testID="puzzle-rating">
          Your puzzle rating: {rating}
          {recorded ? ` (${recorded.delta >= 0 ? '+' : ''}${recorded.delta})` : ''} · Streak:{' '}
          {streak}
        </AppText>
      </View>
      {done ? (
        <View style={styles.row}>
          <AppButton
            label="Next puzzle"
            onPress={goNext}
            testID="puzzle-next"
            style={styles.flex}
          />
          <AppButton
            label="Retry"
            variant="secondary"
            onPress={retry}
            testID="puzzle-retry"
            style={styles.flex}
          />
        </View>
      ) : (
        <View style={styles.row}>
          <AppButton
            label="Hint"
            icon="bulb"
            variant="secondary"
            disabled={phase !== 'solving' || hint}
            onPress={() => setHint(true)}
            accessibilityHint="Shows the move. The puzzle then does not count as solved."
            testID="puzzle-hint"
            style={styles.flex}
          />
          <AppButton
            label="Solution"
            variant="secondary"
            disabled={phase === 'showing'}
            onPress={showSolution}
            testID="puzzle-solution"
            style={styles.flex}
          />
          <AppButton
            label="Retry"
            variant="ghost"
            onPress={retry}
            testID="puzzle-retry"
            style={styles.flex}
          />
        </View>
      )}
      {done ? (
        <AppButton
          label="Analyze"
          icon="analysis"
          variant="ghost"
          onPress={() =>
            router.push({
              pathname: '/game/analysis',
              params: { fen: puzzle.fen, moves: puzzle.moves.join(' ') },
            })
          }
          testID="puzzle-analyze"
        />
      ) : null}
      <AppText variant="caption" tone="muted">
        Generated in-house from Stockfish self-play and checked by Stockfish; difficulty is
        estimated.
      </AppText>
    </ScrollView>
  );

  return (
    <GameStoreProvider store={store}>
      <SafeAreaView
        style={[styles.fill, { backgroundColor: colors.background }]}
        testID="puzzle-screen"
      >
        <AppHeader title={daily ? 'Daily puzzle' : 'Puzzle'} />
        {landscape ? (
          <View style={styles.landscape}>
            <ChessBoard style={styles.boardLandscape} arrows={arrows} />
            <View style={styles.fill}>{panel}</View>
          </View>
        ) : (
          <View style={styles.fill}>
            <ChessBoard style={styles.board} arrows={arrows} />
            {panel}
          </View>
        )}
      </SafeAreaView>
    </GameStoreProvider>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  landscape: { flex: 1, flexDirection: 'row', gap: spacing.md, padding: spacing.sm },
  board: { height: '55%', maxHeight: 560, marginHorizontal: spacing.md },
  boardLandscape: { height: '100%', aspectRatio: 1 },
  panel: { gap: spacing.sm, padding: spacing.md },
  card: { borderRadius: radii.lg, padding: spacing.md, gap: spacing.xs },
  row: { flexDirection: 'row', gap: spacing.xs },
  flex: { flex: 1 },
});
