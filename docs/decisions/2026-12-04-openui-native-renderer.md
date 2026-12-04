---
title: OpenUI uses a native Janus renderer
summary: Parse OpenUI Lang with lang-core and render a restricted component library as native DOM inside the existing Shadow DOM
status: accepted
created: 2026-12-04
review_status: reviewed
last_reviewed: 2026-12-04
---

# OpenUI uses a native Janus renderer

> **Update 2026-12-04:** OpenUI components are pack-owned. Janus core ships no component
> implementations. See [the OpenUI integration guide](../openui-integration-guide.md).

## Decision

Janus will use `@openuidev/lang-core` for OpenUI Lang parsing and schema validation, but will render its own restricted component library to native markup inside the existing Janus Shadow DOM.

Classic widgets remain HTML/CSS/JavaScript and are not migrated to React.

The first iteration supports static component trees only. It does not expose arbitrary HTML, JavaScript, model actions, Query/Mutation calls, streaming or a model-provider connection.

## Why

- Preserves Janus v6's native, framework-free widget runtime.
- Reuses the existing Shadow DOM, loading shell, block chrome and cleanup lifecycle.
- Keeps the generated component vocabulary explicit and allow-listed.
- Avoids introducing a second framework runtime for a static note-rendering use case.

## Consequences

- OpenUI blocks use the `@openui` marker and follow the inline-block enable setting.
- The initial component library is intentionally small.
- The parser and its `zod` schema dependency add roughly 560 KB to the bundled `main.js`.
- `JanusRoot` and `Card` require a title so positional arguments stay unambiguous; an empty string omits the heading.
- The component-library prompt can be copied into an external AI assistant.
- The dependency sends install-time telemetry; development installs can opt out with `OPENUI_TELEMETRY_DISABLED=1` or `DO_NOT_TRACK=1`. The bundled plugin does not send runtime telemetry.
- A visual Workbench and model transport can be designed as later work without changing the block renderer contract.
