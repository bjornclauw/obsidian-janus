---
title: OpenUI integration
status: active
review_status: needs-review
created: 2026-12-04
---

# OpenUI integration

## Goal

Add an experimental OpenUI Lang rendering mode to Janus v6 while preserving classic HTML/CSS/JavaScript widgets and the existing native Shadow DOM lifecycle.

## Scope

- Parse `@openui` blocks in `janus` code fences.
- Use `@openuidev/lang-core` for OpenUI Lang parsing and schema validation.
- Render a deliberately limited Janus component library with native DOM markup.
- Keep generated text escaped and component names allow-listed.
- Provide a copyable component-library prompt and a working note example.
- Preserve block config editing and normal Janus cleanup behavior.
- Keep theming native: widgets and packs use Obsidian CSS variables in the existing Shadow DOM, so theme and light/dark changes apply without extra work.

The visual Workbench, model-provider integration, streaming, Query/Mutation, actions and state bindings are future work, not part of this first patch.

## Design guide

Implementation follows [the OpenUI integration guide](../../docs/openui-integration-guide.md). It supersedes the prototype component set: the official pack will use the exact official OpenUI names and props, and Janus core will own no component implementations.

## Tasks

- [x] Add OpenUI block parsing and identity.
- [x] Add a native renderer and initial component registry.
- [x] Integrate the renderer with the existing widget lifecycle.
- [x] Add prompt-copy command, documentation and example.
- [x] Add native SVG chart components: `BarChart`, `LineChart`, `DonutChart` and `Sparkline`.
- [x] Address review findings: live adoption, config detection, required titles, error handling, marker insertion and the inline-block settings gate.
- [x] Install dependencies, run the typecheck, unit suite and browser lifecycle suite.
- [x] Publish the build to the `werk-vault` Janus plugin folder and add `Janus OpenUI demo.md` with chart examples.
- [x] Remove the built-in OpenUI components from core; an `@openui` block now reports that packs are unavailable.
- [x] Implement the pack format, loader, schema merge and static + mount renderer contract.
- [x] Create a manual plain-JS test pack with `Stack`, `Card`, `CardHeader`, `TextContent`, `MetricIndicatorInline`, `Button`, `BarChart`, `LineChart`, `PieChart`, `Series`, `Table` and `Col`.
- [x] Add Settings → OpenUI components with open-folder and reload actions.
- [x] Restore the prompt-copy command, generating the prompt from installed packs.
- [x] Watch the packs folder and auto-reload changed packs; keep the manual command as a fallback.
- [x] Watch `Janus/widgets` too, so widget file changes rerender open notes without a command.
- [x] Keep native theming: pack CSS uses Obsidian variables and the shared Shadow DOM, so theme changes apply automatically.
- [ ] Add the official-pack download action when a pack source exists.
- [ ] Verify the pack test note in Obsidian (manual).

## Review and verification

Two independent reviews checked the integration. Fixed: OpenUI blocks were excluded from live adoption, `hasInlineConfig` was misleading for OpenUI, `JanusRoot([...])` failed because an optional title took the first positional argument (titles are now required; `""` omits the heading), render errors could return markup, the root component was not enforced, and the invalid-block card only offered `@inline`.

Theming is native for both classic widgets and OpenUI packs: Obsidian's CSS custom properties inherit through the Shadow DOM, so installing or switching a theme updates both without a re-render. Pack CSS uses the same `var(--...)` variables as classic widgets.

`npm test` passes 87 unit tests, including a fake-vault end-to-end check of the pack loader, static rendering, the mount contract, prompt generation, missing-component placeholders and collision validation. `npm run test:browser` passes 62 lifecycle checks. `npm run typecheck` passes. The production `main.js` is about 643 KB because the pack loader and prompt generator import `lang-core` and `zod`.

Pack hot reload is automatic: vault events under `Janus/openui/packs` are debounced, the cached runtime is reset and open Markdown previews are rerendered. The same watcher pattern rerenders open notes when files under `Janus/widgets` change. Reading mode uses `previewMode.rerender(true)`; Live Preview forces a CM6 edit refresh with selection and scroll preserved. The redundant command-palette reload entry was removed; Settings still has a Reload button.

Published `main.js`, `styles.css` and `manifest.json` to `C:\Users\Bjorn\Documents\werk-vault\.obsidian\plugins\janus`, with a pre-pack-loader backup. Installed the `janus-test` pack under `Janus/openui/packs/janus-test` and expanded `Janus OpenUI demo.md` with charts and a table. Added `Janus OpenUI vs inline demo.md`, pairing each OpenUI example with an `@inline` block using the same markup, shared stylesheet and button script; all four pairs match the pack-rendered markup. A headless Chromium check confirmed the loader, pack CSS, static markup, chart SVG, table rows, mount cleanup and a real button click. Rendering inside Obsidian remains a manual check.

## Result

Result: not recorded
