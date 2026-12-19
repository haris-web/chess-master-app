import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { StorageKeys, zustandStorage } from '@/lib/storage/storage';
import type { BoardThemeId } from '@/lib/theme/boardThemes';

export type ThemeMode = 'system' | 'light' | 'dark';
export type PieceSetId = 'cburnett' | 'ivory' | 'minimal';
export type SoundEvent = 'move' | 'capture' | 'check' | 'castle' | 'promote' | 'gameEnd';
export const SOUND_EVENTS: SoundEvent[] = [
  'move',
  'capture',
  'check',
  'castle',
  'promote',
  'gameEnd',
];
export type AnimationSpeed = 'off' | 'fast' | 'normal' | 'slow';

export const ANIMATION_MS: Record<AnimationSpeed, number> = {
  off: 0,
  fast: 120,
  normal: 180,
  slow: 280,
};

export interface SettingsState {
  onboardingDone: boolean;
  themeMode: ThemeMode;
  boardTheme: BoardThemeId;
  pieceSet: PieceSetId;
  /** Gameplay preferences. */
  showLegalMoves: boolean;
  showCoordinates: boolean;
  autoQueen: boolean;
  autoFlip: boolean;
  animationSpeed: AnimationSpeed;
  /** Moves wait for Confirm before they are played (games only). */
  confirmMoves: boolean;
  /** Feedback. */
  soundEnabled: boolean;
  hapticsEnabled: boolean;
  lowTimeWarning: boolean;
  /** Each sound can be switched off on its own. */
  sounds: Record<SoundEvent, boolean>;
  /** Last choices on the vs Computer setup sheet. */
  computerLevel: number;
  computerColor: 'w' | 'b' | 'random';
  /** Last time control id on the setup sheets ('none' = untimed). */
  timeControl: string;
}

type Gameplay = Pick<
  SettingsState,
  | 'showLegalMoves'
  | 'showCoordinates'
  | 'autoQueen'
  | 'autoFlip'
  | 'animationSpeed'
  | 'confirmMoves'
  | 'pieceSet'
  | 'soundEnabled'
  | 'hapticsEnabled'
  | 'lowTimeWarning'
  | 'sounds'
  | 'computerLevel'
  | 'computerColor'
  | 'timeControl'
>;

export interface SettingsActions {
  completeOnboarding: () => void;
  setThemeMode: (mode: ThemeMode) => void;
  setBoardTheme: (id: BoardThemeId) => void;
  setGameplay: (patch: Partial<Gameplay>) => void;
  /** Restores defaults but keeps onboarding completed. */
  resetSettings: () => void;
  /** Restores the first-launch state (used by "Reset all application data"). */
  resetToFirstLaunch: () => void;
}

export const defaultSettings: SettingsState = {
  onboardingDone: false,
  themeMode: 'system',
  boardTheme: 'jade',
  pieceSet: 'cburnett',
  showLegalMoves: true,
  showCoordinates: true,
  autoQueen: false,
  autoFlip: false,
  animationSpeed: 'normal',
  confirmMoves: false,
  soundEnabled: true,
  hapticsEnabled: true,
  lowTimeWarning: true,
  sounds: { move: true, capture: true, check: true, castle: true, promote: true, gameEnd: true },
  computerLevel: 3,
  computerColor: 'w',
  timeControl: 'none',
};

/**
 * v1: onboarding/theme/board. v2: piece set + gameplay. v3: feedback, computer
 * and clock choices. v4: confirm moves, low-time warning, per-event sounds.
 */
export const SETTINGS_VERSION = 4;

function pickState(s: SettingsState & SettingsActions): SettingsState {
  const out = {} as Record<keyof SettingsState, unknown>;
  for (const key of Object.keys(defaultSettings) as (keyof SettingsState)[]) out[key] = s[key];
  return out as SettingsState;
}

export const useSettingsStore = create<SettingsState & SettingsActions>()(
  persist(
    (set) => ({
      ...defaultSettings,
      completeOnboarding: () => set({ onboardingDone: true }),
      setThemeMode: (themeMode) => set({ themeMode }),
      setBoardTheme: (boardTheme) => set({ boardTheme }),
      setGameplay: (patch) => set(patch),
      resetSettings: () => set({ ...defaultSettings, onboardingDone: true }),
      resetToFirstLaunch: () => set({ ...defaultSettings }),
    }),
    {
      name: StorageKeys.settings,
      version: SETTINGS_VERSION,
      storage: createJSONStorage(() => zustandStorage),
      partialize: pickState,
      // Older versions gain the new fields with their defaults; known fields are kept.
      migrate: (persisted) => {
        const p = (persisted ?? {}) as Partial<SettingsState>;
        return {
          ...defaultSettings,
          ...p,
          sounds: { ...defaultSettings.sounds, ...(p.sounds ?? {}) },
        };
      },
    },
  ),
);
