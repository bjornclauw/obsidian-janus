---
title: Replace a failed OpenUI re-render with the error card
summary: A state or validation re-render that fails shows the same error card as the first render instead of keeping stale UI
status: accepted
review_status: reviewed
created: 2026-12-05
last_reviewed: 2026-12-05
---

# Replace a failed OpenUI re-render with the error card

## Choice

When an OpenUI state or validation change produces an evaluation or render error, replace the
block content with the existing OpenUI error card and set the block chrome to the error state.
Do not keep the last good markup.

## Reason

The first render already uses the error card. Using the same surface on a re-render makes a
broken program obvious, avoids showing values that no longer match the store, and gives the user
the structured diagnostics and recovery actions in one place.

## Consequences

- Re-render failures must carry the same diagnostics as first-render failures.
- The failed action is not rolled back; the state change remains and the user can reset or edit
  the program.
- A transient failure replaces the dashboard, which is the accepted cost of not showing stale
  values.
- Tests should cover a re-render error and the error-card actions.
