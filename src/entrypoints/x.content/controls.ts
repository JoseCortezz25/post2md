import { capture, type Clip } from '../../core/clip';
import { EMBED, LEGACY_TWEET, TWEET, identity, postIdentity } from '../../core/extract';
import { addFavorite, listFavoriteIds, removeFavorite, watchFavorites } from '../../library/favorites';
import { downloadMarkdown } from '../../platform/download';
import { clearFeedback, feedback } from './feedback';
import { icon, type ActionName } from './icons';
import { ARTICLE_BODY, BODY, BYLINE, EXCLUDED, MENU_ITEM, OPEN_TRIGGER, READ, TRIGGER, isArticleRoute, isHeaderTrigger } from './selectors';

type Kind = 'post' | 'article';

/** Resolved when a control is pressed, never earlier: X recycles feed nodes. */
interface Source {
  capture(): Clip;
  /** The post or Article the control belongs to. Favorites are keyed by it, so a star always reflects its own press. */
  id(): string | null;
}

const ACTIONS: ActionName[] = ['favorite', 'copy', 'download'];
const LABELS: Record<ActionName, string> = {
  favorite: 'Add to favorites',
  copy: 'Copy Markdown',
  download: 'Download Markdown',
};
const REMOVE_LABEL = 'Remove from favorites';
const FAILURES: Record<ActionName, string> = {
  favorite: 'Could not update favorites',
  copy: 'Could not copy Markdown',
  download: 'Could not request Markdown download',
};

/** Adds the controls to the page and keeps them in place. Returns a function that removes them. */
export function mountControls(): () => void {
  const saved = new Set<string>();
  const articleRoutes = new Map<Element, string>();
  const controls = new WeakMap<Element, () => void>();
  const toggles = new WeakMap<Element, Source>();
  const updating = new Set<string>();
  const menuOwners = new WeakMap<Element, Element>();
  let menuPost: Element | null = null;
  let menuPostAt = 0;

  async function run(action: ActionName, source: Source) {
    try {
      if (action === 'favorite') return await toggleFavorite(source);
      const clip = source.capture();
      if (action === 'download') {
        downloadMarkdown(clip);
        feedback('Markdown download requested. Check your browser downloads.');
      } else {
        await navigator.clipboard.writeText(clip.markdown);
        feedback('Markdown copied.');
      }
    } catch (error) {
      feedback(`${FAILURES[action]}: ${error instanceof Error ? error.message : String(error)} You can retry.`);
    }
  }

  async function toggleFavorite(source: Source) {
    const id = source.id();
    if (id && updating.has(id)) return;
    if (id) updating.add(id);
    const shownAsSaved = Boolean(id && saved.has(id));
    try {
      // Without knowing what is saved, adding could replace an older copy.
      await loaded.catch(() => (loaded = loadSaved()));
      // The feed may have reused this node for another post while loading.
      if (source.id() !== id) throw new Error('The page changed.');
      if (id && saved.has(id) && !shownAsSaved) {
        feedback('Already in favorites.');
      } else if (id && saved.has(id)) {
        await removeFavorite(id);
        saved.delete(id);
        feedback('Removed from favorites.');
      } else {
        const clip = source.capture();
        const favorite = await addFavorite({ ...clip, id: id ?? clip.id });
        saved.add(favorite.id);
        feedback('Added to favorites.');
      }
      paintToggles();
    } finally {
      if (id) updating.delete(id);
    }
  }

  function postSource(tweet: Element | null): Source {
    return {
      capture: () => capture({ document, pageUrl: location.href, tweet }),
      id: () => (tweet && postIdentity(tweet, location.href)?.id) || null,
    };
  }

  function articleSource(host: Element): Source {
    return {
      capture() {
        if (articleRoutes.get(host) !== location.href) throw new Error('The page changed. Reopen the full article.');
        const articleRoot = host.closest('[data-article-part]') ? document : host;
        return capture({ document, pageUrl: location.href, tweet: null, articleRoot, articleOnly: true });
      },
      id: () => identity(location.href, location.href, 'article')?.id ?? null,
    };
  }

  function paintToggle(control: Element, source: Source) {
    const id = source.id();
    const active = Boolean(id && saved.has(id));
    const label = active ? REMOVE_LABEL : LABELS.favorite;
    if (control.getAttribute('aria-label') === label) return;
    control.setAttribute('aria-label', label);
    control.toggleAttribute('data-saved', active);
    if (control.matches('button')) control.setAttribute('title', label);
    const text = control.querySelector('[data-label]');
    if (text) text.textContent = label;
  }

  function paintToggles() {
    for (const control of document.querySelectorAll('[data-post2md] [data-action="favorite"]')) {
      const source = toggles.get(control);
      if (source) paintToggle(control, source);
    }
  }

  function activate(control: Element, action: ActionName, source: Source, after?: () => void) {
    control.setAttribute('data-action', action);
    control.setAttribute('aria-label', LABELS[action]);
    controls.set(control, () => {
      void run(action, source);
      after?.();
    });
    if (action === 'favorite') toggles.set(control, source);
  }

  function press(event: Event) {
    const control = (event.target as Element).closest?.('[data-post2md] [data-action]');
    const act = control && controls.get(control);
    if (!act) return;
    event.preventDefault();
    event.stopPropagation();
    act();
  }

  function addToolbar(host: Element, kind: Kind) {
    if (host.querySelector(`[data-post2md="${kind}"]`)) return;
    const toolbar = document.createElement('span');
    toolbar.setAttribute('data-post2md', kind);
    host.append(toolbar);
    const source = kind === 'article' ? articleSource(host) : postSource(host.closest(LEGACY_TWEET) || host.closest('article'));
    for (const action of ACTIONS) {
      const button = document.createElement('button');
      button.type = 'button';
      button.setAttribute('title', LABELS[action]);
      button.append(icon(action));
      activate(button, action, source);
      toolbar.append(button);
    }
  }

  function rememberMenuPost(event: Event) {
    const trigger = (event.target as Element).closest?.(TRIGGER);
    if (!isHeaderTrigger(trigger)) return;
    const tweet = trigger.closest('article');
    if (!tweet || tweet.matches(LEGACY_TWEET) || tweet.closest(EMBED)) return;
    menuPost = tweet;
    menuPostAt = Date.now();
  }

  function menuTarget(): Element | null {
    const trigger = [...document.querySelectorAll(OPEN_TRIGGER)].find(node => node.closest('article') && isHeaderTrigger(node));
    const tweet = trigger?.closest('article');
    if (tweet && !tweet.matches(LEGACY_TWEET)) return tweet;
    return menuPost?.isConnected && Date.now() - menuPostAt < 5000 ? menuPost : null;
  }

  function closeMenu() {
    if (typeof KeyboardEvent !== 'function') return;
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', keyCode: 27, bubbles: true }));
  }

  /** Clones the look of a native entry so the actions match X's current theme. */
  function menuItem(sample: Element, action: ActionName, source: Source): Element {
    const item = sample.cloneNode(false) as HTMLElement;
    item.removeAttribute('id');
    item.setAttribute('tabindex', '0');
    const iconHost = (sample.querySelector(':scope > span')?.cloneNode(false) || document.createElement('span')) as Element;
    iconHost.append(icon(action));
    const label = (sample.querySelector(':scope > div')?.cloneNode(false) || document.createElement('div')) as Element;
    if (!label.className) label.className = 'relative min-w-0 flex-1';
    label.setAttribute('data-label', '');
    label.textContent = LABELS[action];
    item.append(iconHost, label);
    activate(item, action, source, closeMenu);
    item.addEventListener('keydown', event => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      event.preventDefault();
      event.stopPropagation();
      item.click();
    });
    return item;
  }

  function discoverMenu(root: ParentNode) {
    const items = [...root.querySelectorAll(MENU_ITEM)].filter(item => !item.closest('[data-post2md]'));
    const lists = new Set(items.map(item => item.parentElement?.parentElement));
    for (const list of lists) {
      const sample = items.find(item => item.parentElement?.parentElement === list);
      const tweet = menuTarget();
      if (!list || !sample || !tweet) continue;
      const existing = list.querySelector('[data-post2md="menu"]');
      if (existing) {
        if (menuOwners.get(existing) === tweet) continue;
        existing.remove();
      }
      const section = document.createElement('div');
      section.setAttribute('data-post2md', 'menu');
      const source = postSource(tweet);
      section.append(...ACTIONS.map(action => menuItem(sample, action, source)));
      menuOwners.set(section, tweet);
      list.prepend(section);
    }
  }

  function discoverPosts(root: Element) {
    const tweets = new Set(matching(root, LEGACY_TWEET));
    const parent = root.closest(LEGACY_TWEET);
    if (parent) tweets.add(parent);
    for (const tweet of tweets) {
      if (tweet.parentElement?.closest(TWEET) || tweet.closest(EXCLUDED)) continue;
      const group = [...tweet.querySelectorAll('[role="group"]')].find(node => node.closest(TWEET) === tweet && !node.closest(EXCLUDED));
      if (group) addToolbar(group, 'post');
    }
  }

  /** On status pages the post owns the Article, but its byline is where readers look for actions. */
  function discoverOpenedArticles(root: Element) {
    // The body can load after the byline, so look at the whole post.
    for (const byline of matching(root.closest(TWEET) || root, BYLINE)) {
      const tweet = byline.closest(TWEET);
      if (!tweet || tweet.matches(LEGACY_TWEET) || byline.closest(EXCLUDED)) continue;
      if (tweet.querySelector(ARTICLE_BODY)) addToolbar(byline, 'post');
    }
  }

  function discoverArticles(root: Element) {
    if (!isArticleRoute()) return;
    const add = (host: Element) => {
      articleRoutes.set(host, location.href);
      addToolbar(host, 'article');
    };
    for (const candidate of matching(root, `${READ}, ${BODY}`)) {
      const host = candidate.closest(READ) || candidate;
      if (host !== candidate || host.closest(TWEET) || host.closest(EXCLUDED)) continue;
      if (!host.matches(READ) && host.parentElement?.closest(BODY)) continue;
      add(host);
    }
    for (const byline of matching(root, BYLINE)) {
      if (byline.closest(TWEET) || byline.closest(EXCLUDED)) continue;
      add(byline);
    }
  }

  function discover(root: Element) {
    discoverPosts(root);
    discoverOpenedArticles(root);
    discoverArticles(root);
    discoverMenu(root);
  }

  function prune() {
    for (const [host, route] of articleRoutes) {
      if (host.isConnected && route === location.href) continue;
      host.querySelector('[data-post2md="article"]')?.remove();
      articleRoutes.delete(host);
    }
  }

  let scheduled: ReturnType<typeof setTimeout> | undefined;
  let lastURL = location.href;
  const pending = new Set<Element>();

  function flush() {
    scheduled = undefined;
    prune();
    const roots = location.href !== lastURL ? [document.body] : [...pending].filter(root => root.isConnected);
    lastURL = location.href;
    pending.clear();
    for (const root of roots) if (!roots.some(other => other !== root && other.contains(root))) discover(root);
    paintToggles();
  }

  const observer = new MutationObserver(mutations => {
    for (const mutation of mutations) {
      const target = (mutation.target.nodeType === 1 ? mutation.target : mutation.target.parentElement) as Element | null;
      if (!target || target.closest('[data-post2md]')) continue;
      if (mutation.type === 'attributes' && mutation.attributeName === 'aria-expanded' &&
          target.getAttribute('aria-expanded') === 'true' && target.closest('article')) {
        pending.add(document.body);
        continue;
      }
      const changed = [...(mutation.addedNodes || []), ...(mutation.removedNodes || [])];
      if (changed.length && changed.every(node => node.nodeType === 1 && (node as Element).matches('[data-post2md]'))) continue;
      pending.add(target);
    }
    if (scheduled === undefined && pending.size) scheduled = setTimeout(flush, 80);
  });

  // While X hydrates its server-rendered page, React swallows clicks at the document.
  // Capturing on the window runs first, so early presses are not lost.
  window.addEventListener('click', press, true);
  document.addEventListener('click', rememberMenuPost, true);
  discover(document.body);
  observer.observe(document.body, {
    childList: true, subtree: true, attributes: true,
    attributeFilter: ['href', 'data-testid', 'role', 'data-in-reply-to-status-id', 'aria-expanded'],
  });

  // Subscribe before the first read, so a change made in between is not lost.
  const removedEarly = new Set<string>();
  const unwatch = watchFavorites(({ added, removed }) => {
    for (const id of added) { saved.add(id); removedEarly.delete(id); }
    for (const id of removed) { saved.delete(id); removedEarly.add(id); }
    paintToggles();
  });
  const loadSaved = async () => {
    for (const id of await listFavoriteIds()) if (!removedEarly.has(id)) saved.add(id);
    paintToggles();
  };
  let loaded = loadSaved();
  loaded.catch(error => console.error('post2md: favorites are unavailable', error));

  return () => {
    clearTimeout(scheduled);
    observer.disconnect();
    unwatch();
    window.removeEventListener('click', press, true);
    document.removeEventListener('click', rememberMenuPost, true);
    clearFeedback();
    for (const node of document.querySelectorAll('[data-post2md]')) node.remove();
  };
}

function matching(root: Element, selector: string): Element[] {
  return [...(root.matches(selector) ? [root] : []), ...root.querySelectorAll(selector)];
}
