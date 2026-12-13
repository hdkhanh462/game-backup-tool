export interface AppSettings {
  incrementalBackupEnabled: boolean;
  confirmBeforeOverwrite: boolean;
  safetyBackupBeforeRestore: boolean;
  theme: 'light' | 'dark' | 'system';
  language: string | null;
  /** Open the main window maximized on startup instead of at its default size. */
  startMaximized: boolean;
}
