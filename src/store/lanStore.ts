import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { randomId } from '@/features/lan/protocol';
import { StorageKeys, zustandStorage } from '@/lib/storage/storage';

/**
 * Wi-Fi identity: a display name the player chooses and a random device id.
 * Nothing else about the player is ever shared on the network.
 */
interface LanIdentityState {
  displayName: string;
  deviceId: string;
  setDisplayName: (name: string) => void;
}

export const NAME_MIN = 2;
export const NAME_MAX = 20;

/** Returns an error message, or null when the name is fine. */
export function validateDisplayName(raw: string): string | null {
  const name = raw.trim();
  if (name.length < NAME_MIN) return `Use at least ${NAME_MIN} characters`;
  if (name.length > NAME_MAX) return `Use at most ${NAME_MAX} characters`;
  return null;
}

export const useLanStore = create<LanIdentityState>()(
  persist(
    (set) => ({
      displayName: '',
      deviceId: randomId(16),
      setDisplayName: (name) => set({ displayName: name.trim() }),
    }),
    {
      name: StorageKeys.lan,
      version: 1,
      storage: createJSONStorage(() => zustandStorage),
      partialize: (s) => ({ displayName: s.displayName, deviceId: s.deviceId }),
    },
  ),
);
