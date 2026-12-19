import { router, useFocusEffect } from 'expo-router';
import { memo, useCallback, useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';

import { AppButton } from '@/components/common/AppButton';
import { AppHeader } from '@/components/common/AppHeader';
import { AppModal } from '@/components/common/AppModal';
import { AppText } from '@/components/common/AppText';
import { EmptyState } from '@/components/common/EmptyState';
import { Icon } from '@/components/common/Icon';
import { Screen } from '@/components/common/Screen';
import { ExportSheet } from '@/components/game/ExportSheet';
import { ImportSheet } from '@/components/game/ImportSheet';
import { importedDocument } from '@/features/game/gameImport';
import {
  deleteAllSavedGames,
  deleteSavedGame,
  listSavedGames,
  loadSavedGame,
  saveGamesToList,
  type GameDocument,
  type SavedGameSummary,
} from '@/features/game/gamePersistence';
import {
  filterSaved,
  SAVED_FILTERS,
  summaryLine,
  type SavedFilter,
} from '@/features/game/savedGamesList';
import { useTheme } from '@/lib/theme/theme';
import { radii, spacing, touchTarget } from '@/lib/theme/tokens';
import { useGameStore } from '@/store/gameStore';

export default function SavedGamesScreen() {
  const { colors } = useTheme();
  const [games, setGames] = useState<SavedGameSummary[]>([]);
  const [filter, setFilter] = useState<SavedFilter>('all');
  const [confirmDelete, setConfirmDelete] = useState<SavedGameSummary | null>(null);
  const [confirmAll, setConfirmAll] = useState(false);
  const [exportDoc, setExportDoc] = useState<GameDocument | null>(null);
  const [importing, setImporting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const reload = useCallback(() => setGames(listSavedGames()), []);
  useFocusEffect(reload);

  const shown = useMemo(() => filterSaved(games, filter), [games, filter]);

  const open = useCallback((id: string) => router.push(`/saved-games/${id}`), []);
  const doExport = useCallback((id: string) => {
    const doc = loadSavedGame(id);
    if (doc) setExportDoc(doc);
    else setNotice('This game could not be read.');
  }, []);
  const doContinue = useCallback((id: string) => {
    const doc = loadSavedGame(id);
    if (!doc || !doc.live || !useGameStore.getState().restore(doc)) {
      setNotice('This game cannot be continued.');
      return;
    }
    deleteSavedGame(id);
    router.push({
      pathname: doc.record.mode === 'computer' ? '/game/computer' : '/game/friend',
      params: { resume: '1' },
    });
  }, []);

  return (
    <Screen
      header={
        <AppHeader
          title="Saved Games"
          right={
            <Pressable
              onPress={() => setImporting(true)}
              accessibilityRole="button"
              accessibilityLabel="Import PGN or FEN"
              testID="saved-import"
              hitSlop={8}
              style={styles.headerButton}
            >
              <Icon name="download" color={colors.text} />
            </Pressable>
          }
        />
      }
      testID="saved-games"
    >
      <View style={styles.filters} accessibilityRole="tablist">
        {SAVED_FILTERS.map((f) => {
          const selected = f.id === filter;
          return (
            <Pressable
              key={f.id}
              onPress={() => setFilter(f.id)}
              accessibilityRole="tab"
              accessibilityState={{ selected }}
              testID={`filter-${f.id}`}
              style={[
                styles.chip,
                {
                  backgroundColor: selected ? colors.primary : colors.surface,
                  borderColor: selected ? colors.primary : colors.border,
                },
              ]}
            >
              <AppText variant="caption" tone={selected ? 'onPrimary' : 'default'}>
                {f.label}
              </AppText>
            </Pressable>
          );
        })}
      </View>
      {notice ? (
        <AppText variant="caption" tone="danger" testID="saved-notice">
          {notice}
        </AppText>
      ) : null}
      {shown.length === 0 ? (
        <EmptyState
          icon="saved"
          title={games.length === 0 ? 'No saved games yet' : 'No games in this filter'}
          message="Finished games are saved here automatically. You can also import PGN files."
          actionLabel="Play vs Computer"
          onAction={() => router.push('/game/computer')}
        />
      ) : (
        <FlatList
          data={shown}
          keyExtractor={(g) => g.id}
          testID="saved-list"
          initialNumToRender={12}
          windowSize={7}
          contentContainerStyle={styles.listContent}
          renderItem={({ item }) => (
            <SavedRow
              game={item}
              onOpen={open}
              onContinue={doContinue}
              onExport={doExport}
              onDelete={setConfirmDelete}
            />
          )}
          ListFooterComponent={
            <AppButton
              label="Delete all games"
              variant="ghost"
              icon="trash"
              onPress={() => setConfirmAll(true)}
              testID="saved-delete-all"
            />
          }
        />
      )}

      <AppModal
        visible={confirmDelete !== null}
        title="Delete this game?"
        message={
          confirmDelete
            ? `${confirmDelete.white} vs ${confirmDelete.black}. This cannot be undone.`
            : ''
        }
        onDismiss={() => setConfirmDelete(null)}
        testID="delete-dialog"
        actions={[
          { label: 'Cancel', variant: 'secondary', onPress: () => setConfirmDelete(null) },
          {
            label: 'Delete',
            variant: 'danger',
            testID: 'delete-confirm',
            onPress: () => {
              if (confirmDelete) deleteSavedGame(confirmDelete.id);
              setConfirmDelete(null);
              reload();
            },
          },
        ]}
      />
      <AppModal
        visible={confirmAll}
        title="Delete all saved games?"
        message={`${games.length} games will be deleted. This cannot be undone.`}
        onDismiss={() => setConfirmAll(false)}
        testID="delete-all-dialog"
        actions={[
          { label: 'Cancel', variant: 'secondary', onPress: () => setConfirmAll(false) },
          {
            label: 'Delete all',
            variant: 'danger',
            testID: 'delete-all-confirm',
            onPress: () => {
              deleteAllSavedGames();
              setConfirmAll(false);
              reload();
            },
          },
        ]}
      />
      <ExportSheet
        visible={exportDoc !== null}
        doc={exportDoc}
        onClose={() => setExportDoc(null)}
      />
      <ImportSheet
        visible={importing}
        onClose={() => setImporting(false)}
        onImportGames={(parsed) => {
          const now = Date.now();
          const docs = parsed.map((g) => importedDocument(g, now));
          saveGamesToList(docs);
          setImporting(false);
          reload();
          if (docs.length === 1) router.push(`/saved-games/${docs[0]!.record.id}`);
          else setNotice(`${docs.length} games imported.`);
        }}
        onImportFen={(fen) => {
          setImporting(false);
          router.push({ pathname: '/game/custom-position', params: { fen } });
        }}
      />
    </Screen>
  );
}

const SavedRow = memo(function SavedRow({
  game,
  onOpen,
  onContinue,
  onExport,
  onDelete,
}: {
  game: SavedGameSummary;
  onOpen: (id: string) => void;
  onContinue: (id: string) => void;
  onExport: (id: string) => void;
  onDelete: (g: SavedGameSummary) => void;
}) {
  const { colors } = useTheme();
  return (
    <View style={[styles.row, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <Pressable
        onPress={() => onOpen(game.id)}
        accessibilityRole="button"
        accessibilityLabel={`Open ${game.white} versus ${game.black}, ${game.result}`}
        testID={`saved-${game.id}`}
        style={styles.rowMain}
      >
        <View style={styles.rowTitle}>
          <AppText variant="label" style={styles.flex} numberOfLines={1}>
            {game.white} vs {game.black}
          </AppText>
          <AppText variant="label" tone={game.finished ? 'primary' : 'accent'}>
            {game.finished ? game.result : 'Unfinished'}
          </AppText>
        </View>
        <AppText variant="caption" tone="muted" numberOfLines={1}>
          {summaryLine(game)}
        </AppText>
        {game.reason ? (
          <AppText variant="caption" tone="muted" numberOfLines={1}>
            {game.reason}
          </AppText>
        ) : null}
      </Pressable>
      <View style={styles.rowActions}>
        {!game.finished && game.source !== 'imported' ? (
          <AppButton
            label="Continue"
            variant="secondary"
            onPress={() => onContinue(game.id)}
            testID={`saved-continue-${game.id}`}
          />
        ) : null}
        <AppButton
          label="Export"
          variant="ghost"
          icon="share"
          onPress={() => onExport(game.id)}
          testID={`saved-export-${game.id}`}
        />
        <AppButton
          label="Analyze"
          variant="ghost"
          icon="analysis"
          onPress={() => router.push({ pathname: '/game/review/[id]', params: { id: game.id } })}
          testID={`saved-analyze-${game.id}`}
        />
        <AppButton
          label="Delete"
          variant="ghost"
          icon="trash"
          onPress={() => onDelete(game)}
          testID={`saved-delete-${game.id}`}
        />
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  headerButton: {
    width: touchTarget,
    height: touchTarget,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filters: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs, marginBottom: spacing.sm },
  chip: {
    minHeight: 36,
    paddingHorizontal: spacing.md,
    borderRadius: radii.pill,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  listContent: { gap: spacing.sm, paddingBottom: spacing.xl },
  row: { borderRadius: radii.md, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  rowMain: { padding: spacing.md, gap: 2 },
  rowTitle: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  rowActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: spacing.xs,
    paddingHorizontal: spacing.sm,
    paddingBottom: spacing.sm,
  },
  flex: { flex: 1 },
});
