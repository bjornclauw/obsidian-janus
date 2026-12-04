"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const Module = require("node:module");
const path = require("node:path");
const fs = require("node:fs");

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

function makeApi(policy = {}) {
  const stateStore = new Map();
  const api = new JanusApi({}, {
    writeFolders: [],
    writeExtensions: ["md"],
    readExtensions: ["md"],
    maxWriteBytes: 1024,
    writeFoldersInvalid: false,
    confirmDelete: false,
    ...policy
  }, stateStore);
  return { api, stateStore };
}

test("parseConfig reads the widget name and typed options", () => {
  const result = H.parseConfig([
    "  weekview  ",
    "height: 340",
    "recursive: false",
    "min: -2.5",
    "title: hello world",
    "empty: "
  ].join("\n"));

  assert.equal(result.widget, "weekview");
  assert.deepEqual(result.config, {
    height: 340,
    recursive: false,
    min: -2.5,
    title: "hello world",
    empty: ""
  });
});

test("parseBlock classifies picker, widget and marker-only inline blocks", () => {
  assert.deepEqual(H.parseBlock("  \n\t"), { mode: "picker" });
  assert.deepEqual(H.parseBlock("weekview\nheight: 340"), {
    mode: "widget",
    widget: "weekview",
    config: { height: 340 }
  });
  assert.deepEqual(H.parseBlock("@inline\n<div>Hello</div>"), {
    mode: "inline",
    content: "<div>Hello</div>",
    config: {}
  });
  assert.deepEqual(H.parseBlock("  @INLINE  \n<script>1</script>"), {
    mode: "inline",
    content: "<script>1</script>",
    config: {}
  });
  assert.deepEqual(H.parseBlock("@inline"), { mode: "inline", content: "", config: {} });
  assert.deepEqual(H.parseBlock('@openui\nroot = JanusRoot("Demo", [])'), {
    mode: "openui",
    content: 'root = JanusRoot("Demo", [])',
    config: {}
  });
  assert.deepEqual(H.parseBlock('@openui\nroot = JanusRoot("Demo", [])\n@config\nchrome: none'), {
    mode: "openui",
    content: 'root = JanusRoot("Demo", [])',
    config: { chrome: "none" }
  });
  assert.deepEqual(H.parseBlock("@inline\n<div>x</div>\n@config\nnumber: 2\ntitle: Root cause"), {
    mode: "inline",
    content: "<div>x</div>",
    config: { number: 2, title: "Root cause" }
  });
});

test("OpenUI renderer parses a Janus component tree and escapes text", () => {
  const result = H.renderOpenUi('root = JanusRoot("Demo", [Stack([Heading("Status"), Metric("Open", 3), Text("<unsafe>")])])');
  assert.deepEqual(result.errors, []);
  assert.match(result.markup, /<h2>Demo<\/h2>/);
  assert.match(result.markup, /<strong>3<\/strong>/);
  assert.match(result.markup, /&lt;unsafe&gt;/);
});

test("OpenUI renderer reports incomplete, unresolved and wrong-root programs", () => {
  const incomplete = H.renderOpenUi('root = JanusRoot("Demo", [Stack([Metric("Open", 3)');
  assert.ok(incomplete.errors.some(message => /incomplete/i.test(message)));
  assert.equal(incomplete.markup, "");

  const unresolved = H.renderOpenUi('root = JanusRoot("Demo", [Stack([missing])])');
  assert.ok(unresolved.errors.some(message => /Unresolved OpenUI references: missing/.test(message)));
  assert.equal(unresolved.markup, "");

  const wrongRoot = H.renderOpenUi('root = Stack([Text("x")])');
  assert.ok(wrongRoot.errors.some(message => /root must be JanusRoot/.test(message)));
  assert.equal(wrongRoot.markup, "");

  const unknown = H.renderOpenUi('root = JanusRoot("Demo", [Unknown("x")])');
  assert.ok(unknown.errors.some(message => /Unknown component/.test(message)));
  assert.equal(unknown.markup, "");
});

test("OpenUI renderer requires a title so positional arguments stay unambiguous", () => {
  const result = H.renderOpenUi('root = JanusRoot([Stack([Text("x")])])');
  assert.ok(result.errors.length > 0);
  assert.equal(result.markup, "");
  const empty = H.renderOpenUi('root = JanusRoot("", [Stack([Text("x")])])');
  assert.deepEqual(empty.errors, []);
  assert.doesNotMatch(empty.markup, /<h2>/);
});

test("OpenUI renderer omits a card heading for an empty title and escapes every special character", () => {
  const result = H.renderOpenUi('root = JanusRoot("A & B", [Card("", [Text("x < y & z \\"q\\" \'s\'")])])');
  assert.deepEqual(result.errors, []);
  assert.match(result.markup, /<h2>A &amp; B<\/h2>/);
  assert.match(result.markup, /<section class="janus-openui-card"><p class="janus-openui-text">x &lt; y &amp; z &quot;q&quot; &#39;s&#39;<\/p><\/section>/);
  assert.doesNotMatch(result.markup, /<h3>/);
});

test("OpenUI renderer fails closed for an empty program", () => {
  const result = H.renderOpenUi("");
  assert.ok(result.errors.length > 0);
  assert.equal(result.markup, "");
});

test("OpenUI charts render native SVG and escape labels", () => {
  const result = H.renderOpenUi('root = JanusRoot("Metrics", [BarChart("Tickets <today>", [3, 5, 2], ["Mon", "Tue", "Wed"]), LineChart("Trend", [1, 4, 2], ["A", "B", "C"]), DonutChart("SLA", 92, 100), Sparkline("Queue", [4, 6, 5, 8])])');
  assert.deepEqual(result.errors, []);
  assert.match(result.markup, /class="janus-openui-bar"/);
  assert.match(result.markup, /class="janus-openui-line"/);
  assert.match(result.markup, /class="janus-openui-donut-value"/);
  assert.match(result.markup, /class="janus-openui-sparkline"/);
  assert.match(result.markup, /Tickets &lt;today&gt;/);
  assert.match(result.markup, />92%</);
});

test("OpenUI charts handle empty data and a flat sparkline", () => {
  const empty = H.renderOpenUi('root = JanusRoot("Empty", [BarChart("None", []), LineChart("None", [])])');
  assert.deepEqual(empty.errors, []);
  assert.match(empty.markup, /No data\./);
  const edge = H.renderOpenUi('root = JanusRoot("Edge", [Sparkline("Flat", [7, 7, 7]), DonutChart("Zero", 0, 0)])');
  assert.deepEqual(edge.errors, []);
  assert.match(edge.markup, />0%</);
  assert.match(edge.markup, /0 \/ 100/);
});

test("parseBlock keeps widget blocks even with non-config lines", () => {
  assert.deepEqual(H.parseBlock("weather\ncity: Gent\nthis line is ignored"), {
    mode: "widget",
    widget: "weather",
    config: { city: "Gent" }
  });
  assert.deepEqual(H.parseBlock("weather\nlabel: <b>Gent</b>"), {
    mode: "widget",
    widget: "weather",
    config: { label: "<b>Gent</b>" }
  });
});

test("parseBlock reports an invalid widget name instead of sniffing HTML", () => {
  assert.deepEqual(H.parseBlock("<div>Hello</div>"), {
    mode: "invalid",
    widget: "<div>Hello</div>"
  });
  assert.deepEqual(H.parseBlock("Here is the dashboard:\n<div>Hello</div>"), {
    mode: "invalid",
    widget: "Here is the dashboard:"
  });
});

test("blockStateSeed ignores config so state survives a config-only edit", () => {
  const before = H.parseBlock("weather\ncity: Gent");
  const after = H.parseBlock("weather\ncity: Antwerp");
  assert.equal(H.blockStateSeed(before), H.blockStateSeed(after));
  assert.notEqual(
    H.blockStateSeed(H.parseBlock("@inline\n<div>x</div>")),
    H.blockStateSeed(H.parseBlock("@inline\n<div>y</div>"))
  );
  assert.notEqual(
    H.blockStateSeed(H.parseBlock('@openui\nroot = JanusRoot("A", [])')),
    H.blockStateSeed(H.parseBlock('@openui\nroot = JanusRoot("B", [])'))
  );
  assert.equal(
    H.blockStateSeed(H.parseBlock('@openui\nroot = JanusRoot("A", [])\n@config\nchrome: none')),
    H.blockStateSeed(H.parseBlock('@openui\nroot = JanusRoot("A", [])'))
  );
});

test("chromeEnabled treats only chrome: none as an opt-out", () => {
  assert.equal(H.chromeEnabled({}), true);
  assert.equal(H.chromeEnabled({ chrome: "auto" }), true);
  assert.equal(H.chromeEnabled({ chrome: "none" }), false);
  assert.equal(H.chromeEnabled({ chrome: "NONE" }), false);
  assert.equal(H.chromeEnabled({ chrome: " none " }), false);
  assert.equal(H.chromeEnabled({ chrome: false }), true);
});

test("blockLabel names inline, OpenUI and named widget blocks", () => {
  assert.equal(H.blockLabel({ mode: "inline" }), "block");
  assert.equal(H.blockLabel({ mode: "openui" }), "OpenUI");
  assert.equal(H.blockLabel({ mode: "widget", widget: "section-header" }), "section-header");
});

test("blockKind labels inline, OpenUI and named widget blocks", () => {
  assert.equal(H.blockKind({ mode: "inline" }), "inline");
  assert.equal(H.blockKind({ mode: "openui" }), "openui");
  assert.equal(H.blockKind({ mode: "widget", widget: "section-header" }), "widget");
});

test("vaultPaths uses the Janus widgets and data folders", () => {
  assert.deepEqual(H.vaultPaths("Janus"), {
    root: "Janus",
    widgets: "Janus/widgets",
    data: "Janus/data"
  });
  assert.deepEqual(H.vaultPaths(""), {
    root: "Janus",
    widgets: "Janus/widgets",
    data: "Janus/data"
  });
});

test("api.json matches the exported API version", () => {
  const api = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "api.json"), "utf8"));
  const manifest = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "manifest.json"), "utf8"));
  assert.equal(H.JANUS_API_VERSION, api.apiVersion);
  assert.equal(api.apiVersion, 1);
  assert.equal(api.janusVersion, manifest.version);
});

test("effectiveVaultRoot uses the configured root or Janus", () => {
  assert.equal(H.effectiveVaultRoot(""), "Janus");
  assert.equal(H.effectiveVaultRoot("Janus"), "Janus");
  assert.equal(H.effectiveVaultRoot("Custom"), "Custom");
  assert.equal(H.effectiveVaultRoot("  My Vault  "), "My Vault");
});

test("the shadow base CSS hides janus-no-print content in print", () => {
  assert.match(H.SHADOW_BASE_CSS, /@media print\{\.janus-no-print\{display:none !important\}\}/);
  assert.match(H.SHADOW_BASE_CSS, /\.print \.janus-no-print\{display:none !important\}/);
  assert.equal(H.NO_PRINT_CLASS, "janus-no-print");
});

test("collectAssetPaths returns linked local assets in order and dedupes", () => {
  const parsed = {
    renderMarkup: "",
    saveMarkup: "",
    styles: [{ content: "body{}" }, { src: "Janus/widgets/demo/assets/a.css" }, { src: "Janus/widgets/demo/assets/a.css" }],
    scripts: [{ src: "Janus/widgets/demo/assets/b.js" }, { content: "x" }]
  };
  assert.deepEqual(H.collectAssetPaths(parsed), ["Janus/widgets/demo/assets/a.css", "Janus/widgets/demo/assets/b.js"]);
  assert.deepEqual(H.collectAssetPaths({ ...parsed, styles: [], scripts: [] }), []);
  assert.deepEqual(H.collectAssetPaths({ ...parsed, styles: [{ content: "x" }], scripts: [] }), []);
});

test("hasConfigSection detects the marker for inline and OpenUI blocks", () => {
  assert.equal(H.hasConfigSection("@inline\n<div></div>\n@config\na: 1"), true);
  assert.equal(H.hasConfigSection("@INLINE\n<div></div>\n@CONFIG\na: 1"), true);
  assert.equal(H.hasConfigSection('@openui\nroot = JanusRoot("A", [])\n@config\na: 1'), true);
  assert.equal(H.hasConfigSection("@inline\n<div></div>"), false);
  assert.equal(H.hasConfigSection('@openui\nroot = JanusRoot("A", [])'), false);
  assert.equal(H.hasConfigSection("weather\ncity: Gent"), false);
  assert.equal(H.hasConfigSection("weather\n@config\ncity: Gent"), false);
});

test("diffConfig returns only changed, added and removed entries", () => {
  assert.deepEqual(
    H.diffConfig({ a: 1, b: "x", c: true }, { a: "1", b: "y", d: "z" }),
    { b: "y", c: null, d: "z" }
  );
  assert.deepEqual(H.diffConfig({}, { a: "1" }), { a: "1" });
  assert.deepEqual(H.diffConfig({ a: "1" }, { a: "1" }), {});
});

test("insertBlockMarker adds the marker on top and preserves CRLF and indentation", () => {
  assert.equal(
    H.insertBlockMarker("```janus\n<div>x</div>\n```\n", 0),
    "```janus\n@inline\n<div>x</div>\n```\n"
  );
  assert.equal(
    H.insertBlockMarker("- item\r\n\r\n  ```janus\r\n  <div>x</div>\r\n  ```\r\n", 3),
    "- item\r\n\r\n  ```janus\r\n  @inline\r\n  <div>x</div>\r\n  ```\r\n"
  );
});

test("insertBlockMarker is idempotent and refuses a block without a janus fence", () => {
  const already = "```janus\n@inline\n<div>x</div>\n```\n";
  assert.equal(H.insertBlockMarker(already, 0), already);
  assert.equal(H.insertBlockMarker("# Note\n", 0), null);
});

test("insertBlockMarker can add the OpenUI marker", () => {
  assert.equal(
    H.insertBlockMarker('```janus\nroot = JanusRoot("A", [])\n```\n', 0, "@openui"),
    '```janus\n@openui\nroot = JanusRoot("A", [])\n```\n'
  );
  const already = '```janus\n@openui\nroot = JanusRoot("A", [])\n```\n';
  assert.equal(H.insertBlockMarker(already, 0, "@openui"), already);
});

test("insertBlockMarker does not add a second marker to an already marked block", () => {
  const openui = '```janus\n@openui\nroot = JanusRoot("A", [])\n```\n';
  assert.equal(H.insertBlockMarker(openui, 0, "@inline"), openui);
  const inline = "```janus\n@inline\n<div>x</div>\n```\n";
  assert.equal(H.insertBlockMarker(inline, 0, "@openui"), inline);
});

test("findBlockAtLine returns the source of the surrounding janus block", () => {
  const content = "# Note\n\n```janus\n@inline\n<div>x</div>\n```\n";
  assert.deepEqual(H.findBlockAtLine(content, 3), {
    source: "@inline\n<div>x</div>",
    lineStart: 2
  });
  assert.equal(H.findBlockAtLine("```js\nx\n```\n", 0), null);
  const deep = "```janus\n@inline\n<div>\n<span>x</span>\n</div>\n<script>1</script>\n```\n";
  assert.deepEqual(H.findBlockAtLine(deep, 5), {
    source: "@inline\n<div>\n<span>x</span>\n</div>\n<script>1</script>",
    lineStart: 0
  });
});

test("replaceBlock replaces a non-empty block and preserves CRLF and indentation", () => {
  assert.equal(
    H.replaceBlock("```janus\n@inline\n<div>x</div>\n```\n", 0, "barcode"),
    "```janus\nbarcode\n```\n"
  );
  assert.equal(
    H.replaceBlock("- item\r\n\r\n  ```janus\r\n  @inline\r\n  <div>x</div>\r\n  ```\r\n", 3, "barcode"),
    "- item\r\n\r\n  ```janus\r\n  barcode\r\n  ```\r\n"
  );
  assert.equal(H.replaceBlock("# Note\n", 0, "barcode"), null);
  assert.equal(
    H.replaceBlock("```janus\n@inline\n<div>x</div>\n@config\nnumber: 1\n```\n", 0, "section-header\nnumber: 1\ntitle: Root cause"),
    "```janus\nsection-header\nnumber: 1\ntitle: Root cause\n```\n"
  );
});

test("inlineSaveFiles derives inline css/js and keeps saved markup", () => {
  const files = H.inlineSaveFiles({
    renderMarkup: "<div>x</div>",
    saveMarkup: "<script src=\"Janus/widgets/demo/assets/x.js\"></script>\n<div>x</div>",
    styles: [{ content: ".x { color: red; }" }, { src: "Janus/widgets/demo/assets/x.css" }],
    scripts: [{ src: "Janus/widgets/demo/assets/x.js" }, { content: "run();" }]
  });
  assert.deepEqual(files, {
    markup: "<script src=\"Janus/widgets/demo/assets/x.js\"></script>\n<div>x</div>",
    css: ".x { color: red; }",
    js: "run();"
  });
});

test("findInlineBlockAtLine returns save content without @config", () => {
  const content = "# Note\n\n```janus\n@inline\n<div>x</div>\n@config\nnumber: 2\ntitle: Root cause\n```\n";
  assert.deepEqual(H.findInlineBlockAtLine(content, 4), {
    content: "<div>x</div>",
    config: { number: 2, title: "Root cause" },
    lineStart: 2
  });
  assert.equal(H.findInlineBlockAtLine("```janus\nsection-header\nnumber: 1\n```\n", 1), null);
  assert.equal(H.findInlineBlockAtLine('```janus\n@openui\nroot = JanusRoot("A", [])\n```\n', 1), null);
});

test("widgetBlockSource keeps the inline config lines for the saved widget", () => {
  assert.equal(
    H.widgetBlockSource("section-header", { number: 2, title: "Root cause", subtitle: "Why" }),
    "section-header\nnumber: 2\ntitle: Root cause\nsubtitle: Why"
  );
});

test("updateConfig replaces, appends and removes widget config lines", () => {
  const source = "```janus\nsection-header\nnumber: 1\ntitle: Old\n```\n";
  assert.equal(
    H.updateConfig(source, 0, { title: "New", subtitle: "More" }),
    "```janus\nsection-header\nnumber: 1\ntitle: New\nsubtitle: More\n```\n"
  );
  assert.equal(
    H.updateConfig(source, 0, { number: null }),
    "```janus\nsection-header\ntitle: Old\n```\n"
  );
});

test("updateConfig preserves CRLF and indentation", () => {
  const source = "- item\r\n\r\n  ```janus\r\n  section-header\r\n  number: 1\r\n  ```\r\n";
  assert.equal(
    H.updateConfig(source, 2, { title: "Root cause" }),
    "- item\r\n\r\n  ```janus\r\n  section-header\r\n  number: 1\r\n  title: Root cause\r\n  ```\r\n"
  );
});

test("updateConfig writes inline config after @config and refuses blocks without it", () => {
  assert.equal(
    H.updateConfig("```janus\n@inline\n<div>x</div>\n@config\nnumber: 1\n```\n", 0, { title: "Root cause" }),
    "```janus\n@inline\n<div>x</div>\n@config\nnumber: 1\ntitle: Root cause\n```\n"
  );
  assert.throws(
    () => H.updateConfig("```janus\n@inline\n<div>x</div>\n```\n", 0, { title: "X" }),
    /CONFIG_UNSUPPORTED/
  );
  assert.equal(H.updateConfig("# Note\n", 0, { title: "X" }), null);
});

test("updateConfig writes OpenUI config after @config", () => {
  assert.equal(
    H.updateConfig('```janus\n@openui\nroot = JanusRoot("A", [])\n@config\nnumber: 1\n```\n', 0, { title: "Root cause" }),
    '```janus\n@openui\nroot = JanusRoot("A", [])\n@config\nnumber: 1\ntitle: Root cause\n```\n'
  );
  assert.throws(
    () => H.updateConfig('```janus\n@openui\nroot = JanusRoot("A", [])\n```\n', 0, { title: "X" }),
    /CONFIG_UNSUPPORTED: this block needs an @config section/
  );
});

test("config values round-trip newlines and literal quotes through @json", () => {
  const multiline = "line one\nline two";
  const written = H.updateConfig("```janus\nweather\n```\n", 0, { text: multiline });
  assert.equal(written, '```janus\nweather\ntext: @json "line one\\nline two"\n```\n');
  assert.deepEqual(H.parseConfig('weather\ntext: @json "line one\\nline two"').config, { text: multiline });

  assert.deepEqual(H.parseConfig('weather\ntext: "Hello"').config, { text: '"Hello"' });

  const literal = '@json "not a marker"';
  const source = H.widgetBlockSource("weather", { text: literal });
  assert.equal(source, 'weather\ntext: @json "@json \\"not a marker\\""');
  assert.deepEqual(H.parseConfig(source).config, { text: literal });

  const padded = "  padded  ";
  const paddedSource = H.widgetBlockSource("weather", { text: padded });
  assert.equal(paddedSource, 'weather\ntext: @json "  padded  "');
  assert.deepEqual(H.parseConfig(paddedSource).config, { text: padded });

  assert.equal(
    H.widgetBlockSource("weather", { height: 180, flag: true }),
    "weather\nheight: 180\nflag: true"
  );
});

test("inline blocks are enabled by default", () => {
  assert.equal(H.DEFAULT_SETTINGS.enableInline, true);
  assert.equal(H.DEFAULT_SETTINGS.allowLocalAssets, true);
  assert.equal(H.DEFAULT_SETTINGS.closeMenusOnScroll, true);
  assert.equal(H.DEFAULT_SETTINGS.closeDialogsOnScroll, false);
});

test("older settings keep the floating-panel defaults", async () => {
  const plugin = new pluginModule.default({}, {});
  plugin.loadData = async () => ({ vaultRoot: "Janus" });
  plugin.applyVaultFolderVisibility = () => {};
  await plugin.loadSettings();
  assert.equal(plugin.settings.closeMenusOnScroll, true);
  assert.equal(plugin.settings.closeDialogsOnScroll, false);
});

test("floating-panel settings survive save and reload", async () => {
  const plugin = new pluginModule.default({}, {});
  let stored = { vaultRoot: "Janus" };
  plugin.loadData = async () => stored;
  plugin.saveData = async data => { stored = { ...data }; };
  plugin.applyVaultFolderVisibility = () => {};
  await plugin.loadSettings();
  plugin.settings.closeMenusOnScroll = false;
  plugin.settings.closeDialogsOnScroll = true;
  await plugin.saveSettings();
  assert.equal(stored.closeMenusOnScroll, false);
  assert.equal(stored.closeDialogsOnScroll, true);
  assert.equal(plugin.settings.closeMenusOnScroll, false);
  assert.equal(plugin.settings.closeDialogsOnScroll, true);
});

test("safePath normalizes safe paths", () => {
  assert.equal(H.safePath("/journal/11-11-2026.md"), "journal/11-11-2026.md");
  assert.equal(H.safePath("journal\\2026\\x.md"), "journal/2026/x.md");
  assert.equal(H.safePath("  journal/x.md  "), "journal/x.md");
  assert.equal(H.safePath("a//b"), "a/b");
  assert.equal(H.safePath("Janus/data/state.json"), "Janus/data/state.json");
});

test("safePath rejects escapes and hidden folders", () => {
  assert.throws(() => H.safePath(""), /PATH_INVALID/);
  assert.throws(() => H.safePath("   "), /PATH_INVALID/);
  assert.throws(() => H.safePath("../x"), /PATH_ESCAPE/);
  assert.throws(() => H.safePath("journal/../x"), /PATH_ESCAPE/);
  assert.throws(() => H.safePath(".obsidian/app.json"), /PATH_HIDDEN/);
  assert.throws(() => H.safePath("journal/.hidden/x.md"), /PATH_HIDDEN/);
  assert.throws(() => H.safePath("C:/vault/x.md"), /PATH_INVALID/);
  assert.throws(() => H.safePath("a\0b"), /PATH_INVALID/);
  assert.throws(() => H.safePath(null), /PATH_INVALID/);
  assert.throws(() => H.safePath(42), /PATH_INVALID/);
});

test("extensionOf handles normal and dot files", () => {
  assert.equal(H.extensionOf("a/b.md"), "md");
  assert.equal(H.extensionOf("a/b.TXT"), "txt");
  assert.equal(H.extensionOf("a/b.tar.gz"), "gz");
  assert.equal(H.extensionOf("a/b"), "");
  assert.equal(H.extensionOf(".env"), "");
});

test("parseExtensionList normalizes, dedupes and validates", () => {
  assert.deepEqual(H.parseExtensionList("md, .JSON; txt\ncsv,md"), ["md", "json", "txt", "csv"]);
  assert.deepEqual(H.parseExtensionList(""), []);
  assert.throws(() => H.parseExtensionList("md!"), /EXTENSION_INVALID/);
});

test("parseFolderList normalizes, dedupes and rejects escapes", () => {
  assert.deepEqual(H.parseFolderList("journal, Janus/data\ninbox, journal"), ["journal", "Janus/data", "inbox"]);
  assert.deepEqual(H.parseFolderList(""), []);
  assert.throws(() => H.parseFolderList("../x"), /PATH_ESCAPE/);
  assert.throws(() => H.parseFolderList(".obsidian"), /PATH_HIDDEN/);
});

test("isInFolders respects empty lists and folder boundaries", () => {
  assert.equal(H.isInFolders("journal/x.md", []), true);
  assert.equal(H.isInFolders("journal/x.md", null), true);
  assert.equal(H.isInFolders("journal/x.md", ["journal"]), true);
  assert.equal(H.isInFolders("journal/2026/x.md", ["journal/2026"]), true);
  assert.equal(H.isInFolders("journal/x.md", ["journal/2026"]), false);
  assert.equal(H.isInFolders("journalx/x.md", ["journal"]), false);
  assert.equal(H.isInFolders("inbox/x.md", ["journal"]), false);
});

test("readExpectedMtime validates and normalizes options", () => {
  assert.equal(H.readExpectedMtime(undefined), null);
  assert.equal(H.readExpectedMtime({}), null);
  assert.equal(H.readExpectedMtime({ expectedMtime: null }), null);
  assert.equal(H.readExpectedMtime({ expectedMtime: 0 }), 0);
  assert.equal(H.readExpectedMtime({ expectedMtime: "123" }), 123);
  assert.throws(() => H.readExpectedMtime({ expectedMtime: "abc" }), /OPTIONS_INVALID/);
  assert.equal(H.readExpectedMtime("nonsense"), null);
});

test("hashString is stable and differentiates input", () => {
  assert.equal(H.hashString("weekview"), H.hashString("weekview"));
  assert.notEqual(H.hashString("weekview"), H.hashString("workhours"));
  assert.equal(typeof H.hashString("x"), "string");
});

test("toPlainFrontmatter serializes dates and skips position", () => {
  const cache = {
    frontmatter: {
      position: { start: 0 },
      title: "x",
      when: new Date("2026-11-11T00:00:00.000Z"),
      nested: { a: 1 },
      tags: ["a", "b"]
    }
  };
  const result = H.toPlainFrontmatter(cache);
  assert.equal(result.position, undefined);
  assert.equal(result.title, "x");
  assert.equal(result.when, "2026-11-11T00:00:00.000Z");
  assert.equal(result.nested, "[object Object]");
  assert.deepEqual(result.tags, ["a", "b"]);
});

test("localIsoDate uses local date parts", () => {
  assert.equal(H.localIsoDate(new Date(2026, 10, 11, 23, 59)), "2026-11-11");
  assert.equal(H.localIsoDate(new Date(2026, 0, 2, 0, 1)), "2026-01-02");
});

test("parseDateValue and parseFileNameDate normalize dates", () => {
  assert.equal(H.parseDateValue("2026-11-11"), "2026-11-11");
  assert.equal(H.parseDateValue("11-11-2026"), "2026-11-11");
  assert.equal(H.parseDateValue("2026-11-11T10:00:00Z"), "2026-11-11");
  assert.equal(H.parseDateValue("nope"), null);
  assert.equal(H.parseDateValue(new Date(2026, 10, 11, 12)), "2026-11-11");
  assert.equal(H.parseFileNameDate("11-11-2026.md"), "2026-11-11");
  assert.equal(H.parseFileNameDate("note.md"), null);
});

test("humanizeWidgetId produces a readable title", () => {
  assert.equal(H.humanizeWidgetId("command-center"), "Command Center");
  assert.equal(H.humanizeWidgetId("work_hours"), "Work Hours");
  assert.equal(H.humanizeWidgetId("weekview"), "Weekview");
});

test("insertWidgetName fills an empty janus block", () => {
  const content = "# Note\n\n```janus\n```\n";
  assert.equal(
    H.insertWidgetName(content, 3, "weekview"),
    "# Note\n\n```janus\nweekview\n```\n"
  );
});

test("insertWidgetName preserves the indentation of the fence", () => {
  const content = "- item\n\n  ```janus\n  ```\n";
  assert.equal(
    H.insertWidgetName(content, 3, "weather"),
    "- item\n\n  ```janus\n  weather\n  ```\n"
  );
});

test("insertWidgetName refuses non-empty or missing blocks", () => {
  assert.equal(H.insertWidgetName("```janus\nheight: 1\n```\n", 0, "x"), null);
  assert.equal(H.insertWidgetName("# Note\n", 0, "x"), null);
});

test("insertWidgetName preserves CRLF", () => {
  assert.equal(
    H.insertWidgetName("```janus\r\n```\r\n", 0, "x"),
    "```janus\r\nx\r\n```\r\n"
  );
});

test("assertWritePolicy enforces folder and extension limits", () => {
  const { api } = makeApi({ writeFolders: ["journal"], writeExtensions: ["md", "json"] });

  assert.equal(api.assertWritePolicy("journal/x.md"), "journal/x.md");
  assert.throws(() => api.assertWritePolicy("inbox/x.md"), /WRITE_FOLDER_DENIED/);
  assert.throws(() => api.assertWritePolicy("journal/x.js"), /WRITE_EXTENSION_DENIED/);
  assert.throws(() => api.assertWritePolicy("journal/x.json", true), /WRITE_EXTENSION_DENIED/);
  assert.equal(api.assertWritePolicy("journal/x.json"), "journal/x.json");
});

test("assertWritePolicy denies everything when settings are invalid", () => {
  const { api } = makeApi({ writeFolders: [], writeFoldersInvalid: true });
  assert.throws(() => api.assertWritePolicy("journal/x.md"), /WRITE_POLICY_INVALID/);
});

test("parseMaxWriteBytes clamps to the supported range", () => {
  assert.equal(H.parseMaxWriteBytes(100), 1024);
  assert.equal(H.parseMaxWriteBytes(524288), 524288);
  assert.equal(H.parseMaxWriteBytes(20 * 1024 * 1024), 10485760);
  assert.equal(H.parseMaxWriteBytes("nope"), H.DEFAULT_SETTINGS.maxWriteBytes);
});

test("assertSize counts UTF-8 bytes", () => {
  const { api } = makeApi({ maxWriteBytes: 5 });
  assert.doesNotThrow(() => api.assertSize("abc"));
  assert.doesNotThrow(() => api.assertSize("éé"));
  assert.throws(() => api.assertSize("ééé"), /WRITE_TOO_LARGE/);
});

test("state is scoped per widget instance and supports delete/clear", () => {
  const { api } = makeApi();
  const first = { instanceKey: "note::one" };
  const second = { instanceKey: "note::two" };

  assert.equal(api.stateGet("collapsed", first), null);
  assert.equal(api.stateSet("collapsed", { open: true }, first), true);
  assert.deepEqual(api.stateGet("collapsed", first), { open: true });
  assert.equal(api.stateGet("collapsed", second), null);
  assert.equal(api.stateDelete("collapsed", first), true);
  assert.equal(api.stateGet("collapsed", first), null);

  api.stateSet("a", 1, first);
  api.stateSet("b", 2, second);
  assert.equal(api.stateClear(first), 1);
  assert.equal(api.stateGet("b", second), 2);
});

test("blockSignature ignores whitespace, key order and line endings but not values", () => {
  const sig = source => H.blockSignature(H.parseBlock(source));
  assert.equal(sig("w\na: 1\nb: x"), sig("w\r\nb:   x  \r\na: 1"));
  assert.notEqual(sig("w\na: 1"), sig("w\na: 2"));
  assert.notEqual(sig("w\na: 1"), sig("w\na: \"1\""));
  assert.notEqual(sig("w\na: 1"), sig("other\na: 1"));
  assert.notEqual(sig("w\na: true"), sig("w\na: false"));
  assert.notEqual(sig("@inline\n<b>x</b>"), sig("@inline\n<b>y</b>"));
  assert.equal(
    sig("w\ntext: @json \"a\\nb\""),
    H.blockSignature({ mode: "widget", widget: "w", config: { text: "a\nb" } })
  );
});

test("widget hover selectors gain the Janus hover class without changing media queries", () => {
  const css = ".a:hover .b, .c:not(:hover) { color: red } @media (hover: hover) { .d:hover { color: blue } }";
  assert.equal(
    H.rewriteHoverSelectors(css),
    ".a:is(:hover, .janus-hover) .b, .c:not(:is(:hover, .janus-hover)) { color: red } @media (hover: hover) { .d:is(:hover, .janus-hover) { color: blue } }"
  );
});

test("widget hover selectors keep compact hover media features intact", () => {
  assert.equal(
    H.rewriteHoverSelectors("@media(hover:hover){.a:hover{color:red}}"),
    "@media(hover:hover){.a:is(:hover, .janus-hover){color:red}}"
  );
  assert.equal(
    H.rewriteHoverSelectors("@media(any-hover:hover){.a:hover{color:red}}"),
    "@media(any-hover:hover){.a:is(:hover, .janus-hover){color:red}}"
  );
  assert.equal(
    H.rewriteHoverSelectors("@media (hover: hover) and (any-hover:hover){.a:hover{color:red}}"),
    "@media (hover: hover) and (any-hover:hover){.a:is(:hover, .janus-hover){color:red}}"
  );
});

test("a config write produces the signature the widget expects to see rendered", () => {
  const note = "intro\n\n```janus\nvertical-cards\ncard1: {\"width\":50}\n```\n";
  const next = H.updateConfig(note, 2, { card1: "{\"width\":60}", card2: "line one\nline two" });
  const written = H.findBlockAtLine(next, 2);
  const block = H.parseBlock(written.source);
  assert.equal(block.config.card1, "{\"width\":60}");
  assert.equal(block.config.card2, "line one\nline two");
  assert.equal(
    H.blockSignature(block),
    H.blockSignature({ mode: "widget", widget: "vertical-cards", config: { card1: "{\"width\":60}", card2: "line one\nline two" } })
  );
});
