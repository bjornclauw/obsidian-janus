---
title: Update the decision and regenerate the evidence
summary: Make the docs describe the restore behaviour and record the final test results
status: done
blocked_by: 02-preserve-interaction-state.md
review_status: reviewed
created: 2026-12-02
last_reviewed: 2026-12-03
---

# Update the decision and regenerate the evidence

## Context from the plan

**Goal:** Leave the decision, research notes and browser README consistent with the shipped
behaviour.

**Covers:** [Plan](../plan.md) documents and acceptance checks.

**Current behavior:** The decision note says focus and scroll survive; the live demo and the
new scenario show they were lost before the fix.

**Out of scope:** Rewriting the adoption design or proposing the parking layer.

## What to build

- Update `docs/decisions/2026-12-02-keep-widget-mounted-after-its-own-write.md`:
  - the host is moved with `moveBefore()` when possible, otherwise appended and restored;
  - focus, caret/selection and inner scroll are restored, not magically preserved;
  - old-first/unload-first can still show the layout gap before the new block renders;
  - set `review_status: needs-review`.
- Update `research/2026-12-02-live-dom-adoption.md` with the final state and link the new
  harness scenario.
- Update the correction in `research/2026-12-01-card-inline-editing.md` to say Janus restores
  focus and caret after the fix; keep the old-first caveat.
- Add the new scenario to `test/browser/README.md`.
- Run `npm test` and `npm run test:browser`; record the results.
- Tick the plan and task acceptance checks and set the tasks and plan to
  `review_status: needs-review`. Do not set `reviewed`; that is the user's action.

## Acceptance checks

- [x] The decision note no longer claims state is preserved without qualification.
- [x] The research notes and browser README match the implementation.
- [x] `npm test` and `npm run test:browser` pass.
- [x] The plan and task files record the final results.

## Tests

- `npm test`.
- `npm run test:browser` all variants.

## Documents to check

- The three files above, `test/browser/README.md`, `README.md` and `DESIGN.md`.

## Comments

- 2026-12-02 Updated the accepted decision note to describe `moveBefore`/append plus the focus, selection and scroll restore, and the old-first gap. Added the resolution to the live-adoption research note and corrected the card-editing note and browser README. The decision is `needs-review`.

