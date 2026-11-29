---
title: Save-as-widget service
summary: Split an inline block into index.html, style.css and script.js, validate the id and write the widget folder
status: done
blocked_by: 01-01-inline-mode.md
phase: 01
review_status: reviewed
last_reviewed: 2026-11-28
---

# Save-as-widget service

## Context from the plan

**Goal:** A tested service turns an inline block into a valid three-file widget under `_UI/widgets/<id>/`, ready for the save UI.

**Covers:** [Phase 01](../phase-01-inline-blocks.md#acceptance-checks) checks for saving files and the picker seeing the new widget. Decision: [inline UI blocks](../../../docs/decisions/2026-11-28-inline-ui-blocks.md).

**Current behavior:** Widgets are read from `_UI/widgets/<id>/`; nothing writes them from a note. `ID_RE`, `safePath` and the vault helpers already exist.

**Out of scope:** The hover button, command, modal and block replacement (task 03). Local assets (phase 02).

## What to build

- Split inline content into `index.html`, `style.css`, `script.js`:
  - markup in `index.html` with `<title>`, `<meta name="description">` and `<meta name="icon">` from the save metadata;
  - all `<style>` content in `style.css`;
  - all `<script>` content in `script.js`, in document order;
  - remove style/script tags from the markup.
- Generate a valid widget id from the title or note name; validate with `ID_RE`; produce a unique id when the folder exists.
- Write the three files through the vault API, create `_UI/widgets/<id>/`, and return `{ id, path }`.
- Refuse invalid ids and existing folders; do not overwrite silently.
- Keep this service independent of the modal so it can be tested with `FakeVault`.

## Acceptance checks

- [x] A saved inline block produces three files with the expected markup, CSS and JS.
- [x] The picker lists the new widget after saving; its metadata comes from the modal values.
- [x] Invalid ids and existing folders return a clear error and write nothing.
- [x] A generated unique id is stable and valid.
- [x] No UI is added in this task.

## Tests

- Node tests for id generation/validation and unique-id selection.
- Node tests for writing the three files with `FakeVault`, including the existing-folder refusal.
- Manual check of the split with a real Obsidian `DOMParser` result (one inline block with styles and multiple scripts).
- `npm test` and `npm run build`.

## Documents to check

- `docs/decisions/2026-11-28-inline-ui-blocks.md` â€” file split and replacement behavior.
- User docs are task 05.

## Comments

- 2026-11-28 Implemented in `src/save-widget.ts`; id/unique-id/write tests pass (50/50). No UI in this task.
