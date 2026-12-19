import { Fragment, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppText } from '@/components/common/AppText';
import type { MoveTree } from '@/features/game/moveTree';
import { useTheme } from '@/lib/theme/theme';
import { radii, spacing } from '@/lib/theme/tokens';

interface VariationTreeProps {
  tree: MoveTree;
  currentId: string;
  onSelect: (nodeId: string) => void;
}

/** Move list with variations in brackets, indented under the move they branch from. */
export function VariationTree({ tree, currentId, onSelect }: VariationTreeProps) {
  const { colors } = useTheme();

  const chip = (id: string, forceNumber: boolean) => {
    const node = tree.nodes[id]!;
    const parent = tree.nodes[node.parent!]!;
    const [, turn, , , , full] = parent.fen.split(' ');
    const number = turn === 'w' ? `${full}. ` : forceNumber ? `${full}... ` : '';
    const selected = id === currentId;
    return (
      <Pressable
        key={id}
        onPress={() => onSelect(id)}
        accessibilityRole="button"
        accessibilityLabel={`${number}${node.san}`}
        accessibilityState={{ selected }}
        testID={`tree-${id}`}
        style={[styles.chip, selected && { backgroundColor: colors.primary }]}
      >
        <AppText variant="label" style={selected ? { color: colors.onPrimary } : undefined}>
          {number}
          {node.san}
        </AppText>
      </Pressable>
    );
  };

  /** One line from `startId` (exclusive). Variations open an indented block. */
  const line = (startId: string, depth: number): ReactNode => {
    const blocks: ReactNode[] = [];
    let row: ReactNode[] = [];
    let cur = tree.nodes[startId]!;
    let force = true;
    while (cur.children.length > 0) {
      const [main, ...vars] = cur.children;
      row.push(chip(main!, force));
      force = false;
      if (vars.length > 0) {
        blocks.push(
          <View key={`row-${main}`} style={styles.row}>
            {row}
          </View>,
        );
        row = [];
        for (const v of vars) {
          blocks.push(
            <View
              key={`var-${v}`}
              style={[
                styles.variation,
                { borderLeftColor: colors.border, marginLeft: spacing.sm * (depth + 1) },
              ]}
            >
              <View style={styles.row}>
                <AppText tone="muted">(</AppText>
                {chip(v, true)}
              </View>
              {line(v, depth + 1)}
              <AppText tone="muted">)</AppText>
            </View>,
          );
        }
        force = true;
      }
      cur = tree.nodes[main!]!;
    }
    if (row.length > 0) {
      blocks.push(
        <View key={`row-end-${startId}`} style={styles.row}>
          {row}
        </View>,
      );
    }
    return <Fragment>{blocks}</Fragment>;
  };

  return (
    <View style={styles.wrap} testID="variation-tree">
      {tree.nodes[tree.rootId]!.children.length === 0 ? (
        <AppText variant="caption" tone="muted">
          Make a move on the board to start.
        </AppText>
      ) : (
        line(tree.rootId, 0)
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 2 },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center' },
  chip: { paddingHorizontal: 6, paddingVertical: 3, borderRadius: radii.sm },
  variation: { borderLeftWidth: 2, paddingLeft: spacing.xs },
});
