# Favorites library and full refactor

Objective: turn post2md into a WXT + React + TypeScript extension with favorites, copy and download. Branch: `feat/favorites-library`. Delivery: `ask-on-risk`. Tests: `npm test` (vitest).

## Specs

- S1: "que cada persona pueda guardar como en favoritos, pero del plugin, un artículo de Twitter"
- S2: "poder descargarlo un markdown"
- S3: "poder copiarlo"
- S4: "quiero que tenga una interfaz bonita, chévere"
- S5: "utiliza esa misma extensión, modifícala, haz toda una refactorización completa"
- S6: "Cada post o artículo": the three actions apply to posts and Articles.
- Assumption: existing extraction and Markdown behavior is preserved.

## Tasks

- [x] T1 (S5): port the engine to TypeScript modules on WXT; inline
- [x] T2 (S1, S2, S3, S6): favorites storage and in-page actions; inline
- [x] T3 (S1-S4): side panel library; inline
- [x] T4: README, build and real-browser check; inline

## Log

- L1 (2026-12-22): "Amigo quiero que necesito que me ayudes a necesito que me ayudes a crear una extensión de Chrome. Esta extensión de Chrome va a consistir en que las personas pueden guardar o descargar o copiar. Cada uno de Cada post o artículo de De cada artículo de Twitter, necesito un necesito que cada persona pueda guardar como en favoritos, pero del plugin, un artículo de Twitter. Bueno, el plugin donde la extensión. Añadir favoritos, poder descargarlo un markdown, poder copiarlo y quiero que tenga una interfaz bonita, chévere, todo esto con eso gracias. Crea la carpeta para el proyecto y crea el boiler plate"
- L2: "O bueno, sí, utiliza esa misma extensión, modifícala, haz toda una refactorización completa y trabaja en ello."
- Route: inline, one coherent behavior with no parallel units.
- 2026-12-22: Node tests moved to vitest. Dropped the two classic-script namespace tests, the classic manifest load-order test and `demo.html`, all tied to the removed `extension/` folder.
- 2026-12-22: 69/69 tests, `npm run check`, clean `npm ci` and build pass. The built extension was exercised in Chromium against fixtures served as x.com: favorite, copy, download, More menu, search, remove, undo. Not verified on live signed-in X.
- Chrome styles `body` in extension pages (own font, 75%); the panel sets its font on `body`.
- Risk: item 5 (new build and dependencies; the loaded folder changes to `dist/chrome-mv3`).
- 2026-12-22: independent verification found one blocker (S1): a star painted from the pressed post's id but saved the thread's first id. Fixed by keying favorites on the pressed post, with 6 regression tests (RED, then GREEN). Its advisories on stale panel lists, reattached posts and early presses are fixed too. 75/75 tests.
- 2026-12-22, user: "Usa ego browser para instalarlo y probarlo probarlo".
- 2026-12-22: installed in Ego and used on signed-in X: favorite, copy, download, More menu, persistence across reloads. Four defects found and fixed: no visible actions on Articles opened from `/status/`, embedded posts exported as broken links, doubled bold markers, and missing dates (now read from the post id).
- X hydrates its server-rendered page 2-4 s after load, and React swallows clicks at the document meanwhile. Presses are captured on `window`; 5/5 immediate presses then worked (0/5 before). The test DOM cannot reproduce this ordering.
- The side panel was checked in Chromium only: Ego blocks agents from extension pages.
- 77/77 tests.
- 2026-12-22, user approved fixing the review follow-up in PR #4: a failed or pending first read of favorites no longer lets a press replace or remove a saved copy. 78/78 tests.
