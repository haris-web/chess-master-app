import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { renderRouter } from 'expo-router/testing-library';

import RootLayout from '@/app/_layout';
import FriendGameScreen from '@/app/game/friend';
import HomeScreen from '@/app/index';
import { ChessClockView } from '@/components/game/ChessClock';
import { GameOverDialog, gameOverTitle } from '@/components/game/GameOverDialog';
import { timeControlFromId, UNLIMITED } from '@/features/clock/timeControls';
import type { GameResult, GameStatus } from '@/features/game/gameTypes';
import { useGameStore } from '@/store/gameStore';
import { useSettingsStore } from '@/store/settingsStore';

const routes = { _layout: RootLayout, index: HomeScreen, 'game/friend': FriendGameScreen };

const activate = (square: string) =>
  fireEvent(screen.getByTestId(`square-${square}`), 'accessibilityAction', {
    nativeEvent: { actionName: 'activate' },
  });

async function startFriend(tcId?: string) {
  await renderRouter(routes, { initialUrl: '/game/friend' });
  if (tcId) await fireEvent.press(screen.getByTestId(`tc-${tcId}`));
  await fireEvent.press(screen.getByTestId('start-game'));
  await fireEvent(screen.getByTestId('chess-board-box'), 'layout', {
    nativeEvent: { layout: { width: 320, height: 320 } },
  });
}

beforeEach(async () => {
  await act(() => useSettingsStore.getState().resetToFirstLaunch());
  await act(() => useSettingsStore.getState().completeOnboarding());
});

describe('GameOverDialog', () => {
  const cases: [GameStatus, GameResult, string, string][] = [
    ['checkmate', '1-0', 'White wins by checkmate', 'White wins'],
    ['checkmate', '0-1', 'Black wins by checkmate', 'Black wins'],
    ['resignation', '1-0', 'White wins by resignation', 'White wins'],
    ['timeout', '0-1', 'Black wins on time', 'Black wins'],
    ['stalemate', '1/2-1/2', 'Draw by stalemate', 'Draw'],
    ['draw_agreed', '1/2-1/2', 'Draw by agreement', 'Draw'],
    ['draw_claimed_repetition', '1/2-1/2', 'Draw by threefold repetition (claimed)', 'Draw'],
    ['draw_claimed_fifty', '1/2-1/2', 'Draw by the fifty-move rule (claimed)', 'Draw'],
    ['fivefold_repetition', '1/2-1/2', 'Draw by fivefold repetition', 'Draw'],
    ['seventy_five_move', '1/2-1/2', 'Draw by the 75-move rule', 'Draw'],
    ['insufficient_material', '1/2-1/2', 'Draw by insufficient material', 'Draw'],
    ['timeout_insufficient', '1/2-1/2', 'Draw by timeout vs insufficient material', 'Draw'],
  ];

  it.each(cases)('%s %s shows "%s"', async (status, result, reason, title) => {
    const onRematch = jest.fn();
    await render(
      <GameOverDialog
        visible
        info={{
          status,
          result,
          reason,
          moveCount: 41,
          timeControl: timeControlFromId('blitz-3+2'),
          opponent: 'Computer · Level 3',
        }}
        onRematch={onRematch}
        onReview={jest.fn()}
        onHome={jest.fn()}
        onDismiss={jest.fn()}
      />,
    );
    expect(screen.getByText(title)).toBeOnTheScreen();
    expect(gameOverTitle(status, result)).toBe(title);
    expect(screen.getByTestId('game-over-reason')).toHaveTextContent(reason);
    expect(screen.getByTestId('game-over-score')).toHaveTextContent(
      result === '1-0' ? '1–0' : result === '0-1' ? '0–1' : '½–½',
    );
    expect(screen.getByTestId('game-over-facts')).toHaveTextContent(
      '21 moves · 3 + 2 · Computer · Level 3',
    );
    await fireEvent.press(screen.getByTestId('game-over-rematch'));
    expect(onRematch).toHaveBeenCalled();
  });
});

describe('ChessClockView', () => {
  it('shows low time and a spoken label', async () => {
    await render(<ChessClockView color="w" ms={133_400} active low={false} />);
    expect(screen.getByTestId('clock-w-time')).toHaveTextContent('2:13');
    expect(screen.getByTestId('clock-w')).toHaveProp(
      'accessibilityLabel',
      'White, 2 minutes 13 seconds remaining, running',
    );
    await render(<ChessClockView color="b" ms={9_300} active={false} low />);
    expect(screen.getByTestId('clock-b-time')).toHaveTextContent('9.3');
    expect(screen.getByTestId('clock-b')).toHaveProp(
      'accessibilityLabel',
      'Black, 9 seconds remaining, low time',
    );
  });
});

describe('friend game controls', () => {
  it('shows clocks for a timed game and none for unlimited', async () => {
    await startFriend('blitz-3+2');
    expect(screen.getByTestId('clock-w-time')).toHaveTextContent('3:00');
    expect(screen.getByTestId('clock-b-time')).toHaveTextContent('3:00');
    expect(useSettingsStore.getState().timeControl).toBe('blitz-3+2');
  });

  it('has no clocks when unlimited', async () => {
    await startFriend('unlimited');
    expect(screen.queryByTestId('clock-w')).toBeNull();
    expect(useGameStore.getState().timeControl).toEqual(UNLIMITED);
  });

  it('draw offer: decline keeps playing, accept ends the game', async () => {
    await startFriend();
    await activate('e2');
    await activate('e4');
    await fireEvent.press(screen.getByTestId('control-draw'));
    expect(screen.getByText('Black offers a draw')).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId('draw-decline'));
    expect(useGameStore.getState().status.isOver).toBe(false);
    // One offer per player until the opponent has moved.
    expect(screen.getByTestId('control-draw')).toBeDisabled();
    await activate('e7');
    await activate('e5');
    await fireEvent.press(screen.getByTestId('control-draw'));
    expect(screen.getByText('White offers a draw')).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId('draw-accept'));
    expect(useGameStore.getState().status.reason).toBe('Draw by agreement');
    expect(screen.getByTestId('game-over-dialog')).toBeOnTheScreen();
  });

  it('resign lets either side resign and the result dialog offers a rematch with swapped names', async () => {
    await renderRouter(routes, { initialUrl: '/game/friend' });
    await fireEvent.changeText(screen.getByTestId('name-white'), 'Ana');
    await fireEvent.changeText(screen.getByTestId('name-black'), 'Ben');
    await fireEvent.press(screen.getByTestId('start-game'));
    await fireEvent.press(screen.getByTestId('control-resign'));
    expect(screen.getByText('White resigns')).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId('resign-other'));
    expect(useGameStore.getState().status.reason).toBe('White wins by resignation');
    await fireEvent.press(screen.getByTestId('game-over-rematch'));
    expect(useGameStore.getState().players).toEqual({ white: 'Ben', black: 'Ana' });
    expect(useGameStore.getState().status.isOver).toBe(false);
  });

  it('undo and redo one ply in pass-and-play', async () => {
    await startFriend();
    await activate('e2');
    await activate('e4');
    await fireEvent.press(screen.getByTestId('control-undo'));
    expect(useGameStore.getState().core.moves).toHaveLength(0);
    expect(screen.getByTestId('takebacks-tag')).toHaveTextContent('Takebacks used: 1');
    await fireEvent.press(screen.getByTestId('control-redo'));
    expect(useGameStore.getState().core.moves).toHaveLength(1);
  });

  it('pause hides the board until tapped', async () => {
    await startFriend('blitz-5+0');
    await activate('e2');
    await activate('e4');
    await fireEvent.press(screen.getByTestId('control-pause'));
    expect(screen.getByTestId('pause-overlay')).toBeOnTheScreen();
    expect(useGameStore.getState().clock?.status).toBe('paused');
    await fireEvent.press(screen.getByTestId('pause-overlay'));
    expect(screen.queryByTestId('pause-overlay')).toBeNull();
    expect(useGameStore.getState().clock?.status).toBe('running');
  });

  it('custom time control validation shows a clear error', async () => {
    await renderRouter(routes, { initialUrl: '/game/friend' });
    await fireEvent.press(screen.getByTestId('tc-custom'));
    await fireEvent.changeText(screen.getByTestId('tc-minutes'), '0');
    await fireEvent.changeText(screen.getByTestId('tc-seconds'), '10');
    await fireEvent.press(screen.getByTestId('tc-apply'));
    expect(screen.getByTestId('tc-error')).toHaveTextContent(
      'Initial time must be at least 30 seconds.',
    );
    await fireEvent.changeText(screen.getByTestId('tc-minutes'), '7');
    await fireEvent.changeText(screen.getByTestId('tc-seconds'), '30');
    await fireEvent.changeText(screen.getByTestId('tc-increment'), '5');
    await fireEvent.press(screen.getByTestId('tc-apply'));
    expect(screen.queryByTestId('tc-error')).toBeNull();
    await fireEvent.press(screen.getByTestId('start-game'));
    expect(useGameStore.getState().timeControl).toMatchObject({
      initialMs: 450_000,
      incrementMs: 5_000,
    });
  });
});
