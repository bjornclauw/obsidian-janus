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

const UiBridgePlugin = pluginModule.default;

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

class FakeVault {
  constructor() {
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
    if (this.getAbstractFileByPath(target)) throw new Error("bestaat al");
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
}

function makePlugin() {
  const vault = new FakeVault();
  const frontmatterByPath = {
    "journal/a.md": {
      datum: "2026-11-11",
      start: "07:30",
      stop: "16:00",
      afwezig: "feestdag",
      extra: "ignored"
    },
    "journal/b.md": {
      datum: "2026-11-20",
      start: "08:00",
      stop: "17:00",
      afwezig: "",
      extra: "ignored"
    }
  };
  const app = {
    vault,
    metadataCache: {
      getFileCache: file => ({ frontmatter: frontmatterByPath[file.path] || {} })
    }
  };
  const plugin = new UiBridgePlugin(app, {});
  plugin.writeFolders = [];
  plugin.writeFoldersInvalid = false;
  plugin.writeExtensions = ["md", "json"];
  plugin.readExtensions = ["md", "json"];
  plugin.maxWriteBytes = 1024;
  plugin.settings = { confirmDelete: false };
  plugin.stateStore = new Map();
  const context = {
    sourcePath: "note.md",
    instanceKey: "note.md::abc"
  };
  return { plugin, vault, context };
}

test("vault create/read/append/prepend/write round-trip", async () => {
  const { plugin, context } = makePlugin();

  const created = await plugin.executeApi("vault.create", ["journal/a.md", "hello"], context);
  assert.equal(created.path, "journal/a.md");
  assert.equal(created.created, true);

  const folder = await plugin.executeApi("vault.stat", ["journal"], context);
  assert.equal(folder.type, "folder");

  assert.equal(await plugin.executeApi("vault.read", ["journal/a.md"], context), "hello");

  const appended = await plugin.executeApi("vault.append", ["journal/a.md", " world"], context);
  assert.equal(appended.created, false);
  assert.equal(await plugin.executeApi("vault.read", ["journal/a.md"], context), "hello world");

  await plugin.executeApi("vault.prepend", ["journal/a.md", "> "], context);
  assert.equal(await plugin.executeApi("vault.read", ["journal/a.md"], context), "> hello world");

  const stat = await plugin.executeApi("vault.stat", ["journal/a.md"], context);
  const written = await plugin.executeApi(
    "vault.write", ["journal/a.md", "replaced", { expectedMtime: stat.mtime }], context
  );
  assert.equal(written.created, false);
  assert.equal(await plugin.executeApi("vault.read", ["journal/a.md"], context), "replaced");
});

test("vault.write rejects a stale expectedMtime", async () => {
  const { plugin, context } = makePlugin();
  await plugin.executeApi("vault.create", ["journal/a.md", "one"], context);
  const stat = await plugin.executeApi("vault.stat", ["journal/a.md"], context);
  await plugin.executeApi("vault.append", ["journal/a.md", " two"], context);

  await assert.rejects(
    plugin.executeApi("vault.write", ["journal/a.md", "three", { expectedMtime: stat.mtime }], context),
    /CONFLICT/
  );
  assert.equal(await plugin.executeApi("vault.read", ["journal/a.md"], context), "one two");
});

test("vault.create refuses to overwrite an existing file", async () => {
  const { plugin, context } = makePlugin();
  await plugin.executeApi("vault.create", ["journal/a.md", "one"], context);
  await assert.rejects(plugin.executeApi("vault.create", ["journal/a.md", "two"], context), /ALREADY_EXISTS/);
});

test("vault.writeJSON and readJSON round-trip", async () => {
  const { plugin, context } = makePlugin();
  await plugin.executeApi("vault.writeJSON", ["_UI/data/x.json", { a: 1, list: [1, 2] }], context);
  assert.deepEqual(
    await plugin.executeApi("vault.readJSON", ["_UI/data/x.json"], context),
    { a: 1, list: [1, 2] }
  );
  const raw = await plugin.executeApi("vault.read", ["_UI/data/x.json"], context);
  assert.match(raw, /\n$/);
});

test("vault.createFolder creates nested folders", async () => {
  const { plugin, context } = makePlugin();
  const result = await plugin.executeApi("vault.createFolder", ["_UI/data/state"], context);
  assert.equal(result.path, "_UI/data/state");
  assert.equal((await plugin.executeApi("vault.stat", ["_UI/data/state"], context)).type, "folder");
});

test("executeApi enforces write folders at the API boundary", async () => {
  const { plugin, context } = makePlugin();
  plugin.writeFolders = ["journal"];
  await assert.rejects(
    plugin.executeApi("vault.create", ["inbox/x.md", "x"], context),
    /WRITE_FOLDER_DENIED/
  );
  assert.equal(
    (await plugin.executeApi("vault.create", ["journal/x.md", "x"], context)).path,
    "journal/x.md"
  );
});

test("executeApi rejects unknown methods", async () => {
  const { plugin, context } = makePlugin();
  await assert.rejects(plugin.executeApi("vault.destroy", [], context), /UNKNOWN_METHOD/);
});

test("listNotes can limit frontmatter fields", async () => {
  const { plugin, vault, context } = makePlugin();
  vault.files.push(new FakeFile("journal/a.md", ""));
  const notes = await plugin.executeApi(
    "vault.listNotes", ["journal", { fields: ["datum", "start"] }], context
  );
  assert.deepEqual(notes[0].frontmatter, { datum: "2026-11-11", start: "07:30" });
});

test("listNotes can filter a date range", async () => {
  const { plugin, vault, context } = makePlugin();
  vault.files.push(new FakeFile("journal/a.md", "note a"));
  vault.files.push(new FakeFile("journal/b.md", "note b"));

  const notes = await plugin.executeApi(
    "vault.listNotes",
    ["journal", {
      from: "2026-11-09",
      to: "2026-11-15",
      fields: ["datum", "start"]
    }],
    context
  );

  assert.equal(notes.length, 1);
  assert.deepEqual(notes[0], {
    path: "journal/a.md",
    name: "a",
    frontmatter: { datum: "2026-11-11", start: "07:30" },
    date: "2026-11-11"
  });
});

test("listNotes falls back to DD-MM-YYYY file names for range filtering", async () => {
  const { plugin, vault, context } = makePlugin();
  vault.files.push(new FakeFile("journal/12-11-2026.md", "note"));

  const notes = await plugin.executeApi(
    "vault.listNotes",
    ["journal", { from: "2026-11-09", to: "2026-11-15" }],
    context
  );

  assert.equal(notes.length, 1);
  assert.equal(notes[0].date, "2026-11-12");
});
