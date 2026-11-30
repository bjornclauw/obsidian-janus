# Security and trust

Janus is not a sandbox.

- Widgets and inline blocks run with full Obsidian/Electron privileges, like DataviewJS.
- They can access `app`, `require`, the vault, the network and the filesystem.
- The Shadow DOM isolates CSS and DOM, not JavaScript.
- The `ui` API checks paths, extensions and sizes, but widget code can bypass it with `app`.
- Remote URLs and ES modules are rejected for local asset loading, but a widget can still use `fetch` or other browser APIs directly.
- Deleting through the `ui` API moves files to the trash, never permanently.

## API guardrails

The **Settings → Janus** values limit the `ui` API:

- write folders;
- writable extensions;
- maximum write size;
- delete confirmation;
- readable extensions;
- inline-block execution;
- local asset loading.

These are guardrails for accidental writes, not a security boundary. A widget that can run JavaScript can do anything Obsidian can do.

## Local assets

- Only vault-local classic `.js` and `.css` files are accepted.
- Remote URLs, absolute paths, `..`, hidden folders and non-`.js`/`.css` files are rejected.
- `<script type="module">` is rejected.
- The **Allow local assets** setting can disable them.
- `@config` values are data, not asset declarations.

## Practical rules

- Only run widgets and inline blocks you wrote or fully reviewed.
- Treat a widget from a note, a shared vault or the internet as executable code.
- Review `script.js` and any local asset it loads before running it.
- Keep secrets out of widget code and block config.
- Inline blocks are code in the note: they run as soon as the note is previewed.
- When in doubt, disable **Enable inline blocks** or remove the block.
