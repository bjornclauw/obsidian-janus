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

test("parseBlock detects inline HTML and OpenUI without markers", () => {
  assert.equal(H.parseBlock("<div>Hi</div>").mode, "inline");
  assert.equal(H.parseBlock("<div>Hi</div>").content, "<div>Hi</div>");
  assert.equal(H.parseBlock("\n<!doctype html>\n<p>x</p>").mode, "inline");
  assert.equal(H.parseBlock('root = Stack([t])\nt = TextContent("x")').mode, "openui");
  assert.equal(H.parseBlock("$n = 3\nroot = Stack([])").mode, "openui");
  const withConfig = H.parseBlock("<b>x</b>\n@config\nsize: 3");
  assert.deepEqual(withConfig.config, { size: 3 });
  assert.equal(withConfig.content, "<b>x</b>");
  assert.equal(H.parseBlock("weekview\nheight: 340").mode, "widget");
  assert.equal(H.parseBlock("just some prose here").mode, "invalid");
  assert.equal(H.parseBlock("a == b").mode, "invalid");
  assert.equal(H.parseBlock("@inline\n<div>x</div>").mode, "inline");
  assert.equal(H.hasConfigSection("<b>x</b>\n@config\nsize: 3"), true);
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

test("OpenUI rendering reports that component packs are not available", async () => {
  const result = await H.renderOpenUi("root = Stack([])");
  assert.equal(result.markup, "");
  assert.match(result.errors[0], /component packs are not available/i);
  assert.equal(result.diagnostics[0].source, "runtime");
  assert.equal(result.diagnostics[0].code, "runtime-error");
  assert.match(result.diagnostics[0].hint, /Install/i);
});

function openUiTestApp(files) {
  return {
    vault: {
      adapter: {
        async list(dir) {
          const folders = new Set();
          const entries = [];
          for (const file of Object.keys(files)) {
            if (!file.startsWith(`${dir}/`)) continue;
            const rest = file.slice(dir.length + 1);
            const parts = rest.split("/");
            if (parts.length === 1) entries.push(file);
            else folders.add(`${dir}/${parts[0]}`);
          }
          return { files: entries, folders: [...folders] };
        },
        async exists(file) {
          return file in files;
        },
        async read(file) {
          return files[file];
        }
      }
    }
  };
}

/** The pinned pack fixture shared by the Node integration test and the browser test. */
function pinnedPackFiles() {
  const root = "Janus/openui/packs/pinned";
  const dir = path.join(__dirname, "fixtures", "openui", "pinned");
  return {
    [`${root}/pack.json`]: fs.readFileSync(path.join(dir, "pack.json"), "utf8"),
    [`${root}/render.js`]: fs.readFileSync(path.join(dir, "render.js"), "utf8"),
    [`${root}/style.css`]: fs.readFileSync(path.join(dir, "style.css"), "utf8")
  };
}

function openUiTestPack() {
  const root = "Janus/openui/packs/test";
  return {
    [`${root}/pack.json`]: JSON.stringify({
      apiVersion: 1,
      id: "test",
      name: "Test pack",
      version: "1.0.0",
      root: "Stack",
      components: {
        Stack: {
          description: "A stack",
          signature: "Stack(children: (TextContent | Button)[])",
          props: {
            type: "object",
            properties: {
              children: {
                type: "array",
                items: { anyOf: [{ $ref: "#/$defs/TextContent" }, { $ref: "#/$defs/Button" }] }
              }
            },
            required: ["children"],
            additionalProperties: false
          }
        },
        TextContent: {
          description: "Text",
          signature: "TextContent(text: string)",
          props: {
            type: "object",
            properties: { text: { type: "string" } },
            required: ["text"],
            additionalProperties: false
          }
        },
        Button: {
          description: "A button",
          signature: "Button(label: string)",
          props: {
            type: "object",
            properties: { label: { type: "string" } },
            required: ["label"],
            additionalProperties: false
          }
        }
      }
    }),
    [`${root}/render.js`]: `
      janus.openui.register("Stack", (props, ctx) =>
        '<div class="test-stack">' + ctx.renderChildren(props.children) + '</div>');
      janus.openui.register("TextContent", (props, ctx) =>
        '<p class="test-text">' + ctx.escape(props.text) + '</p>');
      janus.openui.register("Button", {
        render(props, ctx) {
          return '<button class="test-button">' + ctx.escape(props.label) + '</button>';
        },
        mount(container, props, ctx) {
          const button = container.querySelector("button");
          if (ctx.openui?.version === 1) button.dataset.openui = "1";
          else button.dataset.openui = "missing";
          let clicks = 0;
          const onClick = () => {
            clicks += 1;
            button.dataset.clicks = String(clicks);
          };
          button.addEventListener("click", onClick);
          return () => {
            button.removeEventListener("click", onClick);
            container.dataset.destroyed = "yes";
          };
        }
      });
    `,
    [`${root}/style.css`]: ".test-stack { display: grid; gap: 4px; }"
  };
}

function openUiFormPack() {
  const root = "Janus/openui/packs/form";
  return {
    [`${root}/pack.json`]: JSON.stringify({
      apiVersion: 1,
      id: "form",
      name: "Form pack",
      version: "1.0.0",
      root: "Stack",
      components: {
        Stack: {
          signature: "Stack(children: Form[])",
          props: {
            type: "object",
            properties: { children: { type: "array", items: { $ref: "#/$defs/Form" } } },
            required: ["children"],
            additionalProperties: false
          }
        },
        Form: {
          signature: "Form(name: string, fields: Input[])",
          props: {
            type: "object",
            properties: {
              name: { type: "string" },
              fields: { type: "array", items: { $ref: "#/$defs/Input" } }
            },
            required: ["name", "fields"],
            additionalProperties: false
          }
        },
        Input: {
          signature: "Input(name: string, value?: string)",
          props: {
            type: "object",
            properties: { name: { type: "string" }, value: { type: "string" } },
            required: ["name"],
            additionalProperties: false
          }
        }
      }
    }),
    [`${root}/render.js`]: `
      janus.openui.register("Stack", (props, ctx) =>
        '<div class="form-stack">' + ctx.renderChildren(props.children) + '</div>');
      janus.openui.register("Form", {
        render(props, ctx) {
          ctx.openui?.beginForm(props.name);
          try {
            return '<form data-form="' + ctx.escape(props.name) + '">' + ctx.renderChildren(props.fields) + '</form>';
          } finally {
            ctx.openui?.endForm();
          }
        }
      });
      janus.openui.register("Input", {
        render(props, ctx) {
          const form = ctx.openui?.getFormName();
          const value = ctx.openui?.getFieldValue(form, props.name) ?? props.value ?? "";
          return '<input name="' + ctx.escape(props.name) + '" value="' + ctx.escape(value) + '">';
        },
        mount(container, props, ctx) {
          const input = container.querySelector("input");
          input.dataset.form = ctx.openui?.getFormName() ?? "missing";
          input.dataset.validation = ctx.openui?.formValidation ? "yes" : "no";
        }
      });
    `
  };
}

test("OpenUI form scope reaches child mounts", async () => {
  const app = openUiTestApp(openUiFormPack());
  const registry = new H.OpenUiPackRegistry(app, () => "Janus/openui/packs");
  const result = await H.renderOpenUi(
    'root = Stack([Form("check", [Input("notes", "hello")])])',
    registry,
    {}
  );
  assert.deepEqual(result.errors, []);
  assert.match(result.markup, /<form data-form="check">/);
  assert.match(result.markup, /value="hello"/);

  const input = { dataset: {} };
  const container = {
    dataset: {},
    querySelector: selector => selector === "input" ? input : null
  };
  const cleanup = result.mount({ querySelector: () => container }, {});
  assert.equal(typeof cleanup, "function");
  assert.equal(input.dataset.form, "check");
  assert.equal(input.dataset.validation, "yes");
  cleanup();
});

test("OpenUI pack loader builds a parser and renders static and mount components", async () => {
  const app = openUiTestApp(openUiTestPack());
  const registry = new H.OpenUiPackRegistry(app, () => "Janus/openui/packs");
  const result = await H.renderOpenUi(
    'root = Stack([TextContent("Hello <world>"), Button("Go")])',
    registry,
    {}
  );
  assert.deepEqual(result.errors, []);
  assert.match(result.markup, /test-stack/);
  assert.match(result.markup, /Hello &lt;world&gt;/);
  assert.match(result.markup, /<button class="test-button">Go<\/button>/);
  assert.match(result.markup, /data-janus-openui-mount/);
  assert.equal(typeof result.mount, "function");
  assert.match(result.css, /\.test-stack/);

  const button = {
    dataset: {},
    listeners: {},
    addEventListener(type, listener) { this.listeners[type] = listener; },
    removeEventListener(type) { delete this.listeners[type]; }
  };
  const container = { dataset: {}, querySelector: () => button };
  const cleanup = result.mount({ querySelector: () => container }, {});
  assert.equal(typeof cleanup, "function");
  assert.equal(button.dataset.openui, "1");
  button.listeners.click();
  assert.equal(button.dataset.clicks, "1");
  cleanup();
  assert.equal(container.dataset.destroyed, "yes");
  assert.equal(button.listeners.click, undefined);

  const tree = {
    type: "element",
    typeName: "Stack",
    props: { children: [{ type: "element", typeName: "Missing", props: {} }] }
  };
  const missing = H.renderOpenUiTree(
    tree,
    { root: "Stack", renderers: new Map(), css: "", packs: [] },
    {}
  );
  assert.match(missing.markup, /component <strong>Missing<\/strong> is not installed/);

  const known = H.renderOpenUiTree(
    tree,
    { root: "Stack", renderers: new Map(), css: "", packs: [], schema: { $defs: { Missing: {} } } },
    {}
  );
  assert.match(known.markup, /component <strong>Missing<\/strong> has no native renderer yet/);
});

test("OpenUI diagnostics keep structured validation fields", async () => {
  const app = openUiTestApp(openUiTestPack());
  const registry = new H.OpenUiPackRegistry(app, () => "Janus/openui/packs");
  const result = await H.renderOpenUi("root = Stack([TextContent(1)])", registry, {});
  assert.equal(result.markup, "");
  assert.ok(result.diagnostics.length > 0);
  const [diagnostic] = result.diagnostics;
  assert.equal(diagnostic.source, "parser");
  assert.equal(diagnostic.component, "TextContent");
  assert.equal(diagnostic.path, "/text");
  assert.equal(typeof diagnostic.code, "string");
  assert.match(diagnostic.message, /expects string|got number/i);
  assert.match(result.errors[0], /expects string|got number/i);
});

test("OpenUI error details format the location, fix and code", () => {
  const text = H.formatOpenUiErrorDetails([
    {
      source: "parser",
      code: "type-mismatch",
      message: "field \"/rules\" expects object but got string",
      component: "Chips",
      statementId: "woTypeChips",
      path: "/rules",
      hint: "Move the default value to the fifth argument."
    }
  ]);
  assert.match(text, /OpenUI validation errors \(1\)/);
  assert.match(text, /Chips · woTypeChips · \/rules/);
  assert.match(text, /Fix: Move the default value to the fifth argument\./);
  assert.match(text, /type-mismatch \(parser\)/);
});

test("OpenUI user copy formats the parser message instead of rewriting it", () => {
  const diagnostic = {
    source: "parser",
    code: "type-mismatch",
    message: 'field "/rules" expects object but got string',
    component: "Chips",
    statementId: "woTypeChips",
    path: "/rules",
    hint: "Signature: Chips(name, type, items, rules, defaultValue)"
  };
  assert.deepEqual(H.formatOpenUiProblem(diagnostic), {
    problem: 'Field "rules" expects object but got string',
    fix: "Signature: Chips(name, type, items, rules, defaultValue)"
  });
  assert.deepEqual(
    H.formatOpenUiProblem({
      ...diagnostic,
      code: "missing-required",
      message: 'missing required field "/rows/0/rightVariant" — signature: EntityList(rows, size, header, footer)',
      hint: undefined
    }),
    {
      problem: 'Missing required field "rows[0].rightVariant"',
      fix: "Signature: EntityList(rows, size, header, footer)"
    }
  );
  const unknown = H.formatOpenUiProblem({
    ...diagnostic,
    code: "unknown-component",
    message: 'Unknown component "DeliveryMap" - not found in catalog or builtins. Available components: Stack, TextContent',
    component: "DeliveryMap",
    path: "",
    hint: "Available components: Stack, TextContent"
  });
  assert.equal(
    unknown.problem,
    'Unknown component "DeliveryMap" - not found in catalog or builtins. Available components: Stack, TextContent'
  );
  assert.equal(unknown.fix, undefined);
  const raw = H.formatOpenUiErrorDetails([diagnostic]);
  assert.match(raw, /field "\/rules" expects object but got string/);
  assert.match(raw, /Signature: Chips/);
});

test("OpenUI evaluates state bindings before rendering", async () => {
  const app = openUiTestApp(openUiTestPack());
  const registry = new H.OpenUiPackRegistry(app, () => "Janus/openui/packs");
  const result = await H.renderOpenUi('$label = "Hello"\nroot = Stack([TextContent($label)])', registry, {});
  assert.deepEqual(result.errors, []);
  assert.match(result.markup, /<p class="test-text">Hello<\/p>/);
});

test("OpenUI runtime stores state and runs local actions", async () => {
  const opened = [];
  const diagnostics = [];
  const handle = H.createOpenUiRuntime({
    defaults: { "$count": 0 },
    openUrl: url => opened.push(url),
    confirmExternal: () => true,
    onDiagnostic: diagnostic => diagnostics.push(diagnostic)
  });
  const { openui } = handle;
  assert.equal(openui.version, 1);
  assert.equal(openui.getState("count"), 0);
  openui.setState("count", 2);
  assert.equal(openui.getState("$count"), 2);
  const field = openui.getStateField("count", 0);
  assert.equal(field.isReactive, true);
  assert.equal(field.value, 2);
  field.setValue(3);
  assert.equal(openui.getState("count"), 3);
  openui.resetState("count");
  assert.equal(openui.getState("count"), 0);
  await openui.run({ steps: [{ type: "set", target: "$count", valueAST: { k: "Num", v: 5 } }] });
  assert.equal(openui.getState("count"), 5);
  await openui.run({
    steps: [{
      type: "set",
      target: "$count",
      valueAST: {
        k: "BinOp",
        op: "+",
        left: { k: "StateRef", n: "$count" },
        right: { k: "Num", v: 1 }
      }
    }]
  });
  assert.equal(openui.getState("count"), 6);
  await openui.run({ steps: [{ type: "reset", targets: ["$count"] }] });
  assert.equal(openui.getState("count"), 0);
  await openui.run({ steps: [{ type: "open_url", url: "javascript:alert(1)" }] });
  assert.equal(opened.length, 0);
  assert.ok(diagnostics.some(item => item.code === "unsupported-url"));
  await openui.run({ steps: [{ type: "open_url", url: "  https://example.com/docs  " }] });
  assert.deepEqual(opened, ["https://example.com/docs"]);
  await openui.run({ steps: [{ type: "continue_conversation", message: "hi" }] });
  assert.ok(diagnostics.some(item => item.code === "unsupported-action"));

  const blocked = [];
  const guarded = H.createOpenUiRuntime({
    openUrl: url => blocked.push(url),
    confirmExternal: async () => false
  });
  await guarded.openui.run({ steps: [{ type: "open_url", url: "https://example.com/blocked" }] });
  assert.deepEqual(blocked, []);
  const policy = await H.openExternalUrl("data:text/html,hi", {
    openUrl: url => blocked.push(url)
  });
  assert.equal(policy, false);
  assert.equal(
    await H.openExternalUrl("file:///C:/secret.txt", { openUrl: url => blocked.push(url) }),
    false
  );
  assert.equal(
    await H.openExternalUrl("relative/page.md", { openUrl: url => blocked.push(url) }),
    false
  );
  assert.equal(
    await H.openExternalUrl("https://example.com/no-confirm", { openUrl: url => blocked.push(url) }),
    false
  );
  assert.equal(
    await H.openExternalUrl("https://example.com/ok", {
      openUrl: url => blocked.push(url),
      confirmExternal: () => true
    }),
    true
  );
  assert.deepEqual(blocked, ["https://example.com/ok"]);
  guarded.dispose();
  handle.dispose();
});

test("OpenUI runtime stores form fields and validates them", () => {
  const handle = H.createOpenUiRuntime({ defaults: { "$count": 0 } });
  const { openui } = handle;
  let changes = 0;
  const unsubscribe = handle.subscribe(() => { changes += 1; });

  openui.beginForm("check");
  assert.equal(openui.getFormName(), "check");
  assert.ok(openui.formValidation);
  openui.setDefaultValue({
    formName: "check",
    componentType: "Input",
    name: "notes",
    existingValue: undefined,
    defaultValue: "hello"
  });
  assert.equal(openui.getFieldValue("check", "notes"), "hello");
  openui.setDefaultValue({
    formName: "check",
    componentType: "Input",
    name: "notes",
    existingValue: "hello",
    defaultValue: "ignored"
  });
  assert.equal(openui.getFieldValue("check", "notes"), "hello");
  openui.setFieldValue("check", "Input", "notes", "typed");
  openui.setDefaultValue({
    formName: "check",
    componentType: "Input",
    name: "notes",
    existingValue: undefined,
    defaultValue: "must not replace typed input"
  });
  assert.equal(openui.getFieldValue("check", "notes"), "typed");

  const validation = openui.formValidation;
  validation.registerField("notes", { required: true, minLength: 3 }, () => openui.getFieldValue("check", "notes"));
  assert.equal(validation.validateForm(), true);
  assert.equal(validation.getFieldError("notes"), undefined);

  openui.setFieldValue("check", "Input", "notes", "");
  assert.equal(validation.validateForm(), false);
  assert.equal(validation.getFieldError("notes"), "This field is required");

  assert.equal(validation.validateField("notes", "ok", { minLength: 3 }), false);
  assert.equal(validation.getFieldError("notes"), "Must be at least 3 characters");

  openui.setFieldValue("check", "Input", "notes", "okay");
  assert.equal(validation.validateForm(), true);
  validation.clearFieldError("notes");
  assert.equal(validation.getFieldError("notes"), undefined);
  assert.ok(changes > 0);

  openui.setFieldValue("check", "Input", "notes", "okay");
  const settled = changes;
  openui.setFieldValue("check", "Input", "notes", "okay");
  assert.equal(changes, settled);

  openui.beginForm("other");
  openui.setFieldValue(undefined, "Input", "notes", "other value");
  assert.equal(openui.getFieldValue("other", "notes"), "other value");
  assert.equal(openui.getFieldValue("check", "notes"), "okay");
  openui.endForm();
  assert.equal(openui.getFormName(), "check");
  openui.endForm();
  assert.equal(openui.getFormName(), undefined);
  assert.equal(openui.formValidation, null);
  unsubscribe();
  handle.dispose();
});

test("OpenUI form scopes reach child mounts and block contract actions", async () => {
  const diagnostics = [];
  const handle = H.createOpenUiRuntime({
    defaults: { "$count": 0 },
    onDiagnostic: diagnostic => diagnostics.push(diagnostic)
  });
  const { openui } = handle;
  assert.equal(openui.getFormName(), undefined);
  openui.beginForm("check");
  const validation = openui.formValidation;
  validation.registerField("notes", { required: true }, () => openui.getFieldValue("check", "notes"));
  openui.setFieldValue("check", "Input", "notes", "");
  await openui.run({ steps: [{ type: "set", target: "$count", valueAST: { k: "Num", v: 1 } }] }, { formName: "check" });
  assert.equal(openui.getState("count"), 1);
  await openui.run({ steps: [{ type: "continue_conversation", message: "hi" }] }, { formName: "check" });
  assert.equal(validation.getFieldError("notes"), "This field is required");
  assert.equal(diagnostics.filter(item => item.code === "unsupported-action").length, 0);

  openui.setFieldValue("check", "Input", "notes", "typed");
  validation.registerField("notes", { required: true }, () => openui.getFieldValue("check", "notes"));
  validation.validateForm();
  assert.equal(validation.getFieldError("notes"), undefined);
  validation.unregisterField("notes");
  assert.equal(validation.getFieldError("notes"), undefined);
  openui.endForm();

  await openui.run({ steps: [{ type: "continue_conversation", message: "hi" }] });
  assert.ok(diagnostics.some(item => item.code === "missing-form"));
  handle.dispose();
});

test("OpenUI icon lookup falls back by category", () => {
  assert.deepEqual(H.iconLookupNames("circle-check", "status"), ["circle-check", "circle-dot"]);
  assert.deepEqual(H.iconLookupNames("NotAnIcon", "finance"), ["NotAnIcon", "not-an-icon", "dollar-sign"]);
  assert.deepEqual(H.iconLookupNames("", "people"), ["users"]);
  assert.equal(H.iconCategoryFallback("finance"), "dollar-sign");
  assert.equal(H.iconCategoryFallback("unknown"), "circle-dot");
});

test("OpenUI code highlighting resolves aliases and escapes unknown languages", () => {
  const prism = {
    languages: { javascript: { alias: ["js"] } },
    highlight: (code, _grammar, language) => `<span data-language="${language}">${code}</span>`,
    util: { encode: text => String(text).replace(/&/g, "&amp;").replace(/</g, "&lt;") }
  };
  assert.equal(H.highlightCode(prism, "const x", "js"), '<span data-language="js">const x</span>');
  assert.equal(H.highlightCode(prism, "x < y", "unknown"), "x &lt; y");
});

test("OpenUI host bridges hydrate markdown and resolve icons and assets", async () => {
  const renders = [];
  const opened = [];
  const icons = [];
  const host = H.createOpenUiHost({
    app: {
      vault: {
        adapter: { getResourcePath: path => `app://${path}` },
        getResourcePath: file => `app://${file.path}`
      },
      metadataCache: {
        getFirstLinkpathDest: (src, sourcePath) =>
          src === "assets/a.png" && sourcePath === "Note.md" ? { path: "Notes/assets/a.png" } : null
      },
      workspace: {
        openLinkText: (href, sourcePath, newLeaf) => {
          opened.push([href, sourcePath, newLeaf]);
          return Promise.resolve();
        }
      }
    },
    sourcePath: "Note.md",
    component: {},
    icon: (name, category) => {
      icons.push([name, category]);
      return `<svg data-icon="${name}"></svg>`;
    },
    highlight: (code, language) => `<mark data-language="${language}">${code}</mark>`,
    openExternal: url => {
      opened.push(["external", url]);
    },
    renderMarkdown: async (_app, text, element) => {
      renders.push(text);
      element.innerHTML = `<p>${text}</p>`;
    }
  });

  const placeholder = host.markdown.render("Hello **world**");
  assert.match(placeholder, /janus-openui-markdown/);
  assert.match(placeholder, /data-janus-markdown/);
  const id = /data-janus-markdown="([^"]+)"/.exec(placeholder)[1];
  const element = {
    attrs: { "data-janus-markdown": id },
    isConnected: true,
    innerHTML: "",
    getAttribute(name) { return this.attrs[name]; },
    hasAttribute(name) { return name in this.attrs; },
    removeAttribute(name) { delete this.attrs[name]; },
    replaceChildren() { this.innerHTML = ""; }
  };
  await host.markdown.hydrate({ querySelectorAll: () => [element] });
  assert.deepEqual(renders, ["Hello **world**"]);
  assert.equal(element.innerHTML, "<p>Hello **world**</p>");
  assert.equal(element.attrs["data-janus-markdown"], undefined);
  assert.equal(host.icon("star", "status"), '<svg data-icon="star"></svg>');
  assert.deepEqual(icons, [["star", "status"]]);
  assert.equal(host.highlight("const x", "js"), '<mark data-language="js">const x</mark>');
  const runtime = H.createOpenUiRuntime({ host });
  assert.equal(runtime.openui.icon("star", "status"), '<svg data-icon="star"></svg>');
  assert.deepEqual(icons[icons.length - 1], ["star", "status"]);
  assert.equal(runtime.openui.highlight("const x", "js"), '<mark data-language="js">const x</mark>');
  runtime.dispose();
  assert.equal(host.resolveAsset("vault/a.png"), "app://vault/a.png");
  assert.equal(host.resolveAsset("assets/a.png"), "app://Notes/assets/a.png");
  assert.equal(host.resolveAsset("https://example.com/a.png"), "https://example.com/a.png");

  const inline = host.markdown.renderInline("Hello *world*");
  assert.match(inline, /janus-openui-inline-markdown/);
  assert.match(inline, /data-janus-markdown-inline/);
  assert.match(inline, /Hello \*world\*/);

  let prevented = 0;
  const link = {
    getAttribute(name) { return name === "data-href" ? "Target note" : "#"; }
  };
  const handled = host.handleContentClick({
    target: { closest: selector => selector === "a.internal-link" ? link : null },
    preventDefault() { prevented += 1; },
    stopPropagation() {}
  });
  assert.equal(handled, true);
  assert.equal(prevented, 1);
  assert.deepEqual(opened, [["Target note", "Note.md", false]]);

  const externalLink = {
    getAttribute(name) { return name === "href" ? "https://example.com/page" : null; }
  };
  const externalHandled = host.handleContentClick({
    target: {
      closest: selector => selector.includes("a.external-link") ? externalLink : null
    },
    preventDefault() { prevented += 1; },
    stopPropagation() {}
  });
  assert.equal(externalHandled, true);
  assert.equal(prevented, 2);
  assert.deepEqual(opened[1], ["external", "https://example.com/page"]);

  const plainHost = H.createOpenUiHost({
    app: { vault: { adapter: { getResourcePath: path => path } } },
    sourcePath: "Note.md",
    component: {}
  });
  assert.equal(
    plainHost.handleContentClick({
      target: {
        closest: selector => selector.includes("a.external-link") ? externalLink : null
      },
      preventDefault() { prevented += 1; },
      stopPropagation() {}
    }),
    false
  );
  assert.equal(prevented, 2);
});

test("OpenUI state reuses the widget state store", () => {
  const { api } = makeApi();
  const state = api.createStateAccessor("instance");
  const key = name => `${H.OPENUI_STATE_PREFIX}${name}`;
  const handle = H.createOpenUiRuntime({ defaults: { "$count": 0 }, state });
  assert.equal(handle.openui.getState("count"), 0);
  handle.openui.setState("count", 5);
  handle.openui.setState("dynamic", 7);
  assert.equal(state.get(key("$count")), 5);
  assert.equal(state.get(key("$dynamic")), 7);
  handle.dispose();

  const next = H.createOpenUiRuntime({ defaults: { "$count": 0 }, state });
  assert.equal(next.openui.getState("count"), 5);
  assert.equal(next.openui.getState("dynamic"), 7);
  next.openui.resetState("count", "dynamic");
  assert.equal(state.get(key("$count")), 0);
  assert.equal(state.has(key("$dynamic")), false);
  next.dispose();

  const third = H.createOpenUiRuntime({ defaults: { "$count": 0 }, state });
  assert.equal(third.openui.getState("count"), 0);
  assert.equal(third.openui.getState("dynamic"), undefined);
  third.dispose();
});

test("OpenUI pinned pack loads, renders and advertises local actions", async () => {
  const registry = new H.OpenUiPackRegistry(openUiTestApp(pinnedPackFiles()), () => "Janus/openui/packs");
  const prompt = await H.openUiSystemPrompt(registry);
  assert.match(prompt, /Counter\(value: number\)/);
  assert.match(prompt, /@Set\(\$variable, value\)/);
  assert.match(prompt, /@Reset\(\$variable\)/);

  const result = await H.renderOpenUi(
    '$count = 0\n'
    + 'root = Stack([\n'
    + '  Counter($count),\n'
    + '  TextContent("**Hello**"),\n'
    + '  Callout("info", "Result", "plain description"),\n'
    + '  Button("Increment", @Set($count, $count + 1)),\n'
    + '  Button("Reset", @Reset($count), "secondary")\n'
    + '])',
    registry,
    {},
    {
      host: {
        markdown: {
          render: text => `<div class="janus-openui-markdown">${text}</div>`
        }
      }
    }
  );
  assert.deepEqual(result.errors, []);
  assert.match(result.markup, /data-count="0"/);
  assert.match(result.markup, /pinned-counter/);
  assert.match(result.markup, /pinned-button/);
  assert.match(result.markup, /pinned-callout/);
  assert.match(result.markup, /janus-openui-markdown/);
  assert.match(result.css, /\.pinned-stack/);
});

test("OpenUI skips broken packs and keeps healthy packs", async () => {
  const brokenManifest = JSON.stringify({
    apiVersion: 1,
    id: "broken-script",
    root: "Stack",
    components: {
      Stack: {
        signature: "Stack(children: any[])",
        props: {
          type: "object",
          properties: { children: { type: "array", items: {} } },
          required: ["children"],
          additionalProperties: false
        }
      }
    }
  });
  const registry = new H.OpenUiPackRegistry(openUiTestApp({
    ...openUiTestPack(),
    "Janus/openui/packs/broken-json/pack.json": "{",
    "Janus/openui/packs/broken-script/pack.json": brokenManifest,
    "Janus/openui/packs/broken-script/render.js": `throw new Error("boom");`,
    "Janus/openui/packs/conflict/pack.json": brokenManifest.replace('"broken-script"', '"conflict"')
  }), () => "Janus/openui/packs");

  const runtime = await registry.getRuntime();
  assert.ok(runtime);
  assert.equal(runtime.packs.length, 1);
  assert.equal(runtime.warnings.length, 3);
  assert.match(runtime.warnings.join("\n"), /broken-json/);
  assert.match(runtime.warnings.join("\n"), /broken-script/);
  assert.match(runtime.warnings.join("\n"), /conflict/);

  const result = await H.renderOpenUi('root = Stack([TextContent("Hello")])', registry, {});
  assert.deepEqual(result.errors, []);
  assert.match(result.markup, /Hello/);
});

test("OpenUI prompt is built from the installed packs", async () => {
  const registry = new H.OpenUiPackRegistry(openUiTestApp(openUiTestPack()), () => "Janus/openui/packs");
  const prompt = await H.openUiSystemPrompt(registry);
  assert.match(prompt, /Stack\(/);
  assert.match(prompt, /TextContent\(/);
  assert.match(prompt, /Button\(/);

  const empty = new H.OpenUiPackRegistry(openUiTestApp({}), () => "Janus/openui/packs");
  await assert.rejects(() => H.openUiSystemPrompt(empty), /component packs are not installed/i);
});

function openUiPromptPack() {
  const root = "Janus/openui/packs/prompt";
  return {
    [`${root}/pack.json`]: JSON.stringify({
      apiVersion: 1,
      id: "prompt",
      name: "Prompt pack",
      version: "1.0.0",
      source: "test@1.0.0",
      root: "Stack",
      defs: {
        Tone: { type: "string", enum: ["info", "danger"] }
      },
      componentGroups: [
        { name: "Layout", components: ["Stack", "Hidden"], notes: ["Use Stack for layout."] },
        { name: "Hidden only", components: ["Hidden"], notes: ["Should disappear."] }
      ],
      prompt: {
        preamble: "Pack preamble.",
        examples: ['root = Stack([Badge("Hi")])'],
        additionalRules: ["Pack rule."]
      },
      components: {
        Stack: {
          description: "A stack",
          signature: "Stack(children: (Badge | Hidden)[])",
          props: {
            type: "object",
            properties: {
              children: {
                type: "array",
                items: { anyOf: [{ $ref: "#/$defs/Badge" }, { $ref: "#/$defs/Hidden" }] }
              }
            },
            required: ["children"],
            additionalProperties: false
          }
        },
        Badge: {
          description: "A badge",
          signature: "Badge(text: string, tone?: Tone)",
          props: {
            type: "object",
            properties: {
              text: { type: "string" },
              tone: { $ref: "#/$defs/Tone" }
            },
            required: ["text"],
            additionalProperties: false
          }
        },
        Hidden: {
          description: "No renderer yet",
          signature: "Hidden()",
          props: { type: "object", properties: {}, required: [], additionalProperties: false }
        }
      }
    }),
    [`${root}/render.js`]: `
      janus.openui.register("Stack", (props, ctx) =>
        '<div class="prompt-stack">' + ctx.renderChildren(props.children) + '</div>');
      janus.openui.register("Badge", (props, ctx) =>
        '<span data-tone="' + ctx.escape(props.tone || "info") + '">' + ctx.escape(props.text) + '</span>');
    `
  };
}

function openUiActionPack() {
  const root = "Janus/openui/packs/action";
  return {
    [`${root}/pack.json`]: JSON.stringify({
      apiVersion: 1,
      id: "action",
      root: "Stack",
      defs: { ActionExpression: { type: "object" } },
      components: {
        Stack: {
          signature: "Stack(children: any[])",
          props: {
            type: "object",
            properties: { children: { type: "array", items: {} } },
            required: ["children"],
            additionalProperties: false
          }
        },
        Button: {
          signature: 'Button(label: string, action?: ActionExpression, variant?: "primary" | "secondary")',
          props: {
            type: "object",
            properties: {
              label: { type: "string" },
              action: { $ref: "#/$defs/ActionExpression" },
              variant: { type: "string", enum: ["primary", "secondary"] }
            },
            required: ["label"],
            additionalProperties: false
          }
        },
        Callout: {
          signature: "Callout(variant: string, title: string, description: string, visible?: $binding<boolean>)",
          props: {
            type: "object",
            properties: {
              variant: { type: "string" },
              title: { type: "string" },
              description: { type: "string" },
              visible: { type: "boolean" }
            },
            required: ["variant", "title", "description"],
            additionalProperties: false
          }
        }
      }
    }),
    [`${root}/render.js`]: `
      janus.openui.register("Stack", (props, ctx) =>
        '<div class="action-stack">' + ctx.renderChildren(props.children) + '</div>');
      janus.openui.register("Button", (props, ctx) =>
        '<button type="button">' + ctx.escape(props.label) + '</button>');
      janus.openui.register("Callout", (props, ctx) =>
        '<div>' + ctx.escape(props.title) + '</div>');
    `
  };
}

test("OpenUI prompt advertises local state and actions", async () => {
  const registry = new H.OpenUiPackRegistry(openUiTestApp(openUiActionPack()), () => "Janus/openui/packs");
  const prompt = await H.openUiSystemPrompt(registry);
  assert.match(prompt, /Button\(label: string, action\?: any, variant\?:/);
  assert.match(prompt, /Callout\(variant: string, title: string, description: string, visible\?: boolean\)/);
  assert.match(prompt, /Declare mutable state with `\$varName = defaultValue`/);
  assert.match(prompt, /@Set\(\$variable, value\)/);
  assert.match(prompt, /@Reset\(\$variable\)/);
  assert.match(prompt, /@OpenUrl\(url\)/);
  assert.match(prompt, /Form and FormControl, use rules/);
  assert.doesNotMatch(prompt, /ActionExpression/);
  assert.doesNotMatch(prompt, /@ToAssistant/);
});

test("OpenUI shared defs, pack prompt data and renderer filtering work together", async () => {
  const registry = new H.OpenUiPackRegistry(openUiTestApp(openUiPromptPack()), () => "Janus/openui/packs");
  const result = await H.renderOpenUi('root = Stack([Badge("Hi", "danger")])', registry, {});
  assert.deepEqual(result.errors, []);
  assert.match(result.markup, /<span data-tone="danger">Hi<\/span>/);

  const missing = await H.renderOpenUi("root = Stack([Hidden()])", registry, {});
  assert.deepEqual(missing.errors, []);
  assert.match(missing.markup, /has no native renderer yet/);

  const prompt = await H.openUiSystemPrompt(registry);
  assert.match(prompt, /Pack preamble\./);
  assert.match(prompt, /Pack rule\./);
  assert.match(prompt, /root = Stack\(\[Badge\("Hi"\)\]\)/);
  assert.match(prompt, /Badge\(text: string, tone\?: Tone\)/);
  assert.match(prompt, /Use Stack for layout\./);
  assert.doesNotMatch(prompt, /Hidden\(/);
  assert.doesNotMatch(prompt, /Hidden only/);
  assert.doesNotMatch(prompt, /Should disappear\./);
});

test("OpenUI pack manifests are validated and component names cannot collide", () => {
  assert.equal(H.openUiPacksPath("Janus"), "Janus/openui/packs");
  const manifest = H.validatePackManifest({
    apiVersion: 1,
    id: "test",
    root: "Stack",
    components: {
      Stack: { props: { type: "object", properties: {}, required: [], additionalProperties: false } }
    }
  });
  assert.equal(manifest.id, "test");
  assert.throws(
    () => H.validatePackManifest({ apiVersion: 1, id: "bad", root: "Stack", components: { Stack: { props: { type: "array" } } } }),
    /props must describe an object/
  );

  const extended = H.validatePackManifest({
    apiVersion: 1,
    id: "extended",
    root: "Stack",
    source: "upstream@1.0.0",
    defs: { Tone: { type: "string" } },
    componentGroups: [{ name: "Layout", components: ["Stack"], notes: ["Use Stack."] }],
    prompt: { preamble: "Hi", examples: ["root = Stack([])"], additionalRules: ["Rule"] },
    components: {
      Stack: { props: { type: "object", properties: {}, required: [], additionalProperties: false } }
    }
  });
  assert.equal(extended.source, "upstream@1.0.0");
  assert.deepEqual(extended.defs, { Tone: { type: "string" } });
  assert.deepEqual(extended.componentGroups, [{ name: "Layout", components: ["Stack"], notes: ["Use Stack."] }]);
  assert.deepEqual(extended.prompt, { preamble: "Hi", examples: ["root = Stack([])"], additionalRules: ["Rule"] });

  const pack = (id, name) => ({
    dir: id,
    manifest: H.validatePackManifest({
      apiVersion: 1,
      id,
      root: "Stack",
      components: {
        [name]: { props: { type: "object", properties: {}, required: [], additionalProperties: false } },
        Stack: { props: { type: "object", properties: {}, required: [], additionalProperties: false } }
      }
    })
  });
  assert.throws(() => H.buildLibrarySchema([pack("a", "Card"), pack("b", "Card")]), /already declared/);

  const withDefs = {
    dir: "defs",
    manifest: H.validatePackManifest({
      apiVersion: 1,
      id: "defs",
      root: "Stack",
      defs: { Tone: { type: "string" } },
      components: {
        Stack: { props: { type: "object", properties: {}, required: [], additionalProperties: false } },
        Badge: {
          props: {
            type: "object",
            properties: { tone: { $ref: "#/$defs/Tone" } },
            required: [],
            additionalProperties: false
          }
        }
      }
    })
  };
  assert.deepEqual(H.buildLibrarySchema([withDefs]).schema.$defs.Tone, { type: "string" });

  const conflictingDef = {
    dir: "other",
    manifest: H.validatePackManifest({
      apiVersion: 1,
      id: "other",
      defs: { Tone: { type: "number" } },
      components: {
        Badge: { props: { type: "object", properties: {}, required: [], additionalProperties: false } }
      }
    })
  };
  assert.throws(() => H.buildLibrarySchema([withDefs, conflictingDef]), /already declared/);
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

test("parseBlock ignores reserved and overlong config keys", () => {
  const overlong = "a".repeat(65);
  assert.deepEqual(
    H.parseBlock(`weather\n__proto__: bad\nconstructor: bad\n${overlong}: bad\nvalid: ok`),
    {
      mode: "widget",
      widget: "weather",
      config: { valid: "ok" }
    }
  );
});

test("parseBlock only detects content from its first line and reports prose as invalid", () => {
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

test("findSavableBlockAtLine finds inline and OpenUI blocks", () => {
  const openui = H.findSavableBlockAtLine('```janus\nroot = Stack([])\n@config\nsize: 2\n```\n', 1);
  assert.deepEqual(openui, { mode: "openui", content: "root = Stack([])", config: { size: 2 }, lineStart: 0 });
  assert.equal(H.findSavableBlockAtLine("```janus\n<b>x</b>\n```\n", 1).mode, "inline");
  assert.equal(H.findSavableBlockAtLine("```janus\nweekview\n```\n", 1), null);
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
  assert.deepEqual(result.nested, { a: 1 });
  assert.notEqual(result.nested, cache.frontmatter.nested);
  assert.deepEqual(result.tags, ["a", "b"]);

  result.tags.push("c");
  assert.deepEqual(cache.frontmatter.tags, ["a", "b"]);

  const reserved = H.toPlainFrontmatter({
    frontmatter: JSON.parse('{"tags":["a"],"__proto__":{"polluted":true}}')
  });
  assert.equal(Object.prototype.hasOwnProperty.call(reserved, "__proto__"), false);
});

test("normalizeSettings rejects unsafe and mistyped values", () => {
  const settings = H.normalizeSettings({
    vaultRoot: "../outside",
    confirmDelete: "false",
    hideVaultFolder: "true",
    maxWriteBytes: 20 * 1024 * 1024,
    writeFolders: 42
  });
  assert.equal(settings.vaultRoot, H.DEFAULT_VAULT_ROOT);
  assert.equal(settings.confirmDelete, H.DEFAULT_SETTINGS.confirmDelete);
  assert.equal(settings.hideVaultFolder, H.DEFAULT_SETTINGS.hideVaultFolder);
  assert.equal(settings.maxWriteBytes, 10485760);
  assert.equal(settings.writeFolders, H.DEFAULT_SETTINGS.writeFolders);
});

test("localIsoDate uses local date parts", () => {
  assert.equal(H.localIsoDate(new Date(2026, 10, 11, 23, 59)), "2026-11-11");
  assert.equal(H.localIsoDate(new Date(2026, 0, 2, 0, 1)), "2026-01-02");
});

test("parseDateValue and parseFileNameDate normalize dates", () => {
  assert.equal(H.parseDateValue("2026-11-11"), "2026-11-11");
  assert.equal(H.parseDateValue("11-11-2026"), "2026-11-11");
  assert.equal(H.parseDateValue("2026-11-11T10:00:00Z"), "2026-11-11");
  assert.equal(H.parseDateValue("2026-11-11 10:00"), "2026-11-11");
  assert.equal(H.parseDateValue("2026-13-99"), null);
  assert.equal(H.parseDateValue("2026-02-30"), null);
  assert.equal(H.parseDateValue("2026-11-11junk"), null);
  assert.equal(H.parseDateValue("nope"), null);
  assert.equal(H.parseDateValue(new Date(2026, 10, 11, 12)), "2026-11-11");
  assert.equal(H.parseFileNameDate("11-11-2026.md"), "2026-11-11");
  assert.equal(H.parseFileNameDate("31-02-2026.md"), null);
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
  const live = api.stateGet("collapsed", first);
  live.open = false;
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

test("JavaScript is off by default and only an explicit true turns it on", () => {
  assert.equal(H.DEFAULT_SETTINGS.enableJavaScript, false);
  assert.equal(H.normalizeSettings(null).enableJavaScript, false);
  assert.equal(H.normalizeSettings({ enableJavaScript: "true" }).enableJavaScript, false);
  assert.equal(H.normalizeSettings({ enableJavaScript: 1 }).enableJavaScript, false);
  assert.equal(H.normalizeSettings({ enableJavaScript: true }).enableJavaScript, true);
});

test("the pack registry never reads or runs pack code while JavaScript is off", async () => {
  const files = pinnedPackFiles();
  let reads = 0;
  const app = openUiTestApp(files);
  const read = app.vault.adapter.read;
  app.vault.adapter.read = async file => {
    reads += 1;
    return read(file);
  };
  let allowed = false;
  const registry = new H.OpenUiPackRegistry(app, () => "Janus/openui/packs", () => allowed);
  assert.equal(await registry.getRuntime(), null);
  assert.equal(reads, 0);

  allowed = true;
  registry.reset();
  assert.notEqual(await registry.getRuntime(), null);
  assert.ok(reads > 0);
});

test("OpenUI markdown re-labels fences that other plugins would execute", () => {
  const fenced = (lang, body = "x") => `\`\`\`${lang}\n${body}\n\`\`\``;
  for (const lang of ["janus", "dataviewjs", "dataview", "js-engine", "tasks", "JANUS"]) {
    assert.equal(H.neutralizeCodeFences(fenced(lang)), fenced("text"), lang);
  }
  assert.equal(H.neutralizeCodeFences("~~~janus @inline\n<script>1</script>\n~~~"), "~~~text\n<script>1</script>\n~~~");
  assert.equal(H.neutralizeCodeFences("   ```dataviewjs\nx\n   ```"), "   ```text\nx\n   ```");
  // Display-only languages, bare fences and attribute-style info strings stay as written.
  for (const lang of ["", "js", "TypeScript", "json", "python"]) {
    assert.equal(H.neutralizeCodeFences(fenced(lang)), fenced(lang), lang);
  }
  // Content that only looks like a fence is data, not a new block.
  const nested = "````md\n```janus\nx\n```\n````";
  assert.equal(H.neutralizeCodeFences(nested), nested);
  // Inline code with three backticks is not a fence.
  assert.equal(H.neutralizeCodeFences("```janus``` inline"), "```janus``` inline");
  // Text after a closed fence is still inspected.
  assert.equal(
    H.neutralizeCodeFences("```js\na\n```\n\n```janus\nb\n```"),
    "```js\na\n```\n\n```text\nb\n```"
  );
});

test("OpenUI asset bridge blocks script, file and traversal paths", () => {
  const host = H.createOpenUiHost({
    app: {
      vault: { adapter: { getResourcePath: path => `app://${path}` }, getResourcePath: file => `app://${file.path}` },
      metadataCache: { getFirstLinkpathDest: () => null }
    },
    sourcePath: "Notes/a.md",
    component: {}
  });
  assert.equal(host.resolveAsset("https://example.com/a.png"), "https://example.com/a.png");
  assert.equal(host.resolveAsset("data:image/png;base64,AAAA"), "data:image/png;base64,AAAA");
  for (const bad of ["javascript:alert(1)", "file:///etc/passwd", "app://local/x", "//evil/x.png", "data:text/html,<b>"]) {
    assert.equal(host.resolveAsset(bad), "", bad);
  }
  assert.equal(host.resolveAsset("../secret.png"), "");
  assert.equal(host.resolveAsset(".obsidian/plugins/x.png"), "");
  assert.equal(host.resolveAsset("assets/a.png"), "app://assets/a.png");
});

function fakeVaultApi(extra = {}) {
  const handlers = new Map();
  const calls = [];
  const api = {
    context: { sourcePath: "home.md", widget: "x", config: {} },
    vault: {
      query: async (folder, options) => {
        calls.push(["listNotes", folder, options]);
        const list = extra.notes ?? [
          { path: "p/b.md", name: "b", frontmatter: { status: "done", due: "2026-02-01", tags: ["work"] } },
          { path: "p/a.md", name: "a", frontmatter: { status: "todo", due: "2026-01-01", tags: "home work" } },
          { path: "p/c.md", name: "c", frontmatter: { status: "todo" } }
        ];
        return H.applyNoteQuery(list, options);
      },
      listFiles: () => [],
      append: async (target, text) => {
        calls.push(["append", target, text]);
        if (extra.appendError) throw new Error(extra.appendError);
        return { path: target, mtime: 1, created: false };
      }
    },
    frontmatter: { get: () => ({}), update: async () => ({}) },
    metadata: { tags: () => [], aliases: () => [], headings: () => [], links: () => [], backlinks: () => [] },
    dates: { today: () => "2026-12-07" },
    navigation: { open: async () => true },
    requestUrl: async () => ({ status: 200, headers: {}, text: "", json: null }),
    events: {
      on: (name, handler) => {
        handlers.set(name, handler);
        return () => handlers.delete(name);
      }
    }
  };
  return { api, calls, handlers };
}

function fakeMountRoot(markup) {
  const listeners = {};
  const button = {
    dataset: {},
    addEventListener(type, listener) { listeners[type] = listener; },
    removeEventListener(type) { delete listeners[type]; }
  };
  const container = { dataset: {}, querySelector: () => button };
  const body = {
    innerHTML: markup,
    ownerDocument: {
      createRange: () => ({
        selectNodeContents() {},
        createContextualFragment: value => ({ markup: value })
      })
    },
    replaceChildren(fragment) {
      if (typeof fragment?.markup === "string") this.innerHTML = fragment.markup;
    }
  };
  const root = {
    querySelector: selector => selector === "body" ? body : container,
    getRootNode: () => ({ activeElement: null }),
    addEventListener() {},
    removeEventListener() {}
  };
  return { root, body, listeners };
}

async function waitFor(check, label) {
  for (let i = 0; i < 100; i += 1) {
    if (check()) return;
    await new Promise(resolve => setTimeout(resolve, 10));
  }
  assert.fail(`timed out waiting for ${label}`);
}

test("OpenUI Query shows defaults first, then vault results, and refreshes on vault events", async () => {
  const registry = new H.OpenUiPackRegistry(openUiTestApp(pinnedPackFiles()), () => "Janus/openui/packs");
  const result = await H.renderOpenUi(
    'notes = Query("vault_notes", {folder: "p", where: {status: "todo"}, sortBy: "due"}, {rows: [], total: 0})\n'
    + 'root = Stack([Counter(notes.total)])',
    registry,
    {},
    {}
  );
  assert.deepEqual(result.errors, []);
  assert.match(result.markup, /data-count="0"/);

  const { api, calls, handlers } = fakeVaultApi();
  const { root, body } = fakeMountRoot(result.markup);
  const cleanup = result.mount(root, {}, api);
  await waitFor(() => /data-count="2"/.test(body.innerHTML), "query result");
  assert.equal(calls.filter(call => call[0] === "listNotes").length, 1);
  assert.equal(calls[0][1], "p");

  handlers.get("modify")({ path: "p/a.md" });
  await waitFor(() => calls.filter(call => call[0] === "listNotes").length === 2, "event refresh");
  cleanup();
  assert.equal(handlers.size, 0);
});

test("OpenUI Query reports tool errors and keeps defaults", async () => {
  const registry = new H.OpenUiPackRegistry(openUiTestApp(pinnedPackFiles()), () => "Janus/openui/packs");
  const errors = [];
  const result = await H.renderOpenUi(
    'notes = Query("vault_missing", {}, {rows: [], total: 0})\nroot = Stack([Counter(notes.total)])',
    registry,
    {},
    { onError: message => errors.push(message) }
  );
  const { api } = fakeVaultApi();
  const { root, body } = fakeMountRoot(result.markup);
  const cleanup = result.mount(root, {}, api);
  await waitFor(() => errors.length > 0, "tool error");
  assert.match(errors[0], /Unknown tool "vault_missing"/);
  assert.match(body.innerHTML, /data-count="0"/);
  cleanup();
});

test("OpenUI Mutation runs through the vault api and halts the plan on failure", async () => {
  const registry = new H.OpenUiPackRegistry(openUiTestApp(pinnedPackFiles()), () => "Janus/openui/packs");
  for (const failing of [false, true]) {
    const errors = [];
    const result = await H.renderOpenUi(
      '$done = 0\n'
      + 'log = Mutation("vault_append", {path: "Janus/data/log.md", text: "- x"})\n'
      + 'root = Stack([Counter($done), Button("Log", Action([@Run(log), @Set($done, 1)]))])',
      registry,
      {},
      { onError: message => errors.push(message) }
    );
    assert.deepEqual(result.errors, []);
    const { api, calls } = fakeVaultApi({ appendError: failing ? "WRITE_FOLDER_DENIED" : undefined });
    const { root, body, listeners } = fakeMountRoot(result.markup);
    const cleanup = result.mount(root, {}, api);
    listeners.click({ preventDefault() {} });
    if (failing) {
      await waitFor(() => errors.some(message => /WRITE_FOLDER_DENIED/.test(message)), "mutation error");
      assert.match(body.innerHTML, /data-count="0"/);
    } else {
      await waitFor(() => /data-count="1"/.test(body.innerHTML), "mutation then @Set");
    }
    assert.deepEqual(calls.filter(call => call[0] === "append"), [["append", "Janus/data/log.md", "- x"]]);
    cleanup();
  }
});

test("OpenUI config and context become variables that win over defaults", () => {
  const handle = H.createOpenUiRuntime({
    defaults: { "$limit": 10, "$folder": "Notes" },
    config: { limit: 5, "bad-key": "x", empty: null },
    context: { widget: "open-tasks", sourcePath: "home.md" }
  });
  const { openui } = handle;
  assert.equal(openui.getState("$limit"), 5);
  assert.equal(openui.getState("$folder"), "Notes");
  assert.equal(openui.getState("$widget"), "open-tasks");
  assert.equal(openui.getState("$sourcePath"), "home.md");
  handle.dispose();
});

test("block_set_config writes config and updates the variables", async () => {
  const written = [];
  const { api } = fakeVaultApi();
  api.block = { setConfig: async patch => { written.push(patch); return true; } };
  const seen = [];
  const provider = H.createVaultToolProvider(api, { onConfigSet: patch => seen.push(patch) });
  assert.deepEqual(await provider.callTool("block_set_config", { city: "Gent", n: 3 }), { updated: true });
  assert.deepEqual(written, [{ city: "Gent", n: 3 }]);
  assert.deepEqual(seen, [{ city: "Gent", n: 3 }]);
  await assert.rejects(provider.callTool("block_set_config", { bad: { a: 1 } }), /ARGS_INVALID/);
});

test("vault tools filter, sort and page notes", async () => {
  const { api } = fakeVaultApi();
  const provider = H.createVaultToolProvider(api);
  const todo = await provider.callTool("vault_notes", { where: { status: "todo" }, sortBy: "due", order: "desc" });
  assert.deepEqual(todo.rows.map(row => row.name), ["a", "c"]);
  assert.equal(todo.total, 2);
  const tagged = await provider.callTool("vault_notes", { tag: "#work", sortBy: "name", limit: 1, offset: 1 });
  assert.deepEqual(tagged.rows.map(row => row.name), ["b"]);
  assert.equal(tagged.total, 2);
  const slim = await provider.callTool("vault_notes", { fields: ["status"] });
  assert.deepEqual(Object.keys(slim.rows[0]).sort(), ["name", "path", "status"]);
  await assert.rejects(provider.callTool("vault_notes", { where: [] }), /where/);
  await assert.rejects(provider.callTool("vault_read", {}), /path/);
  await assert.rejects(provider.callTool("nope", {}), /Unknown tool/);
  await assert.rejects(
    provider.callTool("http_request", { url: "https://x.test", method: "POST" }),
    /GET and HEAD/
  );
});

test("note edits replace text, toggle tasks and insert under headings", () => {
  assert.equal(H.replaceText("a b a", "a", "x"), "x b a");
  assert.equal(H.replaceText("a b a", "a", "x", true), "x b x");
  assert.throws(() => H.replaceText("abc", "zzz", "x"), /NOT_FOUND/);
  assert.throws(() => H.replaceText("abc", "", "x"), /ARGS_INVALID/);

  const tasks = "# T\n- [ ] buy milk\n- [x] call mom\n1. [ ] numbered\ntext [ ] not a task";
  assert.equal(H.toggleTask(tasks, { text: "milk" }).split("\n")[1], "- [x] buy milk");
  assert.equal(H.toggleTask(tasks, { text: "mom" }).split("\n")[2], "- [ ] call mom");
  assert.equal(H.toggleTask(tasks, { text: "mom", done: true }).split("\n")[2], "- [x] call mom");
  assert.equal(H.toggleTask(tasks, { line: 4 }).split("\n")[3], "1. [x] numbered");
  assert.throws(() => H.toggleTask(tasks, { line: 5 }), /NOT_FOUND/);
  assert.throws(() => H.toggleTask(tasks, { text: "m" }), /AMBIGUOUS/);
  assert.throws(() => H.toggleTask(tasks, { text: "nothing" }), /NOT_FOUND/);
  assert.throws(() => H.toggleTask(tasks, {}), /ARGS_INVALID/);

  const note = "# Log\n\n```\n## Today\n```\n## Today\n- one\n\n## Later\n- x\n";
  assert.equal(
    H.insertUnderHeading(note, "Today", "- two"),
    "# Log\n\n```\n## Today\n```\n## Today\n- one\n- two\n\n## Later\n- x\n"
  );
  assert.equal(H.insertUnderHeading("## A\n", "A", "- n"), "## A\n- n\n");
  assert.equal(H.insertUnderHeading("## A\nx\n### Sub\ny", "## A", "z"), "## A\nx\n### Sub\ny\nz");
  assert.throws(() => H.insertUnderHeading(note, "Missing", "x"), /NOT_FOUND/);
});

test("vault edit tools run through vault.process", async () => {
  const { api } = fakeVaultApi();
  let content = "- [ ] a\n## Log\n";
  api.vault.process = async (target, callback) => {
    content = callback(content);
    return { path: target, mtime: 1, created: false };
  };
  const provider = H.createVaultToolProvider(api);
  await provider.callTool("vault_toggle_task", { path: "n.md", text: "a" });
  await provider.callTool("vault_insert_under_heading", { path: "n.md", heading: "Log", text: "- done" });
  await provider.callTool("vault_replace", { path: "n.md", find: "done", replace: "ok" });
  assert.equal(content, "- [x] a\n## Log\n- ok\n");
  await assert.rejects(provider.callTool("vault_replace", { path: "n.md", find: "gone" }), /NOT_FOUND/);
});

const promptOptions = {
  vaultRoot: "Janus",
  writeFolders: "Janus/data, journal",
  writeExtensions: "md,json",
  readExtensions: "md,json,css",
  maxWriteBytes: 1000,
  confirmDelete: true,
  javaScriptEnabled: true,
  inlineEnabled: true,
  allowLocalAssets: true,
  widgets: [{ id: "weekview", title: "Week view", description: "" }]
};

test("widget prompt embeds the typings and the live vault facts", () => {
  const prompt = H.buildWidgetPrompt(promptOptions);
  assert.match(prompt, /query: \(folder\?: string, options\?: NoteQueryOptions\)/);
  assert.match(prompt, /live: \(fn: \(\) => unknown/);
  assert.match(prompt, /requestUrl:/);
  assert.match(prompt, /Janus\/data, journal/);
  assert.match(prompt, /at most 1000 bytes/);
  assert.match(prompt, /JavaScript is enabled/);
  assert.match(prompt, /weekview/);
  assert.doesNotMatch(prompt, /Use with JSDoc in a plain JavaScript widget/);
  // Fences balance, so no section swallows the next one.
  assert.equal(prompt.split("\n").filter(line => /^`{3,}/.test(line)).length % 2, 0);

  const off = H.buildWidgetPrompt({ ...promptOptions, javaScriptEnabled: false, inlineEnabled: false, widgets: [], vaultRoot: "Apps" });
  assert.match(off, /JavaScript is currently DISABLED/);
  assert.match(off, /Inline blocks are DISABLED/);
  assert.match(off, /No widgets are installed/);
  assert.match(off, /Apps\/widgets\/<id>\//);
});

test("widget prompt only mentions janus methods that exist in the typings", () => {
  const prompt = H.buildWidgetPrompt(promptOptions);
  const typingsStart = prompt.indexOf("```ts");
  const typingsEnd = prompt.indexOf("\n```", typingsStart + 5);
  const typings = prompt.slice(typingsStart, typingsEnd);
  const prose = prompt.slice(0, typingsStart) + prompt.slice(typingsEnd);
  const notReal = new Set(["menu", "modal", "toast"]); // named only to say they do not exist
  const missing = [];
  for (const match of prose.matchAll(/janus\.((?:\w+\.)*\w+)/g)) {
    const last = match[1].split(".").pop();
    if (notReal.has(last)) continue;
    if (!new RegExp(`\\b${last}\\b\\??:`).test(typings) && !new RegExp(`\\b${last}\\b`).test(typings)) {
      missing.push(match[0]);
    }
  }
  assert.deepEqual([...new Set(missing)], []);
});

test("OpenUI prompt advertises vault tools and @Run", async () => {
  const registry = new H.OpenUiPackRegistry(openUiTestApp(pinnedPackFiles()), () => "Janus/openui/packs");
  const prompt = await H.openUiSystemPrompt(registry);
  assert.match(prompt, /vault_notes/);
  assert.match(prompt, /vault_append/);
  assert.match(prompt, /@Run/);
});

test("write access defaults to the Janus data folder, following a custom root", () => {
  assert.equal(H.DEFAULT_SETTINGS.writeFolders, "Janus/data");
  assert.equal(H.normalizeSettings(null).writeFolders, "Janus/data");
  assert.equal(H.normalizeSettings({ vaultRoot: "Apps" }).writeFolders, "Apps/data");
  // An explicit empty value is still honoured as "whole vault".
  assert.equal(H.normalizeSettings({ writeFolders: "" }).writeFolders, "");
});

test("scoped timers stop intervals, timeouts, frames and observers on cleanup", async () => {
  const frameHost = {
    setTimeout, clearTimeout, setInterval, clearInterval,
    requestAnimationFrame: callback => setTimeout(() => callback(0), 1),
    cancelAnimationFrame: id => clearTimeout(id),
    ResizeObserver: class { constructor() { this.connected = true; } disconnect() { this.connected = false; } }
  };
  const timers = H.createScopedTimers(frameHost);
  const g = timers.globals;
  let ticks = 0;
  let late = 0;
  let frames = 0;
  g.setInterval(() => { ticks += 1; }, 5);
  g.setTimeout(() => { late += 1; }, 300);
  g.requestAnimationFrame(() => { frames += 1; });
  const doneTimeout = new Promise(resolve => g.setTimeout(resolve, 1));
  const observer = new g.ResizeObserver(() => {});
  const cleared = g.setTimeout(() => { late += 100; }, 10);
  g.clearTimeout(cleared);
  await doneTimeout;
  await new Promise(resolve => setTimeout(resolve, 20));
  assert.ok(ticks > 0 && frames === 1);

  timers.cleanup();
  const seen = ticks;
  await new Promise(resolve => setTimeout(resolve, 60));
  assert.equal(ticks, seen, "interval must stop after cleanup");
  assert.equal(late, 0, "pending timeout must not fire after cleanup");
  assert.equal(observer.connected, false, "observer must be disconnected");
});

test("auditWidget lists what a script does", () => {
  const audit = H.auditWidget([{ name: "script.js", text: `
    const notes = await janus.vault.listNotes();
    await janus.vault.write("a.md", "x");
    await fetch("https://api.example.com/data");
    for (const n of notes) await janus.vault.delete(n.path);
  ` }]);
  assert.deepEqual(audit.capabilities, ["network", "vaultDelete", "vaultRead", "vaultWrite"]);
  assert.deepEqual(audit.hosts, ["api.example.com"]);
  assert.equal(audit.risk, "high");
  assert.ok(audit.findings.some(f => /loop/.test(f.message)));
});

test("auditWidget flags raw fs, eval and runtime api access", () => {
  const audit = H.auditWidget([{ name: "script.js", text: `
    const fs = require("fs");
    eval("1");
    const m = "delete"; janus.vault[m]("x");
  ` }]);
  assert.ok(audit.capabilities.includes("filesystem"));
  assert.equal(audit.risk, "high");
  assert.ok(audit.findings.some(f => /eval/.test(f.message)));
  assert.ok(audit.findings.some(f => /runtime/.test(f.message)));
});

test("auditWidget reads OpenUI tool names and stays low for read-only code", () => {
  const ui = H.auditWidget([{ name: "index.openui", text: 'notes = Query("vault_notes", {})\nrm = Mutation("vault_delete", {path: "a.md"})' }]);
  assert.deepEqual(ui.capabilities, ["vaultDelete", "vaultRead"]);
  const calm = H.auditWidget([{ name: "script.js", text: "const x = await janus.vault.listNotes();" }]);
  assert.equal(calm.risk, "low");
});

test("widgetFingerprint changes with the code and approvals normalize", async () => {
  const a = await H.widgetFingerprint([{ name: "script.js", text: "a" }]);
  const b = await H.widgetFingerprint([{ name: "script.js", text: "b" }]);
  assert.notEqual(a, b);
  assert.equal(a, await H.widgetFingerprint([{ name: "script.js", text: "a" }]));
  const s = H.normalizeSettings({ widgetApprovals: { ok: "x", bad: 3, __proto__: "y" } });
  assert.deepEqual(s.widgetApprovals, { ok: "x" });
  assert.equal(H.normalizeSettings(null).requireWidgetApproval, true);
});
