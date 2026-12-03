---
title: Harden live adoption state preservation
summary: Add the deliberate-leave guard, move-time refresh, render-order trace and browser coverage for contenteditable and click-away
status: done
review_status: reviewed
created: 2026-12-03
last_reviewed: 2026-12-03
---

# Harden live adoption state preservation

## Goal

Keep the v1 restore path, but stop it from pulling focus back after the user deliberately
leaves, refresh the snapshot when the host is still connected, measure the real Obsidian render
order, and cover contenteditable and click-away in the browser suite.

## Current behavior

- v1 captures focus, selection/range and up to 20 scrolled elements (`MAX_SCROLL_REGIONS`) per
  widget write and restores them after the host moves.
- The restore guard only checks the current focus at restore time. A click-away to a
  non-focusable area looks like a move-induced blur and can pull focus back.
- Before v2, the state logic was inline in `renderer.ts`; it now lives in `src/preserve.ts`.
- The old-first/unload-first layout gap is documented but not measured in Obsidian.

## Desired behavior

- A deliberate pointerdown outside the widget, Tab out of it, or focusout to the rest of the
  note cancels focus restoration for that pending write. Scroll state is still restored.
- If the host is still connected at move time, refresh the snapshot from the live DOM instead
  of using the write-time one.
- A `janus-trace` switch logs the render order, whether the old host was still present, and the
  gap duration.
- The state helpers live in `src/preserve.ts`; `renderer.ts` wires them.
- The browser suite covers contenteditable selection and click-away cancellation.

## Tasks

- [x] [Task 01: Extract state helpers and add the leave guard](tasks/01-preserve-and-guard.md)
- [x] [Task 02: Add render-order trace and browser checks](tasks/02-trace-and-tests.md)
- [x] [Task 03: Update docs and record results](tasks/03-docs-and-review.md)

## Acceptance checks

- [x] v1 focus/selection/scroll restore still passes in all four render orders.
- [x] Clicking outside during the gap does not restore focus.
- [x] Contenteditable focus and selection are restored.
- [x] `janus-trace=1` reports old block presence and gap duration.
- [x] `npm test` and `npm run test:browser` pass.

## Testing notes

- Reuse the existing `stateDuringSave` scenario and the frozen vertical-cards fixture.
- Add a test-only slow old-first variant so a click can land in the gap.
- Keep the fast render orders in the default suite.

## Implementation notes

- Keep the per-write snapshot; do not replace it with a per-host focus tracker.
- The leave guard watches pointerdown, Tab and focusout while a pending write exists, and sets a
  `left` flag on that snapshot only when focus actually moves away.
- Use the host's owner document for listeners and active-element checks.
- `moveHost` returns how it moved so the trace can report `moveBefore` vs `append`.

## Out of scope

- Fixing the old-first/unload-first layout gap.
- IME composition, iframes, closed shadow roots and popout-window focus restoration.
- Replacing the v1 browser harness.

## Comments

- 2026-12-03 Implemented on `improvement/live-adoption-state-v2`. `src/preserve.ts` owns the per-write snapshot, deliberate-leave watcher and moveBefore path. `stateDuringSave` and `contenteditableDuringSave` pass in all four fast orders; `clickAwayDuringSave` on the slow old-first variant keeps focus outside. Trace logs `render arrived` and `moved` with gap duration. `npm test` 76/76; `npm run test:browser` 29/29. The layout gap remains open; the trace is the next measurement step.
- 2026-12-03 Later v5/v6 work extended the suite; current counts are `npm test` 80/80 and `npm run test:browser` 62/62.
