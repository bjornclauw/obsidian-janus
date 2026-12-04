---
title: OpenUI integration guide
summary: Official OpenUI vocabulary, vault packs, native renderers and the implementation decisions for Janus.
status: active
review_status: needs-review
created: 2026-12-04
---

# OpenUI integration guide

## Goal

Paste OpenUI Lang written for the **official OpenUI vocabulary** into a `janus` code block and render it natively in Obsidian.

- No React in Janus.
- Janus core stays small.
- Component implementations live in vault packs.
- Static rendering first; vault access and interactivity later.
- No sandbox: packs run with the same trust as Janus widgets.

## Non-goals for now

- React or the upstream `@openuidev/react-ui` runtime.
- A reduced “Janus subset” of official components.
- Built-in OpenUI component implementations in core.
- Actions, state, Query/Mutation, streaming.
- A model or agent connection.
- Parser weight optimisation.

## Compatibility

- Exact official component names and props. No Janus subset.
- The official pack manifest is generated from `@openuidev/react-ui/genui-lib` at build time, pinned to an upstream version.
- The official pack is a **native port** of those components. React never ships.
- The current built-in `JanusRoot`, `Metric`, `Badge`, `DonutChart` and `Sparkline` set is a prototype and is not the official vocabulary. It will be replaced by the official pack.

## Architecture

**Janus core**

- Parses `@openui` blocks and block config.
- Loads packs, builds the parser, dispatches rendering.
- Shows install/update prompts for missing packs or components.
- Contains no component names, schemas, root or renderers.

**Official pack**

- Owns the official vocabulary: component names, props, signatures, descriptions, root and child unions.
- Owns the native renderers and CSS.
- Declares the OpenUI root (`Stack` in the current official library).

**Custom packs**

- Same format as the official pack.
- Extend the vocabulary with user- or agent-authored components.

**Rendering**

- One Shadow DOM per block.
- Render the tree to one HTML/SVG string, then one `innerHTML`.
- No React, no per-component shadow roots, no framework runtime.

## Pack format

```text
Janus/openui/packs/<id>/
  pack.json      apiVersion, version, minJanus, root, components
  render.js      classic script registering native renderers
  style.css      scoped by the block's Shadow DOM
```

`pack.json` per component:

- name;
- description;
- prompt signature;
- JSON Schema for props;
- renderer name.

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
are installed. The prompt lists only the component names, signatures and descriptions
Janus can actually parse, so the agent and the renderer share one vocabulary.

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
- Shows an install card when the official pack is missing.
- Shows an update/install hint when a block uses a component that is not in the installed schema.
- Shows an inline placeholder when a component exists in the schema but has no renderer yet.

So zod handles “is this props object valid?”; Janus core handles “can I render this component at all?”

## Distribution

- Official pack download lives in **Settings → OpenUI components**. The current section opens the packs folder and reloads packs; the download button comes with the official pack.
- The first manual test pack lives in `examples/openui-test-pack/`; copy it to `Janus/openui/packs/janus-test/`.
- Pack updates are independent of Janus releases. Janus watches the packs folder, clears the cached runtime and rerenders open notes after a debounced change. The manual reload command remains as a fallback.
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

Use official names and props from the extracted manifest. The loader test pack contains:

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

- Interactivity: actions, state, Query/Mutation and the Janus API bridge.
- Full official component coverage.
- Pack catalogue and widget pack dependencies.
- Parser weight: lazy runtime or a smaller parser.
