---
title: Show block status in the header
summary: Add the local-asset badge and the error badge to the header without changing the existing error messages
status: done
blocked_by: 01-header-shell.md
phase: none
review_status: reviewed
last_reviewed: 2026-11-29
---

# Show block status in the header

## Context from the plan

**Goal:** Make the header say whether a block uses local assets and whether it failed, using words and glyphs as well as colour.

**Covers:** [plan](../plan.md): acceptance check "Inline and named widget identities are visible; local assets and errors are distinguishable by word and symbol, not colour alone", and the desired behavior for the local-asset badge and the error state. Decision: status colours come from the active Obsidian theme.

**Current behavior:** Local assets resolve silently, and failures show a plain `.janus-error` box with no block-level status. The header from task 01 shows only identity.

**Out of scope:** Actions, the more menu, the config editor, and changing the wording of existing error messages or recovery actions. Reading view and print have no header.

## What to build

- Collect the linked local asset paths from the parsed inline or widget HTML. Include only assets loaded through `script src` or stylesheet links; do not count the widget's own `style.css` or `script.js`, and do not count inline style or script content.
- Show a compact badge with a paperclip glyph and `1 asset` or `N assets` when at least one local asset is present. Put the full path list in the badge `title` and `aria-label`. Hide the badge when there are none.
- Add an error state to the header. Switch the status dot to the error colour and show a badge with a warning glyph and the word `Error`. Keep the block identity visible.
- Enter the error state when inline blocks are disabled, HTML parsing fails, asset resolution fails, widget files are missing, or widget execution throws.
- Keep the existing error box as the detail. Do not repeat the full message in the header; the badge may carry the message in its `title`.
- Do not use colour as the only signal: every state has a word and a glyph.

## Acceptance checks

- [x] A block with no linked assets has no asset badge.
- [x] A block with one linked asset shows `1 asset`; a block with two shows `2 assets`, and the paths are available by tooltip and assistive technology.
- [x] The widget's own `style.css` and `script.js` are not counted as local assets.
- [x] Every failure path listed above shows the error badge and keeps the existing error box and recovery action.
- [x] The error state is distinguishable without colour.
- [x] Reading view, PDF export and the picker are unaffected.
- [x] Existing error messages and behavior are unchanged.
- [x] `npm test` and `npm run build` pass.

## Tests

- Add Node tests for the asset collector: inline styles and scripts with `src`, a widget HTML with linked assets, duplicate paths, and no assets. Assert that only link or `src` paths are returned and order is stable.
- In Obsidian, check an inline block and a named widget with zero, one and two local assets.
- Trigger each error path: inline disabled, malformed inline HTML, missing asset, missing widget file, and a widget that throws during execution.
- Run `npm test` and `npm run build`.

## Documents to check

- `examples/vault/_UI/README.md`: document the asset badge if it is visible to widget authors.
- `DESIGN.md`: keep the status label rule (glyph plus word, theme colours).
- User-facing docs are synced in task 04.

## Comments

- 2026-11-29 Asset badge, error badge and runtime-error propagation are in place. `collectAssetPaths` is covered by a Node test. Manual asset and error-path checks in Obsidian are still pending.
- 2026-11-29 Plan closed after the user's manual review.
