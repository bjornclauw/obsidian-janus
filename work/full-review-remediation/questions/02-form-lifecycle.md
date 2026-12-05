---
title: When should an OpenUI form's validation state be discarded?
summary: Choose how to prune stale forms without clearing errors during a normal re-render
status: resolved
type: choice
topic: ui
options:
  - After a full render with no registered fields
  - Keep it for the block lifetime
  - Immediately when the form unmounts
created: 2026-12-05
updated: 2026-12-05
---

# When should an OpenUI form's validation state be discarded?

## Question

Every OpenUI state or validation change re-renders the whole block, so forms unmount and remount.
A form that is genuinely removed should not keep validating invisible fields. When should its
context be dropped?

## Why it matters

A deferred prune after the render completes preserves errors across normal re-renders and still
clears a form that really disappeared. Keeping contexts for the block lifetime is simpler but
leaves stale rules and errors. Pruning immediately on unmount would clear validation errors on
every full-body re-render, so the error would disappear while the user is still editing.

## Answer
After a full render with no registered fields
