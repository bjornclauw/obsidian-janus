---
title: Local classic assets
summary: Load shared vault-local classic .js and .css files from inline blocks and widgets, with no remote URLs or ES modules
type: phase
phase: 02
status: done
review_status: reviewed
last_reviewed: 2026-11-29
---

# Local classic assets

## Goal

Inline blocks and widgets can reuse shared, offline assets from the vault: a barcode library, a chart library, a QR library or common CSS. Loading is predictable, scoped and bounded.

## Scope

- `script src` and `link rel="stylesheet"` pointing at vault files.
- A shared loader for inline blocks and widgets.
- Asset discovery from inline HTML content only; the trailing `@config` section is never scanned for assets.
- The `allowLocalAssets` setting, on by default with opt-out.
- Preserving local asset tags when saving an inline block as a widget, independently of copying its `@config` lines into the replacement widget block.
- Docs, example and tests.

Remote CDN URLs, ES modules and a general module loader are out of scope.

## Acceptance checks

- [x] `<script src="_UI/lib/foo.js">` and `<link rel="stylesheet" href="_UI/lib/foo.css">` load from the vault in both inline blocks and widget `index.html`.
- [x] Assets are applied in document order: a script runs after the scripts before it and before the scripts after it. For widgets, external scripts in `index.html` run before `script.js`. CSS links, inline styles and `style.css` have a documented order.
- [x] Scripts run with the same `ui`, `root`, `host`, scoped `document` and `window` as other widget code. A library that queries the scoped document finds Shadow DOM elements.
- [x] Paths are vault-relative and normalized. Hidden folders, `..` escapes, non-`.js`/`.css` files and `http(s)://` URLs are rejected with a clear message. `_UI/lib/` is the documented convention.
- [x] Classic scripts only. `type="module"` is rejected with a clear message. When `src` is present, inline content is ignored, as a browser would.
- [x] When `allowLocalAssets` is off, a block that requests an asset shows a clear message and does not execute, rather than running half-broken.
- [x] Missing or unreadable assets fail visibly; nothing is silently skipped.
- [x] Saving an inline block with local assets as a widget preserves the tags in `index.html`, and the saved widget still loads them.
- [x] The save flow uses the inline content from `parseUiBlock`/`findInlineBlockAtLine`, not the raw block source, so `@config` lines never reach `index.html`. Local asset tags and `@config` lines are preserved independently: tags in the saved widget, config in the replacement widget block when replacement is enabled.
- [x] `@config` values are not scanned for `<script>` or `<link>`; an asset-looking string in a config value stays inert.
- [x] `ui.block.setConfig` continues to edit only config lines; it does not load, move or rewrite asset tags.
- [x] When inline blocks are disabled, no inline asset is loaded regardless of `allowLocalAssets`; when local assets are disabled, a block that requests one shows a clear message and executes nothing.
- [x] `npm test` and `npm run build` pass.
- [x] The phase's documents are current.

## Gate

Result: passed 2026-11-29.

<!-- Keep this line until every acceptance check passes; put pending checks in `## Comments`. Then replace it with `Result: passed YYYY-MM-DD`. -->

## Tasks

- [x] [Task 06: Local asset resolver and setting](tasks/02-06-asset-resolver.md)
- [x] [Task 07: Inline local assets and save round-trip](tasks/02-07-inline-assets.md) (blocked by task 06)
- [x] [Task 08: Widget local assets](tasks/02-08-widget-assets.md) (blocked by task 06)
- [x] [Task 09: Local asset docs and barcode example](tasks/02-09-docs.md) (blocked by tasks 07–08)

## Implementation notes

- Inline asset discovery must use `parseUiBlock()`/`findInlineBlockAtLine()` content, never the raw block source. `@config` is data, not HTML.
- The current `splitInlineHtml()` rejects every `src` and stylesheet link. Phase 02 changes it to allow local vault assets while still rejecting remote URLs, `type="module"` and non-`.js`/`.css` files.
- Keep local `<script src>` and `<link>` tags in the markup that `saveInlineWidget()` writes to `index.html`; resolve the same tags at render time. Do not make saving drop the declarations.
- Widget `index.html` currently drops all `<script>` tags. Phase 02 should load local `script src` tags before `script.js`, while keeping the existing rule that inline `<script>` content in `index.html` is ignored.
- Load local scripts and styles in document order with the same scoped `ui`, `root`, `host`, `document` and `window`; CSS links, inline styles and `style.css` need one documented order.
- `ui.block.setConfig()` remains config-only. It must not load assets or rewrite `src`/`href`; asset tags are HTML, not config.
- `allowLocalAssets` applies to both inline blocks and widgets. The inline `enableInline` setting still wins: disabled inline blocks execute nothing.

## Decisions

- `docs/decisions/2026-11-28-local-classic-assets-only.md`
- `docs/decisions/2026-11-28-inline-ui-blocks.md`

## Documents to check

- `README.md` — local asset support, no network use, trust warning, save-as-widget with local assets and `@config`.
- `examples/vault/_UI/README.md` — asset syntax, path rules, ordering, classic-only restriction, barcode example, and the fact that `@config` values are not asset sources.
- `examples/vault/_UI/LLM-GUIDE.md` — how to use a vendored library, what not to attempt (remote URLs, modules), and keeping asset tags out of `@config`.
- `examples/vault/Demo.md` — optional local-asset example.
- `GLOSSARY.md` — "Local asset".
- `Check with check-docs-are-current` before closing the phase.

## Out of scope

- Remote CDN scripts or stylesheets.
- ES modules, bare `import`, import maps or bundling.
- Caching, version management or integrity checks for assets.
- Shipping third-party libraries in the repository.

## Comments

- 2026-11-28 Updated after phase 01's `@config` and save-config-copy changes: asset discovery uses only the inline HTML content, save-as-widget must preserve local asset tags and copy `@config` lines independently, and `ui.block.setConfig` stays config-only.
- 2026-11-28 Tasks 06–09 implemented. `npm test` passes 59/59. Manual `Local Assets Demo.md` checks for inline assets, widget assets and save-as-widget were pending at that time; user confirmed them on 2026-11-29.
- 2026-11-29 User confirmed all local-asset checks pass. Gate passed, phase and tasks marked done, review_status set to reviewed.

