import type { DialogState } from '@renderer/types/dialog-store.type';
import { create } from 'zustand';

export const useDialogStore = create<DialogState>((set) => ({
  gameEditor: { open: false, game: null },
  openAddGame: () => set({ gameEditor: { open: true, game: null } }),
  openEditGame: (game) => set({ gameEditor: { open: true, game } }),
  closeGameEditor: () => set({ gameEditor: { open: false, game: null } }),

  driveFolderPicker: null,
  openDriveFolderPicker: (request) => set({ driveFolderPicker: request }),
  closeDriveFolderPicker: () => set({ driveFolderPicker: null }),

  backupHistoryDialog: { open: false, game: null },
  openBackupHistoryDialog: (game) => set({ backupHistoryDialog: { open: true, game } }),
  closeBackupHistoryDialog: () => set((state) => ({ backupHistoryDialog: { ...state.backupHistoryDialog, open: false } })),

  restoreConfirmDialog: { open: false, game: null, version: null },
  openRestoreConfirmDialog: (game, version) => set({ restoreConfirmDialog: { open: true, game, version } }),
  closeRestoreConfirmDialog: () => set((state) => ({ restoreConfirmDialog: { ...state.restoreConfirmDialog, open: false } })),

  settingsDialog: { open: false },
  openSettingsDialog: () => set({ settingsDialog: { open: true } }),
  closeSettingsDialog: () => set({ settingsDialog: { open: false } }),

  importGamesDialog: { open: false },
  openImportGamesDialog: () => set({ importGamesDialog: { open: true } }),
  closeImportGamesDialog: () => set({ importGamesDialog: { open: false } }),
}));
