import { StyleSheet, View } from 'react-native';

import { AppModal } from '@/components/common/AppModal';
import { AppText } from '@/components/common/AppText';
import type { TimeControl } from '@/features/clock/clockTypes';
import type { GameResult, GameStatus } from '@/features/game/gameTypes';
import { spacing } from '@/lib/theme/tokens';

export interface GameOverInfo {
  status: GameStatus;
  result: GameResult;
  reason: string | null;
  moveCount: number;
  timeControl: TimeControl;
  /** e.g. "Computer · Level 3 (Casual)" or "Ana vs Ben". */
  opponent: string;
}

export function gameOverTitle(status: GameStatus, result: GameResult): string {
  if (result === '1/2-1/2') return 'Draw';
  if (result === '1-0') return 'White wins';
  if (result === '0-1') return 'Black wins';
  return status === 'playing' ? 'Game in progress' : 'Game over';
}

export function scoreText(result: GameResult): string {
  if (result === '1/2-1/2') return '½–½';
  if (result === '1-0') return '1–0';
  if (result === '0-1') return '0–1';
  return '*';
}

interface GameOverDialogProps {
  visible: boolean;
  info: GameOverInfo;
  onRematch: () => void;
  onReview: () => void;
  onHome: () => void;
  onDismiss: () => void;
  /** Extra actions (e.g. Analyze from Phase 6, Save). */
  extraActions?: { label: string; onPress: () => void; testID?: string }[];
}

/** Result, reason, score and game facts with Rematch / Review / Home. */
export function GameOverDialog({
  visible,
  info,
  onRematch,
  onReview,
  onHome,
  onDismiss,
  extraActions = [],
}: GameOverDialogProps) {
  const fullMoves = Math.ceil(info.moveCount / 2);
  return (
    <AppModal
      visible={visible}
      title={gameOverTitle(info.status, info.result)}
      onDismiss={onDismiss}
      testID="game-over-dialog"
      actions={[
        { label: 'Rematch', variant: 'primary', onPress: onRematch, testID: 'game-over-rematch' },
        ...extraActions.map((a) => ({ ...a, variant: 'secondary' as const })),
        { label: 'Review game', onPress: onReview, testID: 'game-over-review' },
        { label: 'Home', variant: 'ghost', onPress: onHome, testID: 'game-over-home' },
      ]}
    >
      <View style={styles.body}>
        <AppText variant="display" align="center" testID="game-over-score">
          {scoreText(info.result)}
        </AppText>
        <AppText align="center" testID="game-over-reason">
          {info.reason ?? ''}
        </AppText>
        <AppText variant="caption" tone="muted" align="center" testID="game-over-facts">
          {fullMoves} {fullMoves === 1 ? 'move' : 'moves'} · {info.timeControl.label} ·{' '}
          {info.opponent}
        </AppText>
      </View>
    </AppModal>
  );
}

const styles = StyleSheet.create({
  body: { gap: spacing.xs, marginTop: spacing.sm },
});
