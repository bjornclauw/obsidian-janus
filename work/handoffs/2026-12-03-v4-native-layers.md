---
title: Janus v4 native layers and the remaining visual glitch
summary: v3 portal scaling and v4 native panels/parking/settings are implemented and tested; the remaining whole-widget flash still needs a fresh trace on the all-parking build before another fix.
type: handoff
status: done
created: 2026-12-03
feature: v4-native-layers
---

# Janus v4 native layers and the remaining visual glitch

Picked up 2026-12-03 on `improvement/janus-v5`. The user reported v4 as a dud, so v5 starts from
the smooth v2 live-adoption branch and uses the reopen-instead-of-park approach. See the
[v5 plan](../v5-native-layers/plan.md). This note stays as history.

## What the user wants

A Janus widget should save without any visible UI movement: no box flash, no
whole-widget wobble, no style-panel jump or height change, and no lost caret or
scroll. v2 was considered smooth; v4 should reach that again while supporting
native `popover`/`dialog` panels and the new floating-panel settings.

The user explicitly does **not** want another one-off patch. The next change
must be based on evidence of which layer is still moving.

## Completed

### v3 ÔÇö portal scaling

- One `PortalManager` per document, one listener set only while a portal is
  active.
- Lazy per-widget portal layers, released when empty; CSS stays isolated.
- Scroll closes menus but keeps dialogs; outside click/Escape/resize close both.
- `twoPortals` browser check covers idle layers, two open portals and routing.
- Branch `improvement/janus-v3`, commit `c5b4802`.
- `npm test` 76/76; `npm run test:browser` 33/33 at that commit.
- Plan: v3 plan (on `improvement/janus-v3`, not this branch)
- Decision: Portal scaling decision (on `improvement/janus-v3`, not this branch)

### v4 ÔÇö native popovers, parking, settings

- Native `popover`/`dialog` support: Janus does not move them into the portal.
- Parking layer keeps the host connected across every own write (`moveBefore`)
  so native panels, focus, selection and scroll survive.
- `closeMenusOnScroll` (default on) and `closeDialogsOnScroll` (default off) in
  **Settings ÔåÆ Janus ÔåÆ Floating panels**, for native and portalled panels.
- Exact block height and computed note typography copied into the parking layer.
- Block header DOM reused across adoption; actions rewired; header moved only
  once the new block is connected.
- Focus/selection/scroll restoration, contenteditable and textarea coverage,
  click-away cancellation, and style-panel scroll preservation.
- New vault widget `vertical-cards-v3` with native popover panels.
- Branch `improvement/janus-v4`, tip `a88a054`.
- Latest source commits: `5224a66` (every own save parks) and `ec093af`
  (header reuse), plus the earlier caret/typography/settings work.
- `npm test` 76/76; `npm run test:browser` 54/54.
- Plan: v4 plan (on `improvement/janus-v4`, not this branch)
- Decision: Native popovers and parking decision (on `improvement/janus-v4`, commit `0e1c355`)

### Vault and evidence

- Vault `main.js`: hash `1F9C7CD0F64036519736D89FEB5B2629A1C24991D95D5C26ECF52DDE1A045743`.
- Backups in the plugin folder: `main.js.bak-v4-pre-allpark-2026-12-03` and
  earlier `main.js.bak-v4-*`.
- Widget: `Janus/widgets/vertical-cards-v3/` (native panels; style position and
  inner scroll fixed). Source is vault-only, not in the repo patches.
- Test note: `Janus v4 native panels test.md`.
- Patch-log zip:
  `C:\Users\Bjorn\Downloads\janus-v3-v4-patch-log-2026-12-03.zip`.

## The remaining problem

The user still sees a visual flash/wobble after the latest build. The last trace
they provided was from the earlier build `18347`, not the current all-parking
build `1F9C`:

```text
[janus-trace] old container unloaded {hostStillInDocument: true}
[janus-trace] render arrived {sinceWriteMs: 15, hostStillInDocument: true, parked: false, order: "old block still present"}
[janus-trace] moved {how: "append", gapMs: 4}
```

That showed adoption matched, but the host was detached before placement, so it
was appended instead of moved. The latest build parks every own write and should
show `parked: true` and `how: "moveBefore"`. **A fresh trace on `1F9C` is still
needed.**

Also open:

- The style panel's inner scroll is fixed, but the user previously saw its
  callout get slightly longer and shorter. Position is preserved; if the height
  still changes, the next fix is updating the existing controls in place instead
  of rebuilding them.
- The outer Obsidian rendered-block container is not owned by Janus. If the
  latest trace shows `parked: true`/`moveBefore` and the box still flashes, the
  remaining layer is Obsidian's outer block or the native panel content, not
  the host move.
- Old-first/unload-first can still collapse the note for 1ÔÇô4 frames before the
  new block renders. Parking keeps the widget visible but does not hold note
  height once the old block is removed.
- The browser suite cannot render Obsidian's Live Preview outer block chrome, so
  a flash there is not covered by the 54 checks.

## Decisions and constraints

- Native popovers/dialogs are left to the browser; the portal is for role-based
  elements and legacy widgets.
- Per-widget portal layers, not one shared layer, to keep widget CSS isolated.
- Parking uses a fixed connected layer and `moveBefore`; the fallback append may
  close native panels.
- The two scroll settings are independent; defaults match old behavior.
- Do not add another visual patch before the fresh trace.
- Do not push or commit vault changes without the user's approval. The repo
  branches are local and unpushed.

## Next useful action

1. Ask the user to reload Janus so the vault runs `1F9C`, then run:
   `localStorage.setItem("janus-trace", "1")`.
2. Capture a trace for a plain text save and for a Style color change.
3. Record `render arrived` (`parked`, `order`), `moved` (`how`, `gapMs`) and
   whether a loading skeleton or only the existing box flashes.
4. Branch the diagnosis:
   - `parked: true` + `moveBefore` and still flashing: investigate the outer
     Obsidian block container and the style panel content, not parking.
   - `parked: false`, `append`, or no `render arrived`: fix adoption/parking
     before touching the widget visuals.
5. Only then make the next change and add a browser check for the exact layer.

## Useful commands

```sh
npm test
npm run test:browser
npm run build
npm run demo
```

`npm run demo` starts the local browser harness at `http://localhost:4173` if it
is not already running.
