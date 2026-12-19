import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { router, usePreventRemove } from 'expo-router';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { AppState, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BoardControls, ControlButton } from '@/components/board/BoardControls';
import { ChessBoard } from '@/components/board/ChessBoard';
import { AppButton } from '@/components/common/AppButton';
import { AppHeader } from '@/components/common/AppHeader';
import { AppModal } from '@/components/common/AppModal';
import { AppText } from '@/components/common/AppText';
import { Icon } from '@/components/common/Icon';
import { ChessClock, useFlagTimer } from '@/components/game/ChessClock';
import { GameHeader } from '@/components/game/GameHeader';
import { GameOverDialog } from '@/components/game/GameOverDialog';
import { MoveHistory } from '@/components/game/MoveHistory';
import { PlayerInfo } from '@/components/game/PlayerInfo';
import { abandonCurrentGame, persistGameNow, useAutoSave } from '@/features/game/autoSave';
import { DRAW_OFFER_COOLDOWN_PLIES } from '@/features/game/drawPolicy';
import { canOfferDraw, defaultResigner, redoPlies, undoPlies } from '@/features/game/gameControls';
import { materialSummary, selectDisplayPly } from '@/features/game/gameSelectors';
import { toMovePairs } from '@/features/game/moveHistory';
import { COLOR_NAMES, opposite, type Color } from '@/lib/chess/types';
import { useTheme } from '@/lib/theme/theme';
import { radii, spacing } from '@/lib/theme/tokens';
import { useGameStore } from '@/store/gameStore';

/** Keep the screen on while a game runs; release after 5 minutes paused or when it ends. */
const PAUSED_KEEP_AWAKE_MS = 5 * 60 * 1000;
const KEEP_AWAKE_TAG = 'chess-game';

export interface LeaveGuard {
  /** Ask before leaving while true. */
  active: boolean;
  title?: string;
  message: string;
  confirmLabel?: string;
  /** Runs after the user confirms, before navigation continues. */
  onConfirm?: () => void;
}

interface GameLayoutProps {
  title: string;
  testID: string;
  /** Line under the header, e.g. "Stockfish · Level 3". */
  subtitle?: ReactNode;
  /** Notice above the board (fallback engine, connection state). */
  banner?: ReactNode;
  /** Right side of a player's bar besides the clock (thinking indicator). */
  playerExtra?: (color: Color) => ReactNode;
  /** Mode-specific buttons placed first in the action row (hint). */
  extraActions?: ReactNode;
  /** Extra content inside the status box (hint text, draw decision). */
  statusExtra?: ReactNode;
  /** Back to the setup sheet. */
  onNewGame: () => void;
  /** Same settings, colours per the rematch rules. */
  onRematch: () => void;
  leaveGuard: LeaveGuard;
  /** Opponent description for the result dialog. */
  opponentLabel: string;
  /** vs Computer: true while the engine searches (undo rules). */
  engineThinking?: boolean;
  /** Called before undo/redo/resign/new game so a running search is discarded. */
  onBeforeChange?: () => void;
  /** Replaces the default draw-offer handling (vs Computer asks the engine). */
  onOfferDraw?: (by: Color) => void;
  /** Hide the draw/undo/redo actions (LAN games handle them over the network). */
  hideTakebacks?: boolean;
  /** Replaces the default resign handling (LAN informs the opponent). */
  onResign?: (color: Color) => void;
  /** Overlays such as connection dialogs. */
  children?: ReactNode;
  /**
   * Wi-Fi games: the pause is decided by the connection, so the overlay shows
   * this text and cannot be tapped to resume, and the Pause button is hidden.
   */
  pauseOverlay?: { title: string; message: string };
}

/** Board screen shared by every game mode: portrait stack or landscape board + panel. */
export function GameLayout({
  title,
  testID,
  subtitle,
  banner,
  playerExtra,
  extraActions,
  statusExtra,
  onNewGame,
  onRematch,
  leaveGuard,
  opponentLabel,
  engineThinking = false,
  onBeforeChange,
  onOfferDraw,
  hideTakebacks = false,
  onResign,
  children,
  pauseOverlay,
}: GameLayoutProps) {
  const { colors } = useTheme();
  const { width, height } = useWindowDimensions();
  const landscape = width > height && width >= 560;

  const core = useGameStore((s) => s.core);
  const status = useGameStore((s) => s.status);
  const players = useGameStore((s) => s.players);
  const orientation = useGameStore((s) => s.orientation);
  const reviewing = useGameStore((s) => s.viewPly !== null);
  const ply = useGameStore(selectDisplayPly);
  const mode = useGameStore((s) => s.mode);
  const humanColor = useGameStore((s) => s.humanColor);
  const clock = useGameStore((s) => s.clock);
  const paused = useGameStore((s) => s.paused);
  const drawOffer = useGameStore((s) => s.drawOffer);
  const redoMoves = useGameStore((s) => s.redoMoves);
  const takebacksUsed = useGameStore((s) => s.takebacksUsed);
  const lastDrawOfferPly = useGameStore((s) => s.lastDrawOfferPly);
  const timeControl = useGameStore((s) => s.timeControl);
  const gameId = useGameStore((s) => s.gameId);
  const pendingConfirm = useGameStore((s) => s.pendingConfirm);

  const rows = useMemo(() => toMovePairs(core.moves, core.initialFen), [core]);
  const material = useMemo(() => materialSummary(core, ply), [core, ply]);

  useFlagTimer(clock);
  useAutoSave();

  // ---- Pause on background; never auto-resume --------------------------
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'background' || state === 'inactive') useGameStore.getState().pause();
    });
    return () => sub.remove();
  }, []);

  // ---- Keep awake --------------------------------------------------------
  const [pausedSince, setPausedSince] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!paused) return;
    const started = Date.now();
    const t = setTimeout(() => {
      setPausedSince(started);
      setNow(Date.now());
    }, PAUSED_KEEP_AWAKE_MS);
    return () => {
      clearTimeout(t);
      setPausedSince(null);
    };
  }, [paused]);
  const pausedLong = paused && pausedSince !== null && now - pausedSince >= PAUSED_KEEP_AWAKE_MS;
  const keepAwake = !status.isOver && !pausedLong;
  useEffect(() => {
    if (!keepAwake) return;
    activateKeepAwakeAsync(KEEP_AWAKE_TAG).catch(() => undefined);
    return () => {
      deactivateKeepAwake(KEEP_AWAKE_TAG).catch(() => undefined);
    };
  }, [keepAwake]);

  // ---- Dialog state ------------------------------------------------------
  const [leaveVisible, setLeaveVisible] = useState(false);
  const [leaveAction, setLeaveAction] = useState<(() => void) | null>(null);
  const [allowLeave, setAllowLeave] = useState(false);
  const [resignVisible, setResignVisible] = useState(false);
  const [newGameVisible, setNewGameVisible] = useState(false);
  const [dismissedGameId, setDismissedGameId] = useState<string | null>(null);
  const gameOverVisible = status.isOver && dismissedGameId !== gameId;

  usePreventRemove(leaveGuard.active && !allowLeave, ({ repeat }) => {
    // Android Back during a timed game: pause first, then ask. A Wi-Fi game
    // keeps running (the opponent's clock is on their phone).
    if (mode !== 'lan') useGameStore.getState().pause();
    setLeaveAction(() => repeat);
    setLeaveVisible(true);
  });

  // ---- Control availability ---------------------------------------------
  const control = { mode, core, status, humanColor, engineThinking, redoMoves };
  const undoN = undoPlies(control);
  const redoN = redoPlies(control);
  const offerer: Color = mode === 'friend' ? status.turn : (humanColor ?? status.turn);
  const drawAllowed =
    !reviewing &&
    !paused &&
    canOfferDraw(offerer, {
      mode,
      status,
      humanColor,
      plyCount: core.moves.length,
      lastOfferPly: lastDrawOfferPly[offerer],
      cooldownPlies: DRAW_OFFER_COOLDOWN_PLIES,
      offerPending: drawOffer !== null,
    });
  const inProgress = !status.isOver;
  const resigner = defaultResigner(control);

  const doUndo = () => {
    onBeforeChange?.();
    const s = useGameStore.getState();
    if (s.viewPly !== null) {
      s.goToLive();
      return;
    }
    s.undo(undoN);
  };
  const doRedo = () => {
    onBeforeChange?.();
    useGameStore.getState().redo(redoN);
  };
  const doResign = (color: Color) => {
    setResignVisible(false);
    onBeforeChange?.();
    if (onResign) onResign(color);
    else useGameStore.getState().resign(color);
  };
  const doOfferDraw = () => {
    if (onOfferDraw) onOfferDraw(offerer);
    else useGameStore.getState().offerDraw(offerer);
  };
  const askNewGame = () => {
    if (inProgress && core.moves.length > 0) {
      if (mode !== 'lan') useGameStore.getState().pause();
      setNewGameVisible(true);
    } else {
      onBeforeChange?.();
      onNewGame();
    }
  };

  const actions = (
    <>
      {extraActions}
      {!hideTakebacks ? (
        <>
          <ControlButton
            icon="undo"
            label={reviewing ? 'Back to live position' : 'Undo move'}
            onPress={doUndo}
            disabled={(undoN === 0 && !reviewing) || paused}
            testID="control-undo"
          />
          <ControlButton
            icon="redo"
            label="Redo move"
            onPress={doRedo}
            disabled={redoN === 0 || paused || reviewing}
            testID="control-redo"
          />
          <ControlButton
            icon="handshake"
            label="Offer a draw"
            onPress={doOfferDraw}
            disabled={!drawAllowed}
            testID="control-draw"
          />
        </>
      ) : null}
      <ControlButton
        icon="flag"
        label="Resign"
        onPress={() => setResignVisible(true)}
        disabled={!inProgress || paused}
        testID="control-resign"
      />
      {clock && !pauseOverlay ? (
        <ControlButton
          icon="pause"
          label="Pause game"
          onPress={() => useGameStore.getState().pause()}
          disabled={!inProgress || paused || clock.status === 'notStarted'}
          testID="control-pause"
        />
      ) : null}
    </>
  );

  const playerBar = (color: Color) => (
    <PlayerInfo
      color={color}
      name={color === 'w' ? players.white : players.black}
      toMove={!status.isOver && status.turn === color}
      captured={color === 'w' ? material.captured.byWhite : material.captured.byBlack}
      advantage={color === 'w' ? material.balance : -material.balance}
      extra={
        <View style={styles.playerExtra}>
          {playerExtra?.(color)}
          <ChessClock color={color} />
        </View>
      }
    />
  );
  const top = playerBar(opposite(orientation));
  const bottom = playerBar(orientation);
  const header = (
    <>
      {subtitle}
      {banner}
      <GameHeader
        status={status}
        players={players}
        reviewing={reviewing}
        onClaimDraw={() => {
          onBeforeChange?.();
          useGameStore.getState().claimDraw();
        }}
        onNewGame={askNewGame}
        extra={
          <>
            {statusExtra}
            {takebacksUsed > 0 ? (
              <AppText variant="caption" tone="muted" testID="takebacks-tag">
                Takebacks used: {takebacksUsed}
              </AppText>
            ) : null}
            {status.isOver && !gameOverVisible ? (
              <AppButton
                label="Show result"
                variant="secondary"
                onPress={() => setDismissedGameId(null)}
                testID="show-result"
              />
            ) : null}
          </>
        }
      />
    </>
  );
  const goToMove = (p: number) => useGameStore.getState().goToMove(p);

  const board = (style: object) => (
    <View style={style}>
      <ChessBoard style={styles.fill} />
      {pendingConfirm ? (
        <View
          style={[
            styles.confirmBar,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
          testID="confirm-move-bar"
        >
          <AppText variant="label" style={styles.fill}>
            Play {pendingConfirm.from}–{pendingConfirm.to}
            {pendingConfirm.promotion ? `=${pendingConfirm.promotion.toUpperCase()}` : ''}?
          </AppText>
          <AppButton
            label="Cancel"
            variant="ghost"
            onPress={() => useGameStore.getState().cancelMove()}
            testID="confirm-move-cancel"
          />
          <AppButton
            label="Confirm"
            onPress={() => useGameStore.getState().confirmMove()}
            testID="confirm-move-ok"
          />
        </View>
      ) : null}
      {paused && pauseOverlay ? (
        <View
          style={[styles.pauseOverlay, { backgroundColor: colors.surface }]}
          accessibilityLabel={`${pauseOverlay.title}. ${pauseOverlay.message}`}
          testID="pause-overlay"
        >
          <Icon name="pause" size={40} color={colors.primary} />
          <AppText variant="heading" align="center">
            {pauseOverlay.title}
          </AppText>
          <AppText tone="muted" align="center">
            {pauseOverlay.message}
          </AppText>
        </View>
      ) : paused ? (
        <Pressable
          style={[styles.pauseOverlay, { backgroundColor: colors.surface }]}
          onPress={() => useGameStore.getState().resume()}
          accessibilityRole="button"
          accessibilityLabel="Game paused. Tap to resume"
          testID="pause-overlay"
        >
          <Icon name="pause" size={40} color={colors.primary} />
          <AppText variant="heading" align="center">
            Game paused
          </AppText>
          <AppText tone="muted" align="center">
            Tap to resume
          </AppText>
        </Pressable>
      ) : null}
    </View>
  );

  const resignActions =
    mode === 'friend'
      ? [
          {
            label: `${COLOR_NAMES[resigner]} resigns`,
            variant: 'danger' as const,
            onPress: () => doResign(resigner),
            testID: 'resign-confirm',
          },
          {
            label: `${COLOR_NAMES[opposite(resigner)]} resigns`,
            variant: 'secondary' as const,
            onPress: () => doResign(opposite(resigner)),
            testID: 'resign-other',
          },
          { label: 'Cancel', variant: 'ghost' as const, onPress: () => setResignVisible(false) },
        ]
      : [
          {
            label: 'Cancel',
            variant: 'secondary' as const,
            onPress: () => setResignVisible(false),
          },
          {
            label: 'Resign',
            variant: 'danger' as const,
            onPress: () => doResign(resigner),
            testID: 'resign-confirm',
          },
        ];

  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: colors.background }]} testID={testID}>
      {landscape ? (
        <View style={styles.landscape}>
          {board(styles.landscapeBoard)}
          <View style={styles.panel}>
            <AppHeader title={title} />
            {header}
            {top}
            <View style={styles.fill}>
              <MoveHistory rows={rows} currentPly={ply} onSelect={goToMove} variant="list" />
            </View>
            {bottom}
            <BoardControls leading={actions} />
          </View>
        </View>
      ) : (
        <View style={styles.portrait}>
          <AppHeader title={title} />
          {header}
          {top}
          {board(styles.portraitBoard)}
          {bottom}
          <BoardControls leading={actions} />
          <MoveHistory rows={rows} currentPly={ply} onSelect={goToMove} variant="strip" />
        </View>
      )}
      {children}

      <GameOverDialog
        visible={gameOverVisible}
        info={{
          status: status.status,
          result: status.result,
          reason: status.reason,
          moveCount: core.moves.length,
          timeControl,
          opponent: opponentLabel,
        }}
        onDismiss={() => setDismissedGameId(gameId)}
        extraActions={[
          {
            label: 'Analyze',
            testID: 'game-over-analyze',
            onPress: () => {
              setDismissedGameId(gameId);
              // The finished game is in Saved Games; the review reads it from there.
              persistGameNow();
              router.push({ pathname: '/game/review/[id]', params: { id: gameId } });
            },
          },
        ]}
        onReview={() => {
          setDismissedGameId(gameId);
          useGameStore.getState().goToMove(Math.max(0, core.moves.length - 1));
        }}
        onRematch={() => {
          setDismissedGameId(gameId);
          onBeforeChange?.();
          onRematch();
        }}
        onHome={() => {
          setDismissedGameId(gameId);
          setAllowLeave(true);
          router.dismissTo('/');
        }}
      />

      <AppModal
        visible={drawOffer !== null && mode === 'friend'}
        title={drawOffer ? `${COLOR_NAMES[drawOffer.by]} offers a draw` : ''}
        message={
          drawOffer
            ? `Hand the device to ${COLOR_NAMES[opposite(drawOffer.by)]}. Accept the draw?`
            : undefined
        }
        testID="draw-offer-dialog"
        actions={[
          {
            label: 'Decline',
            variant: 'secondary',
            onPress: () => useGameStore.getState().declineDraw(),
            testID: 'draw-decline',
          },
          {
            label: 'Accept draw',
            variant: 'primary',
            onPress: () => useGameStore.getState().acceptDraw(),
            testID: 'draw-accept',
          },
        ]}
      />

      <AppModal
        visible={resignVisible}
        title="Resign this game?"
        message={
          mode === 'friend'
            ? 'Choose who resigns. The opponent wins.'
            : 'Your opponent wins. This cannot be undone.'
        }
        onDismiss={() => setResignVisible(false)}
        testID="resign-dialog"
        actions={resignActions}
      />

      <AppModal
        visible={newGameVisible}
        title="Abandon current game?"
        message={mode === 'lan' ? leaveGuard.message : 'The current game will be lost.'}
        onDismiss={() => setNewGameVisible(false)}
        testID="new-game-dialog"
        actions={[
          {
            label: 'Keep playing',
            variant: 'secondary',
            onPress: () => setNewGameVisible(false),
          },
          {
            label: 'New game',
            variant: 'danger',
            testID: 'new-game-confirm',
            onPress: () => {
              setNewGameVisible(false);
              onBeforeChange?.();
              if (mode === 'lan') {
                // Leaving a Wi-Fi game tells the opponent; it never touches the resume slot.
                leaveGuard.onConfirm?.();
                persistGameNow();
                onNewGame();
                return;
              }
              // The unfinished game is kept in Saved Games as abandoned.
              persistGameNow();
              abandonCurrentGame();
              onNewGame();
            },
          },
        ]}
      />

      <AppModal
        visible={leaveVisible}
        title={leaveGuard.title ?? 'Leave this game?'}
        message={leaveGuard.message}
        onDismiss={() => setLeaveVisible(false)}
        testID="leave-dialog"
        actions={[
          { label: 'Continue game', variant: 'secondary', onPress: () => setLeaveVisible(false) },
          {
            label: leaveGuard.confirmLabel ?? 'Leave',
            variant: 'danger',
            testID: 'leave-confirm',
            onPress: () => {
              setLeaveVisible(false);
              setAllowLeave(true);
              leaveGuard.onConfirm?.();
              persistGameNow();
              leaveAction?.();
            },
          },
        ]}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  confirmBar: {
    position: 'absolute',
    left: spacing.sm,
    right: spacing.sm,
    bottom: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: radii.lg,
    borderWidth: StyleSheet.hairlineWidth,
  },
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
  playerExtra: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  pauseOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    borderRadius: radii.md,
  },
});
