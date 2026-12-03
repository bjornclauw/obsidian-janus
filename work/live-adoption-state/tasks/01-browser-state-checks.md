---
title: Add browser checks for focus, selection and scroll
summary: Prove that a widget's own config save loses focus, caret and inner scroll before the fix
status: done
blocked_by: none
review_status: reviewed
created: 2026-12-02
last_reviewed: 2026-12-03
---

# Add browser checks for focus, selection and scroll

## Context from the plan

**Goal:** The browser suite fails when the live host keeps its DOM but loses interaction state.

**Covers:** [Plan](../plan.md) desired behavior and acceptance checks.

**Current behavior:** The harness checks the host and script runs, but the dialog check only
passes because the portal keeps dialogs outside the host. A plain input and scroll container
inside the widget are not covered.

**Out of scope:** The production fix; that is task 02.

## What to build

- Add a `stateDuringSave` scenario to `test/browser/run.mjs`.
- After the widget mounts, inject into its Shadow DOM:
  - an input with a known value and selection range;
  - a scroll container with enough content and a known `scrollTop`.
- Focus the input, set the selection, scroll the container, then trigger the widget's own
  save through the existing ArrowRight-on-handle path.
- Assert after the save:
  - exactly one host and the same host;
  - `scriptRuns === 0`;
  - the input is focused and the selection range is unchanged;
  - the scroll container has the same `scrollTop`;
  - the note content still has two cards.
- Keep the existing frame sampling and add assertions for the atomic and detached orders:
  `emptyFrames === 0` and a stable content-below offset. Do not fail old-first or unload-first
  for the known layout gap; report their values in the table.
- Add the scenario to `CHECKS` with explicit focus/scroll expectations.
- Run `npm run test:browser` and confirm the new scenario fails before the production change.

## Acceptance checks

- [x] The new scenario is present and runs in all four render orders.
- [x] It fails on focus and scroll before task 02.
- [x] The existing scenarios still pass.
- [x] `npm test` passes.

## Tests

- `npm run test:browser` with the new scenario.
- `npm test`.

## Documents to check

- `test/browser/README.md`: add the scenario to the coverage description in task 03.

## Comments

- 2026-12-02 Added `stateDuringSave` with a non-portalled input and scroll container. Before the fix it failed with `focus lost; scroll 0` in the atomic order. It also resets frame sampling after installing the probe so the probe's own height change is not reported as a save jump.

