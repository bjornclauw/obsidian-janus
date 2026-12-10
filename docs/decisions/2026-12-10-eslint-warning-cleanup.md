---
title: ESLint warning cleanup
summary: Clear the Obsidian review warnings without dropping support for Obsidian 1.5 or weakening the trust boundary
status: accepted
review_status: needs-review
created: 2026-12-10
---

# ESLint warning cleanup

## Context

`npm run lint` runs `eslint-plugin-obsidianmd` in CI. The first run on `main` reported 92
warnings and no errors. Most came from four style rules; the rest were real review findings.
The Obsidian config forbids disabling its own rules, `no-alert`, `no-deprecated` and
`no-inner-html` with comments, so each finding needed a code change or a documented exception.

## Choice

- Render widget and pack markup with a `Range` contextual fragment in `src/markup.ts` instead
  of assigning `innerHTML`. The parsing context and inert-script behaviour are the same;
  `stripActiveContent` still runs first when JavaScript is off.
- Opening an external URL requires the host's `confirmExternal` callback. There is no
  `window.confirm` fallback: a host without a callback refuses to open the URL.
- Host timers use `window.setTimeout`/`window.clearTimeout`; lookups that belong to a specific
  window use `ownerDocument` or `activeDocument`.
- `@codemirror/state` is a declared dependency; it stays external in the bundle because
  Obsidian provides it.
- Destructive buttons use `setDestructive` when it exists and fall back to `setWarning` on
  Obsidian before 1.13.
- The imperative settings tab stays until `manifest.minAppVersion` moves to 1.13; the
  declarative settings API is required for settings search but is not available on 1.5.

## Consequences

- Four warnings remain: the two documented `new Function` calls, the `setWarning` fallback and
  the declarative settings-tab suggestion. CI stays green and no error is hidden.
- The external-link policy is stricter: a host that omits `confirmExternal` no longer opens
  links after a browser alert.
- Moving the minimum app version to 1.13 removes the button and settings exceptions; that is a
  separate release decision.
