---
title: Extract the UI-block module
summary: Move block parsing, finding, replacement, insertion and config editing from core.ts into src/ui-block.ts
status: done
blocked_by: none
phase: none
review_status: reviewed
last_reviewed: 2026-11-29
---

# Extract the UI-block module

## Context from the plan

**Goal:** One owner for UI-block line and config behavior.

**Covers:** [Plan](../plan.md) desired behavior and acceptance checks.

**Current behavior:** `core.ts` mixes paths, dates, frontmatter and the block model. `findUiBlockRange()` searches Â±3 lines; `findUiBlockAtLine()` scans backward.

**Out of scope:** Inline plan, save controller, widget API types.

## What to build

- Add `src/ui-block.ts` with `ParsedUiBlock`, `parseConfig`, `parseUiBlock`, `findUiBlockAtLine`, `findInlineBlockAtLine`, `replaceUiBlock`, `widgetBlockSource`, `insertWidgetName`, `insertInlineMarker`, `updateUiConfig` and the shared range scanner.
- Use one shared closing-fence scan; keep the two opening modes (`near` for a known line, `enclosing` for a cursor) explicit.
- Keep `core.ts` for paths, dates, settings and frontmatter.
- Update imports in `renderer.ts`, `main.ts` and `_internals`.
- Behavior, error messages and CRLF/indent handling stay identical.

## Acceptance checks

- [x] `npm test` passes with only import changes.
- [x] `npm run build` passes.
- [x] The two block scanners share one opening/closing primitive.
- [x] No behavior or error-code change.
- [x] `core.ts` no longer owns block parsing/editing.

## Tests

- Existing block tests continue through `_internals`.
- Add no behavior tests unless the shared scanner changes a case; then pin it.
- `npm test` and `npm run build`.

## Documents to check

- None; internal move.

## Comments

- 2026-11-29 Moved the block model to `src/ui-block.ts`; the two opening modes share one closing-fence scan. `npm test` 60/60.
