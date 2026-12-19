import { memo } from 'react';

import type { Color, Square } from '@/lib/chess/types';

import { HintArrow } from './HintArrow';

export interface BoardArrow {
  from: Square;
  to: Square;
  /** 'best' (blue), 'played' (orange), 'line' (grey, engine line 2+). */
  kind: 'best' | 'played' | 'line';
}

const COLORS: Record<BoardArrow['kind'], string> = {
  best: 'rgba(31, 120, 220, 0.78)',
  played: 'rgba(230, 120, 20, 0.72)',
  line: 'rgba(90, 90, 90, 0.45)',
};

/** Several arrows over the board (the Phase 3 hint arrow, generalised). */
function MoveArrowsComponent({
  arrows,
  squareSize,
  orientation,
}: {
  arrows: BoardArrow[];
  squareSize: number;
  orientation: Color;
}) {
  return (
    <>
      {arrows.map((a, i) => (
        <HintArrow
          key={`${a.kind}-${a.from}-${a.to}-${i}`}
          from={a.from}
          to={a.to}
          squareSize={squareSize}
          orientation={orientation}
          color={COLORS[a.kind]}
          testID={`arrow-${a.kind}`}
        />
      ))}
    </>
  );
}

export const MoveArrows = memo(MoveArrowsComponent);

/** Arrow for a UCI move. */
export function arrowOf(
  uci: string | null | undefined,
  kind: BoardArrow['kind'],
): BoardArrow | null {
  if (!uci || uci.length < 4) return null;
  return { from: uci.slice(0, 2) as Square, to: uci.slice(2, 4) as Square, kind };
}
