---
title: Keep OpenUI Markdown hydration host-internal
summary: Packs get markdown.render and renderInline; hydrate stays a host lifecycle step
status: accepted
review_status: reviewed
created: 2026-12-05
last_reviewed: 2026-12-05
---

# Keep OpenUI Markdown hydration host-internal

## Choice

`ctx.openui.markdown` exposes `render` and `renderInline` to packs. `hydrate` remains a
host-internal step and is not added to the pack-facing v1 contract.

## Reason

The host owns the render order: it hydrates placeholders before injection and checks again after
mount. Giving packs a hydration hook would let them race that lifecycle and would enlarge a
contract that should stay small.

## Consequences

- The host continues to call its own hydration step.
- Pack-facing types and documentation should not advertise `hydrate`; the host may keep an
  internal bridge shape.
- Pack contract changes do not need a version bump for hydration.
