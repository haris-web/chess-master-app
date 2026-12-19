import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Switch, TextInput, View } from 'react-native';

import { AppButton } from '@/components/common/AppButton';
import { AppHeader } from '@/components/common/AppHeader';
import { AppText } from '@/components/common/AppText';
import { Screen } from '@/components/common/Screen';
import { useAbandonGuard } from '@/components/game/AbandonGuard';
import { GameLayout } from '@/components/game/GameLayout';
import { TimeControlPicker } from '@/components/game/TimeControlPicker';
import type { TimeControl } from '@/features/clock/clockTypes';
import { timeControlFromId } from '@/features/clock/timeControls';
import type { Players } from '@/features/game/gameTypes';
import { useTheme } from '@/lib/theme/theme';
import { radii, spacing, touchTarget, typography } from '@/lib/theme/tokens';
import { DEFAULT_PLAYERS, useGameStore } from '@/store/gameStore';
import { useSettingsStore } from '@/store/settingsStore';

const NAME_MAX = 20;

export default function FriendGameScreen() {
  // resume=1: the store already holds a restored game. fen: start from a custom position.
  const params = useLocalSearchParams<{ resume?: string; fen?: string }>();
  const resuming = params.resume === '1';
  const [stage, setStage] = useState<'setup' | 'play'>(resuming ? 'play' : 'setup');
  const [players, setPlayers] = useState<Players>(() =>
    resuming ? useGameStore.getState().players : DEFAULT_PLAYERS,
  );
  const { guard, dialog } = useAbandonGuard();
  const defaultAutoFlip = useSettingsStore((s) => s.autoFlip);
  const savedTc = useSettingsStore((s) => s.timeControl);
  const [autoFlip, setAutoFlip] = useState(defaultAutoFlip);
  const [timeControl, setTimeControl] = useState<TimeControl>(() =>
    resuming ? useGameStore.getState().timeControl : timeControlFromId(savedTc),
  );

  const begin = (names: Players, tc: TimeControl) => {
    useGameStore.getState().newGame({
      initialFen: params.fen,
      mode: 'friend',
      players: names,
      autoFlip,
      controllable: ['w', 'b'],
      orientation: 'w',
      timeControl: tc,
    });
    setStage('play');
  };

  const start = (names: Players) => {
    const clean: Players = {
      white: names.white.trim() || DEFAULT_PLAYERS.white,
      black: names.black.trim() || DEFAULT_PLAYERS.black,
    };
    setPlayers(clean);
    useSettingsStore.getState().setGameplay({ timeControl: timeControl.id });
    guard(() => begin(clean, timeControl));
  };

  // Rematch: same clock, players swap colours (D-015).
  const rematch = () => {
    const swapped: Players = { white: players.black, black: players.white };
    setPlayers(swapped);
    begin(swapped, timeControl);
  };

  if (stage === 'setup') {
    return (
      <>
        <SetupSheet
          initial={players}
          autoFlip={autoFlip}
          onAutoFlip={setAutoFlip}
          timeControl={timeControl}
          onTimeControl={setTimeControl}
          onStart={start}
          customFen={params.fen}
        />
        {dialog}
      </>
    );
  }
  return (
    <FriendGame
      onNewGame={() => setStage('setup')}
      onRematch={rematch}
      opponentLabel={`${players.white} vs ${players.black}`}
    />
  );
}

function SetupSheet({
  initial,
  autoFlip,
  onAutoFlip,
  timeControl,
  onTimeControl,
  onStart,
  customFen,
}: {
  customFen?: string;
  initial: Players;
  autoFlip: boolean;
  onAutoFlip: (on: boolean) => void;
  timeControl: TimeControl;
  onTimeControl: (tc: TimeControl) => void;
  onStart: (players: Players) => void;
}) {
  const { colors } = useTheme();
  const [white, setWhite] = useState(initial.white);
  const [black, setBlack] = useState(initial.black);
  const inputStyle = [
    styles.input,
    typography.body,
    { color: colors.text, backgroundColor: colors.surface, borderColor: colors.border },
  ];
  return (
    <Screen scroll header={<AppHeader title="Play vs Friend" />} testID="friend-setup">
      <View style={styles.sheet}>
        <AppText variant="body" tone="muted">
          Pass the phone between moves. Both sides play on this board.
        </AppText>
        <View style={styles.field}>
          <AppText variant="label">White</AppText>
          <TextInput
            testID="name-white"
            value={white}
            onChangeText={setWhite}
            maxLength={NAME_MAX}
            placeholder={DEFAULT_PLAYERS.white}
            placeholderTextColor={colors.textMuted}
            accessibilityLabel="White player name"
            style={inputStyle}
          />
        </View>
        <View style={styles.field}>
          <AppText variant="label">Black</AppText>
          <TextInput
            testID="name-black"
            value={black}
            onChangeText={setBlack}
            maxLength={NAME_MAX}
            placeholder={DEFAULT_PLAYERS.black}
            placeholderTextColor={colors.textMuted}
            accessibilityLabel="Black player name"
            style={inputStyle}
          />
        </View>
        <View style={[styles.switchRow, { borderColor: colors.border }]}>
          <View style={styles.switchText}>
            <AppText variant="label">Flip board after each move</AppText>
            <AppText variant="caption" tone="muted">
              The side to move is always at the bottom.
            </AppText>
          </View>
          <Switch
            testID="auto-flip"
            value={autoFlip}
            onValueChange={onAutoFlip}
            accessibilityLabel="Flip board after each move"
            trackColor={{ true: colors.primary, false: colors.border }}
            thumbColor={colors.surface}
          />
        </View>
        <View style={styles.field}>
          <AppText variant="label">Time control</AppText>
          <TimeControlPicker value={timeControl} onChange={onTimeControl} />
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
          onPress={() => onStart({ white, black })}
          fullWidth
          testID="start-game"
        />
      </View>
    </Screen>
  );
}

function FriendGame({
  onNewGame,
  onRematch,
  opponentLabel,
}: {
  onNewGame: () => void;
  onRematch: () => void;
  opponentLabel: string;
}) {
  const inProgress = useGameStore((s) => s.core.moves.length > 0 && !s.status.isOver);
  return (
    <GameLayout
      title="Pass and play"
      testID="friend-game"
      onNewGame={onNewGame}
      onRematch={onRematch}
      opponentLabel={opponentLabel}
      leaveGuard={{
        active: inProgress,
        message: 'The game is saved. Continue it later from the Home screen.',
      }}
    />
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  sheet: { gap: spacing.lg, paddingTop: spacing.md },
  field: { gap: spacing.xs },
  input: {
    minHeight: touchTarget,
    borderWidth: 1,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  switchText: { flex: 1, gap: 2 },
});
