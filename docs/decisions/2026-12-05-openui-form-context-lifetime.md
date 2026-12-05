---
title: Prune OpenUI form contexts after a full render with no registered fields
summary: Preserve validation errors across normal re-renders, then discard a form that truly disappeared
status: accepted
review_status: reviewed
created: 2026-12-05
last_reviewed: 2026-12-05
---

# Prune OpenUI form contexts after a full render with no registered fields

## Choice

Keep a form's context through the render and mount phase. After the render completes, drop any
form context that has no registered fields.

## Reason

A full-body re-render unmounts and remounts every form, so clearing on unmount would wipe visible
validation errors while the user is still editing. A deferred prune preserves errors through the
normal cycle and removes rules and errors for a form that is genuinely gone.

## Consequences

- The runtime needs a render epoch or equivalent marker so it can tell “not mounted yet” from
  “removed”.
- Cleanup runs after mount, never directly in a field or form unmount callback.
- A conditional form that disappears loses its validation state; a form that returns later starts
  fresh.
- Tests should cover a conditional form and an error that survives a normal re-render.
