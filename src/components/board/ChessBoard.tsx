import { memo, useCallback, useEffect, useMemo, useState } from 'react';
import {
  StyleSheet,
  View,
  type LayoutChangeEvent,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import {
  GestureDetector,
  useExclusiveGestures,
  usePanGesture,
  useTapGesture,
} from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { PromotionDialog } from '@/components/game/PromotionDialog';
import { selectCanMoveColor, selectLayout, selectPieceIdsKey } from '@/features/game/gameSelectors';
import { getLegalDestinations } from '@/features/game/gameService';
import {
  displaySquares,
  fitSquareSize,
  pointToSquare,
  squareOrigin,
} from '@/lib/chess/boardGeometry';
import type { Color, Square } from '@/lib/chess/types';
import { useTheme } from '@/lib/theme/theme';
import { useBoardStore, useBoardStoreApi } from '@/store/gameStoreContext';
import { ANIMATION_MS, useSettingsStore } from '@/store/settingsStore';

import { BoardCoordinates } from './BoardCoordinates';
import { BoardDragContext, type BoardDragState } from './boardContext';
import { ChessPiece } from './ChessPiece';
import { ChessSquare } from './ChessSquare';
import { HintArrow } from './HintArrow';
import { MoveArrows, type BoardArrow } from './MoveArrows';

/** Pieces the user may drag right now: origin square → piece id and legal destinations. */
type DragMap = Record<string, { id: string; settle: string[] }>;

interface ChessBoardProps {
  /** Box the board fits into; the board is the largest square of whole-pixel squares inside it. */
  style?: StyleProp<ViewStyle>;
  testID?: string;
  /** Extra arrows (analysis: best move, played move, engine lines). */
  arrows?: BoardArrow[];
}

/**
 * Interactive chessboard. Tap and drag both end in the store's selectSquare /
 * tryMove, so every rule decision goes through gameService → chessAdapter.
 */
function ChessBoardComponent({ style, testID = 'chess-board', arrows }: ChessBoardProps) {
  const [squareSize, setSquareSize] = useState(0);
  const { board } = useTheme();
  const boardStore = useBoardStoreApi();
  const orientation = useBoardStore((s) => s.orientation);
  const core = useBoardStore((s) => s.core);
  const layout = useBoardStore(selectLayout);
  const idsKey = useBoardStore(selectPieceIdsKey);
  const canMove = useBoardStore((s) => selectCanMoveColor(s.status.turn)(s));
  const pending = useBoardStore((s) => s.pendingPromotion);
  const turn = useBoardStore((s) => s.status.turn);
  const hint = useBoardStore((s) => (s.viewPly === null ? s.hint : null));
  const showCoordinates = useSettingsStore((s) => s.showCoordinates);
  const durationMs = ANIMATION_MS[useSettingsStore((s) => s.animationSpeed)];

  const onLayout = useCallback((e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    setSquareSize(fitSquareSize(width, height));
  }, []);

  // ---- UI-thread state -------------------------------------------------
  const sizeSV = useSharedValue(0);
  const orientationSV = useSharedValue<Color>(orientation);
  const dragMap = useSharedValue<DragMap>({});
  const dragFrom = useSharedValue('');
  const drag: BoardDragState = {
    dragId: useSharedValue(''),
    dragX: useSharedValue(0),
    dragY: useSharedValue(0),
    hover: useSharedValue(''),
    dropSeq: useSharedValue(0),
    dropId: useSharedValue(''),
    dropX: useSharedValue(0),
    dropY: useSharedValue(0),
    dropLegal: useSharedValue(false),
    dropTargetX: useSharedValue(0),
    dropTargetY: useSharedValue(0),
  };
  // The shared value objects are stable, so the context value can be too.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const dragContext = useMemo(() => drag, []);

  useEffect(() => {
    sizeSV.set(squareSize);
  }, [squareSize, sizeSV]);
  useEffect(() => {
    orientationSV.set(orientation);
  }, [orientation, orientationSV]);
  useEffect(() => {
    const map: DragMap = {};
    if (canMove) {
      const destinations = getLegalDestinations(core);
      for (const piece of Object.values(layout)) {
        const targets = destinations[piece.square];
        if (targets?.length) {
          map[piece.square] = {
            id: piece.id,
            // Promotions go back home and open the picker instead of settling.
            settle: targets.filter((t) => !t.promotion).map((t) => t.to),
          };
        }
      }
    }
    dragMap.set(map);
  }, [canMove, core, layout, dragMap]);

  // ---- JS callbacks shared by tap and drag -----------------------------
  const onDragStart = useCallback(
    (from: string) => {
      boardStore.getState().beginDrag(from as Square);
    },
    [boardStore],
  );
  const onDrop = useCallback(
    (from: string, to: string) => {
      if (!to || to === from) return;
      boardStore.getState().tryMove(from as Square, to as Square);
    },
    [boardStore],
  );
  const onTap = useCallback(
    (x: number, y: number) => {
      const square = pointToSquare(x, y, squareSize, orientation);
      if (square) boardStore.getState().selectSquare(square);
      else boardStore.getState().clearSelection();
    },
    [squareSize, orientation, boardStore],
  );

  // ---- Gestures ---------------------------------------------------------
  const pan = usePanGesture({
    minDistance: 4,
    onActivate: (e) => {
      'worklet';
      const size = sizeSV.get();
      const from = pointToSquare(
        e.x - e.translationX,
        e.y - e.translationY,
        size,
        orientationSV.get(),
      );
      if (!from) return;
      const entry = dragMap.get()[from];
      if (!entry) return;
      dragFrom.set(from);
      drag.dragX.set(e.x);
      drag.dragY.set(e.y);
      drag.hover.set(from);
      drag.dragId.set(entry.id);
      scheduleOnRN(onDragStart, from);
    },
    onUpdate: (e) => {
      'worklet';
      if (drag.dragId.get() === '') return;
      drag.dragX.set(e.x);
      drag.dragY.set(e.y);
      drag.hover.set(pointToSquare(e.x, e.y, sizeSV.get(), orientationSV.get()) ?? '');
    },
    onFinalize: (e) => {
      'worklet';
      if (drag.dragId.get() === '') return;
      const size = sizeSV.get();
      const from = dragFrom.get();
      const to = e.canceled ? null : pointToSquare(e.x, e.y, size, orientationSV.get());
      const entry = dragMap.get()[from];
      const settle = to !== null && entry !== undefined && entry.settle.includes(to);
      drag.dropId.set(drag.dragId.get());
      drag.dropX.set(drag.dragX.get() - size / 2);
      drag.dropY.set(drag.dragY.get() - size / 2);
      drag.dropLegal.set(settle);
      if (settle && to) {
        const origin = squareOrigin(to, size, orientationSV.get());
        drag.dropTargetX.set(origin.x);
        drag.dropTargetY.set(origin.y);
      }
      drag.hover.set('');
      drag.dropSeq.set(drag.dropSeq.get() + 1);
      scheduleOnRN(onDrop, from, to ?? '');
    },
  });
  const tap = useTapGesture({
    runOnJS: true,
    onActivate: (e) => onTap(e.x, e.y),
  });
  const gesture = useExclusiveGestures(pan, tap);

  const hoverStyle = useAnimatedStyle(() => {
    const sq = drag.hover.get();
    const size = sizeSV.get();
    if (sq === '' || size === 0) return { opacity: 0 };
    const o = squareOrigin(sq as Square, size, orientationSV.get());
    return { opacity: 1, transform: [{ translateX: o.x }, { translateY: o.y }] };
  });

  const squares = useMemo(() => displaySquares(orientation), [orientation]);
  const ids = useMemo(() => (idsKey ? idsKey.split(',') : []), [idsKey]);
  const boardPx = squareSize * 8;

  return (
    <View style={[styles.container, style]} onLayout={onLayout} testID={`${testID}-box`}>
      {squareSize > 0 ? (
        <BoardDragContext.Provider value={dragContext}>
          <View style={{ width: boardPx, height: boardPx }} testID={testID}>
            <GestureDetector gesture={gesture}>
              <View style={[styles.board, { width: boardPx, height: boardPx }]}>
                {squares.map((sq) => (
                  <ChessSquare key={sq} square={sq} size={squareSize} />
                ))}
                {showCoordinates ? (
                  <BoardCoordinates size={squareSize} orientation={orientation} board={board} />
                ) : null}
                <Animated.View
                  pointerEvents="none"
                  style={[
                    styles.hover,
                    {
                      width: squareSize,
                      height: squareSize,
                      borderWidth: Math.max(2, Math.round(squareSize * 0.06)),
                      borderColor: board.highlight,
                    },
                    hoverStyle,
                  ]}
                />
                <View pointerEvents="none" style={StyleSheet.absoluteFill}>
                  {ids.map((id) => (
                    <ChessPiece
                      key={id}
                      id={id}
                      size={squareSize}
                      orientation={orientation}
                      durationMs={durationMs}
                    />
                  ))}
                </View>
                {arrows && arrows.length > 0 ? (
                  <MoveArrows arrows={arrows} squareSize={squareSize} orientation={orientation} />
                ) : null}
                {hint ? (
                  <HintArrow
                    from={hint.from}
                    to={hint.to}
                    squareSize={squareSize}
                    orientation={orientation}
                  />
                ) : null}
              </View>
            </GestureDetector>
            {pending ? (
              <PromotionDialog
                to={pending.to}
                color={turn}
                orientation={orientation}
                squareSize={squareSize}
                onSelect={(p) => boardStore.getState().completePromotion(p)}
                onCancel={() => boardStore.getState().cancelPromotion()}
              />
            ) : null}
          </View>
        </BoardDragContext.Provider>
      ) : null}
    </View>
  );
}

export const ChessBoard = memo(ChessBoardComponent);

const styles = StyleSheet.create({
  container: { alignItems: 'center', justifyContent: 'center' },
  board: { flexDirection: 'row', flexWrap: 'wrap', overflow: 'visible' },
  hover: { position: 'absolute', left: 0, top: 0 },
});
