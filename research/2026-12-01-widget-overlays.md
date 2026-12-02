---
title: Render widget menus and popups outside the widget DOM
status: prototype
created: 2026-12-01
checked: 2026-12-01
---

# Render widget menus and popups outside the widget DOM

## Question

Widgets currently render menus and forms inside their own Shadow DOM. The `vertical-cards` and `horizontal-cards` widgets work around clipping by growing the widget (`box.style.minHeight = …`), so opening a menu changes the block height and closing it shrinks the note again.

Can Janus provide a small API that lets a widget render menus, context menus and custom popups in Obsidian's own layer, outside the widget DOM, without making widget code complicated?

## Context

- Janus mounts a widget's `<body>` in a Shadow DOM and measures `htmlEl` with a `ResizeObserver` to remember its height (`src/renderer.ts`, around the height observer in `mount`).
- A widget that renders a menu inside its own DOM and raises `min-height` directly changes the measured block. That is the jump the cards produce.
- The card widgets currently build a menu with buttons, a separator, a width row and a delete action, then position it inside the widget and grow the widget so it is not clipped (`vertical-cards/script.js`, `openMenu`).
- The card forms are rendered into an inline `editor` element inside the widget for the same reason.

## Findings

### 0. The card menus are already custom HTML, not Obsidian menus

`vertical-cards` and `horizontal-cards` render a real menu element in their markup:

```html
<div class="cr-menu janus-no-print" id="cr-menu" role="menu" hidden></div>
```

`openMenu` builds the buttons, separators and width row in JavaScript, positions the menu inside the widget, and calls `box.style.minHeight = top + menu.offsetHeight + 4 + "px"` so it is not clipped. The form is rendered into an inline `cr-editor` element and shown by clearing `hidden`.

So the agent already writes standard HTML, CSS and JavaScript. The problem is not the menu markup; it is where the element lives.

Sources: `C:\Users\Bjorn\Documents\werk-vault\Janus\widgets\vertical-cards\index.html` and `script.js` (`openMenu`, `openForm`, `closeForm`).

### 1. Obsidian's `Menu` is the native path for menus

`Menu` is part of the Obsidian plugin API. The installed typings are `obsidian@1.14.4` (`node_modules/obsidian/obsidian.d.ts`).

Relevant API:

- `new Menu()`
- `addItem(callback)` with `MenuItem.setTitle`, `setIcon`, `setChecked`, `setDisabled`, `setWarning`, `setIsLabel`, `setSection`, `onClick`
- `addSeparator()`
- `showAtMouseEvent(event)` — context menus at the cursor
- `showAtPosition({ x, y, width?, overlap?, left? }, doc?)` — dropdowns next to an element
- `onHide(callback)` and `hide()`
- `setUseNativeMenu(boolean)` — native OS menu on desktop, DOM menu on mobile

The menu is shown by Obsidian's menu system, not by the widget's Shadow DOM. It therefore does not contribute to the widget's measured height, and it is not clipped by the note's scroll container. On desktop it can be an OS-native menu; on mobile it is Obsidian's DOM menu. It supports items, icons, checked state, disabled state, warning styling, labels and separators.

Limitation: `Menu` renders menu items, not arbitrary panels. A width row made of buttons should become menu items with `setChecked` (25%, 33%, 50%, …). Forms and custom pickers need a different container.

Source: `node_modules/obsidian/obsidian.d.ts` lines 6220–6434; Obsidian API reference `https://docs.obsidian.md/Reference/TypeScript+API/Menu` and `https://docs.obsidian.md/Reference/TypeScript+API/MenuItem` (checked 2026-12-01).

### 2. `Modal` and `HoverPopover` do not cover custom popovers

- `Modal` (`obsidian.d.ts` line 6540) is an app-level modal with `containerEl`, `modalEl`, `titleEl` and `contentEl`. It is suitable for a full form, but its content uses Obsidian's modal styles, not the widget's stylesheet.
- `HoverPopover` (`obsidian.d.ts` line 5241) is the page-preview hover card. It is tied to hover behavior and a target element, not a general persistent panel.

There is no public "portal" API in Obsidian that mounts arbitrary widget content in an app-level layer. A custom overlay needs a Janus-owned host.

### 3. The HTML Popover API solves layout, not the DOM location

`popover` + `showPopover()` puts an element in the browser's top layer. It does not contribute to the widget's layout height, so it avoids the jump, and it escapes overflow clipping. MDN marks the Popover API as Baseline 2025 (`https://developer.mozilla.org/en-US/docs/Web/API/Popover_API`, checked 2026-12-01).

It does not meet the "outside the widget DOM" goal: the element is still inside the widget's Shadow DOM. It also relies on the Chromium version bundled with Obsidian and on manual positioning (or CSS anchor positioning, which is newer and not equally available on mobile). It is a fallback, not the primary API.

### 4. The card widgets' current workaround confirms the cause

The card menu sets `box.style.minHeight = top + menu.offsetHeight + 4 + "px"` so the menu is never clipped (`vertical-cards/script.js`, `openMenu`). That is exactly what makes the block grow. Removing that line without moving the menu out of the widget would clip the menu or let it overlap the next block.

### 5. Automatic portal of standard HTML is feasible

The card menu already follows a standard convention: it is a `role="menu"` element that is shown and hidden with `hidden`. The form is a panel that could use `role="dialog"` or the `popover` attribute.

Janus can watch the widget's Shadow DOM for those elements and move them to a host layer when they become visible:

1. Observe visibility changes (`hidden`, `style`, `class`, and `popover` toggle events) inside the widget.
2. When a candidate becomes visible, capture its final `getBoundingClientRect()`.
3. Move it to a host element in the widget's own document (`host.ownerDocument.body`), with a Shadow DOM that contains the same base and widget CSS.
4. Set `position: fixed` at the captured rect, clamp it to the viewport, and restore focus to the previously focused element inside it.
5. When it is hidden, move it back to its original parent and restore its inline styles. On widget unload, close and remove it.

This keeps the agent's markup and handlers: the element is the same node, so its event listeners survive. The CSS is copied, so its classes keep working. The host layer is outside the widget, so the measured height does not change.

## Recommendation

Primary: **automatic portal for standard HTML elements**. Do not require a new `janus.menu` call for menus the agent already writes.

### The convention

An element is a portal candidate when it is shown and has one of:

- `role="menu"` — the card menu already does this;
- `role="dialog"` — use it for the card form;
- `role="alertdialog"` — a dialog variant for a question with confirm/cancel.

`popover` is deliberately not portaled: the browser already owns the top layer and the light dismiss, and Janus must not move the node or close it on scroll. A native `<dialog>` element is left alone for the same reason.

The convention is standard HTML/ARIA, not a Janus API. The agent keeps writing the menu or panel, showing/hiding it with normal DOM code, and positioning it relative to the widget. Janus preserves the on-screen rect and handles the layer.

### What the agent writes

Exactly what the cards do now:

- build the menu inside a `role="menu"` element;
- show/hide with `hidden`;
- position it relative to the widget;
- use normal click, keyboard and outside-click handlers.

No `janus.menu` call, no new item schema. The only change in the cards is removing the `box.style.minHeight` workaround; the form needs `role="dialog"` on its panel.

### Why this is better for agents

- The generated menu is already standard HTML; a portal preserves its design, keyboard handling and click handlers.
- The agent does not learn a second menu schema; ARIA roles and `popover` are standard.
- The heavy wiring (layer, CSS copy, positioning, focus, cleanup) lives in Janus.

### Risks to verify

- Moving a focused element can blur it; restore focus after the move.
- The widget's outside-click handler must still see the moved element in `composedPath`; test with the card menu.
- `position: absolute` coordinates are relative to the widget; capture the final rect, do not parse `left/top`.
- CSS variables and widget classes must survive in the host shadow; clone the combined CSS. A `url(./assets/...)` inside widget CSS resolves against the document, not the widget folder, so portal styles should avoid relative asset URLs or inline the asset.
- Scroll/resize while open; close or reposition.
- Popout windows: use the widget's `ownerDocument`.
- A menu that is part of normal layout and not a popup could be moved accidentally; the role/attribute convention is the opt-in.
- Moving DOM is observable by widget code (`offsetParent`, `parentElement`); document the convention and test the cards.

### Optional explicit APIs

Keep these as escape hatches, not the required path:

- `janus.menu` — native Obsidian `Menu` for an agent that wants the OS look and does not want to write menu HTML.
- `janus.overlay` — a custom panel host for an agent that wants Janus to create and position the panel instead of writing a `role="dialog"` element.

## Prototype

Implemented in the plugin and tested with a temporary browser harness:

- `src/portal.ts` observes the widget shadow for `[role="menu"]`, `[role="dialog"]` and `[role="alertdialog"]`, and skips `[popover]` and native `<dialog>` elements.
- When visible, it captures the rect, moves the same node into a fixed host layer with a shadow root containing the widget CSS, clamps it to the viewport, and restores it on hide.
- Only the outermost marked element moves; a marked element inside another one travels with its parent. An element inside a hidden ancestor is not portaled, even if widget CSS overrides `[hidden]`.
- The layer closes on an outside pointerdown, Escape, resize, and widget unload. Menus also close when the note scrolls; dialogs stay open.
- Focus returns to the element that had it before the layer opened, unless the widget moved focus itself.
- The widget's `root.activeElement` is proxied to the layer, so menu keyboard navigation that uses `root.activeElement` keeps working. `root.querySelector` and `root.querySelectorAll` fall back to the layer, so helpers that look nodes up by id keep working after the node moves.
- `vertical-cards` and `horizontal-cards` were adjusted: the `box.style.minHeight` workaround was removed and `cr-editor` got `role="dialog"`.
- `weather` marks its search overlay `role="dialog"`, so the panel is no longer clipped by the widget; the scrim stays inside as a close control.
- Harness results: card menu and form opened in the layer, `position: fixed`, the widget height stayed 71.78 px, focus was preserved, arrow-key navigation moved to the next item, and both elements restored on close. Weather: the overlay opened in the layer with the panel inside, the height stayed 480 px, Escape and the scrim closed it with focus back on the toggle, and an outside click closed it. Layer demo: menu, dialog and alertdialog portaled; menu closed on scroll while the dialog stayed; popover, a native `<dialog>` and a `data-janus-layer` element were all left alone.
- Not yet tested inside Obsidian; the built `main.js` was copied to the vault for a manual reload test. Native `janus.menu` is not implemented.

## Known limits

- Janus closes a portaled element itself on outside click, Escape or resize (a menu also on scroll). A widget that tracks open state (for example `aria-expanded`) must sync it from the element's `hidden` attribute if it wants to stay accurate; the pattern reference shows the observer.
- Widget CSS that relies on a parent class or inherited custom property from the widget root is not reproduced in the layer; only the stylesheet and inherited document variables are.
- `url(./assets/...)` inside widget CSS resolves against the document, not the widget folder. Inline assets or avoid relative URLs for portaled elements.

## Implementation notes

- The portal observer belongs in `src/renderer.ts`, where the widget's Shadow DOM and combined CSS are available.
- Create one layer per widget window, or one shared layer per document. Use `host.ownerDocument`, not the global `document`, so popout windows work.
- Track the original parent, next sibling and inline styles of every portaled element so it can be restored on hide.
- Copy the combined CSS (`SHADOW_BASE_CSS + widget CSS`) into the layer's shadow root.
- Use a `MutationObserver` for `hidden`, `style` and `class` changes. Popovers are not observed because the browser owns them.
- On show, capture the rect before moving; after moving, set `position: fixed`, `left/top`, `margin: 0`, and a high `z-index`.
- On hide, move the element back before the widget's own hide code finishes, or restore it immediately after.
- Close the layer on widget unload and on note re-render.
- If `janus.menu` is added later, implement it as a wrapper around `Menu`; it does not replace the portal.
- The portal is a visual layer, not a security boundary. Widgets still run with full privileges.
- Keep `role="dialog"` and `role="alertdialog"` non-modal by default; the widget may use a native `<dialog>` when it needs true modality.

## What could become outdated

- The exact `Menu` and `MenuItem` methods depend on the Obsidian API version; recheck `obsidian.d.ts` and the API reference before implementing.
- Desktop native menus versus DOM menus may differ in styling and positioning; test both desktop and mobile.
- The Popover API and anchor positioning support depend on the Electron/WebView version shipped with Obsidian.
- The portal's positioning rules depend on Obsidian's scroll containers and popout-window behavior.

## Sources

- `C:\Users\Bjorn\Documents\GIT\obsidian-janus\node_modules\obsidian\obsidian.d.ts` — `Menu` (6220), `MenuItem` (6314), `MenuPositionDef` (6401), `HoverPopover` (5241), `Modal` (6540); installed `obsidian@1.14.4`.
- Obsidian API reference: <https://docs.obsidian.md/Reference/TypeScript+API/Menu>, <https://docs.obsidian.md/Reference/TypeScript+API/MenuItem>, <https://docs.obsidian.md/Reference/TypeScript+API/Modal> (checked 2026-12-01).
- MDN Popover API: <https://developer.mozilla.org/en-US/docs/Web/API/Popover_API> (checked 2026-12-01).
- Janus renderer height measurement: `src/renderer.ts`, `mount`.
- Current card workaround: `C:\Users\Bjorn\Documents\werk-vault\Janus\widgets\vertical-cards\script.js`, `openMenu` (`box.style.minHeight = …`) and `openForm`/`closeForm`.
