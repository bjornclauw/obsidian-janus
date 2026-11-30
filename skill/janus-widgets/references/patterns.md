# Common patterns

## Read notes in a date range

```js
const notes = await ui.vault.listNotes("journal", {
  from: "2026-11-09",
  to: "2026-11-15",
  fields: ["date", "start", "stop"]
});
```

Use `readMany` only when the full content is needed:

```js
const items = await ui.vault.readMany(notes.map(note => note.path));
```

## Quick capture

```js
async function capture(text) {
  const day = ui.dates.today();
  await ui.vault.append("inbox.md", `- ${day} ${text}\n`);
  await ui.notify("Added to inbox");
}
```

## Safe overwrite

```js
const info = await ui.vault.stat("Janus/data/export.json");
await ui.vault.write("Janus/data/export.json", next, {
  expectedMtime: info ? info.mtime : null
});
```

On `CONFLICT`, re-read the file and retry with the new `mtime`.

## Frontmatter update

```js
await ui.frontmatter.update("journal/2026-11-11.md", {
  start: "07:30",
  stop: "16:00",
  absent: null
});
```

Omitting the path updates the note containing the widget.

## Persist a durable runtime choice

```js
await ui.frontmatter.update(undefined, { dashboard_period: "week" });
```

Read the property when the widget starts. A property write may rebuild the widget through Obsidian's normal lifecycle, so clean up with `ui.onUnload` and restore the UI from frontmatter. Keep values that only need to survive a re-render during this plugin session in `ui.state` instead.

## Live refresh

```js
let timer;

function schedule() {
  clearTimeout(timer);
  timer = setTimeout(refresh, 300);
}

for (const name of ["modify", "create", "delete", "rename"]) {
  ui.events.on(name, payload => {
    if ((payload.path || "").startsWith("journal/")) schedule();
  });
}

ui.onUnload(() => clearTimeout(timer));
```

Check `payload.path`; events fire for the whole vault. Debounce because Obsidian can send several events quickly.

## Keep UI state across a re-render

```js
let isOpen = (await ui.state.get("open")) === true;

button.addEventListener("click", async () => {
  isOpen = !isOpen;
  await ui.state.set("open", isOpen);
  render();
});
```

`ui.state` is memory only, but closing and reopening a note does not clear it while Janus remains loaded. Use note properties for most durable runtime values; use block config for a small durable choice only when the widget explicitly writes it. Reserve `Janus/data/` for files the widget creates.

## Navigate to a note

```js
await ui.navigation.open("journal/2026-11-12.md");
await ui.navigation.open("journal/2026-11-12.md", { newPane: true });
```

## Confirm before deleting

```js
if (await ui.confirm("Move this note to the trash?")) {
  await ui.vault.delete("journal/old.md");
}
```

`ui.vault.delete` always moves to the trash. The plugin's **Confirm delete** setting may ask again.

## Show a notice

```js
await ui.notify("Saved");
```
