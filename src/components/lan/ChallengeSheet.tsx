import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { AppButton } from '@/components/common/AppButton';
import { AppModal } from '@/components/common/AppModal';
import { AppText } from '@/components/common/AppText';
import { TimeControlPicker } from '@/components/game/TimeControlPicker';
import type { TimeControl } from '@/features/clock/clockTypes';
import { timeControlFromId } from '@/features/clock/timeControls';
import type { ColorPick, LanPeer, TimeControlSpec } from '@/features/lan/lanTypes';
import { spacing } from '@/lib/theme/tokens';

interface ChallengeSheetProps {
  peer: LanPeer | null;
  onSend: (timeControl: TimeControlSpec, color: ColorPick) => void;
  onClose: () => void;
}

const COLORS: { value: ColorPick; label: string }[] = [
  { value: 'w', label: 'White' },
  { value: 'random', label: 'Random' },
  { value: 'b', label: 'Black' },
];

export function toSpec(tc: TimeControl): TimeControlSpec {
  return { id: tc.id, label: tc.label, initialMs: tc.initialMs, incrementMs: tc.incrementMs };
}

/** Time control and colour for a challenge. */
export function ChallengeSheet({ peer, onSend, onClose }: ChallengeSheetProps) {
  const [tc, setTc] = useState<TimeControl>(() => timeControlFromId('blitz-5+0'));
  const [color, setColor] = useState<ColorPick>('random');
  return (
    <AppModal
      visible={peer !== null}
      title={peer ? `Challenge ${peer.name}` : ''}
      onDismiss={onClose}
      testID="challenge-sheet"
      actions={[
        { label: 'Cancel', variant: 'ghost', onPress: onClose },
        {
          label: 'Send challenge',
          variant: 'primary',
          onPress: () => onSend(toSpec(tc), color),
          testID: 'challenge-send',
        },
      ]}
    >
      <ScrollView style={styles.scroll} contentContainerStyle={styles.body}>
        <AppText variant="label">You play</AppText>
        <View style={styles.row} accessibilityRole="radiogroup">
          {COLORS.map((c) => (
            <AppButton
              key={c.value}
              label={c.label}
              variant={color === c.value ? 'primary' : 'secondary'}
              onPress={() => setColor(c.value)}
              testID={`challenge-color-${c.value}`}
              style={styles.flex}
            />
          ))}
        </View>
        <AppText variant="label">Time control</AppText>
        <TimeControlPicker value={tc} onChange={setTc} />
      </ScrollView>
    </AppModal>
  );
}

const styles = StyleSheet.create({
  scroll: { maxHeight: 420 },
  body: { gap: spacing.sm },
  row: { flexDirection: 'row', gap: spacing.xs },
  flex: { flex: 1 },
});
