# Pinned OpenUI fixture pack

A small, frozen pack used by `test/main.test.js` and `test/browser/openui.mjs` to exercise the
real pack loader, `ctx.openui` runtime, forms and host bridges without depending on the sibling
`janus-openui-pack` repository.

It is a test fixture, not a distributable pack. Keep it versioned with the plugin's runtime
contract; regenerate or extend it when the `ctx.openui` contract changes, not when the official
pack changes.
