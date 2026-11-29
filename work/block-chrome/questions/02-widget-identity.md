---
title: How should the block header show the widget identity as editor chrome?
summary: Choose how widget: <id> reads in the Live Preview header without competing with the widget
status: resolved
type: choice
topic: ui
options:
  - Quiet caption
  - Label column
  - Identity chip
sketches:
  - ../sketches/02-widget-identity-caption.html
  - ../sketches/02-widget-identity-columns.html
  - ../sketches/02-widget-identity-chip.html
created: 2026-11-29
updated: 2026-11-29
---

# How should the block header show the widget identity as editor chrome?

## Question

In Live Preview, the header now prefixes the identity with `widget:`, but the bold white id still reads like a widget heading. How should the identity be styled so it is immediately recognisable as editor chrome, while staying quieter than the widget content?

All options use the `widget:` prefix, show `widget: inline block` for inline blocks, and keep the status dot, asset/error badge, actions and `</>`.

## Why it matters

The quiet caption has the least visual weight, so the strip and the action icons carry the chrome signal; at a glance, the id can still be mistaken for content. The label column adds a separate `widget:` field and divider, which reads as a property without much extra weight. The identity chip is the clearest control signal, but it is the most visually present of the three.

## Answer
Label column
## Comments
2026-11-29 - but then drop the :
