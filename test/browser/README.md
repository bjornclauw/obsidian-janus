# Browser lifecycle harness

Runs the real renderer in headless Chromium against a stub Obsidian host. It covers the
live-adoption path: a widget's own `janus.block.setConfig` write moves the live host into the
re-rendered block, keeps open menus and dialogs, restores focus/caret/selection and inner
scroll, and does not run `script.js` again. A deliberate click-away or Tab out cancels focus
restore; contenteditable selection is covered too. An external edit still remounts and runs the
script once. Native popovers and modal dialogs are captured before the write and opened again
after a detaching move. Portal layers are lazy and one listener manager per document routes
their events.

The simulated host follows the render orders Obsidian can produce (atomic, detached, overlap,
old-block-first, unload-first); see `sim.changed()` in `run.mjs`. The default lifecycle run uses
atomic, detached, old-block-first and unload-first; the header check runs all five, and the native
layer checks also run overlap.

## Run

```sh
npm ci
npx playwright install chromium
npm run test:browser
```

For a fast daily check, use:

```sh
npm run test:browser:smoke
```

The OpenUI local-interaction check is separate from the widget lifecycle matrix:

```sh
npm run test:browser:openui
```

It mounts the pinned fixture pack from `test/fixtures/openui/pinned/` and checks state actions,
form validation, focus/caret preservation through a re-render, block Markdown hydration,
note-relative assets and external-link handling.

The smoke run uses the atomic render order and three representative scenarios. Use the
full suite when changing the renderer lifecycle, adoption, portal layers, hover handling
or focus/selection preservation.

Set `CHROME` to use an existing Chromium binary instead of Playwright's download. Narrow a run
with `ONLY=stateDuringSave`, `ONLY=contenteditableDuringSave`, `ONLY=nativePopoverDuringSave`,
`ONLY=nativeDialogDuringSave`, `ONLY=nativeScrollSettings`, `ONLY=portalScrollSettings`,
`ONLY=twoPortals`, `ONLY=manyWidgets`, `ONLY=focusWatchScaling`, `ONLY=headerDuringSave` or
`ONLY=hoverDuringSave`, and choose render orders with
`VARIANTS=atomic,detached,old-first,unload-first`. The header check always runs in all five orders
(including `overlap`); hover runs the four orders where the card stays under the pointer; the
click-away, focus-watch and 100-widget checks use their own single variant.

This suite is not part of `npm test`; CI runs it in a separate job.

## Live demo

Run `npm run demo` and open <http://localhost:4173>. The page mounts the real renderer
against the same stub host, injects a focus/caret/scroll probe inside the widget, and lets you
trigger the widget's own config save. The probe should keep its focus, selection and scroll
after the save; **External edit** shows a real remount. The render-order selector includes a
slow 1-second gap to make the old-first collapse visible; production old-first is about 60 ms.
During that gap, click outside the widget — focus should stay outside. **Log render order**
turns on the `janus-trace` console entries.

## Native layers and portal scaling

`nativePopoverDuringSave` opens a native popover with a focused field, triggers the widget's own
write, and checks the popover, focus and selection are still there. `nativeDialogDuringSave` does
the same for a modal `<dialog>`. Both run in overlap as well. `nativeScrollSettings` covers the two
scroll switches, including a scroll inside a native panel that must not close it and a native
`<dialog>` that must close when dialogs-on-scroll is enabled. `portalScrollSettings` covers
portalled menus/dialogs. `twoPortals` mounts a second widget, checks idle widgets have no portal
layer, checks hover classes stay inside their own widget, opens a menu in one and a dialog in the
other, and checks scroll/inside-click/Escape routing. `manyWidgets` mounts 100 widgets and checks
that idle widgets have no portal layer and only the shared hover listener pair.
`focusWatchScaling` creates 100 pending focus watches and checks they share one document
pointerdown/keydown pair and detach cleanly.

## Hover controls

`hoverDuringSave` hovers a card, triggers the widget's own full re-render, and checks the new card
has `.janus-hover` and its tools stay at opacity 1 instead of fading in again. It runs in atomic,
detached, old-first and unload-first; it also checks the class clears when the pointer leaves.

## Header reuse

`headerDuringSave` marks the current `.janus-block-chrome` node, triggers a widget config write,
and checks the same node is still connected and in the `ok` state after adoption. It also samples
every animation frame and fails if the header is disconnected for any frame. The header is held
from the start of the write with a hidden placeholder keeping its height and margins, so the
layout cannot nudge. It also checks the hold uses `.cm-scroller` in `absolute` mode, the held
header rectangle matches the pre-save rectangle while the scroller is scrolled to 200px, the
scroll position survives, the hover opacity stays 1, the final fractional position matches the
start, and **Copy source** after adoption copies the newly saved config rather than the old
source. The suite loads the plugin `styles.css` and mirrors the Live Preview `.cm-scroller`
ancestry, with filler above and below the block so removing it cannot clamp the scroll. It runs
in all five fast render orders.

## Settings

The unit suite checks the two floating-panel defaults and that older saved settings merge them in,
plus a save/reload round-trip for both switches.

## Files

- `run.mjs` - mounts a note and a widget, performs one action, and asserts the result.
- `build.mjs` - bundles `src/main.ts` against `obsidian-stub.js` into `.build/`.
- `demo.mjs`, `demo.html`, `demo.js` - the live, interactive version of the same harness.
- `page.html` - the note host, the Live Preview `.cm-scroller` ancestry and the Obsidian theme variables the widget needs; `run.mjs` also loads the plugin `styles.css`.
- `widgets/vertical-cards/` - frozen copy of the widget used as the realistic case (menu,
  dialog, resize handle). It is a fixture, not a distributable widget.
