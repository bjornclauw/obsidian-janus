---
title: Share focus-watch document listeners
status: done
created: 2026-12-03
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
