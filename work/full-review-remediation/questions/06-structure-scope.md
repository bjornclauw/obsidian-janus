---
title: Should the deferred structure refactors be part of this remediation?
summary: Choose whether batch 3+4 stays bug/docs/CI focused or includes the larger extractions
status: resolved
type: choice
options:
  - Keep the structure refactors separate
  - Include selected refactors
  - Include all structure items
created: 2026-12-05
updated: 2026-12-05
---

# Should the deferred structure refactors be part of this remediation?

## Question

The review also found larger structure work: splitting `openui.ts`, extracting the
`WidgetRenderer` chrome/adoption logic, a document-listener hub, and an asset-resolver cleanup.
Should those ride with batch 3+4?

## Why it matters

Keeping them separate keeps the bug fixes and docs/CI changes reviewable and the browser matrix
meaningful. Selected refactors can be added one at a time. Including all of them turns this into a
large rewrite with a much higher regression risk.

## Answer
Keep the structure refactors separate
