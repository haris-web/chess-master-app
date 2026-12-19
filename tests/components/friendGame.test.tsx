import { act, fireEvent, screen } from '@testing-library/react-native';
import { renderRouter } from 'expo-router/testing-library';

import RootLayout from '@/app/_layout';
import FriendGameScreen from '@/app/game/friend';
import HomeScreen from '@/app/index';
import { useGameStore } from '@/store/gameStore';
import { useSettingsStore } from '@/store/settingsStore';

const routes = { _layout: RootLayout, index: HomeScreen, 'game/friend': FriendGameScreen };

async function layoutBoard() {
  await fireEvent(screen.getByTestId('chess-board-box'), 'layout', {
    nativeEvent: { layout: { width: 320, height: 320 } },
  });
}

const activate = (square: string) =>
  fireEvent(screen.getByTestId(`square-${square}`), 'accessibilityAction', {
    nativeEvent: { actionName: 'activate' },
  });

async function play(...moves: [string, string][]) {
  for (const [from, to] of moves) {
    await activate(from);
    await activate(to);
  }
}

async function startGame(white = 'Ana', black = 'Ben') {
  await fireEvent.changeText(screen.getByTestId('name-white'), white);
  await fireEvent.changeText(screen.getByTestId('name-black'), black);
  await fireEvent.press(screen.getByTestId('start-game'));
  await layoutBoard();
}

beforeEach(async () => {
  await act(() => useSettingsStore.getState().completeOnboarding());
});

describe('Play vs Friend', () => {
  it('opens from Home and starts a named pass-and-play game', async () => {
    await renderRouter(routes, { initialUrl: '/' });
    await fireEvent.press(screen.getByTestId('home-friend'));
    expect(screen).toHavePathname('/game/friend');
    expect(screen.getByTestId('friend-setup')).toBeOnTheScreen();
    await startGame();
    expect(screen.getByTestId('friend-game')).toBeOnTheScreen();
    expect(screen.getByText('Ana')).toBeOnTheScreen();
    expect(screen.getByText('Ben')).toBeOnTheScreen();
    expect(screen.getByTestId('game-status')).toHaveTextContent('Ana (White) to move');
    expect(screen.getByText('No moves yet')).toBeOnTheScreen();
  });

  it('plays both sides, records history and ends with the result in words', async () => {
    await renderRouter(routes, { initialUrl: '/game/friend' });
    await startGame();
    await play(['f2', 'f3'], ['e7', 'e5'], ['g2', 'g4'], ['d8', 'h4']);
    expect(screen.getByTestId('game-status')).toHaveTextContent('0-1 · Black wins by checkmate');
    expect(screen.getByTestId('history-ply-4')).toHaveTextContent('Qh4#');
    // Input stops after the game ends.
    await activate('e2');
    expect(useGameStore.getState().selected).toBeNull();
    await fireEvent.press(screen.getByTestId('new-game'));
    expect(screen.getByTestId('friend-setup')).toBeOnTheScreen();
  });

  it('reviews a past move from the history and returns to live', async () => {
    await renderRouter(routes, { initialUrl: '/game/friend' });
    await startGame();
    await play(['e2', 'e4'], ['e7', 'e5']);
    await fireEvent.press(screen.getByTestId('history-ply-1'));
    expect(useGameStore.getState().viewPly).toBe(1);
    expect(screen.getByTestId('control-live')).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId('control-live'));
    expect(useGameStore.getState().viewPly).toBeNull();
    expect(screen.queryByTestId('control-live')).toBeNull();
  });

  it('shows captured pieces and the material lead', async () => {
    await renderRouter(routes, { initialUrl: '/game/friend' });
    await startGame();
    await play(['e2', 'e4'], ['d7', 'd5'], ['e4', 'd5']);
    expect(screen.getByLabelText('Captured: pawn')).toBeOnTheScreen();
    expect(screen.getByTestId('material-advantage')).toHaveTextContent('+1');
  });

  it('asks before leaving a game in progress', async () => {
    await renderRouter(routes, { initialUrl: '/' });
    await fireEvent.press(screen.getByTestId('home-friend'));
    await startGame();
    await play(['e2', 'e4']);
    await fireEvent.press(screen.getByLabelText('Go back'));
    expect(screen.getByTestId('leave-dialog')).toBeOnTheScreen();
    await fireEvent.press(screen.getByText('Continue game'));
    expect(screen).toHavePathname('/game/friend');
    await fireEvent.press(screen.getByLabelText('Go back'));
    await fireEvent.press(screen.getByTestId('leave-confirm'));
    expect(screen).toHavePathname('/');
  });
});

describe('Confirm moves setting', () => {
  afterEach(() => useSettingsStore.getState().setGameplay({ confirmMoves: false }));

  it('shows a Confirm/Cancel bar and plays the move only on Confirm', async () => {
    useSettingsStore.getState().setGameplay({ confirmMoves: true });
    await renderRouter(routes, { initialUrl: '/game/friend' });
    await startGame();
    await play(['e2', 'e4']);
    expect(screen.getByTestId('confirm-move-bar')).toHaveTextContent(/Play e2–e4\?/);
    expect(useGameStore.getState().core.moves).toHaveLength(0);
    await fireEvent.press(screen.getByTestId('confirm-move-cancel'));
    expect(screen.queryByTestId('confirm-move-bar')).toBeNull();
    await play(['e2', 'e4']);
    await fireEvent.press(screen.getByTestId('confirm-move-ok'));
    expect(useGameStore.getState().core.moves.map((m) => m.uci)).toEqual(['e2e4']);
    expect(screen.getByTestId('history-ply-1')).toHaveTextContent('e4');
  });
});
