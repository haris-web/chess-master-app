import { act, fireEvent, screen } from '@testing-library/react-native';
import { renderRouter } from 'expo-router/testing-library';

import RootLayout from '@/app/_layout';
import AnalysisScreen from '@/app/game/analysis';
import ReviewScreen from '@/app/game/review/[id]';
import HomeScreen from '@/app/index';
import { analysisKey, saveAnalysis } from '@/features/analysis/analysisCache';
import { positionsOf } from '@/features/analysis/analysisService';
import { saveGameToList } from '@/features/game/gamePersistence';
import { currentFen } from '@/features/game/gameService';
import { createMemoryBackend } from '@/lib/storage/memoryStorage';
import { setStorageBackend } from '@/lib/storage/storage';
import { START_FEN } from '@/lib/chess/types';
import { createGameStore } from '@/store/gameStore';
import { useSettingsStore } from '@/store/settingsStore';

jest.mock('@/features/analysis/liveAnalysis', () => {
  const actual = jest.requireActual('@/features/analysis/liveAnalysis');
  return {
    ...actual,
    currentEngineKind: () => 'stockfish',
    useLiveAnalysis: (fen: string, enabled: boolean) => {
      const lines =
        enabled && fen === 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
          ? [
              { multipv: 1, depth: 20, score: { type: 'cp', value: 30 }, pv: ['e2e4', 'e7e5'] },
              { multipv: 2, depth: 20, score: { type: 'cp', value: 25 }, pv: ['d2d4', 'd7d5'] },
            ]
          : [];
      return {
        lines,
        depth: lines.length ? 20 : 0,
        running: enabled,
        error: null,
        engineKind: 'stockfish',
      };
    },
  };
});

const routes = {
  _layout: RootLayout,
  index: HomeScreen,
  'game/analysis': AnalysisScreen,
  'game/review/[id]': ReviewScreen,
};

beforeEach(async () => {
  setStorageBackend(createMemoryBackend());
  await act(() => useSettingsStore.getState().completeOnboarding());
});
afterAll(() => setStorageBackend(null));

describe('analysis board', () => {
  it('opens from Home, plays engine lines and keeps variations', async () => {
    await renderRouter(routes, { initialUrl: '/' });
    await fireEvent.press(screen.getByText('Analysis'));
    expect(screen).toHavePathname('/game/analysis');
    expect(screen.getByTestId('eval-bar-text')).toHaveTextContent('+0.3');
    await fireEvent.press(screen.getByTestId('engine-line-1')); // 1. e4
    expect(screen.getByTestId('tree-n1')).toHaveTextContent('1. e4');
    await fireEvent.press(screen.getByTestId('an-first'));
    await fireEvent.press(screen.getByTestId('engine-line-2')); // 1. d4 as a variation
    expect(screen.getByTestId('tree-n2')).toHaveTextContent('1. d4');
    await fireEvent.press(screen.getByTestId('an-promote'));
    await fireEvent.press(screen.getByTestId('an-export'));
    expect(screen.getByTestId('an-export-sheet')).toBeOnTheScreen();
  });
});

describe('game review', () => {
  it('shows accuracy, badges and explanations from the cached analysis', async () => {
    const store = createGameStore();
    store.getState().newGame({ mode: 'friend', players: { white: 'Ana', black: 'Ben' } });
    const moves = ['e2e4', 'e7e5', 'f1c4', 'b8c6', 'd1h5', 'g8f6', 'h5f7'];
    for (const m of moves) store.getState().applyEngineMove(m, currentFen(store.getState().core));
    const doc = store.getState().snapshot();
    saveGameToList(doc);
    const fens = positionsOf(START_FEN, moves)!;
    const scores = [30, 30, 30, 30, 30, null, null];
    saveAnalysis({
      key: analysisKey(doc.record.id, 'stockfish', 'standard'),
      gameId: doc.record.id,
      engine: 'stockfish',
      preset: 'standard',
      initialFen: START_FEN,
      uciMoves: moves,
      positions: fens.map((fen, i) => {
        if (i === 7)
          return { fen, score: null, terminal: 'checkmate', bestmove: null, pv: [], depth: 0 };
        if (i === 6)
          return {
            fen,
            score: { type: 'mate', value: 1 },
            terminal: null,
            bestmove: 'h5f7',
            pv: ['h5f7'],
            depth: 20,
          };
        return {
          fen,
          score: { type: 'cp', value: scores[i]! },
          terminal: null,
          bestmove: i === 5 ? 'g7g6' : moves[i]!,
          pv: [],
          depth: 20,
        };
      }),
      complete: true,
      createdAt: 1,
    });
    await renderRouter(routes, { initialUrl: `/game/review/${doc.record.id}` });
    expect(screen.getByTestId('analysis-summary')).toBeOnTheScreen();
    expect(screen.getByTestId('accuracy-w')).toHaveTextContent('Not enough moves');
    expect(screen.getByTestId('count-b-blunder')).toHaveTextContent('1');
    await fireEvent.press(screen.getByTestId('review-move-6'));
    expect(screen.getByTestId('move-explanation')).toHaveTextContent('??Nf6 allows mate in 1.');
    await fireEvent.press(screen.getByTestId('review-move-7'));
    expect(screen.getByTestId('move-explanation')).toHaveTextContent('★Qxf7# is checkmate.');
  });
});
