import { fireEvent, screen } from '@testing-library/react-native';
import { renderRouter } from 'expo-router/testing-library';
import { homeFeatures } from '@/lib/constants/features';

import RootLayout from '@/app/_layout';
import HomeScreen from '@/app/index';
import OnboardingScreen from '@/app/onboarding';
import SettingsScreen from '@/app/settings/index';
import StatsScreen from '@/app/stats/index';
import { readJSON, StorageKeys } from '@/lib/storage/storage';
import { useSettingsStore } from '@/store/settingsStore';

const routes = {
  _layout: RootLayout,
  index: HomeScreen,
  onboarding: OnboardingScreen,
  'settings/index': SettingsScreen,
  'stats/index': StatsScreen,
};

describe('first launch and onboarding', () => {
  it('sends a first-time user to onboarding', async () => {
    await renderRouter(routes, { initialUrl: '/' });
    expect(screen).toHavePathname('/onboarding');
    expect(screen.getByText('Play the computer')).toBeOnTheScreen();
  });

  it('Skip completes onboarding, persists it and opens home', async () => {
    await renderRouter(routes, { initialUrl: '/' });
    await fireEvent.press(screen.getByTestId('onboarding-skip'));
    expect(screen).toHavePathname('/');
    expect(screen.getByTestId('home-screen')).toBeOnTheScreen();
    expect(useSettingsStore.getState().onboardingDone).toBe(true);
    expect(
      readJSON<{ state: { onboardingDone: boolean } }>(StorageKeys.settings)?.state.onboardingDone,
    ).toBe(true);
  });

  it('Next walks the slides and Get started finishes', async () => {
    await renderRouter(routes, { initialUrl: '/onboarding' });
    await fireEvent.press(screen.getByTestId('onboarding-next'));
    await fireEvent.press(screen.getByTestId('onboarding-next'));
    expect(screen.getByText('Get started')).toBeOnTheScreen();
    expect(screen.queryByTestId('onboarding-skip')).toBeNull();
    await fireEvent.press(screen.getByTestId('onboarding-next'));
    expect(screen).toHavePathname('/');
  });

  it('does not show onboarding again once completed', async () => {
    useSettingsStore.getState().completeOnboarding();
    await renderRouter(routes, { initialUrl: '/' });
    expect(screen).toHavePathname('/');
    expect(screen.getByText('Chess Master')).toBeOnTheScreen();
  });
});

describe('home navigation', () => {
  beforeEach(() => useSettingsStore.getState().completeOnboarding());

  it('shows the profile summary with the local rating', async () => {
    await renderRouter(routes, { initialUrl: '/' });
    expect(screen.getByText('LOCAL RATING')).toBeOnTheScreen();
    expect(screen.getByText('1200')).toBeOnTheScreen();
  });

  it('opens Statistics and Settings', async () => {
    await renderRouter(routes, { initialUrl: '/' });
    await fireEvent.press(screen.getByTestId('home-stats'));
    expect(screen).toHavePathname('/stats');
    expect(screen.getByText('No games yet')).toBeOnTheScreen();

    await fireEvent.press(screen.getByLabelText('Go back'));
    expect(screen).toHavePathname('/');

    await fireEvent.press(screen.getByTestId('home-settings'));
    expect(screen).toHavePathname('/settings');
  });

  it('marks features that are not built yet as disabled instead of linking to them', async () => {
    await renderRouter(routes, { initialUrl: '/' });
    for (const f of homeFeatures) {
      if (f.available) expect(screen.getByTestId(`home-${f.id}`)).not.toBeDisabled();
      else expect(screen.getByTestId(`home-${f.id}`)).toBeDisabled();
    }
    const unavailable = homeFeatures.find((f) => !f.available);
    if (unavailable) {
      await fireEvent.press(screen.getByTestId(`home-${unavailable.id}`));
      expect(screen).toHavePathname('/');
    }
    expect(screen.getByTestId('home-friend')).not.toBeDisabled();
    expect(screen.getByTestId('home-computer')).not.toBeDisabled();
  });
});

describe('settings', () => {
  beforeEach(() => useSettingsStore.getState().completeOnboarding());

  it('persists the theme and board selection', async () => {
    await renderRouter(routes, { initialUrl: '/settings' });
    await fireEvent.press(screen.getByTestId('segment-dark'));
    await fireEvent.press(screen.getByTestId('board-walnut'));
    expect(screen.getByTestId('segment-dark')).toBeChecked();
    const saved = readJSON<{ state: { themeMode: string; boardTheme: string } }>(
      StorageKeys.settings,
    );
    expect(saved?.state).toMatchObject({ themeMode: 'dark', boardTheme: 'walnut' });
  });

  it('asks for confirmation before a destructive reset and can be cancelled', async () => {
    await renderRouter(routes, { initialUrl: '/settings' });
    await fireEvent.press(screen.getByTestId('segment-dark'));
    await fireEvent.press(screen.getByTestId('reset-settings'));
    expect(screen.getByText('Reset settings?')).toBeOnTheScreen();
    await fireEvent.press(screen.getByText('Cancel'));
    expect(useSettingsStore.getState().themeMode).toBe('dark');
  });

  it('reset all data returns to onboarding', async () => {
    await renderRouter(routes, { initialUrl: '/settings' });
    await fireEvent.press(screen.getByTestId('reset-all'));
    await fireEvent.press(screen.getByTestId('reset-confirm'));
    expect(screen).toHavePathname('/onboarding');
    expect(useSettingsStore.getState().onboardingDone).toBe(false);
  });
});
