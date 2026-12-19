import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import * as Haptics from 'expo-haptics';

import { gameEvents } from '@/features/game/gameEvents';
import type { MoveRecord } from '@/features/game/gameTypes';
import { useSettingsStore, type SoundEvent } from '@/store/settingsStore';

type SoundName = SoundEvent | 'lowTime' | 'error';

const SOURCES: Record<SoundName, number> = {
  move: require('../../../assets/sounds/move.wav'),
  capture: require('../../../assets/sounds/capture.wav'),
  check: require('../../../assets/sounds/check.wav'),
  castle: require('../../../assets/sounds/castle.wav'),
  promote: require('../../../assets/sounds/promote.wav'),
  gameEnd: require('../../../assets/sounds/game-end.wav'),
  lowTime: require('../../../assets/sounds/low-time.wav'),
  error: require('../../../assets/sounds/error.wav'),
};

const players = new Map<SoundName, AudioPlayer>();
let modeSet = false;

/** Creates the players once (small bundled WAVs); later plays reuse them. */
export function preloadSounds(): void {
  if (!modeSet) {
    modeSet = true;
    // Mix with other audio and respect the silent switch; never take focus.
    setAudioModeAsync({ playsInSilentMode: false, interruptionMode: 'mixWithOthers' }).catch(
      () => undefined,
    );
  }
  for (const name of Object.keys(SOURCES) as SoundName[]) {
    if (players.has(name)) continue;
    try {
      players.set(name, createAudioPlayer(SOURCES[name]));
    } catch {
      // Audio unavailable (e.g. no output device): feedback stays silent.
    }
  }
}

/** Frees the native players (used when the app goes to the background for long). */
export function releaseSounds(): void {
  for (const p of players.values()) {
    try {
      p.remove();
    } catch {
      // Already released.
    }
  }
  players.clear();
}

function play(name: SoundName): void {
  const s = useSettingsStore.getState();
  if (!s.soundEnabled) return;
  if (name !== 'lowTime' && name !== 'error' && !s.sounds[name]) return;
  if (!players.has(name)) preloadSounds();
  const p = players.get(name);
  if (!p) return;
  try {
    p.seekTo(0).catch(() => undefined);
    p.play();
  } catch {
    // Ignore playback errors; sound is optional feedback.
  }
}

function haptic(kind: 'selection' | 'light' | 'medium' | 'success' | 'warning' | 'error'): void {
  if (!useSettingsStore.getState().hapticsEnabled) return;
  const run = async () => {
    switch (kind) {
      case 'selection':
        return Haptics.selectionAsync();
      case 'light':
        return Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      case 'medium':
        return Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      case 'success':
        return Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      case 'warning':
        return Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
      case 'error':
        return Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    }
  };
  run().catch(() => undefined);
}

/** Which sound a move makes: check > promotion > castling > capture > move. */
export function soundForMove(m: Pick<MoveRecord, 'san' | 'flags'>): SoundEvent {
  if (m.san.includes('+') || m.san.includes('#')) return 'check';
  if (m.flags.promotion) return 'promote';
  if (m.flags.kingsideCastle || m.flags.queensideCastle) return 'castle';
  if (m.flags.capture) return 'capture';
  return 'move';
}

export const feedback = {
  move(m: Pick<MoveRecord, 'san' | 'flags'>, own: boolean): void {
    const sound = soundForMove(m);
    play(sound);
    if (!own) return;
    if (sound === 'promote') haptic('success');
    else if (m.flags.capture) haptic('medium');
    else haptic('light');
  },
  select(): void {
    haptic('selection');
  },
  invalid(): void {
    play('error');
    haptic('error');
  },
  gameEnd(): void {
    play('gameEnd');
    haptic('success');
  },
  lowTime(): void {
    if (!useSettingsStore.getState().lowTimeWarning) return;
    play('lowTime');
    haptic('warning');
  },
};

let installed: (() => void) | null = null;

/** Connects game events from every board to sounds and haptics. Idempotent. */
export function installFeedback(): () => void {
  if (installed) return installed;
  const off = gameEvents.on((e) => {
    switch (e.type) {
      case 'move':
        feedback.move(e.move, e.own);
        break;
      case 'select':
        feedback.select();
        break;
      case 'illegal':
        feedback.invalid();
        break;
      case 'lowTime':
        // Only your own clock warns (not the computer's or the Wi-Fi opponent's).
        if (e.own) feedback.lowTime();
        break;
      case 'gameEnd':
        feedback.gameEnd();
        break;
      default:
        break;
    }
  });
  installed = () => {
    off();
    installed = null;
  };
  return installed;
}
