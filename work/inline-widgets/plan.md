---
title: Inline UI blocks
summary: Render HTML/CSS/JS directly in ui code blocks, save them as widgets, and load vault-local classic assets
status: done
review_status: reviewed
last_reviewed: 2026-11-29
---

# Inline UI blocks

## Goal

Let agents and users write HTML, CSS and JavaScript directly in a `ui` code block, with the same Shadow DOM isolation and `ui` API as a named widget. An inline block can be saved as a reusable widget. A second phase lets inline blocks and widgets load shared classic `.js` and `.css` files from the vault.

Existing widget blocks, the picker, the widget API and the trust model stay unchanged.

## Current behavior

- A `ui` code block's first line is a widget id; the remaining `key: value` lines become `ui.context.config`. An empty block shows the picker.
- The renderer loads `_UI/widgets/<id>/index.html`, `style.css` and `script.js`, mounts the `<body>` in a Shadow DOM, injects the CSS, and runs the script with `ui`, `root`, `host` and scoped `document`/`window`.
- There is no inline mode. A block that starts with HTML fails the widget-id check.
- Shared libraries are not supported: each widget carries its own code, and a widget cannot load a common `.js` or `.css` file.
- In Live Preview, Obsidian adds its own `</>` edit button to every rendered code block. It is not hidden or offset today.

## Desired behavior

- **Detection:** an empty/whitespace block still shows the picker. A block whose first line is `@inline` (case-insensitive) is inline; the marker line is removed. Everything else is a widget: first line is the widget id, remaining lines are `key: value` config. If the first line is not a valid widget id, the block shows a visible error with an "Add `@inline`" action that inserts the marker and re-renders. There is no content sniffing: HTML without `@inline` is an error, not an inline block.
- **Inline content:** one HTML document or fragment with embedded `<style>` and `<script>` blocks. CSS and scripts are extracted and run through the same mount pipeline as widgets. Classic scripts only; no `src` or `link` until phase 02. An optional trailing `@config` section provides `ui.context.config`, and `ui.block.setConfig` can rewrite those lines.
- **API:** inline blocks get the same `ui` object and full privileges. `ui.context.widget` is `"inline"` and `ui.context.config` is an empty object. `ui.frontmatter.*` defaults to the note containing the block, exactly as for widgets.
- **Enablement:** inline blocks are on by default, with a setting to turn them off. When off, the block renders a short disabled message and executes nothing.
- **Save as widget:** an inline block can be saved as a normal three-file widget. The action is a hover-only button at the bottom-right of the block plus a command for the block under the cursor. A modal asks for id, title, description and icon, and can replace the code block with the new widget name.
- **Edit button:** Obsidian's `</>` button is kept. Live Preview reserves a small top-right safe area so the button does not cover rendered content, for both inline blocks and named widgets. No DOM or internal-CSS hacks.
- **Phase 02 assets:** inline blocks and widgets can load vault-local classic `.js` and `.css` files with `script src` and `link rel="stylesheet"`. On by default, with an opt-out setting. No remote URLs and no ES modules. Asset discovery uses only the inline HTML content, never the trailing `@config`; save-as-widget preserves local asset tags and copies `@config` lines independently.

## Phases

- [x] [Phase 01: Inline blocks and save as widget](phase-01-inline-blocks.md)
- [x] [Phase 02: Local classic assets](phase-02-local-assets.md) (starts after phase 01 passes its gate)

## Tasks

Tasks live in each phase file and are created with `split-into-tasks`.

## Acceptance checks

- [x] Both phase gates pass.
- [x] Existing widget blocks, widget config, the picker and the widget `ui` API behave as before, apart from the reserved edit-button space.
- [x] `npm test` and `npm run build` pass.
- [x] The widget and inline docs describe the shipped behavior.

## Testing notes

- Pure helpers in `core.ts` (`parseUiBlock`, `findInlineBlockAtLine`, `replaceUiBlock`, `insertInlineMarker`, `updateUiConfig`, `widgetBlockSource`, slug/unique-id helpers) get Node tests in `test/main.test.js`.
- Save and asset loading are tested through `JanusApi` with the existing `FakeVault`; keep the stub approach from `test/api.test.js`.
- Phase 02 must test that `@config` values are not treated as asset declarations and that save content excludes `@config` while preserving local asset tags.
- HTML splitting and Shadow DOM rendering need a real DOM. Do not add a DOM test dependency; verify those paths manually in Obsidian and keep the pure parts covered.
- Preserve the existing CRLF and indentation tests when replacing a block.

## Implementation notes

- `src/core.ts`: add a discriminated `parseUiBlock()` result (picker, widget, inline), a `replaceUiBlock()` helper for non-empty blocks, an `insertInlineMarker()` helper, and widget-id slug/unique helpers. Keep `insertWidgetName()` for the picker.
- `src/renderer.ts`: extract a shared mount function used by widget and inline paths (host, Shadow DOM, CSS, markup, script runner, unload cleanup). Add inline parsing, the error card with the "Add `@inline`" action, the save action, and the safe-area class.
- `src/api.ts`: no widget-facing API change. Asset reading in phase 02 belongs in a small helper used by the renderer, not in `createWidgetApi`.
- `src/settings.ts` / `src/types.ts` / `src/core.ts`: `enableInline` (phase 01) and `allowLocalAssets` (phase 02), both default `true`.
- `src/main.ts`: keep wiring only; register the new save command there or in a small command module.
- Save modal in its own module; use Obsidian `Modal`/`Setting`/`Notice`, not raw DOM construction from strings.
- New command id should follow the official guideline and not repeat the plugin id (for example `save-inline-widget`).

## Decisions

- `docs/decisions/2026-11-28-inline-ui-blocks.md`
- `docs/decisions/2026-11-28-keep-obsidian-edit-button.md`
- `docs/decisions/2026-11-28-local-classic-assets-only.md`

## Documents to check

- `README.md`, `examples/vault/_UI/README.md`, `examples/vault/_UI/LLM-GUIDE.md` — syntax, API, save flow, trust model.
- `examples/vault/Demo.md` — add a short inline example.
- `GLOSSARY.md` — "Inline block" and "Local asset".
- `Check with check-docs-are-current` before closing each phase.

## Out of scope

- Remote CDN scripts or stylesheets.
- ES modules, bare `import`, or bundling assets inside Janus.
- Inline config formats other than the trailing `@config` section.
- Extracting a saved widget back into an inline block.
- Caching or version management for local assets.
- Shipping third-party libraries in the plugin or repository.

## Comments

- 2026-11-29 Both phases complete. `npm test` 59/59 (build and typecheck included); user confirmed the inline/head/widget local-asset checks and save-as-widget behavior. Phase 02 gate passed, plan closed.

