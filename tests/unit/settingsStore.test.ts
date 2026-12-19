import { readJSON, StorageKeys, writeJSON } from '@/lib/storage/storage';
import { defaultSettings, SETTINGS_VERSION, useSettingsStore } from '@/store/settingsStore';

type Persisted = { state: Record<string, unknown>; version: number };

describe('settingsStore', () => {
  it('writes changes to persistent storage', () => {
    useSettingsStore.getState().setThemeMode('dark');
    useSettingsStore.getState().setBoardTheme('walnut');
    const saved = readJSON<Persisted>(StorageKeys.settings);
    expect(saved?.state).toEqual({ ...defaultSettings, themeMode: 'dark', boardTheme: 'walnut' });
    expect(saved?.version).toBe(SETTINGS_VERSION);
  });

  it('restores persisted settings on rehydrate (simulated app restart)', async () => {
    writeJSON(StorageKeys.settings, {
      state: { onboardingDone: true, themeMode: 'light', boardTheme: 'slate' },
      version: SETTINGS_VERSION,
    });
    await useSettingsStore.persist.rehydrate();
    const s = useSettingsStore.getState();
    expect(s.onboardingDone).toBe(true);
    expect(s.themeMode).toBe('light');
    expect(s.boardTheme).toBe('slate');
  });

  it('fills missing fields with defaults when migrating an older version', async () => {
    writeJSON(StorageKeys.settings, { state: { themeMode: 'dark' }, version: 0 });
    await useSettingsStore.persist.rehydrate();
    const s = useSettingsStore.getState();
    expect(s.themeMode).toBe('dark');
    expect(s.boardTheme).toBe(defaultSettings.boardTheme);
    expect(s.onboardingDone).toBe(false);
  });

  it('completes onboarding and keeps it completed after a settings reset', () => {
    const s = useSettingsStore.getState();
    s.completeOnboarding();
    s.setThemeMode('dark');
    useSettingsStore.getState().resetSettings();
    expect(useSettingsStore.getState()).toMatchObject({
      onboardingDone: true,
      themeMode: 'system',
      boardTheme: 'jade',
    });
  });

  it('persists gameplay preferences', () => {
    useSettingsStore.getState().setGameplay({ autoQueen: true, animationSpeed: 'fast' });
    const saved = readJSON<Persisted>(StorageKeys.settings);
    expect(saved?.state).toMatchObject({ autoQueen: true, animationSpeed: 'fast' });
  });

  it('returns to first-launch state', () => {
    useSettingsStore.getState().completeOnboarding();
    useSettingsStore.getState().resetToFirstLaunch();
    expect(useSettingsStore.getState().onboardingDone).toBe(false);
  });
});
