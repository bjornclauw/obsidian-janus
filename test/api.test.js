"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const Module = require("node:module");
const path = require("node:path");

const stubFile = path.join(__dirname, "obsidian-stub.js");
const originalLoad = Module._load;
Module._load = function patchedLoad(request, parent, isMain) {
  if (request === "obsidian") return require(stubFile);
  return originalLoad.call(this, request, parent, isMain);
};

const pluginModule = require("../main.js");
Module._load = originalLoad;

const H = pluginModule._internals;
const JanusApi = pluginModule._internals.JanusApi;
const { Events } = require("./obsidian-stub.js");

let clock = 1000;

class FakeFile {
  constructor(target, content) {
    this.path = target;
    this.name = target.split("/").pop();
    const dot = this.name.lastIndexOf(".");
    this.extension = dot > 0 ? this.name.slice(dot + 1) : "";
    this.basename = dot > 0 ? this.name.slice(0, dot) : this.name;
    this.content = content;
    this.stat = { size: Buffer.byteLength(content), mtime: ++clock, ctime: clock };
    this.parent = { path: target.includes("/") ? target.slice(0, target.lastIndexOf("/")) : "" };
  }
}

class FakeFolder {
  constructor(target) {
    this.path = target;
    this.parent = { path: target.includes("/") ? target.slice(0, target.lastIndexOf("/")) : "" };
    this.children = [];
  }
}

class FakeVault extends Events {
  constructor() {
    super();
    this.files = [];
    this.adapter = { getResourcePath: target => `app://local/${target}` };
  }

  getAbstractFileByPath(target) {
    return this.files.find(file => file.path === target) || null;
  }

  getMarkdownFiles() {
    return this.files.filter(file => file.extension === "md");
  }

  getFiles() {
    return this.files.slice();
  }

  async create(target, content) {
    if (this.getAbstractFileByPath(target)) throw new Error("already exists");
    const file = new FakeFile(target, content);
    this.files.push(file);
    return file;
  }

  async createFolder(target) {
    const existing = this.getAbstractFileByPath(target);
    if (existing) return existing;
    const folder = new FakeFolder(target);
    this.files.push(folder);
    return folder;
  }

  async process(file, callback) {
    file.content = callback(file.content);
    file.stat.mtime = ++clock;
    file.stat.size = Buffer.byteLength(file.content);
    return file.content;
  }

  async cachedRead(file) {
    return file.content;
  }

  async modify(file, content) {
    file.content = content;
    file.stat.mtime = ++clock;
    file.stat.size = Buffer.byteLength(content);
  }

  async trash(file) {
    this.files = this.files.filter(item => item !== file && !item.path.startsWith(`${file.path}/`));
  }
}

function makePlugin(policy = {}) {
  const vault = new FakeVault();
  const frontmatterByPath = {
    "journal/a.md": {
      date: "2026-11-11",
      start: "07:30",
      stop: "16:00",
      absent: "holiday",
      extra: "ignored"
    },
    "journal/b.md": {
      date: "2026-11-20",
      start: "08:00",
      stop: "17:00",
      absent: "",
      extra: "ignored"
    }
  };
  const metadataCache = new Events();
  metadataCache.getFileCache = file => ({ frontmatter: frontmatterByPath[file.path] || {} });
  const fileManager = {
    async processFrontMatter(file, callback) {
      const frontmatter = frontmatterByPath[file.path] || (frontmatterByPath[file.path] = {});
      await callback(frontmatter);
    },
    async renameFile(file, target) {
      const index = vault.files.indexOf(file);
      if (index === -1) throw new Error("NOT_FOUND");
      vault.files.splice(index, 1);
      file.path = target;
      file.name = target.split("/").pop();
      const dot = file.name.lastIndexOf(".");
      file.extension = dot > 0 ? file.name.slice(dot + 1) : "";
      file.basename = dot > 0 ? file.name.slice(0, dot) : file.name;
      file.parent = { path: target.includes("/") ? target.slice(0, target.lastIndexOf("/")) : "" };
      vault.files.push(file);
    }
  };
  const app = {
    vault,
    metadataCache,
    fileManager,
    adapter: { getResourcePath: path => `app://local/${path}` }
  };
  const api = new JanusApi(app, {
    writeFolders: [],
    writeExtensions: ["md", "json"],
    readExtensions: ["md", "json"],
    maxWriteBytes: 1024,
    writeFoldersInvalid: false,
    confirmDelete: false,
    ...policy
  }, new Map());
  const context = {
    sourcePath: "note.md",
    instanceKey: "note.md::abc",
    updateBlockConfig: async () => true
  };
  return { app, api, vault, context };
}

test("slugifyWidgetId produces a valid id", () => {
  assert.equal(H.slugifyWidgetId("Monthly Sales!"), "monthly-sales");
  assert.equal(H.slugifyWidgetId("  "), "inline");
});

test("uniqueWidgetId appends a number when the folder exists", async () => {
  const { app, vault } = makePlugin();
  assert.equal(H.uniqueWidgetId(app, "sales"), "sales");
  await vault.createFolder("Janus/widgets/sales");
  assert.equal(H.uniqueWidgetId(app, "sales"), "sales-2");
});

test("saveInlineWidget writes index, style and script files", async () => {
  const { app, vault } = makePlugin();
  const result = await H.saveInlineWidget(app, {
    id: "barcode",
    title: "Barcode",
    description: "Shows a barcode",
    icon: "||"
  }, {
    markup: "<div id=\"barcode\"></div>",
    css: "#barcode { height: 80px; }",
    js: "JsBarcode(\"#barcode\", \"123\");"
  });

  assert.equal(result.id, "barcode");
  assert.equal(result.path, "Janus/widgets/barcode");
  const index = await vault.cachedRead(vault.getAbstractFileByPath("Janus/widgets/barcode/index.html"));
  const css = await vault.cachedRead(vault.getAbstractFileByPath("Janus/widgets/barcode/style.css"));
  const js = await vault.cachedRead(vault.getAbstractFileByPath("Janus/widgets/barcode/script.js"));
  assert.match(index, /<title>Barcode<\/title>/);
  assert.match(index, /<meta name="description" content="Shows a barcode">/);
  assert.match(index, /<div id="barcode"><\/div>/);
  assert.equal(css, "#barcode { height: 80px; }");
  assert.equal(js, "JsBarcode(\"#barcode\", \"123\");");
});

test("saveOpenUiWidget writes index.openui and widget.json", async () => {
  const { app, vault } = makePlugin();
  const result = await H.saveOpenUiWidget(app, { id: "hello", title: "Hello", description: "Greets", icon: "hi" },
    'root = Stack([TextContent("hi")])\n\n');
  assert.equal(result.path, "Janus/widgets/hello");
  assert.equal(
    await vault.cachedRead(vault.getAbstractFileByPath("Janus/widgets/hello/index.openui")),
    'root = Stack([TextContent("hi")])\n'
  );
  const meta = JSON.parse(await vault.cachedRead(vault.getAbstractFileByPath("Janus/widgets/hello/widget.json")));
  assert.deepEqual(meta, { title: "Hello", description: "Greets", icon: "hi" });
  await assert.rejects(H.saveOpenUiWidget(app, { id: "hello", title: "x" }, "root = x"), /WIDGET_EXISTS/);
  await assert.rejects(H.saveOpenUiWidget(app, { id: "Bad ID", title: "x" }, "root = x"), /WIDGET_ID_INVALID/);
});

const bundleText = (extra = {}) => JSON.stringify({
  janusWidget: 1,
  id: "clock",
  version: "1.0.0",
  files: { "index.html": "<div></div>", "style.css": "", "script.js": "1", "assets/lib.js": "2" },
  ...extra
});

test("parseWidgetBundle accepts a valid bundle and rejects bad ones", () => {
  const bundle = H.parseWidgetBundle(bundleText());
  assert.equal(bundle.id, "clock");
  assert.deepEqual(Object.keys(bundle.files).sort(), ["assets/lib.js", "index.html", "script.js", "style.css"]);
  assert.ok(H.parseWidgetBundle(bundleText({ files: { "index.openui": "root = x" } })).files["index.openui"]);
  for (const bad of [
    "not json",
    "[]",
    bundleText({ janusWidget: 2 }),
    bundleText({ id: "Bad Id" }),
    bundleText({ id: "../x" }),
    bundleText({ files: { "index.html": "x", "style.css": "", "script.js": "", "../evil.js": "x" } }),
    bundleText({ files: { "index.html": "x", "style.css": "", "script.js": "", "assets/a/b.js": "x" } }),
    bundleText({ files: { "index.html": "x" } }),
    bundleText({ files: { "index.html": "x", "style.css": "", "script.js": 5 } }),
    bundleText({ files: { "index.html": "x".repeat(500_000), "style.css": "", "script.js": "" } })
  ]) {
    assert.throws(() => H.parseWidgetBundle(bad), /BUNDLE_INVALID/, bad.slice(0, 40));
  }
});

test("installWidgetBundle writes files, refuses to overwrite, replaces via the trash", async () => {
  const { app, vault } = makePlugin();
  const trashed = [];
  const originalTrash = vault.trash.bind(vault);
  vault.trash = async (file, ...rest) => { trashed.push(file.path); await originalTrash(file, ...rest); };
  const bundle = H.parseWidgetBundle(bundleText());
  const result = await H.installWidgetBundle(app, bundle, "Janus/widgets");
  assert.deepEqual(result, { path: "Janus/widgets/clock", replaced: false });
  assert.equal(await vault.cachedRead(vault.getAbstractFileByPath("Janus/widgets/clock/assets/lib.js")), "2");
  assert.equal(await vault.cachedRead(vault.getAbstractFileByPath("Janus/widgets/clock/index.html")), "<div></div>");
  await assert.rejects(H.installWidgetBundle(app, bundle, "Janus/widgets"), /WIDGET_EXISTS/);
  const again = await H.installWidgetBundle(app, bundle, "Janus/widgets", true);
  assert.equal(again.replaced, true);
  assert.deepEqual(trashed, ["Janus/widgets/clock"]);
  assert.equal(H.bundleRunsCode(H.parseWidgetBundle(bundleText({ files: { "index.html": "x", "style.css": "" , "script.js": "" } }))), true);
});

test("saveInlineWidget refuses invalid or existing ids", async () => {
  const { app, vault } = makePlugin();
  await assert.rejects(
    H.saveInlineWidget(app, { id: "Bad ID", title: "Bad" }, { markup: "", css: "", js: "" }),
    /WIDGET_ID_INVALID/
  );
  await vault.createFolder("Janus/widgets/taken");
  await assert.rejects(
    H.saveInlineWidget(app, { id: "taken", title: "Taken" }, { markup: "", css: "", js: "" }),
    /WIDGET_EXISTS/
  );
});

test("assetPath accepts local classic assets and rejects unsafe paths", () => {
  assert.equal(H.assetPath("Janus/widgets/demo/assets/JsBarcode.all.js", "script"), "Janus/widgets/demo/assets/JsBarcode.all.js");
  assert.equal(H.assetPath("styles\\theme.CSS", "style"), "styles/theme.CSS");
  assert.equal(H.assetPath("./assets/icon.js", "script", "Janus/widgets/weather"), "Janus/widgets/weather/assets/icon.js");
  assert.equal(H.assetPath("./assets/theme.css", "style", "Janus/widgets/weather"), "Janus/widgets/weather/assets/theme.css");
  assert.throws(() => H.assetPath("./assets/icon.js", "script"), /relative asset/);
  assert.throws(() => H.assetPath("./../icon.js", "script", "Janus/widgets/weather"), /PATH_ESCAPE/);
  assert.throws(() => H.assetPath("https://cdn.example/x.js", "script"), /ASSET_REMOTE_UNSUPPORTED/);
  assert.throws(() => H.assetPath("/Janus/widgets/demo/assets/x.js", "script"), /ASSET_PATH_INVALID/);
  assert.throws(() => H.assetPath("\\\\Janus\\\\widgets\\\\x.js", "script"), /ASSET_PATH_INVALID/);
  assert.throws(() => H.assetPath("Janus/widgets/demo/assets/x.css", "script"), /ASSET_EXTENSION_INVALID/);
  assert.throws(() => H.assetPath(".hidden/x.js", "script"), /PATH_HIDDEN/);
  assert.throws(() => H.assetPath("../x.js", "script"), /PATH_ESCAPE/);
});

test("readLocalAsset reads a vault file and reports missing ones", async () => {
  const { app, vault } = makePlugin();
  await vault.create("Janus/widgets/demo/assets/barcode.js", "window.Barcode = {};\n");
  const asset = await H.readLocalAsset(app, "Janus/widgets/demo/assets/barcode.js", "script");
  assert.deepEqual(asset, {
    path: "Janus/widgets/demo/assets/barcode.js",
    kind: "script",
    content: "window.Barcode = {};\n"
  });
  await assert.rejects(
    H.readLocalAsset(app, "Janus/widgets/demo/assets/missing.js", "script"),
    /ASSET_NOT_FOUND/
  );
});

test("append and prepend enforce the cap on the resulting file", async () => {
  const { api } = makePlugin();
  await api.createFile("journal/a.md", "x".repeat(1000));

  await assert.rejects(api.editFile("journal/a.md", "y".repeat(100), false), /WRITE_TOO_LARGE/);
  assert.equal((await api.readText("journal/a.md")).length, 1000);
  await assert.rejects(api.editFile("journal/a.md", "y".repeat(100), true), /WRITE_TOO_LARGE/);
  assert.equal((await api.readText("journal/a.md")).length, 1000);

  await api.editFile("journal/a.md", "y".repeat(10), false);
  assert.equal((await api.readText("journal/a.md")).length, 1010);
});

test("vault create/read/append/prepend/write round-trip", async () => {
  const { api } = makePlugin();

  const created = await api.createFile("journal/a.md", "hello");
  assert.equal(created.path, "journal/a.md");
  assert.equal(created.created, true);

  const folder = await api.statFile("journal");
  assert.equal(folder.type, "folder");

  assert.equal(await api.readText("journal/a.md"), "hello");

  const appended = await api.editFile("journal/a.md", " world", false);
  assert.equal(appended.created, false);
  assert.equal(await api.readText("journal/a.md"), "hello world");

  await api.editFile("journal/a.md", "> ", true);
  assert.equal(await api.readText("journal/a.md"), "> hello world");

  const stat = await api.statFile("journal/a.md");
  const written = await api.writeFile("journal/a.md", "replaced", { expectedMtime: stat.mtime });
  assert.equal(written.created, false);
  assert.equal(await api.readText("journal/a.md"), "replaced");
});

test("vault.write rejects a stale expectedMtime", async () => {
  const { api } = makePlugin();
  await api.createFile("journal/a.md", "one");
  const stat = await api.statFile("journal/a.md");
  await api.editFile("journal/a.md", " two", false);

  await assert.rejects(
    api.writeFile("journal/a.md", "three", { expectedMtime: stat.mtime }),
    /CONFLICT/
  );
  assert.equal(await api.readText("journal/a.md"), "one two");
});

test("vault.create refuses to overwrite an existing file", async () => {
  const { api } = makePlugin();
  await api.createFile("journal/a.md", "one");
  await assert.rejects(api.createFile("journal/a.md", "two"), /ALREADY_EXISTS/);
});

test("vault.writeJSON and readJSON round-trip", async () => {
  const { api } = makePlugin();
  await api.writeJson("Janus/data/x.json", { a: 1, list: [1, 2] }, {});
  assert.deepEqual(
    await api.readJson("Janus/data/x.json"),
    { a: 1, list: [1, 2] }
  );
  const raw = await api.readText("Janus/data/x.json");
  assert.match(raw, /\n$/);
});

test("vault.createFolder creates nested folders", async () => {
  const { api } = makePlugin();
  const result = await api.createFolder("Janus/data/state");
  assert.equal(result.path, "Janus/data/state");
  assert.equal((await api.statFile("Janus/data/state")).type, "folder");
});

test("write folders are enforced for vault operations", async () => {
  const { api } = makePlugin({ writeFolders: ["journal"] });
  await assert.rejects(
    api.createFile("inbox/x.md", "x"),
    /WRITE_FOLDER_DENIED/
  );
  assert.equal((await api.createFile("journal/x.md", "x")).path, "journal/x.md");
});

test("the widget api object exposes the typed calls widgets use", async () => {
  const { api, context } = makePlugin();
  const widgetApi = api.createWidgetApi("weekview", { height: 100 }, context, new Set(), new Set());

  assert.deepEqual(widgetApi.context, {
    widget: "weekview",
    sourcePath: "note.md",
    config: { height: 100 }
  });
  for (const name of ["listNotes", "query", "listFiles", "read", "readMany", "readJSON", "stat", "exists", "create", "write", "append", "prepend", "createFolder", "move", "delete", "writeJSON", "getResourcePath", "process"]) {
    assert.equal(typeof widgetApi.vault[name], "function", `widgetApi.vault.${name}`);
  }
  for (const name of ["get", "update"]) {
    assert.equal(typeof widgetApi.frontmatter[name], "function", `widgetApi.frontmatter.${name}`);
  }
  for (const name of ["tags", "aliases", "headings", "links", "backlinks"]) {
    assert.equal(typeof widgetApi.metadata[name], "function", `widgetApi.metadata.${name}`);
  }
  assert.equal(typeof widgetApi.navigation.open, "function");
  assert.equal(typeof widgetApi.dates.today, "function");
  assert.equal(typeof widgetApi.notify, "function");
  assert.equal(typeof widgetApi.confirm, "function");
  assert.equal(widgetApi.ui, undefined);
  const created = await widgetApi.vault.create("journal/a.md", "hello");
  assert.equal(created.created, true);
  assert.equal(await widgetApi.vault.read("journal/a.md"), "hello");
  assert.equal(await widgetApi.notify("hello"), true);
  assert.equal(await widgetApi.dates.today(), H.localIsoDate());
});

test("widget block.setConfig forwards a validated patch", async () => {
  const { api, context } = makePlugin();
  let received;
  const widgetApi = api.createWidgetApi(
    "section-header",
    {},
    {
      ...context,
      updateBlockConfig: async patch => {
        received = patch;
        return true;
      }
    },
    new Set(),
    new Set()
  );

  assert.equal(await widgetApi.block.setConfig({ title: "Root cause", number: 2, remove: null }), true);
  assert.deepEqual(received, { title: "Root cause", number: 2, remove: null });
  await assert.rejects(widgetApi.block.setConfig({ bad: { nested: true } }), /ARGS_INVALID/);
  await assert.rejects(widgetApi.block.setConfig({ long: "x".repeat(501) }), /ARGS_INVALID/);
  await assert.rejects(widgetApi.block.setConfig(JSON.parse('{"__proto__":"x"}')), /ARGS_INVALID/);
  await assert.rejects(widgetApi.block.setConfig(JSON.parse('{"constructor":"x"}')), /ARGS_INVALID/);
  await assert.rejects(widgetApi.block.setConfig({ ["a".repeat(65)]: "x" }), /ARGS_INVALID/);
});

test("widget events subscribe by name and unsubscribe", async () => {
  const { api, vault, context } = makePlugin();
  const widgetApi = api.createWidgetApi("weekview", {}, context, new Set(), new Set());

  for (const name of ["modify", "create", "delete", "rename", "metadata"]) {
    assert.equal(typeof widgetApi.events.on(name, () => {}), "function", `events.on(${name})`);
  }
  assert.throws(() => widgetApi.events.on("nope", () => {}), /EVENT_INVALID/);

  const seen = [];
  const off = widgetApi.events.on("modify", payload => seen.push(payload));
  const file = new FakeFile("journal/a.md", "");
  for (const ref of vault.refs) if (ref.name === "modify") ref.handler(file);
  assert.deepEqual(seen, [{ path: "journal/a.md" }]);

  assert.equal(typeof off, "function");
  off();
  for (const ref of vault.refs) if (ref.name === "modify") ref.handler(file);
  assert.equal(seen.length, 1);
});

test("event filters restrict by path or folder", async () => {
  const { api, vault, context } = makePlugin();
  const widgetApi = api.createWidgetApi("weekview", {}, context, new Set(), new Set());
  const seen = [];
  widgetApi.events.on("modify", payload => seen.push(payload.path), { folder: "journal", recursive: false });
  widgetApi.events.on("modify", payload => seen.push(payload.path), { path: "inbox/x.md" });
  assert.throws(() => widgetApi.events.on("modify", () => {}, { path: "a", folder: "b" }), /ARGS_INVALID/);

  for (const target of ["journal/a.md", "journal/sub/b.md", "inbox/x.md", "inbox/y.md"]) {
    const file = new FakeFile(target, "");
    for (const ref of vault.refs) if (ref.name === "modify") ref.handler(file);
  }
  assert.deepEqual(seen, ["journal/a.md", "inbox/x.md"]);
});

test("widget metadata reads tags, aliases, headings, links and backlinks", async () => {
  const { api, app, vault, context } = makePlugin();
  await vault.create("journal/tagged.md", "# Intro\n[[Note]]");
  app.metadataCache.getFileCache = file => file.path === "journal/tagged.md"
    ? {
        frontmatter: { aliases: ["Alias"] },
        tags: [{ tag: "#one" }],
        headings: [{ heading: "Intro", level: 1 }],
        links: [{ link: "Note", original: "[[Note]]", displayText: "Note" }]
      }
    : { frontmatter: {} };
  app.metadataCache.resolvedLinks = {
    "journal/tagged.md": { "journal/tagged.md": 1 },
    "journal/source.md": { "journal/tagged.md": 2 }
  };

  const widgetApi = api.createWidgetApi("weekview", {}, context, new Set(), new Set());
  assert.deepEqual(widgetApi.metadata.tags("journal/tagged.md"), ["#one"]);
  assert.deepEqual(widgetApi.metadata.aliases("journal/tagged.md"), ["Alias"]);
  assert.deepEqual(widgetApi.metadata.headings("journal/tagged.md"), [{ heading: "Intro", level: 1 }]);
  assert.deepEqual(widgetApi.metadata.links("journal/tagged.md"), [
    { link: "Note", original: "[[Note]]", displayText: "Note" }
  ]);
  assert.deepEqual(widgetApi.metadata.backlinks("journal/tagged.md"), [{ path: "journal/source.md", count: 2 }]);
});

test("vault getResourcePath and process use the write policy", async () => {
  const { api, vault, context } = makePlugin();
  await vault.create("journal/a.md", "hello");
  const widgetApi = api.createWidgetApi("weekview", {}, context, new Set(), new Set());

  assert.equal(widgetApi.vault.getResourcePath("journal/a.md"), "app://local/journal/a.md");
  const processed = await widgetApi.vault.process("journal/a.md", data => `${data} world`);
  assert.equal(processed.created, false);
  assert.equal(await widgetApi.vault.read("journal/a.md"), "hello world");
  await assert.rejects(widgetApi.vault.process("journal/a.md", () => ({})), /ARGS_INVALID/);

  const file = vault.getAbstractFileByPath("journal/a.md");
  const mtime = file.stat.mtime;
  await widgetApi.vault.append("journal/a.md", "!", { expectedMtime: mtime });
  await assert.rejects(widgetApi.vault.prepend("journal/a.md", "!", { expectedMtime: mtime }), /CONFLICT/);
  await assert.rejects(widgetApi.vault.append("journal/new.md", "x", { expectedMtime: mtime }), /CONFLICT/);
});

test("move enforces the write policy on the source", async () => {
  const { api, vault } = makePlugin({ writeFolders: ["journal"] });
  vault.files.push(new FakeFile("inbox/p.md", "x"));

  await assert.rejects(api.moveFile("inbox/p.md", "journal/p.md"), /WRITE_FOLDER_DENIED/);
  assert.equal(vault.files.some(file => file.path === "inbox/p.md"), true);

  vault.files.push(new FakeFile("journal/q.md", "y"));
  const moved = await api.moveFile("journal/q.md", "journal/sub/q.md");
  assert.equal(moved.path, "journal/sub/q.md");
  assert.equal(moved.oldPath, "journal/q.md");
  assert.equal(vault.files.some(file => file.path === "journal/q.md"), false);
  assert.equal(vault.files.some(file => file.path === "journal/sub/q.md"), true);
});

test("delete only trashes files inside the write folders", async () => {
  const { api, vault } = makePlugin({ writeFolders: ["journal"] });
  vault.files.push(new FakeFile("journal/a.md", "x"));
  vault.files.push(new FakeFile("inbox/b.md", "y"));

  assert.equal(await api.deleteFile("journal/a.md"), true);
  assert.equal(vault.files.some(file => file.path === "journal/a.md"), false);
  await assert.rejects(api.deleteFile("inbox/b.md"), /WRITE_FOLDER_DENIED/);
  assert.equal(vault.files.some(file => file.path === "inbox/b.md"), true);
});

test("frontmatter update rejects non-JSON and oversized values", async () => {
  const { api, vault } = makePlugin();
  vault.files.push(new FakeFile("journal/a.md", ""));

  await assert.rejects(api.frontmatterUpdate("journal/a.md", { bad: undefined }), /ARGS_INVALID/);
  await assert.rejects(api.frontmatterUpdate("journal/a.md", { bad: { nested: undefined } }), /ARGS_INVALID/);
  const cyclic = {};
  cyclic.self = cyclic;
  await assert.rejects(api.frontmatterUpdate("journal/a.md", { bad: cyclic }), /ARGS_INVALID/);
  await assert.rejects(api.frontmatterUpdate("journal/a.md", { big: "x".repeat(2000) }), /WRITE_TOO_LARGE/);

  const updated = await api.frontmatterUpdate("journal/a.md", {
    nested: { okay: true },
    list: [1, "x"]
  });
  assert.equal(updated.start, "07:30");
  assert.deepEqual(updated.nested, { okay: true });
  assert.deepEqual(updated.list, [1, "x"]);
});

test("frontmatter get and update round-trip", async () => {
  const { api, vault } = makePlugin();
  vault.files.push(new FakeFile("journal/a.md", ""));

  const before = api.frontmatterGet("journal/a.md");
  assert.equal(before.start, "07:30");
  assert.equal(before.position, undefined);

  const updated = await api.frontmatterUpdate("journal/a.md", { start: "09:00", extra: null });
  assert.equal(updated.start, "09:00");
  assert.equal(Object.prototype.hasOwnProperty.call(updated, "extra"), false);

  await assert.rejects(
    api.frontmatterUpdate("journal/a.md", JSON.parse('{"__proto__":"x"}')),
    /reserved property name/
  );
});

test("read extensions gate vault reads", async () => {
  const { api, vault } = makePlugin({ readExtensions: ["md"] });
  vault.files.push(new FakeFile("journal/a.md", "hello"));
  vault.files.push(new FakeFile("Janus/data/x.json", "{}"));

  assert.equal(await api.readText("journal/a.md"), "hello");
  await assert.rejects(api.readText("Janus/data/x.json"), /READ_EXTENSION_DENIED/);
  await assert.rejects(api.readJson("Janus/data/x.json"), /READ_EXTENSION_DENIED/);
});

test("listFiles, stat and exists describe vault entries", async () => {
  const { api, vault } = makePlugin();
  vault.files.push(new FakeFolder("journal"));
  vault.files.push(new FakeFile("journal/a.md", "hello"));
  vault.files.push(new FakeFile("journal/b.txt", "hi"));

  const names = api.listFiles("journal", { recursive: false }).map(file => file.name).sort();
  assert.deepEqual(names, ["a.md", "b.txt"]);

  const file = api.statFile("journal/a.md");
  assert.equal(file.type, "file");
  assert.equal(file.extension, "md");
  assert.equal(file.size, 5);
  assert.equal(api.statFile("journal").type, "folder");
  assert.equal(api.statFile("nope.md"), null);

  assert.equal(api.existsFile("journal/a.md"), true);
  assert.equal(api.existsFile("nope.md"), false);
});

test("listNotes can limit frontmatter fields", async () => {
  const { api, vault } = makePlugin();
  vault.files.push(new FakeFile("journal/a.md", ""));
  const notes = await api.listNotes("journal", { fields: ["date", "start"] });
  assert.deepEqual(notes[0].frontmatter, { date: "2026-11-11", start: "07:30" });
});

test("vault.query filters, sorts and pages notes", async () => {
  const { api, vault, context } = makePlugin();
  vault.files.push(new FakeFile("journal/a.md", ""));
  vault.files.push(new FakeFile("journal/b.md", ""));
  const widgetApi = api.createWidgetApi("weekview", {}, context, new Set(), new Set());

  const all = await widgetApi.vault.query("journal", { sortBy: "start", order: "desc" });
  assert.deepEqual(all.rows.map(row => row.name), ["b", "a"]);
  assert.equal(all.total, 2);

  // The where-field is fetched even when `fields` leaves it out of the rows.
  const holiday = await widgetApi.vault.query("journal", { fields: ["start"], where: { absent: "holiday" } });
  assert.deepEqual(holiday.rows, [{ start: "07:30", path: "journal/a.md", name: "a" }]);

  const page = await widgetApi.vault.query("journal", { sortBy: "name", limit: 1, offset: 1 });
  assert.deepEqual(page.rows.map(row => row.name), ["b"]);
  assert.equal(page.total, 2);

  const ranged = await widgetApi.vault.query("journal", { from: "2026-11-15" });
  assert.deepEqual(ranged.rows.map(row => [row.name, row.date]), [["b", "2026-11-20"]]);

  await assert.rejects(widgetApi.vault.query("journal", { where: [] }), /OPTIONS_INVALID/);
  await assert.rejects(widgetApi.vault.query("journal", { order: "up" }), /OPTIONS_INVALID/);
  await assert.rejects(widgetApi.vault.query("journal", "x"), /OPTIONS_INVALID/);
});

test("live runs now, re-runs on vault changes without overlapping and stops on unload", async () => {
  const { api, vault, context } = makePlugin();
  const unload = new Set();
  const widgetApi = api.createWidgetApi("weekview", {}, context, new Set(), unload);
  const trigger = target => {
    const file = new FakeFile(target, "");
    for (const ref of vault.refs) if (ref.name === "modify") ref.handler(file);
  };
  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

  let runs = 0;
  let active = 0;
  let overlapped = false;
  const handle = widgetApi.live(async () => {
    runs += 1;
    active += 1;
    if (active > 1) overlapped = true;
    await sleep(40);
    active -= 1;
  }, { debounce: 20, filter: { folder: "journal" } });
  await sleep(10);
  assert.equal(runs, 1);

  trigger("inbox/x.md");
  await sleep(80);
  assert.equal(runs, 1, "filtered-out changes do not refresh");

  trigger("journal/a.md");
  trigger("journal/b.md");
  await sleep(150);
  assert.equal(runs, 2, "a burst of changes triggers one run");

  trigger("journal/a.md");
  await sleep(35);
  trigger("journal/a.md");
  await sleep(250);
  assert.equal(overlapped, false);
  assert.ok(runs >= 3 && runs <= 4, `runs: ${runs}`);

  const before = runs;
  for (const callback of [...unload]) callback();
  trigger("journal/a.md");
  await sleep(100);
  assert.equal(runs, before);
  handle.stop();
  assert.throws(() => widgetApi.live("x"), /ARGS_INVALID/);

  // A throwing callback is reported and does not stop later runs.
  const original = console.error;
  console.error = () => {};
  let failures = 0;
  const failing = widgetApi.live(() => { failures += 1; throw new Error("boom"); }, { debounce: 10 });
  await sleep(20);
  trigger("journal/a.md");
  await sleep(60);
  console.error = original;
  failing.stop();
  assert.ok(failures >= 2);
});

test("listNotes can filter a date range", async () => {
  const { api, vault } = makePlugin();
  vault.files.push(new FakeFile("journal/a.md", "note a"));
  vault.files.push(new FakeFile("journal/b.md", "note b"));

  const notes = await api.listNotes(
    "journal",
    {
      from: "2026-11-09",
      to: "2026-11-15",
      fields: ["date", "start"]
    }
  );

  assert.equal(notes.length, 1);
  assert.deepEqual(notes[0], {
    path: "journal/a.md",
    name: "a",
    frontmatter: { date: "2026-11-11", start: "07:30" },
    date: "2026-11-11"
  });
});

test("listNotes falls back to DD-MM-YYYY file names for range filtering", async () => {
  const { api, vault } = makePlugin();
  vault.files.push(new FakeFile("journal/12-11-2026.md", "note"));

  const notes = await api.listNotes(
    "journal",
    { from: "2026-11-09", to: "2026-11-15" }
  );

  assert.equal(notes.length, 1);
  assert.equal(notes[0].date, "2026-11-12");
});

test("janus.platform reports the device and requestUrl validates what it sends", async () => {
  const { api, context } = makePlugin();
  const widgetApi = api.createWidgetApi("weekview", {}, context, new Set(), new Set());
  assert.equal(widgetApi.platform, "desktop");

  const sent = [];
  globalThis.__requestUrl = async request => {
    sent.push(request);
    return { status: 201, headers: { "content-type": "application/json" }, text: '{"ok":true}' };
  };
  try {
    const result = await widgetApi.requestUrl({
      url: "https://example.com/a?b=1",
      method: "post",
      headers: { "x-test": "1" },
      body: "{}"
    });
    assert.deepEqual(result, { status: 201, headers: { "content-type": "application/json" }, text: '{"ok":true}', json: { ok: true } });
    assert.equal(sent[0].method, "POST");
    assert.equal(sent[0].throw, false);

    assert.deepEqual((await widgetApi.requestUrl("https://example.com/")).json, { ok: true });
    globalThis.__requestUrl = async () => ({ status: 200, headers: {}, text: "plain" });
    assert.equal((await widgetApi.requestUrl("https://example.com/")).json, null);

    for (const bad of ["file:///etc/passwd", "javascript:alert(1)", "not a url", { url: "https://x.test", method: "TRACE" }, { url: "https://x.test", headers: { a: 1 } }, { url: "https://x.test", body: {} }, {}, null]) {
      await assert.rejects(widgetApi.requestUrl(bad), /REQUEST_INVALID/, JSON.stringify(bad));
    }
    globalThis.__requestUrl = async () => ({ status: 200, headers: {}, text: "x".repeat(5_000_001) });
    await assert.rejects(widgetApi.requestUrl("https://example.com/"), /REQUEST_TOO_LARGE/);
  } finally {
    delete globalThis.__requestUrl;
  }
});

test("widget store lists, inspects, diffs, updates and deletes widgets", async () => {
  const { app, vault } = makePlugin();
  const root = "Janus/widgets";
  const v1 = H.parseWidgetBundle(JSON.stringify({
    janusWidget: 1, id: "tasks", version: "1.0",
    files: { "index.html": "<div></div>", "style.css": "", "script.js": "await janus.vault.listNotes();", "assets/old.js": "1" }
  }));
  await H.installWidgetBundle(app, v1, root);
  await H.installWidgetBundle(app, H.parseWidgetBundle(JSON.stringify({
    janusWidget: 1, id: "plain", files: { "index.html": "<p></p>", "style.css": "p{}", "script.js": "" }
  })), root);
  assert.deepEqual(H.listWidgetIds(app, root), ["plain", "tasks"]);

  const pending = await H.inspectWidget(app, root, "tasks", {});
  assert.equal(pending.status, "pending");
  assert.deepEqual(pending.audit.capabilities, ["vaultRead"]);
  assert.equal((await H.inspectWidget(app, root, "plain", {})).status, "no-code");
  const approved = await H.inspectWidget(app, root, "tasks", { tasks: pending.fingerprint });
  assert.equal(approved.status, "approved");
  assert.equal((await H.inspectWidget(app, root, "tasks", { tasks: "stale" })).status, "changed");

  const v2 = H.parseWidgetBundle(JSON.stringify({
    janusWidget: 1, id: "tasks", version: "1.1",
    files: { "index.html": "<div>2</div>", "style.css": "", "script.js": "await janus.vault.delete('a.md'); fetch('https://x.example/a');", "assets/new.js": "2" }
  }));
  const diff = H.diffWidgetFiles(approved.files, v2.files);
  assert.deepEqual(diff, { added: ["assets/new.js"], removed: ["assets/old.js"], changed: ["index.html", "script.js"], unchanged: ["style.css"] });
  const next = await H.inspectFiles("tasks", root, v2.files, {});
  const audit = H.diffAudits(approved.audit, next.audit);
  assert.deepEqual(audit.addedCapabilities, ["network", "vaultDelete"]);
  assert.deepEqual(audit.removedCapabilities, ["vaultRead"]);
  assert.deepEqual(audit.addedHosts, ["x.example"]);
  assert.equal(audit.riskAfter, "high");

  await vault.create("Janus/widgets/tasks/notes.txt", "mine");
  const result = await H.updateWidgetFiles(app, root, v2);
  assert.deepEqual(result.written.sort(), ["assets/new.js", "index.html", "script.js"]);
  assert.deepEqual(result.removed, ["assets/old.js"]);
  assert.equal(await vault.cachedRead(vault.getAbstractFileByPath("Janus/widgets/tasks/index.html")), "<div>2</div>");
  assert.equal(vault.getAbstractFileByPath("Janus/widgets/tasks/assets/old.js"), null);
  assert.ok(vault.getAbstractFileByPath("Janus/widgets/tasks/notes.txt"));
  assert.equal((await H.inspectWidget(app, root, "tasks", { tasks: approved.fingerprint })).status, "changed");

  await assert.rejects(H.updateWidgetFiles(app, root, { ...v2, id: "missing" }), /WIDGET_MISSING/);
  await H.deleteWidget(app, root, "tasks");
  assert.deepEqual(H.listWidgetIds(app, root), ["plain"]);
  await assert.rejects(H.deleteWidget(app, root, "../x"), /WIDGET_ID_INVALID/);
});

test("serializeWidgetBundle round-trips through parseWidgetBundle", () => {
  const text = H.serializeWidgetBundle("clock", "1.2.0", {
    "index.html": "<div></div>", "style.css": "", "script.js": "x", "widget.json": "{}", "assets/a.js": "1"
  });
  const bundle = H.parseWidgetBundle(text);
  assert.equal(bundle.id, "clock");
  assert.equal(bundle.version, "1.2.0");
  assert.deepEqual(Object.keys(bundle.files).sort(), ["assets/a.js", "index.html", "script.js", "style.css"]);
});
