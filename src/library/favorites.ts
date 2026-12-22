import { browser } from 'wxt/browser';
import type { Clip } from '../core/clip';

export interface Favorite extends Clip {
  savedAt: string;
}

// One key per favorite: tabs saving at the same time never overwrite each other's list.
const PREFIX = 'favorite:';
const keyOf = (id: string) => PREFIX + id;

export async function listFavorites(): Promise<Favorite[]> {
  const stored = await browser.storage.local.get(null);
  return Object.entries(stored)
    .filter(([key]) => key.startsWith(PREFIX))
    .map(([, value]) => value as Favorite)
    .sort((a, b) => b.savedAt.localeCompare(a.savedAt));
}

/** Ids alone, without loading every stored document into each X tab. */
export async function listFavoriteIds(): Promise<string[]> {
  const area = browser.storage.local;
  // `getKeys` arrived in Chrome 130.
  const keys = area.getKeys ? await area.getKeys() : Object.keys(await area.get(null));
  return keys.filter(key => key.startsWith(PREFIX)).map(key => key.slice(PREFIX.length));
}

export async function addFavorite(clip: Clip, now = new Date()): Promise<Favorite> {
  const favorite: Favorite = { ...clip, savedAt: now.toISOString() };
  await restoreFavorite(favorite);
  return favorite;
}

/** Puts a removed favorite back exactly where it was. */
export async function restoreFavorite(favorite: Favorite): Promise<void> {
  await browser.storage.local.set({ [keyOf(favorite.id)]: favorite });
}

export async function removeFavorite(id: string): Promise<void> {
  await browser.storage.local.remove(keyOf(id));
}

/** Notifies with the ids that were added and removed, from any tab or the side panel. */
export function watchFavorites(listener: (change: { added: string[]; removed: string[] }) => void): () => void {
  const handle = (changes: Record<string, { newValue?: unknown }>, area: string) => {
    if (area !== 'local') return;
    const added: string[] = [], removed: string[] = [];
    for (const [key, change] of Object.entries(changes)) {
      if (key.startsWith(PREFIX)) (change.newValue ? added : removed).push(key.slice(PREFIX.length));
    }
    if (added.length || removed.length) listener({ added, removed });
  };
  browser.storage.onChanged.addListener(handle);
  return () => browser.storage.onChanged.removeListener(handle);
}
