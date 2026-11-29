---
title: Give the inline plan one representation
summary: Replace render/save duplicate fields with a plan and pure inlineSaveFiles/render derivation
status: done
blocked_by: none
phase: none
review_status: reviewed
last_reviewed: 2026-11-29
---

# Give the inline plan one representation

## Context from the plan

**Goal:** One inline representation for rendering and saving, with pure derivation.

**Covers:** [Plan](../plan.md) desired behavior and acceptance checks.

**Current behavior:** `ParsedInlineHtml` has `markup`, `saveMarkup`, `css`, `js`, `styles` and `scripts`; save uses the first four, render uses the rest.

**Out of scope:** Save controller, UI-block module, widget API types.

## What to build

- Change `parseInlineHtml()` to return `renderMarkup`, `saveMarkup`, `styles` and `scripts`.
- Add pure `inlineSaveFiles(plan)` returning `{ markup, css, js }`; use it in the save dialog.
- Update `resolveInlineAssets`/`resolveWidgetAssets` to use the plan.
- Preserve the head-asset save behavior and classic-script ordering.
- No DOM parsing behavior change.

## Acceptance checks

- [x] Inline rendering uses `renderMarkup`, `styles` and `scripts`.
- [x] Saving uses `inlineSaveFiles(plan)`.
- [x] Head and body local asset tags are preserved in the saved markup.
- [x] `@config` stays outside the plan.
- [x] `npm test` and `npm run build` pass.

## Tests

- Add a pure test for `inlineSaveFiles` with a fixture plan containing inline CSS/JS and a save markup with head assets.
- Existing asset resolver tests remain.
- `npm test` and `npm run build`.

## Documents to check

- None; internal representation.

## Comments

- 2026-11-29 `parseInlineHtml()` now returns `renderMarkup`/`saveMarkup`/`styles`/`scripts`; `inlineSaveFiles()` is pure and tested. `npm test` 60/60.
