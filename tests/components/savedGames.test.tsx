import { act, fireEvent, screen } from '@testing-library/react-native';
import { renderRouter } from 'expo-router/testing-library';

import RootLayout from '@/app/_layout';
import CustomPositionScreen from '@/app/game/custom-position';
import FriendGameScreen from '@/app/game/friend';
import HomeScreen from '@/app/index';
import OnboardingScreen from '@/app/onboarding';
import SavedGameReview from '@/app/saved-games/[id]';
import SavedGamesScreen from '@/app/saved-games/index';
import { persistGameNow } from '@/features/game/autoSave';
import { listSavedGames, saveGameToList } from '@/features/game/gamePersistence';
import { createMemoryBackend } from '@/lib/storage/memoryStorage';
import { setStorageBackend } from '@/lib/storage/storage';
import { useGameStore } from '@/store/gameStore';
import { useSettingsStore } from '@/store/settingsStore';

const routes = {
  _layout: RootLayout,
  index: HomeScreen,
  onboarding: OnboardingScreen,
  'game/friend': FriendGameScreen,
  'game/custom-position': CustomPositionScreen,
  'saved-games/index': SavedGamesScreen,
  'saved-games/[id]': SavedGameReview,
};

const store = () => useGameStore.getState();
function play(...moves: string[]) {
  for (const uci of moves) store().applyEngineMove(uci, store().getRecord().finalFen);
}

beforeEach(async () => {
  setStorageBackend(createMemoryBackend());
  await act(() => useSettingsStore.getState().completeOnboarding());
});
afterAll(() => setStorageBackend(null));

describe('resume', () => {
  it('Home shows the unfinished game and Continue restores it', async () => {
    store().newGame({ mode: 'friend', players: { white: 'Ana', black: 'Ben' } });
    play('e2e4', 'e7e5', 'g1f3');
    persistGameNow();
    store().newGame({ mode: 'friend' });
    await renderRouter(routes, { initialUrl: '/' });
    expect(screen.getByTestId('resume-card')).toBeOnTheScreen();
    expect(screen.getByTestId('resume-detail')).toHaveTextContent(
      'Ana vs Ben · 2 moves · Unlimited',
    );
    await fireEvent.press(screen.getByTestId('resume-continue'));
    expect(screen).toHavePathname('/game/friend');
    expect(screen.getByTestId('friend-game')).toBeOnTheScreen();
    expect(store().core.moves.map((m) => m.uci)).toEqual(['e2e4', 'e7e5', 'g1f3']);
    expect(store().players).toEqual({ white: 'Ana', black: 'Ben' });
  });

  it('Discard asks first, then removes the game', async () => {
    store().newGame({ mode: 'friend' });
    play('e2e4');
    persistGameNow();
    await renderRouter(routes, { initialUrl: '/' });
    await fireEvent.press(screen.getByTestId('resume-discard'));
    expect(screen.getByTestId('discard-dialog')).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId('discard-confirm'));
    expect(screen.queryByTestId('resume-card')).toBeNull();
  });
});

describe('saved games', () => {
  function saveFinished(white: string) {
    store().newGame({ mode: 'friend', players: { white, black: 'Opp' } });
    play('f2f3', 'e7e5', 'g2g4', 'd8h4');
    saveGameToList(store().snapshot());
  }

  it('lists games, opens a review and deletes after confirmation', async () => {
    saveFinished('Zed');
    await renderRouter(routes, { initialUrl: '/saved-games' });
    const id = listSavedGames()[0]!.id;
    expect(screen.getByText('Zed vs Opp')).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId(`saved-${id}`));
    expect(screen.getByTestId('saved-review')).toBeOnTheScreen();
    expect(screen.getByTestId('review-result')).toHaveTextContent('0-1 · Black wins by checkmate');
    expect(store().controllable).toEqual([]);
  });

  it('delete asks for confirmation and removes the game', async () => {
    saveFinished('Del');
    const id = listSavedGames()[0]!.id;
    await renderRouter(routes, { initialUrl: '/saved-games' });
    await fireEvent.press(screen.getByTestId(`saved-delete-${id}`));
    expect(screen.getByTestId('delete-dialog')).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId('delete-confirm'));
    expect(listSavedGames()).toEqual([]);
    expect(screen.getByText('No saved games yet')).toBeOnTheScreen();
  });

  it('import shows clear errors and imports a valid PGN into review', async () => {
    await renderRouter(routes, { initialUrl: '/saved-games' });
    await fireEvent.press(screen.getByTestId('saved-import'));
    await fireEvent.changeText(screen.getByTestId('import-text'), '1. e4 e5 2. Ke3 *');
    await fireEvent.press(screen.getByTestId('import-run'));
    expect(screen.getByTestId('import-error')).toHaveTextContent(
      'Game 1: move 2. "Ke3" is not legal (line 1).',
    );
    await fireEvent.changeText(screen.getByTestId('import-text'), '8/8/8/8/8/8/8/4K3 w - - 0 1');
    await fireEvent.press(screen.getByTestId('import-run'));
    expect(screen.getByTestId('import-error')).toHaveTextContent('FEN: Black king missing');
    await fireEvent.changeText(
      screen.getByTestId('import-text'),
      '[White "P1"]\n[Black "P2"]\n[Result "1-0"]\n\n1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7# 1-0',
    );
    await fireEvent.press(screen.getByTestId('import-run'));
    expect(screen).toHavePathname(`/saved-games/${listSavedGames()[0]!.id}`);
    expect(screen.getByTestId('review-result')).toHaveTextContent('1-0 · White wins by checkmate');
    expect(listSavedGames()[0]).toMatchObject({ source: 'imported', white: 'P1' });
  });
});

describe('position editor', () => {
  it('validates live and only enables Start for legal positions', async () => {
    await renderRouter(routes, { initialUrl: '/game/custom-position' });
    expect(screen.getByTestId('edit-play-friend')).not.toBeDisabled();
    await fireEvent.press(screen.getByTestId('edit-clear'));
    expect(screen.getByTestId('edit-errors')).toHaveTextContent(/White king missing/);
    expect(screen.getByTestId('edit-play-friend')).toBeDisabled();
    await fireEvent.press(screen.getByTestId('tool-wK'));
    await fireEvent.press(screen.getByTestId('edit-e1'));
    await fireEvent.press(screen.getByTestId('tool-bK'));
    await fireEvent.press(screen.getByTestId('edit-e8'));
    await fireEvent.press(screen.getByTestId('tool-wR'));
    await fireEvent.press(screen.getByTestId('edit-h1'));
    expect(screen.queryByTestId('edit-errors')).toBeNull();
    expect(screen.getByTestId('edit-castle-K')).not.toBeDisabled();
    expect(screen.getByTestId('edit-castle-Q')).toBeDisabled();
    expect(screen.getByTestId('edit-fen')).toHaveTextContent('4k3/8/8/8/8/8/8/4K2R w - - 0 1');
    await fireEvent(screen.getByTestId('edit-castle-K'), 'valueChange', true);
    expect(screen.getByTestId('edit-fen')).toHaveTextContent('4k3/8/8/8/8/8/8/4K2R w K - 0 1');
    await fireEvent.press(screen.getByTestId('edit-play-friend'));
    expect(screen).toHavePathname('/game/friend');
    expect(screen.getByTestId('custom-start-note')).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId('start-game'));
    expect(store().core.initialFen).toBe('4k3/8/8/8/8/8/8/4K2R w K - 0 1');
  });
});
