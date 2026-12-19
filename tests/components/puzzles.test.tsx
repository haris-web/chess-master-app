import { act, fireEvent, screen } from '@testing-library/react-native';
import { renderRouter } from 'expo-router/testing-library';

import RootLayout from '@/app/_layout';
import HomeScreen from '@/app/index';
import PuzzleScreen, { OPPONENT_DELAY_MS, WRONG_RESET_MS } from '@/app/puzzles/[id]';
import PuzzlesScreen from '@/app/puzzles/index';
import SettingsScreen from '@/app/settings/index';
import { PUZZLES } from '@/features/puzzles/puzzleService';
import { fenAfter } from '@/features/puzzles/puzzleValidator';
import { legalMoves } from '@/lib/chess/chessAdapter';
import type { Square } from '@/lib/chess/types';
import { createMemoryBackend } from '@/lib/storage/memoryStorage';
import { setStorageBackend } from '@/lib/storage/storage';
import { usePuzzleStore } from '@/store/puzzleStore';
import { useSettingsStore } from '@/store/settingsStore';
import { useStatsStore } from '@/store/statsStore';

const routes = {
  _layout: RootLayout,
  index: HomeScreen,
  'puzzles/index': PuzzlesScreen,
  'puzzles/[id]': PuzzleScreen,
  'settings/index': SettingsScreen,
};

const layout = () =>
  fireEvent(screen.getByTestId('chess-board-box'), 'layout', {
    nativeEvent: { layout: { width: 320, height: 320 } },
  });
const activate = (square: string) =>
  fireEvent(screen.getByTestId(`square-${square}`), 'accessibilityAction', {
    nativeEvent: { actionName: 'activate' },
  });
const play = async (uci: string) => {
  await activate(uci.slice(0, 2));
  await activate(uci.slice(2, 4));
};
/** renderRouter switches Jest to fake timers: move them on inside act. */
const wait = (ms: number) =>
  act(async () => {
    jest.advanceTimersByTime(ms);
  });

/** A legal move for the solver that is not the solution and does not mate. */
function wrongMove(fen: string, right: string): string {
  return legalMoves(fen).find((m) => m.uci !== right && !m.san.includes('#') && !m.promotion)!.uci;
}

beforeEach(async () => {
  setStorageBackend(createMemoryBackend());
  usePuzzleStore.getState().resetPuzzles();
  useStatsStore.getState().resetStats();
  await act(() => useSettingsStore.getState().completeOnboarding());
});
afterAll(() => setStorageBackend(null));

describe('puzzles', () => {
  it('opens from Home and starts a puzzle', async () => {
    await renderRouter(routes, { initialUrl: '/' });
    await fireEvent.press(screen.getByText('Puzzles'));
    expect(screen.getByTestId('puzzles-screen')).toBeOnTheScreen();
    expect(screen.getByTestId('puzzles-rating')).toHaveTextContent('1200');
    await fireEvent.press(screen.getByTestId('puzzles-start'));
    expect(screen.getByTestId('puzzle-screen')).toBeOnTheScreen();
  });

  it('solves a multi-move puzzle: correct moves, opponent replies, success and rating', async () => {
    const p = PUZZLES.find((x) => x.moves.length >= 3 && !x.moves.some((m) => m.length > 4))!;
    await renderRouter(routes, { initialUrl: `/puzzles/${p.id}` });
    await layout();
    expect(screen.getByTestId('puzzle-message')).toHaveTextContent(/to move/);
    for (let i = 0; i < p.moves.length; i += 2) {
      await play(p.moves[i]!);
      if (i + 1 < p.moves.length) {
        expect(screen.getByTestId('puzzle-message')).toHaveTextContent('Correct! Keep going…');
        await wait(OPPONENT_DELAY_MS + 50);
      }
    }
    expect(screen.getByTestId('puzzle-message')).toHaveTextContent('Solved! Well done.');
    expect(useStatsStore.getState().puzzlesSolved).toBe(1);
    expect(useStatsStore.getState().puzzleStreak).toBe(1);
    expect(usePuzzleStore.getState().rating).toBeGreaterThan(1200);
    expect(screen.getByTestId('puzzle-next')).toBeOnTheScreen();
  });

  it('a wrong move is undone, fails the puzzle once and allows retry', async () => {
    const p = PUZZLES.find((x) => !x.moves.some((m) => m.length > 4))!;
    await renderRouter(routes, { initialUrl: `/puzzles/${p.id}` });
    await layout();
    const wrong = wrongMove(p.fen, p.moves[0]!);
    await play(wrong);
    expect(screen.getByTestId('puzzle-message')).toHaveTextContent('Not the move — try again');
    await wait(WRONG_RESET_MS + 50);
    expect(screen.getByTestId('puzzle-message')).toHaveTextContent(/to move/);
    expect(useStatsStore.getState().puzzleStreak).toBe(0);
    expect(usePuzzleStore.getState().history).toHaveLength(1);
    expect(usePuzzleStore.getState().history[0]!.solved).toBe(false);
    // Board is back at the puzzle start: the solution still works.
    const from = p.moves[0]!.slice(0, 2) as Square;
    expect(legalMoves(fenAfter(p, 0), from).length).toBeGreaterThan(0);
    await play(p.moves[0]!);
    expect(usePuzzleStore.getState().history).toHaveLength(1);
  });

  it('hint shows the move and does not count as solved', async () => {
    const p = PUZZLES.find((x) => x.moves.length === 1 && x.moves[0]!.length === 4) ?? PUZZLES[0]!;
    await renderRouter(routes, { initialUrl: `/puzzles/${p.id}` });
    await layout();
    await fireEvent.press(screen.getByTestId('puzzle-hint'));
    expect(screen.getByTestId('arrow-best')).toBeOnTheScreen();
    await play(p.moves[0]!);
    if (p.moves.length === 1) {
      expect(screen.getByTestId('puzzle-message')).toHaveTextContent('Puzzle complete');
      expect(useStatsStore.getState().puzzlesSolved).toBe(0);
      expect(usePuzzleStore.getState().history[0]!.assisted).toBe(true);
    }
  });

  it('the daily puzzle opens and the solution counts as a failed attempt', async () => {
    await renderRouter(routes, { initialUrl: '/puzzles/daily' });
    expect(screen.getByTestId('puzzle-meta')).toHaveTextContent(/Daily puzzle/);
    await fireEvent.press(screen.getByTestId('puzzle-solution'));
    await wait(700 * 8 + 100);
    expect(usePuzzleStore.getState().history).toHaveLength(1);
  }, 15000);
});

describe('settings', () => {
  it('changes gameplay, feedback and piece settings', async () => {
    await renderRouter(routes, { initialUrl: '/settings' });
    await fireEvent.press(screen.getByTestId('set-confirm-moves'));
    expect(useSettingsStore.getState().confirmMoves).toBe(true);
    await fireEvent.press(screen.getByTestId('set-sound-capture'));
    expect(useSettingsStore.getState().sounds.capture).toBe(false);
    await fireEvent.press(screen.getByTestId('set-sound'));
    expect(useSettingsStore.getState().soundEnabled).toBe(false);
    await fireEvent.press(screen.getByTestId('pieces-minimal'));
    expect(useSettingsStore.getState().pieceSet).toBe('minimal');
    await fireEvent.press(screen.getByText('Fast'));
    expect(useSettingsStore.getState().animationSpeed).toBe('fast');
  });
});
