import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { AppButton } from '@/components/common/AppButton';
import { AppModal } from '@/components/common/AppModal';
import { AppText } from '@/components/common/AppText';
import { parseFen } from '@/features/editor/fenBuilder';
import { validatePosition } from '@/features/editor/positionValidator';
import { pasteText } from '@/features/game/exportService';
import { importPgn, PGN_MAX_BYTES, type ParsedGame } from '@/features/game/pgn';
import { useTheme } from '@/lib/theme/theme';
import { radii, spacing, typography } from '@/lib/theme/tokens';

interface ImportSheetProps {
  visible: boolean;
  onClose: () => void;
  /** Chosen games from a PGN (one or all). */
  onImportGames: (games: ParsedGame[]) => void;
  /** A valid FEN position. */
  onImportFen: (fen: string) => void;
}

/** Paste or pick a PGN file, or paste a FEN. Every error is shown, nothing is imported partly. */
export function ImportSheet({ visible, onClose, onImportGames, onImportFen }: ImportSheetProps) {
  const { colors } = useTheme();
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [found, setFound] = useState<ParsedGame[] | null>(null);

  const reset = () => {
    setText('');
    setError(null);
    setFound(null);
  };

  const analyse = (input: string) => {
    setError(null);
    setFound(null);
    const trimmed = input.trim();
    // A single line with 4–6 fields and slashes is treated as a FEN.
    if (!trimmed.includes('\n') && /^[^\s]+\/[^\s]+\s+[wb]\b/.test(trimmed)) {
      const parsed = parseFen(trimmed);
      if (!parsed.ok) {
        setError(`FEN: ${parsed.error}`);
        return;
      }
      const problems = validatePosition(parsed.position);
      if (problems.length > 0) {
        setError(`FEN: ${problems.join('; ')}`);
        return;
      }
      reset();
      onImportFen(trimmed);
      return;
    }
    const res = importPgn(input);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    if (res.games.length === 1) {
      reset();
      onImportGames(res.games);
      return;
    }
    setFound(res.games);
  };

  const pickFile = async () => {
    setError(null);
    try {
      const res = await DocumentPicker.getDocumentAsync({
        type: ['application/x-chess-pgn', 'application/vnd.chess-pgn', 'text/plain', '*/*'],
        copyToCacheDirectory: true,
        multiple: false,
      });
      if (res.canceled) return;
      const asset = res.assets[0];
      if (!asset) return;
      if (asset.size !== undefined && asset.size > PGN_MAX_BYTES) {
        setError('This file is larger than 2 MB and cannot be imported.');
        return;
      }
      const content = await new File(asset.uri).text();
      setText(content.length > 20_000 ? `${content.slice(0, 20_000)}\n…` : content);
      analyse(content);
    } catch (e) {
      setError(
        e instanceof Error ? `Could not read the file: ${e.message}` : 'Could not read the file.',
      );
    }
  };

  return (
    <AppModal
      visible={visible}
      title="Import game or position"
      onDismiss={() => {
        reset();
        onClose();
      }}
      testID="import-sheet"
      actions={[
        {
          label: 'Cancel',
          variant: 'ghost',
          onPress: () => {
            reset();
            onClose();
          },
        },
        { label: 'Import', variant: 'primary', onPress: () => analyse(text), testID: 'import-run' },
      ]}
    >
      <View style={styles.body}>
        <AppText variant="caption" tone="muted">
          Paste PGN or FEN text, or open a .pgn file.
        </AppText>
        <TextInput
          testID="import-text"
          value={text}
          onChangeText={setText}
          multiline
          autoCapitalize="none"
          autoCorrect={false}
          placeholder={'[Event "…"]\n1. e4 e5 2. Nf3 …'}
          placeholderTextColor={colors.textMuted}
          accessibilityLabel="PGN or FEN text"
          style={[
            styles.input,
            typography.caption,
            { color: colors.text, borderColor: colors.border, backgroundColor: colors.background },
          ]}
        />
        <View style={styles.row}>
          <AppButton
            label="Paste"
            variant="secondary"
            onPress={async () => setText(await pasteText())}
            testID="import-paste"
            style={styles.flex}
          />
          <AppButton
            label="Open file"
            variant="secondary"
            icon="download"
            onPress={pickFile}
            testID="import-file"
            style={styles.flex}
          />
        </View>
        {error ? (
          <AppText variant="caption" tone="danger" testID="import-error" accessibilityRole="alert">
            {error}
          </AppText>
        ) : null}
        {found ? (
          <View style={styles.found} testID="import-found">
            <AppText variant="label">{found.length} games found</AppText>
            <ScrollView style={styles.list} nestedScrollEnabled>
              {found.map((g) => (
                <Pressable
                  key={g.index}
                  onPress={() => {
                    reset();
                    onImportGames([g]);
                  }}
                  accessibilityRole="button"
                  testID={`import-game-${g.index}`}
                  style={({ pressed }) => [
                    styles.item,
                    {
                      borderColor: colors.border,
                      backgroundColor: pressed ? colors.surfaceAlt : 'transparent',
                    },
                  ]}
                >
                  <AppText variant="label">
                    {g.headers.White ?? 'White'} – {g.headers.Black ?? 'Black'}
                  </AppText>
                  <AppText variant="caption" tone="muted">
                    {g.headers.Date ?? 'No date'} · {g.result}
                    {g.hadVariations ? ' · variations dropped (main line kept)' : ''}
                  </AppText>
                </Pressable>
              ))}
            </ScrollView>
            <AppButton
              label={`Import all ${found.length}`}
              onPress={() => {
                const all = found;
                reset();
                onImportGames(all);
              }}
              testID="import-all"
            />
          </View>
        ) : null}
      </View>
    </AppModal>
  );
}

const styles = StyleSheet.create({
  body: { gap: spacing.sm, marginTop: spacing.sm },
  input: {
    minHeight: 110,
    maxHeight: 180,
    borderWidth: 1,
    borderRadius: radii.md,
    padding: spacing.sm,
    textAlignVertical: 'top',
  },
  row: { flexDirection: 'row', gap: spacing.sm },
  flex: { flex: 1 },
  found: { gap: spacing.sm },
  list: { maxHeight: 200 },
  item: {
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
});
