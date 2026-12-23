// @ts-nocheck -- fixtures are parsed with linkedom, whose DOM types do not match lib.dom.
import { afterEach, beforeEach, test, vi } from 'vitest';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parseHTML } from 'linkedom';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { manifest } from '../manifest';
import { listFavorites } from '../src/library/favorites';
import { mountControls } from '../src/entrypoints/x.content/controls';

const RealURL = URL;
let unmount;
beforeEach(() => {
  fakeBrowser.reset();
  fakeBrowser.storage.local.getKeys = async () => Object.keys(await fakeBrowser.storage.local.get(null));
});
afterEach(() => { unmount?.(); unmount = undefined; vi.unstubAllGlobals(); });

const post = (id = '10', text = 'Hello world', parent = '') => `<article data-testid="tweet" ${parent ? `data-in-reply-to-status-id="${parent}"` : ''}><a href="/alice/status/${id}"><time datetime="2026-01-01T12:00:00Z">Date</time></a><div data-testid="tweetText">${text}</div><div role="group"><button>Reply</button></div></article>`;
const article = '<section data-testid="twitterArticleReadView"><h1>Rich article</h1><div data-testid="articleBody"><h2>Details</h2><p>Long content <strong>bold</strong></p><ul><li>First</li></ul><img src="https://example.com/photo.png" alt="Photo"><pre><code>let x = 1;</code></pre></div></section>';
function browser(html = post(), path = '/alice/status/10') {
  const { window } = parseHTML(`<html><body><main data-testid="primaryColumn">${html}</main></body></html>`);
  const downloads = [], blobs = [], revoked = [], timers = [];
  let nextTimerId = 0;
  const location = { href: `https://x.com${path}` };
  const URLStub = class extends RealURL {};
  URLStub.createObjectURL = blob => { blobs.push(blob); return 'blob:test'; };
  URLStub.revokeObjectURL = url => revoked.push(url);
  const copied = [];
  unmount?.();
  vi.stubGlobal('document', window.document);
  // linkedom events stop at the document, so it stands in for the window.
  vi.stubGlobal('window', window.document);
  vi.stubGlobal('location', location);
  vi.stubGlobal('URL', URLStub);
  vi.stubGlobal('MutationObserver', window.MutationObserver);
  vi.stubGlobal('KeyboardEvent', undefined);
  vi.stubGlobal('navigator', { clipboard: { writeText: async text => { copied.push(text); } } });
  vi.stubGlobal('setTimeout', (fn, delay) => { const id = ++nextTimerId; timers.push({ id, fn, delay }); return id; });
  vi.stubGlobal('clearTimeout', id => { const index = timers.findIndex(timer => timer.id === id); if (index !== -1) timers.splice(index, 1); });
  window.document.addEventListener('click', event => {
    if (event.target.matches('a[download]')) { downloads.push({ filename: event.target.getAttribute('download'), href: event.target.href }); event.preventDefault(); }
  });
  unmount = mountControls();
  return { document: window.document, window, downloads, blobs, copied, revoked, location, URLStub,
    async flush() { await new Promise(resolve => setImmediate(resolve)); const pending = timers.splice(0); for (const timer of pending) if (timer.delay < 1000) timer.fn(); else timers.push(timer); await new Promise(resolve => setImmediate(resolve)); },
    advance(ms) {
      while (timers.some(timer => timer.delay <= ms)) {
        const next = Math.min(...timers.map(timer => timer.delay));
        for (const timer of timers) timer.delay -= next;
        ms -= next;
        const due = timers.filter(timer => timer.delay === 0);
        for (const timer of due) timers.splice(timers.indexOf(timer), 1);
        for (const timer of due) timer.fn();
      }
      for (const timer of timers) timer.delay -= ms;
    },
    cleanup() { for (const timer of timers.splice(0)) timer.fn(); } };
}
function click(b, button) {
  const event = new b.window.Event('click', { bubbles: true, cancelable: true });
  button.dispatchEvent(event);
  assert.equal(event.defaultPrevented, true, 'click must not navigate the X card');
}
const buttons = b => [...b.document.querySelectorAll('[data-post2md] button[data-action="download"]')];

test('success and error toasts disappear after four seconds without changing downloads', () => {
  for (const failure of [false, true]) {
    const b = browser();
    if (failure) b.document.querySelector('time').parentElement.setAttribute('href', '/invalid');
    click(b, buttons(b)[0]);
    const toast = b.document.querySelector('[data-post2md="status"]');
    assert.ok(toast);
    assert.equal(toast.getAttribute('role'), 'status');
    assert.equal(toast.getAttribute('aria-live'), 'polite');
    assert.match(toast.textContent, failure ? /Could not request/ : /download requested/);
    assert.equal(b.downloads.length, failure ? 0 : 1);
    b.advance(3999);
    assert.equal(toast.isConnected, true);
    b.advance(1);
    assert.equal(Boolean(b.document.querySelector('[data-post2md="status"]')), false);
    assert.deepEqual(b.revoked, [], 'toast expiry must not revoke the download URL early');
    assert.equal(b.downloads.length, failure ? 0 : 1);
    b.cleanup();
  }
});

test('a new toast restarts the timeout and can appear again after dismissal', () => {
  const b = browser();
  click(b, buttons(b)[0]);
  b.advance(3000);
  click(b, buttons(b)[0]);
  assert.equal(b.document.querySelectorAll('[data-post2md="status"]').length, 1);
  b.advance(1000);
  assert.ok(b.document.querySelector('[data-post2md="status"]'));
  b.advance(2999);
  assert.ok(b.document.querySelector('[data-post2md="status"]'));
  b.advance(1);
  assert.equal(Boolean(b.document.querySelector('[data-post2md="status"]')), false);
  click(b, buttons(b)[0]);
  assert.equal(b.document.querySelectorAll('[data-post2md="status"]').length, 1);
  assert.equal(b.downloads.length, 3);
  b.advance(4000);
  assert.equal(Boolean(b.document.querySelector('[data-post2md="status"]')), false);
  b.cleanup();
});

test('download control is an accessible icon without visible text and SVG clicks still export', async () => {
  const b = browser();
  const button = buttons(b)[0];
  assert.equal(button.getAttribute('aria-label'), 'Download Markdown');
  assert.equal(button.getAttribute('title'), 'Download Markdown');
  assert.equal(button.textContent, '');
  const icon = button.querySelector('svg');
  assert.ok(icon);
  assert.equal(icon.namespaceURI, 'http://www.w3.org/2000/svg');
  assert.equal(icon.getAttribute('aria-hidden'), 'true');
  assert.equal(icon.getAttribute('focusable'), 'false');
  click(b, icon.querySelector('path'));
  assert.equal(b.downloads.length, 1);
  assert.match(await b.blobs[0].text(), /Hello world/);
  b.cleanup();
});

test('post button requests a Markdown download and delays URL cleanup', async () => {
  const b = browser();
  assert.equal(buttons(b).length, 1, 'one automatic download button per post');
  const button = buttons(b).find(node => node.getAttribute('aria-label') === 'Download Markdown');
  assert.ok(button);
  assert.equal(button.parentElement.parentElement.getAttribute('role'), 'group');
  assert.equal(button.closest('a'), null);
  click(b, button);
  assert.equal(b.blobs.length, 1);
  assert.equal(b.blobs[0].type, 'text/markdown;charset=utf-8');
  assert.match(await b.blobs[0].text(), /generated_at: ".*Z"/);
  assert.match(await b.blobs[0].text(), /url: "https:\/\/x.com\/alice\/status\/10"/);
  assert.match(await b.blobs[0].text(), /Hello world/);
  assert.equal(b.downloads[0].filename, 'Hello world.md');
  assert.equal(b.document.querySelector('a[download]'), null);
  assert.deepEqual(b.revoked, []);
  assert.match(b.document.querySelector('[role="status"]').textContent, /requested/i);
  b.cleanup();
  assert.deepEqual(b.revoked, ['blob:test']);
});

test('download preserves literal tweetText line breaks and blank paragraphs', async () => {
  const b = browser();
  b.document.querySelector('[data-testid="tweetText"]').textContent = 'First line\nSecond line\n\nNext paragraph';
  click(b, buttons(b).find(node => node.getAttribute('aria-label') === 'Download Markdown'));
  const markdown = await b.blobs[0].text();
  assert.ok(markdown.endsWith('First line  \nSecond line\n\nNext paragraph\n'), markdown);
  b.cleanup();
});

test('loaded thread exports connected records with source metadata, not unrelated posts', async () => {
  const b = browser(post() + post('11', 'Second post', '10') + post('99', 'Unrelated'));
  assert.equal(buttons(b).length, 3, 'one button per loaded post, no separate thread action');
  click(b, buttons(b).find(node => node.getAttribute('aria-label') === 'Download Markdown'));
  assert.equal(b.downloads.length, 1);
  const text = await b.blobs[0].text();
  assert.match(text, /title: "Hello world/);
  assert.match(text, /Loaded subset/);
  assert.match(text, /https:\/\/x.com\/alice\/status\/11/);
  assert.match(text, /Author: @alice/);
  assert.ok(text.includes('2026\\-01\\-01T12:00:00Z'));
  assert.doesNotMatch(text, /Unrelated/);
  assert.equal(buttons(b).filter(node => /thread/.test(node.textContent)).length, 0);
  b.cleanup();
});

test('automatic download falls back to a post and detects a thread loaded later', async () => {
  const b = browser();
  assert.equal(buttons(b).length, 1);
  const button = buttons(b)[0];
  click(b, button);
  assert.equal(b.blobs.length, 1);
  assert.equal(b.downloads.length, 1);
  assert.doesNotMatch(await b.blobs[0].text(), /Loaded subset/);
  b.document.querySelector('main').insertAdjacentHTML('beforeend', post('11', 'Loaded later', '10'));
  await b.flush();
  assert.equal(buttons(b).length, 2);
  click(b, button);
  assert.equal(b.blobs.length, 2);
  assert.equal(b.downloads.length, 2);
  assert.match(await b.blobs[1].text(), /Loaded subset/);
  assert.match(await b.blobs[1].text(), /Loaded later/);
  b.cleanup();
});

test('observer handles new posts and recycled identities without duplicates', async () => {
  const b = browser();
  const tweet = b.document.querySelector('[data-testid="tweet"]');
  const button = buttons(b).find(node => node.getAttribute('aria-label') === 'Download Markdown');
  tweet.querySelector('a').setAttribute('href', '/alice/status/20');
  tweet.querySelector('[data-testid="tweetText"]').textContent = 'Recycled content';
  b.location.href = 'https://x.com/home';
  b.document.querySelector('main').insertAdjacentHTML('beforeend', post('30', 'New post'));
  await b.flush(); await b.flush();
  assert.equal(buttons(b).length, 2);
  click(b, button);
  const text = await b.blobs[0].text();
  assert.match(text, /Recycled content/);
  assert.match(text, /status\/20/);
  assert.doesNotMatch(text, /Hello world/);
  await b.flush(); await b.flush();
  assert.equal(buttons(b).length, 2);
});

test('full standalone article exports rich content and removes stale SPA controls', async () => {
  const b = browser(article, '/i/article/42');
  assert.equal(buttons(b).length, 1);
  click(b, buttons(b)[0]);
  const text = await b.blobs[0].text();
  assert.match(text, /title: "Rich article"/);
  assert.match(text, /## Details/);
  assert.match(text, /\*\*bold\*\*/);
  assert.match(text, /!\[Photo\]\(https:\/\/example.com\/photo.png\)/);
  assert.match(text, /```\nlet x = 1;/);
  b.location.href = 'https://x.com/home';
  b.document.querySelector('h1').textContent = 'Navigated';
  await b.flush();
  assert.equal(buttons(b).length, 0);
});

test('article body wrapper works without a read view and previews do not get controls', () => {
  const b = browser('<div data-testid="articleBody"><p>Full body</p></div>', '/i/article/42');
  assert.equal(buttons(b).length, 1);
  const preview = browser('<div data-testid="card.wrapper"><h1>Preview only</h1></div>', '/i/article/42');
  assert.equal(buttons(preview).length, 0);
});

test('extraction and download failures are local, clean up and allow retries', () => {
  const b = browser();
  const button = buttons(b).find(node => node.getAttribute('aria-label') === 'Download Markdown');
  const time = b.document.querySelector('time');
  time.parentElement.setAttribute('href', '/not-a-post');
  click(b, button);
  assert.equal(b.blobs.length, 0);
  assert.match(b.document.querySelector('[role="status"]').textContent, /Could not.*retry/);
  time.parentElement.setAttribute('href', '/alice/status/10');
  const create = b.URLStub.createObjectURL;
  b.URLStub.createObjectURL = () => { throw new Error('Browser download unavailable'); };
  click(b, button);
  assert.match(b.document.querySelector('[role="status"]').textContent, /Browser download unavailable/);
  b.URLStub.createObjectURL = create;
  click(b, button);
  assert.equal(b.downloads.length, 1);
  assert.equal(b.document.querySelectorAll('[role="status"]').length, 1);
  assert.equal(b.document.querySelector('a[download]'), null);
});

test('quoted and nested interactive action areas never receive controls', () => {
  const b = browser(`<div role="link">${post('40', 'Quoted')}</div><a href="/alice/status/50">${post('50', 'Nested')}</a>`);
  assert.equal(buttons(b).length, 0);
});

test('automatic download prioritizes an opened Article over its connected thread', async () => {
  const b = browser(post().replace('<div role="group">', `${article}<div role="group">`) + post('11', 'Thread reply', '10'));
  assert.equal(buttons(b).length, 2);
  click(b, buttons(b)[0]);
  assert.equal(b.blobs.length, 1);
  assert.equal(b.downloads.length, 1);
  const text = await b.blobs[0].text();
  assert.match(text, /title: "Rich article"/);
  assert.match(text, /Long content/);
  assert.doesNotMatch(text, /Thread reply|Loaded subset/);
  b.cleanup();
});

test('S5 supplied opened Article downloads owning Markdown through its DOM button', async () => {
  const html = fs.readFileSync('tests/fixtures/opened-article.html', 'utf8');
  const b = browser(html, '/0xMovez/status/2109604520770548146');
  const view = b.document.querySelector('[data-testid="twitterArticleReadView"]');
  const button = [...view.querySelectorAll('[data-post2md] button')].find(node =>
    node.getAttribute('aria-label') === 'Download Markdown' && node.closest('[data-testid="tweet"]') === view.parentElement);
  assert.ok(button, 'the opened Article must receive a live download control');
  click(b, button);
  const status = b.document.querySelector('[role="status"]')?.textContent;
  assert.equal(b.blobs.length, 1, status);
  assert.equal(b.downloads.length, 1, status);
  const text = await b.blobs[0].text();
  assert.match(text, /title: "How to Reverse Engineer Anything with Opus 5\.5 \( Full-Course\)"/);
  assert.match(text, /url: "https:\/\/x\.com\/0xMovez\/status\/2109604520770548146"/);
  assert.ok(text.includes('Author: @0xMovez'), text);
  assert.ok(text.includes('2026\\-10\\-12T11:18:06\\.000Z'), text);
  assert.match(text, /Most people who try to reverse/);
  assert.ok(text.includes('01\\. The engine'), text);
  assert.match(text, /HUbR7_OWkAAMWFZ/);
  assert.match(text, /HUbACe1WcAARFGi/);
  assert.match(text, /movez\.substack\.com/);
  assert.match(text, /npx rea-agents setup/);
  assert.match(text, /\*\*Medium/);
  assert.match(text, /\[Source\]\(https:\/\/x.com\/0xMovez\/status\/2109604520770548146\)/);
  assert.equal(text.match(/HUbR7_OWkAAMWFZ/g)?.length, 1);
  assert.ok(text.indexOf('HUbR7_OWkAAMWFZ') < text.indexOf('Most people'));
  assert.ok(text.indexOf('Most people') < text.indexOf('HUbACe1WcAARFGi'));
  assert.equal(text.match(/What’s happening/g)?.length, 1);
  assert.doesNotMatch(text, /profile_images|Copy to clipboard|Download Markdown|Like/);
  assert.equal(status, 'Markdown download requested. Check your browser downloads.');
  b.cleanup();
});

test('S5 native timestamp anchors select the owning loaded thread without quote controls', async () => {
  const native = html => html.replaceAll('<a href=', '<a role="link" href=');
  const b = browser(native(post() + post('11', 'Second post', '10') + post('99', 'Unrelated')));
  assert.equal(buttons(b).length, 3);
  const button = buttons(b).find(node => node.getAttribute('aria-label') === 'Download Markdown');
  click(b, button);
  assert.equal(b.blobs.length, 1);
  assert.equal(b.downloads.length, 1);
  const text = await b.blobs[0].text();
  assert.match(text, /Hello world/);
  assert.match(text, /Second post/);
  assert.doesNotMatch(text, /Unrelated/);
  b.cleanup();
  for (const attrs of ['role="link"', 'data-testid="quoteTweet"', 'data-testid="quotedTweet"', 'data-testid="card.wrapper"']) {
    const quoted = browser(`<article data-testid="tweet"><div ${attrs}><a role="link" href="/alice/status/10"><time>Quoted date</time></a></div><div data-testid="tweetText">No owning timestamp</div><div role="group"></div></article>`);
    assert.equal(buttons(quoted).filter(node => node.textContent === 'Download loaded thread').length, 0, attrs);
    const button = buttons(quoted).find(node => node.getAttribute('aria-label') === 'Download Markdown');
    assert.ok(button);
    click(quoted, button);
    assert.equal(quoted.blobs.length, 0, attrs);
    assert.match(quoted.document.querySelector('[role="status"]').textContent, /No supported loaded content/);
    quoted.cleanup();
  }
});

test('manifest credits the author and asks only for storage and the side panel', () => {
  assert.equal(manifest.author, 'Alfonso Chavarro');
  assert.deepEqual(manifest.permissions, ['storage', 'unlimitedStorage', 'sidePanel']);
  assert.equal(manifest.host_permissions, undefined);
});

test('current X posts expose one download entry inside the More menu', async () => {
  const html = fs.readFileSync('tests/fixtures/new-x-post.html', 'utf8');
  const menu = fs.readFileSync('tests/fixtures/new-x-menu.html', 'utf8');
  const b = browser(html, '/alice/status/10');
  assert.equal(buttons(b).length, 0, 'the redesign hides post actions behind the menu');
  b.document.body.insertAdjacentHTML('beforeend', menu);
  await b.flush();
  assert.equal(b.document.querySelector('[data-post2md="menu"]'), null, 'a closed menu gets no entry');
  const trigger = b.document.querySelector('[aria-label="More"]');
  trigger.setAttribute('aria-expanded', 'true');
  await b.flush(); await b.flush();
  const item = b.document.querySelector('[data-post2md="menu"] [data-action="download"]');
  assert.ok(item, 'the expanded More menu receives the download entry');
  assert.equal(item.getAttribute('role'), 'menuitem');
  assert.equal(item.getAttribute('data-slot'), 'xds-menu-item');
  assert.equal(item.textContent, 'Download Markdown');
  assert.ok(item.querySelector('svg'));
  assert.deepEqual([...item.parentElement.children].map(node => node.textContent), ['Add to favorites', 'Copy Markdown', 'Download Markdown']);
  assert.equal(b.document.querySelectorAll('[data-post2md="menu"]').length, 1);
  click(b, item);
  assert.equal(b.downloads.length, 1);
  const text = await b.blobs[0].text();
  assert.match(text, /Hello new world/);
  assert.match(text, /url: "https:\/\/x.com\/alice\/status\/10"/);
  assert.match(text, /Author: @alice/);
  assert.ok(text.includes('Published: 2025\\-12\\-06T05:46:40\\.000Z'), text);
  await b.flush(); await b.flush();
  assert.equal(b.document.querySelectorAll('[data-post2md="menu"]').length, 1, 'no duplicate entries after mutations');
  b.cleanup();
});

test('current X Article pages receive one control in the byline and export the article', async () => {
  const b = browser(fs.readFileSync('tests/fixtures/new-x-article.html', 'utf8'), '/alice/article/42');
  assert.equal(buttons(b).length, 1);
  assert.equal(buttons(b)[0].getAttribute('aria-label'), 'Download Markdown');
  assert.equal(buttons(b)[0].closest('[data-article-part="byline"]') !== null, true);
  click(b, buttons(b)[0]);
  assert.equal(b.downloads.length, 1);
  const text = await b.blobs[0].text();
  assert.match(text, /title: "Modern article"/);
  assert.match(text, /url: "https:\/\/x.com\/alice\/article\/42"/);
  assert.match(text, /## Section/);
  assert.match(text, /\*\*bold\*\*/);
  assert.match(text, /Author: @alice/);
  assert.ok(text.includes('Published: 2025\\-12\\-06T05:46:40\\.000Z'), text);
  b.location.href = 'https://x.com/home';
  await b.flush();
  assert.equal(buttons(b).length, 0);
  b.cleanup();
});

const action = (b, name, index = 0) => b.document.querySelectorAll(`[data-post2md] [data-action="${name}"]`)[index];

test('copy writes the same document that download would save', async () => {
  const b = browser();
  click(b, action(b, 'copy'));
  await b.flush();
  assert.equal(b.copied.length, 1);
  assert.match(b.copied[0], /^---\ngenerated_at: ".*Z"\ntitle: "Hello world"/);
  assert.equal(b.downloads.length, 0);
  assert.equal(b.document.querySelector('[role="status"]').textContent, 'Markdown copied.');
});

test('a rejected clipboard reports the failure', async () => {
  const b = browser();
  navigator.clipboard.writeText = async () => { throw new Error('Document is not focused.'); };
  click(b, action(b, 'copy'));
  await b.flush();
  assert.match(b.document.querySelector('[role="status"]').textContent, /Could not copy Markdown: Document is not focused\. You can retry\./);
});

test('favorite stores the complete article and toggles back off', async () => {
  const b = browser(article, '/i/article/42');
  await b.flush();
  click(b, action(b, 'favorite'));
  await b.flush();
  const [favorite] = await listFavorites();
  assert.equal(favorite.id, '42');
  assert.equal(favorite.kind, 'article');
  assert.equal(favorite.title, 'Rich article');
  assert.equal(favorite.excerpt, 'Details Long content bold First');
  assert.match(favorite.markdown, /## Details/);
  assert.equal(action(b, 'favorite').getAttribute('aria-label'), 'Remove from favorites');
  assert.equal(action(b, 'favorite').hasAttribute('data-saved'), true);
  click(b, action(b, 'favorite'));
  await b.flush();
  assert.deepEqual(await listFavorites(), []);
  assert.equal(action(b, 'favorite').getAttribute('aria-label'), 'Add to favorites');
});

test('saved state is restored on load and follows recycled posts', async () => {
  await fakeBrowser.storage.local.set({ 'favorite:11': { id: '11' }, unrelated: 1 });
  const b = browser(post() + post('11', 'Second'));
  await b.flush();
  const labels = () => [0, 1].map(index => action(b, 'favorite', index).getAttribute('aria-label'));
  assert.deepEqual(labels(), ['Add to favorites', 'Remove from favorites']);
  b.document.querySelector('a').setAttribute('href', '/alice/status/11');
  b.document.querySelectorAll('article')[1].querySelector('a').setAttribute('href', '/alice/status/12');
  await b.flush(); await b.flush();
  assert.deepEqual(labels(), ['Remove from favorites', 'Add to favorites']);
});

test('unmounting removes every injected node', () => {
  const b = browser();
  click(b, action(b, 'download'));
  unmount();
  unmount = undefined;
  assert.equal(b.document.querySelectorAll('[data-post2md]').length, 0);
});

const label = (b, index = 0) => action(b, 'favorite', index).getAttribute('aria-label');
async function press(b, index = 0) { click(b, action(b, 'favorite', index)); await b.flush(); await b.flush(); }

test('the star of a thread reply belongs to that reply, not to the first post', async () => {
  const b = browser(post() + post('11', 'Second post', '10'), '/alice/status/11');
  await b.flush();
  await press(b, 1);
  const [favorite] = await listFavorites();
  assert.equal(favorite.id, '11');
  assert.equal(favorite.kind, 'thread');
  assert.deepEqual([label(b, 0), label(b, 1)], ['Add to favorites', 'Remove from favorites']);
  await press(b, 1);
  assert.deepEqual(await listFavorites(), []);
});

test('a reply saved alone is removed even when its thread is loaded', async () => {
  await fakeBrowser.storage.local.set({ 'favorite:11': { id: '11', savedAt: '' } });
  const b = browser(post() + post('11', 'Second post', '10'), '/alice/status/11');
  await b.flush();
  await press(b, 1);
  assert.deepEqual(await listFavorites(), []);
});

test('an Article opened inside a post toggles with the star of that post', async () => {
  const b = browser(post().replace('<div role="group">', `${article}<div role="group">`), '/i/article/42');
  await b.flush();
  await press(b);
  assert.equal((await listFavorites())[0].title, 'Rich article');
  assert.equal(label(b), 'Remove from favorites');
  await press(b);
  assert.deepEqual(await listFavorites(), []);
});

test('removing does not need the content to still be on the page', async () => {
  const b = browser();
  await b.flush();
  await press(b);
  b.document.querySelector('[data-testid="tweetText"]').remove();
  await press(b);
  assert.deepEqual(await listFavorites(), []);
});

test('a detached and reattached post keeps a live star', async () => {
  const b = browser();
  await b.flush();
  const tweet = b.document.querySelector('article');
  tweet.remove();
  await b.flush(); await b.flush();
  b.document.querySelector('main').append(tweet);
  await b.flush(); await b.flush();
  await press(b);
  assert.equal(label(b), 'Remove from favorites');
});

test('an early or repeated press neither replaces nor removes an existing favorite', async () => {
  const original = { id: '10', savedAt: 'original' };
  await fakeBrowser.storage.local.set({ 'favorite:10': original });
  const b = browser();
  click(b, action(b, 'favorite'));
  click(b, action(b, 'favorite'));
  await b.flush(); await b.flush();
  assert.deepEqual(await listFavorites(), [original]);
  assert.equal(b.document.querySelector('[role="status"]').textContent, 'Already in favorites.');
  assert.equal(label(b), 'Remove from favorites');
});

test('a failed read of favorites is retried and never overwrites a saved copy', async () => {
  const original = { id: '10', savedAt: 'original' };
  await fakeBrowser.storage.local.set({ 'favorite:10': original });
  const read = fakeBrowser.storage.local.getKeys;
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  fakeBrowser.storage.local.getKeys = async () => { throw new Error('Storage is busy.'); };
  const b = browser();
  await b.flush();
  await press(b);
  assert.match(b.document.querySelector('[role="status"]').textContent, /Could not update favorites: Storage is busy\. You can retry\./);
  assert.deepEqual(await listFavorites(), [original]);
  fakeBrowser.storage.local.getKeys = read;
  await press(b);
  assert.deepEqual(await listFavorites(), [original]);
  assert.equal(label(b), 'Remove from favorites');
  await press(b);
  assert.deepEqual(await listFavorites(), []);
  log.mockRestore();
});

const statusArticle = () => fs.readFileSync('tests/fixtures/new-x-status-article.html', 'utf8');

test('an Article opened on a status page shows its actions in the byline', async () => {
  const b = browser(statusArticle(), '/alice/status/2109604520770548146');
  assert.equal(buttons(b).length, 1);
  assert.ok(buttons(b)[0].closest('[data-article-part="byline"]'));
  await b.flush();
  await press(b);
  const [favorite] = await listFavorites();
  assert.equal(favorite.id, '2109604520770548146');
  assert.equal(favorite.title, 'Status article');
  assert.equal(label(b), 'Remove from favorites');
  const preview = browser(statusArticle().replace('data-article-part="body"', ''), '/home');
  assert.equal(buttons(preview).length, 0, 'an unopened Article offers no byline actions');
});
