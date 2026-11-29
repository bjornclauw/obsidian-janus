---
title: Janus block chrome
summary: Use the compact single-row header for Janus blocks in Live Preview, with identity, status, assets and actions
status: active
review_status: not-checked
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
- Left side: status dot, `Inline` or widget id, and — when present — a local-asset badge with the count and file details.
- Right side: `Save as widget` for inline blocks; `Show widget folder` for named widgets; a more-actions menu; then Obsidian's `</>` at the far right.
- Error state replaces the normal status with an error badge and shows the error detail.
- The more-actions menu holds secondary actions; the exact set is still open.
- Existing widget and inline rendering, API, state and error behavior stay unchanged.

## Acceptance checks

- [ ] Only Live Preview shows the header.
- [ ] Reading view and PDF export show the widget without header, save icon or edit icon.
- [ ] Content starts below the header, never beneath the core `</>` button.
- [ ] Inline and named widget identities are visible; local assets and errors are distinguishable by word and symbol, not colour alone.
- [ ] `Save as widget` is available for inline blocks; `Show widget folder` is available only for named widgets.
- [ ] The more-actions menu and `</>` remain keyboard reachable.
- [ ] Existing rendering, config, save and asset behavior is unchanged.

## Testing notes

- Manual Obsidian check in Live Preview, reading view and PDF export.
- Test inline and named blocks with local assets, no assets, and an error.
- Check keyboard focus and the more-actions menu.
- `npm test` and `npm run build`.

## Implementation notes

- Reuse the selected sketch `sketches/01-header-compact.html` for structure and states.
- Build the header outside the Shadow DOM so it can sit beside Obsidian's core button.
- Keep the save action controller independent of the renderer.
- Hide the header in reading/print with CSS; no DOM hiding of Obsidian's button.
- Do not add a toolbar to full-bleed widgets until the `chrome: none` behavior is decided.

## Open decisions

- Which secondary actions belong in the more-actions menu: copy source, edit config, copy widget id, open widget file.
- Whether a `chrome: none` option is needed for full-bleed widgets.

## Documents to check

- `README.md` and `examples/vault/_UI/README.md`: describe the header and its actions if user-facing.
- `LLM-GUIDE.md`: only if authors need to know about the header.
- `DESIGN.md`: the header pattern is recorded there; update it if the built header differs from the 30px row with identity left and actions right.
- `docs/decisions/`: no decision note yet; the header is still a UI choice under review.

## Out of scope

- Hiding or replacing Obsidian's `</>` button.
- Changing widget or inline rendering, config editing or save behavior.
- Reading-view or PDF chrome.
