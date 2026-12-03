---
title: Reopen native layers instead of parking
summary: Keep native popovers and dialogs open across a widget's own write by reopening them after a detaching move, with one lazy portal manager and two scroll settings
status: done
review_status: reviewed
created: 2026-12-03
last_reviewed: 2026-12-03
---

# Reopen native layers instead of parking

## Goal

Keep native `popover` and `<dialog>` panels alive across a widget's own config write without the
parking layer that v4 introduced. The v5 branch starts from the smooth v2 live-adoption path, not
from v4.

## Current behavior

- v2 moves the live host into the re-rendered block and restores focus, selection and inner scroll.
- Native popovers and dialogs close when the move has to detach the host.
- The portal layer and its document listeners exist per widget from mount.

## Desired behavior

- Capture open native layers and inner scroll at write time; if the host is still connected at
  move time, refresh the snapshot from the live DOM.
- Move with `moveBefore` when possible. When the move detaches, reopen the captured popovers and
  modal dialogs in the same task, then restore focus, selection and scroll.
- Use one `PortalManager` per document, attached only while a portalled panel or native layer is
  open. Create each widget's portal layer on first use and release it when empty.
- Add `closeMenusOnScroll` (default on) and `closeDialogsOnScroll` (default off) under
  **Settings → Janus → Floating panels**; apply them to portalled and native panels.
- Cover native popover, native modal dialog, focus/selection inside the layer, both scroll
  settings and two simultaneous portals in the browser suite.

## Tasks

- [x] [Task 01: Reopen native layers and share the portal manager](tasks/01-native-layers.md)
- [x] [Task 02: Extend the browser suite](tasks/02-browser-tests.md)
- [x] [Task 03: Record the decision and results](tasks/03-docs-and-review.md)
- [x] [Task 04: Share focus-watch document listeners](tasks/04-many-widgets.md)
- [x] [Task 05: Reuse the block header across adoption](tasks/05-header-reuse.md)
- [x] [Task 06: Cover the held header in a scrolled editor](tasks/06-scrolled-header.md)

## Acceptance checks

- [x] A native popover with a focused field survives a widget's own write in all four fast render orders.
- [x] A native modal `<dialog>` survives the same write and is modal again.
- [x] Menus close on scroll by default; dialogs stay by default.
- [x] Turning on close-dialogs closes native and portalled dialogs on scroll.
- [x] Turning off close-menus keeps native and portalled menus open on scroll.
- [x] Idle widgets have no portal layer; two open portals use two layers and one manager.
- [x] 100 widgets in one note keep no idle portal layer and one shared hover manager; the check counts one pointerdown and one scroll listener.
- [x] The same Janus header node survives a widget's own write in all five render orders.
- [x] The held header keeps its pre-save rectangle while the editor is scrolled.
- [x] The header stays connected across every sampled frame in all five render orders.
- [x] `npm test` and `npm run test:browser` pass.

## Testing notes

- `nativePopoverDuringSave`, `nativeDialogDuringSave`, `nativeScrollSettings`,
  `portalScrollSettings`, `twoPortals`, `manyWidgets` and `headerDuringSave` in
  `test/browser/run.mjs`.
- The header check runs in all five orders, including `overlap`, against a scrolled
  `.cm-scroller` (200px) with filler above and below the block. It also checks the held rectangle,
  hold mode/container, the preserved scroll position, hover opacity and final position.
- The rest of the lifecycle suite keeps the four default orders; native layer checks add overlap.
- The existing lifecycle checks still run in the same suite.

## Implementation notes

- `src/portal.ts` owns the shared manager, lazy layer and native open/close tracking.
- `src/preserve.ts` captures `OpenLayer[]`, reopens them after the move and then restores focus,
  selection and scroll.
- `src/renderer.ts` passes the settings to the portal and traces the captured layer count.
- `src/renderer.ts` reuses the old header on adoption, discards the new render's header and moves
  the reused header only once the new container is connected.

## Out of scope

- Parking the host; v4 is superseded.
- The old-first/unload-first note height gap.
- Native layers inside nested shadow roots for scroll-closing (they are found for reopening).
- Adding the `vertical-cards-v3` widget source to the repo or the browser fixtures; the source stays vault-only.

## Comments

- 2026-12-03 Implemented on `improvement/janus-v5`, branched from
  `improvement/live-adoption-state-v2`. `npm test` 76/76; `npm run test:browser` 49/49. The
  v4 parking branch is not used. After the many-widget fix the browser suite is 50/50.
- 2026-12-03 Added the many-widget scaling fix: the portal manager was already lazy, and
  `FocusWatchHub` now shares one pointerdown/keydown pair per document across pending focus
  watches. A 100-widget browser check confirms no idle portal layer and one shared hover
  manager; the check counts one pointerdown and one scroll listener. `focusWatchScaling` confirms
  100 pending watches share one pointerdown/keydown pair and detach cleanly.
- 2026-12-03 Added header reuse for adoption on `improvement/janus-v6`, branched from v5.
  `headerDuringSave` failed in all five render orders before the change (`same: false`). Reuse
  alone still left 4 missing frames in old-first and 1 in
  unload-first, so the old header is now protected from the old block unload and held from the
  moment the write starts, before Obsidian removes the old block. A hidden placeholder keeps its
  height and 4px bottom margin; the new render's header is discarded, the old header actions are rewired, and the
  captured hover opacity stays until the pointer moves again or a 2 s fallback, because the
  rebuilt block can briefly lose `:hover`. `npm test` 79/79;
  `npm run test:browser` 62/62 after the follow-up coverage.
- 2026-12-03 Review follow-up: `headerDuringSave` now runs against a scrolled `.cm-scroller`
  and asserts the held header rectangle plus the preserved `scrollTop`. The fixture keeps filler
  below the block so old-first/unload-first cannot clamp the scroll position. `npm test` 80/80;
  `npm run test:browser` 62/62.
