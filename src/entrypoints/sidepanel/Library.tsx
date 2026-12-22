import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { removeFavorite, restoreFavorite, type Favorite } from '../../library/favorites';
import { searchFavorites } from '../../library/present';
import { Card } from './Card';
import { useFavorites } from './useFavorites';

type Notice = { text: string; undo?: Favorite };

export function Library() {
  const { favorites, error } = useFavorites();
  const [query, setQuery] = useState('');
  const [notice, setNotice] = useState<Notice | null>(null);
  const noticeButton = useRef<HTMLButtonElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const deferredQuery = useDeferredValue(query);
  const visible = useMemo(() => searchFavorites(favorites ?? [], deferredQuery), [favorites, deferredQuery]);

  // The pressed Remove button leaves with its card, so hand focus to Undo.
  useEffect(() => { if (notice?.undo) noticeButton.current?.focus(); }, [notice]);

  function closeNotice() {
    setNotice(null);
    heading.current?.focus();
  }

  async function remove(favorite: Favorite) {
    try {
      await removeFavorite(favorite.id);
      setNotice({ text: 'Removed from favorites', undo: favorite });
    } catch {
      setNotice({ text: 'Could not remove this favorite. Try again.' });
    }
  }

  async function undo(favorite: Favorite) {
    try {
      await restoreFavorite(favorite);
      closeNotice();
    } catch {
      setNotice({ text: 'Could not restore this favorite. Try again.', undo: favorite });
    }
  }

  return (
    <>
      <header className="top">
        <h1 ref={heading} tabIndex={-1}>
          Favorites {favorites && favorites.length > 0 && <span className="count">{favorites.length}</span>}
        </h1>
        {favorites && favorites.length > 0 && (
          <input
            type="search" className="search" aria-label="Search favorites" placeholder="Search titles, authors and text"
            value={query} onChange={event => setQuery(event.target.value)}
          />
        )}
      </header>
      <main>
        {error && <p className="message" role="alert">Favorites could not be loaded: {error} Close and reopen this panel.</p>}
        {favorites?.length === 0 && <Empty />}
        {favorites && favorites.length > 0 && visible.length === 0 && (
          <p className="message">Nothing matches “{deferredQuery.trim()}”. Try fewer words.</p>
        )}
        {visible.length > 0 && (
          <ul className="stack">
            {visible.map(favorite => (
              <Card key={favorite.id} favorite={favorite} onRemove={remove} onError={text => setNotice({ text })} />
            ))}
          </ul>
        )}
      </main>
      <div className="notice-region" role="status">
        {notice && (
          <div className="notice">
            <span>{notice.text}</span>
            {notice.undo && <button type="button" ref={noticeButton} onClick={() => undo(notice.undo!)}>Undo</button>}
            <button type="button" onClick={closeNotice}>Dismiss</button>
          </div>
        )}
      </div>
    </>
  );
}

function Empty() {
  return (
    <section className="empty">
      <div className="empty-cards" aria-hidden="true">
        <i data-stock="sky" /><i data-stock="salmon" /><i data-stock="mustard">
          <svg viewBox="0 0 24 24"><path d="M12 3.6l2.6 5.3 5.8.8-4.2 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.2-4.1 5.8-.8z" /></svg>
        </i>
      </div>
      <h2>Keep the ones worth rereading</h2>
      <p>Open a post or Article on X and press the star. If you don’t see it, look inside the post’s ⋯ menu.</p>
      <a href="https://x.com/" target="_blank" rel="noreferrer">Open X</a>
    </section>
  );
}
