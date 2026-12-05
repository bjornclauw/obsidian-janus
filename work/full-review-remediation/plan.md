---
title: Full review remediation
summary: Fix the high and medium findings from the full repository review, starting with write-policy and data-integrity issues.
status: done
review_status: reviewed
created: 2026-12-05
last_reviewed: 2026-12-05
---

# Full review remediation

## Goal

Resolve the high and medium findings from the full repository review without mixing in the
deferred structure refactors.

## Scope

- **Batch 1:** append/prepend size cap, frontmatter value/size validation, per-pack load isolation.
- **Batch 2:** metadata and state cloning, settings/date normalization, print-safe error actions.
- **Batch 3 (later):** OpenUI/renderer robustness after the re-render and form-lifecycle decisions.
- **Batch 4 (later):** documentation, test and CI coverage mediums.
- **Out of scope now:** `openui.ts` split, `WidgetRenderer`/chrome extraction, DocumentHub,
  asset-resolver unification, and the full `JanusApi` split. Those land as separate refactors.

## Decisions

- Frontmatter values stay JSON-shaped (nested objects and arrays allowed), but each update must
  be JSON-serializable and fit `maxWriteBytes`.
- A pack that fails to load is skipped with a warning; healthy packs still provide the runtime.
- Settings loaded from disk are normalized, including `vaultRoot` through `safePath`.
- Date parsing accepts ISO datetime prefixes but rejects invalid calendar parts and trailing junk.
- Print-safe controls use the existing `.janus-no-print` class in the light DOM stylesheet.

### Batch 3+4 choices

- OpenUI re-render failures: [decision note](../../docs/decisions/2026-12-05-openui-rerender-failure-ux.md).
- Form context lifetime: [decision note](../../docs/decisions/2026-12-05-openui-form-context-lifetime.md).
- Widget inline style/script: [decision note](../../docs/decisions/2026-12-05-widget-inline-style-script.md).
- Relative Markdown links: leave them to Obsidian; no delegation change.
- `markdown.hydrate`: [decision note](../../docs/decisions/2026-12-05-openui-markdown-hydrate-host-internal.md).
- Structure refactors: keep them out of this remediation; land them as separate reviewed changes.
- Node baseline: [decision note](../../docs/decisions/2026-12-05-node-24-baseline.md).

## Tasks

- [x] [01 Write-size caps](tasks/01-write-size-caps.md)
- [x] [02 Frontmatter validation](tasks/02-frontmatter-validation.md)
- [x] [03 Pack load isolation](tasks/03-pack-load-isolation.md)
- [x] [04 Metadata and state cloning](tasks/04-metadata-state-cloning.md)
- [x] [05 Settings and date normalization](tasks/05-settings-date-normalization.md)
- [x] [06 Print-safe error actions](tasks/06-print-error-actions.md)

## Verification

- `npm test`
- `npm run test:browser:smoke`
- `npm run test:browser:openui`
- `npm run test:browser` when the renderer path is touched
- Manual: append past the size cap, corrupt pack alongside the official pack, print preview with
  an OpenUI error card.

## Comments

- 2026-12-05 Batch 1 and 2 implemented. `npm test` 107/107, `npm run test:browser:smoke` 3/3,
  `npm run test:browser:openui` pass (including the print-media probe), `npm run test:browser`
  62/62. Batch 3 decisions and Batch 4 work remain open.
- 2026-12-05 Batch 3+4 question answers applied to the decisions section; implementation has not
  started.

## Result

Result: not recorded
