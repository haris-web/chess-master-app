import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AppButton } from '@/components/common/AppButton';
import { AppModal } from '@/components/common/AppModal';
import { AppText } from '@/components/common/AppText';
import { formatClock } from '@/features/clock/clockService';
import {
  clearCurrentGame,
  consumeStorageNotices,
  loadCurrentGame,
  type GameDocument,
} from '@/features/game/gamePersistence';
import { useTheme } from '@/lib/theme/theme';
import { radii, spacing } from '@/lib/theme/tokens';
import { useGameStore } from '@/store/gameStore';

function describe(doc: GameDocument): { title: string; detail: string } {
  const r = doc.record;
  const moves = Math.ceil(r.uciMoves.length / 2);
  const opponent =
    r.mode === 'computer'
      ? `vs Computer · Level ${r.level ?? '?'}`
      : `${r.players.white} vs ${r.players.black}`;
  const clock = r.clock
    ? ` · ${formatClock(r.clock.remaining.w)} – ${formatClock(r.clock.remaining.b)}`
    : '';
  return {
    title: r.mode === 'computer' ? 'Unfinished game vs Computer' : 'Unfinished pass-and-play game',
    detail: `${opponent} · ${moves} ${moves === 1 ? 'move' : 'moves'} · ${r.timeControl.label}${clock}`,
  };
}

/** Home card for the unfinished game, with Continue and Discard. */
export function ResumeGameCard() {
  const { colors } = useTheme();
  const [doc, setDoc] = useState<GameDocument | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);

  useFocusEffect(
    useCallback(() => {
      setDoc(loadCurrentGame());
      const n = consumeStorageNotices();
      setNotice(n.length > 0 ? n[0]!.message : null);
    }, []),
  );

  if (!doc && !notice) return null;

  return (
    <View style={styles.wrap}>
      {notice ? (
        <AppText variant="caption" tone="danger" testID="storage-notice" accessibilityRole="alert">
          {notice}
        </AppText>
      ) : null}
      {doc ? (
        <View
          style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.primary }]}
          testID="resume-card"
        >
          <AppText variant="heading">{describe(doc).title}</AppText>
          <AppText variant="caption" tone="muted" testID="resume-detail">
            {describe(doc).detail}
          </AppText>
          <View style={styles.row}>
            <AppButton
              label="Continue"
              icon="next"
              onPress={() => {
                if (!useGameStore.getState().restore(doc)) {
                  setNotice('This game could not be restored.');
                  return;
                }
                const path = doc.record.mode === 'computer' ? '/game/computer' : '/game/friend';
                router.push({ pathname: path, params: { resume: '1' } });
              }}
              testID="resume-continue"
              style={styles.flex}
            />
            <AppButton
              label="Discard"
              variant="secondary"
              onPress={() => setConfirm(true)}
              testID="resume-discard"
              style={styles.flex}
            />
          </View>
        </View>
      ) : null}
      <AppModal
        visible={confirm}
        title="Discard this game?"
        message="The unfinished game will be deleted. This cannot be undone."
        onDismiss={() => setConfirm(false)}
        testID="discard-dialog"
        actions={[
          { label: 'Cancel', variant: 'secondary', onPress: () => setConfirm(false) },
          {
            label: 'Discard',
            variant: 'danger',
            testID: 'discard-confirm',
            onPress: () => {
              clearCurrentGame();
              setDoc(null);
              setConfirm(false);
            },
          },
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.sm, marginBottom: spacing.md },
  card: {
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radii.lg,
    borderWidth: 2,
  },
  row: { flexDirection: 'row', gap: spacing.sm },
  flex: { flex: 1 },
});
