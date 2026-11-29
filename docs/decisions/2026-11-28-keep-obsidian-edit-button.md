---
title: Keep Obsidian's edit-block button
summary: Do not hide or replace the </> button; the Live Preview header reserves the top-right space instead
status: accepted
review_status: reviewed
created: 2026-11-28
last_reviewed: 2026-11-29
---

# Keep Obsidian's edit-block button

## Choice

Janus keeps Obsidian's `</>` edit button on rendered `ui` code blocks. In Live Preview, Janus renders a 30px block header above the content and leaves the header's right end free for the button, so the button covers neither Janus controls nor widget content. Reading view and print have no header and no reserved space.

Janus does not hide the button, move it, replace it with a right-click-only interaction, or add a class to Obsidian's outer code-block element.

## Reason

The button is Obsidian's `.edit-block-button`, added by the Live Preview code-block widget to the outer `.cm-embed-block`. The element Janus renders into is the inner `.block-language-ui`, so the button is a sibling, not a child. Obsidian exposes no public API to disable it.

Hiding it would require a CSS `:has()` rule against internal classes or writing to `el.parentElement`, both of which are DOM hacks and fragile in an official plugin. The button is also the standard edit affordance; removing it would force users into a less discoverable workflow.

## Consequences

- Live Preview content starts below the header. The header height is fixed; `--janus-edit-safe` controls the reserved right padding.
- Reading view and print stay flush because they have no header or edit button.
- If Obsidian changes the button's position or size, adjust the header's right padding; no internal class is involved.
- `chrome: none` removes the header for full-bleed widgets; the button may then overlap the top-right, which is the accepted trade-off.
- No internal classes are used for hiding or reparenting; the only coupling is the visible Live Preview view class used to scope the header.

Decided 2026-11-28 for `work/inline-widgets/`.
