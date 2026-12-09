---
type: design
status: active
updated: 2026-12-09
---

# Design language

Janus renders user-authored widgets and its own editing chrome inside Obsidian notes, so it must look like Obsidian in light and dark themes and disappear from the printed page.

## Principles

1. Content first: the widget is the document. Janus chrome is editing furniture and never appears in reading view or PDF export.
2. Borrow, do not brand: use Obsidian's theme variables and native controls. Janus has no palette, font or icon set of its own.
3. One accent: the theme accent marks focus and the single primary action. Everything else is text, surface and border.
4. Status is never colour alone: every error, warning or success carries a word, and a glyph where there is room.
5. Quiet until needed: the block header fades in with the block's `</>` on hover, showing identity, status and actions together; keep it visible on keyboard focus and touch.
6. Work at any width: widgets fill the note column, reflow at their own breakpoint (commonly 420–520px), and never use `position: fixed`.

## Platform and density

| Item | Choice |
| --- | --- |
| Platform | Obsidian plugin, desktop and mobile; rendered inline in notes, each widget in its own Shadow DOM |
| Sizes supported | Note column, about 320px up to a full window; widgets reflow at 420–520px |
| Density | Compact: 30px chrome row, 4–16px spacing, .55–1rem for labels and body, display numbers up to 2.5rem |
| Themes | Light and dark through Obsidian theme variables; no plugin-level colour overrides |

## Colour

All colour comes from Obsidian's theme variables. Values below are variable references, not fixed hex codes, so the active theme decides the actual colour.

| Token | Value | Use |
| --- | --- | --- |
| text-normal | `var(--text-normal)` | Body text and widget content |
| text-muted | `var(--text-muted)` | Labels, hints, secondary text |
| text-faint | `var(--text-faint)` | Lowest-priority meta only, never essential text |
| text-accent | `var(--text-accent)` | Emphasis and links that are not actions |
| interactive-accent | `var(--interactive-accent)` | Primary buttons, focus ring, selected state |
| text-on-accent | `var(--text-on-accent)` | Text and icons on an accent surface |
| background-primary | `var(--background-primary)` | Widget and panel surfaces |
| background-secondary | `var(--background-secondary)` | Picker frame, inset panels, quiet buttons |
| background-modifier-border | `var(--background-modifier-border)` | Borders and dividers |
| background-modifier-hover | `var(--background-modifier-hover)` | Hover fill, icon tiles |
| background-modifier-error | `var(--background-modifier-error)` | Error border and background |
| text-error | `var(--text-error)` | Error text |
| color-green / color-red / color-orange | `var(--color-green)` etc. | Widget-level success, danger and warning |

Rules: no hex literals in `styles.css` or widget CSS. One accent per view. Status colour always comes with a word, and the word must make sense without the colour. Do not lower text contrast with opacity below .65.

## Type

| Role | Size and weight | Use |
| --- | --- | --- |
| Chrome label | .72rem / 600 | The `widget`, `inline` or `openui` label column |
| Chrome identity | .78rem / 500 | Widget id or `block` |
| Chrome meta | .72rem / 400 | Counts, asset names, hints |
| Widget title | .95–1rem / 700 | Widget heading |
| Widget body | .8–.88rem / 400 | Widget content |
| Widget label | .55–.7rem / 600–700, letter-spacing .06–.13em, uppercase | Eyebrow labels and small column heads |
| Path and code | .68–.72rem / 400 mono | File paths, widget ids, config keys |

Fonts: `var(--font-interface)` for Janus chrome, `var(--font-text)` for widget content, `var(--font-monospace)` for paths, ids and code. Never load a web font.

All sizes are in `rem`, so they follow Obsidian's font-size setting. The smallest label in the examples is .55rem; do not go below it.

## Spacing and shape

| Token | Value | Use |
| --- | --- | --- |
| space-1 | 4px | Gaps inside a control |
| space-2 | 6px | Icon-button gaps |
| space-3 | 8px | Grid and form gaps |
| space-4 | 10px | Control padding |
| space-5 | 12px | Widget section gaps |
| space-6 | 14–16px | Panel padding |
| radius-s | `var(--radius-s)` | Inline buttons and inputs |
| radius-m | 8px | Cards, picker cards, error boxes |
| radius-l | 10–14px | Picker frame and large widget panels |

Use Obsidian's `--size-4-*` variables where one fits. The pixel values above are limits, not a second scale. A nested radius is never larger than its parent.

## Layout patterns

- **Block chrome**: a 30px header above each inline block or widget in Live Preview only. A kind label (`widget`, `inline` or `openui`) with a divider, then the widget id or `block`, and the status dot and badges on the left; save or folder action, more menu, then Obsidian's `</>` at the far right. The whole row fades in with the block hover, stays visible on keyboard focus and while the menu is open, and is always visible on touch. The right end is reserved for the core button, so no Janus control sits under it. Hidden in reading view and PDF export. `chrome: none` skips it for full-bleed widgets. See `work/block-chrome/plan.md`.
- **Picker**: card grid with `repeat(auto-fill, minmax(min(220px, 1fr), 1fr))` and an 8px gap. Each card is at least 52px tall with a 28px icon tile and a two-line title/description.
- **Widget shell**: width 100%, a max-width where the content reads better (for example 640px), 12–16px padding, and a 1px border with 8–12px radius only when the widget is a panel rather than page content.
- **Loading shell**: a static skeleton (title, wide and medium bars) at the widget's final height. Janus measures the mounted widget and reuses the last height for the next shell; `min-height` in the block config is an optional override. No animation or delay timer; hidden in print. Replaced when the widget mounts. A widget's own `janus.block.setConfig` write keeps the widget mounted, so it shows no shell; when Obsidian removes the old block first, the note can still show the layout gap until the new block renders.
- **Forms**: label above the control, controls full width, one action row, and a status message next to the actions.

## Components

- **Buttons**: one primary per view (accent fill, `--text-on-accent`); secondary is quiet (transparent or secondary background, border, muted text); destructive only for delete or trash, and always confirmed.
- **Icon buttons**: use Obsidian's `clickable-icon` class; it supplies the 4px × 6px padding, 18px icon, `--radius-s` corners and hover fill. Do not add a fixed size or background. They always have `title` and `aria-label`.
- **Icons**: use Obsidian's built-in Lucide set through `setIcon`; do not ship custom SVG paths.
- **Status label**: glyph plus word on a tinted background. Error uses `--background-modifier-error` and `--text-error`.
- **Error box**: border plus `--text-error`, names the failing file or setting and the next step, and keeps stack traces out of the note. OpenUI validation errors use a compact summary with expandable details: a head row with the error count, the first error's component/statement/path, the parser's own problem text (paths humanised, wording unchanged), its signature/available-components hint, the remaining errors behind a “Show the other N errors” disclosure, and Copy details/docs actions. With more than one error, the first is numbered 1 in the body and the disclosure continues at 2. The card itself is neutral; only the outlined red count pill and the block-header badge carry red. Raw agent-facing messages stay behind a detail, never in the note body.
- **Hover affordances**: picker cards and other secondary details may reveal on hover or `:focus-within`, and stay available under `@media (hover: none)`.
- **Print**: widget content prints, controls do not. Buttons, toolbars and action rows sit in `.janus-no-print`, which Janus hides in print and PDF export; the block header and the empty-block picker never print. Never hide content the reader needs behind hover or a control.
- **Header actions**: `clickable-icon` buttons inside the fading header; the whole header fades in with the block's `</>` on hover, stays visible while focused or while the menu is open, and is always visible on touch. The actions sit before the reserved `</>` area. Use `--text-muted` at full icon opacity so they match the `</>` in light and dark themes.
- **Menu**: Obsidian's `Menu`, anchored below the more button, with one icon and a verb per item.
- **Config editor**: a modal with editable values, read-only and non-removable existing keys, and an add control. New keys are validated and can be removed before saving; renaming or removing an existing key is done in the block source. When the block has no config lines, the modal says so and notes that widget-owned state is not shown. Invalid or duplicate new keys show an inline error and keep the modal open.
- **Empty state**: one or two sentences saying what is missing and what to do; the picker empty state names the configured widgets folder.

## Content

- Buttons are verbs that say what happens: "Save as widget", "Show folder", "Reload note".
- Use the glossary terms: widget, inline block, OpenUI block, local asset, picker, `janus` code block.
- Errors say what failed and what to do. A code such as `ASSET_NOT_FOUND` may follow that sentence, never replace it.
- Sentence case for labels; uppercase only for small-caps eyebrow labels.
- Never show internal status names or state enum values to the user.

## Accessibility

- Everything is reachable by keyboard with a visible focus ring: 2px accent, 1–2px offset.
- Meaning is never carried by colour alone.
- Icon-only controls have `title` and `aria-label`; targets are at least 24px, and touch layouts enlarge them.
- Motion is limited to 120–150ms opacity or colour transitions and respects `prefers-reduced-motion`.
- Layout must not clip when the user increases Obsidian's font size or zooms to 200%.

## Where this lives in code

| Concern | Location | How to apply |
| --- | --- | --- |
| Theme tokens | Active Obsidian theme | Reference `var(--...)`; there is no Janus token file |
| Plugin chrome | `styles.css` | Picker, error box, block header, action icons and config modal |
| Block header and actions | `src/block-chrome.ts`, `src/block-actions.ts`, `src/config-editor.ts` | Build the header outside the Shadow DOM; add controls through the action controller |
| Block header structure and states | `work/block-chrome/sketches/01-header-compact.html` | Reference for spacing and states, not for colours |
| Widget examples | https://github.com/bjornclauw/janus-catalog/tree/main/widgets | Copy the pattern, not the fixed sizes |
| Widget authoring rules | https://github.com/bjornclauw/janus-catalog/blob/main/docs/widget-api.md ("Styling and DOM") | User-facing version of these rules |
| Shadow DOM boundary | `src/renderer.ts` | CSS is scoped per widget; `:root` does not apply, `html`, `body` and `:host` do |

## Decisions

- Keep Obsidian's `</>` button and reserve its space in the Live Preview header: `docs/decisions/2026-11-28-keep-obsidian-edit-button.md`.
- Borrow Obsidian's theme instead of a Janus palette: `docs/decisions/2026-11-29-borrow-obsidian-theme.md`.
- Hide the vault folder in the File explorer with an opt-in, scoped rule: `docs/decisions/2026-11-29-hide-vault-folder.md`.
- Keep controls out of print with the opt-in `.janus-no-print` class: `docs/decisions/2026-11-30-print-safe-controls.md`.
- Keep block config author-controlled by default; use `janus.block.setConfig` sparingly for a small durable choice that belongs there. The config editor and other edits follow Obsidian's normal render lifecycle: `docs/decisions/2026-11-30-static-block-config-and-normal-render-lifecycle.md`.
- Keep a widget mounted across its own `janus.block.setConfig` write, updating config in place without re-running `script.js`: `docs/decisions/2026-12-02-keep-widget-mounted-after-its-own-write.md`.
- Reuse the measured widget height for the loading shell; `min-height` is only an override: `docs/decisions/2026-11-30-measured-widget-height.md`.
- Inline and OpenUI blocks can be saved as widgets from the block header: `docs/decisions/2026-11-28-inline-ui-blocks.md`, `docs/decisions/2026-12-08-openui-widgets.md`.
- Detect the block type from its first line; markers are optional: `docs/decisions/2026-12-08-autodetect-block-type.md`.
- Rename the widget API and block fence to `janus`, with no `ui` alias: `docs/decisions/2026-12-01-rename-ui-to-janus.md`.
- Float standard roles (`menu`, `dialog`, `alertdialog`) and leave `popover` and native `<dialog>` to the browser: `docs/decisions/2026-12-01-floating-layer-model.md`.
- Encode multiline or whitespace-sensitive config values as `@json "..."`, decoded on read: `docs/decisions/2026-12-02-config-value-encoding.md`.

## Not decided yet

- Whether the picker gets a search field once the widget count grows.
- Whether chart-like widgets may use fixed data-series colours instead of theme colours.
