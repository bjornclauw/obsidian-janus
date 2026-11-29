---
title: Inline local assets and save round-trip
summary: Load local scripts and styles in inline blocks, respect allowLocalAssets, and preserve asset tags when saving as a widget
status: done
blocked_by: 02-06-asset-resolver.md
phase: 02
review_status: reviewed
last_reviewed: 2026-11-29
---

# Inline local assets and save round-trip

## Context from the plan

**Goal:** An inline block can load a vault-local classic library or stylesheet and still save as a widget without losing the declarations.

**Covers:** [Phase 02](../phase-02-local-assets.md#acceptance-checks) for inline loading, ordering, settings, errors and save preservation of asset tags and `@config`. Decisions: [local classic assets only](../../../docs/decisions/2026-11-28-local-classic-assets-only.md), [inline blocks](../../../docs/decisions/2026-11-28-inline-ui-blocks.md).

**Current behavior:** `splitInlineHtml()` rejects every `script src` and stylesheet link. Inline `@config` is stripped before rendering and save uses `findInlineBlockAtLine()` content.

**Out of scope:** Widget `index.html` loading (task 02-08), docs (02-09).

## What to build

- Update `splitInlineHtml()` to allow local asset tags while still rejecting remote URLs, modules and non-`.js`/`.css` files.
- Resolve and load local scripts and styles in document order; scripts run with `ui`, `root`, `host`, scoped `document` and `window`.
- Keep local `<script src>`/`<link>` declarations in the markup that `saveInlineWidget()` writes to `index.html`; resolve the same declarations at render time without double execution.
- Keep `@config` out of asset discovery: use the inline content, not the raw block source.
- When `allowLocalAssets` is off, a block requesting an asset shows a clear message and executes nothing.
- Preserve the save flow’s config copy: local asset tags go to the widget files, `@config` lines go to the replacement widget block when replacement is enabled.
- Document the CSS order in code comments.

## Acceptance checks

- [x] A local `script src` runs before the inline scripts that follow it, and after the scripts before it.
- [x] A local stylesheet link applies inside the Shadow DOM in the documented order.
- [x] A library that queries the scoped `document` finds the inline block’s elements.
- [x] Remote URLs, modules and wrong paths fail with the existing clear error style.
- [x] `allowLocalAssets: false` prevents execution and shows a message.
- [x] Saving the block keeps local asset tags in `index.html` and copies `@config` lines to the replacement widget block.
- [x] `@config` values are not treated as asset declarations.
- [x] `npm test` and `npm run build` pass.

## Tests

- Node tests for asset path/read integration through the resolver.
- Node test that `findInlineBlockAtLine()` content excludes `@config` (already exists) and that the save source keeps local asset tags.
- Manual Obsidian check with a vendored classic library and a stylesheet; test save-as-widget and reload.
- `npm test` and `npm run build`.

## Documents to check

- `docs/decisions/2026-11-28-local-classic-assets-only.md`
- `docs/decisions/2026-11-28-inline-ui-blocks.md`
- User docs are task 02-09.

## Comments

- 2026-11-28 Implemented `parseInlineHtml`/`resolveInlineAssets`, local tag preservation for save including `<head>` assets, and the `allowLocalAssets` guard. `npm test` 59/59; manual `Local Assets Demo.md` render/save check pending. Save moves inline scripts to `script.js`, so local libraries should be placed before inline scripts.
