import { useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';

import { AppModal } from '@/components/common/AppModal';
import { AppText } from '@/components/common/AppText';
import { LAN_PORT } from '@/features/lan/lanTypes';
import { useTheme } from '@/lib/theme/theme';
import { radii, spacing, touchTarget, typography } from '@/lib/theme/tokens';

interface ManualConnectSheetProps {
  visible: boolean;
  ownAddress: string | null;
  onConnect: (host: string) => Promise<string | null>;
  onClose: () => void;
}

const IPV4 = /^(25[0-5]|2[0-4]\d|1?\d?\d)(\.(25[0-5]|2[0-4]\d|1?\d?\d)){3}$/;

/** Connect by IP address when discovery is blocked on the network. */
export function ManualConnectSheet({
  visible,
  ownAddress,
  onConnect,
  onClose,
}: ManualConnectSheetProps) {
  const { colors } = useTheme();
  const [host, setHost] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const connect = async () => {
    const h = host.trim();
    if (!IPV4.test(h)) {
      setError('Enter an address like 192.168.1.23');
      return;
    }
    if (busy) return;
    setBusy(true);
    setError(null);
    const err = await onConnect(h);
    setBusy(false);
    if (err) setError(err);
    else {
      setHost('');
      onClose();
    }
  };

  return (
    <AppModal
      visible={visible}
      title="Connect by IP address"
      onDismiss={onClose}
      testID="manual-connect"
      actions={[
        { label: 'Close', variant: 'ghost', onPress: onClose },
        {
          label: busy ? 'Connecting…' : 'Connect',
          variant: 'primary',
          onPress: () => void connect(),
          testID: 'manual-connect-go',
        },
      ]}
    >
      <View style={styles.body}>
        <AppText>
          This phone:{' '}
          <AppText variant="label" selectable testID="own-address">
            {ownAddress ? `${ownAddress} (port ${LAN_PORT})` : 'not on Wi-Fi'}
          </AppText>
        </AppText>
        <AppText variant="caption" tone="muted">
          Type the address shown on the other phone.
        </AppText>
        <TextInput
          value={host}
          onChangeText={setHost}
          placeholder="192.168.1.23"
          placeholderTextColor={colors.textMuted}
          keyboardType="numeric"
          autoCorrect={false}
          accessibilityLabel="Other phone's IP address"
          testID="manual-host"
          style={[
            styles.input,
            typography.body,
            { color: colors.text, borderColor: colors.border },
          ]}
        />
        {error ? (
          <AppText variant="caption" tone="danger" testID="manual-error" accessibilityRole="alert">
            {error}
          </AppText>
        ) : null}
        <AppText variant="caption" tone="muted">
          Guest networks and some routers stop devices from seeing each other (“client isolation”).
          If players do not appear, turn on a hotspot on one phone and connect the other phone to
          it.
        </AppText>
      </View>
    </AppModal>
  );
}

const styles = StyleSheet.create({
  body: { gap: spacing.sm },
  input: {
    minHeight: touchTarget,
    borderWidth: 1,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
  },
});
