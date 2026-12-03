# Browser lifecycle harness

Runs the real renderer in headless Chromium against a stub Obsidian host. It covers the
live-adoption path: a widget's own `janus.block.setConfig` write moves the live host into the
re-rendered block, keeps open menus and dialogs, restores focus/caret/selection and inner
scroll, and does not run `script.js` again. A deliberate click-away or Tab out cancels focus
restore; contenteditable selection is covered too. An external edit still remounts and runs the
script once.

The simulated host follows the render orders Obsidian can produce (atomic, detached,
old-block-first, unload-first); see `sim.changed()` in `run.mjs`.

## Run

```sh
npm ci
npx playwright install chromium
npm run test:browser
```

Set `CHROME` to use an existing Chromium binary instead of Playwright's download. Narrow a run
with `ONLY=stateDuringSave` or `ONLY=contenteditableDuringSave`, and choose render orders with
`VARIANTS=atomic,detached`. The click-away check runs on its own slow old-first variant.

This suite is not part of `npm test`; CI runs it in a separate job.

## Live demo

Run `npm run demo` and open <http://localhost:4173>. The page mounts the real renderer
against the same stub host, injects a focus/caret/scroll probe inside the widget, and lets you
trigger the widget's own config save. The probe should keep its focus, selection and scroll
after the save; **External edit** shows a real remount. The render-order selector includes a
slow 1-second gap to make the old-first collapse visible; production old-first is about 60 ms.
During that gap, click outside the widget — focus should stay outside. **Log render order**
turns on the `janus-trace` console entries.

## Files

- `run.mjs` - mounts a note and a widget, performs one action, and asserts the result.
- `build.mjs` - bundles `src/main.ts` against `obsidian-stub.js` into `.build/`.
- `demo.mjs`, `demo.html`, `demo.js` - the live, interactive version of the same harness.
- `page.html` - the note host and the Obsidian theme variables the widget needs.
- `widgets/vertical-cards/` - frozen copy of the widget used as the realistic case (menu,
  dialog, resize handle). It is a fixture, not a distributable widget.
