---
title: Dynamic code execution and Obsidian's automated review
summary: Janus keeps running user widget scripts with new Function, discloses it, and lints against the Obsidian review rules
status: accepted
review_status: reviewed
created: 2026-12-08
last_reviewed: 2026-12-08
---

# Dynamic code execution and Obsidian's automated review

## Context

Obsidian's automated review scans every version of a community plugin. Its rules come from `eslint-plugin-obsidianmd`. One rule, `no-new-func`, reports the `Function` constructor, and Obsidian does not allow that rule to be disabled with a comment. Janus calls `new Function` in two places: widget scripts (`src/renderer.ts`) and OpenUI packs (`src/openui-pack.ts`). Running the code that users keep in their vault is the purpose of the plugin, as with DataviewJS.

The developer policies do not address running user-provided code. They prohibit obfuscation, client-side telemetry and plugins that install or update themselves. Janus does none of these.

## Choice

- Keep `new Function` for both. Do not hide it (no `Reflect.construct`, no indirect lookup of the constructor): that would be obfuscation.
- Scripts and packs run only when the global JavaScript permission is on. It is off by default.
- Nothing is downloaded or updated at runtime. Remote scripts and ES modules are not supported.
- The README states this plainly, together with network use.
- `npm run lint` runs the Obsidian review rules in CI. The `no-new-func` finding in those two files is a warning in our config; every other finding is an error.

## Consequences

- The automated review reports the two calls. Expect human review and a caution-style label. Plugins that run user JavaScript already exist in the directory.
- Adding any other new violation fails CI.
- If Obsidian offers a sanctioned way to run user scripts, adopt it and remove the exception.
