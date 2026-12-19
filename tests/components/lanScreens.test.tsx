import { act, fireEvent, screen } from '@testing-library/react-native';
import { renderRouter } from 'expo-router/testing-library';

import RootLayout from '@/app/_layout';
import HomeScreen from '@/app/index';
import LanGameScreen from '@/app/lan/game';
import LanLobby from '@/app/lan/index';
import OnboardingScreen from '@/app/onboarding';
import { createMemoryBackend } from '@/lib/storage/memoryStorage';
import { setStorageBackend } from '@/lib/storage/storage';
import { useLanStore } from '@/store/lanStore';
import { useSettingsStore } from '@/store/settingsStore';

const routes = {
  _layout: RootLayout,
  index: HomeScreen,
  onboarding: OnboardingScreen,
  'lan/index': LanLobby,
  'lan/game': LanGameScreen,
};

beforeEach(async () => {
  setStorageBackend(createMemoryBackend());
  await act(() => useSettingsStore.getState().completeOnboarding());
  useLanStore.setState({ displayName: '' });
});
afterAll(() => setStorageBackend(null));

describe('Play on Wi-Fi screens', () => {
  it('Home opens Play on Wi-Fi, which asks for a name first', async () => {
    await renderRouter(routes, { initialUrl: '/' });
    await fireEvent.press(screen.getByText('Play on Wi-Fi'));
    expect(screen).toHavePathname('/lan');
    expect(screen.getByTestId('lan-name-form')).toBeOnTheScreen();
    expect(screen.getByTestId('lan-name-save')).toBeDisabled();
    await fireEvent.changeText(screen.getByTestId('lan-name-input'), 'H');
    expect(screen.getByTestId('lan-name-error')).toHaveTextContent('Use at least 2 characters');
    await fireEvent.changeText(screen.getByTestId('lan-name-input'), 'Haris');
    await fireEvent.press(screen.getByTestId('lan-name-save'));
    expect(useLanStore.getState().displayName).toBe('Haris');
    expect(screen.getByText('Haris')).toBeOnTheScreen();
    expect(screen.getByTestId('lan-empty')).toBeOnTheScreen();
  });

  it('manual connect shows this phone address and validates input', async () => {
    useLanStore.setState({ displayName: 'Haris' });
    await renderRouter(routes, { initialUrl: '/lan' });
    await fireEvent.press(screen.getByTestId('lan-manual'));
    expect(await screen.findByText('192.168.1.20 (port 47653)')).toBeOnTheScreen();
    await fireEvent.changeText(screen.getByTestId('manual-host'), '999.1.1');
    await fireEvent.press(screen.getByTestId('manual-connect-go'));
    expect(screen.getByTestId('manual-error')).toHaveTextContent(
      'Enter an address like 192.168.1.23',
    );
  });

  it('the game screen without a game explains what to do', async () => {
    await renderRouter(routes, { initialUrl: '/lan/game' });
    expect(screen.getByText('No Wi-Fi game')).toBeOnTheScreen();
  });
});
