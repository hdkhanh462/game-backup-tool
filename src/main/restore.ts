import { createWriteStream } from 'fs';
import { mkdir, readdir, rm, stat } from 'fs/promises';
import path from 'path';
import { PassThrough } from 'stream';
import { pipeline } from 'stream/promises';

import { isFileIncluded } from '../shared/gameFilter';
import { entrySourceId } from '../shared/gameSources';
import type { Game, RestoreOptions, TransferProgress } from '../shared/types';
import { fetchVersionManifest, runBackup } from './backup';
import * as drive from './drive';
import { expandPath } from './pathTemplate';

function toPosix(p: string): string {
  return p.split(path.sep).join('/');
}

async function walkRelative(dir: string, base: string, results: string[] = []): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    const absolutePath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      await walkRelative(absolutePath, base, results);
    } else if (entry.isFile()) {
      results.push(toPosix(path.relative(base, absolutePath)));
    }
  }
  return results;
}

async function directoryExists(dir: string): Promise<boolean> {
  return stat(dir).then(
    (s) => s.isDirectory(),
    () => false,
  );
}

export async function runRestore(game: Game, versionId: string, options: RestoreOptions, onProgress: (progress: TransferProgress) => void): Promise<void> {
  if (!game.driveFolderId) throw new Error('This game has no Drive folder configured');

  const emit = (partial: Omit<TransferProgress, 'gameId' | 'op'>): void => {
    onProgress({ ...partial, gameId: game.id, op: 'restore' });
  };

  emit({ phase: 'safetyBackup', filesDone: 0, filesTotal: 0, bytesDone: 0, bytesTotal: 0 });
  const manifest = await fetchVersionManifest(versionId);

  // Only restore sources that are selected, present in this version, and still configured on this device.
  const targets = game.sources.filter((source) => options.sourceIds.includes(source.id) && manifest.files.some((f) => entrySourceId(f) === source.id));
  if (targets.length === 0) throw new Error('None of the selected folders are part of this backup');

  if (options.safetyBackup) {
    // Folders that do not exist yet (e.g. a fresh device) have nothing to protect.
    const existing: string[] = [];
    for (const source of targets) if (await directoryExists(expandPath(source.localPath))) existing.push(source.id);
    if (existing.length > 0) {
      await runBackup(game, (backupProgress) => emit({ ...backupProgress, phase: 'safetyBackup' }), { sourceIds: existing });
    }
  }

  emit({ phase: 'scanning', filesDone: 0, filesTotal: 0, bytesDone: 0, bytesTotal: 0 });
  const entries = manifest.files.filter((f) => targets.some((source) => source.id === entrySourceId(f)));
  const filesTotal = entries.length;
  const bytesTotal = entries.reduce((a, f) => a + f.size, 0);
  let filesDone = 0;
  let bytesDone = 0;

  for (const source of targets) {
    const rootDir = expandPath(source.localPath);
    const sourceEntries = entries.filter((f) => entrySourceId(f) === source.id);

    for (const entry of sourceEntries) {
      const destPath = path.join(rootDir, ...entry.path.split('/'));
      await mkdir(path.dirname(destPath), { recursive: true });

      const displayPath = `${source.id}/${entry.path}`;
      emit({ phase: 'downloading', currentFile: displayPath, filesDone, filesTotal, bytesDone, bytesTotal });
      const readable = await drive.downloadFileStream(entry.fileId);
      let fileBytesDone = 0;
      const progressStream = new PassThrough();
      progressStream.on('data', (chunk: Buffer) => {
        fileBytesDone += chunk.length;
        emit({ phase: 'downloading', currentFile: displayPath, filesDone, filesTotal, bytesDone: bytesDone + fileBytesDone, bytesTotal });
      });
      await pipeline(readable, progressStream, createWriteStream(destPath));

      bytesDone += entry.size;
      filesDone += 1;
      emit({ phase: 'downloading', currentFile: displayPath, filesDone, filesTotal, bytesDone, bytesTotal });
    }

    if (options.deleteExtraneous) {
      emit({ phase: 'cleanup', filesDone, filesTotal, bytesDone, bytesTotal });
      const manifestPaths = new Set(sourceEntries.map((f) => f.path));
      const localFiles = await walkRelative(rootDir, rootDir);
      for (const relativePath of localFiles) {
        if (!manifestPaths.has(relativePath) && isFileIncluded(source.filter, relativePath)) {
          await rm(path.join(rootDir, ...relativePath.split('/')), { force: true });
        }
      }
    }
  }

  emit({ phase: 'done', filesDone, filesTotal, bytesDone, bytesTotal });
}
