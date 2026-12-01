---
title: Rename the widget API and block fence from ui to janus
summary: The widget API object and the code fence are named janus; no ui alias is kept
status: accepted
review_status: reviewed
created: 2026-12-01
last_reviewed: 2026-12-01
---

# Rename the widget API and block fence from ui to janus

## Choice

- The object passed to `script.js` is `janus`: `janus.vault`, `janus.state`, `janus.frontmatter`, and so on.
- The code fence is `janus`:

  ````markdown
  ```janus
  weather
  city: Gent
  ```
  ````

- There is no `ui` alias. A `ui` fence is not rendered and a script that calls `ui.*` fails at runtime.
- All documentation, skills, widgets and examples use `janus`.

## Reason

`ui` was named after the `ui` code fence, but the API is mostly capability: vault access, frontmatter, metadata, events and state. Calling it `ui` blurred the boundary we now rely on: **HTML is the widget UI; `janus` is the platform API.** It also made people expect UI helpers such as `ui.menu` or a modal builder that the API deliberately does not have.

Janus has no users or published notes to preserve, so a compatibility alias would only keep the wrong name alive in the docs, the scanner and every new widget. A single name is simpler for the agent and for the codebase.

## Consequences

- Only `janus` fences render. Notes written with `ui` must change the fence and replace `ui.` with `janus.` in their scripts; the plugin's own widgets and docs are migrated.
- The catalogue scanner reads `janus.*` only, so access detection stays accurate for the new name.
- The widget API version stays 1: the method names, arguments and return shapes are unchanged. The API was never released under `ui`.

## Alternatives

- **Keep `ui`.** No migration, but the naming confusion stays, including the wrong expectation of a broad UI kit.
- **Keep `ui` as a deprecated alias for one release.** Smoother for existing notes, but it keeps two names in the docs, the scanner and the skills, which is what we are removing.
