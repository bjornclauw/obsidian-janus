---
title: What should an OpenUI block do when a state or validation re-render fails?
summary: Choose the failure UX before changing the re-render path
status: resolved
type: choice
topic: ui
options:
  - Replace with the error card
  - Keep the last good UI with an error badge
  - Revert the state change and show a notice
created: 2026-12-05
updated: 2026-12-05
---

# What should an OpenUI block do when a state or validation re-render fails?

## Question

An initial OpenUI render failure shows the error card. A failure during a state or validation
re-render currently keeps the old markup and only sets an error badge. What should happen next?

## Why it matters

Replacing the UI with the error card is consistent with first render and makes a broken program
obvious, but a dashboard can disappear during an interaction. Keeping the last good UI preserves
context but can show stale values. Reverting the state change is forgiving, but it can hide a
pack bug and needs a rollback path.

## Answer
Replace with the error card
