import * as Clipboard from 'expo-clipboard';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Share } from 'react-native';

import type { GameDocument } from './gamePersistence';
import { exportPgn } from './pgn';

const PGN_PREFIX = 'chess-master_';
/** Shared files older than this are removed from the cache. */
const CACHE_MAX_AGE_MS = 24 * 60 * 60 * 1000;

function slug(text: string): string {
  return (
    text
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 30) || 'player'
  );
}

/** e.g. chess-master_2026-12-18_white-vs-stockfish-l5.pgn (letters, digits, - and _ only). */
export function pgnFileName(doc: GameDocument): string {
  const d = new Date(doc.record.startedAt);
  const pad = (n: number) => String(n).padStart(2, '0');
  const date = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const name = (n: string) => slug(n.replace(/^Computer · Level (\d+)$/, 'stockfish-l$1'));
  return `${PGN_PREFIX}${date}_${name(doc.record.players.white)}-vs-${name(doc.record.players.black)}.pgn`;
}

export function pgnOf(doc: GameDocument): string {
  return exportPgn(doc.record, { clockHistory: doc.live?.clockHistory });
}

export async function copyText(text: string): Promise<void> {
  await Clipboard.setStringAsync(text);
}

export async function pasteText(): Promise<string> {
  return Clipboard.getStringAsync();
}

/** Deletes old shared PGN files from the cache directory. */
export function cleanShareCache(now: number = Date.now()): void {
  try {
    for (const entry of Paths.cache.list()) {
      if (!(entry instanceof File) || !entry.name.startsWith(PGN_PREFIX)) continue;
      const modified = entry.modificationTime ?? 0;
      if (now - modified > CACHE_MAX_AGE_MS) entry.delete();
    }
  } catch (e) {
    console.warn('[export] cache cleanup failed', e);
  }
}

/** Writes the PGN to a cache file and opens the share sheet. */
export async function sharePgnFile(doc: GameDocument): Promise<void> {
  cleanShareCache();
  const file = new File(Paths.cache, pgnFileName(doc));
  file.create({ overwrite: true });
  await file.write(pgnOf(doc));
  if (!(await Sharing.isAvailableAsync())) {
    throw new Error('Sharing is not available on this device.');
  }
  await Sharing.shareAsync(file.uri, {
    mimeType: 'application/x-chess-pgn',
    dialogTitle: 'Share game (PGN)',
  });
}

/** Shares plain text (PGN or FEN) through the system share sheet. */
export async function shareText(text: string, title: string): Promise<void> {
  await Share.share({ message: text, title });
}
