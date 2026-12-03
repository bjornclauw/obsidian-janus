---
title: Reuse the block header across adoption
status: done
created: 2026-12-03
review_status: reviewed
last_reviewed: 2026-12-03
---

# Reuse the block header across adoption

## Goal

Keep the same Janus header node across a widget's own write, so the header and its box do not
flash while Obsidian rebuilds the block.

## Changes

- [x] Add a `headerDuringSave` browser check that marks the current `.janus-block-chrome` node, triggers a widget write, and asserts the same node is still connected and in the `ok` state.
- [x] Run the check in atomic, detached, overlap, old-first and unload-first orders.
- [x] Check header continuity per animation frame, not only the final node.
- [x] Use a realistic Live Preview `.cm-scroller` fixture and check `absolute` mode, the `.cm-scroller` container, hover opacity and fractional final position.
- [x] Click **Copy source** after adoption and check it copies the newly saved config, proving the action handlers were rewired.
- [x] Reuse the existing header DOM on adoption instead of creating a new one.
- [x] Remove the freshly built header's DOM and unload its child before adoption; the unused child reference stays in the render context until the block is replaced (bounded, not a leak).
- [x] Rewire the reused header's actions to the new block context.
- [x] Protect the old header when its block unloads during the widget's own write.
- [x] Start holding the header when the write starts, before Obsidian removes the old block.
- [x] Insert a hidden placeholder so the header's height and margins do not collapse in the old block.
- [x] Hold the header in the nearest positioned editor ancestor (normally `.cm-scroller`) in `absolute` mode; fall back to a fixed body layer only when there is no positioned ancestor.
- [x] Move the reused header into the new block only when that container is connected.
- [x] Capture the current hover opacity and keep it across the move.
- [x] Keep that opacity until the pointer moves or a short fallback, then restore the normal hover transition.

## Acceptance checks

- [x] The final-node header check fails on the pre-fix v5 build in all five orders.
- [x] The continuity check fails on the reuse-only build in old-first and unload-first.
- [x] The header check passes after the hold fix in all five orders.
- [x] Existing lifecycle, native-panel, scroll-setting, many-widget and two-portal checks pass.
