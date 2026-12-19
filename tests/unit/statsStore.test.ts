import { listKeys, StorageKeys } from '@/lib/storage/storage';
import { resetAllData, resetStatistics } from '@/features/settings/resetService';
import { useSettingsStore } from '@/store/settingsStore';
import { gamesPlayed, INITIAL_RATING, useStatsStore, winRate } from '@/store/statsStore';

describe('stats helpers', () => {
  it('counts games and win rate', () => {
    expect(gamesPlayed({ wins: 2, losses: 1, draws: 1 })).toBe(4);
    expect(winRate({ wins: 2, losses: 1, draws: 1 })).toBe(50);
    expect(winRate({ wins: 0, losses: 0, draws: 0 })).toBeNull();
  });
});

describe('reset service', () => {
  it('resets statistics to the initial rating', () => {
    useStatsStore.setState({ rating: 1500, totals: { wins: 3, losses: 0, draws: 0 } });
    resetStatistics();
    expect(useStatsStore.getState().rating).toBe(INITIAL_RATING);
    expect(gamesPlayed(useStatsStore.getState().totals)).toBe(0);
  });

  it('reset all data wipes storage and shows onboarding again', () => {
    useSettingsStore.getState().completeOnboarding();
    useSettingsStore.getState().setThemeMode('dark');
    useStatsStore.setState({ rating: 1400 });
    expect(listKeys()).toEqual(expect.arrayContaining([StorageKeys.settings, StorageKeys.stats]));

    resetAllData();

    expect(useSettingsStore.getState()).toMatchObject({
      onboardingDone: false,
      themeMode: 'system',
    });
    expect(useStatsStore.getState().rating).toBe(INITIAL_RATING);
    // Stores re-persist their (default) state; nothing else may survive.
    expect(listKeys().sort()).toEqual(
      [StorageKeys.settings, StorageKeys.stats, StorageKeys.puzzles].sort(),
    );
  });
});
