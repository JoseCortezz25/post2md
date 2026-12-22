/* Classic isolated-world content script; all content stays local. */
(function () {
  'use strict';
  const api = globalThis.Post2md;
  const LEGACY_TWEET = '[data-testid="tweet"]';
  const TWEET = `${LEGACY_TWEET}, article:not([data-testid])`;
  const EMBED = '[data-slot="embedded-tweet-frame"]';
  let status;
  let statusTimer;
  function feedback(message) {
    clearTimeout(statusTimer);
    if (!status?.isConnected) {
      status = document.createElement('div');
      status.setAttribute('data-post2md', 'status');
      status.setAttribute('role', 'status');
      status.setAttribute('aria-live', 'polite');
      document.body.append(status);
    }
    status.textContent = message;
    statusTimer = setTimeout(() => {
      status?.remove();
      status = null;
      statusTimer = null;
    }, 4000);
  }
  function download(record) {
    const blob = new Blob([api.serialize(record)], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    try {
      anchor.href = url;
      anchor.setAttribute('download', api.filename(record.title));
      anchor.hidden = true;
      anchor.setAttribute('data-post2md', 'download');
      document.body.append(anchor);
      anchor.click();
      feedback('Markdown download requested. Check your browser downloads.');
    } finally {
      anchor.remove();
      // Give the browser time to consume the Blob before releasing it.
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    }
  }
  function source(record) {
    const content = record.content.ownerDocument.createElement('div');
    const meta = content.ownerDocument.createElement('p');
    const link = content.ownerDocument.createElement('a');
    link.setAttribute('href', record.url);
    link.textContent = 'Source';
    meta.append(link, `${record.author ? ` | Author: @${record.author}` : ''}${record.publishedAt ? ` | Published: ${record.publishedAt}` : ''}`);
    content.append(meta, record.content.cloneNode(true));
    return content;
  }
  function downloadIcon() {
    const svgNS = 'http://www.w3.org/2000/svg';
    const icon = document.createElementNS(svgNS, 'svg');
    icon.setAttribute('viewBox', '0 0 24 24');
    icon.setAttribute('aria-hidden', 'true');
    icon.setAttribute('focusable', 'false');
    icon.setAttribute('fill', 'none');
    icon.setAttribute('stroke', 'currentColor');
    icon.setAttribute('stroke-width', '1.75');
    icon.setAttribute('stroke-linecap', 'round');
    icon.setAttribute('stroke-linejoin', 'round');
    const path = document.createElementNS(svgNS, 'path');
    path.setAttribute('d', 'M12 3v12m-4-4 4 4 4-4M4 16v4h16v-4');
    icon.append(path);
    return icon;
  }
  const articleRoutes = new Map();
  // One export path shared by the classic action-bar control and the current menu entry.
  function run(tweet, kind, host) {
    try {
      if (kind === 'article' && articleRoutes.get(host) !== location.href) throw new Error('The page changed. Reopen the full article.');
      const articleRoot = kind === 'article' ? (host.closest('[data-article-part]') ? document : host) : tweet;
      const article = articleRoot && api.extractArticle(articleRoot, location.href);
      if (article) {
        download({ ...article, content: source(article) });
        return;
      }
      if (kind === 'article') throw new Error('No supported loaded content found. Open the full post or article and retry.');
      const records = tweet ? api.extractThread(document, tweet, location.href) : [];
      if (records.length > 1) {
        const content = document.createElement('div');
        const note = document.createElement('p');
        note.textContent = 'Loaded subset only: reliably connected posts currently present in the page; not necessarily the whole thread.';
        content.append(note);
        for (const record of records) content.append(source(record));
        download({ title: records[0].title, url: records[0].url, content });
        return;
      }
      const record = tweet && api.extractPost(tweet, location.href);
      if (!record) throw new Error('No supported loaded content found. Open the full post or article and retry.');
      download({ ...record, content: source(record) });
    } catch (error) {
      feedback(`Could not request Markdown download: ${error.message} You can retry.`);
    }
  }
  function addButton(host, kind = 'post') {
    if (host.querySelector(`[data-post2md="${kind}"]`)) return;
    const button = document.createElement('button');
    button.type = 'button';
    button.setAttribute('data-post2md', kind);
    button.setAttribute('aria-label', 'Download Markdown');
    button.setAttribute('title', 'Download Markdown');
    button.append(downloadIcon());
    button.addEventListener('click', event => {
      event.preventDefault();
      event.stopPropagation();
      const tweet = button.closest(LEGACY_TWEET) || button.closest('article');
      run(kind === 'article' ? null : tweet, kind, host);
    });
    host.append(button);
  }
  const READ = '[data-testid="twitterArticleReadView"]';
  const BODY = '[data-testid="twitterArticleRichTextView"], [data-testid="articleBody"], [class*="longform-body"], [class*="longform-content"], [class*="longform-richText"]';
  // Never inject controls into interactive hosts or quoted content.
  const EXCLUDED = `a, button, [role="link"]:not(a), ${EMBED}, [data-testid="quoteTweet"], [data-testid="quotedTweet"], [data-testid="card.wrapper"], [data-testid="placementTracking"]`;
  // Current X renders each post as a plain <article>; the More menu is the only
  // per-post surface the redesign keeps, so the download entry lives there.
  const MENU_ITEM = '[data-slot="xds-menu-item"]';
  let menuPost = null;
  let menuPostAt = 0;
  // The header More trigger sits outside the engagement group; repost and share
  // also open menus, so position rather than a localized label identifies it.
  function isHeaderTrigger(node) {
    return Boolean(node) && !node.closest('[role="group"]');
  }
  const TRIGGER = '[data-slot="xds-menu-trigger"][aria-haspopup="menu"], [aria-label="More"]';
  const OPEN_TRIGGER = '[data-slot="xds-menu-trigger"][aria-haspopup="menu"][aria-expanded="true"], [aria-label="More"][aria-expanded="true"]';
  document.addEventListener('click', event => {
    const trigger = event.target.closest?.(TRIGGER);
    if (!isHeaderTrigger(trigger)) return;
    const tweet = trigger.closest('article');
    if (!tweet || tweet.matches(LEGACY_TWEET) || tweet.closest(EMBED)) return;
    menuPost = tweet;
    menuPostAt = Date.now();
  }, true);
  function menuTarget() {
    const trigger = [...document.querySelectorAll(OPEN_TRIGGER)].find(node => node.closest('article') && isHeaderTrigger(node));
    const tweeted = trigger?.closest('article');
    if (tweeted && !tweeted.matches(LEGACY_TWEET)) return tweeted;
    if (menuPost?.isConnected && Date.now() - menuPostAt < 5000) return menuPost;
    return null;
  }
  function closeMenu() {
    if (typeof KeyboardEvent !== 'function') return;
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', keyCode: 27, bubbles: true }));
  }
  function menuEntry(sample, tweet) {
    const wrapper = document.createElement('div');
    const item = sample.cloneNode(false);
    item.removeAttribute('id');
    item.setAttribute('data-post2md', 'menu');
    item.setAttribute('aria-label', 'Download Markdown');
    while (item.firstChild) item.removeChild(item.firstChild);
    const iconHost = sample.querySelector(':scope > span')?.cloneNode(false) || document.createElement('span');
    while (iconHost.firstChild) iconHost.removeChild(iconHost.firstChild);
    iconHost.append(downloadIcon());
    const label = sample.querySelector(':scope > div')?.cloneNode(false) || document.createElement('div');
    if (!label.className) label.className = 'relative min-w-0 flex-1';
    while (label.firstChild) label.removeChild(label.firstChild);
    label.textContent = 'Download Markdown';
    item.append(iconHost, label);
    item.addEventListener('click', event => {
      event.preventDefault();
      event.stopPropagation();
      run(tweet, 'menu', null);
      closeMenu();
    });
    wrapper._post2mdTweet = tweet;
    wrapper.append(item);
    return wrapper;
  }
  function discoverMenu(root) {
    const items = [...(root.querySelectorAll?.(MENU_ITEM) || [])];
    if (!items.length) return;
    const lists = new Set(items.map(item => item.parentElement?.parentElement).filter(Boolean));
    for (const list of lists) {
      const sample = items.find(item => item.parentElement?.parentElement === list);
      if (!sample) continue;
      const tweet = menuTarget();
      if (!tweet) continue;
      const existing = list.querySelector('[data-post2md="menu"]')?.parentElement;
      if (existing) {
        if (existing._post2mdTweet === tweet) continue;
        existing.remove();
      }
      list.prepend(menuEntry(sample, tweet));
    }
  }
  function discover(root) {
    if (!root?.querySelectorAll) return;
    const tweets = [...root.querySelectorAll(TWEET)];
    if (root.matches?.(TWEET)) tweets.unshift(root);
    const parent = root.closest?.(TWEET);
    if (parent && !tweets.includes(parent)) tweets.push(parent);
    for (const tweet of tweets) {
      if (tweet.parentElement?.closest(TWEET) || tweet.closest(EXCLUDED)) continue;
      if (!tweet.matches(LEGACY_TWEET)) continue;
      const group = [...tweet.querySelectorAll('[role="group"]')].find(node => node.closest(TWEET) === tweet && !node.closest(EXCLUDED));
      if (!group) continue;
      addButton(group);
    }
    const candidates = [...root.querySelectorAll(`${READ}, ${BODY}`)];
    if (root.matches?.(`${READ}, ${BODY}`)) candidates.unshift(root);
    for (const candidate of candidates) {
      const host = candidate.closest(READ) || candidate;
      if (host.closest(TWEET) || host.closest(EXCLUDED) || !/\/article\/\d+\/?$/.test(new URL(location.href).pathname)) continue;
      if (host !== candidate || (!host.matches(READ) && host.parentElement?.closest(BODY))) continue;
      articleRoutes.set(host, location.href);
      addButton(host, 'article');
    }
    if (/\/article\/\d+\/?$/.test(new URL(location.href).pathname)) {
      const bylines = [...root.querySelectorAll('[data-article-part="byline"]')];
      if (root.matches?.('[data-article-part="byline"]')) bylines.unshift(root);
      for (const byline of bylines) {
        if (byline.closest(TWEET) || byline.closest(EXCLUDED)) continue;
        const host = [...byline.children].reverse().find(node => node.matches?.('span')) || byline;
        articleRoutes.set(host, location.href);
        addButton(host, 'article');
      }
    }
    discoverMenu(root);
  }
  function prune() {
    for (const [host, route] of articleRoutes) {
      if (!host.isConnected || route !== location.href) {
        host.querySelector('[data-post2md="article"]')?.remove();
        articleRoutes.delete(host);
      }
    }
  }
  discover(document);
  let scheduled = false;
  let lastURL = location.href;
  const pending = new Set();
  const observer = new MutationObserver(mutations => {
    for (const mutation of mutations) {
      if (mutation.target.closest?.('[data-post2md]')) continue;
      if (mutation.type === 'attributes' && mutation.attributeName === 'aria-expanded' &&
          mutation.target.getAttribute('aria-expanded') === 'true' && mutation.target.closest?.('article')) {
        pending.add(document.body);
        continue;
      }
      const changed = [...(mutation.addedNodes || []), ...(mutation.removedNodes || [])];
      if (changed.length && changed.every(node => node.nodeType === 1 && node.matches('[data-post2md]'))) continue;
      pending.add(mutation.target.nodeType === 1 ? mutation.target : mutation.target.parentElement);
    }
    if (scheduled || !pending.size) return;
    scheduled = true;
    setTimeout(() => {
      scheduled = false;
      prune();
      const roots = location.href !== lastURL ? [document.body] : [...pending].filter(root => root?.isConnected);
      lastURL = location.href;
      pending.clear();
      for (const root of roots) if (!roots.some(other => other !== root && other.contains(root))) discover(root);
    }, 80);
  });
  observer.observe(document.body, { childList: true, subtree: true, attributes: true,
    attributeFilter: ['href', 'data-testid', 'role', 'data-in-reply-to-status-id', 'aria-expanded'] });
})();
