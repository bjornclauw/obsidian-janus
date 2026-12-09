---
title: OpenUI integration guide
summary: How Janus renders OpenUI Lang with vault packs and a plugin-owned runtime.
status: active
review_status: reviewed
created: 2026-12-04
last_reviewed: 2026-12-09
---

# OpenUI integration guide

## Goal

Paste OpenUI Lang written for the official OpenUI vocabulary into a `janus` block and render it natively in Obsidian.

- No React.
- Janus core ships no components. They come from vault packs.
- Packs run with the same trust as widgets. There is no sandbox.

Not planned: React or `@openuidev/react-ui`, a reduced "Janus subset" of components, built-in components, `@ToAssistant`, a model connection, streaming.

## Pieces

**Janus core**

- Parses OpenUI blocks and block config.
- Loads packs, builds the parser schema, renders.
- Reports missing packs and components.
- Runs the OpenUI runtime: `$variables`, bindings, actions, forms, validation, `Query`, `Mutation` and `@Run` against the vault tools. See [the runtime contract](openui-runtime-contract.md) and [the decision](decisions/2026-12-04-openui-runtime-in-plugin.md).

**Official pack**

- Built in the separate `janus-openui-pack` repository from a pinned `@openuidev/react-ui` version. See [the decision](decisions/2026-12-04-official-openui-pack-repo.md).
- Provides the official component names, props, signatures, root (`Stack`), native renderers and CSS.
- Renderer-only: it calls `ctx.openui` and owns no state, queries or trust policy.

**Custom packs**

- Same format. They add components.

**Rendering**

One Shadow DOM per block. The tree renders to one HTML string, set with one `innerHTML`. Interactive renderers add behavior in `mount` and return a cleanup function.

Button actions, form submits, field writes and validation run only through `ctx.openui`. Without it a component stays inert and its root carries `data-openui-runtime="missing"`. There are no DOM-event fallbacks. See [the decision](decisions/2026-12-04-openui-no-dom-fallback.md).

## Runtime

- Evaluates `$variables` and bindings, stores state, re-renders on change.
- Runs `@Set`, `@Reset`, `@OpenUrl`, `@Run` and `Action([...])` of those.
- Manages form fields and per-form validation.
- Keeps `$variables` in the block state store (in memory) under an `openui:` prefix.
- Reports parse, evaluation and action errors in the block header.
- Gives programs config lines as `$variables`, plus `$widget` and `$sourcePath`. See the README.

## Pack format

```text
Janus/openui/packs/<id>/
  pack.json    apiVersion, id, version, minJanus, source, root, defs, componentGroups, prompt, components
  render.js    classic script registering native renderers
  style.css    scoped by the block's Shadow DOM
```

Each component in `pack.json` has a name, description, prompt signature, JSON Schema for props and a renderer name. Optional fields:

- `defs`: shared schema definitions, such as `ActionExpression`.
- `componentGroups`: prompt grouping and notes.
- `prompt`: preamble, examples and extra rules.

Manifests are read without running pack code. Renderers load with the pack runtime and are cached.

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

A static renderer returns markup. A mounted renderer fills its placeholder after the markup is inserted.

## Prompts

**Janus: copy OpenUI component prompt** builds a prompt from the installed packs. It lists only components that have a native renderer, so the model and the renderer share one vocabulary. A component declared in the schema without a renderer shows a "no native renderer yet" placeholder.

The pack owns the groups, notes, examples and extra rules. Janus adds the layout and styling rules, the allowed actions, the vault tools and the config variables. Unsupported annotations are rewritten to `any`/`T` so argument positions stay intact.

## Validation and availability

Two layers.

**`lang-core` (zod)**

- Parses syntax and validates props against the installed schemas.
- Reports unknown components, missing props, type errors and extra arguments.
- Does not install packs or choose renderers. The native renderer escapes text.

**Janus core**

- Detects OpenUI blocks and checks that packs are installed.
- Reports missing packs (with a pointer to the packs folder) and components missing from the schema.
- Shows a placeholder for a component with no renderer.

Validation errors render as a compact card in the block: the first error's component, statement and path, the parser's own message (paths humanised, wording unchanged), the signature or available-components hint, further errors behind "Show the other N errors", raw diagnostics behind "Raw details", and Copy details and guide actions. With more than one error, the first is numbered 1 and the disclosure continues at 2. The card is neutral; only the outlined red count pill and the block-header badge are red.

## Distribution

- Install a release by copying `pack.json`, `render.js` and `style.css` to `Janus/openui/packs/openui-official/`. Remove the test pack first: component names are global.
- **Settings → OpenUI components** opens the packs folder and reloads packs. There is no install or update button yet.
- Janus watches the packs folder, clears the cached runtime and re-renders open notes after a debounce.
- `examples/openui-test-pack/` is a loader fixture, not a normal pack.
- Obsidian policy forbids plugins installing or updating themselves or their dependencies. Confirm the download approach before a community release. Manual install is the fallback.

## Collisions

- Pack ids are unique. Component names are global.
- The official pack owns the official names, and only it declares the root.
- A custom pack that reuses a name is rejected with an error naming both packs. Duplicate names inside a pack make it invalid.
- There are no overrides.

## Test pack contents

The fixture implements: `Stack` (root), `Card`, `CardHeader`, `TextContent`, `MetricIndicatorInline`, `Button` (local click through `mount`), `BarChart`, `LineChart`, `PieChart`, `Series`, `Table` and `Col`. Other components show a placeholder.

- `BarChart` and `LineChart` take `labels` and `series`; each `Series(category, values)` is one series.
- `PieChart` takes `labels` and `values`.
- `Table` takes `columns`; each `Col(label, data, type?)` is one column.

## Theming

Widgets and packs share one Shadow DOM setup. Obsidian's theme variables are CSS custom properties, which inherit across the shadow boundary, so theme and light/dark changes apply without a re-render. Pack CSS must use `var(--...)`; hardcoded colors do not follow the theme. Janus also copies `document.body.className` onto the widget body, so CSS can use `theme-dark` and `theme-light`.

## Performance

Parse once, render to one string, one Shadow DOM, one `innerHTML`, pack scripts loaded lazily and cached.

## Security

No sandbox. The official pack is trusted like plugin code. Custom packs are user code. Pack renderers can use the Janus API. All of it needs **Enable JavaScript**.
