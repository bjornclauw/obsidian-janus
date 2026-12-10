# Per-widget approval gate

Status: accepted (2026-12-09)

## Context

`Enable JavaScript` is one global switch. Once on, every widget in the vault runs, including ones that were synced, installed or pasted in. Users had no view of what a widget does before it ran.

## Decision

The first time a named widget with code renders, and again whenever its code changes, Janus shows a card in the widget body instead of running it. The card lists what a static scan of the code found (vault reads, writes, deletes, moves, network hosts, raw `app`/`require` access, eval and similar). The user picks **Allow and run** or **Don't run**.

- Applies to named widgets (`index.html`/`script.js` and `index.openui`). Inline blocks are not gated yet.
- Widgets with only HTML and CSS are not gated.
- An approval is stored in plugin settings as widget id plus a SHA-256 fingerprint of its runtime files. A changed file means a new approval.
- The scan is `src/widget-audit.ts` (acorn). It follows the same rules as the catalogue scanner.
- Setting `Review widgets before they run` (default on) turns it off; `Reset widget approvals` clears all approvals.
- It does not apply when JavaScript is off, because nothing runs then.

## Limits

This is informed consent from a heuristic read of the source, not a sandbox. Code that builds calls at runtime is flagged but cannot be checked. Approved code still has the access described in the README.

## Addendum: manager and updates (2026-12-10)

- **Manage widgets** lists installed widgets with status (approved, changed since approval, not approved, no code), the scan result, and Approve, Revoke, Edit, Update and Delete.
- The scanned set is shared by the renderer and the manager (`src/widget-store.ts`): `index.openui`, or `index.html`, `style.css`, `script.js` and `assets/*.js|css`. `widget.json` is not fingerprinted.
- Updates stay paste-only. The dialog shows the file diff and the change in capabilities, then writes in place; it never replaces the folder wholesale.
