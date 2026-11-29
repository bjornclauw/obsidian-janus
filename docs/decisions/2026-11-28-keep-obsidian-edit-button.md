---
title: Keep Obsidian's edit-block button
summary: Do not hide or replace the </> button; reserve a top-right safe area in Live Preview instead
status: accepted
review_status: reviewed
last_reviewed: 2026-11-28
created: 2026-11-28
---

# Keep Obsidian's edit-block button

## Choice

Janus keeps Obsidian's `</>` edit button on rendered `ui` code blocks. In Live Preview, the rendered content starts below a small reserved top-right safe area so the button does not cover it. The same spacing applies to inline blocks and named widgets. Reading view does not reserve the space.

Janus does not hide the button, move it, replace it with a right-click-only interaction, or add a class to Obsidian's outer code-block element.

## Reason

The button is Obsidian's `.edit-block-button`, added by the Live Preview code-block widget to the outer `.cm-embed-block`. The element Janus renders into is the inner `.block-language-ui`, so the button is a sibling, not a child. Obsidian exposes no public API to disable it.

Hiding it would require a CSS `:has()` rule against internal classes or writing to `el.parentElement`, both of which are DOM hacks and fragile in an official plugin. The button is also the standard edit affordance; removing it would force users into a less discoverable workflow.

## Consequences

- Live Preview content has a small top gap. The value should come from one CSS custom property so a theme can adjust it.
- Reading view stays flush because it has no edit button.
- If Obsidian changes the button's position or size, only the spacing value needs adjusting.
- No internal classes are used for hiding or reparenting; the only coupling is the visible Live Preview view class used to scope the spacing.

Decided 2026-11-28 for `work/inline-widgets/`.
