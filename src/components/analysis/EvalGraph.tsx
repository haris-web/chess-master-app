import { useState } from 'react';
import { StyleSheet, View, type GestureResponderEvent } from 'react-native';
import Svg, { Circle, Line, Path, Rect } from 'react-native-svg';

import type { MoveAnalysis } from '@/features/analysis/analysisTypes';
import { useTheme } from '@/lib/theme/theme';
import { radii } from '@/lib/theme/tokens';

import { CLASSIFICATION_COLORS } from './ClassificationBadge';

interface EvalGraphProps {
  /** White win % per position (null where not analysed). */
  series: (number | null)[];
  moves: (MoveAnalysis | null)[];
  /** Current position index (0 = start). */
  current: number;
  onSelect: (positionIndex: number) => void;
  height?: number;
}

/** White's win % across the game; tap or drag to jump to a move. */
export function EvalGraph({ series, moves, current, onSelect, height = 90 }: EvalGraphProps) {
  const { colors } = useTheme();
  const [width, setWidth] = useState(0);
  const n = series.length;
  const x = (i: number) => (n <= 1 ? 0 : (i / (n - 1)) * width);
  const y = (w: number) => height - (w / 100) * height;
  let d = '';
  let started = false;
  series.forEach((w, i) => {
    if (w === null) {
      started = false;
      return;
    }
    d += `${started ? 'L' : 'M'}${x(i).toFixed(1)},${y(w).toFixed(1)} `;
    started = true;
  });
  const area = d && series[0] !== null ? `${d}L${x(n - 1)},${height} L0,${height} Z` : '';
  const pick = (e: GestureResponderEvent) => {
    if (width <= 0 || n <= 1) return;
    const i = Math.round((e.nativeEvent.locationX / width) * (n - 1));
    onSelect(Math.max(0, Math.min(n - 1, i)));
  };
  return (
    <View
      style={[styles.wrap, { height, backgroundColor: '#3A3A3A' }]}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      onStartShouldSetResponder={() => true}
      onMoveShouldSetResponder={() => true}
      onResponderGrant={pick}
      onResponderMove={pick}
      accessibilityRole="adjustable"
      accessibilityLabel="Evaluation graph. Swipe up or down to move through the game."
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e) => {
        if (e.nativeEvent.actionName === 'increment') onSelect(Math.min(n - 1, current + 1));
        if (e.nativeEvent.actionName === 'decrement') onSelect(Math.max(0, current - 1));
      }}
      testID="eval-graph"
    >
      {width > 0 ? (
        <Svg width={width} height={height}>
          {area ? <Path d={area} fill="#F2F2F2" /> : null}
          <Line x1={0} y1={height / 2} x2={width} y2={height / 2} stroke="#888" strokeWidth={0.5} />
          {moves.map((m, i) =>
            m &&
            (m.classification === 'mistake' || m.classification === 'blunder') &&
            series[i + 1] != null ? (
              <Circle
                key={i}
                cx={x(i + 1)}
                cy={y(series[i + 1]!)}
                r={3.5}
                fill={CLASSIFICATION_COLORS[m.classification]}
              />
            ) : null,
          )}
          <Rect
            x={Math.max(0, x(current) - 1)}
            y={0}
            width={2}
            height={height}
            fill={colors.primary}
          />
        </Svg>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { borderRadius: radii.md, overflow: 'hidden' },
});
