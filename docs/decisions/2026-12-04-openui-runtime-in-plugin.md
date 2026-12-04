---
title: The OpenUI runtime lives in the Janus plugin
summary: State, actions, queries, streaming and validation belong to the host plugin; packs stay renderer-only and receive a native runtime context
status: accepted
created: 2026-12-04
review_status: reviewed
last_reviewed: 2026-12-04
---

# The OpenUI runtime lives in the Janus plugin

## Decision

The OpenUI runtime lives in `obsidian-janus`, built on the framework-free parts of
`@openuidev/lang-core`. `janus-openui-pack` stays a renderer-only component pack.

The native pack contract will expose a plain `ctx.openui` object with the capabilities the
React pack consumes through `@openuidev/react-lang` hooks: run an action, read and write
field values, check streaming/loading state and validate a form. We mirror the capabilities,
not the React hooks.

## Why

- The runtime needs the block lifecycle, `WidgetApi`, vault access, policy and the future
  assistant connection. Those belong to the host, not to a component pack.
- Packs are versioned and updated independently; one runtime must serve every pack.
- React hooks only work inside a React tree. Copying them would mean shipping React, which
  defeats the native pack.
- `@openuidev/lang-core` already provides the framework-free evaluator, store, query manager,
  streaming parser and action primitives.
- The React pack is the behavior reference, not a runtime dependency.

## Consequences

- Pack changes are small: renderers receive evaluated props and call `ctx.openui.run(action)`,
  `ctx.openui.getFieldValue(...)` and similar methods.
- Pack renderers call `ctx.openui` only. Without it, contract interactions stay inert while
  component-local behaviour stays live; there is no DOM-event fallback. See
  [the no-fallback decision](2026-12-04-openui-no-dom-fallback.md).
- Runtime work in the plugin: state and bindings, action dispatch, queries and mutations,
  streaming/partial rendering, and form validation.
- We do not copy or ship the React hooks from `@openuidev/react-lang`.
- If the runtime is ever reused outside Obsidian, extract it to a shared package; never put
  it in the component pack repository.
