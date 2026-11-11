(() => {
  const $ = id => root.querySelector("#" + id);
  const pad = n => String(n).padStart(2, "0");
  const DEFAULT_FOLDER = "Notes";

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

  function currentTarget() {
    const now = new Date();
    const date = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
    const time = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
    return {
      date,
      time,
      folderPath: baseFolder
    };
  }

  function renderTarget(target = currentTarget()) {
    const node = $("nn-folder");
    node.textContent = target.folderPath;
    node.title = target.folderPath;
    return target;
  }

  function setStatus(text, tone = "") {
    const node = $("nn-status");
    node.textContent = text || "";
    node.classList.toggle("is-success", tone === "success");
    node.classList.toggle("is-error", tone === "error");
  }

  function setBusy(active) {
    $("nn-app").setAttribute("aria-busy", active ? "true" : "false");
    $("nn-create").disabled = active;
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
type: note
date: ${dateFm}
time: ${timeFm}
tags:
  - note
---

# Note ${dateFm}

## Summary:
- 
## Details:
- 
`;
  }

  async function createNote() {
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

      const prefix = `Note - ${target.date} - `;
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

  $("nn-create").addEventListener("click", () => { void createNote(); });
  renderTarget();
})();
