---
title: How should the Janus block header show identity, status, assets and actions?
summary: Choose the header structure for Live Preview before implementing the block chrome
status: resolved
type: choice
topic: ui
options:
  - Compact single row
  - Two-line metadata header
  - Hover-reveal rail
sketches:
  - ../sketches/01-header-compact.html
  - ../sketches/01-header-stacked.html
  - ../sketches/01-header-hover.html
created: 2026-11-29
updated: 2026-11-29
---

# How should the Janus block header show identity, status, assets and actions?

## Question

In Live Preview, each `ui` block needs a place for its identity (`Inline` or widget id), error/status, local-asset dependency and actions (save as widget, show widget folder, edit block). What should that header look like?

All options keep the header out of reading view and PDF export.

## Why it matters

The compact row is fastest to scan and keeps the widget close to the top, but it has the least room for paths and asset names. The two-line header makes the widget path and asset files explicit, but costs vertical space and makes simple blocks feel heavier. The hover-reveal rail is the quietest at rest and keeps the widget’s top edge clean, but identity and actions are hidden until hover or keyboard focus.

## Answer
Compact single row
