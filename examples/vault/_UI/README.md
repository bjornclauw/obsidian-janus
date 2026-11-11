# UI Bridge widgets

Deze map bevat de HTML/CSS/JavaScript-widgets die door de UI Bridge-plugin worden geladen.

Widgets worden **direct** in de notitie gerenderd, in een Shadow DOM. Dat betekent:

- geen iframe en geen `postMessage`;
- geen buildstap, geen framework;
- CSS en DOM zijn per widget afgeschermd;
- widget-JavaScript draait met volledige Obsidian-rechten, net als DataviewJS.

De `ui`-API is een gemakslaag voor vault-toegang. Het is **geen sandbox**: widgetcode kan ook rechtstreeks bij `app`, `require`, het netwerk en je bestandssysteem. Voer alleen widgets uit die je vertrouwt.

## Demo-widgets

- `weekview` — weekoverzicht met uren en afwezigheid uit `journal/`.
- `workhours` — uren en afwezigheid registreren in frontmatter.
- `command-center` — zoekt notities en voert Obsidian-commando's uit via `app.commands`; bewaart recente items in `localStorage`.
- `weather` — haalt Open-Meteo-data via `fetch`, gebruikt optioneel geolocatie (browser of IP), bewaart een handmatig gekozen stad globaal in `localStorage` en cachet de weerdata.

`command-center` en `weather` laten zien wat directe toegang mogelijk maakt: de Obsidian-commandoregistry, netwerkverzoeken, geolocatie en persistente browseropslag.

## Bestandsstructuur

```text
_UI/widgets/<widget-id>/
├── index.html      markup
├── style.css       styling
└── script.js       logica
```

`<widget-id>` moet beginnen met een letter of cijfer en mag daarna letters, cijfers, `_` en `-` bevatten (max. 48 tekens).

`index.html` is alleen markup. Placeholders zijn niet nodig. De plugin:

1. leest de drie bestanden;
2. maakt een host-element met een Shadow DOM;
3. injecteert `style.css` in de Shadow DOM;
4. zet de inhoud van `<body>` in de Shadow DOM;
5. voert `script.js` uit met `ui`, `root`, `host`, `document` en `window`.

De `document`- en `window`-objecten die je script krijgt, zijn scoped proxies. `document.getElementById()` zoekt binnen de widget, en `document.body` is de widget-body. `root` is de ShadowRoot en `host` is het element in de notitie.

## Gebruik in een notitie

````markdown
```ui
weekview
```
````

Optionele configuratie staat als `key: value`-regels onder de widgetnaam:

````markdown
```ui
weekview
title: Mijn week
```
````

De waarden `true`/`false` worden booleans, getallen worden nummers, de rest blijft tekst. De configuratie is beschikbaar als `ui.context.config`. Een `height` is niet nodig; de widget groeit mee met de notitie.

## Picker

Een leeg `ui`-codeblock toont een picker met alle geldige widgets uit `_UI/widgets`. Klik op een kaart om de widgetnaam in het codeblock te zetten; de inspringing van de fence blijft behouden.

De picker leest optionele info uit `index.html`:

```html
<title>Weekview</title>
<meta name="description" content="Weekoverzicht met uren en afwezigheid.">
<meta name="icon" content="🗓️">
```

Zonder deze tags gebruikt de picker de mapnaam en de eerste letter van de titel. Er is bewust geen live preview; alleen titel, beschrijving en icoon.

## Snelstart

```html
<!doctype html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>Mijn widget</title>
  <meta name="description" content="Korte beschrijving voor de picker.">
  <meta name="icon" content="🧩">
</head>
<body>
  <main id="app">Laden…</main>
</body>
</html>
```

```css
* { box-sizing: border-box; }
html, body {
  margin: 0;
  padding: 0;
  background: transparent;
  color: var(--text-normal);
  font-family: var(--font-text);
}
```

```js
(async () => {
  const notes = await ui.vault.listNotes("journal");
  const app = document.getElementById("app");
  app.textContent = `${notes.length} notities`;
})();
```

`root.querySelector("#app")` werkt ook en is de duidelijkste manier om binnen de widget te zoeken.

## Scriptparameters

```js
((ui, root, host, document, window) => {
  // root   = ShadowRoot van deze widget
  // host   = element in de notitie
  // document/window = scoped proxies
})(...);
```

De plugin roept je script aan met die parameters. Je hoeft ze niet zelf te definiëren; gebruik ze gewoon in je IIFE:

```js
(() => {
  const app = root.querySelector("#app");
  app.textContent = `Widget: ${ui.context.widget}`;
})();
```

## `ui.context`

| Veld | Betekenis |
| --- | --- |
| `widget` | Naam van de widget (mapnaam). |
| `sourcePath` | Pad van de notitie waarin de widget staat. |
| `config` | Object met de `key: value`-regels uit het codeblock. |

## `ui.vault`

Alle paden zijn relatief ten opzichte van de vault en gebruiken `/`. Paden met `..`, verborgen mappen (`.obsidian`, `.trash`, …) en dubbele punten worden geweigerd.

| Methode | Resultaat |
| --- | --- |
| `listNotes(folder = "", options?)` | `[{ path, name, frontmatter, date? }]` voor Markdown-bestanden. |
| `listFiles(folder = "", options?)` | `[{ path, name, extension, size, mtime }]`. |
| `read(path)` | Tekstinhoud. Alleen extensies uit de leeslijst. |
| `readMany(paths)` | `[{ path, content }]`, max. 200 paden. |
| `readJSON(path)` | Geparseerde JSON. |
| `stat(path)` | `{ exists, path, type, size?, mtime?, ctime?, extension? }`, of `null`. |
| `exists(path)` | `true`/`false`. |
| `create(path, content)` | `{ path, mtime, created: true }`; faalt als het bestand bestaat. |
| `write(path, content, options?)` | `{ path, mtime, created }`; maakt aan of overschrijft. |
| `append(path, text)` | `{ path, mtime, created }`. |
| `prepend(path, text)` | `{ path, mtime, created }`. |
| `createFolder(path)` | `{ path }`; maakt tussenliggende mappen aan. |
| `move(path, newPath)` | `{ path, oldPath }`; werkt interne links bij. |
| `delete(path)` | `true`; verplaatst naar de prullenbak. |
| `writeJSON(path, value, options?)` | Zoals `write`, met `JSON.stringify(value, null, 2)`. |

`options.recursive` is standaard `true`. Met `false` worden alleen directe kinderen van de map opgehaald.

`options.fields` beperkt de teruggegeven frontmatter tot die sleutels, bijvoorbeeld `{ fields: ["datum", "start", "stop"] }`.

`options.from` en `options.to` (`YYYY-MM-DD`) filteren op `options.dateField` (standaard `datum`) of, als dat ontbreekt, op een `DD-MM-YYYY`-bestandsnaam.

### Veilig overschrijven

```js
const info = await ui.vault.stat("_UI/data/dashboard.json");
await ui.vault.write("_UI/data/dashboard.json", next, {
  expectedMtime: info ? info.mtime : null
});
```

Klopt de `mtime` niet, dan faalt de schrijfactie met `CONFLICT`. Zonder `expectedMtime` overschrijft `write` zonder controle.

## `ui.frontmatter`

```js
const fm = await ui.frontmatter.get();                    // huidige notitie
const fm = await ui.frontmatter.get("journal/11-11-2026.md");

await ui.frontmatter.update("journal/11-11-2026.md", {
  start: "07:30",
  stop: "16:00",
  afwezig: null                                           // null verwijdert de property
});
```

`update` gebruikt Obsidians `processFrontMatter`, dus YAML blijft intact.

## `ui.navigation`

```js
await ui.navigation.open("journal/12-11-2026.md");
await ui.navigation.open("journal/12-11-2026.md", { newPane: true });
```

Alleen Markdown-notities.

## `ui.dates`

```js
const today = await ui.dates.today(); // "2026-11-11", lokale tijd
```

## `ui.events`

```js
const off = ui.events.on("modify", payload => {
  console.log(payload.path);
});

off(); // stoppen
```

Beschikbare events:

| Event | Payload |
| --- | --- |
| `modify` | `{ path }` |
| `create` | `{ path }` |
| `delete` | `{ path }` |
| `rename` | `{ path, oldPath }` |
| `metadata` | `{ path }` (frontmatter/cache kan gewijzigd zijn) |

`on` geeft een functie terug om je af te melden. De plugin ruimt abonnementen op wanneer de widget opnieuw gerenderd wordt. Debounce je herlaadactie, want Obsidian kan meerdere events kort na elkaar sturen.

## `ui.state`

Kleine, tijdelijke opslag die een her-render van de notitie overleeft:

```js
const saved = await ui.state.get("collapsed"); // waarde of null
await ui.state.set("collapsed", true);
await ui.state.delete("collapsed");
await ui.state.clear();
```

- Leeft in het geheugen van de plugin, niet in de vault.
- Max. 64 KB per waarde, 300 sleutels totaal.
- Scope: dezelfde notitie + dezelfde codeblockinhoud.
- Verdwijnt bij het herladen van de plugin.
- Gebruik dit voor UI-state (open/dicht, geselecteerde tab), niet voor persistente data. Schrijf die naar een notitie of `_UI/data/*.json`.

## `ui.ui`

```js
await ui.ui.notify("Opgeslagen");
const ok = await ui.ui.confirm("Notitie naar de prullenbak?");
ui.ui.resize(320); // compatibiliteit; heeft geen effect meer
```

- `notify(message)` toont een Obsidian-melding.
- `confirm(message)` toont een modale bevestiging en geeft `true`/`false`.
- `resize(height)` is een no-op; de widget groeit automatisch.

## `ui.onUnload`

```js
ui.onUnload(() => clearInterval(timer));
```

Registreert een callback die draait wanneer de widget uit de notitie verdwijnt of opnieuw gerenderd wordt. Gebruik dit voor timers, fetch-aborts en globale listeners. De functie geeft een afmeld-functie terug.

## Schrijfbeleid (plugin-instellingen)

Deze instellingen beperken schrijfacties **via de ui-API**. Ze zijn geen beveiligingsgrens: widgetcode kan de API omzeilen en rechtstreeks `app` gebruiken.

- **Schrijfmappen** — leeg betekent de hele vault, met uitzondering van verborgen mappen.
- **Schrijfbare extensies** — standaard `md,txt,json,csv,tsv,yaml,yml`.
- **Max. schrijfgrootte** — standaard 512 KB per schrijfactie.
- **Bevestig verwijderen** — standaard aan; de plugin vraagt het zelf, ook als de widget dat niet doet.

Verwijderen gaat altijd naar de prullenbak (systeemprullenbak, met Obsidians `.trash` als fallback).

## Foutcodes

Foutmeldingen beginnen met een code, bijvoorbeeld `PATH_INVALID: ...`.

`PATH_INVALID`, `PATH_ESCAPE`, `PATH_HIDDEN`, `PATH_CONFLICT`, `PATH_IS_FOLDER`, `NOT_FOUND`, `ALREADY_EXISTS`, `ARGS_INVALID`, `OPTIONS_INVALID`, `EXTENSION_INVALID`, `READ_EXTENSION_DENIED`, `WRITE_EXTENSION_DENIED`, `WRITE_FOLDER_DENIED`, `WRITE_POLICY_INVALID`, `WRITE_TOO_LARGE`, `CONFLICT`, `CANCELLED`, `UNKNOWN_METHOD`, `EVENT_INVALID`, `EVENT_HANDLER_INVALID`, `STATE_KEY_INVALID`, `STATE_VALUE_INVALID`, `STATE_VALUE_TOO_LARGE`, `JSON_INVALID`, `WIDGET_FILE_MISSING`.

## Recepten

### Dashboard over je journal

```js
const notes = await ui.vault.listNotes("journal", {
  from: "2026-11-09",
  to: "2026-11-15",
  fields: ["datum", "start", "stop"]
});
// [{ path, name, date, frontmatter }]
```

De plugin filtert op datum en leest alleen de notities binnen de reeks. Gebruik `readMany` alleen als je echt de volledige inhoud van meerdere notities nodig hebt.

### Snelle invoer naar een inbox

```js
async function capture(text) {
  const day = await ui.dates.today();
  await ui.vault.append("inbox.md", `- ${day} ${text}\n`);
  await ui.ui.notify("Toegevoegd aan inbox");
}
```

### Live verversen

```js
let timer;
const schedule = () => {
  clearTimeout(timer);
  timer = setTimeout(refresh, 300);
};

for (const name of ["modify", "create", "delete", "rename"]) {
  ui.events.on(name, payload => {
    if ((payload.path || "").startsWith("journal/")) schedule();
  });
}
```

## Styling en DOM

- Gebruik Obsidian-variabelen: `--background-primary`, `--background-secondary`, `--background-modifier-border`, `--text-normal`, `--text-muted`, `--text-accent`, `--interactive-accent`, `--text-on-accent`, `--color-green`, `--color-red`, `--color-orange`, `--font-text`.
- De widget-CSS staat in een Shadow DOM. `html, body` en `:host` werken; `:root` niet.
- `position: fixed` is relatief aan het Obsidian-venster, niet aan de widget. Vermijd het.
- IDs zijn per widget afgeschermd; je kunt gewoon `#app` gebruiken.
- De widget erft de notitiebreedte. Gebruik een grid dat ook op smalle schermen werkt.

## Belangrijk: schrijven naar de eigen notitie

Schrijft een widget naar de notitie waarin hij staat, dan laat Obsidian de notitie opnieuw renderen. De widget wordt opnieuw opgebouwd en `script.js` wordt opnieuw uitgevoerd. Bewaar UI-state daarom in `ui.state` of maak de widget stateless. Vermijd lussen: schrijf niet bij elke `modify`-gebeurtenis opnieuw.

## Beveiliging

- Widgets draaien met volledige Obsidian/Electron-rechten, net als DataviewJS.
- Ze kunnen rechtstreeks bij `app`, `require`, je vault, het netwerk en je bestandssysteem.
- De Shadow DOM isoleert CSS en DOM, niet JavaScript.
- `ui`-paden, extensies en groottelimieten zijn vangrails voor de `ui`-API, geen sandbox.
- Voer alleen widgets uit die je zelf hebt geschreven of volledig hebt gecontroleerd.
