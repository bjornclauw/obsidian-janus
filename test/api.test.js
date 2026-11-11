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

  async trash(file) {
    this.files = this.files.filter(item => item !== file);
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
    fileManager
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
    instanceKey: "note.md::abc"
  };
  return { api, vault, context };
}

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
  await api.writeJson("_UI/data/x.json", { a: 1, list: [1, 2] }, {});
  assert.deepEqual(
    await api.readJson("_UI/data/x.json"),
    { a: 1, list: [1, 2] }
  );
  const raw = await api.readText("_UI/data/x.json");
  assert.match(raw, /\n$/);
});

test("vault.createFolder creates nested folders", async () => {
  const { api } = makePlugin();
  const result = await api.createFolder("_UI/data/state");
  assert.equal(result.path, "_UI/data/state");
  assert.equal((await api.statFile("_UI/data/state")).type, "folder");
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
  for (const name of ["listNotes", "listFiles", "read", "readMany", "readJSON", "stat", "exists", "create", "write", "append", "prepend", "createFolder", "move", "delete", "writeJSON"]) {
    assert.equal(typeof widgetApi.vault[name], "function", `widgetApi.vault.${name}`);
  }
  for (const name of ["get", "update"]) {
    assert.equal(typeof widgetApi.frontmatter[name], "function", `widgetApi.frontmatter.${name}`);
  }
  assert.equal(typeof widgetApi.navigation.open, "function");
  assert.equal(typeof widgetApi.dates.today, "function");
  assert.equal(typeof widgetApi.ui.notify, "function");
  assert.equal(typeof widgetApi.ui.confirm, "function");

  const created = await widgetApi.vault.create("journal/a.md", "hello");
  assert.equal(created.created, true);
  assert.equal(await widgetApi.vault.read("journal/a.md"), "hello");
  assert.equal(await widgetApi.ui.notify("hello"), true);
  assert.equal(await widgetApi.dates.today(), H.localIsoDate());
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

test("frontmatter get and update round-trip", async () => {
  const { api, vault } = makePlugin();
  vault.files.push(new FakeFile("journal/a.md", ""));

  const before = api.frontmatterGet("journal/a.md");
  assert.equal(before.start, "07:30");
  assert.equal(before.position, undefined);

  const updated = await api.frontmatterUpdate("journal/a.md", { start: "09:00", extra: null });
  assert.equal(updated.start, "09:00");
  assert.equal(Object.prototype.hasOwnProperty.call(updated, "extra"), false);
});

test("read extensions gate vault reads", async () => {
  const { api, vault } = makePlugin({ readExtensions: ["md"] });
  vault.files.push(new FakeFile("journal/a.md", "hello"));
  vault.files.push(new FakeFile("_UI/data/x.json", "{}"));

  assert.equal(await api.readText("journal/a.md"), "hello");
  await assert.rejects(api.readText("_UI/data/x.json"), /READ_EXTENSION_DENIED/);
  await assert.rejects(api.readJson("_UI/data/x.json"), /READ_EXTENSION_DENIED/);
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
