---
title: Use Node 24 as the build and CI baseline
summary: The repository supports one Node toolchain and drops the untested Node 20 allowance
status: accepted
review_status: reviewed
created: 2026-12-05
last_reviewed: 2026-12-05
---

# Use Node 24 as the build and CI baseline

## Choice

Use Node 24 for local build tooling and CI. Raise `package.json` `engines.node` to `>=24`; do not
run a Node 20 matrix.

## Reason

One toolchain matches what CI actually runs and removes the current mismatch between
`engines >=20` and the Node 24 job. The plugin itself runs inside Obsidian's Electron runtime, so
this only concerns repository tooling.

## Consequences

- Developers on Node 20 or 22 need Node 24 to run the repository commands.
- CI keeps one Node version and one set of jobs.
- Release notes and developer docs should state the Node 24 baseline.
