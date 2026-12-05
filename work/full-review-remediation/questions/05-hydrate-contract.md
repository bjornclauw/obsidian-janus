---
title: Should markdown.hydrate be part of the pack-facing v1 contract?
summary: Choose whether hydration is a host-internal step or a documented pack capability
status: resolved
type: choice
options:
  - Keep hydration host-internal
  - Add hydrate to the v1 contract
created: 2026-12-05
updated: 2026-12-05
---

# Should markdown.hydrate be part of the pack-facing v1 contract?

## Question

`ctx.openui.markdown` currently exposes `render`, `renderInline` and `hydrate`. The pack-facing
v1 contract documents only `render` and `renderInline`. The host calls `hydrate` itself before
injection and after mount. Should packs be able to call it?

## Why it matters

Keeping hydration host-internal keeps the pack contract small and prevents packs from racing the
host lifecycle. Adding it to v1 makes the exposed object honest but gives packs a lifecycle hook
they should probably not own.

## Answer
Keep hydration host-internal
