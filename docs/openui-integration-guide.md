---
title: OpenUI integration guide
summary: Official OpenUI vocabulary, vault packs, native renderers and the implementation decisions for Janus.
status: active
review_status: reviewed
created: 2026-12-04
last_reviewed: 2026-12-04
---

# OpenUI integration guide

## Goal

Paste OpenUI Lang written for the **official OpenUI vocabulary** into a `janus` code block and render it natively in Obsidian.

- No React in Janus.
- Janus core stays small.
- Component implementations live in vault packs.
- Local state and interactivity first; queries, streaming and the assistant connection later.
- No sandbox: packs run with the same trust as Janus widgets.

## Non-goals for now

- React or the upstream `@openuidev/react-ui` runtime.
- A reduced “Janus subset” of official components.
- Built-in OpenUI component implementations in core.
- Query/Mutation, streaming and `@ToAssistant`.
- A model or agent connection.
- Parser weight optimisation.

## Compatibility

- Exact official component names and props. No Janus subset.
- The official pack manifest is generated from `@openuidev/react-ui/genui-lib` at build time, pinned to an upstream version.
- The official pack is a **native port** of those components. React never ships.
- The pack is built and released from the separate `janus-openui-pack` repository. This
  repository owns the format and loader; see
  [the decision](decisions/2026-12-04-official-openui-pack-repo.md).
- Janus core ships no built-in OpenUI components. The prototype `JanusRoot`, `Metric`,
  `Badge`, `DonutChart` and `Sparkline` set was removed; all components come from packs.

## Architecture

**Janus core**

- Parses `@openui` blocks and block config.
- Loads packs, builds the parser, dispatches rendering.
- Reports missing packs and components and points to the packs folder.
- Contains no component names, schemas, root or renderers.

**Official pack**

- Owns the official vocabulary: component names, props, signatures, descriptions, root and child unions.
- Owns the native renderers and CSS.
- Declares the OpenUI root (`Stack` in the current official library).
- Is generated, tested and released from `janus-openui-pack`, not from this repository.
- May declare the full official vocabulary while only some components have native renderers
  yet; the prompt lists only components with renderers, and the rest show a placeholder.

**Custom packs**

- Same format as the official pack.
- Extend the vocabulary with user- or agent-authored components.

**Rendering**

- One Shadow DOM per block.
- Render the tree to one HTML/SVG string, then one `innerHTML`.
- No React, no per-component shadow roots, no framework runtime.

Interactive pack renderers may add local behaviour in `mount` and return cleanup. They can
open tabs, switch accordions, close modals, update a slider and toggle chips without a
framework. Contract interactions (button actions, form submit, field writes and validation)
run only through `ctx.openui`. Without it they stay inert and the component root carries
`data-openui-runtime="missing"`; there are no DOM-event fallbacks. See
[the decision](decisions/2026-12-04-openui-no-dom-fallback.md).

## Runtime boundary

The OpenUI runtime lives in **this plugin**, built on the framework-free parts of
`@openuidev/lang-core`. The pack stays renderer-only. See
[the decision](decisions/2026-12-04-openui-runtime-in-plugin.md) and
[the runtime contract](openui-runtime-contract.md) for the full capability list.

The current milestone is **local interaction**: state and bindings, local `@Set`/`@Reset`/
`@OpenUrl` actions, forms and validation. `@ToAssistant`, streaming, Query/Mutation and a
model/tool provider are later host integrations.

**Plugin runtime**

- Evaluates `$variables` and bindings, stores state and rerenders on change.
- Runs local actions (`@Set`, `@Reset`, `@OpenUrl`, `Action([...])` of those).
- Manages form fields and per-form validation.
- Persists `$variables` through the block state store under an `openui:` prefix.
- Reports parse, evaluation and action errors through the block chrome.

**Pack contract**

- Receives evaluated props.
- Calls a plain `ctx.openui` object instead of implementing runtime state.
- Uses `ctx.openui.run(action)`, `getFieldValue`, `setFieldValue` and the form validation
  context.
- Keeps local UI behaviour in `mount`; it does not own the state store, queries, the assistant
  connection or trust policy.

The React pack consumes the same capabilities through `@openuidev/react-lang` hooks. Those
hooks are React-only; the native contract mirrors the capabilities, not the hook code. Pack
renderers call `ctx.openui` only. Controls that need a capability the runtime does not provide
(for example a query) render and stay inert.

## Pack format

```text
Janus/openui/packs/<id>/
  pack.json      apiVersion, id, version, minJanus, source, root, defs, componentGroups, prompt, components
  render.js      classic script registering native renderers
  style.css      scoped by the block's Shadow DOM
```

`pack.json` per component:

- name;
- description;
- prompt signature;
- JSON Schema for props;
- renderer name.

The manifest also supports:

- `defs`: shared JSON Schema definitions referenced by component props, such as
  `ActionExpression` in the official pack;
- `componentGroups`: prompt grouping and notes owned by the pack;
- `prompt`: pack-owned preamble, examples and additional rules.

Manifests are read without executing pack code. Renderers are loaded with the pack runtime and cached.

`render.js` registers plain renderers:

```js
janus.openui.register("TextContent", (props, ctx) => {
  return `<p>${ctx.escape(props.text)}</p>`;
});

janus.openui.register("Button", {
  render(props, ctx) {
    return `<button type="button">${ctx.escape(props.label)}</button>`;
  },
  mount(container, props, ctx) {
    const button = container.querySelector("button");
    const onClick = () => { /* local interaction */ };
    button.addEventListener("click", onClick);
    return () => button.removeEventListener("click", onClick);
  }
});
```

Static renderers return markup. Mounted renderers fill their placeholder after the block markup is inserted and return a cleanup function.

## Agent prompt

The **Janus: copy OpenUI component prompt** command builds the prompt from the packs that
are installed. It lists only components that have a native renderer, so the agent and the
renderer share one vocabulary. A component that is declared in the schema but has no
renderer is not advertised; using it shows a "no native renderer yet" placeholder.

The pack owns the prompt's grouping, notes, examples and extra rules. Janus adds the generic
layout and styling rules plus the supported local-mode rules: declare `$variables`, use only
`@Set`/`@Reset`/`@OpenUrl`/local `Action([...])`, and validate input with `Form`/`FormControl`.
Unsupported annotations are still rewritten to `any`/`T` so positional argument slots stay
intact, and the prompt tells the agent not to use assistant or custom actions. Query, Mutation and `@Run` work against the vault tools.

## Validation and availability

This is two separate layers.

**Zod / `lang-core`**

- Parses the syntax.
- Validates props against the schemas of the installed packs.
- Reports unknown components, missing required props, type errors and excess arguments.
- Does not install packs, choose renderers or show placeholders.
- Does not escape text; the native renderer does.

**Janus core**

- Detects an `@openui` block.
- Checks whether the official pack is installed.
- Builds the parser schema from all installed packs.
- Reports that no packs are installed, with a pointer to the packs folder.
- Reports when a block uses a component that is not in the installed schema.
- Shows an inline placeholder when a component exists in the schema but has no renderer yet.

So zod handles “is this props object valid?”; Janus core handles “can I render this component at all?”

Validation errors render as a compact card inside the block: the first error's component,
statement and field path, the parser's own problem text with paths humanised and its wording
untouched, the signature or available-components hint, the remaining errors behind
“Show the other N errors”, raw agent-facing diagnostics behind “Raw details”, and Copy details /
integration guide actions. With more than one error the first is numbered 1 in the body and the
disclosure continues at 2, so every error looks the same. There is no per-code copy: whatever
zod/lang-core returns is what the card shows. The card uses Obsidian theme variables and stays a
block in the note. It is neutral except the outlined red count pill and block-header badge.

## Distribution

- The official pack is built and released from the separate `janus-openui-pack` repository.
  Its manifest is generated from a pinned `@openuidev/react-ui` version and its releases
  contain `pack.json`, `render.js` and `style.css`.
- **Settings → OpenUI components** currently opens the packs folder and reloads packs. The
  install/update action comes after the pack repository publishes releases.
- Until that action exists, install a release manually: copy the three pack files to
  `Janus/openui/packs/openui-official/`. Remove `janus-test` first; component names are
  globally unique, so both packs cannot be installed together.
- The test pack lives in `examples/openui-test-pack/` and is a loader fixture. It is not the
  normal installed pack.
- Pack updates are independent of Janus releases. Janus watches the packs folder, clears the cached runtime and rerenders open notes after a debounced change.
- Obsidian policy: plugins must not install or update themselves or their dependencies. Confirm the download approach before a community release; bundled or manual install is the safe fallback.

## Precedence and collisions

- Pack IDs are unique.
- Component names are globally unique.
- The official pack owns the official names.
- A custom pack that declares an existing component name is rejected with an error naming both packs.
- Only the official pack declares the root component.
- Duplicate names inside one pack make the pack invalid.
- No overrides in v1. Explicit overrides can be added later with a confirmation step.

## First manual test pack

The test pack is a loader fixture. The official pack in `janus-openui-pack` uses the same
names and props and implements the full official vocabulary natively. The fixture contains:

- Layout: `Stack` (root), `Card`, `CardHeader`
- Content: `TextContent`, `MetricIndicatorInline`
- Interaction: `Button` with local click handling through `mount`
- Charts: `BarChart`, `LineChart`, `PieChart` with `Series`
- Data: `Table` with `Col`

Everything outside this selection shows a placeholder until the pack grows.

Notes:

- `BarChart` and `LineChart` take `labels` plus `series`; each `Series(category, values)` is one series.
- `PieChart` takes `labels` plus `values`.
- `Table` takes `columns`; each `Col(label, data, type?)` holds one column.

## Theming

Classic widgets and OpenUI packs render in the same Shadow DOM inside the note.

- Obsidian theme variables such as `--text-normal`, `--background-primary` and
  `--interactive-accent` are CSS custom properties. Custom properties inherit, including
  across the Shadow DOM boundary.
- When the user switches theme or light/dark mode, Obsidian updates those variables and
  every widget and pack using them updates without a re-render.
- Pack CSS must use `var(--...)` values. Hardcoded colours will not follow the theme.
- The upstream React UI stylesheet is not used; the native pack CSS is authored against
  Obsidian's variables.
- Janus copies the current `document.body.className` onto the widget body, so widget CSS
  can also key off theme classes such as `theme-dark` and `theme-light`.

## Performance target

Match the existing Janus HTML widget model:

- parse once;
- render to a string once;
- one Shadow DOM;
- one `innerHTML`;
- lazy pack scripts, cached after first use.

## Security

- No sandbox.
- The official pack is trusted, like plugin code.
- Custom packs are user code and get the same warning as widgets.
- Pack renderers and future action handlers can use the Janus API.

## Later

- Milestone B host integrations: model/agent connection and `@ToAssistant`, streaming,
  Query/Mutation with a tool provider, persistent state across reloads, and a full external
  action policy. The technical shape is in
  [the runtime contract](openui-runtime-contract.md).
- Pack catalogue and widget pack dependencies.
- Parser weight: lazy runtime or a smaller parser.
