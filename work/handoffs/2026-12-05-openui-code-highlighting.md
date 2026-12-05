---
title: OpenUI code highlighting for the pack agent
summary: Janus now supplies ctx.openui.highlight through Obsidian Prism and scoped token CSS; the pack should verify CodeBlock, add a visual example/test, and not duplicate the token styles.
type: handoff
status: done
created: 2026-12-05
feature: openui-integration
---

# OpenUI code highlighting for the pack agent

## Completed

The pack agent picked this up in `a14a255`:

- `CodeBlock` uses `ctx.openui.highlight` and keeps the escaped fallback.
- The showcase example uses a TypeScript `CodeBlock`.
- The workbench has a preview-only `highlight` mock and token colours.
- `test/mount.test.mjs` covers token HTML and copy behaviour.
- The pack stylesheet still owns no token colours.
- The contract host note now says Janus provides all four optional bridges; corrected during
  this handoff review.

Plugin verification before handoff: `npm test` 103/103, `npm run test:browser:openui` pass,
`npm run test:browser:smoke` 3/3.

Remaining: install the newer pack artifact and plugin build in the test vault and confirm the
showcase `CodeBlock` visually in Reading view and Live Preview.

## What the user wants

The OpenUI `CodeBlock` component should show syntax colours in Obsidian, matching the Markdown
code-block rendering, without the pack owning a second highlighter or token stylesheet.

## What changed in Janus

In the `obsidian-janus` working tree on `improvement/openui-packs` (commit pending; read the
working tree directly until the plugin commit lands):

- `ctx.openui.highlight(code, language)` is now implemented.
- Janus loads Obsidian's Prism once (`loadPrism`) and highlights synchronously before the block
  markup is injected.
- Unknown languages fall back to escaped code; the block still renders.
- Scoped Prism token CSS is injected into the OpenUI shadow and uses Obsidian's `--code-*`
  variables. It also covers code blocks inside `MarkdownRenderer`.
- The bridge remains optional in the pack contract; Janus is one host that provides it.

Key files in `obsidian-janus`:

- `src/highlight.ts` — Prism loader, language aliases and escape fallback.
- `src/openui-host.ts` — `highlight` host bridge and token CSS.
- `src/renderer.ts` — awaits Prism before creating the OpenUI host.
- `docs/openui-runtime-contract.md` — updated capability note.

## What the pack should do

The production `CodeBlock` renderer already calls `ctx.openui.highlight` and wraps the result in
`<pre><code>`, so no production renderer change is expected. Please verify and cover it:

1. Confirm `CodeBlock` renders the returned token HTML unchanged and that the Copy button still
   copies `props.codeString`.
2. Add or confirm a showcase example with a language that produces visible tokens (for example
   `CodeBlock("typescript", "const answer: number = 42;")`).
3. If the pack preview/workbench mock has its own `ctx.openui` object, add a `highlight` mock or
   document that the preview stays escaped until the mock provides one. Do not copy the plugin's
   Prism implementation into the pack.
4. Do not add `.token.*` colours or `--code-*` fallbacks to the pack stylesheet. The host owns
   token CSS; duplicating it would fight the active Obsidian theme.
5. Update `contract/openui-runtime-v1.md` only if the host-support note needs to say Janus
   provides `highlight`. Keep the method optional for other hosts.

## Constraints

- The pack stays renderer-only: no Prism dependency, no highlighting code in the pack.
- Do not edit `obsidian-janus` from the pack repository.
- Keep token CSS out of `style.css`; code colours must follow the host theme.
- The no-DOM-fallback rule still applies. `CodeBlock` uses `ctx.openui.highlight` only; without
  it, it keeps the escaped-code fallback.

## Verification

Pack side:

- `npm run preview` with the workbench mock, or install the pack in the vault and open the
  showcase example.
- Check keyword/string/number/comment colours in both dark and light themes.
- Check a `typescript`, `javascript` and an unknown language.
- Confirm the copy button copies the original code.

Plugin side (already run when handing off):

- `npm test` — 103/103
- `npm run test:browser:openui` — pass, including a pinned `CodeBlock` token assertion
- `npm run test:browser:smoke` — 3/3

## Files to start with

Pack:

- `src/renderers/content.js` (`CodeBlock`)
- `examples/component-showcase.md`
- `style.css` (verify no token colours)
- `contract/openui-runtime-v1.md`
- `workbench/` preview mock

Plugin reference:

- `src/highlight.ts`
- `src/openui-host.ts`
- `docs/openui-runtime-contract.md`

## Next useful action

Open the showcase `CodeBlock` example in the vault and confirm the tokens are coloured. If the
workbench mock hides the result, add a small `highlight` mock there, then record the visual check
in the pack's test notes.
