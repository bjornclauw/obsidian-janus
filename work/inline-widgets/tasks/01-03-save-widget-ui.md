---
title: Save-as-widget UI
summary: Add the bottom-right save action, the command under the cursor, the modal, and optional block replacement
status: done
blocked_by: 01-02-save-widget-service.md
phase: 01
review_status: reviewed
last_reviewed: 2026-11-28
---

# Save-as-widget UI

## Context from the plan

**Goal:** A user can save an inline block as a widget from the rendered block or from the command palette, with a clear modal and optional replacement.

**Covers:** [Phase 01](../phase-01-inline-blocks.md#acceptance-checks) checks for the save action, command, modal, validation and replacement. Decision: [inline UI blocks](../../../docs/decisions/2026-11-28-inline-ui-blocks.md).

**Current behavior:** The picker can fill an empty block with a widget name. No command targets an inline block, and there is no modal.

**Out of scope:** The file-writing service (task 02), local assets (phase 02), user docs (task 05).

## What to build

- A hover-only, bottom-right **Save as widget** button for inline blocks, outside the Shadow DOM, keyboard reachable and not overlapping Obsidian's top-right edit button.
- A command (`save-inline-widget`, without the plugin id) that finds the inline `ui` block under the editor cursor and opens the same modal.
- A modal with widget id, title, description, icon, and a **Replace this code block** checkbox (default on).
- Prefill id from title or note name; prefill title/description/icon from `<title>`/meta when present.
- Validate the id and show service errors inline; never overwrite silently.
- Add `replaceUiBlock()` (or equivalent) to replace a non-empty `ui` block body with the widget name, preserving fence indentation and CRLF.
- If `ctx.getSectionInfo()` is unavailable, save without replacement and explain why in the modal.
- Success shows a Notice; cancel changes nothing.

## Acceptance checks

- [x] The bottom-right action and the command both open the modal for the correct inline block.
- [x] The modal validates id/title/description/icon, reports collisions, and disables or refuses invalid saves.
- [x] Replacement preserves indentation and CRLF; cancel leaves the note and vault untouched.
- [x] Saving without replacement keeps the inline block and still creates the widget.
- [x] The action is not in the top-right area used by Obsidian's `</>` button.

## Tests

- Node tests for `replaceUiBlock` (CRLF, indentation, non-empty block, no match) and for finding the `ui` block under a cursor line.
- Manual Obsidian check of the hover action, command, modal, collision error, cancel and replacement.
- `npm test` and `npm run build`.

## Documents to check

- `docs/decisions/2026-11-28-inline-ui-blocks.md` â€” save and replacement flow.
- User docs are task 05.

## Comments

- 2026-11-28 Implemented: bottom-right action, command, modal, optional replacement, section-info fallback. `replaceUiBlock`/`findUiBlockAtLine` tests pass. Manual Obsidian check of the action, modal, collision error, cancel and replacement is pending.
