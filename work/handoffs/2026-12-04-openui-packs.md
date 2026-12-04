---
title: OpenUI pack integration
summary: Pack loader, native renderers, prompt, hot reload and a test pack are shipped on improvement/openui-packs; the official pack download and visual component gaps remain.
type: handoff
status: done
created: 2026-12-04
feature: openui-integration
---

# OpenUI pack integration

## What the user wants

OpenUI Lang written by a web agent should paste into a `janus` code block and render natively in Obsidian.

- Official OpenUI vocabulary, not a Janus subset.
- No React. Janus core stays small.
- Components come from vault packs, not core code.
- Static dashboards first, then interactivity and vault access.
- No sandbox: packs run with the same trust as widgets.
- Themes must remain native through Obsidian CSS variables.

See [the OpenUI integration guide](../../docs/openui-integration-guide.md) and
[the plan](../openui-integration/plan.md).

## Where the work is

Branch: `improvement/openui-packs`, based on `improvement/janus-v6`.

Commits on this branch:

- `bb9bf5c` — switch OpenUI core to pack-owned components.
- `5108b71` — pack loader, schema merge, static + mount renderer contract.
- `2f7e8e0` — charts, table, Settings open/reload, native theming.
- `2d10509` — prompt generated from installed packs; column layout fix.
- `9e7e6e6` — hot reload for widgets and packs.
- `09b1a17` — browser smoke test; removed the pack reload command.

Implemented:

- `@openui` parsing, config handling, block identity and lifecycle.
- `Janus/openui/packs/<id>/` with `pack.json`, `render.js`, `style.css`.
- Manifest validation, component collision checks, schema merge, `lang-core` parser.
- Static renderers and interactive `mount` renderers with cleanup.
- Missing-renderer placeholders; pack load errors shown in the block.
- Settings → OpenUI components: open packs folder and reload.
- **Janus: copy OpenUI component prompt** built from installed packs.
- Hot reload for `Janus/openui/packs` and `Janus/widgets`, with Live Preview CM6 refresh and reading-view rerender.
- Native theme inheritance and theme-aware pack CSS.

Test pack: `examples/openui-test-pack/`, installed in the vault at
`Janus/openui/packs/janus-test/`.

Components in the test pack: `Stack`, `Card`, `CardHeader`, `TextContent`,
`MetricIndicatorInline`, `Button`, `BarChart`, `LineChart`, `PieChart`, `Series`,
`Table`, `Col`.

## Decisions and constraints

- Exact official component names and props; no Janus subset.
- Janus core owns no OpenUI component names, schemas or renderers.
- The official pack is a native port of the official React vocabulary; React never ships.
- Pack CSS owns component styling; no per-block CSS.
- The prompt reflects only installed packs.
- `@openuidev/lang-core` + zod stay in `main.js` for now (~643 KB). Runtime hot-loading
  or a smaller parser is later work.
- Official pack download is still open because the pack source and Obsidian's
  "no installing/updating dependencies" policy need a decision.
- `@markdown` should not become a static block mode; a dynamic Markdown bridge
  (`janus.markdown.render` / OpenUI `Markdown` component) is the recommended easy win.

## Verification

- `npm test` — 87/87.
- `npm run test:browser` — 62/62.
- `npm run test:browser:smoke` — 3/3.
- `npm run typecheck` — passed.
- Headless Chromium checked pack loading, CSS, static markup, chart SVG, table rows,
  mount cleanup and a real button click.
- Latest `main.js`, `styles.css`, `manifest.json` and test pack were published to
  `C:\Users\Bjorn\Documents\werk-vault\.obsidian\plugins\janus` and the vault pack folder.
- The final Live Preview hot-reload build has **not** been manually confirmed in Obsidian yet.

Vault notes created for testing (outside this repo): `Janus OpenUI demo.md`,
`Janus OpenUI vs inline demo.md`, `Janus OpenUI prompt preview.md`, and the user's
`OpenUi_vs_inline.md`.

## What remains

1. **Official pack and download**
   - Decide where the official pack lives: bundled, catalogue download, or manual install.
   - Add the Settings download/install action.
   - Replace `janus-test` as the normal pack; keep the test pack as a fixture.
   - Confirm the Obsidian policy approach before shipping auto-download.

2. **Close the visual gaps**
   - `Tag` for table status pills.
   - KPI card pattern (`MetricCard`/`Kpi`, or a prompt rule to wrap metrics in `Card`).
   - Chart y-axis/grid labels, `xLabel`/`yLabel`, `height`, donut centre total and side legend.
   - Add dashboard layout examples to the generated prompt.

3. **Manual verification**
   - Confirm the latest pack CSS and Live Preview hot reload in Obsidian.
   - Then mark the manual verification item in the plan done.

4. **Later**
   - Actions, state, Query/Mutation and the Janus API bridge.
   - Named OpenUI widgets.
   - Runtime weight: lazy runtime or a smaller parser.

## Research for later

Two investigations recommended:

- Dynamic Markdown bridge first: `janus.markdown.render` plus an OpenUI `Markdown`
  component using Obsidian's `MarkdownRenderer`.
- Writable dashboard recipes/components (read-only query/table and forms writing
  frontmatter) instead of new query/form DSLs.
- Refactor the internal `parseBlock` dispatch before opening a third-party mode registry.

Avoid new modes for static `@markdown`, `@mermaid`, `@math`, `@svg`, `@chart`,
`@embed`, `@query`, `@form`, Canvas or Bases.

## Next useful action

Decide the official pack source and add the Settings download/install action. If that
decision is blocked, implement the Markdown bridge as the next small vertical slice.

## Files to start with

- `docs/openui-integration-guide.md`
- `work/openui-integration/plan.md`
- `src/openui-pack.ts`
- `src/openui.ts`
- `src/renderer.ts`
- `src/main.ts`
- `src/settings.ts`
- `examples/openui-test-pack/`
- `test/main.test.js`
- `test/browser/run.mjs`
- `test/browser/smoke.mjs`

Commands: `npm test`, `npm run test:browser:smoke`, `npm run test:browser`,
`npm run typecheck`.

`work/selftest-widget/` is untracked user work and is not part of this feature.
