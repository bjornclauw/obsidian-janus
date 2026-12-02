# Browser lifecycle harness

Runs the real renderer in headless Chromium against a stub Obsidian host. It covers the
live-adoption path: a widget's own `janus.block.setConfig` write moves the live host into the
re-rendered block, keeps open menus and dialogs, and does not run `script.js` again. An
external edit still remounts and runs the script once.

The simulated host follows the render orders Obsidian can produce (atomic, detached,
old-block-first, unload-first); see `sim.changed()` in `run.mjs`.

## Run

```sh
npm ci
npx playwright install chromium
npm run test:browser
```

Set `CHROME` to use an existing Chromium binary instead of Playwright's download. Narrow a run
with `ONLY=menuOpenDuringSave` and choose render orders with `VARIANTS=atomic,detached`.

This suite is not part of `npm test`; CI runs it in a separate job.

## Files

- `run.mjs` - mounts a note and a widget, performs one action, and asserts the result.
- `build.mjs` - bundles `src/main.ts` against `obsidian-stub.js` into `.build/`.
- `page.html` - the note host and the Obsidian theme variables the widget needs.
- `widgets/vertical-cards/` - frozen copy of the widget used as the realistic case (menu,
  dialog, resize handle). It is a fixture, not a distributable widget.
