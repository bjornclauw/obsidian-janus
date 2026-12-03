---
title: Keep widget hover controls visible across a save
summary: Rewrite widget :hover selectors and reapply a Janus hover class under the pointer across host moves and widget re-renders
status: done
review_status: reviewed
created: 2026-12-03
last_reviewed: 2026-12-03
---

# Keep widget hover controls visible across a save

## Goal

A widget's own save must not fade or flicker controls that are shown by CSS `:hover`, such as the
Vertical cards Style / +Image / +Card buttons.

## Current behavior

- A widget's `commit()` often replaces its card DOM, which recreates the hover buttons.
- Janus moves the host with `append` when the old block was removed first.
- The browser drops the real `:hover` state across the move and the new nodes start at opacity 0.
- CSS transitions then replay the fade.

## Desired behavior

- Rewrite raw widget CSS `:hover` to `:is(:hover, .janus-hover)` at mount, keeping the original
  selector specificity.
- Track the pointer with one shared listener set per document.
- Add `.janus-hover` to the elements under the pointer before paint after a host move and after
  the widget inserts new nodes.
- Remove the class when the pointer moves away or leaves the document.
- Keep normal `:hover` working; external edits and full remounts are unaffected.

## Tasks

- [x] [Task 01: Add the hover manager and CSS rewrite](tasks/01-hover-manager.md)
- [x] [Task 02: Cover hover survival in the browser suite](tasks/02-hover-tests.md)
- [x] [Task 03: Record the behavior and results](tasks/03-docs-and-review.md)
- [x] [Task 04: Keep compact hover media features intact](tasks/04-hover-media-features.md)

## Acceptance checks

- [x] Widget CSS with `:hover` works exactly as before when `.janus-hover` is absent.
- [x] The hovered card keeps its buttons visible across a widget re-render and host move.
- [x] One shared pointer listener set exists per document, not one per widget.
- [x] Compact `@media(hover:hover)` and `@media(any-hover:hover)` stay valid.
- [x] The existing lifecycle, native-panel, scroll, portal, header and many-widget checks pass.
- [x] `npm test` and `npm run test:browser` pass.

## Testing notes

- Unit test for the CSS rewrite, including `:not(:hover)` and `@media (hover: hover)`.
- Unit test for compact `@media(hover:hover)` and `@media(any-hover:hover)`.
- `hoverDuringSave` browser check: hover a card, trigger a full render, and assert the new card
  has `.janus-hover` and the tools stay at opacity 1 in atomic, detached, old-first and
  unload-first; pointer-leave clears it.
- `twoPortals` checks hover classes stay inside their own widget's shadow root.
- `nativeScrollSettings` covers a scroll inside a native panel and a native `<dialog>` closing.
- The browser suite loads the plugin `styles.css`; the widget fixture has the real hover tools.

## Implementation notes

- `src/hover.ts` owns the rewrite and one `HoverManager` per document. The rewrite preserves media
  feature values such as `(hover: hover)` and `(any-hover: hover)`, including compact forms.
- `WidgetPortal` registers the host/shadow root, refreshes after child-list changes and after a
  host move.
- The class is added to the host and to elements inside registered widget roots, never to the editor chrome.

## Out of scope

- Widgets that show controls through JavaScript `mouseenter` / `mouseleave`.
- `:active` and `:focus-within`.
- Closed shadow roots and nested widget roots.
- Rewriting `:hover` inside CSS comments or strings; harmless for the current widgets.

## Comments

- 2026-12-03 Implemented on `improvement/janus-v6`. `src/hover.ts` rewrites the selectors and
  shares one pointer listener set per document; `WidgetPortal` reapplies the class after child
  list changes and host moves. The v3 widget CSS is back to plain `:hover`; Janus rewrites it at
  mount. `npm test` 79/79; `npm run test:browser` 62/62. The header, native layer, hover and
  focus-watch checks now use the realistic `.cm-scroller` fixture; header actions and settings
  persistence are covered too.
- 2026-12-03 Review follow-up: the rewrite matched compact `@media(hover:hover)` as a selector
  and produced an invalid media feature, dropping the block. It now leaves `(hover: hover)` and
  `(any-hover: hover)` values intact; unit coverage added. `npm test` 80/80;
  `npm run test:browser` 62/62.
