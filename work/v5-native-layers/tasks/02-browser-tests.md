---
title: Extend the browser suite for native layers
status: done
created: 2026-12-03
review_status: reviewed
last_reviewed: 2026-12-03
---

# Extend the browser suite for native layers

## Goal

Cover the native reopen path and the two scroll settings in the existing harness.

## Changes

- [x] `nativePopoverDuringSave`: native popover, focused field and selection survive a write.
- [x] `nativeDialogDuringSave`: modal dialog stays open and modal, focus and selection survive.
- [x] `nativeScrollSettings`: menus close by default; dialogs only when enabled; menus stay when disabled.
- [x] `portalScrollSettings`: the same switches on portalled menus and dialogs.
- [x] `twoPortals`: idle widgets have no layer; two open portals use two layers and one manager; scroll/click/Escape route correctly.

## Acceptance checks

- [x] New checks pass in the atomic, detached, old-first and unload-first orders.
- [x] The full browser suite passes.
