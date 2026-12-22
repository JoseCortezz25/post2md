import { useEffect, useState } from 'react';
import { flushSync } from 'react-dom';
import { listFavorites, watchFavorites, type Favorite } from '../../library/favorites';

// Each card is a separate snapshot while animating; long lists update instantly instead.
const ANIMATION_LIMIT = 60;

/** `null` while the first read is pending. */
export function useFavorites(): { favorites: Favorite[] | null; error: string | null } {
  const [favorites, setFavorites] = useState<Favorite[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let latest = 0;
    const load = async (animate: boolean) => {
      const request = ++latest;
      try {
        const next = await listFavorites();
        if (request !== latest) return;
        const update = () => {
          // A transition runs its update later; never let it overwrite a newer list.
          if (request !== latest) return;
          setFavorites(next);
          setError(null);
        };
        if (animate && next.length <= ANIMATION_LIMIT && document.visibilityState === 'visible') {
          // `ready` rejects when a newer transition replaces this one, which is expected.
          document.startViewTransition(() => flushSync(update)).ready.catch(() => {});
        } else update();
      } catch (cause) {
        if (request === latest) setError(cause instanceof Error ? cause.message : String(cause));
      }
    };
    const unwatch = watchFavorites(() => void load(true));
    void load(false);
    return () => { latest = -1; unwatch(); };
  }, []);

  return { favorites, error };
}
