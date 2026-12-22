# post2md

A local-only Chrome extension that saves X posts and Articles to your own favorites, copies them, or downloads them as Markdown.

The original project proposal is preserved in [docs/VISION.md](docs/VISION.md). It describes longer-term goals, not implemented capabilities.

## Install

Requires Node.js 22+ and Chrome 123+.

```sh
npm ci
npm run build
```

Then open `chrome://extensions`, enable **Developer mode**, choose **Load unpacked** and select **`dist/chrome-mv3`**. Reload any open X tabs. After pulling changes, build again and reload both the extension and X.

Versions before 0.2.0 were loaded from `extension/`. That folder no longer exists: remove the old entry and load the new folder.

## Use

Every supported post and opened Article offers three actions:

| Action | Result |
| --- | --- |
| **Add to favorites** (star) | Keeps the complete Markdown document in this browser. Press again to remove it. |
| **Copy Markdown** | Puts the document on the clipboard. |
| **Download Markdown** | Requests a `.md` file named after the title. |

- In the current X design, the actions are inside a post's **⋯ (More)** menu. On opened Articles they also appear under the title. Legacy layouts show them in the action bar.
- Click the extension icon to open the **favorites side panel**: search by title, author or text, then copy, download or remove. Removing offers **Undo**.
- Each action captures the opened **Article** first, then a reliably connected **loaded thread**, otherwise the **individual post**.
- A favorite is a snapshot: it does not change if the original is edited or deleted. Uninstalling the extension deletes all favorites.

## Output and limits

Markdown preserves supported headings, paragraphs, links, emphasis, images, lists, quotes, code, tables and available media references in source order. Frontmatter contains the generation time (ISO UTC), title and source URL:

```markdown
---
generated_at: "2026-01-01T12:00:00.000Z"
title: "Portable notes"
url: "https://x.com/alice/status/10"
---

# Portable notes

[Source](https://x.com/alice/status/10) | Author: @alice | Published: 2026-01-01T11:00:00Z

Post or Article content goes here.
```

Source author and publication time appear in the body when available; publication time does not replace `generated_at`. Thread documents use the first connected record's title and URL as root metadata, mark themselves as a **loaded subset**, and include each record's source URL, author and available publication time. Markdown punctuation may be escaped in the actual output.

Honest limits:

- Only content currently present in the DOM is exported. This does not fetch or scroll to load a whole thread.
- Articles must be **opened in full**, not just shown as preview cards.
- Strict ancestry can yield only the selected post. The current redesign no longer exposes explicit reply ancestry in the DOM, so a conversation usually exports the selected post instead of a guessed thread.
- Some layouts may have no usable download action area.
- Images, video and other media are **remote links**, not binary downloads or offline copies. Expiring/protected media URLs may stop working.
- Authentication, private accounts, restricted or deleted content are not bypassed.
- X selectors are fragile and may change. The fixtures and tests are not live authenticated X verification; signed-in browser compatibility remains unverified.

## Privacy and permissions

No accounts, API keys, servers, analytics or network requests. The side panel does not load remote images, and its font is bundled.

- `storage`, `unlimitedStorage`: keep favorites in this browser. They are not synced.
- `sidePanel`: show the favorites panel.
- Content scripts run only on HTTPS X/Twitter domains.

## Architecture

| Path | Responsibility |
| --- | --- |
| `src/core/` | DOM extraction, Markdown serialization and `capture()`, which turns a page into a storable clip. No browser APIs. |
| `src/library/` | Favorites storage, search and presentation helpers. |
| `src/platform/` | File downloads. |
| `src/entrypoints/x.content/` | Controls injected into X. Page selectors live in `selectors.ts` and `core/extract.ts`. |
| `src/entrypoints/sidepanel/` | React favorites panel. |

Each favorite has its own storage key, so several tabs can save at once. Controls read the live page when pressed, because X recycles feed nodes.

## Development

```sh
npm run dev    # browser with live reload
npm test       # vitest
npm run check  # TypeScript
npm run zip    # store package
```

Fixtures in `tests/fixtures/` are minimized fragments of legacy and current X markup, not authenticated live-X proof. X changes its markup often, so check a real page after touching selectors.
