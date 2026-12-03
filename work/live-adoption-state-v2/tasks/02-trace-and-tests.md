---
title: Add render-order trace and browser checks
summary: Log the real render order and cover contenteditable and click-away cancellation
status: done
blocked_by: 01-preserve-and-guard.md
review_status: reviewed
created: 2026-12-03
last_reviewed: 2026-12-03
---

# Add render-order trace and browser checks

## Context from the plan

**Goal:** Make the layout-gap question measurable and prove the new guard.

**Covers:** [Plan](../plan.md) desired behavior and acceptance checks.

**Current behavior:** The harness simulates four render orders, but real Obsidian is not
measured. The new guard and contenteditable restore are untested.

**Out of scope:** Fixing the gap.

## What to build

- Add a `janus-trace` switch (`localStorage.setItem("janus-trace", "1")`). When on, log:
  - old container unloaded and whether the host was still in the document;
  - render arrived with ms since the write, host presence and `old block still present` or
    `old block already removed (gap)`;
  - moved with `moveBefore`/`append` and the gap duration.
- Keep the trace off by default and free of widget data.
- Add a `contenteditableDuringSave` browser scenario: focus, select text, save, assert focus
  and the selected text after adoption.
- Add a test-only slow old-first variant and a `clickAwayDuringSave` scenario: click outside
  during the gap, then assert the widget is adopted, the script did not rerun and focus was not
  restored.
- Keep the fast render orders in the default suite; run the slow guard scenario separately.
- Reset frame sampling after installing probes so their height change is not counted as a save
  jump.

## Acceptance checks

- [x] Trace output names old-block presence and gap duration.
- [x] Contenteditable focus and selection pass in all four fast orders.
- [x] Click-away during the slow gap leaves focus outside.
- [x] `npm run test:browser` passes with the new scenarios.
- [x] `npm test` passes.

## Tests

- `npm run test:browser`.
- `npm test`.

## Documents to check

- `test/browser/README.md`.
- The decision note in task 03.

## Comments

- 2026-12-03 Added the `janus-trace` switch, `contenteditableDuringSave`, a test-only `old-first-slow` variant, and `clickAwayDuringSave`. The full suite is 29/29 across the four fast orders plus the slow guard run. A trace check in the live demo logged `render arrived` and `moved` with `append`/`gapMs`.

