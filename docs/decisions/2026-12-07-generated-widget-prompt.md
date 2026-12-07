---
title: Generate the widget-authoring prompt in the plugin
summary: Janus builds the widget prompt from its own typings and live settings instead of relying on a hand-written prompt in the catalogue
status: accepted
review_status: reviewed
created: 2026-12-07
last_reviewed: 2026-12-07
---

# Generate the widget-authoring prompt in the plugin

## Choice

The command **Janus: copy widget prompt** (and a Settings button) assembles the prompt in `src/widget-prompt.ts`. The API reference is `types/janus-widgets.d.ts`, bundled at build time. Vault facts come from the live settings: the Janus folder, write folders and file types, size limit, delete confirmation, the JavaScript and inline-block permissions, and the installed widget ids.

## Reason

A hand-written prompt in another repository fell behind the plugin: it still described full Node and Electron access and lacked `platform`, `requestUrl`, `query` and `live`. A prompt built from the shipped typings changes with the API, and one built from the settings tells the model what this vault allows.

## Consequences

- The prompt owns the rules for models: surfaces, shapes, styling, lifecycle, portability and errors. Keep the text in `src/widget-prompt.ts` current when behaviour changes.
- A test checks that every `janus.*` method named in the prose exists in the typings.
- Adding an API method needs only a typings change to reach the prompt.
- The long-form skills in `janus-catalog` become optional reference. The catalogue's own prompt can be removed once this one is accepted.
