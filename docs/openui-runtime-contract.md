---
title: OpenUI runtime contract
summary: Host runtime capabilities and the native pack-facing contract needed for React-pack feature parity
status: active
review_status: reviewed
created: 2026-12-04
last_reviewed: 2026-12-04
---

# OpenUI runtime contract

This is the implementation checklist for
[the runtime decision](decisions/2026-12-04-openui-runtime-in-plugin.md). It mirrors the
capabilities the official React pack consumes from `@openuidev/react-lang` and the host
`Renderer` props, but defines them as a native, framework-free contract.

The runtime lives in `obsidian-janus`. The pack stays renderer-only and consumes the contract
through `ctx.openui`. React hooks are not copied.

The pack-facing v1 is frozen in `janus-openui-pack/contract/openui-runtime-v1.md`, with a
mock in `janus-openui-pack/contract/mock.mjs`. Keep that subset and this document in sync;
bump the contract version when a method or its semantics changes. v1 was amended on
2026-12-04 to remove the DOM-event fallback before any host shipped it; see
[the no-fallback decision](decisions/2026-12-04-openui-no-dom-fallback.md).

## Layering

```text
OpenUI Lang source
   → parser + schema validation              (lang-core, already in Janus)
   → runtime: evaluate, state, actions,      (new in Janus)
     queries, forms, streaming
   → evaluated props + ctx.openui
   → native renderers                        (janus-openui-pack)
```

## Scope and milestones

The immediate target is **local interactive parity** with a classic HTML/CSS/JS widget, using
the official OpenUI vocabulary. This is Milestone A.

### Milestone A — local interaction runtime (current)

- State and bindings: `$variables`, `@Set`, `@Reset`.
- Local actions: `@Set`, `@Reset`, `@OpenUrl`, and `Action([...])` of local steps.
- `@OpenUrl` gets a minimal guard: allow `http:`/`https:` only, reject `javascript:`,
  `data:` and `file:`, and confirm external links.
- Forms: field store, defaults, validation, submit/reset events.
- `ctx.openui` for the pack: state fields, local actions, form fields/validation, status flags.
- Local component interactions already in the pack.
- In-memory block state; no persistence across reloads.
- `isStreaming` stays false. `isQueryLoading` is true until the block's queries have loaded (see B3).

No assistant, model, tool provider, Query/Mutation or streaming source is required for this
milestone.

### Milestone B — host integrations (later)

These are deliberately deferred. They need a source of generated content, a data layer or a
policy decision, not just more renderers.

#### B1. Model/agent connection

A transport to a model or agent that emits OpenUI Lang and receives `@ToAssistant` messages.
This unlocks conversational follow-ups and generated UI. It needs provider settings, request
and response plumbing, API-key/security handling, error/retry UX, a protocol choice (OpenUI
Cloud, a local agent, or another provider) and telemetry/privacy decisions. Without it,
`@ToAssistant` can only be a host event or an explicit "not available" message.

#### B2. Streaming

Render a program while it is still being generated: partial parse, progressive mount,
skeletons, disabled controls and deferred default hydration. It needs a streaming source
(B1) and `createStreamingParser`, plus loading/retry UI. Without a streaming source, pasted
blocks are complete and streaming has nothing to consume.

#### B3. Query/Mutation and tool provider (implemented)

The plugin owns a `QueryManager` per block and a built-in vault tool provider
(`src/openui-tools.ts`) over the widget API, so widget policies apply unchanged. Packs see only
evaluated props and `ctx.openui.isQueryLoading`.

Host tools for data reads and writes, plus `Query(...)`, `Mutation(...)` and `@Run`. This
unlocks data-driven tables/charts and save flows. It needs a tool registry (function map or
MCP-style client), argument validation, default results, loading/error/retry, permissions and
allowlists, and possibly Janus vault tools. It is a larger data and security layer, not a pack
feature.

#### B4. Persistent state across reloads

Persist `$variables` and form fields per block across note reloads or sessions. It needs a
storage location (plugin data or note frontmatter), stable block identity, schema/versioning,
migration, conflict handling and privacy decisions. In-memory block state is enough for local
interactive parity, like a classic widget.

#### B5. External action policy

A full policy for actions with effects outside the block: custom actions, network or vault
mutations, domain allowlists, confirmations and audit. Milestone A only needs the minimal
`@OpenUrl` guard above. The full policy is deferred until Janus has external actions to
govern.

Unsupported official steps must fail with a clear message and must not be advertised in the
prompt. That is a capability subset, not a Janus-specific dialect.

## 1. Host runtime in the plugin

### 1.1 Program lifecycle

- Parse with `createParser`; validate against the installed pack schemas.
- Use `createStreamingParser` for partial programs when streaming is enabled.
- Evaluate the root and props with `lang-core`'s `evaluateRoot` / `evaluateElementProps`
  against the store and query context.
- Re-evaluate when state, fields or query results change.
- Preserve focus, selection and scroll across re-renders. Pack-local DOM state such as an open
  tab or carousel position is not preserved; keep state that must survive in `ctx.openui`.
- Defer default-value hydration until streaming stops.
- Report parse, evaluation and query errors through the block chrome and `onError`.
- Keep the program and its evaluated tree scoped to the block identity; state must not leak
  between blocks.

### 1.2 State and bindings

- Create a `Store` per block with `createStore`.
- Seed it from block state and, when available, persisted OpenUI state.
- Resolve `$variables` and `$binding` props with `resolveStateField`.
- Support get, set, reset and per-block isolation.
- Persist `$variables` through the plugin's existing per-block state store (the same map as
  `ui.state`), under a reserved `openui:` prefix. This survives note rerenders and config-only
  writes, and is cleared when the plugin unloads. Widget `ui.state` keys must not start with
  `openui:`. Form fields remain in memory for the block.

### 1.3 Actions

- Parse `ActionExpression` values into action plans with `lang-core`.
- Execute the official steps in order:
  - `@Set`, `@Reset`
  - `@Run(query)` refresh
  - `@Run(mutation)` with halt-on-failure
  - `@ToAssistant(message, context?)`
  - `@OpenUrl(url)`
  - `Action([...])` sequences
  - library-defined custom actions, when a host handler exists
- Validate the surrounding form before a primary Button action that can send to the assistant,
  run a mutation or run a custom action — same rule as the React Button.
- Buttons without an action do nothing in local mode; the assistant fallback is deferred to
  Milestone B with the model connection.
- Report action failures without breaking the block.
- Enforce host policy: URL scheme allowlist, confirmation for destructive actions, no
  arbitrary code execution, no network/filesystem access unless a host tool allows it.
  External links in rendered Markdown use the same URL policy and confirmation.

### 1.4 Queries and mutations

- Create a `QueryManager` per block with `createQueryManager`.
- Accept a tool provider: a function map or an MCP-like `callTool` object.
- Provide query defaults, loading flags, errors, retry and refresh.
- `@Run(queryRef)` re-fetches a query; `@Run(mutation)` halts the remaining steps on failure.
- Feed evaluated query results into component props.
- Expose `isQueryLoading` to the pack.
- Janus-native vault tools are a later addition; start with the provider interface and no
  built-in tools.

### 1.5 Forms and fields

- Provide a form scope equivalent to the React `FormNameContext` and
  `FormValidationContext`.
- Store field values by form name, component type and field name.
- Support `getFieldValue` and `setFieldValue`, including the
  `shouldTriggerSaveCallback` flag.
- Hydrate `defaultValue` / `defaultChecked` after streaming ends, only when the user has not
  already set a value.
- Validate with `parseStructuredRules` and the built-in validators:
  `required`, `email`, `url`, `numeric`, `min`, `max`, `minLength`, `maxLength`, `pattern`.
- Support `registerField`, `unregisterField`, `validateField`, `clearFieldError`,
  `getFieldError` and `validateForm`.
- Collect submit values with the React shapes: single checkbox/switch → boolean, repeated
  names → arrays, unset radio → null, chips/option cards → single value or array,
  editable-table rows → `{ id, values }`.
- Support reset/submit actions and surface field errors in `FormControl`.

### 1.6 Streaming and loading

- Expose `isStreaming`; disable buttons and form controls while true.
- Render partial programs; do not hydrate defaults until streaming stops.
- Expose `isQueryLoading`; keep the previous query result visible while loading.
- Provide host-level loading/error/retry UI for query failures.
- Distinguish parse errors (regenerate) from data-source errors (retry).

### 1.7 Host bridges for content fidelity

These are not state contracts, but the React pack provides them through React libraries and
the native pack needs host equivalents for visual parity:

- **Markdown**: Obsidian `MarkdownRenderer` for `MarkDownRenderer`, `TextContent` and callout
  descriptions.
- **Icons**: Obsidian/lucide icon resolver for `Icon`, `IconButton`, `IconText`, card items
  and option cards; keep the dot fallback.
- **Code highlighting**: Obsidian/Prism highlighting for `CodeBlock`.
- **Vault assets**: `app.vault.getResourcePath` / adapter for `Image`, `ImageBlock`,
  `ImageGallery` and card images, including vault-relative paths.
- **Formatting**: number/date/currency formatting stays pack-side with `Intl` or a small
  formatter; it is not a host contract.

Implemented: Markdown, icons, code highlighting and vault assets. Markdown uses a placeholder during pack render;
the plugin resolves placeholders with the async Obsidian renderer **before** injecting the
block markup, so there is no blank frame or initial layout shift. `markdown.render` is
block-level; `markdown.renderInline` flattens paragraphs, headings and lists so it is safe in
titles, labels and table cells. Icons use `getIcon`; when the requested name does not resolve,
the category's topical fallback (matching the official React pack) is tried, then `circle-dot`.
Assets resolve through the metadata cache
and vault adapter (note-relative paths included), and scoped host CSS styles the rendered
Markdown inside the shadow. Internal links in rendered Markdown are delegated to
`workspace.openLinkText`, and external links go through the same `@OpenUrl` policy and
confirmation, because Obsidian's document-level link handler does not see clicks inside a
shadow root. Code highlighting uses Obsidian's Prism via `loadPrism`; unknown languages fall
back to escaped code. The OpenUI shadow CSS maps Obsidian's `--code-*` variables to the Prism
`.token.*` classes, so code colours follow the active theme. Markdown is hydrated in a detached
container and copied as HTML. A `![[note]]` transclusion
renders its static content, but nested OpenUI blocks inside it do not initialize and stay in
their loading state; live plugin previews that need a component instance are likewise not
supported.

### 1.8 Lifecycle, trust and diagnostics

- Bind the runtime to the existing block lifecycle: live preview rerender, hot reload,
  editor selection/scroll preservation, unload cleanup.
- Packs are trusted code; the runtime still owns host action policy.
- Provide `onDiagnostic`, `openUrl` and `confirmExternal` options now. The wider `onAction`,
  `onParseResult`, `toolProvider`, `queryLoader` and observability hooks are future host
  integrations.
- Keep state in memory per block initially; persistent OpenUI state is optional parity.

## 2. Pack-facing contract: `ctx.openui`

This is the small API the native pack consumes. Names are draft; the semantics mirror
`@openuidev/react-lang`.

```ts
interface OpenUiRuntimeContext {
  version: 1;

  // Status
  isStreaming: boolean;
  isQueryLoading: boolean;

  // State and bindings
  getState(name: string): unknown;
  setState(name: string, value: unknown): void;
  resetState(...names: string[]): void;
  getStateField<T>(name: string, value?: T): StateField<T>;

  // Actions
  run(
    action?: ActionExpression,
    options?: { userMessage?: string; formName?: string }
  ): void | Promise<void>;

  // Form scope and fields
  getFormName(): string | undefined;
  beginForm(name: string): void;
  endForm(): void;
  getFieldValue(formName: string | undefined, name: string): unknown;
  setFieldValue(
    formName: string | undefined,
    componentType: string | undefined,
    name: string,
    value: unknown,
    shouldTriggerSaveCallback?: boolean
  ): void;
  setDefaultValue(args: {
    formName?: string;
    componentType?: string;
    name: string;
    existingValue: unknown;
    defaultValue: unknown;
    shouldTriggerSaveCallback?: boolean;
  }): void;
  formValidation: FormValidationContextValue | null;

  // Optional host bridges
  markdown?: {
    render(text: string): string;
    renderInline?(text: string): string;
    hydrate?(root: HTMLElement): void | Promise<void>;
  };
  icon?: (name: string, category?: string) => string;
  highlight?: (code: string, language: string) => string;
  resolveAsset?: (src: string) => string;
}
```

`getStateField` returns the `lang-core` `StateField` shape:
`{ name, value, setValue, isReactive }`.

`formValidation` mirrors the React context:

```ts
interface FormValidationContextValue {
  errors: Record<string, string | undefined>;
  getFieldError(name: string): string | undefined;
  validateField(
    name: string,
    value: unknown,
    rules: ParsedRule[] | Record<string, unknown> | null | undefined
  ): boolean;
  registerField(
    name: string,
    rules: ParsedRule[] | Record<string, unknown> | null | undefined,
    getValue: () => unknown
  ): void;
  unregisterField(name: string): void;
  validateForm(): boolean;
  clearFieldError(name: string): void;
}
```

`beginForm`/`endForm` are synchronous. A component that renders a form's children (`Form`)
wraps that child render in them. Janus records the active form with each child mount and
re-enters the scope while that child mounts, so `getFormName()` and `formValidation` work in
the child mount. The component's own mount runs after its render scope ended; use its `name`
prop there. Event handlers run after the mount scope too, so capture the form name in mount and
pass it to `run(..., { formName })`, `getFieldValue` and `setFieldValue`.

Pack renderers feature-detect `ctx.openui` and its optional host bridges. A missing runtime
leaves contract interactions inert; it does not fall back to DOM events, while host bridges
keep their local fallbacks:

```js
mount(container, props, ctx) {
  const button = container.querySelector(".janus-openui-button");
  if (!ctx.openui?.run) {
    button.dataset.openuiRuntime = "missing";
    return;
  }
  button.addEventListener("click", () => ctx.openui.run(props.action, { userMessage: props.label }));
}
```

Local behaviour (tabs, accordion, carousel, modal close, slider display, selection toggling
and editable cell typing) stays in `mount` without the runtime. Forms still call
`preventDefault()` when `ctx.openui` is absent so a submit cannot navigate the note.

## 3. Component mapping

| Component or group | Contract surface |
| --- | --- |
| `Button`, `IconButton`, card-block actions | `run`, `isStreaming`, `formValidation.validateForm` |
| `Callout` | `getStateField("visible", props.visible)`, auto-dismiss `setValue(false)` |
| `Modal` | `getStateField("open", props.open)`, close sets `false` |
| `Tabs`, `Accordion` | local UI; `getStateField` only if a controlled binding is added |
| `Form`, `FormControl` | `beginForm`/`endForm`, `getFormName`, `getFieldError`, `validateForm` |
| `Input`, `TextArea`, `Select`, `DatePicker`, `Slider` | `getStateField` or field values, `formValidation`, `isStreaming` |
| `CheckBoxGroup`, `RadioGroup`, `SwitchGroup`, `Chips`, `OptionCards` | field values, `setDefaultValue`, `formValidation`, `isStreaming` |
| `EditableTable` | field values, `run("Save Changes", tableName)`, `isStreaming` |
| Charts, tables, cards with query data | `isQueryLoading`; evaluated props from query results |
| `MarkDownRenderer`, `TextContent`, callouts | `ctx.openui.markdown` host bridge |
| `Icon`, `IconButton`, `IconText` | `ctx.openui.icon` host bridge |
| `CodeBlock` | `ctx.openui.highlight` host bridge |
| `Image`, `ImageBlock`, `ImageGallery`, card images | `ctx.openui.resolveAsset` host bridge |

Rows that use `getStateField` update the binding when the runtime is present; their visible
local effect (closing the dialog, hiding a callout, updating the slider output) still happens
without it. A component can be local and contract-aware at the same time.

## 4. React surface being mirrored

| React surface | Native contract / host capability |
| --- | --- |
| `useTriggerAction()` | `ctx.openui.run(...)` |
| `useIsStreaming()` | `ctx.openui.isStreaming` |
| `useIsQueryLoading()` | `ctx.openui.isQueryLoading` |
| `useGetFieldValue()` | `ctx.openui.getFieldValue(...)` |
| `useSetFieldValue()` | `ctx.openui.setFieldValue(...)` |
| `useFormName()` | `ctx.openui.getFormName()` + `beginForm`/`endForm` |
| `useSetDefaultValue()` | `ctx.openui.setDefaultValue(...)` |
| `useFormValidation()` | `ctx.openui.formValidation` |
| `useStateField()` | `ctx.openui.getStateField(...)` |
| `useCreateFormValidation()` | per-Form validation context created by the runtime |
| `RendererProps.onAction` | host action handler |
| `RendererProps.onStateUpdate` | host state/field persistence |
| `RendererProps.initialState` | block state seed |
| `RendererProps.onParseResult` | parse diagnostics/chrome |
| `RendererProps.toolProvider` | query manager tool provider |
| `RendererProps.queryLoader` | host loading UI |
| `RendererProps.onError` | chrome/notices/console |
| `RendererProps.publishObservability` | optional debug hook |
| `useDataSources()` | optional debug view; not needed by pack renderers |

## 5. Implementation order

### Milestone A — local interaction

1. Add `ctx.openui` skeleton, `version` and pack feature detection.
2. State and `getStateField`; convert `Callout` and `Modal`.
3. Local action dispatch and `run` (`@Set`, `@Reset`, `@OpenUrl`, local `Action([...])`);
   buttons and card-block actions.
4. Form scope, fields, defaults, validation and error display; form controls.
5. `EditableTable` local save; complete pack adoption.
6. Host content bridges: markdown, icons, code highlighting and vault assets.
7. Pack-side fidelity: chart tooltips/axes/animations, table sorting/row actions and
   control keyboard/focus behaviour.
8. Browser/integration tests for local flows; update the prompt to advertise only supported
   local actions.

### Milestone B — host integrations

9. Query/mutation manager, tool provider and `isQueryLoading`.
10. Streaming/partial rendering and `@ToAssistant` with a model/agent connection.
11. Persistent state, external action policy and the larger test matrix.

## 6. Testing across the two repositories

The pack stays self-contained; the plugin is the host and owns the real-pair test.

**Pack repository (no plugin source)**

- Manifest, schema, escaping, CSS and showcase-coverage tests.
- jsdom mount tests for local interactions.
- A **contract mock** that implements `ctx.openui` and records calls.
- Tests that each renderer calls the contract with the expected arguments when the mock is
  present, and stays inert (no event, `data-openui-runtime="missing"`) when it is absent.
- The mock is the pack's local contract reference; it does not import the plugin.

**Plugin repository (host)**

- Unit tests for the store, bindings, action steps, form validation, query manager and
  streaming parser.
- An **integration test against a pinned pack artifact**: copy `pack.json`, `render.js` and
  `style.css` from a tagged pack release or pinned commit into a fake vault, render a
  fixture program through the real loader and mount path, and assert no errors or
  placeholders.
- Browser tests for the real Shadow DOM, top layer, focus/selection and theming.
- The integration test pulls the pack; the pack repository does not pull the plugin.

**Shared contract conformance**

- Keep one written contract (this document) as the source of truth.
- Run the same method/behaviour assertions against the pack mock and the plugin runtime.
- Bump `ctx.openui.version` when the contract changes; pack renderers feature-detect it and
  leave contract interactions inert when it is missing. There is no DOM-event fallback.
- If the contract and integration tests grow, move the conformance fixtures to a small
  shared package or a third CI job that checks out both repositories at pinned commits.

**Manual**

- Obsidian checks for focus, selection, modal top layer, hot reload and theming.

This gives full coverage without adding the Janus plugin as a dependency of the pack repo:
the pack tests its side against a mock, the plugin tests the real pair against a pinned pack,
and both run the same contract assertions.

## 7. Non-goals

- Shipping React, React hooks or a React provider.
- Moving the runtime into the pack.
- The separate `openuiChatLibrary` components (`SectionBlock`, `SectionItem`,
  `FollowUpBlock`, `FollowUpItem`) unless that is explicitly decided.
- Pixel-identical visuals with the React pack; Janus uses Obsidian theme variables.
