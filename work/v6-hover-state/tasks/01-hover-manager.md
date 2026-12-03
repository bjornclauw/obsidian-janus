---
title: Add the hover manager and CSS rewrite
status: done
created: 2026-12-03
review_status: reviewed
last_reviewed: 2026-12-03
---

# Add the hover manager and CSS rewrite

## Changes

- [x] Rewrite widget CSS `:hover` to `:is(:hover, .janus-hover)` when the style element is built.
- [x] Add one `HoverManager` per document with a shared pointerdown/pointermove/scroll set.
- [x] Add `.janus-hover` to the host and to the hit-test chain inside registered widget roots.
- [x] Refresh the hover class after a host move and after child-list mutations.
- [x] Clear the class on pointer leave and window blur.
- [x] Register and unregister the host/shadow root with `WidgetPortal`.

## Acceptance checks

- [x] `npm run typecheck` passes.
- [x] Existing browser lifecycle checks pass.
