---
title: State preservation in live DOM adoption
status: investigation
created: 2026-12-02
checked: 2026-12-02
---

# State preservation in live DOM adoption

## Question

Does the live-adoption mechanic added for a widget's own `janus.block.setConfig` write
(`docs/decisions/2026-12-02-keep-widget-mounted-after-its-own-write.md`) really keep the
widget's interaction state, and where does it still flicker?

## Short answer

The host, script, timers and in-memory state survive, and the visual block does not collapse
for the atomic and detached render orders. **At the time of this investigation, focus, text
selection and inner scroll position did not survive** the move, because the old block was
removed from the document before the host was appended to the new one. The existing browser
suite did not catch this: its dialog check passes only because dialogs are portalled outside
the widget, and it samples frames without asserting them.

## Resolution (2026-12-02)

The improvement branch captures the deep active element, input selection and scroll offsets
before the write, attaches the snapshot to that pending write, and restores them after
`placeWhenConnected` puts the host in the new container. It uses `Element.moveBefore()` when
both nodes are connected and falls back to `append()` plus restore. A new
`stateDuringSave` scenario in `test/browser/run.mjs` covers a non-portalled input and a
scroll container in all four render orders. See
`docs/decisions/2026-12-02-keep-widget-mounted-after-its-own-write.md`.

**Update 2026-12-03:** v2 moves the helpers to `src/preserve.ts`, adds a deliberate-leave
guard (pointerdown outside, Tab out, focusout to the rest of the note), refreshes the
snapshot at move time when the host is still connected, and adds the `janus-trace`
diagnostic. The browser suite now covers contenteditable selection and a click-away during a
slow old-first gap. The layout gap remains open; the trace is the next measurement step.

The old-first/unload-first layout gap remains; the restore path does not keep the note's
height while Obsidian has removed the old block. **Update 2026-12-03:** v5 rejected the
parking layer and reopens native layers after a detaching move; the gap itself remains open.

Closing the original gap needed one of:

- capture and restore the deep active element, selection and scroll offsets around adoption;
- park the host in a connected layer before the write lands and move it back with
  `Element.moveBefore()`; or
- use `moveBefore()` when both containers are connected (fixes the direct-move case only).

## How it works

1. `renderWidget` keys a widget by source path, block line and widget/inline body, not config
   (`src/renderer.ts:240`, `src/janus-block.ts:84-88`).
2. `writeOwnConfig` calls `setBlockConfig` with the live entry (`src/renderer.ts:628-630`).
   Inside `vault.process`, before the write returns, Janus parses the block the write will
   produce and stores its canonical signature in `entry.pending` (`src/renderer.ts:661-680`).
3. Obsidian re-renders the block. `adoptLive` finds an entry with the same instance key and a
   pending signature that matches the rendered block (`src/renderer.ts:551-568`).
4. `attach` merges the new config into `liveConfig`, replaces the render-child owner, and
   appends the existing host into the new container once that container is connected
   (`src/renderer.ts:570-625`). The script is not run again.
5. When the old block unloads, `releaseOwner` either cleans the entry or parks it for 2.5 s
   waiting for the matching render (`src/renderer.ts:532-543`).

## What holds

- Same host and Shadow DOM: verified by `sameHost` in `test/browser/run.mjs`.
- `script.js` does not rerun: `scriptRuns` is 0 for every self-write scenario.
- Config is updated in place: `attach` deletes removed keys and assigns the parsed config
  (`src/renderer.ts:583-586`), and `janus.context.config` reads the live object.
- Menus and dialogs survive: `WidgetPortal` moves them out of the Shadow DOM while open
  (`src/portal.ts:19-50`), so the host move does not touch them.
- No duplicate host: the harness sees exactly one `.janus-widget` after each action.
- Atomic and detached render orders show no empty frame and no height jump: 0 empty frames
  in the sampled run, with the content below the block staying at the same offset.

## Gaps found (before the fix)

### 1. Focus and caret are lost

A focus probe added to the real renderer harness lost focus in all four simulated orders
(atomic, detached, old-first, unload-first). The reason is that the old container is removed
from the document before adoption, and `Element.append()` of a detached host does not preserve
focus. Chromium moves focus to `document.body`.

The dialog scenario in `test/browser/run.mjs` still passes because the dialog is portalled to
`document.body`; it never depended on the host move. A normal input, textarea or contenteditable
inside the widget loses focus and selection.

### 2. Inner scroll position resets

Detaching and re-appending the host resets `scrollTop` of scroll containers inside its Shadow
DOM. Measured in Chromium with the same detach/append sequence: 120 → 0. The decision note and
commit message claim scroll survives; it does not.

### 3. The "never empty" guarantee depends on the render order

The harness samples `requestAnimationFrame` state (`test/browser/run.mjs:131-144`) but never
asserts it. A diagnostic run found:

| order | empty frames | content-below offset |
| --- | --- | --- |
| atomic | 0 | 179-179 |
| detached | 0 | 179-179 |
| old-first | 4 | 70-179 |
| unload-first | 1 | 70-179 |

In the last two orders the note collapses by about 109 px for at least one frame. That is the
old block being removed before the new one renders; adoption cannot hold a height that is no
longer in the document. Whether Obsidian actually uses these orders is not established, but the
decision's absolute "the block is never empty and the note never shrinks" is too strong.

### 4. State-preserving moves are available but unused

`Element.moveBefore()` preserves focus, selection and scroll when both the host and the target
parent are connected. Verified in Chromium: focus, caret and `scrollTop` all survive a
`moveBefore()`, while `append()` loses focus and resets scroll. It throws
`HierarchyRequestError` when the host is already detached, so it cannot repair the current
old-block-first sequence by itself. It is Chromium 133+; `manifest.json` still declares
`minAppVersion: 1.5.0`, so runtime feature detection and an `append()` fallback are required.

### 5. Test coverage does not match the claims

- No assertion for focus or selection.
- No assertion for scroll.
- `window.frames` is collected but not checked, so an empty frame or height jump passes.
- The menu/dialog checks exercise the portal layer, not elements inside the host.

## Options

**Chosen on 2026-12-02:** options 1 and 2. **Update 2026-12-03:** option 3 (parking) was tried
on v4 and rejected; v5 reopens native layers after a detaching move instead. The note-height gap
remains open.

1. **Minimal fix: capture and restore.** At write time, record the deep active element
   (`shadow.activeElement`, portal active element), its selection range and the
   `scrollTop`/`scrollLeft` of scrollable elements. After `attach`, restore them, but only if
   focus is still on the widget or on `document.body`; do not steal focus from a deliberate
   user action.
2. **Move instead of re-append.** Use `el.moveBefore(host, null)` in `placeWhenConnected` when
   both elements are connected, with `append()` as the fallback. This helps only when the old
   container is still connected; it does not cover the removal-first orders.
3. **Park the host before the write lands.** Move the host with `moveBefore()` into a connected,
   fixed-position layer over the old block, hold the block height, then move it into the new
   container. This preserves focus, selection, scroll, animations and iframes without manual
   capture, but needs positioning, clipping and z-index care.
4. **Extend the harness.** Add a non-portalled input scenario and assert focus, selection,
   scroll, empty frames and the content-below offset for each render order.

## Scope that still remounts

The config editor, block source edits, frontmatter writes and writes by another widget still
remount by design. With the same note open in two panes, either pane may receive the adopted
host; the other remounts. That matches the recorded decision but is worth a manual check.

## Sources

- `src/renderer.ts` (`renderWidget`, `releaseOwner`, `adoptLive`, `attach`, `placeWhenConnected`,
  `setBlockConfig`).
- `src/janus-block.ts` (`blockSignature`, `blockStateSeed`).
- `src/portal.ts` (portalled menus and dialogs).
- `test/browser/run.mjs` (render orders, scenarios, `stateDuringSave`, frame sampling).
- `src/preserve.ts` (`captureInteraction`, `restoreInteraction`, `moveHost`, `watchForFocusLeave`).
- `src/renderer.ts` (`writeOwnConfig`, `adoptLive`, `moveEntry`, `janus-trace`).
- `docs/decisions/2026-12-02-keep-widget-mounted-after-its-own-write.md`.
- `docs/decisions/2026-11-30-widget-survives-own-writes.md` (superseded background).
- `research/2026-12-01-card-inline-editing.md:60` (relies on focus surviving).
- Chromium measurements on Playwright 1.65.2 / Chromium 159; the unit suite was 76/76 at the time of this investigation (current count: 80/80).
