/** What one source contributed to a backup version. */
export interface BackupVersionSource {
  id: string;
  label: string;
  fileCount: number;
  totalBytes: number;
}

export interface BackupVersion {
  id: string;
  name: string;
  createdAt: string;
  device: string;
  totalBytes: number;
  fileCount: number;
  sources: BackupVersionSource[];
}

export interface BackupManifestFileEntry {
  /** Path relative to the source's local folder. */
  path: string;
  size: number;
  sha256: string;
  fileId: string;
  /** Absent in schemaVersion 1 manifests, which only ever had a single (saves) source. */
  source?: string;
}

export interface BackupManifest {
  schemaVersion: 1 | 2;
  version: string;
  createdAt: string;
  device: string;
  status: 'complete';
  totalBytes: number;
  fileCount: number;
  /** Absent in schemaVersion 1 manifests. */
  sources?: BackupVersionSource[];
  files: BackupManifestFileEntry[];
}

export interface RestoreOptions {
  safetyBackup: boolean;
  deleteExtraneous: boolean;
  /** Which of the version's sources to restore. */
  sourceIds: string[];
}

export interface BackupRunOptions {
  /** Defaults to every enabled source. */
  sourceIds?: string[];
}

export interface BackupRunResult {
  version: BackupVersion;
  status: 'success' | 'failed';
}
