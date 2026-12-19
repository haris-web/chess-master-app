import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { ChessBoard } from '@/components/board/ChessBoard';
import { useGameStore } from '@/store/gameStore';
import { useSettingsStore } from '@/store/settingsStore';

import { P } from '../fixtures/positions';

async function renderBoard() {
  const utils = await render(
    <GestureHandlerRootView>
      <ChessBoard style={{ width: 320, height: 320 }} testID="board" />
    </GestureHandlerRootView>,
  );
  // The board sizes itself from its layout box; simulate the first layout pass.
  await fireEvent(screen.getByTestId('board-box'), 'layout', {
    nativeEvent: { layout: { width: 320, height: 320 } },
  });
  return utils;
}

const activate = (square: string) =>
  fireEvent(screen.getByTestId(`square-${square}`), 'accessibilityAction', {
    nativeEvent: { actionName: 'activate' },
  });

const label = (square: string) =>
  screen.getByTestId(`square-${square}`).props.accessibilityLabel as string;

beforeEach(async () => {
  await act(() => useGameStore.getState().newGame());
});

describe('ChessBoard', () => {
  it('renders 64 squares and 32 pieces with screen-reader labels', async () => {
    await renderBoard();
    expect(screen.getAllByTestId(/^square-/)).toHaveLength(64);
    expect(screen.getAllByTestId(/^piece-/, { includeHiddenElements: true })).toHaveLength(32);
    expect(label('g1')).toBe('g1, white knight');
    expect(label('e4')).toBe('e4, empty');
  });

  it('selecting a piece marks legal moves and a second tap plays the move', async () => {
    await renderBoard();
    await activate('e2');
    expect(label('e2')).toBe('e2, white pawn, selected');
    expect(label('e4')).toBe('e4, empty, legal move');
    await activate('e4');
    expect(useGameStore.getState().core.moves.map((m) => m.san)).toEqual(['e4']);
    expect(label('e4')).toBe('e4, white pawn, last move');
    expect(screen.getByTestId('piece-wP-e4', { includeHiddenElements: true })).toBeOnTheScreen();
  });

  it('marks captures and the checked king', async () => {
    await act(() => useGameStore.getState().newGame({ initialFen: P.inCheckRank }));
    const view = await renderBoard();
    expect(label('e1')).toBe('e1, white king, in check');
    await view.unmount();
    await act(() => useGameStore.getState().newGame({ initialFen: P.kingVsRook }));
    await renderBoard();
    await activate('e1');
    expect(label('d2')).toBe('d2, black rook, legal capture');
  });

  it('opens the promotion picker over the board and promotes', async () => {
    await act(() => useGameStore.getState().newGame({ initialFen: P.promotion }));
    await renderBoard();
    await activate('a7');
    await activate('a8');
    expect(screen.getByTestId('promotion-dialog')).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId('promote-n'));
    expect(screen.queryByTestId('promotion-dialog')).toBeNull();
    expect(label('a8')).toBe('a8, white knight, last move');
  });

  it('cancelling the promotion picker keeps the pawn', async () => {
    await act(() => useGameStore.getState().newGame({ initialFen: P.promotion }));
    await renderBoard();
    await activate('a7');
    await activate('a8');
    await fireEvent.press(screen.getByTestId('promote-cancel'));
    expect(screen.queryByTestId('promotion-dialog')).toBeNull();
    expect(label('a7')).toBe('a7, white pawn');
  });

  it('shows the reviewed position and ignores input while reviewing', async () => {
    await renderBoard();
    await activate('e2');
    await activate('e4');
    await act(() => useGameStore.getState().goToStart());
    expect(label('e2')).toBe('e2, white pawn');
    expect(label('e4')).toBe('e4, empty');
    await activate('d7');
    expect(useGameStore.getState().selected).toBeNull();
  });

  it('hides legal-move markers from the label source when the setting is off', async () => {
    await act(() => useSettingsStore.getState().setGameplay({ showLegalMoves: false }));
    await renderBoard();
    await activate('g1');
    // The move is still legal (label stays truthful); only the dot is hidden.
    expect(label('f3')).toBe('f3, empty, legal move');
    await activate('f3');
    expect(useGameStore.getState().core.moves).toHaveLength(1);
  });

  it('flipping the board reverses the square order', async () => {
    await renderBoard();
    const first = () => screen.getAllByTestId(/^square-/)[0]!.props.testID;
    expect(first()).toBe('square-a8');
    await act(() => useGameStore.getState().flipBoard());
    expect(first()).toBe('square-h1');
  });
});
