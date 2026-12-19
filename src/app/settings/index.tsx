import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Constants from 'expo-constants';
import { router } from 'expo-router';
import Svg, { Rect } from 'react-native-svg';

import { AppHeader } from '@/components/common/AppHeader';
import { AppModal } from '@/components/common/AppModal';
import { AppText } from '@/components/common/AppText';
import { Icon } from '@/components/common/Icon';
import { Screen } from '@/components/common/Screen';
import { SegmentedControl, SettingsSection, ToggleRow } from '@/components/common/SettingsSection';
import { PIECE_SETS } from '@/components/board/pieceSets';
import { resetAllData, resetSettings, resetStatistics } from '@/features/settings/resetService';
import { boardThemeList, type BoardTheme } from '@/lib/theme/boardThemes';
import { useTheme } from '@/lib/theme/theme';
import { radii, spacing } from '@/lib/theme/tokens';
import {
  SOUND_EVENTS,
  useSettingsStore,
  type AnimationSpeed,
  type SoundEvent,
  type ThemeMode,
} from '@/store/settingsStore';

const SOUND_LABELS: Record<SoundEvent, string> = {
  move: 'Move sound',
  capture: 'Capture sound',
  check: 'Check sound',
  castle: 'Castling sound',
  promote: 'Promotion sound',
  gameEnd: 'Game-end sound',
};

type ResetKind = 'stats' | 'settings' | 'all';

const resetCopy: Record<ResetKind, { title: string; message: string; confirm: string }> = {
  stats: {
    title: 'Reset statistics?',
    message:
      'Your results, puzzle streaks and local rating will be cleared. This cannot be undone.',
    confirm: 'Reset statistics',
  },
  settings: {
    title: 'Reset settings?',
    message: 'Theme, board and gameplay preferences go back to their defaults.',
    confirm: 'Reset settings',
  },
  all: {
    title: 'Reset all data?',
    message:
      'Everything stored by Chess Master on this device is deleted: settings, statistics, saved games and puzzle progress. This cannot be undone.',
    confirm: 'Delete everything',
  },
};

export default function SettingsScreen() {
  const themeMode = useSettingsStore((s) => s.themeMode);
  const setThemeMode = useSettingsStore((s) => s.setThemeMode);
  const [pendingReset, setPendingReset] = useState<ResetKind | null>(null);

  const confirmReset = () => {
    const kind = pendingReset;
    setPendingReset(null);
    if (kind === 'stats') resetStatistics();
    if (kind === 'settings') resetSettings();
    if (kind === 'all') {
      resetAllData();
      router.replace('/onboarding');
    }
  };

  return (
    <Screen scroll header={<AppHeader title="Settings" />} testID="settings-screen">
      <SettingsSection title="Appearance">
        <SegmentedControl<ThemeMode>
          label="Theme"
          value={themeMode}
          onChange={setThemeMode}
          options={[
            { value: 'system', label: 'System' },
            { value: 'light', label: 'Light' },
            { value: 'dark', label: 'Dark' },
          ]}
        />
        <BoardThemePicker />
        <PieceSetPicker />
      </SettingsSection>

      <GameplaySettings />
      <FeedbackSettings />

      <SettingsSection title="Data">
        <DangerRow
          label="Reset statistics"
          onPress={() => setPendingReset('stats')}
          testID="reset-stats"
        />
        <DangerRow
          label="Reset settings"
          onPress={() => setPendingReset('settings')}
          testID="reset-settings"
        />
        <DangerRow
          label="Reset all application data"
          onPress={() => setPendingReset('all')}
          testID="reset-all"
          last
        />
      </SettingsSection>

      <AppText variant="caption" tone="muted" align="center" style={styles.version}>
        Chess Master {Constants.expoConfig?.version ?? ''}
      </AppText>

      <AppModal
        visible={pendingReset !== null}
        title={pendingReset ? resetCopy[pendingReset].title : ''}
        message={pendingReset ? resetCopy[pendingReset].message : undefined}
        onDismiss={() => setPendingReset(null)}
        testID="reset-dialog"
        actions={[
          { label: 'Cancel', onPress: () => setPendingReset(null), variant: 'ghost' },
          {
            label: pendingReset ? resetCopy[pendingReset].confirm : 'Confirm',
            onPress: confirmReset,
            variant: 'danger',
            testID: 'reset-confirm',
          },
        ]}
      />
    </Screen>
  );
}

function GameplaySettings() {
  const s = useSettingsStore();
  const set = s.setGameplay;
  return (
    <SettingsSection title="Gameplay">
      <ToggleRow
        label="Show legal moves"
        value={s.showLegalMoves}
        onChange={(v) => set({ showLegalMoves: v })}
        testID="set-legal-moves"
      />
      <ToggleRow
        label="Show coordinates"
        value={s.showCoordinates}
        onChange={(v) => set({ showCoordinates: v })}
        testID="set-coordinates"
      />
      <ToggleRow
        label="Auto queen"
        description="Promote to a queen without asking"
        value={s.autoQueen}
        onChange={(v) => set({ autoQueen: v })}
        testID="set-auto-queen"
      />
      <ToggleRow
        label="Confirm moves"
        description="Each move waits for Confirm before it is played (games only)"
        value={s.confirmMoves}
        onChange={(v) => set({ confirmMoves: v })}
        testID="set-confirm-moves"
      />
      <ToggleRow
        label="Auto-flip board"
        description="Pass and play: turn the board to the side to move"
        value={s.autoFlip}
        onChange={(v) => set({ autoFlip: v })}
        testID="set-auto-flip"
        last
      />
      <SegmentedControl<AnimationSpeed>
        label="Move animation"
        value={s.animationSpeed}
        onChange={(v) => set({ animationSpeed: v })}
        options={[
          { value: 'off', label: 'Off' },
          { value: 'fast', label: 'Fast' },
          { value: 'normal', label: 'Normal' },
          { value: 'slow', label: 'Slow' },
        ]}
      />
    </SettingsSection>
  );
}

function FeedbackSettings() {
  const s = useSettingsStore();
  const set = s.setGameplay;
  return (
    <SettingsSection title="Sound and haptics">
      <ToggleRow
        label="Sound"
        value={s.soundEnabled}
        onChange={(v) => set({ soundEnabled: v })}
        testID="set-sound"
      />
      <ToggleRow
        label="Haptics"
        description="Vibration on moves, captures and results"
        value={s.hapticsEnabled}
        onChange={(v) => set({ hapticsEnabled: v })}
        testID="set-haptics"
      />
      <ToggleRow
        label="Low-time warning"
        description="Sound and vibration when your clock runs low"
        value={s.lowTimeWarning}
        onChange={(v) => set({ lowTimeWarning: v })}
        testID="set-low-time"
      />
      {SOUND_EVENTS.map((e, i) => (
        <ToggleRow
          key={e}
          label={SOUND_LABELS[e]}
          value={s.sounds[e]}
          disabled={!s.soundEnabled}
          onChange={(v) => set({ sounds: { ...s.sounds, [e]: v } })}
          testID={`set-sound-${e}`}
          last={i === SOUND_EVENTS.length - 1}
        />
      ))}
    </SettingsSection>
  );
}

function PieceSetPicker() {
  const { colors } = useTheme();
  const current = useSettingsStore((s) => s.pieceSet);
  const set = useSettingsStore((s) => s.setGameplay);
  return (
    <View style={styles.block}>
      <AppText variant="label">Pieces</AppText>
      <View style={styles.swatches} accessibilityRole="radiogroup" accessibilityLabel="Piece set">
        {PIECE_SETS.map((p) => {
          const selected = p.id === current;
          return (
            <Pressable
              key={p.id}
              onPress={() => set({ pieceSet: p.id })}
              accessibilityRole="radio"
              accessibilityLabel={`${p.name} pieces`}
              accessibilityState={{ checked: selected }}
              testID={`pieces-${p.id}`}
              style={styles.swatch}
            >
              <View
                style={[
                  styles.swatchFrame,
                  styles.pieceFrame,
                  {
                    borderColor: selected ? colors.primary : 'transparent',
                    backgroundColor: colors.surfaceAlt,
                  },
                ]}
              >
                <PieceSetPreview id={p.id} />
              </View>
              <AppText variant="caption" tone={selected ? 'default' : 'muted'}>
                {p.name}
              </AppText>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/** Shows a white knight and a black queen in the given set (independent of the current setting). */
function PieceSetPreview({ id }: { id: (typeof PIECE_SETS)[number]['id'] }) {
  const set = PIECE_SETS.find((p) => p.id === id)!;
  return (
    <View style={styles.previewRow}>
      <Svg width={30} height={30} viewBox="0 0 45 45">
        {set.pieces.wN()}
      </Svg>
      <Svg width={30} height={30} viewBox="0 0 45 45">
        {set.pieces.bQ()}
      </Svg>
    </View>
  );
}

function BoardThemePicker() {
  const boardTheme = useSettingsStore((s) => s.boardTheme);
  const setBoardTheme = useSettingsStore((s) => s.setBoardTheme);
  return (
    <View style={styles.block}>
      <AppText variant="label">Board</AppText>
      <View style={styles.swatches} accessibilityRole="radiogroup" accessibilityLabel="Board theme">
        {boardThemeList.map((t) => (
          <BoardSwatch
            key={t.id}
            theme={t}
            selected={t.id === boardTheme}
            onPress={() => setBoardTheme(t.id)}
          />
        ))}
      </View>
    </View>
  );
}

function BoardSwatch({
  theme,
  selected,
  onPress,
}: {
  theme: BoardTheme;
  selected: boolean;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  const size = 52;
  const c = size / 2;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityLabel={`${theme.name} board`}
      accessibilityState={{ checked: selected }}
      testID={`board-${theme.id}`}
      style={styles.swatch}
    >
      <View
        style={[styles.swatchFrame, { borderColor: selected ? colors.primary : 'transparent' }]}
      >
        <Svg width={size} height={size}>
          <Rect x={0} y={0} width={c} height={c} fill={theme.light} />
          <Rect x={c} y={0} width={c} height={c} fill={theme.dark} />
          <Rect x={0} y={c} width={c} height={c} fill={theme.dark} />
          <Rect x={c} y={c} width={c} height={c} fill={theme.light} />
        </Svg>
        {selected ? (
          <View style={[styles.check, { backgroundColor: colors.primary }]}>
            <Icon name="check" size={14} color={colors.onPrimary} strokeWidth={2.6} />
          </View>
        ) : null}
      </View>
      <AppText variant="caption" tone={selected ? 'default' : 'muted'}>
        {theme.name}
      </AppText>
    </Pressable>
  );
}

function DangerRow({
  label,
  onPress,
  testID,
  last = false,
}: {
  label: string;
  onPress: () => void;
  testID: string;
  last?: boolean;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint="Asks for confirmation first"
      style={({ pressed }) => [
        styles.row,
        pressed && { backgroundColor: colors.surfaceAlt },
        !last && { borderBottomColor: colors.border, borderBottomWidth: StyleSheet.hairlineWidth },
      ]}
    >
      <Icon name="trash" size={20} color={colors.danger} />
      <AppText variant="label" tone="danger">
        {label}
      </AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  block: { padding: spacing.lg, paddingTop: 0, gap: spacing.md },
  swatches: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  swatch: { alignItems: 'center', gap: spacing.xs, minWidth: 60 },
  swatchFrame: { borderWidth: 2, borderRadius: radii.md, padding: 2 },
  check: {
    position: 'absolute',
    right: -6,
    top: -6,
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    minHeight: 52,
  },
  version: { marginTop: spacing.xl },
  pieceFrame: { paddingHorizontal: spacing.xs },
  previewRow: { flexDirection: 'row' },
});
