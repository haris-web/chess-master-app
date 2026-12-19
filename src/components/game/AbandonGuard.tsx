import { useState } from 'react';

import { AppModal } from '@/components/common/AppModal';
import { abandonCurrentGame } from '@/features/game/autoSave';
import { hasCurrentGame } from '@/features/game/gamePersistence';

/**
 * Wraps "Start game": when an unfinished game is stored, asks first and keeps
 * that game in Saved Games as abandoned.
 */
export function useAbandonGuard() {
  const [pending, setPending] = useState<(() => void) | null>(null);

  const guard = (start: () => void) => {
    if (hasCurrentGame()) setPending(() => start);
    else start();
  };

  const dialog = (
    <AppModal
      visible={pending !== null}
      title="Abandon current game?"
      message="Your unfinished game will be kept in Saved Games as abandoned."
      onDismiss={() => setPending(null)}
      testID="abandon-dialog"
      actions={[
        { label: 'Cancel', variant: 'secondary', onPress: () => setPending(null) },
        {
          label: 'Start new game',
          variant: 'danger',
          testID: 'abandon-confirm',
          onPress: () => {
            const start = pending;
            setPending(null);
            abandonCurrentGame();
            start?.();
          },
        },
      ]}
    />
  );

  return { guard, dialog };
}
