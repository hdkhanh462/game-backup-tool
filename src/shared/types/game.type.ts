export interface GameFilter {
  /** .gitignore-style patterns, one per entry, relative to the source's local folder. See shared/gameFilter.ts. */
  patterns: string[];
}

/** One folder of a game that gets backed up: saves, config, mods... */
export interface GameSource {
  /** Stable key used as the folder name inside each Drive version. Assigned once from the label; never changes afterwards. */
  id: string;
  label: string;
  /** May contain placeholders such as %USERPROFILE% or %APPDATA%; resolve with the main-process path helper before touching the disk. */
  localPath: string;
  filter: GameFilter;
  /** Only enabled sources are included when the Backup button is pressed (and are preselected when restoring). */
  enabled: boolean;
}

export interface Game {
  id: string;
  name: string;
  sources: GameSource[];
  driveFolderId: string | null;
  driveFolderPath: string | null;
  lastBackupAt: string | null;
  lastBackupStatus: 'never' | 'success' | 'failed';
  createdAt: string;
  updatedAt: string;
}

export type GameInput = Pick<Game, 'name' | 'sources' | 'driveFolderId' | 'driveFolderPath'>;

/** Portable per-game settings stored in the game's Drive folder so other devices can pick them up. */
export interface GameSyncConfig {
  schemaVersion: 1;
  name: string;
  sources: GameSource[];
}

export interface DriveGameCandidate {
  id: string;
  name: string;
  path: string;
  /** Sources (with path templates) saved by another device, if any. */
  sources: GameSource[] | null;
}
