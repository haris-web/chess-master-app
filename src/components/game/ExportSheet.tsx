import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AppButton } from '@/components/common/AppButton';
import { AppModal } from '@/components/common/AppModal';
import { AppText } from '@/components/common/AppText';
import type { GameDocument } from '@/features/game/gamePersistence';
import { copyText, pgnOf, sharePgnFile, shareText } from '@/features/game/exportService';
import { spacing } from '@/lib/theme/tokens';

interface ExportSheetProps {
  visible: boolean;
  doc: GameDocument | null;
  /** FEN of the position on screen (defaults to the final position). */
  fen?: string;
  onClose: () => void;
}

/** Copy or share a game as PGN, or the current position as FEN. */
export function ExportSheet({ visible, doc, fen, onClose }: ExportSheetProps) {
  const [message, setMessage] = useState<string | null>(null);
  const positionFen = fen ?? doc?.record.finalFen ?? '';

  const run = async (action: () => Promise<void>, done: string) => {
    try {
      await action();
      setMessage(done);
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'That did not work.');
    }
  };

  return (
    <AppModal
      visible={visible && doc !== null}
      title="Export"
      onDismiss={() => {
        setMessage(null);
        onClose();
      }}
      testID="export-sheet"
      actions={[
        {
          label: 'Close',
          variant: 'ghost',
          onPress: () => {
            setMessage(null);
            onClose();
          },
        },
      ]}
    >
      {doc ? (
        <View style={styles.body}>
          <AppText variant="label">Game (PGN)</AppText>
          <View style={styles.row}>
            <AppButton
              label="Copy PGN"
              variant="secondary"
              icon="save"
              onPress={() => run(() => copyText(pgnOf(doc)), 'PGN copied')}
              testID="export-copy-pgn"
              style={styles.flex}
            />
            <AppButton
              label="Share file"
              variant="secondary"
              icon="share"
              onPress={() => run(() => sharePgnFile(doc), 'Share sheet opened')}
              testID="export-share-pgn"
              style={styles.flex}
            />
          </View>
          <AppButton
            label="Share PGN as text"
            variant="ghost"
            onPress={() =>
              run(() => shareText(pgnOf(doc), 'Chess game (PGN)'), 'Share sheet opened')
            }
            testID="export-share-text"
          />
          <AppText variant="label">Position (FEN)</AppText>
          <AppText variant="caption" tone="muted" selectable testID="export-fen">
            {positionFen}
          </AppText>
          <View style={styles.row}>
            <AppButton
              label="Copy FEN"
              variant="secondary"
              onPress={() => run(() => copyText(positionFen), 'FEN copied')}
              testID="export-copy-fen"
              style={styles.flex}
            />
            <AppButton
              label="Share FEN"
              variant="secondary"
              onPress={() =>
                run(() => shareText(positionFen, 'Chess position (FEN)'), 'Share sheet opened')
              }
              testID="export-share-fen"
              style={styles.flex}
            />
          </View>
          {message ? (
            <AppText
              variant="caption"
              tone="primary"
              testID="export-message"
              accessibilityLiveRegion="polite"
            >
              {message}
            </AppText>
          ) : null}
        </View>
      ) : null}
    </AppModal>
  );
}

const styles = StyleSheet.create({
  body: { gap: spacing.sm, marginTop: spacing.sm },
  row: { flexDirection: 'row', gap: spacing.sm },
  flex: { flex: 1 },
});
