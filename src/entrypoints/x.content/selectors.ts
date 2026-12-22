/* X changes its markup often. Everything the controls need to find on the page lives here. */
import { EMBED } from '../../core/extract';

export const READ = '[data-testid="twitterArticleReadView"]';
export const BODY = '[data-testid="twitterArticleRichTextView"], [data-testid="articleBody"], [class*="longform-body"], [class*="longform-content"], [class*="longform-richText"]';
export const ARTICLE_BODY = '[data-article-part="body"]';
export const BYLINE = '[data-article-part="byline"]';
// Never inject controls into interactive hosts or quoted content.
export const EXCLUDED = `a, button, [role="link"]:not(a), ${EMBED}, [data-testid="quoteTweet"], [data-testid="quotedTweet"], [data-testid="card.wrapper"], [data-testid="placementTracking"]`;
// Current X renders each post as a plain <article>; the More menu is the only
// per-post surface the redesign keeps, so the actions live there.
export const MENU_ITEM = '[data-slot="xds-menu-item"]';
export const TRIGGER = '[data-slot="xds-menu-trigger"][aria-haspopup="menu"], [aria-label="More"]';
export const OPEN_TRIGGER = '[data-slot="xds-menu-trigger"][aria-haspopup="menu"][aria-expanded="true"], [aria-label="More"][aria-expanded="true"]';

export const isArticleRoute = () => /\/article\/\d+\/?$/.test(new URL(location.href).pathname);

// The header More trigger sits outside the engagement group; repost and share
// also open menus, so position rather than a localized label identifies it.
export const isHeaderTrigger = (node: Element | null | undefined): node is Element =>
  Boolean(node) && !node!.closest('[role="group"]');
