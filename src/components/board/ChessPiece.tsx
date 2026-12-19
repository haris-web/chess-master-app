import { memo, useEffect, useRef, useState } from 'react';
import { StyleSheet } from 'react-native';
import Animated, {
  FadeIn,
  FadeOut,
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import Svg from 'react-native-svg';

import { selectPiece } from '@/features/game/gameSelectors';
import type { TrackedPiece } from '@/features/game/gameTypes';
import { squareOrigin } from '@/lib/chess/boardGeometry';
import type { Color, PieceCode } from '@/lib/chess/types';
import { useBoardStore } from '@/store/gameStoreContext';
import { useSettingsStore } from '@/store/settingsStore';

import { useBoardDrag } from './boardContext';
import { pieceSet } from './pieceSets';

/** Draws one piece glyph (the chosen piece set, 45×45 artwork) at the given pixel size. */
export const PieceGlyph = memo(function PieceGlyph({
  code,
  size,
}: {
  code: PieceCode;
  size: number;
}) {
  const setId = useSettingsStore((s) => s.pieceSet);
  const draw = pieceSet(setId).pieces[code];
  return (
    <Svg width={size} height={size} viewBox="0 0 45 45">
      {draw()}
    </Svg>
  );
});

const DRAG_SCALE = 1.2;
const SETTLE_MS = 70;
const SNAP_BACK_MS = 160;

interface ChessPieceProps {
  id: string;
  size: number;
  orientation: Color;
  /** Move animation length; 0 disables animation. */
  durationMs: number;
}

function ChessPieceComponent({ id, size, orientation, durationMs }: ChessPieceProps) {
  const current = useBoardStore(selectPiece(id));
  // A captured piece disappears from the layout before its parent unmounts it;
  // keep the last known state so the fade-out shows the right glyph and square.
  const [last, setLast] = useState<TrackedPiece | undefined>(current);
  if (current && current !== last) setLast(current);
  const piece = current ?? last;

  const drag = useBoardDrag();
  const square = piece?.square ?? 'a1';
  const target = squareOrigin(square, size, orientation);

  const x = useSharedValue(target.x);
  const y = useSharedValue(target.y);
  const homeX = useSharedValue(target.x);
  const homeY = useSharedValue(target.y);
  const prevSize = useRef(size);

  useEffect(() => {
    homeX.set(target.x);
    homeY.set(target.y);
    const resized = prevSize.current !== size;
    prevSize.current = size;
    if (resized || durationMs === 0) {
      x.set(target.x);
      y.set(target.y);
    } else {
      x.set(withTiming(target.x, { duration: durationMs }));
      y.set(withTiming(target.y, { duration: durationMs }));
    }
  }, [target.x, target.y, size, durationMs, x, y, homeX, homeY]);

  // Settle after a drag: start where the finger let go, then slide to the drop
  // square (legal move) or back home (illegal move, promotion choice, off-board).
  useAnimatedReaction(
    () => drag.dropSeq.get(),
    (seq, prev) => {
      if (prev === null || seq === prev || drag.dropId.get() !== id) return;
      x.set(drag.dropX.get());
      y.set(drag.dropY.get());
      if (drag.dropLegal.get()) {
        x.set(withTiming(drag.dropTargetX.get(), { duration: SETTLE_MS }));
        y.set(withTiming(drag.dropTargetY.get(), { duration: SETTLE_MS }));
      } else {
        x.set(withTiming(homeX.get(), { duration: SNAP_BACK_MS }));
        y.set(withTiming(homeY.get(), { duration: SNAP_BACK_MS }));
      }
      drag.dragId.set('');
    },
  );

  const style = useAnimatedStyle(() => {
    const dragging = drag.dragId.get() === id;
    return {
      zIndex: dragging ? 10 : 1,
      transform: [
        { translateX: dragging ? drag.dragX.get() - size / 2 : x.get() },
        { translateY: dragging ? drag.dragY.get() - size / 2 : y.get() },
        { scale: dragging ? DRAG_SCALE : 1 },
      ],
    };
  });

  if (!piece) return null;
  return (
    <Animated.View
      entering={durationMs > 0 ? FadeIn.duration(durationMs) : undefined}
      exiting={durationMs > 0 ? FadeOut.duration(durationMs) : undefined}
      pointerEvents="none"
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      style={[styles.piece, { width: size, height: size }, style]}
      testID={`piece-${piece.code}-${piece.square}`}
    >
      <PieceGlyph code={piece.code} size={size} />
    </Animated.View>
  );
}

export const ChessPiece = memo(ChessPieceComponent);

const styles = StyleSheet.create({
  piece: { position: 'absolute', left: 0, top: 0 },
});
