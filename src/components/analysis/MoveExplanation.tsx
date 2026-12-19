import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/common/AppText';
import type { MoveAnalysis, PositionEval } from '@/features/analysis/analysisTypes';
import { CLASSIFICATION_LABELS } from '@/features/analysis/analysisTypes';

import { ClassificationBadge } from './ClassificationBadge';
import { evalText } from './EvalBar';

/** "Nf3 is a Mistake (−1.3). Best was Bxf7+ (+1.8)." / "Qh5 allows mate in 2." */
export function explainMove(
  m: MoveAnalysis,
  before: PositionEval | null,
  after: PositionEval | null,
): string {
  const label = CLASSIFICATION_LABELS[m.classification];
  const article = /^[AEIOU]/.test(label) ? 'an' : 'a';
  if (after?.terminal === 'checkmate') return `${m.san} is checkmate.`;
  if (m.label === 'Allows mate' && after?.score?.type === 'mate') {
    return `${m.san} allows mate in ${Math.abs(after.score.value)}.`;
  }
  const afterText = after?.score ? ` (${evalText(after.score)})` : '';
  if (m.label === 'Missed mate') {
    return `${m.san} misses a forced mate${afterText}.${m.bestSan ? ` Best was ${m.bestSan}.` : ''}`;
  }
  const head = `${m.san} is ${article} ${label}${afterText}.`;
  if (m.classification === 'best' || !m.bestSan || m.bestUci === m.uci) return head;
  return `${head} Best was ${m.bestSan}${before?.score ? ` (${evalText(before.score)})` : ''}.`;
}

export function MoveExplanation({
  move,
  before,
  after,
}: {
  move: MoveAnalysis | null;
  before: PositionEval | null;
  after: PositionEval | null;
}) {
  if (!move) {
    return (
      <AppText variant="caption" tone="muted" testID="move-explanation">
        Select a move to see how it was rated.
      </AppText>
    );
  }
  return (
    <View style={styles.row} testID="move-explanation">
      <ClassificationBadge classification={move.classification} compact />
      <AppText style={styles.text}>{explainMove(move, before, after)}</AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  text: { flex: 1 },
});
