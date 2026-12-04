---
title: The official OpenUI pack lives in its own repository
summary: Build and release the official pack from janus-openui-pack; the plugin repository owns the pack format and loader only
status: accepted
created: 2026-12-04
review_status: reviewed
last_reviewed: 2026-12-04
---

# The official OpenUI pack lives in its own repository

## Decision

The official OpenUI component pack is built, tested and released from a separate repository,
`janus-openui-pack`. The Janus plugin repository owns the pack format, the loader, prompt
assembly and fixture tests. It does not contain the official component manifest or native
renderers.

The pack manifest is generated from `@openuidev/react-ui/genui-lib` at a pinned upstream
version. The pack repository can bump that version and publish a new release without a Janus
plugin release.

## Why

- The pack changes more often than the plugin and follows upstream OpenUI releases.
- Manifest generation needs React tooling; keeping it out of the plugin keeps the plugin
  build and dependencies small.
- A separate repository can run its own CI to regenerate the manifest, validate the
  renderers and publish a signed release.
- Users can update components without updating the plugin, once the install path exists.
- The test pack stays a small loader fixture in the plugin repository.

## Consequences

- The plugin loader must support the manifest fields the official pack uses: shared `defs`,
  `componentGroups`, pack-owned `prompt` data and prompt filtering by available renderers.
- `examples/openui-test-pack/` remains a fixture, not the normal pack.
- Installing the official pack replaces `janus-test`; component names are globally unique,
  so both packs cannot be installed together.
- The Settings install/update action comes after the pack repository publishes releases.
  Manual install is the fallback until the Obsidian policy on downloading plugin data is
  confirmed.
- Format changes must be coordinated between the two repositories. The plugin's integration
  test should consume a released pack or a pinned pack artifact, not the pack's working tree.
