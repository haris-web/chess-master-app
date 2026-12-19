import { router, useLocalSearchParams } from 'expo-router';
import { holdGameplay } from '@/features/engine/enginePriority';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Switch, View } from 'react-native';

import { ControlButton } from '@/components/board/BoardControls';
import { AppButton } from '@/components/common/AppButton';
import { AppHeader } from '@/components/common/AppHeader';
import { AppText } from '@/components/common/AppText';
import { Screen } from '@/components/common/Screen';
import { useAbandonGuard } from '@/components/game/AbandonGuard';
import { GameLayout } from '@/components/game/GameLayout';
import { ThinkingIndicator } from '@/components/game/ThinkingIndicator';
import { TimeControlPicker } from '@/components/game/TimeControlPicker';
import { engineTimeBudget, timeLeft } from '@/features/clock/clockService';
import type { TimeControl } from '@/features/clock/clockTypes';
import { timeControlFromId } from '@/features/clock/timeControls';
import { DIFFICULTY_LEVELS, getLevel } from '@/features/engine/difficultyConfig';
import { engine } from '@/features/engine/engine';
import { EngineCancelledError } from '@/features/engine/engineManager';
import { useComputerOpponent } from '@/features/engine/useComputerOpponent';
import { useEngineSnapshot } from '@/features/engine/useEngineSnapshot';
import {
  computerPlayers,
  rematchConfig,
  resolveColor,
  type ColorChoice,
  type ComputerGameConfig,
} from '@/features/game/computerGame';
import { DRAW_EVAL_SEARCH_MS, shouldAcceptDraw } from '@/features/game/drawPolicy';
import { currentFen } from '@/features/game/gameService';
import { positionInfo } from '@/lib/chess/chessAdapter';
import { opposite, type Color } from '@/lib/chess/types';
import { monotonicNow } from '@/lib/time/monotonic';
import { useTheme } from '@/lib/theme/theme';
import { radii, spacing, touchTarget } from '@/lib/theme/tokens';
import { useGameStore } from '@/store/gameStore';
import { useSettingsStore } from '@/store/settingsStore';

interface ActiveGame extends ComputerGameConfig {
  timeControl: TimeControl;
}

function beginGame(game: ActiveGame, initialFen?: string) {
  engine.newGame();
  useGameStore.getState().newGame({
    initialFen,
    colorChoice: game.choice,
    mode: 'computer',
    players: computerPlayers(game.humanColor, game.level),
    autoFlip: false,
    controllable: [game.humanColor],
    orientation: game.humanColor,
    timeControl: game.timeControl,
    level: game.level,
    humanColor: game.humanColor,
  });
}

/** The game held in the store (after Continue), as a screen config. */
function restoredGame(): ActiveGame | null {
  const s = useGameStore.getState();
  if (s.mode !== 'computer' || !s.humanColor || s.level === null) return null;
  return {
    humanColor: s.humanColor,
    choice: s.colorChoice ?? s.humanColor,
    level: s.level,
    timeControl: s.timeControl,
  };
}

export default function ComputerGameScreen() {
  const params = useLocalSearchParams<{ resume?: string; fen?: string }>();
  const [game, setGame] = useState<ActiveGame | null>(() =>
    params.resume === '1' ? restoredGame() : null,
  );
  const { guard, dialog } = useAbandonGuard();

  const start = (choice: ColorChoice, level: number, timeControl: TimeControl) => {
    const humanColor = resolveColor(choice);
    useSettingsStore
      .getState()
      .setGameplay({ computerLevel: level, computerColor: choice, timeControl: timeControl.id });
    const next = { humanColor, choice, level, timeControl };
    guard(() => {
      beginGame(next, params.fen);
      setGame(next);
    });
  };

  if (!game) {
    return (
      <>
        <SetupSheet onStart={start} customFen={params.fen} />
        {dialog}
      </>
    );
  }
  return (
    <ComputerGame
      key={useGameStore.getState().gameId}
      config={game}
      onNewGame={() => setGame(null)}
      onRematch={() => {
        // Fixed colour → swap sides; Random → roll again (D-015).
        const next = { ...rematchConfig(game), timeControl: game.timeControl };
        beginGame(next, useGameStore.getState().core.initialFen);
        setGame(next);
      }}
    />
  );
}

function SetupSheet({
  onStart,
  customFen,
}: {
  customFen?: string;
  onStart: (choice: ColorChoice, level: number, timeControl: TimeControl) => void;
}) {
  const { colors } = useTheme();
  const savedLevel = useSettingsStore((s) => s.computerLevel);
  const savedColor = useSettingsStore((s) => s.computerColor);
  const savedTc = useSettingsStore((s) => s.timeControl);
  const [choice, setChoice] = useState<ColorChoice>(savedColor);
  const [level, setLevel] = useState(getLevel(savedLevel).level);
  const [timeControl, setTimeControl] = useState<TimeControl>(() => timeControlFromId(savedTc));
  const [forceFallback, setForceFallback] = useState(engine.isFallbackForced());

  return (
    <Screen scroll header={<AppHeader title="Play vs Computer" />} testID="computer-setup">
      <View style={styles.sheet}>
        <View style={styles.field}>
          <AppText variant="label">Play as</AppText>
          <View
            style={[styles.segment, { borderColor: colors.border }]}
            accessibilityRole="radiogroup"
          >
            {(
              [
                ['w', 'White'],
                ['b', 'Black'],
                ['random', 'Random'],
              ] as const
            ).map(([id, label]) => {
              const selected = choice === id;
              return (
                <Pressable
                  key={id}
                  testID={`color-${id}`}
                  onPress={() => setChoice(id)}
                  accessibilityRole="radio"
                  accessibilityState={{ selected }}
                  accessibilityLabel={`Play as ${label}`}
                  style={[
                    styles.segmentItem,
                    { backgroundColor: selected ? colors.primary : colors.surface },
                  ]}
                >
                  <AppText variant="label" tone={selected ? 'onPrimary' : 'default'}>
                    {label}
                  </AppText>
                </Pressable>
              );
            })}
          </View>
          {choice === 'random' ? (
            <AppText variant="caption" tone="muted">
              Your colour is chosen when the game starts and shown on the board.
            </AppText>
          ) : null}
        </View>

        <View style={styles.field}>
          <AppText variant="label">Difficulty</AppText>
          <View accessibilityRole="radiogroup" style={styles.levels}>
            {DIFFICULTY_LEVELS.map((l) => {
              const selected = l.level === level;
              return (
                <Pressable
                  key={l.level}
                  testID={`level-${l.level}`}
                  onPress={() => setLevel(l.level)}
                  accessibilityRole="radio"
                  accessibilityState={{ selected }}
                  accessibilityLabel={`Level ${l.level}, ${l.name}. ${l.description}`}
                  style={[
                    styles.levelRow,
                    {
                      backgroundColor: selected ? colors.primarySoft : colors.surface,
                      borderColor: selected ? colors.primary : colors.border,
                      borderWidth: selected ? 2 : StyleSheet.hairlineWidth,
                    },
                  ]}
                >
                  <View
                    style={[
                      styles.levelBadge,
                      { backgroundColor: selected ? colors.primary : colors.surfaceAlt },
                    ]}
                  >
                    <AppText variant="label" tone={selected ? 'onPrimary' : 'default'}>
                      {l.level}
                    </AppText>
                  </View>
                  <View style={styles.levelText}>
                    <AppText variant="label">{l.name}</AppText>
                    <AppText variant="caption" tone="muted">
                      {l.description}
                    </AppText>
                  </View>
                </Pressable>
              );
            })}
          </View>
        </View>

        <View style={styles.field}>
          <AppText variant="label">Time control</AppText>
          <TimeControlPicker value={timeControl} onChange={setTimeControl} />
        </View>

        <View style={[styles.switchRow, { borderColor: colors.border }]}>
          <View style={styles.switchText}>
            <AppText variant="label">Use basic engine (developer)</AppText>
            <AppText variant="caption" tone="muted">
              Plays with the built-in fallback engine instead of Stockfish.
            </AppText>
          </View>
          <Switch
            testID="force-fallback"
            value={forceFallback}
            onValueChange={(on) => {
              engine.setForceFallback(on);
              setForceFallback(on);
            }}
            accessibilityLabel="Use basic engine instead of Stockfish"
            trackColor={{ true: colors.primary, false: colors.border }}
            thumbColor={colors.surface}
          />
        </View>

        {customFen ? (
          <AppText variant="caption" tone="primary" testID="custom-start-note">
            Starts from your custom position.
          </AppText>
        ) : (
          <AppButton
            label="Set up a custom position"
            variant="ghost"
            onPress={() => router.push('/game/custom-position')}
            testID="open-editor"
          />
        )}
        <AppButton
          label="Start game"
          onPress={() => onStart(choice, level, timeControl)}
          fullWidth
          testID="start-game"
        />
      </View>
    </Screen>
  );
}

function ComputerGame({
  config,
  onNewGame,
  onRematch,
}: {
  config: ActiveGame;
  onNewGame: () => void;
  onRematch: () => void;
}) {
  const { colors } = useTheme();
  const engineColor = opposite(config.humanColor);
  const snapshot = useEngineSnapshot();
  const hint = useGameStore((s) => s.hint);
  const turn = useGameStore((s) => s.status.turn);
  const isOver = useGameStore((s) => s.status.isOver);
  // Gameplay has priority over analysis while this game runs.
  useEffect(() => (isOver ? undefined : holdGameplay()), [isOver]);
  const reviewing = useGameStore((s) => s.viewPly !== null);
  const inProgress = useGameStore((s) => s.core.moves.length > 0 && !s.status.isOver);
  const paused = useGameStore((s) => s.paused);
  const timeBudgetMs = useCallback(() => {
    const s = useGameStore.getState();
    if (!s.clock) return null;
    return engineTimeBudget(timeLeft(s.clock, engineColor, monotonicNow()), s.clock.incrementMs);
  }, [engineColor]);
  const { thinking, failed, retry, hintLoading, hintError, requestHint, cancel } =
    useComputerOpponent({
      engineColor,
      level: config.level,
      paused,
      timeBudgetMs,
    });
  const [drawThinking, setDrawThinking] = useState(false);
  const [drawMessage, setDrawMessage] = useState<string | null>(null);

  // Draw offers are judged by a fixed full-strength search (D-016).
  const offerDraw = (by: Color) => {
    const s = useGameStore.getState();
    const fen = currentFen(s.core);
    setDrawThinking(true);
    setDrawMessage(null);
    const job = engine.search({
      fen,
      history: { initialFen: s.core.initialFen, moves: s.core.moves.map((m) => m.uci) },
      limits: { movetime: DRAW_EVAL_SEARCH_MS },
      strength: { mode: 'full' },
      fallback: { depth: 4, timeMs: DRAW_EVAL_SEARCH_MS },
    });
    job.promise
      .then((res) => {
        const now = useGameStore.getState();
        if (currentFen(now.core) !== fen || now.status.isOver) return;
        const score = res.lines[0]?.score ?? { type: 'cp' as const, value: 0 };
        const accept = shouldAcceptDraw({
          score,
          engineColor,
          moveNumber: positionInfo(fen).fullmoveNumber,
          fen,
        });
        const name = snapshot.usingFallback ? 'The computer' : 'Stockfish';
        if (accept) {
          now.offerDraw(by);
          now.acceptDraw();
          setDrawMessage(`${name} accepted the draw`);
        } else {
          now.noteDrawDeclined(by);
          setDrawMessage(`${name} declined the draw`);
        }
      })
      .catch((e: unknown) => {
        if (!(e instanceof EngineCancelledError))
          setDrawMessage('Could not evaluate the draw offer.');
      })
      .finally(() => setDrawThinking(false));
  };

  // The decision message disappears after the next move.
  const plyCount = useGameStore((s) => s.core.moves.length);
  const [messagePly, setMessagePly] = useState(plyCount);
  if (messagePly !== plyCount) {
    setMessagePly(plyCount);
    if (drawMessage && !isOver) setDrawMessage(null);
  }

  // Boot Stockfish as soon as the game screen opens so the first reply is quick.
  useEffect(() => {
    engine.init().catch(() => undefined);
  }, []);

  // Leaving the screen stops any search.
  useEffect(() => () => cancel(), [cancel]);

  const usingFallback = snapshot.usingFallback;
  const engineLabel = `${usingFallback ? 'Fallback engine' : 'Stockfish'} · Level ${config.level} (${getLevel(config.level).name})`;
  const humanTurn = !isOver && turn === config.humanColor && !reviewing;

  return (
    <GameLayout
      title="Play vs Computer"
      testID="computer-game"
      onNewGame={() => {
        cancel();
        onNewGame();
      }}
      onRematch={onRematch}
      opponentLabel={engineLabel}
      engineThinking={thinking}
      onBeforeChange={cancel}
      onOfferDraw={offerDraw}
      subtitle={
        <AppText variant="caption" tone="muted" testID="engine-label">
          {engineLabel} · You play {config.humanColor === 'w' ? 'White' : 'Black'}
        </AppText>
      }
      banner={
        failed ? (
          <View
            style={[
              styles.banner,
              { backgroundColor: colors.dangerSoft, borderColor: colors.danger },
            ]}
            testID="engine-failed"
            accessibilityRole="alert"
          >
            <AppText variant="caption">The computer could not find a move.</AppText>
            <AppButton
              label="Try again"
              variant="secondary"
              onPress={retry}
              testID="engine-retry"
            />
          </View>
        ) : usingFallback ? (
          <View
            style={[
              styles.banner,
              { backgroundColor: colors.surfaceAlt, borderColor: colors.warning },
            ]}
            testID="fallback-banner"
            accessibilityRole="alert"
          >
            <AppText variant="caption">Stockfish unavailable — using basic engine</AppText>
          </View>
        ) : null
      }
      playerExtra={(c) =>
        c === engineColor && (thinking || drawThinking) ? <ThinkingIndicator /> : null
      }
      statusExtra={
        <>
          {hint || hintError || hintLoading ? (
            <AppText
              variant="caption"
              tone={hintError ? 'danger' : 'primary'}
              testID="hint-text"
              accessibilityLiveRegion="polite"
            >
              {hintLoading ? 'Finding the best move…' : (hintError ?? hint?.text)}
            </AppText>
          ) : null}
          {drawMessage ? (
            <AppText
              variant="caption"
              tone="accent"
              testID="draw-decision"
              accessibilityLiveRegion="polite"
            >
              {drawMessage}
            </AppText>
          ) : null}
        </>
      }
      extraActions={
        <ControlButton
          icon="bulb"
          label="Hint: show the best move"
          onPress={requestHint}
          disabled={!humanTurn || hintLoading || hint !== null || paused || drawThinking}
          testID="control-hint"
        />
      }
      leaveGuard={{
        active: inProgress,
        message: 'The game is saved. Continue it later from the Home screen.',
        onConfirm: cancel,
      }}
    />
  );
}

const styles = StyleSheet.create({
  sheet: { gap: spacing.lg, paddingTop: spacing.md },
  field: { gap: spacing.sm },
  segment: {
    flexDirection: 'row',
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radii.md,
    overflow: 'hidden',
  },
  segmentItem: {
    flex: 1,
    minHeight: touchTarget,
    alignItems: 'center',
    justifyContent: 'center',
  },
  levels: { gap: spacing.xs },
  levelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: touchTarget + 8,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radii.md,
  },
  levelBadge: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  levelText: { flex: 1, gap: 2 },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  switchText: { flex: 1, gap: 2 },
  banner: {
    borderWidth: 1,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
  },
});
