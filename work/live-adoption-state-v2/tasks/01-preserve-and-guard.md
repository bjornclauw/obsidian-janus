---
title: Extract state helpers and add the leave guard
summary: Move capture/restore/move into src/preserve.ts and cancel focus restore when the user deliberately leaves
status: done
blocked_by: none
review_status: reviewed
created: 2026-12-03
last_reviewed: 2026-12-03
---

# Extract state helpers and add the leave guard

## Context from the plan

**Goal:** Keep the v1 per-write snapshot, but make it safe against a deliberate click-away.

**Covers:** [Plan](../plan.md) desired behavior and acceptance checks.

**Current behavior:** The restore guard only looks at the current focus at restore time. A
click on a non-focusable area leaves `body` focused and is indistinguishable from a
move-induced blur.

**Out of scope:** The layout gap and render-order trace; those are task 02.

## What to build

- Add `src/preserve.ts` with the state type, deep-active lookup, capture, restore, host move
  and a focus-leave watcher.
- The snapshot keeps a `left` flag. The watcher sets it when:
  - pointerdown lands outside the host;
  - Tab is pressed outside the host, or focus moves outside after Tab;
  - focusout goes to another part of the note;
  - focusout has no target and the host was still connected, then no deep active element is
    found in the next tick.
- Do not cancel on a pointerdown inside the host that leaves the field focused, and do not
  cancel a save that runs synchronously in the same event before focus moves.
- Wire the watcher to the pending write; dispose it when the pending is adopted, expires,
  fails or the widget is cleaned up.
- Refresh the snapshot at move time when the host is still connected; keep the `left` flag.
- Use the host's owner document for listeners and active-element checks.
- Keep `moveBefore` with the append fallback.

## Acceptance checks

- [x] `src/preserve.ts` owns capture/restore/move/watcher.
- [x] v1 `stateDuringSave` still passes in all four render orders.
- [x] A click-away marks the snapshot left and skips focus restore.
- [x] `npm test` and `npm run test:browser` pass.

## Tests

- Existing `stateDuringSave`.
- The click-away scenario added in task 02.

## Documents to check

- `docs/decisions/2026-12-02-keep-widget-mounted-after-its-own-write.md` in task 03.

## Comments

- 2026-12-03 Added `src/preserve.ts` with per-write capture/restore, moveBefore, and a deliberate-leave watcher. The watcher cancels focus on a pointerdown outside, Tab out, or focusout to the note; scroll offsets still restore. Existing state checks pass in all four orders.

