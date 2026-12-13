import type { AppSettings } from '../shared/types';
import { getStore } from './store';

// electron-store only fills in defaults for missing top-level keys, so settings saved by older versions lack newer fields.
const SETTINGS_FALLBACKS: Pick<AppSettings, 'startMaximized'> = { startMaximized: false };

export async function get(): Promise<AppSettings> {
  const store = await getStore();
  return { ...SETTINGS_FALLBACKS, ...store.get('settings') };
}

export async function update(patch: Partial<AppSettings>): Promise<AppSettings> {
  const store = await getStore();
  const next = { ...SETTINGS_FALLBACKS, ...store.get('settings'), ...patch };
  store.set('settings', next);
  return next;
}
