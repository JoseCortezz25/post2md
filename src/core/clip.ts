import { extractArticle, extractPost, extractThread, type ExtractedRecord } from './extract';
import { serialize } from './markdown';

export type ClipKind = 'article' | 'thread' | 'post';

/** Everything the extension needs once the live page is gone. Plain JSON, so it can be stored. */
export interface Clip {
  id: string;
  kind: ClipKind;
  title: string;
  author: string | null;
  url: string;
  publishedAt: string | null;
  excerpt: string;
  words: number;
  /** The complete document, front matter included. */
  markdown: string;
}

export interface CaptureTarget {
  document: Document;
  pageUrl: string;
  /** The post that owns the pressed control, if any. */
  tweet: Element | null;
  /** Where to look for an opened Article. Defaults to the post. */
  articleRoot?: Element | Document | null;
  /** Article controls never fall back to a post. */
  articleOnly?: boolean;
}

const UNSUPPORTED = 'No supported loaded content found. Open the full post or article and retry.';
const PARTIAL_THREAD = 'Loaded subset only: reliably connected posts currently present in the page; not necessarily the whole thread.';

/** Prefers the opened Article, then a reliably connected loaded thread, then the single post. */
export function capture(target: CaptureTarget, now = new Date()): Clip {
  const { document, pageUrl, tweet, articleOnly } = target;
  const article = extractArticle(target.articleRoot ?? tweet, pageUrl);
  if (article) return toClip('article', article, [article], withSource(article), now);
  if (articleOnly) throw new Error(UNSUPPORTED);

  const thread = tweet ? extractThread(document, tweet, pageUrl) : [];
  if (thread.length > 1) {
    const content = document.createElement('div');
    const note = document.createElement('p');
    note.textContent = PARTIAL_THREAD;
    content.append(note, ...thread.map(withSource));
    return toClip('thread', thread[0]!, thread, content, now);
  }

  const post = extractPost(tweet, pageUrl);
  if (!post) throw new Error(UNSUPPORTED);
  return toClip('post', post, [post], withSource(post), now);
}

function toClip(kind: ClipKind, head: ExtractedRecord, records: ExtractedRecord[], content: Element, now: Date): Clip {
  const { id, title, author, url, publishedAt } = head;
  const text = records.map(record => plainText(record.content)).join(' ');
  return {
    id, kind, title, author, url,
    publishedAt: publishedAt || null,
    excerpt: excerptOf(text, title),
    words: text.split(' ').filter(Boolean).length,
    markdown: serialize({ title, url, content }, now),
  };
}

function withSource(record: ExtractedRecord): Element {
  const document = record.content.ownerDocument;
  const content = document.createElement('div');
  const meta = document.createElement('p');
  const link = document.createElement('a');
  link.setAttribute('href', record.url);
  link.textContent = 'Source';
  meta.append(link, `${record.author ? ` | Author: @${record.author}` : ''}${record.publishedAt ? ` | Published: ${record.publishedAt}` : ''}`);
  content.append(meta, record.content.cloneNode(true));
  return content;
}

function plainText(root: Element): string {
  const parts: string[] = [];
  const visit = (node: Node) => {
    if (node.nodeType === 3) parts.push(node.nodeValue || '');
    else if (node.nodeType === 1 && !/^(SCRIPT|STYLE|BUTTON|PRE)$/.test((node as Element).tagName)) node.childNodes.forEach(visit);
  };
  visit(root);
  // Joining with spaces keeps adjacent blocks apart; punctuation then moves back to its word.
  return parts.join(' ').replace(/\s+/g, ' ').replace(/ ([.,;:!?])/g, '$1').trim();
}

function excerptOf(text: string, title: string): string {
  const rest = text.startsWith(title) ? text.slice(title.length).trim() : text;
  if (rest.length <= 180) return rest;
  return rest.slice(0, 180).replace(/\s+\S*$/, '') + '…';
}
