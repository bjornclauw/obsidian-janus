---
title: Move block actions into the header
summary: Add save-as-widget, show-widget-folder, copy actions and the config editor to the header and its menu
status: done
blocked_by: 01-header-shell.md
phase: none
review_status: reviewed
last_reviewed: 2026-11-29
---

# Move block actions into the header

## Context from the plan

**Goal:** Put the block's own actions next to its identity, leave Obsidian's `</>` in place, and remove the old bottom-right overlay.

**Covers:** [plan](../plan.md): acceptance checks "`Save as widget` is available for inline blocks; `Show widget folder` is available only for named widgets" and "The more-actions menu and `</>` remain keyboard reachable", plus the actions in the desired behavior. Decisions: copy source, copy widget id and edit config are the menu actions; the folder action uses the file explorer view with a Notice fallback.

**Current behavior:** Inline blocks show a bottom-right `Save as widget` button on hover. Named widgets have no file action. There is no block menu and no config editor. The command palette save path already exists.

**Out of scope:** Changing the save modal, how widgets are written, the config file format, or the core `</>` button. Reading view and print have no header or actions.

## What to build

- Inline blocks: move `Save as widget` into the header as an icon button with a visible label for assistive technology. It opens the existing save modal and keeps the replace-block option. Remove the bottom-right overlay and its CSS. With `chrome: none`, the icon is absent but the command palette path still works.
- Named widgets: add a folder icon that reveals the widget folder in the file explorer. Use the file explorer view's `revealInFolder` through a minimal typed interface. When no file explorer leaf is available, show a Notice that asks the user to open the File explorer. If the widget folder is missing, report that clearly instead of failing silently.
- Add a more-actions button that opens an Obsidian `Menu` with:
  - `Copy source` for every block.
  - `Copy widget id` for named widgets.
  - `Edit config` for named widgets and inline blocks that have an `@config` section.
- Copy actions write to the clipboard, confirm with a short Notice, and handle a clipboard failure with a clear message.
- Config editor: open a modal that lists the current `key: value` entries as editable rows with add and remove controls. Validate keys against the widget-config key rule and reject duplicates. On save, send one patch to the existing block-config setter, close the modal, and let the note re-render. An unchanged config closes without writing.
- Keep every control a real button with `title` and `aria-label`, visible focus, and a keyboard-reachable menu. Escape closes the menu. The reserved area over Obsidian's `</>` must not swallow its clicks.

## Acceptance checks

- [x] The save icon appears for inline blocks only, opens the existing modal, and the old bottom-right button is gone.
- [x] `chrome: none` inline blocks have no save icon, and the command palette save path still works.
- [x] The folder icon appears for named widgets only and reveals the widget folder in the file explorer; the fallback Notice appears when no explorer is available.
- [x] A missing widget folder produces a clear message, not a silent failure.
- [x] `Copy source` works for inline and named blocks; `Copy widget id` appears only for named blocks.
- [x] `Edit config` appears for named widgets and inline blocks with `@config`, and not for inline blocks without it.
- [x] Adding, changing and deleting config entries persists and re-renders the block; duplicate or invalid keys are blocked; an unchanged config writes nothing.
- [x] The menu and all header buttons are keyboard reachable, show focus, and close with Escape.
- [x] The core `</>` button is still clickable and is not covered by a Janus control.
- [x] Existing save, config, asset and rendering behavior is unchanged.
- [x] `npm test` and `npm run build` pass.

## Tests

- Add Node tests for the pure config helpers: added, changed, removed and unchanged entries; boolean and number values compared through their string form; duplicate and invalid key rejection.
- Add Node tests for the inline `@config` detector: inline with and without the section, a named widget, and a case-insensitive marker.
- In Obsidian, check the save flow, the folder action with the explorer open and closed, both copy actions, and add/change/delete config entries.
- Check the menu and header buttons with the keyboard only, including Escape.
- Run `npm test` and `npm run build`.

## Documents to check

- `README.md`: describe the block actions if they are user-facing.
- `examples/vault/_UI/README.md`: describe the save, folder, copy and config actions next to the header section.
- `LLM-GUIDE.md`: add the config editor and `chrome: none` only if authors need them.
- `DESIGN.md`: keep the icon-button, menu and focus rules.
- User-facing docs are synced in task 04.

## Comments

- 2026-11-29 Header actions, copy commands, folder reveal, config editor and the removed overlay are in place. `diffConfig` and `hasInlineConfig` are covered by Node tests; `npm test` 65/65. Manual checks for the save modal, folder reveal, clipboard and keyboard menu are still pending.
- 2026-11-29 After the first manual check: the action buttons now use Obsidian's `clickable-icon` class, so they match the `</>` button instead of getting the default button fill. The header reserves 34px at the right, which clears the 30px-wide `</>` button plus its 4px inset with no gap between the button boxes. The whole header now fades in with the `</>` on block hover, stays visible on `:focus-within` and while the menu is open, and is always visible on touch. The icon colour and opacity are pinned to `var(--text-muted)` and `1`, matching the `</>` in light and dark themes.
- 2026-11-29 Removed the duplicate tooltip: the header buttons and badges keep `aria-label` but no `title`, so Obsidian's tooltip is the only one shown.
- 2026-11-29 Config editor follow-up: existing keys are read-only and cannot be removed, so rename and delete are both source edits; values stay editable, and newly added fields can be removed before saving. This keeps the widget contract intact. When the block has no config lines, the modal now says so and notes that widget-owned state is not shown.
- 2026-11-29 Plan closed after the user's manual review.
