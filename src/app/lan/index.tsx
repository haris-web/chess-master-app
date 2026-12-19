import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { AppButton } from '@/components/common/AppButton';
import { AppHeader } from '@/components/common/AppHeader';
import { AppModal } from '@/components/common/AppModal';
import { AppText } from '@/components/common/AppText';
import { Screen } from '@/components/common/Screen';
import { ChallengeSheet } from '@/components/lan/ChallengeSheet';
import { IncomingChallengeDialog } from '@/components/lan/IncomingChallengeDialog';
import { ManualConnectSheet } from '@/components/lan/ManualConnectSheet';
import { PlayerList } from '@/components/lan/PlayerList';
import { getLanSession, useLanSnapshot } from '@/features/lan/lanRuntime';
import type { LanPeer } from '@/features/lan/lanTypes';
import { useLanDiscovery } from '@/features/lan/useLanDiscovery';
import { useTheme } from '@/lib/theme/theme';
import { radii, spacing, touchTarget, typography } from '@/lib/theme/tokens';
import { NAME_MAX, useLanStore, validateDisplayName } from '@/store/lanStore';

/** Display name, asked on first use and editable later. */
function NameForm({ initial, onSave }: { initial: string; onSave: (name: string) => void }) {
  const { colors } = useTheme();
  const [name, setName] = useState(initial);
  const error = validateDisplayName(name);
  return (
    <View style={styles.section} testID="lan-name-form">
      <AppText variant="heading">Your name on Wi-Fi</AppText>
      <AppText tone="muted">
        Other players on this network see this name. Nothing else about you is shared.
      </AppText>
      <TextInput
        value={name}
        onChangeText={setName}
        maxLength={NAME_MAX}
        placeholder="e.g. Haris"
        placeholderTextColor={colors.textMuted}
        accessibilityLabel="Display name"
        testID="lan-name-input"
        style={[styles.input, typography.body, { color: colors.text, borderColor: colors.border }]}
      />
      {name.length > 0 && error ? (
        <AppText variant="caption" tone="danger" testID="lan-name-error">
          {error}
        </AppText>
      ) : null}
      <AppButton
        label="Save"
        onPress={() => onSave(name)}
        disabled={error !== null}
        testID="lan-name-save"
      />
    </View>
  );
}

export default function LanLobby() {
  const { colors } = useTheme();
  const displayName = useLanStore((s) => s.displayName);
  const setDisplayName = useLanStore((s) => s.setDisplayName);
  const [editingName, setEditingName] = useState(false);
  const [focused, setFocused] = useState(false);
  const snap = useLanSnapshot();
  const session = getLanSession();
  const named = displayName.length > 0 && !editingName;
  const { peers, error, network, refresh } = useLanDiscovery(focused && named, displayName);
  const [target, setTarget] = useState<LanPeer | null>(null);
  const [manualOpen, setManualOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      return () => {
        setFocused(false);
        getLanSession().stopIfIdle();
      };
    }, []),
  );

  useEffect(() => {
    if (displayName) session.setName(displayName);
  }, [displayName, session]);

  // Open the board when a game starts (also for a challenge accepted from this screen).
  const openedGame = useRef<string | null>(null);
  useEffect(() => {
    const id = snap.game?.gameId ?? null;
    if (focused && id && openedGame.current !== id && session.inGame()) {
      openedGame.current = id;
      router.push('/lan/game');
    }
  }, [focused, snap.game, session]);

  const players = useMemo(() => {
    const byId = new Map<string, LanPeer>();
    for (const p of [...snap.manualPeers, ...peers]) byId.set(p.deviceId, p);
    byId.delete(session.deviceId);
    return [...byId.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [peers, snap.manualPeers, session.deviceId]);

  const onRefresh = () => {
    setRefreshing(true);
    refresh();
    setTimeout(() => setRefreshing(false), 800);
  };

  return (
    <Screen header={<AppHeader title="Play on Wi-Fi" />} testID="lan-screen">
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
      >
        {!named ? (
          <NameForm
            initial={displayName}
            onSave={(name) => {
              setDisplayName(name);
              setEditingName(false);
            }}
          />
        ) : (
          <>
            <View style={styles.nameRow}>
              <AppText style={styles.flex}>
                You appear as <AppText variant="label">{displayName}</AppText>
              </AppText>
              <AppButton
                label="Edit"
                variant="ghost"
                onPress={() => setEditingName(true)}
                testID="lan-name-edit"
              />
            </View>

            {snap.notice ? (
              <AppText tone="primary" testID="lan-notice" accessibilityLiveRegion="polite">
                {snap.notice}
              </AppText>
            ) : null}
            {error ? (
              <AppText variant="caption" tone="danger" testID="lan-error">
                {error}
              </AppText>
            ) : null}

            <AppText variant="overline" tone="muted">
              NEARBY PLAYERS
            </AppText>
            {players.length > 0 ? (
              <PlayerList players={players} onChallenge={setTarget} />
            ) : (
              <View style={[styles.empty, { backgroundColor: colors.surface }]} testID="lan-empty">
                {network && !network.onLocalNetwork ? (
                  <AppText align="center" testID="lan-no-wifi">
                    Connect both phones to the same Wi-Fi or hotspot.
                  </AppText>
                ) : (
                  <AppText align="center" tone="muted">
                    Looking for players… Ask the other player to open Play on Wi-Fi too. Pull down
                    to search again.
                  </AppText>
                )}
              </View>
            )}

            <AppButton
              label="Connect by IP address"
              variant="secondary"
              onPress={() => setManualOpen(true)}
              testID="lan-manual"
            />
            <AppText variant="caption" tone="muted">
              Both phones need this app open on the Wi-Fi screen. No internet is used: phones talk
              directly over the local network.
            </AppText>
          </>
        )}
      </ScrollView>

      <ChallengeSheet
        peer={target}
        onClose={() => setTarget(null)}
        onSend={(tc, color) => {
          const peer = target;
          setTarget(null);
          if (peer) void session.challenge(peer, tc, color);
        }}
      />
      <AppModal
        visible={snap.outgoing !== null}
        title={snap.outgoing ? `Waiting for ${snap.outgoing.peer.name}…` : ''}
        message={
          snap.outgoing
            ? `${snap.outgoing.timeControl.label}. The challenge expires after 30 seconds.`
            : undefined
        }
        testID="challenge-waiting"
        actions={[
          {
            label: 'Cancel',
            variant: 'secondary',
            onPress: () => session.cancelChallenge(),
            testID: 'challenge-cancel',
          },
        ]}
      />
      <IncomingChallengeDialog
        challenge={focused ? snap.incoming : null}
        onAccept={() => session.acceptChallenge()}
        onDecline={() => session.declineChallenge()}
      />
      <ManualConnectSheet
        visible={manualOpen}
        ownAddress={network?.address ?? null}
        onClose={() => setManualOpen(false)}
        onConnect={async (host) => {
          try {
            await session.start();
            await session.connectManual(host);
            return null;
          } catch (e) {
            return e instanceof Error ? e.message : 'Could not connect';
          }
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { gap: spacing.md, paddingVertical: spacing.md },
  section: { gap: spacing.sm },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  flex: { flex: 1 },
  input: {
    minHeight: touchTarget,
    borderWidth: 1,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
  },
  empty: { padding: spacing.lg, borderRadius: radii.lg },
});
