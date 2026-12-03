---
title: Share focus-watch document listeners
status: done
created: 2026-12-03
review_status: reviewed
last_reviewed: 2026-12-03
---

# Share focus-watch document listeners

## Goal

Keep a note with many widgets cheap: no per-widget portal layer, no per-widget document focus
listeners, and no listener multiplication when several widgets write at once.

## Changes

- [x] Keep the portal manager lazy; one layer per widget only while a panel is open.
- [x] Add `FocusWatchHub` so pending focus watches share one `pointerdown`/`keydown` pair per document.
- [x] Keep the per-widget `focusout` listener on its own shadow root.
- [x] Add a browser check that mounts 100 widgets and asserts 0 idle portal layers and 0 active portal/focus document listeners.
- [x] Record the behavior in the decision note and test README.

## Acceptance checks

- [x] The existing lifecycle, native-panel, scroll-setting and two-portal checks still pass.
- [x] The 100-widget check passes.

## Results

2026-12-03, headless Chromium, 100 widgets in one note:

- v2: 100 portal layers; 100 each of scroll, pointerdown and keydown document listeners; 2000 scroll dispatches took about 49 ms.
- v5: 0 portal layers; 0 portal/focus document listeners at idle; 2000 scroll dispatches took about 0.7 ms.
- v6 hover manager: the same 2000 dispatches took about 1.1 ms; the shared hover manager adds no per-widget listener.
- Isolated hub benchmark with 100 pending focus watches: 100 pointerdown and 100 keydown listeners each became 1 shared each; 1000 pointerdown dispatches went from about 24 ms to about 6 ms, and 1000 Tab keydowns from about 26 ms to about 7.5 ms.
- Caveat: only one widget can hold focus in a document, so the hub is a worst-case guard. The large v2 to v5 gain comes from lazy portal layers and the shared portal manager.
