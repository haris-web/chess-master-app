import { memo } from 'react';
import { StyleSheet, View } from 'react-native';

import { PIECE_NAMES, pieceCode, type Color, type PieceType } from '@/lib/chess/types';

import { PieceGlyph } from '../board/ChessPiece';

interface CapturedPiecesProps {
  /** Captured piece types, already grouped and sorted P, N, B, R, Q. */
  pieces: readonly PieceType[];
  /** Colour of the captured pieces (the opponent of the capturer). */
  color: Color;
  size?: number;
}

export function capturedLabel(pieces: readonly PieceType[]): string {
  if (pieces.length === 0) return 'No captures';
  const counts = new Map<PieceType, number>();
  for (const p of pieces) counts.set(p, (counts.get(p) ?? 0) + 1);
  const parts = [...counts].map(([p, n]) => (n === 1 ? PIECE_NAMES[p] : `${n} ${PIECE_NAMES[p]}s`));
  return `Captured: ${parts.join(', ')}`;
}

/** Row of captured pieces; identical pieces overlap so long lists stay compact. */
function CapturedPiecesComponent({ pieces, color, size = 18 }: CapturedPiecesProps) {
  return (
    <View style={styles.row} accessible accessibilityLabel={capturedLabel(pieces)}>
      {pieces.map((p, i) => {
        const sameAsPrev = i > 0 && pieces[i - 1] === p;
        return (
          <View key={i} style={{ marginLeft: i === 0 ? 0 : sameAsPrev ? -size * 0.55 : 2 }}>
            <PieceGlyph code={pieceCode(color, p)} size={size} />
          </View>
        );
      })}
    </View>
  );
}

export const CapturedPieces = memo(CapturedPiecesComponent);

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', minHeight: 18, flexShrink: 1 },
});
