import type { DriveFolderPickerRequest } from '@renderer/features/drive/types';
import type { BackupVersion, Game } from '@shared/types';

export interface DialogState {
  /** The add/edit game page replaces the games list while open. */
  gameEditor: { open: boolean; game: Game | null };
  openAddGame: () => void;
  openEditGame: (game: Game) => void;
  closeGameEditor: () => void;

  driveFolderPicker: DriveFolderPickerRequest | null;
  openDriveFolderPicker: (request: DriveFolderPickerRequest) => void;
  closeDriveFolderPicker: () => void;

  backupHistoryDialog: { open: boolean; game: Game | null };
  openBackupHistoryDialog: (game: Game) => void;
  closeBackupHistoryDialog: () => void;

  restoreConfirmDialog: { open: boolean; game: Game | null; version: BackupVersion | null };
  openRestoreConfirmDialog: (game: Game, version: BackupVersion) => void;
  closeRestoreConfirmDialog: () => void;

  settingsDialog: { open: boolean };
  openSettingsDialog: () => void;
  closeSettingsDialog: () => void;

  importGamesDialog: { open: boolean };
  openImportGamesDialog: () => void;
  closeImportGamesDialog: () => void;
}
