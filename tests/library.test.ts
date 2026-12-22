import { beforeEach, expect, test, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import type { Clip } from '../src/core/clip';
import { addFavorite, listFavoriteIds, listFavorites, removeFavorite, restoreFavorite, watchFavorites } from '../src/library/favorites';
import { publishedLabel, readingTime, searchFavorites, stockFor } from '../src/library/present';

const clip = (id: string, extra: Partial<Clip> = {}): Clip => ({
  id, kind: 'article', title: `Title ${id}`, author: 'alice', url: `https://x.com/alice/status/${id}`,
  publishedAt: null, excerpt: '', words: 10, markdown: `# Title ${id}`, ...extra,
});

beforeEach(() => fakeBrowser.reset());

test('lists newest first and ignores unrelated keys', async () => {
  await fakeBrowser.storage.local.set({ settings: { id: 'x' } });
  await addFavorite(clip('1'), new Date('2026-01-01'));
  await addFavorite(clip('2'), new Date('2026-01-02'));
  expect((await listFavorites()).map(item => item.id)).toEqual(['2', '1']);
});

test('reads ids with and without getKeys', async () => {
  await addFavorite(clip('1'));
  fakeBrowser.storage.local.getKeys = vi.fn(async () => ['favorite:9', 'settings']);
  expect(await listFavoriteIds()).toEqual(['9']);
  fakeBrowser.storage.local.getKeys = undefined as never;
  expect(await listFavoriteIds()).toEqual(['1']);
});

test('undo restores the original position', async () => {
  const first = await addFavorite(clip('1'), new Date('2026-01-01'));
  await addFavorite(clip('2'), new Date('2026-01-02'));
  await removeFavorite('1');
  expect(await listFavorites()).toHaveLength(1);
  await restoreFavorite(first);
  expect((await listFavorites()).map(item => item.id)).toEqual(['2', '1']);
});

test('watchers receive ids until they unsubscribe', async () => {
  const listener = vi.fn();
  const stop = watchFavorites(listener);
  await addFavorite(clip('1'));
  await fakeBrowser.storage.local.set({ settings: 1 });
  await removeFavorite('1');
  stop();
  await addFavorite(clip('2'));
  expect(listener.mock.calls).toEqual([[{ added: ['1'], removed: [] }], [{ added: [], removed: ['1'] }]]);
});

test('search needs every word and ignores accents and case', () => {
  const items = [clip('1', { title: 'Diseño de sistemas' }), clip('2', { author: 'bob', markdown: 'sistemas' })]
    .map(item => ({ ...item, savedAt: '' }));
  const ids = (query: string) => searchFavorites(items, query).map(item => item.id);
  expect(ids('')).toEqual(['1', '2']);
  expect(ids('SISTEMAS')).toEqual(['1', '2']);
  expect(ids('diseno sistemas')).toEqual(['1']);
  expect(ids('@bob')).toEqual(['2']);
  expect(ids('missing')).toEqual([]);
});

test('presentation helpers', () => {
  expect(stockFor({ author: 'Alice', id: '1' })).toBe(stockFor({ author: 'alice', id: '2' }));
  expect([readingTime(0), readingTime(1100)]).toEqual(['1 min read', '5 min read']);
  expect(publishedLabel('2026-10-12T11:18:06.000Z', 'en-US')).toBe('Oct 12, 2026');
  expect([publishedLabel(null), publishedLabel('nope')]).toEqual([null, null]);
});
