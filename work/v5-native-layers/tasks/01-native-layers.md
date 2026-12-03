---
title: Reopen native layers and share the portal manager
status: done
created: 2026-12-03
review_status: reviewed
last_reviewed: 2026-12-03
---

# Reopen native layers and share the portal manager

## Goal

Keep the v2 live-adoption path and add native layer survival without parking the host.

## Changes

- [x] Capture open native popovers and dialogs in `captureInteraction`.
- [x] Track their kind (`popover`, `modal`, `dialog`) and reopen them after a detaching move.
- [x] Refresh the snapshot at move time when the host is still connected.
- [x] Merge captured layers with the write-time state in `renderer.ts`.
- [x] Add one `PortalManager` per document, active only while something is open.
- [x] Create the per-widget portal layer on first use and release it when empty.
- [x] Run the native scroll policy from the same manager.
- [x] Add the two scroll settings and defaults.

## Acceptance checks

- [x] `npm run typecheck` passes.
- [x] `npm test` passes.
- [x] Existing browser lifecycle checks pass.
