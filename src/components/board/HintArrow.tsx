import { memo } from 'react';
import { StyleSheet } from 'react-native';
import Svg, { Line, Polygon } from 'react-native-svg';

import { squareOrigin } from '@/lib/chess/boardGeometry';
import type { Color, Square } from '@/lib/chess/types';

interface HintArrowProps {
  from: Square;
  to: Square;
  squareSize: number;
  orientation: Color;
  color?: string;
  testID?: string;
}

/** Translucent arrow from → to drawn over the pieces. */
function HintArrowComponent({
  from,
  to,
  squareSize,
  orientation,
  color = 'rgba(31, 120, 220, 0.78)',
  testID = 'hint-arrow',
}: HintArrowProps) {
  const size = squareSize * 8;
  const a = squareOrigin(from, squareSize, orientation);
  const b = squareOrigin(to, squareSize, orientation);
  const x1 = a.x + squareSize / 2;
  const y1 = a.y + squareSize / 2;
  const x2 = b.x + squareSize / 2;
  const y2 = b.y + squareSize / 2;
  const angle = Math.atan2(y2 - y1, x2 - x1);
  const head = squareSize * 0.42;
  const width = squareSize * 0.16;
  // Stop the shaft at the base of the head.
  const sx = x2 - Math.cos(angle) * head * 0.9;
  const sy = y2 - Math.sin(angle) * head * 0.9;
  const left = angle + Math.PI * 0.82;
  const right = angle - Math.PI * 0.82;
  const points = [
    `${x2},${y2}`,
    `${x2 + Math.cos(left) * head},${y2 + Math.sin(left) * head}`,
    `${x2 + Math.cos(right) * head},${y2 + Math.sin(right) * head}`,
  ].join(' ');
  return (
    <Svg
      width={size}
      height={size}
      style={StyleSheet.absoluteFill}
      pointerEvents="none"
      testID={testID}
    >
      <Line
        x1={x1}
        y1={y1}
        x2={sx}
        y2={sy}
        stroke={color}
        strokeWidth={width}
        strokeLinecap="round"
      />
      <Polygon points={points} fill={color} />
    </Svg>
  );
}

export const HintArrow = memo(HintArrowComponent);
