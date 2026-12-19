import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { ChessBoard } from '@/components/board/ChessBoard';
import { useGameStore } from '@/store/gameStore';

// Count every render of each square body (store-driven and parent-driven alike).
const mockRenders = new Map<string, number>();
jest.mock('@/components/board/ChessSquare', () => {
  const React = jest.requireActual<typeof import('react')>('react');
  const actual = jest.requireActual<typeof import('@/components/board/ChessSquare')>(
    '@/components/board/ChessSquare',
  );
  function Counted(props: { square: string; size: number }) {
    mockRenders.set(props.square, (mockRenders.get(props.square) ?? 0) + 1);
    return actual.ChessSquareComponent(props as never);
  }
  return { ...actual, ChessSquare: React.memo(Counted) };
});

it('a move re-renders only the squares whose state changed, not all 64', async () => {
  await act(() => useGameStore.getState().newGame());
  await render(
    <GestureHandlerRootView>
      <ChessBoard style={{ width: 320, height: 320 }} testID="board" />
    </GestureHandlerRootView>,
  );
  await fireEvent(screen.getByTestId('board-box'), 'layout', {
    nativeEvent: { layout: { width: 320, height: 320 } },
  });
  await act(() => useGameStore.getState().selectSquare('g1'));
  mockRenders.clear();
  await act(() => {
    useGameStore.getState().tryMove('g1', 'f3');
  });
  const touched = [...mockRenders.keys()].sort();
  // g1 (from, deselected), f3 (to + piece), h3 (target cleared).
  expect(touched).toEqual(['f3', 'g1', 'h3']);
});
