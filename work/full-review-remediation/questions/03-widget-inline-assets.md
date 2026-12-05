---
title: Should widget index.html support inline style and script blocks?
summary: Choose whether inline widget content is supported, warned about, or still ignored
status: resolved
type: choice
options:
  - Warn and keep the three-file contract
  - Support inline style and script content
  - Leave it silently ignored
created: 2026-12-05
updated: 2026-12-05
---

# Should widget index.html support inline style and script blocks?

## Question

The widget format is `index.html`, `style.css` and `script.js`. If an `index.html` contains an
inline `<style>` or `<script>`, Janus currently drops it silently. What should happen instead?

## Why it matters

A warning keeps the documented three-file contract and makes the loss visible. Supporting inline
content is convenient but adds a second CSS/JS path and an ordering question against `style.css`
and `script.js`. Leaving it silent is the current bug.

## Answer
Warn and keep the three-file contract
