(() => {
  const $ = id => root.querySelector("#" + id);
  const pad = n => String(n).padStart(2, "0");
  const DEFAULT_FOLDER = "Technicians/WorkInspections";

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
      date: `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`,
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

  function buildContent(dateFm, timeFm) {
    return `---
type: work-inspection
date: ${dateFm}
time: ${timeFm}
location:
  - Fill in location
function_location:
attendees:
  - 
tags:
  - positive
  - error
  - warning
processed: false
date_processed:
---

# Work site inspection:

## Info:
| **Location:** | \`=this.location\`                        |
| ------------ | --------------------------------------- |
| **Floc:**    | \`=this.function_location\`               |
| Date:        | \`=dateformat(this.date, "dd-MM-yyyy")\` |
| Time:        | \`=this.time\`                            |
\`\`\`dataview
TABLE attendees, tags
FROM ""
WHERE file.name = this.file.name

\`\`\`
## Photos:

---
<div class="page-break" style="page-break-before: always;"></div>

## Observations:
- 
## Actions:
- 
## Remarks:
-
`;
  }

  async function createWpi() {
    if (busy) return;
    busy = true;
    setBusy(true);
    setStatus("Working…");

    const target = renderTarget();

    try {
      try {
        await ui.vault.createFolder(target.folderPath);
      } catch (error) {
        throw new Error(`Failed to create folder: ${error.message}`);
      }

      let files;
      try {
        files = await ui.vault.listFiles(target.folderPath, { recursive: false });
      } catch (error) {
        throw new Error(`Failed to read folder: ${error.message}`);
      }

      const prefix = `WPI - ${target.dateLabel} - `;
      let number = highestNumber(Array.isArray(files) ? files : [], prefix) + 1;
      const content = buildContent(target.date, target.time);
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
          throw new Error(`Failed to create note: ${error.message}`);
        }
      }

      if (!created) throw new Error("No free number found.");
      setStatus(`Created: ${title}`, "success");

      try {
        await ui.navigation.open(path, { newPane: false });
      } catch (error) {
        setStatus(`Created, but failed to open: ${error.message}`, "error");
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
