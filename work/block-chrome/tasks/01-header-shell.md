---
title: Render the Live Preview header shell
summary: Add the 30px header row with block identity in Live Preview and keep it out of reading view and print
status: done
blocked_by: none
phase: none
review_status: reviewed
last_reviewed: 2026-11-29
---

# Render the Live Preview header shell

## Context from the plan

**Goal:** Give inline and named `ui` blocks a visible identity row in Live Preview without adding anything to reading view, PDF export or the picker.

**Covers:** [plan](../plan.md): acceptance checks "Only Live Preview shows the header", "Reading view and PDF export show the widget without header, save icon or edit icon", "Content starts below the header, never beneath the core `</>` button", and "The kind label (`widget` or `inline`) and the widget id or `block` are visible". Desired behavior: Live Preview only, the 30px row, and the left-side kind label column. Decisions: keep Obsidian's `</>` button, use the compact single row, the label column from [question 02](../questions/02-widget-identity.md), and support `chrome: none`.

**Current behavior:** `.janus-widget` gets 28px of top padding in Live Preview so the core `</>` button does not cover content. There is no header. Reading view has no padding and no button.

**Out of scope:** The asset badge, error badge, actions, config editor and user-facing docs. The picker and invalid-widget errors keep their current presentation and get no header. Do not hide, move or replace Obsidian's button.

## What to build

- Add a header element at the top of the rendered block, outside the widget Shadow DOM, and only when the block is rendered inside Obsidian's Live Preview view.
- Use a single 30px row. On the left: a small status dot, a kind label (`widget` or `inline`), a divider, and the widget id or `block`. Use Obsidian theme variables and the compact chrome type from `DESIGN.md`.
- Reserve the right end of the row for Obsidian's `</>` button. Janus controls must end before that area, and clicks there must still reach the core button.
- Remove the old top padding from the rendered widget in Live Preview. The header supplies the space; reading view stays flush.
- Add `chrome: none` to the block config. `chrome: auto` is the default and shows the header; `none` skips the header and leaves the widget flush, accepting that the core `</>` may overlap the top-right. Treat `chrome` as a reserved key.
- Create the header before widget loading so later tasks can attach status and actions to it. Return a handle that can be extended without recreating the row.

## Acceptance checks

- [x] Live Preview shows the header for inline and named blocks; the picker and invalid-widget errors do not get one.
- [x] Reading view and PDF export show no header, save icon or edit icon.
- [x] The header shows the kind label (`widget` or `inline`), the divider, and the widget id or `block`, with a visible status dot.
- [x] Content starts below the header, and the core `</>` button is not covered and remains clickable.
- [x] `chrome: none` skips the header and leaves the widget flush; the overlap trade-off is visible in the manual check.
- [x] The header uses theme variables, not fixed colours, and does not break at a narrow note width.
- [x] Existing rendering and config behavior is unchanged.
- [x] `npm test` and `npm run build` pass.

## Tests

- Add Node tests for the pure header decision helpers: inline shows `inline` / `block`, a named block shows `widget` / its id, `chrome: none` returns no header, and any other `chrome` value returns the header.
- In Obsidian, check an inline block and a named block in Live Preview, reading view and PDF export.
- Check `chrome: none` on both block kinds and confirm the widget starts at the top edge.
- Check a narrow note width and the dark theme.
- Run `npm test` and `npm run build`.

## Documents to check

- `DESIGN.md`: the block chrome pattern is marked planned; update the row description if the built header differs.
- `docs/decisions/2026-11-28-keep-obsidian-edit-button.md`: confirm the header still keeps the button and does not add a DOM hack.
- User-facing docs are synced in task 04.

## Comments

- 2026-11-29 Header, `chrome: none`, identity and print CSS are in place. `npm test` 65/65 and `npm run build` pass. Manual Obsidian check in Live Preview, reading view, PDF and `chrome: none` is still pending.
- 2026-11-29 Identity updated to the label column from [question 02](../questions/02-widget-identity.md): a kind label (`widget` or `inline`), divider, then the id or `block`; no colon. `blockKind` returns `inline`/`widget` and `blockLabel` returns `block` for inline blocks.
- 2026-11-29 Plan closed after the user's manual review.
