---
title: Widget local assets
summary: Load local classic scripts and styles from widget index.html before script.js, with the same settings and errors
status: done
blocked_by: 02-06-asset-resolver.md
phase: 02
review_status: reviewed
last_reviewed: 2026-11-29
---

# Widget local assets

## Context from the plan

**Goal:** A named widget can load shared vault assets in addition to its own `style.css` and `script.js`.

**Covers:** [Phase 02](../phase-02-local-assets.md#acceptance-checks) for widget `index.html` loading, ordering and errors. Decisions: [local classic assets only](../../../docs/decisions/2026-11-28-local-classic-assets-only.md).

**Current behavior:** The widget loader removes every `<script>` in `index.html` and only injects `style.css` and `script.js`.

**Out of scope:** Inline loading (task 02-07), docs (02-09).

## What to build

- Parse local `<script src>` and `<link rel="stylesheet">` tags from widget `index.html` before stripping scripts.
- Resolve them with the shared asset resolver and run/inject them in document order.
- Local scripts in `index.html` run before `script.js`; local stylesheets load before `style.css` or in the order documented by the implementation.
- Keep the existing rule that inline `<script>` content in `index.html` is ignored.
- Reuse the `allowLocalAssets` setting and the same path/error behavior as inline blocks.
- Make a widget saved from an inline block with local assets load those assets on re-render.

## Acceptance checks

- [x] A widget `index.html` with a local `script src` and stylesheet link loads them.
- [x] External scripts run before `script.js`; the library can query the scoped document.
- [x] Inline `<script>` content in `index.html` stays ignored.
- [x] Remote URLs, modules, wrong extensions and missing files fail visibly.
- [x] `allowLocalAssets: false` prevents loading and shows a message.
- [x] A widget saved from an inline block with local assets works after replacement.
- [x] `npm test` and `npm run build` pass.

## Tests

- Node tests for the widget asset path/read integration through the resolver.
- Manual Obsidian check with a widget using a vendored library and a shared stylesheet.
- `npm test` and `npm run build`.

## Documents to check

- `docs/decisions/2026-11-28-local-classic-assets-only.md`
- User docs are task 02-09.

## Comments

- 2026-11-28 Widget loading now uses `resolveWidgetAssets`, local `script src` before `script.js` and local styles before `style.css`; inline `<script>` content in `index.html` remains ignored. `npm test` 59/59; manual `Local Assets Demo.md` widget check pending.
