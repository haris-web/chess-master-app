/**
 * Schema versions for stored game data. Every stored game document carries
 * `schemaVersion`; `migrateGameDocument` upgrades older documents on read.
 *
 * v1 (Phase 4 record shape): a bare GameRecord with `version: 1` and no
 *     `schemaVersion`, `source` or live state.
 * v2 (Phase 5): { schemaVersion: 2, source, record, live? }.
 */
export const GAME_SCHEMA_VERSION = 2;

export type GameSource = 'played' | 'imported' | 'lan' | 'analysis';

/** A stored v1 document (see above). */
export interface GameDocumentV1 {
  version: 1;
  [key: string]: unknown;
}

type Migration = (doc: Record<string, unknown>) => Record<string, unknown>;

/** migrations[n] upgrades a document from version n to n + 1. */
const migrations: Record<number, Migration> = {
  1: (doc) => {
    const { version: _v, ...record } = doc;
    return {
      schemaVersion: 2,
      source: 'played',
      record: { ...record, version: 1 },
      live: null,
    };
  },
};

export function documentVersion(doc: Record<string, unknown>): number {
  if (typeof doc.schemaVersion === 'number') return doc.schemaVersion;
  if (doc.version === 1) return 1;
  return 0;
}

/**
 * Upgrades a stored game document to the current schema. Throws when the
 * version is unknown or newer than this app understands.
 */
export function migrateGameDocument(doc: Record<string, unknown>): Record<string, unknown> {
  let version = documentVersion(doc);
  if (version === 0) throw new Error('Unknown document version');
  if (version > GAME_SCHEMA_VERSION) throw new Error(`Document is from a newer app (v${version})`);
  let out = doc;
  while (version < GAME_SCHEMA_VERSION) {
    const step = migrations[version];
    if (!step) throw new Error(`No migration from v${version}`);
    out = step(out);
    version = documentVersion(out);
  }
  return out;
}
