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

The official pack is built and released from the separate `janus-openui-pack` repository;
this repository owns the pack format, loader, prompt assembly and fixture tests. See
[the pack decision](../../docs/decisions/2026-12-04-official-openui-pack-repo.md).

The OpenUI runtime (state and bindings, actions, queries/mutations, streaming and form
validation) also lives in this repository; the pack stays renderer-only and will receive a
native `ctx.openui` contract. See
[the runtime decision](../../docs/decisions/2026-12-04-openui-runtime-in-plugin.md) and
[the runtime contract](../../docs/openui-runtime-contract.md).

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
- [x] Move the official pack to its own repository, `janus-openui-pack`; keep the test pack as a loader fixture.
- [x] Support shared schema `defs`, pack-owned prompt groups/examples/rules and prompt filtering by native renderers.
- [x] Port all 82 official components to native renderers in `janus-openui-pack`.
- [x] Add a showcase note that exercises all 82 components; installed as `Janus OpenUI component showcase.md` and versioned in the pack repo as `examples/component-showcase.md`.
- [ ] Generate and release the first official pack from `@openuidev/react-ui@0.20.3`.
- [ ] Add the official-pack install/update action after the pack repository publishes releases.
- [x] Define the OpenUI runtime contract and component mapping in `docs/openui-runtime-contract.md`.
- [x] Milestone A: add the native `ctx.openui` local runtime contract to the pack renderer API.
- [x] Milestone A: implement state/bindings and local action dispatch (`@Set`, `@Reset`, `@OpenUrl`, local `Action`).
- [x] Milestone A: remove the widget API from pack mounts; packs receive `ctx.openui` only.
- [x] Milestone A: add the minimal `@OpenUrl` guard (http/https only, reject `javascript:`/`data:`/`file:`, confirm external).
- [x] Milestone A: implement the form field store, defaults and validation.
- [x] Milestone A: implement host bridges for Markdown, icons and vault assets; keep the code-highlight fallback.
- [x] Milestone A: reuse the widget state store for OpenUI `$variables` instead of a separate state map.
- [x] Milestone A: advertise the supported local state and actions in the prompt.
- [x] Milestone A: add local interaction browser/integration tests.
- [ ] Milestone B: model/agent connection and `@ToAssistant`.
- [ ] Milestone B: streaming/partial rendering.
- [x] Milestone B: Query/Mutation and tool provider (vault tools over the widget API, `@Run`, refresh on vault events).
- [ ] Milestone B: persistent state across reloads.
- [ ] Milestone B: full external action policy beyond the `@OpenUrl` guard.
- [x] Add a pack-side `ctx.openui` contract mock and conformance tests.
- [x] Record the no-DOM-fallback decision and update the runtime docs: the pack calls `ctx.openui` only and stays a visual preview until Milestone A.
- [x] Add the OpenUI error card from [question 01](questions/01-error-card.md): compact summary with expandable details, structured component/statement/path, problem and fix, raw details behind a disclosure, and Copy details/docs actions. The component rule is in `DESIGN.md`.
- [x] Add a plugin integration test against a pinned fixture pack.
- [ ] Verify the official pack note in Obsidian (manual); checklist run on 2026-12-05 at `Verification/OpenUI verification.md`. Remaining: inline Markdown in `Callout`/`TextContent` needs the newer pack build.
- [ ] Pin the released official pack artifact once the pack repository publishes a release.

## Deferred host integrations (Milestone B)

These are intentionally out of scope for the local interaction milestone. They need a source
of generated content, a data layer or a policy decision, not just more renderers. The
technical shape is in `docs/openui-runtime-contract.md`; this section is the "do not forget"
list.

- **Model/agent connection** — a transport to a model or agent that emits OpenUI Lang and
  receives `@ToAssistant` messages. Unlocks generated UI and conversational follow-ups. Needs
  provider settings, request/response plumbing, API-key/security handling, a protocol choice
  and error/retry UX. Revisit when Janus gets an assistant/agent transport.
- **Streaming** — render a program while it is still being generated: partial parse,
  progressive mount, skeletons, disabled controls and deferred default hydration. Needs a
  streaming source (the model/agent connection) and loading/retry UI. Revisit when generation
  happens live; pasted complete blocks do not need it.
- **Query/Mutation and tool provider** — host tools for data reads/writes plus `Query(...)`,
  `Mutation(...)` and `@Run`. Unlocks data-driven tables/charts and save flows. Needs a tool
  registry (function map or MCP-style client), argument validation, defaults, loading/error/
  retry, permissions/allowlists and possibly Janus vault tools. Revisit when Janus exposes
  data tools.
- **Persistent state across reloads** — persist `$variables` and form fields per block across
  note reloads/sessions. Needs a storage location (plugin data or note frontmatter), stable
  block identity, versioning/migration, conflict handling and privacy decisions. Revisit when
  users need forms to survive a reload; in-memory state is enough for local parity.
- **Full external action policy** — a policy for actions with effects outside the block:
  custom actions, network or vault mutations, domain allowlists, confirmations and audit.
  Milestone A only needs the minimal `@OpenUrl` guard. Revisit when Janus has external
  actions to govern.

## Review and verification

Two independent reviews checked the integration. Fixed: OpenUI blocks were excluded from live adoption, `hasInlineConfig` was misleading for OpenUI, `JanusRoot([...])` failed because an optional title took the first positional argument (titles are now required; `""` omits the heading), render errors could return markup, the root component was not enforced, and the invalid-block card only offered `@inline`.

Theming is native for both classic widgets and OpenUI packs: Obsidian's CSS custom properties inherit through the Shadow DOM, so installing or switching a theme updates both without a re-render. Pack CSS uses the same `var(--...)` variables as classic widgets.

`npm test` passes 92 unit tests, including a fake-vault end-to-end check of the pack loader, static rendering, the mount contract, prompt generation, shared schema definitions, pack-owned prompt data, renderer filtering, structured diagnostics, parser-message formatting, missing-component placeholders and collision validation. `npm run test:browser:smoke` passes 3 checks; the full 62-check matrix was last run before the pack-format change. `npm run typecheck` passes. The production `main.js` is about 643 KB because the pack loader and prompt generator import `lang-core` and `zod`.

The official pack moved to `janus-openui-pack`. The `0.1.0` build from `@openuidev/react-ui@0.20.3` declares all 82 official components and registers a native renderer for every one. The pack's own suite passes 20 checks: 11 static/schema checks and 9 jsdom mount checks for buttons, tabs, accordion, form submit, chips, slider, modal open/close and promotion, and editable-table change events. A one-off integration check loaded the generated pack through this repository's real `OpenUiPackRegistry`, rendered KPI cards, tabs, a form, tags, charts and card blocks, confirmed escaped hostile text, and verified the 28 KB prompt contains no unsupported action, state, query or mutation syntax. The prompt keeps positional slots but rewrites `ActionExpression` to `any` and `$binding<T>` to `T`.

OpenUI validation errors now render in the compact card from question 01: component/statement/path, the parser's own problem text (paths humanised, wording from zod/lang-core unchanged), its signature or available-components hint, the remaining errors behind a numbered disclosure, raw agent-facing diagnostics behind “Raw details”, and Copy details/guide actions. With more than one error the first is numbered 1 and the disclosure continues at 2. The card is neutral except the outlined red count pill and block-header badge. Janus keeps the structured `lang-core` diagnostic fields instead of flattening them to one message. The card was checked in Chromium at 1000px and 390px in light and dark, expanded with four errors.

Pack hot reload is automatic: vault events under `Janus/openui/packs` are debounced, the cached runtime is reset and open Markdown previews are rerendered. The same watcher pattern rerenders open notes when files under `Janus/widgets` change. Reading mode uses `previewMode.rerender(true)`; Live Preview forces a CM6 edit refresh with selection and scroll preserved. The redundant command-palette reload entry was removed; Settings still has a Reload button.

On 2026-12-04 the pack contract was amended: pack renderers call `ctx.openui` only, with no
DOM-event fallback. Without the runtime, contract interactions are inert and marked
`data-openui-runtime="missing"` while local UI behaviour stays live. The installed pack is a
visual preview in Obsidian until Milestone A lands; the release/install action waits for it.
See [the decision](../docs/decisions/2026-12-04-openui-no-dom-fallback.md).

Slice 1 of the local runtime landed: `ctx.openui` has a per-block store, `$variables` are
evaluated before rendering, `@Set`/`@Reset`/local `Action` run through `run()`, `@OpenUrl`
checks http/https and asks before opening, and a state change re-renders the block with focus,
selection and scroll restored. `ctx.janus` is no longer passed to pack mounts.

Slice 2 adds the form field store, defaults, per-form validation contexts, `registerField` /
`validateField` / `validateForm` and mount-time form scopes, so child mounts see the form their
`Form` renderer opened. Validation error changes re-render the block; plain field writes do not,
to avoid replacing the input on every keystroke. The full-body re-render still does not preserve
pack-local DOM state such as the open tab or modal; keep that in `ctx.openui` once those
components adopt it, or accept the reset for now.

`npm test` passes 103 checks. Headless Chromium confirmed a `$count` button updated from 0 to 1,
remounted its listener and restored focus/selection, and a required `Input` showed its error on
empty, cleared it on a value, and kept focus and the selection through both re-renders.

Host bridges are in place for Markdown, icons, code highlighting and vault assets. Markdown placeholders are
resolved with the async Obsidian renderer before the markup is injected, so no blank frame is
shown; a headless Chromium check confirmed headings, lists, links, code and the host markdown
styles, plus icon and asset resolution. `markdown.render` is block-level; `renderInline`
flattens paragraphs, headings and lists for titles, labels and table cells, and a headless
check confirmed no block wrappers, working bold and link styling, and internal-link clicks.
Internal links in rendered Markdown are delegated to `workspace.openLinkText`, since
Obsidian's document-level handler does not see clicks inside the shadow root. Code highlighting
uses Obsidian's Prism through `loadPrism`, with escaped code as the fallback for unknown
languages; scoped token CSS follows the active theme. A handoff for the pack agent is at
`work/handoffs/2026-12-05-openui-code-highlighting.md`.

The real-pair check against the adopted pack confirmed the required-field error on empty, its
clearance after typing, and a primary `@Set` action updating the block.

OpenUI `$variables` now use the existing per-block state store that backs `ui.state`, under an
`openui:` prefix. They survive note rerenders and config-only writes and are cleared when the
plugin unloads; form fields stay in memory for the block. `npm test` passes 103 checks.

Review fixes: state seeding now discovers every persisted `openui:` key (not just declared
defaults) and `resetState` deletes cleared keys instead of writing `undefined`, while persistence
writes only changed keys. `setDefaultValue` no longer overwrites typed input, `unregisterField`
clears its error through the normal notify path, and contract actions without a form scope report
`missing-form`. Mount, re-render and runtime diagnostics now reach the block chrome (or a notice
when no chrome exists). Block Markdown keeps a styled `.janus-openui-markdown` wrapper, assets
resolve relative to the note, and internal and external links use host delegation. `@OpenUrl`
and Markdown external links share one guard, confirmed with `JanusConfirmModal`. The prompt now
advertises `$variables`, local actions and forms. Tests cover dynamic/non-default state across
reloads, typed defaults, external URL policy, link delegation and the missing-form diagnostic.

The pinned fixture pack lives in `test/fixtures/openui/pinned/` and is shared by two tests. The
Node integration test loads it through the real pack loader and checks schema, prompt, Markdown
placeholders and pack CSS. `npm run test:browser:openui` mounts it in headless Chromium and checks
`@Set`/`@Reset`, form validation, caret/focus preservation through a re-render, block Markdown
hydration, note-relative assets and external-link delegation. A manual checklist note is prepared
at `Verification/OpenUI verification.md` in the test vault; running it needs the rebuilt plugin
copied to the vault.

Published `main.js`, `styles.css` and `manifest.json` to `C:\Users\Bjorn\Documents\werk-vault\.obsidian\plugins\janus`, with a pre-pack-loader backup. Installed the `janus-test` pack under `Janus/openui/packs/janus-test` and expanded `Janus OpenUI demo.md` with charts and a table. Added `Janus OpenUI vs inline demo.md`, pairing each OpenUI example with an `@inline` block using the same markup, shared stylesheet and button script; all four pairs match the pack-rendered markup. A headless Chromium check confirmed the loader, pack CSS, static markup, chart SVG, table rows, mount cleanup and a real button click. Rendering inside Obsidian remains a manual check.

Installed the 82-component official pack at `Janus/openui/packs/openui-official` and moved `janus-test` to `Janus/openui/packs-backup/janus-test-2026-12-04`. Published the new `main.js`, `styles.css` and `manifest.json` to the `werk-vault` plugin folder with `pre-official-pack` backups; file hashes match the repository. Obsidian still needs a reload, and the demo notes need a visual check in reading view and Live Preview before the manual verification task can be marked done.

## Result

Result: not recorded
