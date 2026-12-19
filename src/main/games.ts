import { randomUUID } from 'crypto';

import { normalizeGame, normalizeSources, type StoredGame } from '../shared/gameSources';
import type { DriveGameCandidate, Game, GameInput } from '../shared/types';
import * as auth from './auth';
import * as backup from './backup';
import * as drive from './drive';
import * as gameConfig from './gameConfig';
import { getStore } from './store';

type Store = Awaited<ReturnType<typeof getStore>>;

/** Reads every game, migrating ones saved before sources existed. Writing the list back persists the migration. */
function readGames(store: Store): Game[] {
  return (store.get('games') as StoredGame[]).map(normalizeGame);
}

function assertValidSources(game: Pick<Game, 'sources'>): void {
  if (game.sources.length === 0) throw new Error('A game needs at least one folder to back up');
  if (game.sources.some((s) => !s.label || !s.localPath)) throw new Error('Every folder needs a name and a path');
}

export async function list(): Promise<Game[]> {
  const store = await getStore();
  return readGames(store).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function get(id: string): Promise<Game> {
  const store = await getStore();
  const game = readGames(store).find((g) => g.id === id);
  if (!game) throw new Error(`Game not found: ${id}`);
  return game;
}

export async function add(input: GameInput): Promise<Game> {
  const store = await getStore();
  const now = new Date().toISOString();
  const game: Game = {
    id: randomUUID(),
    name: input.name,
    sources: normalizeSources(input.sources),
    driveFolderId: input.driveFolderId,
    driveFolderPath: input.driveFolderPath,
    lastBackupAt: null,
    lastBackupStatus: 'never',
    createdAt: now,
    updatedAt: now,
  };
  assertValidSources(game);
  store.set('games', [...readGames(store), game]);
  void gameConfig.write(game);
  return game;
}

export async function update(id: string, patch: Partial<GameInput>): Promise<Game> {
  const store = await getStore();
  const games = readGames(store);
  const index = games.findIndex((g) => g.id === id);
  if (index === -1) throw new Error(`Game not found: ${id}`);
  const updated: Game = { ...games[index], ...patch, sources: normalizeSources(patch.sources ?? games[index].sources), updatedAt: new Date().toISOString() };
  assertValidSources(updated);
  games[index] = updated;
  store.set('games', games);
  void gameConfig.write(updated);
  return updated;
}

export async function remove(id: string): Promise<void> {
  const store = await getStore();
  store.set(
    'games',
    readGames(store).filter((g) => g.id !== id),
  );
}

export async function importGame(input: GameInput): Promise<Game> {
  const created = await add(input);
  if (!created.driveFolderId) return created;

  try {
    const versions = await backup.listVersions(created.driveFolderId);
    if (versions.length > 0) {
      return await recordBackupResult(created.id, { lastBackupAt: versions[0].createdAt, lastBackupStatus: 'success' });
    }
  } catch {
    // best-effort; keep the freshly created game as 'never' if Drive lookup fails
  }
  return created;
}

export async function listImportCandidates(): Promise<DriveGameCandidate[]> {
  const status = auth.getStatus();
  if (status.state !== 'connected' || !status.rootFolderId) return [];

  const store = await getStore();
  const claimedIds = new Set(
    readGames(store)
      .map((g) => g.driveFolderId)
      .filter((id): id is string => id !== null),
  );

  const rootPath = status.rootFolderPath ?? 'My Drive';
  const { folders } = await drive.listFolders(status.rootFolderId);
  const unclaimed = folders.filter((folder) => !claimedIds.has(folder.id));
  const synced = await gameConfig.readAll(status.rootFolderId);
  return unclaimed.map((folder) => ({ id: folder.id, name: folder.name, path: `${rootPath}/${folder.name}`, sources: synced.get(folder.id)?.sources ?? null }));
}

export async function recordBackupResult(id: string, result: { lastBackupAt: string | null; lastBackupStatus: Game['lastBackupStatus'] }): Promise<Game> {
  const store = await getStore();
  const games = readGames(store);
  const index = games.findIndex((g) => g.id === id);
  if (index === -1) throw new Error(`Game not found: ${id}`);
  const updated: Game = { ...games[index], ...result, updatedAt: new Date().toISOString() };
  games[index] = updated;
  store.set('games', games);
  return updated;
}
