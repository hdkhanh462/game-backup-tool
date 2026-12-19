import { createHash } from 'crypto';
import { createReadStream } from 'fs';
import { readdir, stat } from 'fs/promises';
import { hostname } from 'os';
import path from 'path';

import { isFileIncluded } from '../shared/gameFilter';
import { entrySourceId, manifestSources } from '../shared/gameSources';
import type { BackupManifest, BackupManifestFileEntry, BackupRunOptions, BackupRunResult, BackupVersion, BackupVersionSource, Game, TransferProgress } from '../shared/types';
import * as drive from './drive';
import * as gameConfig from './gameConfig';
import * as games from './games';
import { expandPath } from './pathTemplate';
import * as settingsModule from './settings';

interface ScannedFile {
  sourceId: string;
  relativePath: string;
  absolutePath: string;
  size: number;
  sha256: string;
}

function toPosix(p: string): string {
  return p.split(path.sep).join('/');
}

function formatVersionName(date: Date): string {
  const pad = (n: number): string => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}-${pad(date.getMinutes())}-${pad(date.getSeconds())}`;
}

async function walk(dir: string, results: string[] = []): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    const absolutePath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      await walk(absolutePath, results);
    } else if (entry.isFile()) {
      results.push(absolutePath);
    }
  }
  return results;
}

function hashFile(absolutePath: string, onChunk: (bytes: number) => void): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = createHash('sha256');
    const stream = createReadStream(absolutePath);
    stream.on('data', (chunk: string | Buffer) => {
      hash.update(chunk);
      onChunk(chunk.length);
    });
    stream.on('error', reject);
    stream.on('end', () => resolve(hash.digest('hex')));
  });
}

async function ensureDriveDir(dirPath: string, rootId: string, cache: Map<string, string>): Promise<string> {
  if (!dirPath) return rootId;
  const cached = cache.get(dirPath);
  if (cached) return cached;
  const parentDir = path.posix.dirname(dirPath);
  const parentId = await ensureDriveDir(parentDir === '.' ? '' : parentDir, rootId, cache);
  const name = path.posix.basename(dirPath);
  const folder = await drive.createFolder(name, parentId);
  cache.set(dirPath, folder.id);
  return folder.id;
}

async function findManifestFileId(versionFolderId: string): Promise<string | null> {
  const files = await drive.listFiles(versionFolderId);
  return files.find((f) => f.name === 'manifest.json')?.id ?? null;
}

async function fetchManifest(manifestFileId: string): Promise<BackupManifest | null> {
  try {
    const buffer = await drive.downloadFileContent(manifestFileId);
    return JSON.parse(buffer.toString('utf-8')) as BackupManifest;
  } catch {
    return null;
  }
}

export async function listVersions(driveFolderId: string): Promise<BackupVersion[]> {
  const { folders } = await drive.listFolders(driveFolderId);
  const sorted = [...folders].sort((a, b) => b.name.localeCompare(a.name));
  const versions: BackupVersion[] = [];
  for (const folder of sorted) {
    const manifestFileId = await findManifestFileId(folder.id);
    if (!manifestFileId) continue;
    const manifest = await fetchManifest(manifestFileId);
    if (!manifest) continue;
    versions.push({
      id: folder.id,
      name: folder.name,
      createdAt: manifest.createdAt,
      device: manifest.device,
      totalBytes: manifest.totalBytes,
      fileCount: manifest.fileCount,
      sources: manifestSources(manifest),
    });
  }
  return versions;
}

const MAX_PREVIOUS_VERSIONS_SCANNED = 10;

function entryKey(sourceId: string, relativePath: string): string {
  return `${sourceId}\0${relativePath}`;
}

/**
 * Previously uploaded files to reuse for incremental backups. A version may contain only some of the sources, so this walks back through
 * recent versions until every requested source has been seen (the newest copy of a file wins).
 */
async function fetchPreviousEntries(driveFolderId: string, sourceIds: string[]): Promise<Map<string, BackupManifestFileEntry>> {
  const previous = new Map<string, BackupManifestFileEntry>();
  const pending = new Set(sourceIds);
  const { folders } = await drive.listFolders(driveFolderId);
  const sorted = [...folders].sort((a, b) => b.name.localeCompare(a.name)).slice(0, MAX_PREVIOUS_VERSIONS_SCANNED);
  for (const folder of sorted) {
    if (pending.size === 0) break;
    const manifestFileId = await findManifestFileId(folder.id);
    if (!manifestFileId) continue;
    const manifest = await fetchManifest(manifestFileId);
    if (!manifest) continue;
    for (const entry of manifest.files) {
      const sourceId = entrySourceId(entry);
      if (pending.has(sourceId)) previous.set(entryKey(sourceId, entry.path), entry);
    }
    for (const source of manifestSources(manifest)) pending.delete(source.id);
  }
  return previous;
}

export async function fetchVersionManifest(versionId: string): Promise<BackupManifest> {
  const manifestFileId = await findManifestFileId(versionId);
  if (!manifestFileId) throw new Error('This version is missing its manifest and cannot be used');
  const manifest = await fetchManifest(manifestFileId);
  if (!manifest) throw new Error('Failed to read this version’s manifest');
  return manifest;
}

export async function deleteVersion(versionId: string): Promise<void> {
  await drive.deleteFile(versionId);
}

export async function runBackup(game: Game, onProgress: (progress: TransferProgress) => void, options: BackupRunOptions & { skipMissing?: boolean } = {}): Promise<BackupRunResult> {
  const gameId = game.id;
  if (!game.driveFolderId) throw new Error('This game has no Drive folder configured');

  const emit = (partial: Omit<TransferProgress, 'gameId' | 'op'>): void => {
    onProgress({ ...partial, gameId, op: 'backup' });
  };

  try {
    const sources = game.sources.filter((s) => (options.sourceIds ? options.sourceIds.includes(s.id) : s.enabled));
    if (sources.length === 0) throw new Error('No folders are selected for backup');

    emit({ phase: 'scanning', filesDone: 0, filesTotal: 0, bytesDone: 0, bytesTotal: 0 });
    const found: { sourceId: string; rootDir: string; absolutePath: string; size: number }[] = [];
    const scannedSourceIds: string[] = [];
    for (const source of sources) {
      const rootDir = expandPath(source.localPath);
      const exists = await stat(rootDir).then(
        (s) => s.isDirectory(),
        () => false,
      );
      if (!exists) {
        if (options.skipMissing) continue;
        throw new Error(`Folder for "${source.label}" was not found: ${rootDir}`);
      }
      scannedSourceIds.push(source.id);
      const absoluteFiles = (await walk(rootDir)).filter((f) => isFileIncluded(source.filter, toPosix(path.relative(rootDir, f))));
      const sizes = await Promise.all(absoluteFiles.map(async (f) => (await stat(f)).size));
      absoluteFiles.forEach((absolutePath, i) => found.push({ sourceId: source.id, rootDir, absolutePath, size: sizes[i] }));
    }
    const bytesTotal = found.reduce((a, f) => a + f.size, 0);
    const filesTotal = found.length;

    const scanned: ScannedFile[] = [];
    let hashedBytes = 0;
    for (let i = 0; i < found.length; i++) {
      const { sourceId, rootDir, absolutePath, size } = found[i];
      const relativePath = toPosix(path.relative(rootDir, absolutePath));
      const sha256 = await hashFile(absolutePath, (chunkBytes) => {
        hashedBytes += chunkBytes;
        emit({ phase: 'scanning', currentFile: relativePath, filesDone: i, filesTotal, bytesDone: hashedBytes, bytesTotal });
      });
      scanned.push({ sourceId, relativePath, absolutePath, size, sha256 });
    }

    emit({ phase: 'diffing', filesDone: 0, filesTotal, bytesDone: 0, bytesTotal });
    const settings = await settingsModule.get();
    const previousByKey = settings.incrementalBackupEnabled ? await fetchPreviousEntries(game.driveFolderId, scannedSourceIds) : new Map<string, BackupManifestFileEntry>();

    const versionName = formatVersionName(new Date());
    const versionFolder = await drive.createFolder(versionName, game.driveFolderId);
    const dirCache = new Map<string, string>();

    const manifestFiles: BackupManifestFileEntry[] = [];
    let bytesDone = 0;
    for (let i = 0; i < scanned.length; i++) {
      const file = scanned[i];
      const dir = path.posix.dirname(file.relativePath);
      const drivePath = dir === '.' ? file.sourceId : `${file.sourceId}/${dir}`;
      const parentId = await ensureDriveDir(drivePath, versionFolder.id, dirCache);
      const baseName = path.posix.basename(file.relativePath);
      const previous = previousByKey.get(entryKey(file.sourceId, file.relativePath));

      let fileId: string;
      const displayPath = `${file.sourceId}/${file.relativePath}`;
      if (previous && previous.size === file.size && previous.sha256 === file.sha256) {
        emit({ phase: 'copying', currentFile: displayPath, filesDone: i, filesTotal, bytesDone, bytesTotal });
        const copied = await drive.copyFile(previous.fileId, { name: baseName, parents: [parentId] });
        fileId = copied.id;
      } else {
        const uploaded = await drive.uploadFile(file.absolutePath, { name: baseName, parents: [parentId] }, (sent) => {
          emit({ phase: 'uploading', currentFile: displayPath, filesDone: i, filesTotal, bytesDone: bytesDone + sent, bytesTotal });
        });
        fileId = uploaded.id;
      }
      bytesDone += file.size;
      manifestFiles.push({ source: file.sourceId, path: file.relativePath, size: file.size, sha256: file.sha256, fileId });
      emit({ phase: previous ? 'copying' : 'uploading', filesDone: i + 1, filesTotal, bytesDone, bytesTotal });
    }

    emit({ phase: 'finalizing', filesDone: filesTotal, filesTotal, bytesDone, bytesTotal });
    const versionSources: BackupVersionSource[] = sources
      .map((source) => {
        const files = manifestFiles.filter((f) => f.source === source.id);
        return { id: source.id, label: source.label, fileCount: files.length, totalBytes: files.reduce((a, f) => a + f.size, 0) };
      })
      .filter((s) => s.fileCount > 0);
    const manifest: BackupManifest = {
      schemaVersion: 2,
      version: versionName,
      createdAt: new Date().toISOString(),
      device: hostname(),
      status: 'complete',
      totalBytes: bytesDone,
      fileCount: filesTotal,
      sources: versionSources,
      files: manifestFiles,
    };
    await drive.uploadBuffer(Buffer.from(JSON.stringify(manifest)), {
      name: 'manifest.json',
      parents: [versionFolder.id],
      mimeType: 'application/json',
    });

    void gameConfig.write(game);
    await games.recordBackupResult(gameId, { lastBackupAt: manifest.createdAt, lastBackupStatus: 'success' });
    emit({ phase: 'done', filesDone: filesTotal, filesTotal, bytesDone, bytesTotal });
    return {
      version: { id: versionFolder.id, name: versionName, createdAt: manifest.createdAt, device: manifest.device, totalBytes: manifest.totalBytes, fileCount: manifest.fileCount, sources: versionSources },
      status: 'success' as const,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    emit({ phase: 'error', filesDone: 0, filesTotal: 0, bytesDone: 0, bytesTotal: 0, error: message });
    await games.recordBackupResult(gameId, { lastBackupAt: game.lastBackupAt, lastBackupStatus: 'failed' }).catch(() => undefined);
    throw error;
  }
}
