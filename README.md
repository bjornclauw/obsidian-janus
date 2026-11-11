# Obsidian UI Bridge

Een Obsidian-plugin die widgets uit je vault laadt via `ui`-codeblocks. Elke widget is gewone HTML, CSS en JavaScript, direct gerenderd in de notitie binnen een Shadow DOM. Geen iframe, geen `postMessage`, geen buildstap.

Gemaakt om lokale modellen custom dashboards en UI's te laten bouwen zonder DataviewJS.

> **Belangrijk:** widgets draaien met volledige Obsidian/Electron-rechten, net als DataviewJS. De Shadow DOM isoleert CSS en DOM, niet JavaScript. Voer alleen widgets uit die je vertrouwt.

## Structuur

```text
.
├── src/                    TypeScript-bron
├── main.js                 build-output (gitignored, via npm run build)
├── manifest.json
├── styles.css
├── versions.json
├── test/                   Node-tests
└── examples/vault/         demo-vault met _UI/widgets
    └── _UI/
        ├── README.md       volledige API-referentie
        ├── LLM-GUIDE.md    instructies voor een lokaal model
        └── widgets/
            ├── weekview/
            ├── workhours/
            ├── command-center/
            └── weather/
```

## Wat de plugin kan

- Widgets direct in de notitie renderen, met CSS/DOM-scoping via Shadow DOM.
- Een leeg `ui`-codeblock toont een picker met de beschikbare widgets; klikken vult de widgetnaam in.
- Lezen: notities en bestanden lijsten, tekst/JSON lezen, frontmatter uitlezen en datumreeksen filteren.
- Schrijven: bestanden aanmaken, overschrijven, append/prepend, mappen maken, verplaatsen en naar de prullenbak verwijderen.
- Veilig overschrijven met `expectedMtime` (optimistic concurrency).
- Live events (`modify`, `create`, `delete`, `rename`, `metadata`) en tijdelijke UI-state die een her-render overleeft.
- Geen buildstap of framework voor widgets: drie bestanden zijn genoeg.

## Installatie

### Handmatig

1. Bouw de plugin (of download `main.js` uit een release):

   ```powershell
   npm install
   npm run build
   ```

2. Kopieer `main.js`, `manifest.json` en `styles.css` naar `YourVault/.obsidian/plugins/ui-bridge/`.
3. Kopieer `examples/vault/_UI` naar de hoofdmap van je vault.
4. Ga in Obsidian naar **Settings → Community plugins**.
5. Schakel Restricted mode uit als dat nog aan staat.
6. Herlaad de plugins of herstart Obsidian.
7. Activeer **UI Bridge**.

### Ontwikkelen

- `npm run dev` — esbuild in watch mode, schrijft `main.js`.
- `npm run build` — typecheck + productiebuild.
- `npm run typecheck` — alleen TypeScript controleren.
- `npm test` — build en daarna de Node-tests.

Tijdens ontwikkeling kun je deze repo als pluginmap gebruiken: clone of symlink hem naar `YourVault/.obsidian/plugins/ui-bridge/`.

## Gebruik

````markdown
```ui
weekview
```
````

Optionele configuratie:

````markdown
```ui
weekview
title: Mijn week
```
````

Widgets zoeken standaard in `journal/`. Dagnotities beginnen met `DD-MM-YYYY`, bijvoorbeeld `11-11-2026.md`.

Een leeg `ui`-codeblock toont een picker met de widgets uit `_UI/widgets`. De picker leest `<title>`, `<meta name="description">` en `<meta name="icon">` uit `index.html`; zonder die tags valt hij terug op de mapnaam en de eerste letter van de titel. Klik op een kaart om de widgetnaam in het codeblock te zetten. Er is bewust geen live preview.

De demo's:

- `weekview` — weekoverzicht met uren en afwezigheid.
- `workhours` — uren en afwezigheid registreren.
- `command-center` — zoekt notities en voert Obsidian-commando's uit via `app.commands`; recente items worden in `localStorage` bewaard.
- `weather` — live weer via Open-Meteo (`fetch`), optioneel met geolocatie en cache in `localStorage`.

````markdown
```ui
command-center
```
````

````markdown
```ui
weather
latitude: 51.05
longitude: 3.72
city: Gent
```
````

`weather` accepts `latitude`, `longitude`, `city`, `units` (`metric` of `imperial`) en `refreshMinutes` (5–120). Je kunt ook een stad typen in het zoekveld; die keuze wordt globaal in `localStorage` bewaard en door nieuwe weather-widgets gebruikt. De 📍-knop probeert browsergeolocatie en valt daarna terug op IP-locatie via `ipwho.is`; de × wist de opgeslagen locatie en valt terug op het codeblock.

## API in het kort

```js
await ui.vault.listNotes("journal", {
  from: "2026-11-09",
  to: "2026-11-15"
});
await ui.vault.read("journal/11-11-2026.md");
await ui.vault.write("_UI/data/state.json", "{}");
await ui.vault.append("inbox.md", "- nieuwe regel\n");
await ui.frontmatter.update(undefined, { start: "07:30" });
await ui.vault.delete("journal/oud.md");
ui.events.on("modify", payload => console.log(payload.path));
await ui.state.set("collapsed", true);
```

Zie `examples/vault/_UI/README.md` voor alle methodes, opties en foutcodes.

## Instellingen

Onder **Settings → UI Bridge**:

- **Schrijfmappen** — leeg = hele vault, verborgen mappen altijd geblokkeerd.
- **Schrijfbare extensies** — standaard tekst- en dataformaten.
- **Leesbare extensies** — standaard inclusief `md`, `json`, `csv`, `js`, `html`.
- **Max. schrijfgrootte** — standaard 512 KB.
- **Bevestig verwijderen** — standaard aan.

Deze instellingen bewaken schrijfacties **via de `ui`-API**. Ze zijn geen sandbox: widgetcode kan de API omzeilen en rechtstreeks `app` gebruiken.

## Eigen widgets

Maak `_UI/widgets/<id>/` met `index.html`, `style.css` en `script.js`. De HTML is alleen markup; de plugin injecteert de CSS in een Shadow DOM en voert `script.js` uit met `ui`, `root`, `host`, `document` en `window`. Voeg optioneel `<title>`, `<meta name="description">` en `<meta name="icon">` toe voor de picker. Geef een lokaal model `examples/vault/_UI/LLM-GUIDE.md` als context en vraag om die drie bestanden.

## Publiceren

- `manifest.json` staat in de repo-root; `main.js` is het build-artifact.
- `versions.json` koppelt elke pluginversie aan de minimale Obsidian-versie.
- Maak een GitHub-release met tag gelijk aan de versie (zonder `v`) en voeg `manifest.json`, `main.js` en `styles.css` als assets toe.
- Dien daarna een PR in bij `obsidianmd/obsidian-releases`.

## Beveiliging en beperkingen

- Widgets draaien met volledige Obsidian/Electron-rechten, net als DataviewJS. Ze kunnen bij `app`, `require`, je vault, het netwerk en je bestandssysteem.
- De Shadow DOM isoleert CSS en DOM, niet JavaScript. Het is geen beveiligingsgrens.
- De `ui`-API valideert paden, extensies en groottes, maar een widget kan die omzeilen met `app`.
- Verwijderen gaat naar de prullenbak, nooit permanent.
- Schrijven naar de notitie waarin de widget staat, veroorzaakt een her-render; de widget wordt opnieuw opgebouwd. Gebruik `ui.state` voor UI-state en notities of `_UI/data/*.json` voor persistente data.
- Voer alleen widgets uit die je zelf hebt geschreven of volledig hebt gecontroleerd.
