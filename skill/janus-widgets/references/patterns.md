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
  await ui.ui.notify("Added to inbox");
}
```

## Safe overwrite

```js
const info = await ui.vault.stat("Janus/data/state.json");
await ui.vault.write("Janus/data/state.json", next, {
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

## Config update

```js
await ui.block.setConfig({ title: "Root cause", number: 2 });
await ui.block.setConfig({ subtitle: null });
```

`null` removes a key. Inline blocks need an `@config` section.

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
const open = await ui.state.get("open");
const isOpen = open === true;

button.addEventListener("click", async () => {
  await ui.state.set("open", !isOpen);
  render();
});
```

`ui.state` is memory only. Use a note or `Janus/data/*.json` for persistent data.

## Navigate to a note

```js
await ui.navigation.open("journal/2026-11-12.md");
await ui.navigation.open("journal/2026-11-12.md", { newPane: true });
```

## Confirm before deleting

```js
if (await ui.ui.confirm("Move this note to the trash?")) {
  await ui.vault.delete("journal/old.md");
}
```

`ui.vault.delete` always moves to the trash. The plugin's **Confirm delete** setting may ask again.

## Show a notice

```js
await ui.ui.notify("Saved");
```
