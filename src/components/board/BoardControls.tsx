import { memo, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppText } from '@/components/common/AppText';
import { Icon, type IconName } from '@/components/common/Icon';
import { selectDisplayPly, selectIsReviewing } from '@/features/game/gameSelectors';
import { useTheme } from '@/lib/theme/theme';
import { radii, spacing, touchTarget } from '@/lib/theme/tokens';
import { useBoardStore, useBoardStoreApi } from '@/store/gameStoreContext';

export function ControlButton({
  icon,
  label,
  onPress,
  disabled,
  testID,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
  disabled?: boolean;
  testID: string;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      hitSlop={4}
      style={({ pressed }) => [
        styles.button,
        {
          backgroundColor: pressed ? colors.surfaceAlt : 'transparent',
          opacity: disabled ? 0.35 : 1,
        },
      ]}
    >
      <Icon name={icon} size={22} color={colors.text} />
    </Pressable>
  );
}

interface BoardControlsProps {
  /** Game actions (hint, undo, resign…) shown as a row above the navigation row. */
  leading?: ReactNode;
}

/** Flip and move-navigation controls: start, back, forward, end and "Back to live". */
function BoardControlsComponent({ leading }: BoardControlsProps) {
  const { colors } = useTheme();
  const ply = useBoardStore(selectDisplayPly);
  const total = useBoardStore((s) => s.core.moves.length);
  const reviewing = useBoardStore(selectIsReviewing);
  const boardStore = useBoardStoreApi();
  const { flipBoard, goToStart, goBack, goForward, goToLive } = boardStore.getState();

  return (
    <View style={styles.wrap}>
      {leading ? (
        <View
          style={[styles.row, { backgroundColor: colors.surface, borderColor: colors.border }]}
          testID="game-actions"
        >
          {leading}
        </View>
      ) : null}
      <View style={[styles.row, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <ControlButton icon="flip" label="Flip board" onPress={flipBoard} testID="control-flip" />
        <View style={[styles.divider, { backgroundColor: colors.border }]} />
        <ControlButton
          icon="first"
          label="Go to start"
          onPress={goToStart}
          disabled={ply === 0}
          testID="control-start"
        />
        <ControlButton
          icon="prev"
          label="Previous move"
          onPress={goBack}
          disabled={ply === 0}
          testID="control-back"
        />
        <ControlButton
          icon="next"
          label="Next move"
          onPress={goForward}
          disabled={ply >= total}
          testID="control-forward"
        />
        <ControlButton
          icon="last"
          label="Go to latest move"
          onPress={goToLive}
          disabled={ply >= total}
          testID="control-end"
        />
      </View>
      {reviewing ? (
        <Pressable
          testID="control-live"
          onPress={goToLive}
          accessibilityRole="button"
          accessibilityLabel={`Reviewing move ${ply} of ${total}. Back to live`}
          style={({ pressed }) => [
            styles.live,
            { backgroundColor: pressed ? colors.primaryPressed : colors.primary },
          ]}
        >
          <AppText variant="label" tone="onPrimary">
            Back to live · move {ply}/{total}
          </AppText>
        </Pressable>
      ) : null}
    </View>
  );
}

export const BoardControls = memo(BoardControlsComponent);

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', gap: spacing.sm },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: radii.pill,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: spacing.xs,
  },
  button: {
    width: touchTarget,
    height: touchTarget,
    borderRadius: touchTarget / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  divider: { width: StyleSheet.hairlineWidth, height: 24, marginHorizontal: spacing.xs },
  live: {
    minHeight: 40,
    paddingHorizontal: spacing.lg,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
