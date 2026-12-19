import { router } from 'expo-router';
import { holdGameplay } from '@/features/engine/enginePriority';
import { useEffect } from 'react';
import { AppState, StyleSheet, View } from 'react-native';

import { ControlButton } from '@/components/board/BoardControls';
import { AppModal } from '@/components/common/AppModal';
import { AppText } from '@/components/common/AppText';
import { EmptyState } from '@/components/common/EmptyState';
import { Screen } from '@/components/common/Screen';
import { AppHeader } from '@/components/common/AppHeader';
import { GameLayout } from '@/components/game/GameLayout';
import { ConnectionBanner, connectionMessage } from '@/components/lan/ConnectionBanner';
import { getLanSession, useLanSnapshot } from '@/features/lan/lanRuntime';
import { useLanDiscovery } from '@/features/lan/useLanDiscovery';
import { spacing } from '@/lib/theme/tokens';
import { useGameStore } from '@/store/gameStore';
import { useLanStore } from '@/store/lanStore';

export default function LanGameScreen() {
  const snap = useLanSnapshot();
  const session = getLanSession();
  const displayName = useLanStore((s) => s.displayName);
  const isOver = useGameStore((s) => s.status.isOver);
  const moveCount = useGameStore((s) => s.core.moves.length);
  const game = snap.game;
  // Keep browsing during the game so a reconnect finds a changed address.
  useLanDiscovery(game !== null, displayName);

  useEffect(() => (game && !isOver ? holdGameplay() : undefined), [game, isOver]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) =>
      getLanSession().setAppActive(state === 'active'),
    );
    return () => sub.remove();
  }, []);

  if (!game) {
    return (
      <Screen header={<AppHeader title="Wi-Fi game" />}>
        <EmptyState
          icon="wifi"
          title="No Wi-Fi game"
          message="Challenge a nearby player from the Play on Wi-Fi screen."
          actionLabel="Back"
          onAction={() => router.back()}
        />
      </Screen>
    );
  }

  const name = game.opponent.name;
  const inProgress = !isOver;
  const held = connectionMessage(snap);
  // Re-read on every render: these depend on the game store too.
  const canDraw = session.canOfferDraw();
  const canTakeback = session.canRequestTakeback();

  return (
    <GameLayout
      title="Wi-Fi game"
      testID="lan-game"
      subtitle={
        <AppText variant="caption" tone="muted" testID="lan-subtitle">
          vs {name} · {game.timeControl.label} · you play {game.myColor === 'w' ? 'White' : 'Black'}
        </AppText>
      }
      banner={
        <View style={styles.banner}>
          <ConnectionBanner snap={snap} />
          {snap.notice ? (
            <AppText variant="caption" tone="primary" testID="lan-game-notice">
              {snap.notice}
            </AppText>
          ) : null}
          {snap.drawPending ? (
            <AppText variant="caption" tone="muted">
              Draw offered — waiting for {name}…
            </AppText>
          ) : null}
          {snap.takebackPending ? (
            <AppText variant="caption" tone="muted">
              Takeback requested — waiting for {name}…
            </AppText>
          ) : null}
          {snap.rematchPending ? (
            <AppText variant="caption" tone="muted" testID="rematch-waiting">
              Rematch offered — waiting for {name}…
            </AppText>
          ) : null}
        </View>
      }
      hideTakebacks
      extraActions={
        <>
          <ControlButton
            icon="undo"
            label="Ask to take back a move"
            onPress={() => session.requestTakeback()}
            disabled={!canTakeback}
            testID="lan-takeback"
          />
          <ControlButton
            icon="handshake"
            label="Offer a draw"
            onPress={() => session.offerDraw()}
            disabled={!canDraw}
            testID="lan-draw"
          />
        </>
      }
      onNewGame={() => router.back()}
      onRematch={() => session.offerRematch()}
      leaveGuard={{
        active: inProgress && moveCount >= 0,
        title: 'Leave game?',
        message: `${name} will be notified and the game counts as a loss.`,
        confirmLabel: 'Leave',
        onConfirm: () => session.leaveGame(),
      }}
      opponentLabel={name}
      pauseOverlay={{
        title: 'Game paused',
        message: held ?? 'Waiting for both players…',
      }}
    >
      <AppModal
        visible={snap.drawOffered}
        title={`${name} offers a draw`}
        testID="lan-draw-offer"
        actions={[
          {
            label: 'Decline',
            variant: 'secondary',
            onPress: () => session.respondDraw(false),
            testID: 'lan-draw-decline',
          },
          {
            label: 'Accept draw',
            variant: 'primary',
            onPress: () => session.respondDraw(true),
            testID: 'lan-draw-accept',
          },
        ]}
      />
      <AppModal
        visible={snap.takebackRequested}
        title={`${name} asks to take back a move`}
        testID="lan-takeback-request"
        actions={[
          {
            label: 'Decline',
            variant: 'secondary',
            onPress: () => session.respondTakeback(false),
            testID: 'lan-takeback-decline',
          },
          {
            label: 'Allow',
            variant: 'primary',
            onPress: () => session.respondTakeback(true),
            testID: 'lan-takeback-accept',
          },
        ]}
      />
      <AppModal
        visible={snap.rematchOffered}
        title={`${name} wants a rematch`}
        message="Same time control, colours swapped."
        testID="lan-rematch-offer"
        actions={[
          {
            label: 'Decline',
            variant: 'secondary',
            onPress: () => session.respondRematch(false),
            testID: 'lan-rematch-decline',
          },
          {
            label: 'Play again',
            variant: 'primary',
            onPress: () => session.respondRematch(true),
            testID: 'lan-rematch-accept',
          },
        ]}
      />
      <AppModal
        visible={inProgress && snap.connection === 'gave-up'}
        title={snap.opponentLeft ? `${name} left the game` : `${name} has not come back`}
        message="Claim the win, abort the game without a result, or keep waiting."
        testID="lan-gave-up"
        actions={[
          ...(snap.opponentLeft
            ? []
            : [
                {
                  label: 'Keep waiting',
                  variant: 'secondary' as const,
                  onPress: () => session.keepWaiting(),
                  testID: 'lan-keep-waiting',
                },
              ]),
          {
            label: 'Claim win (opponent left)',
            variant: 'primary',
            onPress: () => session.claimWinAbandoned(),
            testID: 'lan-claim-win',
          },
          {
            label: 'Abort game',
            variant: 'ghost',
            onPress: () => session.abortGame(),
            testID: 'lan-abort',
          },
        ]}
      />
    </GameLayout>
  );
}

const styles = StyleSheet.create({
  banner: { gap: spacing.xs },
});
