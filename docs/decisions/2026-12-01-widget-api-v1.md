---
title: Freeze the widget API at version 1
summary: Version the widget contract, allow widget-relative assets, and add metadata, resource paths, safe edits, filtered events and top-level notifications
status: accepted
review_status: reviewed
created: 2026-12-01
last_reviewed: 2026-12-01
---

# Freeze the widget API at version 1

## Choice

The widget API is version **1**. `JANUS_API_VERSION` in `src/widget-api.ts` and `api.json` state the version; widgets declare `janusApi: "1"` in catalogue metadata instead of guessing from the plugin version.

API version 1 covers:

- the `janus` namespaces, methods and semantics;
- the script arguments (`janus`, `root`, `host`, `document`, `window`);
- block syntax, `@inline`, `@config` and config typing;
- widget id and file layout;
- asset resolution;
- state identity and lifecycle;
- print and `min-height` behaviour.

The object is `janus`; it was named `ui` earlier the same day, and the rename is recorded in `2026-12-01-rename-ui-to-janus.md`.

Adding a method or compatible behaviour is a minor change. Removing or changing behaviour needs a major API version.

The same change adds:

- **Widget-relative assets.** A named widget may use `./assets/foo.js`; it resolves under the widget folder. `../` stays rejected. Inline blocks stay vault-relative. This makes a widget folder portable across roots.
- **`janus.metadata`** for tags, aliases, headings, outgoing links and backlinks.
- **`janus.vault.getResourcePath`** for local images and attachments.
- **`janus.vault.process`** for read-modify-write, and `expectedMtime` on `append`/`prepend`.
- **Event filters** by exact note or folder, with an optional non-recursive mode.
- **Top-level `janus.notify` and `janus.confirm`**; the old nested `ui.ui` namespace and the no-op `resize` are removed.
- **Public TypeScript definitions** in `types/janus-widgets.d.ts`.

## Reason

The catalogue and the picker need a contract that is independent of plugin releases. A widget folder that depends on a shared vault path is not portable and cannot be installed from a catalogue into a custom root. Agents and authors need real option types and a small set of vault-native primitives instead of falling back to `app`.

The additions are additive or pre-1.0 corrections. Flattening the old `ui.ui` namespace is a deliberate breaking change made before the API is frozen; it removes an awkward namespace and a no-op that agents would otherwise have to learn.

## Alternatives

- Keep the old `ui.ui` namespace and `resize` and version later: more surface for agents, and the no-op stays misleading.
- Keep asset paths vault-relative only: catalogue widgets either hard-code a root or need a separate shared library install.
- Add a query/search/task API: that is Dataview territory; Janus stays a UI layer. (Partly superseded: a small note filter, `janus.vault.query`, was added later; see [the note query decision](2026-12-07-note-query-and-live-in-widget-api.md).)
- Persist `janus.state`: durable data belongs in notes or `Janus/data/`.
- Publish a shared runtime bundle: only needed for live preview, which is deferred.

## Consequences

- Existing widgets that use the old `ui.ui.notify`/`confirm` or `ui.ui.resize` must move to `janus.notify`/`janus.confirm`; the repo's widgets and docs are updated.
- Named widgets should use `./assets`; inline blocks remain vault-relative.
- `api.json` must change with the plugin version and stay in sync; a test enforces it.
- `backlinks` scans `resolvedLinks`; it is not indexed separately and can be slow on very large vaults.
- `process` still applies the write policy after the callback; a callback that returns non-text fails.
- Event filters are applied before the handler; `path` and `folder` are mutually exclusive.
- This is the basis for the catalogue's `janusApi` range and the picker's catalog/install work.

Decided 2026-12-01, before the catalogue and picker installer.
