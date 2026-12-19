import type { SavedGameSummary } from './gamePersistence';

export type SavedFilter = 'all' | 'computer' | 'friend' | 'imported' | 'lan';

export const SAVED_FILTERS: { id: SavedFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'computer', label: 'vs Computer' },
  { id: 'friend', label: 'vs Friend' },
  { id: 'imported', label: 'Imported' },
  { id: 'lan', label: 'Wi-Fi' },
];

export function filterSaved(list: SavedGameSummary[], filter: SavedFilter): SavedGameSummary[] {
  switch (filter) {
    case 'all':
      return list;
    case 'imported':
      return list.filter((g) => g.source === 'imported' || g.source === 'analysis');
    case 'lan':
      return list.filter((g) => g.source === 'lan' || g.mode === 'lan');
    default:
      return list.filter((g) => g.source === 'played' && g.mode === filter);
  }
}

export function summaryLine(g: SavedGameSummary): string {
  const date = new Date(g.startedAt).toLocaleDateString();
  const mode =
    g.source === 'imported'
      ? 'Imported'
      : g.source === 'analysis'
        ? 'From analysis'
        : g.mode === 'computer'
          ? `vs Computer${g.level ? ` · L${g.level}` : ''}`
          : g.mode === 'lan'
            ? 'Wi-Fi'
            : 'vs Friend';
  const moves = Math.ceil(g.moveCount / 2);
  return `${date} · ${mode} · ${moves} ${moves === 1 ? 'move' : 'moves'} · ${g.timeControlLabel}`;
}
