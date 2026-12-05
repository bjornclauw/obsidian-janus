---
title: Which Node versions should the build and CI support?
summary: Resolve the Node 24 CI versus engines >=20 mismatch
status: resolved
type: choice
options:
  - Node 24 only, bump engines to >=24
  - Node 20 and 24 matrix
  - Keep the current mismatch
created: 2026-12-05
updated: 2026-12-05
---

# Which Node versions should the build and CI support?

## Question

CI uses Node 24 while `package.json` engines allow Node >=20. Which contract should the project
declare and test?

## Why it matters

Node 24 only is the smallest and most consistent toolchain, but excludes developers on Node 20/22.
A 20+24 matrix honors the current engines field but doubles the test jobs. Keeping the mismatch
means local and CI behavior can differ without warning.

## Answer
Node 24 only, bump engines to >=24
