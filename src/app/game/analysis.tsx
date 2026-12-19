import { useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Switch, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { EngineLines } from '@/components/analysis/EngineLines';
import { EvalBar } from '@/components/analysis/EvalBar';
import { VariationTree } from '@/components/analysis/VariationTree';
import { ControlButton } from '@/components/board/BoardControls';
import { ChessBoard } from '@/components/board/ChessBoard';
import { arrowOf, type BoardArrow } from '@/components/board/MoveArrows';
import { AppButton } from '@/components/common/AppButton';
import { AppHeader } from '@/components/common/AppHeader';
import { AppModal } from '@/components/common/AppModal';
import { AppText } from '@/components/common/AppText';
import { ImportSheet } from '@/components/game/ImportSheet';
import { useLiveAnalysis } from '@/features/analysis/liveAnalysis';
import { copyText, shareText } from '@/features/game/exportService';
import { loadSavedGame, saveGameToList } from '@/features/game/gamePersistence';
import { getStatus, replayGame } from '@/features/game/gameService';
import {
  addMove,
  createTree,
  deleteNode,
  lineEnd,
  mainLine,
  movesTo,
  movetext,
  promoteToMainLine,
  setEval,
  treeFromMoves,
  type MoveTree,
} from '@/features/game/moveTree';
import { START_FEN } from '@/lib/chess/types';
import { useTheme } from '@/lib/theme/theme';
import { radii, spacing } from '@/lib/theme/tokens';
import { createGameStore } from '@/store/gameStore';
import { GameStoreProvider, useBoardStore } from '@/store/gameStoreContext';

interface InitialLine {
  fen: string;
  moves: string[];
  ply: number | null;
}

/** Reads ?fen=, ?moves= (UCI, space separated), ?id= (saved game) and ?ply=. */
function initialLine(params: {
  fen?: string;
  moves?: string;
  id?: string;
  ply?: string;
}): InitialLine {
  const ply = params.ply !== undefined && /^\d+$/.test(params.ply) ? Number(params.ply) : null;
  if (params.id) {
    const doc = loadSavedGame(params.id);
    if (doc) return { fen: doc.record.initialFen, moves: doc.record.uciMoves, ply };
  }
  const fen = params.fen && replayGame(params.fen, []) ? params.fen : START_FEN;
  const moves = params.moves ? params.moves.split(/\s+/).filter(Boolean) : [];
  return { fen, moves: replayGame(fen, moves) ? moves : [], ply };
}

function evalTextForPgn(score: { type: 'cp' | 'mate'; value: number }): string {
  return score.type === 'mate' ? `#${score.value}` : (score.value / 100).toFixed(2);
}

export default function AnalysisScreen() {
  const params = useLocalSearchParams<{
    fen?: string;
    moves?: string;
    id?: string;
    ply?: string;
  }>();
  const [store] = useState(() => {
    const s = createGameStore();
    s.getState().newGame({ mode: 'friend', controllable: ['w', 'b'], allowConfirm: false });
    return s;
  });
  const [state, setState] = useState(() => {
    const init = initialLine(params);
    const { tree, lastId } = treeFromMoves(init.fen, init.moves);
    const path = mainLine(tree);
    const current =
      init.ply !== null ? (init.ply === 0 ? tree.rootId : (path[init.ply - 1] ?? lastId)) : lastId;
    return { tree, current };
  });
  return (
    <GameStoreProvider store={store}>
      <AnalysisBoard store={store} tree={state.tree} current={state.current} setState={setState} />
    </GameStoreProvider>
  );
}

type Store = ReturnType<typeof createGameStore>;

function AnalysisBoard({
  store,
  tree,
  current,
  setState,
}: {
  store: Store;
  tree: MoveTree;
  current: string;
  setState: (
    s:
      | { tree: MoveTree; current: string }
      | ((s: { tree: MoveTree; current: string }) => { tree: MoveTree; current: string }),
  ) => void;
}) {
  const { colors } = useTheme();
  const { width, height } = useWindowDimensions();
  const landscape = width > height && width >= 560;
  const [engineOn, setEngineOn] = useState(true);
  const [showArrow, setShowArrow] = useState(true);
  const [importOpen, setImportOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const orientation = useBoardStore((s) => s.orientation);
  const node = tree.nodes[current]!;
  const fen = node.fen;
  const live = useLiveAnalysis(fen, engineOn);
  const best = live.lines[0];

  // Show the current line on the board (no clocks, both colours movable).
  const syncing = useRef(false);
  const rootFen = tree.nodes[tree.rootId]!.fen;
  // A string key: storing an engine eval changes the tree object but not the
  // moves, and must not re-sync the board (that would drop a selection).
  const pathKey = useMemo(() => movesTo(tree, current).join(' '), [tree, current]);
  useEffect(() => {
    syncing.current = true;
    const s = store.getState();
    if (s.core.initialFen !== rootFen) {
      s.newGame({
        mode: 'friend',
        initialFen: rootFen,
        controllable: ['w', 'b'],
        allowConfirm: false,
        orientation: s.orientation,
      });
    }
    store.getState().syncTo({
      initialFen: rootFen,
      uciMoves: pathKey ? pathKey.split(' ') : [],
      claimed: null,
      ended: null,
      remaining: null,
    });
    syncing.current = false;
  }, [store, rootFen, pathKey]);

  // A move made on the board extends the tree (a variation if it differs from the next move).
  useEffect(
    () =>
      store.subscribe((s, prev) => {
        if (syncing.current || s.core.moves.length !== prev.core.moves.length + 1) return;
        const uci = s.core.moves.at(-1)!.uci;
        setState((st) => {
          const res = addMove(st.tree, st.current, uci);
          return res ? { tree: res.tree, current: res.nodeId } : st;
        });
      }),
    [store, setState],
  );

  // Remember the engine's eval for PGN export once it is reasonably deep.
  useEffect(() => {
    if (!best || best.depth < 10 || current === tree.rootId) return;
    const text = evalTextForPgn(best.score);
    setState((st) => {
      const next = setEval(st.tree, st.current, text);
      return next === st.tree ? st : { ...st, tree: next };
    });
  }, [best, current, tree.rootId, setState]);

  const select = (id: string) => setState((st) => ({ ...st, current: id }));
  const playUci = (uci: string) =>
    setState((st) => {
      const res = addMove(st.tree, st.current, uci);
      return res ? { tree: res.tree, current: res.nodeId } : st;
    });

  const status = getStatus(store.getState().core);
  const arrows: BoardArrow[] = [];
  if (showArrow && best) {
    const a = arrowOf(best.pv[0], 'best');
    if (a) arrows.push(a);
  }

  const pgn = () =>
    `[Event "Analysis"]\n[Site "Chess Master (Android)"]\n[Result "*"]\n${
      rootFen !== START_FEN ? `[SetUp "1"]\n[FEN "${rootFen}"]\n` : ''
    }\n${movetext(tree)} *\n`;

  const saveAsNewGame = () => {
    const ids = mainLine(tree);
    if (ids.length === 0) {
      setMessage('Play some moves first');
      return;
    }
    const temp = createGameStore();
    temp.getState().newGame({
      mode: 'friend',
      initialFen: rootFen,
      source: 'analysis',
      players: { white: 'White', black: 'Black' },
    });
    temp.getState().syncTo({
      initialFen: rootFen,
      uciMoves: ids.map((id) => tree.nodes[id]!.uci!),
      claimed: null,
      ended: null,
      remaining: null,
    });
    saveGameToList(temp.getState().snapshot());
    setMessage('Saved as a new game in Saved Games');
  };

  const boardView = (
    <View style={[styles.boardRow, landscape && styles.boardRowLandscape]}>
      <EvalBar score={best?.score ?? null} orientation={orientation} />
      <ChessBoard style={styles.board} arrows={arrows} />
    </View>
  );

  const panel = (
    <ScrollView contentContainerStyle={styles.panel}>
      {live.engineKind === 'fallback' ? (
        <AppText variant="caption" tone="danger" testID="basic-engine-warning">
          Basic engine — results are less accurate
        </AppText>
      ) : null}
      {status.isOver ? (
        <AppText variant="label" testID="analysis-status">
          {status.reason}
        </AppText>
      ) : null}
      <View style={styles.nav}>
        <ControlButton
          icon="first"
          label="Start position"
          onPress={() => select(tree.rootId)}
          disabled={current === tree.rootId}
          testID="an-first"
        />
        <ControlButton
          icon="prev"
          label="Previous move"
          onPress={() => node.parent && select(node.parent)}
          disabled={!node.parent}
          testID="an-prev"
        />
        <ControlButton
          icon="next"
          label="Next move"
          onPress={() => node.children[0] && select(node.children[0])}
          disabled={node.children.length === 0}
          testID="an-next"
        />
        <ControlButton
          icon="last"
          label="End of line"
          onPress={() => select(lineEnd(tree, current))}
          disabled={node.children.length === 0}
          testID="an-last"
        />
        <ControlButton
          icon="flip"
          label="Flip board"
          onPress={() => store.getState().flipBoard()}
          testID="an-flip"
        />
      </View>
      <View style={[styles.card, { backgroundColor: colors.surface }]}>
        <View style={styles.switchRow}>
          <AppText variant="label" style={styles.flex}>
            Engine{live.depth > 0 ? ` · depth ${live.depth}` : ''}
          </AppText>
          <AppText variant="caption" tone="muted">
            Arrow
          </AppText>
          <Switch
            value={showArrow}
            onValueChange={setShowArrow}
            accessibilityLabel="Show best move arrow"
            testID="an-arrow"
          />
          <Switch
            value={engineOn}
            onValueChange={setEngineOn}
            accessibilityLabel="Engine analysis"
            testID="an-engine"
          />
        </View>
        {live.error ? (
          <AppText variant="caption" tone="danger">
            {live.error}
          </AppText>
        ) : null}
        {engineOn ? <EngineLines fen={fen} lines={live.lines} onPlay={playUci} /> : null}
      </View>
      <View style={[styles.card, { backgroundColor: colors.surface }]}>
        <VariationTree tree={tree} currentId={current} onSelect={select} />
        {node.parent ? (
          <View style={styles.row}>
            <AppButton
              label="Promote line"
              variant="ghost"
              onPress={() =>
                setState((st) => ({ ...st, tree: promoteToMainLine(st.tree, st.current) }))
              }
              testID="an-promote"
            />
            <AppButton
              label="Delete from here"
              variant="ghost"
              onPress={() =>
                setState((st) => {
                  const parent = st.tree.nodes[st.current]!.parent!;
                  return { tree: deleteNode(st.tree, st.current), current: parent };
                })
              }
              testID="an-delete"
            />
          </View>
        ) : null}
      </View>
      {message ? (
        <AppText variant="caption" tone="primary" testID="an-message">
          {message}
        </AppText>
      ) : null}
      <View style={styles.row}>
        <AppButton
          label="Reset"
          variant="secondary"
          onPress={() => setState({ tree: createTree(START_FEN), current: 'n0' })}
          testID="an-reset"
        />
        <AppButton
          label="Import"
          variant="secondary"
          onPress={() => setImportOpen(true)}
          testID="an-import"
        />
        <AppButton
          label="Export"
          variant="secondary"
          onPress={() => setExportOpen(true)}
          testID="an-export"
        />
        <AppButton
          label="Save as new game"
          variant="secondary"
          onPress={saveAsNewGame}
          testID="an-save"
        />
      </View>
    </ScrollView>
  );

  return (
    <SafeAreaView
      style={[styles.fill, { backgroundColor: colors.background }]}
      testID="analysis-screen"
    >
      <AppHeader title="Analysis" />
      {landscape ? (
        <View style={styles.landscape}>
          {boardView}
          <View style={styles.fill}>{panel}</View>
        </View>
      ) : (
        <View style={styles.fill}>
          {boardView}
          {panel}
        </View>
      )}
      <ImportSheet
        visible={importOpen}
        onClose={() => setImportOpen(false)}
        onImportFen={(f) => {
          setImportOpen(false);
          setState({ tree: createTree(f), current: 'n0' });
        }}
        onImportGames={(games) => {
          setImportOpen(false);
          const g = games[0];
          if (!g) return;
          const { tree: t, lastId } = treeFromMoves(g.initialFen, g.uciMoves);
          setState({ tree: t, current: lastId });
        }}
      />
      <AppModal
        visible={exportOpen}
        title="Export"
        onDismiss={() => setExportOpen(false)}
        testID="an-export-sheet"
        actions={[
          {
            label: 'Copy FEN',
            variant: 'secondary',
            onPress: () => {
              void copyText(fen);
              setExportOpen(false);
              setMessage('FEN copied');
            },
            testID: 'an-copy-fen',
          },
          {
            label: 'Copy PGN',
            variant: 'secondary',
            onPress: () => {
              void copyText(pgn());
              setExportOpen(false);
              setMessage('PGN with variations copied');
            },
            testID: 'an-copy-pgn',
          },
          {
            label: 'Share PGN',
            variant: 'primary',
            onPress: () => {
              setExportOpen(false);
              void shareText(pgn(), 'Chess analysis (PGN)');
            },
            testID: 'an-share-pgn',
          },
          { label: 'Close', variant: 'ghost', onPress: () => setExportOpen(false) },
        ]}
      >
        <AppText variant="caption" tone="muted" selectable>
          {fen}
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
    height: '48%',
    maxHeight: 520,
  },
  boardRowLandscape: { height: '100%', maxHeight: undefined, aspectRatio: 1.06 },
  board: { flex: 1 },
  panel: { gap: spacing.sm, padding: spacing.md },
  nav: { flexDirection: 'row', justifyContent: 'space-around' },
  card: { borderRadius: radii.lg, padding: spacing.sm, gap: spacing.xs },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  flex: { flex: 1 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
});
