import { useEffect, useState } from 'react';
import type { Favorite } from '../../library/favorites';
import { publishedLabel, readingTime, stockFor } from '../../library/present';
import { downloadMarkdown } from '../../platform/download';

interface Props {
  favorite: Favorite;
  onRemove(favorite: Favorite): void;
  onError(message: string): void;
}

export function Card({ favorite, onRemove, onError }: Props) {
  const [copied, setCopied] = useState(false);
  const { title, author, url, excerpt, words, publishedAt, id } = favorite;
  const titleId = `title-${id}`;
  const published = publishedLabel(publishedAt);

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(timer);
  }, [copied]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(favorite.markdown);
      setCopied(true);
    } catch {
      onError('Could not copy. Click inside this panel and try again.');
    }
  }

  function download() {
    try {
      downloadMarkdown(favorite);
    } catch {
      onError('Could not start the download. Try again.');
    }
  }

  return (
    <li className="card" data-stock={stockFor(favorite)} style={{ viewTransitionName: `favorite-${id}` }}>
      <p className="card-source">
        {author && <span className="card-author">@{author}</span>}
        {published && <time dateTime={publishedAt!}>{published}</time>}
        <span>{readingTime(words)}</span>
      </p>
      <h2 className="card-title" id={titleId}><a href={url} target="_blank" rel="noreferrer">{title}</a></h2>
      {excerpt && <p className="card-excerpt">{excerpt}</p>}
      <div className="card-actions">
        <button type="button" onClick={copy} aria-describedby={titleId}>
          <span aria-live="polite">{copied ? 'Copied' : 'Copy'}</span>
        </button>
        <button type="button" onClick={download} aria-describedby={titleId}>Download</button>
        <button type="button" className="card-remove" onClick={() => onRemove(favorite)} aria-describedby={titleId}>Remove</button>
      </div>
    </li>
  );
}
