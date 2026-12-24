import { browser } from 'wxt/browser';
import {
  SETTINGS_KEY,
  createDefaultSettings,
  normalizeSettings,
  type Settings,
} from './settings-model';

export async function loadSettings(): Promise<Settings> {
  const stored = await browser.storage.local.get(SETTINGS_KEY);
  return normalizeSettings(stored[SETTINGS_KEY]);
}

export async function saveSettings(settings: Settings): Promise<Settings> {
  const normalized = normalizeSettings(settings);
  await browser.storage.local.set({ [SETTINGS_KEY]: normalized });
  return normalized;
}

let updateQueue: Promise<unknown> = Promise.resolve();

export function updateSettings(mutator: (draft: Settings) => void): Promise<Settings> {
  const run = updateQueue.then(async () => {
    const draft = await loadSettings();
    mutator(draft);
    return saveSettings(draft);
  });
  updateQueue = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

/** Writes defaults only when no settings object exists yet. */
export async function ensureSettings(): Promise<Settings> {
  const stored = await browser.storage.local.get(SETTINGS_KEY);
  const existing = stored[SETTINGS_KEY];
  if (existing === undefined) {
    const defaults = createDefaultSettings();
    await browser.storage.local.set({ [SETTINGS_KEY]: defaults });
    return defaults;
  }
  const normalized = normalizeSettings(existing);
  return normalized;
}

export function onSettingsChanged(callback: (settings: Settings) => void): () => void {
  const listener = (changes: Record<string, { newValue?: unknown }>, areaName: string) => {
    if (areaName !== 'local') return;
    const change = changes[SETTINGS_KEY];
    if (!change) return;
    callback(normalizeSettings(change.newValue));
  };
  browser.storage.onChanged.addListener(listener);
  return () => browser.storage.onChanged.removeListener(listener);
}
