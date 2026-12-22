import type { Favorite } from './favorites';

export const STOCKS = ['sky', 'salmon', 'pistachio', 'mustard', 'lilac'] as const;
export type Stock = (typeof STOCKS)[number];

/** The same author always gets the same card color, so a source is recognizable at a glance. */
export function stockFor(favorite: Pick<Favorite, 'author' | 'id'>): Stock {
  let hash = 0;
  for (const char of (favorite.author ?? favorite.id).toLowerCase()) hash = (hash * 31 + char.codePointAt(0)!) >>> 0;
  return STOCKS[hash % STOCKS.length]!;
}

const fold = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** Every word must appear somewhere in the title, author or document; accents and case are ignored. */
export function searchFavorites(favorites: Favorite[], query: string): Favorite[] {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (!words.length) return favorites;
  return favorites.filter(favorite => {
    const text = fold(`${favorite.title} @${favorite.author ?? ''} ${favorite.excerpt} ${favorite.markdown}`);
    return words.every(word => text.includes(word));
  });
}

export function readingTime(words: number): string {
  return `${Math.max(1, Math.round(words / 220))} min read`;
}

export function publishedLabel(publishedAt: string | null, locale?: string): string | null {
  const date = new Date(publishedAt ?? NaN);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' });
}
