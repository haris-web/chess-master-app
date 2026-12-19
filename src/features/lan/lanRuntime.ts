import { useSyncExternalStore } from 'react';

import { useGameStore } from '@/store/gameStore';
import { useLanStore } from '@/store/lanStore';

import { LanSession, type LanSnapshot } from './lanSession';
import { createTcpTransport } from './transport';

export const APP_VERSION = '1.0.0';

let session: LanSession | null = null;

/** The app's single Wi-Fi session (created on first use). */
export function getLanSession(): LanSession {
  if (!session) {
    const { deviceId, displayName } = useLanStore.getState();
    session = new LanSession({
      identity: { deviceId, name: displayName || 'Player' },
      transport: createTcpTransport(),
      store: useGameStore,
      appVersion: APP_VERSION,
    });
  }
  return session;
}

export function useLanSnapshot(): LanSnapshot {
  const s = getLanSession();
  return useSyncExternalStore(s.subscribe, s.getSnapshot, s.getSnapshot);
}
