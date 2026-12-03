---
title: Preserve interaction state across the move
summary: Capture focus, caret, selection and inner scroll before the write and restore them after the host is placed
status: done
blocked_by: 01-browser-state-checks.md
review_status: reviewed
created: 2026-12-02
last_reviewed: 2026-12-03
---

# Preserve interaction state across the move

## Context from the plan

**Goal:** Make the new browser scenario pass without changing the adoption match.

**Covers:** [Plan](../plan.md) desired behavior and acceptance checks.

**Current behavior:** `attach` calls `placeWhenConnected`, which appends the host after the new
container is connected. The old container was already detached, so focus and scroll are gone.

**Out of scope:** A parking layer that keeps the host connected for the whole gap; animations,
iframes and multi-pane adoption.

## What to build

- Add an interaction snapshot captured in `writeOwnConfig` before `setBlockConfig` starts the
  write:
  - the deep active element inside the host's Shadow DOM;
  - `selectionStart`, `selectionEnd` and direction for inputs and textareas;
  - a cloned range for contenteditable when the active element is one;
  - `scrollTop`/`scrollLeft` for scrollable elements inside the host, capped to a small list.
- Attach the snapshot to the `PendingWrite` that the write produces. Do not use a global
  last-focused value that could belong to another widget or pane.
- After `placeWhenConnected` actually places the host in the new container, restore:
  - focus with `focus({ preventScroll: true })` only when the captured element is still in the
    shadow root and current focus is `body` or the host;
  - selection/caret for the same element;
  - scroll offsets for elements still in the shadow root.
- Use `Element.moveBefore()` in `placeWhenConnected` when both the host and the new container
  are connected. Feature-detect it, wrap it in `try/catch` and fall back to `append()`.
- Keep the restore best-effort: stale elements, a deliberate focus change during the gap or a
  failed write must not throw or steal focus.
- External edits, config-editor writes and block-source edits still take the normal remount
  path with no snapshot.

## Acceptance checks

- [x] The task 01 scenario passes in atomic, detached, old-first and unload-first.
- [x] Same host, one host, `scriptRuns === 0` and the config update still happen.
- [x] Focus, caret/selection and scroll are restored.
- [x] External edit still remounts and runs the script once.
- [x] `npm test` and `npm run test:browser` pass.
- [x] No new timers or global state; the snapshot follows the pending write.

## Tests

- `npm run test:browser` all variants.
- `npm test`.

## Documents to check

- `docs/decisions/2026-12-02-keep-widget-mounted-after-its-own-write.md` in task 03.

## Comments

- 2026-12-02 Implemented in `src/renderer.ts`: the snapshot is attached to `PendingWrite`, `moveHost` uses `moveBefore` when both nodes are connected, and `restoreInteraction` restores focus, input selection and scroll after placement. Contenteditable ranges are captured best-effort. `npm run test:browser` passes all four render orders; `npm test` 76/76.

