import type { ReactNode } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';

import { useTheme } from '@/lib/theme/theme';
import { elevation, radii, spacing } from '@/lib/theme/tokens';

import { AppButton, type ButtonVariant } from './AppButton';
import { AppText } from './AppText';

export interface ModalAction {
  label: string;
  onPress: () => void;
  variant?: ButtonVariant;
  testID?: string;
}

interface AppModalProps {
  visible: boolean;
  title: string;
  message?: string;
  children?: ReactNode;
  actions: ModalAction[];
  /** Back button / backdrop tap. Omit to make the dialog non-dismissable. */
  onDismiss?: () => void;
  testID?: string;
}

export function AppModal({
  visible,
  title,
  message,
  children,
  actions,
  onDismiss,
  testID,
}: AppModalProps) {
  const { colors } = useTheme();
  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={onDismiss ?? (() => undefined)}
    >
      <View style={[styles.backdrop, { backgroundColor: colors.overlay }]}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onDismiss}
          accessibilityLabel="Close dialog"
          accessible={onDismiss !== undefined}
        />
        <View
          testID={testID}
          accessibilityViewIsModal
          style={[styles.card, { backgroundColor: colors.surface }, elevation(3, colors.shadow)]}
        >
          <AppText variant="title" accessibilityRole="header">
            {title}
          </AppText>
          {message ? (
            <AppText tone="muted" style={styles.message}>
              {message}
            </AppText>
          ) : null}
          {children}
          <View style={styles.actions}>
            {actions.map((a) => (
              <AppButton
                key={a.label}
                label={a.label}
                onPress={a.onPress}
                variant={a.variant ?? 'secondary'}
                testID={a.testID}
                style={styles.action}
              />
            ))}
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.xl },
  card: {
    width: '100%',
    maxWidth: 400,
    borderRadius: radii.xl,
    padding: spacing.xl,
    gap: spacing.md,
  },
  message: { marginTop: -spacing.xs },
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'flex-end',
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
  action: { paddingHorizontal: spacing.lg },
});
