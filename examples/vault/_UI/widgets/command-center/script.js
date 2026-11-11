(() => {
  const $ = id => root.querySelector("#" + id);
  const RECENT_COMMANDS = "ui-bridge:command-center:commands";
  const RECENT_NOTES = "ui-bridge:command-center:notes";
  const MAX_COMMANDS = 14;
  const appRef = (typeof app !== "undefined" && app) || window.app;

  let commands = [];
  let notes = [];
  let results = [];
  let selected = 0;
  let recentCommands = readJson(RECENT_COMMANDS, []);
  let recentNotes = readJson(RECENT_NOTES, []);
  let reloadTimer = null;

  function readJson(key, fallback) {
    try {
      const value = JSON.parse(localStorage.getItem(key) || "null");
      return Array.isArray(value) ? value : fallback;
    } catch {
      return fallback;
    }
  }

  function writeJson(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {}
  }

  function setMessage(text) {
    $("message").textContent = text || "";
  }

  function loadCommands() {
    const registry = appRef && appRef.commands ? appRef.commands.commands : null;
    const list = registry ? Object.values(registry) : [];
    commands = list.filter(command =>
      command
      && typeof command.id === "string"
      && typeof command.name === "string"
      && command.id !== "ui-bridge-reload-current-note"
    );
    commands.sort((left, right) => left.name.localeCompare(right.name));
  }

  function loadNotes() {
    notes = appRef && appRef.vault ? appRef.vault.getMarkdownFiles() : [];
    notes.sort((left, right) => left.path.localeCompare(right.path));
  }

  function commandById(id) {
    return commands.find(command => command.id === id) || null;
  }

  function dailyCommand() {
    return commands.find(command =>
      command.id.startsWith("daily-notes") && /today|vandaag|open/i.test(command.name)
    ) || commands.find(command => command.id === "daily-notes") || null;
  }

  function quickActions() {
    const actions = [];
    const palette = commandById("command-palette:open");
    if (palette) actions.push({ label: "⌘ Commando's", command: palette });
    const search = commandById("global-search:open");
    if (search) actions.push({ label: "Zoeken", command: search });
    const graph = commandById("graph:open");
    if (graph) actions.push({ label: "Graph", command: graph });
    const daily = dailyCommand();
    if (daily) actions.push({ label: "Dagelijkse notitie", command: daily });
    const newFile = commands.find(command =>
      command.id === "file-explorer:new-file" || /new note|nieuwe notitie/i.test(command.name)
    );
    if (newFile) actions.push({ label: "Nieuwe notitie", command: newFile });
    return actions;
  }

  function renderMeta() {
    $("meta").textContent = `${notes.length} notities · ${commands.length} commando's`;
  }

  function renderQuick() {
    const container = $("quick");
    container.replaceChildren();
    for (const action of quickActions()) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "cc-quick-btn";
      button.textContent = action.label;
      button.addEventListener("click", () => void runCommand(action.command));
      container.append(button);
    }
  }

  function recentCommandList() {
    const seen = new Set();
    const out = [];
    for (const id of recentCommands) {
      const command = commandById(id);
      if (command && !seen.has(id)) {
        seen.add(id);
        out.push(command);
      }
    }
    for (const command of commands) {
      if (out.length >= MAX_COMMANDS) break;
      if (!seen.has(command.id)) {
        seen.add(command.id);
        out.push(command);
      }
    }
    return out;
  }

  function search() {
    const query = $("q").value.trim().toLowerCase();
    const noteMatches = query
      ? notes
        .filter(file => file.path.toLowerCase().includes(query) || file.basename.toLowerCase().includes(query))
        .slice(0, 6)
      : recentNotes
        .map(path => notes.find(file => file.path === path))
        .filter(Boolean)
        .slice(0, 6);

    const commandMatches = (query
      ? commands.filter(command =>
        command.name.toLowerCase().includes(query) || command.id.toLowerCase().includes(query)
      )
      : recentCommandList()
    ).slice(0, MAX_COMMANDS);

    results = [
      ...noteMatches.map(file => ({
        kind: "note",
        id: file.path,
        title: file.basename,
        subtitle: file.path
      })),
      ...commandMatches.map(command => ({
        kind: "command",
        id: command.id,
        title: command.name,
        subtitle: command.id
      }))
    ];
    selected = 0;
    renderResults();
  }

  function renderResults() {
    const container = $("results");
    container.replaceChildren();
    if (!results.length) {
      const empty = document.createElement("div");
      empty.className = "cc-empty";
      empty.textContent = $("q").value.trim() ? "Geen resultaten." : "Typ om te zoeken.";
      container.append(empty);
      return;
    }

    results.forEach((item, index) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "cc-item" + (index === selected ? " selected" : "");

      const icon = document.createElement("span");
      icon.className = "cc-icon";
      icon.textContent = item.kind === "note" ? "📄" : "⌘";

      const main = document.createElement("span");
      main.className = "cc-main";
      const name = document.createElement("span");
      name.className = "cc-name";
      name.textContent = item.title;
      const subtitle = document.createElement("span");
      subtitle.className = "cc-sub";
      subtitle.textContent = item.subtitle;
      main.append(name, subtitle);

      const badge = document.createElement("span");
      badge.className = "cc-badge";
      badge.textContent = item.kind === "note" ? "notitie" : "commando";

      button.append(icon, main, badge);
      button.addEventListener("click", () => void execute(item));
      container.append(button);
    });
  }

  function remember(list, id, limit, key) {
    const next = [id, ...list.filter(item => item !== id)].slice(0, limit);
    writeJson(key, next);
    return next;
  }

  async function execute(item) {
    setMessage("");
    try {
      if (item.kind === "note") {
        recentNotes = remember(recentNotes, item.id, 12, RECENT_NOTES);
        await ui.navigation.open(item.id);
        return;
      }
      recentCommands = remember(recentCommands, item.id, 20, RECENT_COMMANDS);
      const ok = await Promise.resolve(appRef.commands.executeCommandById(item.id));
      if (ok === false) setMessage(`Commando kon niet worden uitgevoerd: ${item.title}`);
    } catch (error) {
      setMessage(`Fout: ${error.message}`);
    }
  }

  async function runCommand(command) {
    setMessage("");
    try {
      recentCommands = remember(recentCommands, command.id, 20, RECENT_COMMANDS);
      const ok = await Promise.resolve(appRef.commands.executeCommandById(command.id));
      if (ok === false) setMessage(`Commando kon niet worden uitgevoerd: ${command.name}`);
    } catch (error) {
      setMessage(`Fout: ${error.message}`);
    }
  }

  function move(delta) {
    if (!results.length) return;
    selected = (selected + delta + results.length) % results.length;
    renderResults();
    $("results").querySelector(".cc-item.selected")?.scrollIntoView({ block: "nearest" });
  }

  function refreshData() {
    loadCommands();
    loadNotes();
    renderMeta();
    renderQuick();
    search();
  }

  $("q").addEventListener("input", search);
  $("q").addEventListener("keydown", event => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      move(1);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      move(-1);
    } else if (event.key === "Enter") {
      event.preventDefault();
      const item = results[selected];
      if (item) void execute(item);
    } else if (event.key === "Escape") {
      $("q").value = "";
      search();
    }
  });

  $("palette").addEventListener("click", () => {
    const palette = commandById("command-palette:open");
    if (palette) void runCommand(palette);
    else setMessage("Command palette niet gevonden.");
  });

  for (const name of ["create", "delete", "rename"]) {
    ui.events.on(name, () => {
      clearTimeout(reloadTimer);
      reloadTimer = setTimeout(refreshData, 300);
    });
  }
  ui.onUnload(() => clearTimeout(reloadTimer));

  refreshData();
})();
