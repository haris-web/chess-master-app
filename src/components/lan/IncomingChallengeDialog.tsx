import { AppModal } from '@/components/common/AppModal';
import type { IncomingChallenge } from '@/features/lan/lanSession';

/** "Ana challenges you — 5 + 0, you play Black". */
export function describeChallenge(c: IncomingChallenge): string {
  const yourColor =
    c.color === 'random' ? 'colours are random' : `you play ${c.color === 'w' ? 'Black' : 'White'}`;
  return `${c.from.name} challenges you — ${c.timeControl.label}, ${yourColor}`;
}

interface IncomingChallengeDialogProps {
  challenge: IncomingChallenge | null;
  onAccept: () => void;
  onDecline: () => void;
}

export function IncomingChallengeDialog({
  challenge,
  onAccept,
  onDecline,
}: IncomingChallengeDialogProps) {
  return (
    <AppModal
      visible={challenge !== null}
      title="New challenge"
      message={challenge ? describeChallenge(challenge) : undefined}
      onDismiss={onDecline}
      testID="incoming-challenge"
      actions={[
        { label: 'Decline', variant: 'secondary', onPress: onDecline, testID: 'incoming-decline' },
        { label: 'Accept', variant: 'primary', onPress: onAccept, testID: 'incoming-accept' },
      ]}
    />
  );
}
