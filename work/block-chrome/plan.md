---
title: Janus block chrome
summary: Use the compact single-row header for Janus blocks in Live Preview, with a kind label column, status, assets and actions
status: done
review_status: reviewed
last_reviewed: 2026-11-29
---

# Janus block chrome

## Goal

Give each Janus `ui` block a compact Live Preview header that shows what the block is, whether it has a problem, which local assets it uses, and the actions that apply to it. The header must not appear in reading view or PDF export.

## Current behavior

- Obsidian's `</>` edit button sits at the top-right of every rendered code block.
- Janus reserves a blank top-right safe area so the button does not cover content.
- `Save as widget` is a bottom-right overlay on inline blocks.
- There is no visible block identity, error badge, local-asset indicator or widget-file action.

## Desired behavior

Use the **compact single-row header** chosen in [question 01](questions/01-header.md):

- Live Preview only; no header in reading view or PDF export.
- 30px row above the widget content, so content is never beneath the core `</>` button.
- The whole header fades in with Obsidian's `</>` on block hover. It stays visible on keyboard focus and while the more menu is open, and is always visible on touch.
- Left side: status dot, a label column with the block kind (`widget` or `inline`), a divider, then the widget id or `block`, and — when present — a local-asset badge with the count and file details. The label column is the identity treatment chosen in [question 02](questions/02-widget-identity.md); it has no colon. Named blocks read `widget | section-header`; inline blocks read `inline | block`.
- Right side: `Save as widget` for inline blocks; `Show widget folder` for named widgets; a more-actions menu; then Obsidian's `</>` at the far right.
- Error state replaces the normal status with an error badge and shows the error detail.
- The more-actions menu holds the secondary actions recorded under [Decisions](#decisions).
- Existing widget and inline rendering, API, state and error behavior stay unchanged.

## Tasks

- [x] [Task 01: Render the Live Preview header shell](tasks/01-header-shell.md)
- [x] [Task 02: Show block status in the header](tasks/02-header-status.md)
- [x] [Task 03: Move block actions into the header](tasks/03-header-actions.md)
- [x] [Task 04: Verify the block header end to end](tasks/04-verify-header.md)

The label-column identity from [question 02](questions/02-widget-identity.md) is built under task 01; task 04 verifies it.

## Acceptance checks

- [x] Only Live Preview shows the header.
- [x] Reading view and PDF export show the widget without header, save icon or edit icon.
- [x] Content starts below the header, never beneath the core `</>` button.
- [x] The whole header fades in with the core `</>` and remains reachable by keyboard.
- [x] The kind label (`widget` or `inline`) and the widget id or `block` are visible; local assets and errors are distinguishable by word and symbol, not colour alone.
- [x] `Save as widget` is available for inline blocks; `Show widget folder` is available only for named widgets.
- [x] The more-actions menu and `</>` remain keyboard reachable.
- [x] Existing rendering, config, save and asset behavior is unchanged.

## Testing notes

- Manual Obsidian check in Live Preview, reading view and PDF export.
- Test inline and named blocks with local assets, no assets, and an error.
- Check keyboard focus and the more-actions menu.
- `npm test` and `npm run build`.

## Implementation notes

- Reuse the selected sketches `sketches/01-header-compact.html` for the header structure and `sketches/02-widget-identity-columns.html` for the identity treatment.
- Build the header outside the Shadow DOM so it can sit beside Obsidian's core button.
- Keep the save action controller independent of the renderer.
- Hide the header in reading/print with CSS; no DOM hiding of Obsidian's button.
- `chrome: none` is the escape hatch for full-bleed widgets: the widget starts at the top edge and the core `</>` may overlap the top-right.

## Decisions

- `chrome: none` is part of v1. `chrome: auto` is the default; `none` skips the header and leaves the widget flush.
- The more-actions menu holds `Copy source` for every block, `Copy widget id` for named widgets, and `Edit config` for named widgets and inline blocks with an `@config` section.
- `Show widget folder` uses the file explorer view's `revealInFolder` with a Notice fallback when no file explorer leaf is available. No DOM changes and no hiding of the core button.

## Documents to check

- `README.md` and `examples/vault/_UI/README.md`: describe the header and its actions if user-facing.
- `LLM-GUIDE.md`: only if authors need to know about the header.
- `DESIGN.md`: updated to the `widget`/`inline` label column and the built header.
- `docs/decisions/2026-11-28-keep-obsidian-edit-button.md`: updated to describe the header and the reserved space; no separate decision note is needed.

## Out of scope

- Hiding or replacing Obsidian's `</>` button.
- Changing the underlying widget or inline rendering pipeline, the config file format, or the save and replace behavior. The header adds UI around the existing paths.
- Reading-view or PDF chrome.

## Comments

- 2026-11-29 Closed by the user. `npm test` 66/66 and `npm run build` pass; the latest build is published to `werk-vault`.
