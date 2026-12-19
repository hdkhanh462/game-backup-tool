import { normalizeFilter } from './gameFilter';
import type { BackupManifest, BackupManifestFileEntry, BackupVersionSource, Game, GameSource } from './types';

/** Games and backups created before sources existed have exactly one folder; it is migrated to a source with this id. */
export const LEGACY_SOURCE_ID = 'saves';
export const LEGACY_SOURCE_LABEL = 'Saves';

export function slugify(label: string): string {
  const slug = label
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/gi, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug || 'source';
}

type RawSource = Partial<Omit<GameSource, 'filter'>> & { filter?: Parameters<typeof normalizeFilter>[0] };

/** Trims fields, migrates filters, and gives every source without an id a unique one derived from its label. */
export function normalizeSources(list: RawSource[] | null | undefined): GameSource[] {
  const items = list ?? [];
  const used = new Set(items.map((s) => s.id?.trim()).filter((id): id is string => !!id));
  return items.map((s) => {
    const label = (s.label ?? '').trim();
    let id = s.id?.trim() ?? '';
    if (!id) {
      const base = slugify(label);
      id = base;
      for (let n = 2; used.has(id); n++) id = `${base}-${n}`;
      used.add(id);
    }
    return { id, label, localPath: (s.localPath ?? '').trim(), filter: normalizeFilter(s.filter), enabled: s.enabled !== false };
  });
}

/** A game as it may sit in the store: current, or from before sources existed (a single localPath and filter). */
export type StoredGame = Omit<Game, 'sources'> & { sources?: RawSource[]; localPath?: string; filter?: Parameters<typeof normalizeFilter>[0] };

export function normalizeGame(stored: StoredGame): Game {
  const { sources, localPath, filter, ...rest } = stored;
  if (sources) return { ...rest, sources: normalizeSources(sources) };
  const legacy = localPath ? [{ id: LEGACY_SOURCE_ID, label: LEGACY_SOURCE_LABEL, localPath, filter, enabled: true }] : [];
  return { ...rest, sources: normalizeSources(legacy) };
}

/** Which source a manifest entry belongs to (entries from schemaVersion 1 manifests have none). */
export function entrySourceId(entry: BackupManifestFileEntry): string {
  return entry.source ?? LEGACY_SOURCE_ID;
}

export function manifestSources(manifest: BackupManifest): BackupVersionSource[] {
  if (manifest.sources) return manifest.sources;
  return [{ id: LEGACY_SOURCE_ID, label: LEGACY_SOURCE_LABEL, fileCount: manifest.fileCount, totalBytes: manifest.totalBytes }];
}

/** Sources of a version that a plain "restore" should touch: enabled ones that are configured for this game. */
export function defaultRestoreSourceIds(game: Pick<Game, 'sources'>, versionSources: BackupVersionSource[]): string[] {
  const enabled = new Set(game.sources.filter((s) => s.enabled).map((s) => s.id));
  return versionSources.filter((s) => enabled.has(s.id)).map((s) => s.id);
}
