import { memo, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { AppButton } from '@/components/common/AppButton';
import { AppText } from '@/components/common/AppText';
import type { GameStatusInfo, Players } from '@/features/game/gameTypes';
import { useTheme } from '@/lib/theme/theme';
import { radii, spacing } from '@/lib/theme/tokens';

interface GameHeaderProps {
  status: GameStatusInfo;
  players: Players;
  reviewing: boolean;
  onClaimDraw: () => void;
  onNewGame: () => void;
  extra?: ReactNode;
}

export function statusLine(status: GameStatusInfo, players: Players): string {
  if (status.isOver) return `${status.result ?? ''} · ${status.reason ?? ''}`.trim();
  const name = status.turn === 'w' ? players.white : players.black;
  const side = status.turn === 'w' ? 'White' : 'Black';
  const who = name === side ? side : `${name} (${side})`;
  return status.inCheck ? `${who} to move — check` : `${who} to move`;
}

const CLAIM_LABEL = {
  repetition: 'Claim draw (threefold repetition)',
  fifty: 'Claim draw (fifty-move rule)',
} as const;

/** Game state in words, plus the "Claim draw" and "New game" actions. */
function GameHeaderComponent({
  status,
  players,
  reviewing,
  onClaimDraw,
  onNewGame,
  extra,
}: GameHeaderProps) {
  const { colors } = useTheme();
  const canClaim = !status.isOver && !reviewing && status.claimable !== null;
  return (
    <View
      style={[
        styles.box,
        {
          backgroundColor: status.isOver ? colors.primarySoft : colors.surface,
          borderColor: status.isOver ? colors.primary : colors.border,
        },
      ]}
    >
      <AppText
        variant={status.isOver ? 'heading' : 'label'}
        tone={status.inCheck && !status.isOver ? 'danger' : 'default'}
        accessibilityLiveRegion="polite"
        testID="game-status"
      >
        {statusLine(status, players)}
      </AppText>
      {extra}
      {canClaim && status.claimable ? (
        <AppButton
          label={CLAIM_LABEL[status.claimable]}
          variant="secondary"
          onPress={onClaimDraw}
          testID="claim-draw"
        />
      ) : null}
      {status.isOver ? (
        <AppButton label="New game" icon="plus" onPress={onNewGame} testID="new-game" />
      ) : null}
    </View>
  );
}

export const GameHeader = memo(GameHeaderComponent);

const styles = StyleSheet.create({
  box: {
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radii.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
});
