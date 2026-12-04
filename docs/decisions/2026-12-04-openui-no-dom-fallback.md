---
title: OpenUI pack interactions require ctx.openui
summary: Pack renderers call the runtime contract only; without it, contract interactions stay inert while local UI behaviour stays live
status: accepted
created: 2026-12-04
review_status: reviewed
last_reviewed: 2026-12-04
---

# OpenUI pack interactions require ctx.openui

## Decision

OpenUI pack renderers do not dispatch `janus-openui-action`, `janus-openui-change` or
`janus-openui-submit` events and keep no DOM-event fallback. Anything that leaves the
component runs through `ctx.openui` only.

When `ctx.openui` is absent:

- Contract interactions are inert: button actions, form submit, field writes, defaults,
  validation and editable-table save do nothing.
- The component root carries `data-openui-runtime="missing"` as a non-visual marker. The
  control keeps its normal design; there is no disabled state.
- Component-local behaviour stays live: tabs, accordion, carousel, modal open/close, slider
  display, chips/option-card selection and typing in editable cells.
- Forms still call `preventDefault()` so a submit cannot navigate the note, then stop.

Host bridges (`markdown`, `icon`, `highlight`, `resolveAsset`) keep their local fallbacks;
they are content fidelity, not contract interactions.

## Why

- The plugin never listened for the `janus-openui-*` events. The bridge was dead code and its
  tests gave false confidence.
- One contract path is simpler to test and reason about: the mock in pack tests, the real
  runtime in the plugin.
- A pack that renders every component but silently drops contract calls is an honest preview;
  a half-wired bridge is not.
- Local interactions do not need the runtime. Making tabs or modals dead would look broken for
  no reason.

## Consequences

- Until Milestone A ships, the installed pack is a visual preview: Save, Apply, submit and
  editable-table save do nothing. The pack release/install action waits for the runtime.
- The workbench must pass `ctx.openui` (the mock) or it will show the same inert state.
- Pack tests cover both modes: without runtime (no event, no throw, marker present) and with
  the mock (exact `run`, `setFieldValue`, `validateForm` calls).
- The pack-side contract is amended in place because no host has shipped v1. Future semantic
  changes bump `ctx.openui.version`.

## Alternatives considered

- **Keep the DOM-event fallback.** Rejected: nothing consumes it, it needs a second behaviour
  and it cannot be tested against a real host.
- **Disable contract controls without the runtime.** Rejected: it misrepresents visual parity
  and implies the component is broken.
- **Ship the runtime before finishing the pack.** Not necessary: the pack can be completed and
  reviewed against the mock, then picked up by the plugin.

The runtime boundary itself is unchanged; see
[the runtime decision](2026-12-04-openui-runtime-in-plugin.md) and
[the runtime contract](../openui-runtime-contract.md).
