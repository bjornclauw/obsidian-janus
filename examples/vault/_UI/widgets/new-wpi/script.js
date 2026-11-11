(() => {
  const $ = id => root.querySelector("#" + id);
  const pad = n => String(n).padStart(2, "0");
  const DEFAULT_FOLDER = "Techniekers/Werkinspecties";

  const config = ui.context.config || {};
  const baseFolder = resolveFolder(config.folder);

  let busy = false;

  function resolveFolder(value) {
    const raw = typeof value === "string" ? value.trim() : "";
    const cleaned = (raw || DEFAULT_FOLDER)
      .replace(/\\/g, "/")
      .replace(/\/{2,}/g, "/")
      .replace(/^\/+|\/+$/g, "");
    return cleaned || DEFAULT_FOLDER;
  }

  function isoWeek(date) {
    const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
    d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7));
    const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
    return Math.ceil((((d - yearStart) / 86400000) + 1) / 7);
  }

  function isoYear(date) {
    const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
    d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7));
    return d.getUTCFullYear();
  }

  function currentTarget() {
    const now = new Date();
    const year = isoYear(now);
    const week = pad(isoWeek(now));
    return {
      datum: `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`,
      dateLabel: `${pad(now.getDate())}-${pad(now.getMonth() + 1)}-${now.getFullYear()}`,
      time: `${pad(now.getHours())}:${pad(now.getMinutes())}`,
      folderPath: `${baseFolder}/${year}/W${week}`
    };
  }

  function renderTarget(target = currentTarget()) {
    const node = $("nw-folder");
    node.textContent = target.folderPath;
    node.title = target.folderPath;
    return target;
  }

  function setStatus(text, tone = "") {
    const node = $("nw-status");
    node.textContent = text || "";
    node.classList.toggle("is-success", tone === "success");
    node.classList.toggle("is-error", tone === "error");
  }

  function setBusy(active) {
    $("nw-app").setAttribute("aria-busy", active ? "true" : "false");
    $("nw-create").disabled = active;
  }

  function highestNumber(files, prefix) {
    let highest = 0;
    for (const file of files) {
      const raw = String((file && (file.name || file.path)) || "");
      const name = raw.split("/").pop().replace(/\.md$/i, "");
      if (!name.startsWith(prefix)) continue;
      const suffix = name.slice(prefix.length);
      if (!/^\d+$/.test(suffix)) continue;
      const value = Number(suffix);
      if (Number.isSafeInteger(value)) highest = Math.max(highest, value);
    }
    return highest;
  }

  function buildContent(datumFm, tijdstip) {
    return `---
type: werkinspectie
datum: ${datumFm}
tijdstip: ${tijdstip}
locatie:
  - Vul locatie in
functielocatie:
betrokkenen:
  - 
tags:
  - positief
  - fout
  - waarschuwing
processed: false
datum_processed:
---

# Werkplek inspectie:

## Info:
| **Locatie:** | \`=this.locatie\`                         |
| ------------ | --------------------------------------- |
| **Floc:**    | \`=this.functielocatie\`                  |
| Datum:       | \`=dateformat(this.datum, "dd-MM-yyyy")\` |
| Tijdstip:    | \`=this.tijdstip\`                        |
\`\`\`dataview
TABLE betrokkenen, tags
FROM ""
WHERE file.name = this.file.name

\`\`\`
## Foto's:

---
<div class="page-break" style="page-break-before: always;"></div>

## Observaties:
- 
## Acties:
- 
## Opmerkingen:
-
`;
  }

  async function createWpi() {
    if (busy) return;
    busy = true;
    setBusy(true);
    setStatus("Bezig…");

    const target = renderTarget();

    try {
      try {
        await ui.vault.createFolder(target.folderPath);
      } catch (error) {
        throw new Error(`Map aanmaken mislukt: ${error.message}`);
      }

      let files;
      try {
        files = await ui.vault.listFiles(target.folderPath, { recursive: false });
      } catch (error) {
        throw new Error(`Map lezen mislukt: ${error.message}`);
      }

      const prefix = `WPI - ${target.dateLabel} - `;
      let number = highestNumber(Array.isArray(files) ? files : [], prefix) + 1;
      const content = buildContent(target.datum, target.time);
      let title = "";
      let path = "";
      let created = false;

      for (let attempt = 0; attempt < 5; attempt += 1, number += 1) {
        title = `${prefix}${String(number).padStart(3, "0")}`;
        path = `${target.folderPath}/${title}.md`;
        try {
          await ui.vault.create(path, content);
          created = true;
          break;
        } catch (error) {
          if (String(error.message).startsWith("ALREADY_EXISTS") && attempt < 4) continue;
          throw new Error(`Notitie aanmaken mislukt: ${error.message}`);
        }
      }

      if (!created) throw new Error("Geen vrij nummer gevonden.");
      setStatus(`Aangemaakt: ${title}`, "success");

      try {
        await ui.navigation.open(path, { newPane: false });
      } catch (error) {
        setStatus(`Aangemaakt, maar openen mislukt: ${error.message}`, "error");
      }
    } catch (error) {
      setStatus(error.message, "error");
    } finally {
      busy = false;
      setBusy(false);
    }
  }

  $("nw-create").addEventListener("click", () => { void createWpi(); });
  renderTarget();
})();
