---
title: Local classic assets only
summary: Inline blocks and widgets may load vault-local classic .js and .css files; no remote URLs and no ES modules
status: accepted
review_status: reviewed
last_reviewed: 2026-11-28
created: 2026-11-28
---

# Local classic assets only

## Choice

Inline blocks and widgets may load vault-local classic assets: a named widget uses `./assets/...` inside its folder, and an inline block uses a vault-relative path. Assets are classic scripts and stylesheets only. Remote `http(s)://` URLs and `<script type="module">` are rejected with a clear message.

Loading is enabled by default, with an opt-out setting. The loader is shared by inline blocks and widgets so saving an inline block as a widget preserves its assets.

## Reason

Vault-local assets cover the concrete needs: barcodes (JsBarcode), QR codes (`qrcode-generator`), charts (Chart.js), and shared styling. They work offline, need no network disclosure, and keep one versioned copy in the vault.

Remote CDN loading buys convenience, not capability, for those cases. It adds network dependence, remote code execution, and review risk for an official plugin.

ES modules are a different execution model: an imported module runs in global scope and does not receive the scoped `ui`, `document` or `window` parameters. Module code would query the real document and miss the Shadow DOM, or require `root.querySelector` and a global `ui`, which breaks the current authoring model. Classic scripts can be run through the existing `new Function(…, js)` path with the scoped parameters.

## Consequences

- ESM-only libraries (recent Three.js, React 19, CodeMirror 6, Lit, Observable Plot) need to be bundled to a single IIFE/UMD file and vendored before use.
- There is no zero-install CDN step; a library must be copied into the vault once.
- Local CSS is injected into the shadow root; relative `url()` assets inside it may need their own follow-up decision.
- Asset discovery reads the inline HTML content only; a `@config` value is data, not a `script src`/`link` declaration.
- Saving an inline block as a widget keeps local asset tags in `index.html` and copies `@config` lines into the replacement widget block; the two are independent.
- Remote loading can be revisited later as a separate opt-in decision with the required README network disclosure.
- The barcode case is covered without remote URLs or modules.

Decided 2026-11-28 for `work/inline-widgets/`.
