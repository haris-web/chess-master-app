import { createAudioPlayer } from 'expo-audio';
import * as Haptics from 'expo-haptics';

import { feedback, installFeedback, soundForMove } from '@/features/feedback/feedback';
import { gameEvents } from '@/features/game/gameEvents';
import { createGameStore } from '@/store/gameStore';
import { useSettingsStore } from '@/store/settingsStore';

const flags = {
  capture: false,
  enPassant: false,
  kingsideCastle: false,
  queensideCastle: false,
  promotion: false,
  bigPawn: false,
};

describe('feedback', () => {
  afterEach(() => {
    useSettingsStore.getState().resetSettings();
    jest.clearAllMocks();
  });

  it('chooses the move sound by priority', () => {
    expect(soundForMove({ san: 'e4', flags })).toBe('move');
    expect(soundForMove({ san: 'exd5', flags: { ...flags, capture: true } })).toBe('capture');
    expect(soundForMove({ san: 'Bxf7+', flags: { ...flags, capture: true } })).toBe('check');
    expect(soundForMove({ san: 'O-O', flags: { ...flags, kingsideCastle: true } })).toBe('castle');
    expect(soundForMove({ san: 'e8=Q', flags: { ...flags, promotion: true } })).toBe('promote');
  });

  it('plays sounds and haptics for moves on any board, respecting settings', () => {
    const off = installFeedback();
    const store = createGameStore();
    store.getState().newGame({ mode: 'friend' });
    store.getState().selectSquare('e2');
    expect(Haptics.selectionAsync).toHaveBeenCalled();
    store.getState().selectSquare('e4');
    const player = (createAudioPlayer as jest.Mock).mock.results[0]!.value as { play: jest.Mock };
    expect(player.play).toHaveBeenCalled();
    expect(Haptics.impactAsync).toHaveBeenCalled();
    jest.clearAllMocks();
    useSettingsStore.getState().setGameplay({ soundEnabled: false, hapticsEnabled: false });
    store.getState().selectSquare('e7');
    store.getState().selectSquare('e5');
    expect(player.play).not.toHaveBeenCalled();
    expect(Haptics.impactAsync).not.toHaveBeenCalled();
    off();
  });

  it('low-time warning respects its own setting', () => {
    useSettingsStore.getState().setGameplay({ lowTimeWarning: false });
    feedback.lowTime();
    expect(Haptics.notificationAsync).not.toHaveBeenCalled();
    useSettingsStore.getState().setGameplay({ lowTimeWarning: true });
    feedback.lowTime();
    expect(Haptics.notificationAsync).toHaveBeenCalled();
    expect(gameEvents).toBeDefined();
  });
});
