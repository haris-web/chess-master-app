import { memo } from 'react';
import { StyleSheet } from 'react-native';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';

import type { Square } from '@/lib/chess/types';

/** Red radial glow under a king that is in check. */
function CheckHighlightComponent({ square, size }: { square: Square; size: number }) {
  const id = `check-${square}`;
  return (
    <Svg width={size} height={size} style={StyleSheet.absoluteFill} pointerEvents="none">
      <Defs>
        <RadialGradient id={id} cx="50%" cy="50%" r="50%">
          <Stop offset="0" stopColor="#FF2A1A" stopOpacity={1} />
          <Stop offset="0.45" stopColor="#E3271B" stopOpacity={0.85} />
          <Stop offset="1" stopColor="#A9160D" stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <Rect x={0} y={0} width={size} height={size} fill={`url(#${id})`} />
    </Svg>
  );
}

export const CheckHighlight = memo(CheckHighlightComponent);
