---
title: Task order and scope
summary: One feature, API surface first, then the module split, duplications folded in
status: resolved
blocked_by: none
type: choice
options:
  - API first, then split, duplications folded in
  - Split main.ts first, then collapse the API surface
  - Only the API surface for now
---

# Task order and scope

## Question

All three candidates (API surface, module split, small duplications) are planned. Which order, and are they one feature with ordered tasks?

## Why it matters

Collapsing the API surface shrinks the dispatch layer before the split, making the split smaller and its review easier. Doing the split first touches the same lines twice. The duplications are folded into whichever task touches that code, so no separate task is needed.

## Answer

API first, then split, duplications folded in.

## Comments

- 2026-11-11 Answered on the dashboard: one feature, API surface first, then the module split; duplications folded into the tasks that touch them.
