---
title: Float standard roles, not a Janus attribute
summary: Janus portals role=menu, role=dialog and role=alertdialog only; popover and native dialog stay with the browser, and dialogs survive note scrolling
status: accepted
review_status: reviewed
created: 2026-12-01
last_reviewed: 2026-12-01
---

# Float standard roles, not a Janus attribute

## Choice

A visible element is a Janus layer when it has one of these standard roles:

- `role="menu"` — a list of actions;
- `role="dialog"` — a form or panel;
- `role="alertdialog"` — a dialog variant for a question with confirm and cancel.

Janus moves the same node into a host layer while it is visible, pins it to its captured position, and restores it when hidden. The block height does not change and the element is not clipped.

The close contract:

- outside pointerdown: menus and dialogs;
- Escape: menus and dialogs;
- window resize: menus and dialogs;
- note scroll: menus only, because a menu is anchored to a trigger and a half-filled dialog should not disappear.

Focus returns to the element that had it before the layer opened, unless the widget moved focus itself.

Janus does not portal:

- `popover` — the browser owns the top layer and the light dismiss;
- native `<dialog>` elements — the browser owns modality, Escape and `returnValue`;
- anything else, including the removed `data-janus-layer`.

The widget owns everything inside: labels, focus, arrow keys, `aria-expanded`, `aria-modal` and the Tab trap.

## Reason

This is the standard HTML model: a role says what the thing is, and Janus only adds the floating behaviour that ARIA itself cannot provide. An agent writes the markup it already knows and does not learn a Janus-specific attribute.

`popover` and `<dialog>` are left alone because two owners for one layer create contradictory close and position behaviour. `data-janus-layer` was the only custom word in the authoring surface; it was removed once `popover` covered the generic "something else that floats" case.

Dialogs no longer close on scroll because a confirmation or a partly filled form must not vanish when the note moves. Menus still do, because their position is tied to a trigger that scrolled away.

## Consequences

- The weather overlay is a `role="dialog"` with its scrim inside; the card editor and menus are unchanged apart from the portal rules.
- The layer demo compares menu, dialog, alertdialog and popover.
- A widget that sets `aria-expanded` must sync it from the layer's `hidden` attribute, because Janus may close the layer itself.
- Widgets that want true modality use a native `<dialog>` with `showModal()` instead of `role="dialog"`.
- The portal is visual only: moving a node out of the widget does not make it a security boundary.

## Alternatives

- **Keep `data-janus-layer` for generic overlays.** It works, but it is a Janus-specific word that agents must learn and can guess wrong; `popover` already covers the case with a standard attribute.
- **Portal `popover` too.** Two owners, two close paths and a node that is both moved and in the top layer: rejected.
- **Close dialogs on scroll like menus.** Simpler to describe, but it discards input and cancels a decision for no reason.
- **Let Janus own menu keys and dialog focus traps.** Useful, but it becomes a partial ARIA implementation and overrides widgets that already handle it. The canonical patterns own that behaviour instead.
