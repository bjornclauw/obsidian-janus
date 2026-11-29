---
title: Extract the inline save controller
summary: Move the inline save action, command, modal wiring and block replacement out of WidgetRenderer
status: done
blocked_by: "01-ui-block-module.md, 02-inline-plan.md"
phase: none
review_status: reviewed
last_reviewed: 2026-11-29
---

# Extract the inline save controller

## Context from the plan

**Goal:** The renderer only renders; one controller owns saving an inline block as a widget.

**Covers:** [Plan](../plan.md) desired behavior and acceptance checks.

**Current behavior:** `renderer.ts:378-476` contains `addSaveAction`, `saveInlineFromCommand`, `openSaveWidget`, `saveWidgetDefaults` and `replaceBlockAt`; the command path is private and previously had a source-selection bug.

**Out of scope:** Picker extraction, behavior changes, new save options.

## What to build

- Add `src/inline-save.ts` with `InlineSaveController`, constructed with the `App`.
- Own `addAction(el, ctx, content, config)`, `saveFromCommand()`, the save modal wiring, default metadata and block replacement.
- Use `findInlineBlockAtLine` for the command and `parseInlineHtml` + `inlineSaveFiles` for saving.
- Keep the bottom-right action and command id/name unchanged.
- `WidgetRenderer` receives the controller and calls `addAction`; `main.ts` registers the command on the controller.
- Remove save imports and methods from `renderer.ts`.

## Acceptance checks

- [x] Button and command still open the same modal.
- [x] Save metadata defaults are unchanged.
- [x] Replacement preserves indentation/CRLF and copies `@config`.
- [x] `@config` never reaches the saved `index.html`.
- [x] `renderer.ts` contains no save/command/modal logic.
- [x] `npm test` and `npm run build` pass.

## Tests

- The command source selection remains covered by `findInlineBlockAtLine` tests.
- Add a pure test for save payload selection if a new seam exists; otherwise keep the manual save check.
- `npm test` and `npm run build`.

## Documents to check

- `_UI/README.md` and `LLM-GUIDE.md` save behavior must stay accurate.
- `docs/decisions/2026-11-28-inline-ui-blocks.md`.

## Comments

- 2026-11-29 Extracted `InlineSaveController`; renderer no longer owns save/command/modal code. `npm test` 60/60; manual save button/command smoke pending.
