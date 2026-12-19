import { memo, useEffect, useRef } from 'react';
import { Pressable, ScrollView, StyleSheet, View, type ScrollViewInstance } from 'react-native';

import { AppText } from '@/components/common/AppText';
import type { HistoryCell, HistoryRow } from '@/features/game/moveHistory';
import { useTheme } from '@/lib/theme/theme';
import { radii, spacing } from '@/lib/theme/tokens';

interface MoveHistoryProps {
  rows: readonly HistoryRow[];
  /** Ply currently shown on the board (0 = start position). */
  currentPly: number;
  onSelect: (ply: number) => void;
  /** 'strip' scrolls horizontally under the board; 'list' is a vertical table for side panels. */
  variant: 'strip' | 'list';
}

function MoveCell({
  cell,
  active,
  onSelect,
  onLayoutPos,
}: {
  cell: HistoryCell | null;
  active: boolean;
  onSelect: (ply: number) => void;
  onLayoutPos?: (ply: number, pos: number) => void;
}) {
  const { colors } = useTheme();
  if (!cell) {
    return (
      <View style={styles.cell}>
        <AppText variant="mono" tone="muted">
          …
        </AppText>
      </View>
    );
  }
  return (
    <Pressable
      testID={`history-ply-${cell.ply}`}
      onPress={() => onSelect(cell.ply)}
      accessibilityRole="button"
      accessibilityLabel={`Move ${cell.san}${active ? ', shown' : ''}`}
      accessibilityState={{ selected: active }}
      onLayout={onLayoutPos ? (e) => onLayoutPos(cell.ply, e.nativeEvent.layout.x) : undefined}
      style={({ pressed }) => [
        styles.cell,
        {
          backgroundColor: active ? colors.primary : pressed ? colors.surfaceAlt : 'transparent',
        },
      ]}
    >
      <AppText variant="mono" tone={active ? 'onPrimary' : 'default'}>
        {cell.san}
      </AppText>
    </Pressable>
  );
}

/** Numbered SAN pairs ("1. e4 e5"); highlights the shown move and keeps it in view. */
function MoveHistoryComponent({ rows, currentPly, onSelect, variant }: MoveHistoryProps) {
  const { colors } = useTheme();
  const scrollRef = useRef<ScrollViewInstance>(null);
  const positions = useRef(new Map<number, number>());
  const lastPly = rows.length
    ? (rows[rows.length - 1]!.black?.ply ?? rows[rows.length - 1]!.white?.ply ?? 0)
    : 0;

  useEffect(() => {
    if (!scrollRef.current) return;
    if (currentPly >= lastPly) {
      scrollRef.current.scrollToEnd({ animated: true });
      return;
    }
    const pos = positions.current.get(currentPly);
    if (pos !== undefined) {
      scrollRef.current.scrollTo(
        variant === 'strip'
          ? { x: Math.max(0, pos - 80), animated: true }
          : { y: Math.max(0, pos - 80), animated: true },
      );
    }
  }, [currentPly, lastPly, variant]);

  if (rows.length === 0) {
    return (
      <View style={[styles.empty, { borderColor: colors.border }]} testID="move-history">
        <AppText variant="caption" tone="muted">
          No moves yet
        </AppText>
      </View>
    );
  }

  if (variant === 'strip') {
    const record = (ply: number, x: number) => positions.current.set(ply, x);
    return (
      <ScrollView
        ref={scrollRef}
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.strip}
        style={[styles.stripBox, { borderColor: colors.border, backgroundColor: colors.surface }]}
        testID="move-history"
      >
        {rows.map((row) => (
          <View key={row.number} style={styles.pair}>
            <AppText variant="mono" tone="muted">
              {row.number}.
            </AppText>
            <View onLayout={(e) => row.white && record(row.white.ply, e.nativeEvent.layout.x)}>
              <MoveCell
                cell={row.white}
                active={row.white?.ply === currentPly}
                onSelect={onSelect}
              />
            </View>
            {row.black ? (
              <View onLayout={(e) => row.black && record(row.black.ply, e.nativeEvent.layout.x)}>
                <MoveCell
                  cell={row.black}
                  active={row.black.ply === currentPly}
                  onSelect={onSelect}
                />
              </View>
            ) : null}
          </View>
        ))}
      </ScrollView>
    );
  }

  return (
    <ScrollView
      ref={scrollRef}
      style={[styles.listBox, { borderColor: colors.border, backgroundColor: colors.surface }]}
      testID="move-history"
    >
      {rows.map((row, i) => (
        <View
          key={row.number}
          onLayout={(e) => {
            const y = e.nativeEvent.layout.y;
            if (row.white) positions.current.set(row.white.ply, y);
            if (row.black) positions.current.set(row.black.ply, y);
          }}
          style={[styles.listRow, i % 2 === 1 && { backgroundColor: colors.surfaceAlt }]}
        >
          <AppText variant="mono" tone="muted" style={styles.number}>
            {row.number}.
          </AppText>
          <View style={styles.listCell}>
            <MoveCell cell={row.white} active={row.white?.ply === currentPly} onSelect={onSelect} />
          </View>
          <View style={styles.listCell}>
            {row.black ? (
              <MoveCell
                cell={row.black}
                active={row.black.ply === currentPly}
                onSelect={onSelect}
              />
            ) : null}
          </View>
        </View>
      ))}
    </ScrollView>
  );
}

export const MoveHistory = memo(MoveHistoryComponent);

const styles = StyleSheet.create({
  empty: {
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radii.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderStyle: 'dashed',
  },
  stripBox: { borderRadius: radii.md, borderWidth: StyleSheet.hairlineWidth, flexGrow: 0 },
  strip: { alignItems: 'center', paddingHorizontal: spacing.sm, minHeight: 44 },
  pair: { flexDirection: 'row', alignItems: 'center', marginRight: spacing.sm },
  cell: {
    minHeight: 36,
    minWidth: 40,
    paddingHorizontal: spacing.sm,
    borderRadius: radii.sm,
    alignItems: 'flex-start',
    justifyContent: 'center',
  },
  listBox: { borderRadius: radii.md, borderWidth: StyleSheet.hairlineWidth },
  listRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.sm },
  number: { width: 40 },
  listCell: { flex: 1 },
});
