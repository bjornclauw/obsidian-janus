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
- [ ] Implement the pack format and loader from the design guide.
- [ ] Create the first manual official pack with the initial component selection.
- [ ] Add Settings → OpenUI components with the official-pack download option.
- [ ] Verify an `@openui` block in Obsidian (manual).

## Review and verification

Two independent reviews checked the integration. Fixed: OpenUI blocks were excluded from live adoption, `hasInlineConfig` was misleading for OpenUI, `JanusRoot([...])` failed because an optional title took the first positional argument (titles are now required; `""` omits the heading), render errors could return markup, the root component was not enforced, and the invalid-block card only offered `@inline`.

`npm test` passes 84 unit tests after removing the built-in component tests. `npm run typecheck` passes. The production `main.js` is now about 86 KB because core no longer imports the OpenUI parser; the pack loader will bring `lang-core` and `zod` back when it lands. The dependency's install-time telemetry was documented with an opt-out; the bundled plugin sends none.

Published `main.js`, `styles.css` and `manifest.json` to `C:\Users\Bjorn\Documents\werk-vault\.obsidian\plugins\janus`, with pre-OpenUI and pre-chart backups of `main.js` and `styles.css`. Added `Janus OpenUI demo.md` at the vault root with six `@openui` blocks, including bar, line, donut and sparkline examples; all six parse and render in the Node check. Rendering inside a real Obsidian note remains a manual check.

## Result

Result: not recorded
