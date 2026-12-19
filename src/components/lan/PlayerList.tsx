import { Pressable, StyleSheet, View } from 'react-native';

import { AppText } from '@/components/common/AppText';
import { Icon } from '@/components/common/Icon';
import { PROTOCOL_VERSION, type LanPeer } from '@/features/lan/lanTypes';
import { useTheme } from '@/lib/theme/theme';
import { radii, spacing, touchTarget } from '@/lib/theme/tokens';

interface PlayerListProps {
  players: LanPeer[];
  onChallenge: (peer: LanPeer) => void;
}

/** Nearby players. Busy players and other app versions cannot be challenged. */
export function PlayerList({ players, onChallenge }: PlayerListProps) {
  const { colors } = useTheme();
  return (
    <View style={[styles.list, { backgroundColor: colors.surface }]} testID="lan-player-list">
      {players.map((p, i) => {
        const otherVersion = p.protocolVersion !== PROTOCOL_VERSION;
        const busy = p.status === 'busy';
        const disabled = otherVersion || busy;
        const detail = otherVersion
          ? `Different app version (${p.appVersion || 'unknown'}) — update both apps to play`
          : busy
            ? 'Busy in a game'
            : p.manual
              ? `Available · ${p.host}`
              : 'Available';
        return (
          <Pressable
            key={p.deviceId}
            onPress={() => onChallenge(p)}
            disabled={disabled}
            accessibilityRole="button"
            accessibilityLabel={`${p.name}. ${detail}`}
            accessibilityHint={disabled ? undefined : 'Opens the challenge options'}
            accessibilityState={{ disabled }}
            testID={`lan-player-${p.deviceId}`}
            style={({ pressed }) => [
              styles.row,
              i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
              pressed && { backgroundColor: colors.surfaceAlt },
            ]}
          >
            <View
              style={[
                styles.dot,
                { backgroundColor: disabled ? colors.textMuted : colors.success },
              ]}
            />
            <View style={styles.text}>
              <AppText variant="label">{p.name}</AppText>
              <AppText variant="caption" tone={otherVersion ? 'danger' : 'muted'}>
                {detail}
              </AppText>
            </View>
            {!disabled ? <Icon name="chevron-right" color={colors.textMuted} /> : null}
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { borderRadius: radii.lg, overflow: 'hidden' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: touchTarget + 12,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  dot: { width: 10, height: 10, borderRadius: 5 },
  text: { flex: 1, gap: 2 },
});
