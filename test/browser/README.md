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
atomic, detached, old-block-first and unload-first; the header check adds overlap.

## Run

```sh
npm ci
npx playwright install chromium
npm run test:browser
```

Set `CHROME` to use an existing Chromium binary instead of Playwright's download. Narrow a run
with `ONLY=stateDuringSave`, `ONLY=contenteditableDuringSave`, `ONLY=nativePopoverDuringSave`,
`ONLY=nativeDialogDuringSave`, `ONLY=nativeScrollSettings`, `ONLY=portalScrollSettings`,
`ONLY=twoPortals`, `ONLY=manyWidgets`, `ONLY=headerDuringSave` or `ONLY=hoverDuringSave`, and
choose render orders with `VARIANTS=atomic,detached,old-first,unload-first`. The header check
always runs in all five orders (including `overlap`); the click-away, hover and 100-widget checks
run on their own single variant.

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
the same for a modal `<dialog>`. `nativeScrollSettings` and `portalScrollSettings` cover the two
scroll switches for native panels and portalled menus/dialogs. `twoPortals` mounts a second
widget, checks idle widgets have no portal layer, opens a menu in one and a dialog in the other,
and checks scroll/inside-click/Escape routing. `manyWidgets` mounts 100 widgets and checks that
idle widgets have no portal layer and only the shared hover listener pair.

## Hover controls

`hoverDuringSave` hovers a card, triggers the widget's own full re-render, and checks the new card
has `.janus-hover` and its tools stay at opacity 1 instead of fading in again.

## Header reuse

`headerDuringSave` marks the current `.janus-block-chrome` node, triggers a widget config write,
and checks the same node is still connected and in the `ok` state after adoption. It also samples
every animation frame and fails if the header is disconnected for any frame. The header is held
from the start of the write with a hidden placeholder keeping its height and margins, so the
layout cannot nudge. The suite loads the plugin `styles.css` so the real header spacing is
covered. It runs in all five fast render orders.

## Files

- `run.mjs` - mounts a note and a widget, performs one action, and asserts the result.
- `build.mjs` - bundles `src/main.ts` against `obsidian-stub.js` into `.build/`.
- `demo.mjs`, `demo.html`, `demo.js` - the live, interactive version of the same harness.
- `page.html` - the note host and the Obsidian theme variables the widget needs; `run.mjs` also loads the plugin `styles.css`.
- `widgets/vertical-cards/` - frozen copy of the widget used as the realistic case (menu,
  dialog, resize handle). It is a fixture, not a distributable widget.
