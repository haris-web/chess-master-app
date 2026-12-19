import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Switch, TextInput, useWindowDimensions, View } from 'react-native';

import { PieceGlyph } from '@/components/board/ChessPiece';
import { AppButton } from '@/components/common/AppButton';
import { AppHeader } from '@/components/common/AppHeader';
import { AppText } from '@/components/common/AppText';
import { Icon } from '@/components/common/Icon';
import { Screen } from '@/components/common/Screen';
import { buildFen, parseFen, type EditorPosition } from '@/features/editor/fenBuilder';
import {
  availableCastling,
  possibleEnPassant,
  validatePosition,
} from '@/features/editor/positionValidator';
import { copyText, pasteText } from '@/features/game/exportService';
import { isLightSquare } from '@/lib/chess/boardGeometry';
import {
  FILES,
  RANKS,
  START_FEN,
  type Color,
  type PieceCode,
  type Square,
} from '@/lib/chess/types';
import { useTheme } from '@/lib/theme/theme';
import { radii, spacing, touchTarget, typography } from '@/lib/theme/tokens';

type Tool = PieceCode | 'erase';

const PALETTE: PieceCode[] = [
  'wK',
  'wQ',
  'wR',
  'wB',
  'wN',
  'wP',
  'bK',
  'bQ',
  'bR',
  'bB',
  'bN',
  'bP',
];

function fromFen(fen: string): EditorPosition {
  const res = parseFen(fen);
  if (res.ok) return res.position;
  return (parseFen(START_FEN) as { ok: true; position: EditorPosition }).position;
}

export const EMPTY_POSITION: EditorPosition = {
  board: {},
  turn: 'w',
  castling: { K: false, Q: false, k: false, q: false },
  enPassant: null,
  halfmove: 0,
  fullmove: 1,
};

/** Board editor: place pieces, set side to move, castling, en passant and counters. */
export default function CustomPositionScreen() {
  const params = useLocalSearchParams<{ fen?: string }>();
  const { colors, board: boardTheme } = useTheme();
  const { width } = useWindowDimensions();
  const [pos, setPos] = useState<EditorPosition>(() => fromFen(params.fen ?? START_FEN));
  const [tool, setTool] = useState<Tool>('wP');
  const [flipped, setFlipped] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const boardSize = Math.min(width - spacing.md * 2, 440);
  const sq = Math.floor(boardSize / 8);
  const castleAllowed = availableCastling(pos.board);
  const epOptions = possibleEnPassant(pos.board, pos.turn);

  // Rights that became impossible are dropped automatically.
  const normalised: EditorPosition = useMemo(
    () => ({
      ...pos,
      castling: {
        K: pos.castling.K && castleAllowed.K,
        Q: pos.castling.Q && castleAllowed.Q,
        k: pos.castling.k && castleAllowed.k,
        q: pos.castling.q && castleAllowed.q,
      },
      enPassant: pos.enPassant && epOptions.includes(pos.enPassant) ? pos.enPassant : null,
    }),
    [pos, castleAllowed.K, castleAllowed.Q, castleAllowed.k, castleAllowed.q, epOptions],
  );
  const fen = buildFen(normalised);
  const errors = validatePosition(normalised);
  const valid = errors.length === 0;

  const tapSquare = (square: Square) => {
    setPos((p) => {
      const board = { ...p.board };
      if (tool === 'erase' || board[square] === tool) delete board[square];
      else board[square] = tool;
      return { ...p, board };
    });
  };

  const ranks = flipped ? [...RANKS] : [...RANKS].reverse();
  const files = flipped ? [...FILES].reverse() : [...FILES];

  return (
    <Screen scroll header={<AppHeader title="Set up position" />} testID="position-editor">
      <View style={styles.wrap}>
        <View
          style={[styles.board, { width: sq * 8, height: sq * 8 }]}
          accessibilityLabel="Editor board"
        >
          {ranks.map((r) => (
            <View key={r} style={styles.rank}>
              {files.map((f) => {
                const square = `${f}${r}` as Square;
                const code = pos.board[square];
                return (
                  <Pressable
                    key={square}
                    onPress={() => tapSquare(square)}
                    testID={`edit-${square}`}
                    accessibilityRole="button"
                    accessibilityLabel={`${square}${code ? `, ${code}` : ', empty'}`}
                    style={{
                      width: sq,
                      height: sq,
                      backgroundColor: isLightSquare(square) ? boardTheme.light : boardTheme.dark,
                    }}
                  >
                    {code ? <PieceGlyph code={code} size={sq} /> : null}
                  </Pressable>
                );
              })}
            </View>
          ))}
        </View>

        <View style={styles.palette} accessibilityRole="radiogroup">
          {PALETTE.map((code) => (
            <Pressable
              key={code}
              onPress={() => setTool(code)}
              testID={`tool-${code}`}
              accessibilityRole="radio"
              accessibilityState={{ selected: tool === code }}
              accessibilityLabel={`Place ${code}`}
              style={[
                styles.tool,
                {
                  borderColor: tool === code ? colors.primary : colors.border,
                  backgroundColor: tool === code ? colors.primarySoft : colors.surface,
                },
              ]}
            >
              <PieceGlyph code={code} size={34} />
            </Pressable>
          ))}
          <Pressable
            onPress={() => setTool('erase')}
            testID="tool-erase"
            accessibilityRole="radio"
            accessibilityState={{ selected: tool === 'erase' }}
            accessibilityLabel="Eraser"
            style={[
              styles.tool,
              {
                borderColor: tool === 'erase' ? colors.primary : colors.border,
                backgroundColor: tool === 'erase' ? colors.primarySoft : colors.surface,
              },
            ]}
          >
            <Icon name="trash" color={colors.text} />
          </Pressable>
        </View>

        <View style={styles.buttons}>
          <AppButton
            label="Clear"
            variant="secondary"
            onPress={() => setPos(EMPTY_POSITION)}
            testID="edit-clear"
          />
          <AppButton
            label="Start position"
            variant="secondary"
            onPress={() => setPos(fromFen(START_FEN))}
            testID="edit-start"
          />
          <AppButton
            label="Flip"
            variant="secondary"
            icon="flip"
            onPress={() => setFlipped((v) => !v)}
            testID="edit-flip"
          />
          <AppButton
            label="Paste FEN"
            variant="secondary"
            onPress={async () => {
              const text = (await pasteText()).trim();
              const res = parseFen(text);
              if (!res.ok) setMessage(`Paste failed: ${res.error}`);
              else {
                setPos(res.position);
                setMessage('FEN pasted');
              }
            }}
            testID="edit-paste"
          />
          <AppButton
            label="Copy FEN"
            variant="secondary"
            onPress={async () => {
              await copyText(fen);
              setMessage('FEN copied');
            }}
            testID="edit-copy"
          />
        </View>

        <View style={styles.section}>
          <AppText variant="label">Side to move</AppText>
          <View style={styles.row}>
            {(['w', 'b'] as Color[]).map((c) => (
              <AppButton
                key={c}
                label={c === 'w' ? 'White' : 'Black'}
                variant={pos.turn === c ? 'primary' : 'secondary'}
                onPress={() => setPos((p) => ({ ...p, turn: c, enPassant: null }))}
                testID={`edit-turn-${c}`}
                style={styles.flex}
              />
            ))}
          </View>
        </View>

        <View style={styles.section}>
          <AppText variant="label">Castling</AppText>
          {(
            [
              ['K', 'White O-O'],
              ['Q', 'White O-O-O'],
              ['k', 'Black O-O'],
              ['q', 'Black O-O-O'],
            ] as const
          ).map(([k, label]) => (
            <View key={k} style={styles.switchRow}>
              <AppText style={[styles.flex, !castleAllowed[k] && { color: colors.textMuted }]}>
                {label}
              </AppText>
              <Switch
                testID={`edit-castle-${k}`}
                value={normalised.castling[k]}
                disabled={!castleAllowed[k]}
                onValueChange={(on) =>
                  setPos((p) => ({ ...p, castling: { ...p.castling, [k]: on } }))
                }
                accessibilityLabel={`${label} castling right`}
                trackColor={{ true: colors.primary, false: colors.border }}
                thumbColor={colors.surface}
              />
            </View>
          ))}
        </View>

        <View style={styles.section}>
          <AppText variant="label">En passant</AppText>
          <View style={styles.row}>
            <AppButton
              label="None"
              variant={normalised.enPassant === null ? 'primary' : 'secondary'}
              onPress={() => setPos((p) => ({ ...p, enPassant: null }))}
              testID="edit-ep-none"
            />
            {epOptions.map((s) => (
              <AppButton
                key={s}
                label={s}
                variant={normalised.enPassant === s ? 'primary' : 'secondary'}
                onPress={() => setPos((p) => ({ ...p, enPassant: s }))}
                testID={`edit-ep-${s}`}
              />
            ))}
          </View>
        </View>

        <View style={[styles.section, styles.row]}>
          <View style={styles.flex}>
            <AppText variant="caption">Halfmove clock</AppText>
            <TextInput
              testID="edit-halfmove"
              value={String(pos.halfmove)}
              onChangeText={(t) =>
                setPos((p) => ({ ...p, halfmove: Number(t.replace(/\D/g, '') || 0) }))
              }
              keyboardType="number-pad"
              maxLength={3}
              style={[
                styles.input,
                typography.body,
                { color: colors.text, borderColor: colors.border },
              ]}
            />
          </View>
          <View style={styles.flex}>
            <AppText variant="caption">Move number</AppText>
            <TextInput
              testID="edit-fullmove"
              value={String(pos.fullmove)}
              onChangeText={(t) =>
                setPos((p) => ({ ...p, fullmove: Math.max(1, Number(t.replace(/\D/g, '') || 1)) }))
              }
              keyboardType="number-pad"
              maxLength={4}
              style={[
                styles.input,
                typography.body,
                { color: colors.text, borderColor: colors.border },
              ]}
            />
          </View>
        </View>

        <AppText variant="caption" tone="muted" selectable testID="edit-fen">
          {fen}
        </AppText>
        {message ? (
          <AppText variant="caption" tone="primary" testID="edit-message">
            {message}
          </AppText>
        ) : null}
        {errors.length > 0 ? (
          <View style={styles.errors} testID="edit-errors" accessibilityRole="alert">
            {errors.map((e) => (
              <AppText key={e} variant="caption" tone="danger">
                • {e}
              </AppText>
            ))}
          </View>
        ) : null}

        <View style={styles.row}>
          <AppButton
            label="Play vs Friend"
            onPress={() => router.push({ pathname: '/game/friend', params: { fen } })}
            disabled={!valid}
            testID="edit-play-friend"
            style={styles.flex}
          />
          <AppButton
            label="Analyze"
            variant="secondary"
            onPress={() => router.push({ pathname: '/game/analysis', params: { fen } })}
            disabled={!valid}
            testID="edit-analyze"
            style={styles.flex}
          />
          <AppButton
            label="Play vs Computer"
            onPress={() => router.push({ pathname: '/game/computer', params: { fen } })}
            disabled={!valid}
            testID="edit-play-computer"
            style={styles.flex}
          />
        </View>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.md, paddingVertical: spacing.sm, alignItems: 'stretch' },
  board: { alignSelf: 'center', borderRadius: radii.sm, overflow: 'hidden' },
  rank: { flexDirection: 'row' },
  palette: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs, justifyContent: 'center' },
  tool: {
    width: touchTarget,
    height: touchTarget,
    borderRadius: radii.sm,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  section: { gap: spacing.xs },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  switchRow: { flexDirection: 'row', alignItems: 'center', minHeight: 40 },
  flex: { flex: 1 },
  input: {
    minHeight: touchTarget,
    borderWidth: 1,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
  },
  errors: { gap: 2 },
});
