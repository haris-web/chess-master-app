import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { renderRouter } from 'expo-router/testing-library';

import RootLayout from '@/app/_layout';
import ComputerGameScreen from '@/app/game/computer';
import HomeScreen from '@/app/index';
import { engine } from '@/features/engine/engine';
import { rematchConfig, resolveColor } from '@/features/game/computerGame';
import { useGameStore } from '@/store/gameStore';
import { useSettingsStore } from '@/store/settingsStore';

const routes = { _layout: RootLayout, index: HomeScreen, 'game/computer': ComputerGameScreen };

async function layoutBoard() {
  await fireEvent(screen.getByTestId('chess-board-box'), 'layout', {
    nativeEvent: { layout: { width: 320, height: 320 } },
  });
}

const activate = (square: string) =>
  fireEvent(screen.getByTestId(`square-${square}`), 'accessibilityAction', {
    nativeEvent: { actionName: 'activate' },
  });

beforeEach(async () => {
  // There is no WebView under Jest: use the built-in engine (the same code path
  // the app takes when Stockfish is unavailable).
  engine.setForceFallback(true);
  await act(() => useSettingsStore.getState().completeOnboarding());
});

afterEach(() => {
  engine.cancelAll();
});

describe('Play vs Computer', () => {
  it('opens from Home, shows eight levels and remembers the choice', async () => {
    await renderRouter(routes, { initialUrl: '/' });
    await fireEvent.press(screen.getByTestId('home-computer'));
    expect(screen).toHavePathname('/game/computer');
    for (let l = 1; l <= 8; l++) expect(screen.getByTestId(`level-${l}`)).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId('level-2'));
    await fireEvent.press(screen.getByTestId('color-w'));
    await fireEvent.press(screen.getByTestId('start-game'));
    expect(screen.getByTestId('computer-game')).toBeOnTheScreen();
    expect(screen.getByTestId('engine-label')).toHaveTextContent(
      'Fallback engine · Level 2 (Easy) · You play White',
    );
    expect(screen.getByTestId('fallback-banner')).toBeOnTheScreen();
    expect(useSettingsStore.getState()).toMatchObject({ computerLevel: 2, computerColor: 'w' });
  });

  it('replies to the human move with a legal engine move', async () => {
    await renderRouter(routes, { initialUrl: '/game/computer' });
    await fireEvent.press(screen.getByTestId('level-1'));
    await fireEvent.press(screen.getByTestId('color-w'));
    await fireEvent.press(screen.getByTestId('start-game'));
    await layoutBoard();
    await activate('e2');
    await activate('e4');
    expect(useGameStore.getState().core.moves).toHaveLength(1);
    await waitFor(() => expect(useGameStore.getState().core.moves).toHaveLength(2), {
      timeout: 5000,
    });
    expect(useGameStore.getState().core.moves[1]!.color).toBe('b');
    expect(screen.getByTestId('history-ply-2')).toBeOnTheScreen();
  });

  it('opens with an engine move when the human plays Black and flips the board', async () => {
    await renderRouter(routes, { initialUrl: '/game/computer' });
    await fireEvent.press(screen.getByTestId('level-1'));
    await fireEvent.press(screen.getByTestId('color-b'));
    await fireEvent.press(screen.getByTestId('start-game'));
    expect(useGameStore.getState().orientation).toBe('b');
    expect(useGameStore.getState().controllable).toEqual(['b']);
    await waitFor(() => expect(useGameStore.getState().core.moves).toHaveLength(1), {
      timeout: 5000,
    });
    expect(useGameStore.getState().status.turn).toBe('b');
  });

  it('shows a hint arrow and text for the human', async () => {
    await renderRouter(routes, { initialUrl: '/game/computer' });
    await fireEvent.press(screen.getByTestId('color-w'));
    await fireEvent.press(screen.getByTestId('start-game'));
    await layoutBoard();
    await fireEvent.press(screen.getByTestId('control-hint'));
    await waitFor(() => expect(screen.getByTestId('hint-text')).toHaveTextContent(/^Best move: /), {
      timeout: 6000,
    });
    expect(screen.getByTestId('hint-arrow')).toBeOnTheScreen();
    expect(useGameStore.getState().hintsUsed).toBe(1);
  });
});

describe('computer game colours', () => {
  it('resolves Random once and swaps or re-rolls on rematch', () => {
    expect(resolveColor('w')).toBe('w');
    expect(resolveColor('random', () => 0.2)).toBe('w');
    expect(resolveColor('random', () => 0.7)).toBe('b');
    expect(rematchConfig({ choice: 'w', humanColor: 'w', level: 3 })).toEqual({
      choice: 'b',
      humanColor: 'b',
      level: 3,
    });
    expect(rematchConfig({ choice: 'random', humanColor: 'w', level: 3 }, () => 0.9)).toEqual({
      choice: 'random',
      humanColor: 'b',
      level: 3,
    });
  });
});
