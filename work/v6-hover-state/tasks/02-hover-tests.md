---
title: Cover hover survival in the browser suite
status: done
created: 2026-12-03
review_status: reviewed
last_reviewed: 2026-12-03
---

# Cover hover survival in the browser suite

## Changes

- [x] Unit test the `:hover` rewrite, including `:not(:hover)` and `@media (hover: hover)`.
- [x] Add `hoverDuringSave` to the browser suite.
- [x] Hover a card, trigger a full card re-render, and assert the new card has `.janus-hover`.
- [x] Assert the tools stay at opacity 1 after the save.
- [x] Add hover tools to the frozen card fixture so the test uses the real controls.

## Acceptance checks

- [x] `hoverDuringSave` passes.
- [x] The full browser suite passes.
