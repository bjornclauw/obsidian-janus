---
title: Fate of the string-dispatch layer
summary: Should executeApi disappear or stay as a test seam after the API surface is collapsed?
status: resolved
blocked_by: none
type: choice
options:
  - Remove it; tests call typed methods directly
  - Keep executeApi as a thin test-only seam
---

# Fate of the string-dispatch layer

## Question

After `createWidgetApi` calls typed methods directly, what happens to `executeApi(method, args)`? Nothing in production calls it with a string — only the tests use it as their seam.

## Why it matters

Decides how api.test.js is rewritten and whether the method-name switch (a second definition of every API method) survives. Removing it gives one definition per method and full type checking; keeping it preserves the existing test style at the cost of the duplicate layer.

## Answer

Remove it; tests call typed methods directly.

## Comments

- 2026-11-11 Answered on the dashboard: remove the string-dispatch layer; tests call typed methods directly.
