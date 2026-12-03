---
title: Update docs and record results
summary: Document the guard, trace and tests; keep the layout gap open and explicit
status: done
blocked_by: 02-trace-and-tests.md
review_status: reviewed
created: 2026-12-03
last_reviewed: 2026-12-03
---

# Update docs and record results

## Context from the plan

**Goal:** Leave the decision, research notes and browser README consistent with v2.

**Covers:** [Plan](../plan.md) documents and acceptance checks.

**Current behavior:** v1 docs describe the restore path but not the leave guard or trace.

**Out of scope:** Claiming the layout gap is fixed.

## What to build

- Update the decision note:
  - focus restore is cancelled by a deliberate leave;
  - the snapshot is refreshed at move time when the host is still connected;
  - add the `janus-trace` measurement instructions and keep the layout gap open.
- Update `research/2026-12-02-live-dom-adoption.md` with the v2 resolution and trace.
- Update `test/browser/README.md` with the contenteditable and click-away scenarios and the
  slow variant.
- Update the live demo hint: during the slow gap, clicking outside should keep focus outside.
- Run `npm test` and `npm run test:browser`; record results.
- Tick the plan and task acceptance checks and set `review_status: needs-review`.

## Acceptance checks

- [x] The docs describe the guard and trace accurately.
- [x] The layout gap stays marked open.
- [x] `npm test` and `npm run test:browser` pass.
- [x] The plan and tasks record the final results.

## Tests

- `npm test`.
- `npm run test:browser`.

## Documents to check

- The decision note, research note, browser README and demo hint.

## Comments

- 2026-12-03 Updated the decision note with the deliberate-leave rule, trace instructions and the open layout-gap section. Updated the research note, README, browser README and demo hint/toggle. `npm test` 76/76; `npm run test:browser` 29/29.

