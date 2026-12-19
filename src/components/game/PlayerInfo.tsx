import { memo, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/common/AppText';
import { opposite, type Color, type PieceType } from '@/lib/chess/types';
import { useTheme } from '@/lib/theme/theme';
import { radii, spacing } from '@/lib/theme/tokens';

import { CapturedPieces } from './CapturedPieces';
import { MaterialAdvantage } from './MaterialAdvantage';

interface PlayerInfoProps {
  color: Color;
  name: string;
  /** True when it is this player's turn in a running game. */
  toMove: boolean;
  /** Opponent pieces this player has captured. */
  captured: readonly PieceType[];
  /** This player's material lead in pawns (≤ 0 shows nothing). */
  advantage: number;
  /** Shown at the right end of the bar (thinking indicator, clock). */
  extra?: ReactNode;
}

/** Name bar with colour, turn marker, captured pieces and material lead. */
function PlayerInfoComponent({ color, name, toMove, captured, advantage, extra }: PlayerInfoProps) {
  const { colors } = useTheme();
  return (
    <View
      style={[
        styles.bar,
        {
          backgroundColor: toMove ? colors.primarySoft : colors.surface,
          borderColor: toMove ? colors.primary : colors.border,
        },
      ]}
      testID={`player-${color}`}
    >
      <View
        style={[
          styles.swatch,
          {
            backgroundColor: color === 'w' ? '#F7F5F0' : '#262826',
            borderColor: colors.border,
          },
        ]}
      />
      <View style={styles.text}>
        <View style={styles.nameRow}>
          <AppText variant="heading" numberOfLines={1} style={styles.name}>
            {name}
          </AppText>
          {toMove ? (
            <AppText variant="caption" tone="primary">
              To move
            </AppText>
          ) : null}
        </View>
        <View style={styles.material}>
          <CapturedPieces pieces={captured} color={opposite(color)} />
          <MaterialAdvantage value={advantage} />
        </View>
      </View>
      {extra}
    </View>
  );
}

export const PlayerInfo = memo(PlayerInfoComponent);

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radii.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  swatch: { width: 22, height: 22, borderRadius: 6, borderWidth: 1 },
  text: { flex: 1, gap: 2 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  name: { flexShrink: 1 },
  material: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, minHeight: 18 },
});
