---
title: Reopen native layers and share portal listeners
summary: Let native popovers and dialogs survive a widget's own write by reopening them after a detaching move, and keep one lazy portal manager per document
status: accepted
review_status: reviewed
created: 2026-12-03
last_reviewed: 2026-12-03
---

# Reopen native layers and share portal listeners

Builds on the live-adoption and focus-preservation decisions. Supersedes the parking-layer
decision, which was tried on `improvement/janus-v4`; see the
[v4 handoff](../../work/handoffs/2026-12-03-v4-native-layers.md).

## Requirements

1. A widget can use the browser's own `popover` and `<dialog>` and they survive the widget's own config write.
2. Notes with many widgets stay cheap: no fixed layer and no document listeners per idle widget.
3. Closing menus and closing dialogs on note scroll are two separate settings.

## Decisions

**Reopen, do not park.** Moving a host out of the document closes its popovers and modal dialogs (a
removed dialog keeps its `open` attribute but is no longer modal). `moveBefore` keeps them. When
the move has to detach the host, the layers that were open are opened again in the same task, so
no frame is painted without them. Nothing is parked, no extra layer is created and the host is not
moved an extra time. Considered and rejected: parking the host in a connected fixed layer on every
write. It moves the host twice per save, takes the block out of the note flow (so the old block can
collapse) and needs typography copied into the layer.

What the widget sees: a removed popover does not fire its own `toggle` event, and the reopen is not
reported as a user open either. A modal dialog is reopened with `removeAttribute("open")` then
`showModal()`, so no `close` event is fired. Focus inside a reopened layer is restored from the
tracked state.

What is captured: open layers and inner scroll are captured when the widget writes
(`captureInteraction`) and again at move time if the host is still in the document. Scroll events
from a detached host are ignored.

**Reuse the header, do not rebuild it.** Obsidian renders a new block container around the widget
on every write. Janus reuses the existing `.janus-block-chrome` DOM instead of accepting the new
render's header: the new header is discarded, the old header's actions are rewired to the new
block context, and the header moves into the new container only once that container is connected.
A new header built in its final state would still be a new node and could restyle; reuse avoids
that. External edits and full remounts still build a fresh header.

The hold starts when the widget write starts, before Obsidian removes the old block. The old
header is protected from the block unload and moved into a positioned hold layer at its old
viewport position; a hidden placeholder keeps its height and margins in the old block. The layer
uses the nearest positioned ancestor, normally `.cm-scroller`, in `absolute` mode with that
ancestor's `scrollTop`/`scrollLeft` in the offset, so the header stays put while the editor is
scrolled. When no positioned ancestor exists it falls back to a fixed layer on `document.body`.
The hover opacity is captured before the move and kept inline until the pointer moves again (or a
2 s fallback), because rebuilding the block can briefly drop `:hover` and fade the header even
though the node survived. The new block gets the same node when it connects. This is a header-only
hold, not host parking.

**Keep CSS hover across a move.** At mount, widget CSS has every selector `:hover` rewritten to
`:is(:hover, .janus-hover)`. Media-feature values such as `(hover: hover)` and
`(any-hover: hover)`, including compact forms, are left intact; rewriting those would invalidate
the media query. One `HoverManager` per document tracks the pointer with a shared
pointermove/pointerdown/scroll set, adds `.janus-hover` to the host and to the elements under the
pointer inside registered widget roots, and reapplies it before paint after a host move or a
child-list mutation. The class is cleared when the pointer leaves or moves away. This keeps hover
buttons visible while the host moves and while the widget recreates its own card DOM. The rewrite
preserves `:hover` specificity because `:is()` takes the most specific argument. Raw widget CSS
stays plain; Janus applies the rewrite when it builds the shadow style.

**One manager per document.** `PortalManager` attaches one scroll, pointerdown, keydown and resize
listener set, and only while some widget has a portalled menu/dialog or an open native layer. Each
`WidgetPortal` creates its fixed layer on first use and gives it back when the last portalled
element is restored. The layer stays per widget so widget CSS stays isolated.

**Two settings.** `closeMenusOnScroll` (default on) and `closeDialogsOnScroll` (default off). They
apply to portalled `role=menu` / `role=dialog` elements and to native popovers and dialogs by role
(no role on a native dialog counts as a dialog). A scroll inside an open panel never closes it.
Pointerdown outside and Escape close portalled layers as before; native `popover="auto"` brings its
own light dismiss.

## Many widgets

An idle widget keeps no fixed portal layer and adds no per-widget document listener. The portal
manager and the focus-watch hub both attach their document listeners only while something is open
or a write is pending; the shared hover manager keeps one pointer set per document. Focus watches
for simultaneous writes share one `pointerdown`/`keydown` pair per document through
`FocusWatchHub` instead of adding a pair per widget.

A browser check mounts 100 widgets in one note and asserts 0 portal layers and one shared hover
manager at idle. The check counts one `pointerdown` and one `scroll` listener; the manager also
listens to `pointermove`, so the check is a lower bound, not a complete listener census. Per widget
it still keeps one portal `MutationObserver`, one height `ResizeObserver` and its own shadow-root
listeners; those only fire for events inside that widget.

## Verified

Headless Chromium, simulated Obsidian re-render, in the atomic, detached, overlap, old-first and
unload-first orders, with native popovers and modal dialogs also checked in overlap. Popover,
modal dialog, focus and selection inside a layer survive a write, the same Janus header node
survives adoption against a scrolled `.cm-scroller` with its held rectangle and scroll position
matching the pre-save state and its actions copying the newly saved source, and hovered card
controls stay at opacity 1 across a full card re-render. The two scroll settings round-trip
through save and load. Also: idle widgets have no layer and only one shared hover
listener pair; 100 pending focus watches share one document listener pair; two open portals use
two layers; portal layers are released and listeners detach when everything closes; scroll
settings cover native and portalled panels, inside-panel scroll and native `<dialog>`; the
existing lifecycle suite still passes.

## Not covered

- Real Obsidian: the outer block box and the Janus header are rebuilt by Obsidian and are not covered by the simulation. Set `localStorage.setItem("janus-trace","1")` and read the `render arrived`, `header held` and `moved` console entries while saving a widget.
- The old-first layout gap (see the focus decision).
- Native layers inside nested shadow roots are found for reopening but not for scroll-closing.
- A widget that keeps its own open/closed state from `toggle` events will not see an event for the reopen.

Decided 2026-12-03 to keep native panels across a widget's own write without parking the host.
