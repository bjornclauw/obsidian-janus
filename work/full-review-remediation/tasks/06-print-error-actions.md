---
title: Hide error actions in print
summary: Make the existing print-safe class effective in the light DOM and mark generic error actions.
status: done
blocked_by: none
phase: none
review_status: reviewed
created: 2026-12-05
last_reviewed: 2026-12-05
---

# Hide error actions in print

## Context

`DESIGN.md` says controls do not print. OpenUI error actions carry `janus-no-print`, but the
light-DOM stylesheet never hides that class. The generic invalid-widget actions have no print
class at all.

## What to build

- Add `.janus-no-print` to the print hide rule in `styles.css`.
- Add `janus-no-print` to the generic error action row in `renderer.ts`.
- Keep the error text and card itself printable.

## Acceptance checks

- [x] OpenUI error actions are hidden in print.
- [x] Generic invalid-block actions are hidden in print.
- [x] The error message still prints.
- [x] `npm test` passes.

## Comments

- 2026-12-05 Implemented: .janus-no-print is hidden in print and the generic actions carry it. Covered by the browser print-media probe.
