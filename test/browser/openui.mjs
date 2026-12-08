// OpenUI local-interaction check against the pinned fixture pack. This exercises the
// real renderer, pack loader, runtime state, @Set/@Reset, forms and Markdown host
// bridge in headless Chromium. It is separate from the widget lifecycle matrix.
import { chromium } from "playwright";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "./build.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const fixtureDir = path.join(here, "..", "fixtures", "openui", "pinned");
const readFixture = name => fs.readFileSync(path.join(fixtureDir, name), "utf8");
const bundle = await build();

const files = {
  "Janus/openui/packs/pinned/pack.json": readFixture("pack.json"),
  "Janus/openui/packs/pinned/render.js": readFixture("render.js"),
  "Janus/openui/packs/pinned/style.css": readFixture("style.css")
};

const program = [
  '@openui',
  '$count = 0',
  '$saved = "not saved"',
  '$noise = 0',
  'notes = Query("vault_notes", {folder: "Projects", where: {status: "todo"}}, {rows: [], total: 0})',
  'root = Stack([',
  '  Counter($count),',
  '  Button("Increment", @Set($count, $count + 1)),',
  '  Button("Reset", @Reset($count), "secondary"),',
  '  Button("Noise", @Set($noise, $noise + 1), "secondary"),',
  '  Form("demo", [',
  '    FormControl("Email", "email", { required: true, minLength: 3 }, "")',
  '  ], [',
  '    Button("Save", @Set($saved, "saved"), "primary")',
  '  ]),',
  '  TextContent("**Bold** text"),',
  '  TextContent("Todo notes: " + notes.total),',
  '  CodeBlock("js", "const answer = 42;"),',
  '  Callout("info", "Result", $saved),',
  '  Image("verify", "assets/verify.svg")',
  '])'
].join("\n");

const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined });
const page = await browser.newPage({ viewport: { width: 900, height: 800 } });
const errors = [];
page.on("pageerror", error => errors.push(error.message));
page.on("console", message => {
  // The fixture image resolves to a fake host, so ignore its network failure.
  if (message.type() === "error" && !message.text().startsWith("Failed to load resource")) {
    errors.push(message.text());
  }
});

await page.setContent(fs.readFileSync(path.join(here, "page.html"), "utf8"));
await page.addScriptTag({ content: fs.readFileSync(bundle, "utf8") });
await page.evaluate(({ files, program }) => {
  const mkEl = (tag, options) => {
    options = typeof options === "string" ? { cls: options } : (options || {});
    const element = document.createElement(tag);
    if (options.cls) element.className = Array.isArray(options.cls) ? options.cls.join(" ") : options.cls;
    if (options.text) element.textContent = options.text;
    if (options.attr) for (const [key, value] of Object.entries(options.attr)) element.setAttribute(key, value);
    return element;
  };
  Object.assign(HTMLElement.prototype, {
    createEl(tag, options) { const element = mkEl(tag, options); this.append(element); return element; },
    createDiv(options) { return this.createEl("div", options); },
    createSpan(options) { return this.createEl("span", options); },
    setText(text) { this.textContent = text; },
    empty() { this.replaceChildren(); },
    setCssProps(props) { for (const [name, value] of Object.entries(props)) this.style.setProperty(name, value); },
    addClass(name) { this.classList.add(name); },
    removeClass(name) { this.classList.remove(name); }
  });

  const adapter = {
    async list(dir) {
      const folders = new Set();
      const entries = [];
      for (const file of Object.keys(files)) {
        if (!file.startsWith(`${dir}/`)) continue;
        const rest = file.slice(dir.length + 1);
        if (rest.includes("/")) folders.add(`${dir}/${rest.split("/")[0]}`);
        else entries.push(file);
      }
      return { files: entries, folders: [...folders] };
    },
    async exists(file) { return file in files; },
    async read(file) { return files[file]; },
    async getResourcePath(file) { return `https://cdn.test/${file}`; }
  };
  const vault = {
    adapter,
    on() { return {}; },
    offref() {},
    getAbstractFileByPath() { return null; },
    getFiles() { return []; },
    getMarkdownFiles() {
      return [
        { path: "Projects/a.md", name: "a.md", basename: "a", extension: "md", parent: { path: "Projects" } },
        { path: "Projects/b.md", name: "b.md", basename: "b", extension: "md", parent: { path: "Projects" } },
        { path: "Other/c.md", name: "c.md", basename: "c", extension: "md", parent: { path: "Other" } }
      ];
    },
    async cachedRead() { return ""; },
    getResourcePath(file) { return `https://cdn.test/${file.path}`; }
  };
  const app = {
    vault,
    metadataCache: {
      on() { return {}; },
      offref() {},
      getFileCache(file) {
        if (file?.path === "Projects/a.md") return { frontmatter: { status: "todo" } };
        if (file?.path === "Projects/b.md") return { frontmatter: { status: "done" } };
        return null;
      },
      getFirstLinkpathDest(src, source) {
        return src === "assets/verify.svg" && source === "note.md"
          ? { path: "Janus/assets/verify.svg" }
          : null;
      }
    },
    workspace: { getActiveViewOfType() { return null; } }
  };
  const plugin = new JanusBundle.default(app, {});
  window.__mountOpenUi = async () => {
    await plugin.onload();
    const element = document.createElement("div");
    element.className = "block-language-janus";
    document.getElementById("slot").append(element);
    const ctx = {
      sourcePath: "note.md",
      children: [],
      getSectionInfo: () => ({ lineStart: 1, lineEnd: 2, text: program }),
      addChild(child) { this.children.push(child); }
    };
    element.__ctx = ctx;
    window.__processor(program, element, ctx);
    return element;
  };
}, { files, program });

await page.evaluate(() => window.__mountOpenUi());
try {
  await page.waitForSelector(".pinned-counter", { timeout: 5000 });
} catch (error) {
  console.log("pageErrors", errors);
  console.log("slot", await page.evaluate(() => document.getElementById("slot").innerHTML.slice(0, 1200)));
  console.log("processor", await page.evaluate(() => typeof window.__processor));
  throw error;
}
await page.waitForTimeout(100);

const assert = (condition, message) => {
  if (!condition) throw new Error(message);
};

const counter = () => page.locator(".pinned-counter").textContent();
const callout = () => page.locator(".pinned-callout-text").textContent();
const click = async name =>
  page.locator("button.pinned-button").filter({ hasText: new RegExp(`^${name}$`) }).click();

assert((await counter()) === "0", "counter should start at 0");
const shadowText = (selector, text) => page.waitForFunction(
  ({ selector, text }) => document.querySelector(".janus-widget")?.shadowRoot?.querySelector(selector)?.textContent === text,
  { selector, text }
);

await click("Increment");
await shadowText(".pinned-counter", "1");
await click("Increment");
await shadowText(".pinned-counter", "2");
await click("Reset");
await shadowText(".pinned-counter", "0");

assert((await callout()) === "not saved", "callout should show the initial state");
await click("Save");
await page.waitForSelector(".pinned-error");
assert(
  (await page.locator(".pinned-error").textContent()).includes("required"),
  "empty required field should report an error"
);
assert((await callout()) === "not saved", "invalid form must not run the action");

await page.locator(".pinned-input").fill("abc");
await page.waitForSelector(".pinned-error", { state: "detached", timeout: 3000 });

// The validation re-render replaces the shadow body, so focus and the caret must survive.
const focus = await page.evaluate(() => {
  const host = document.querySelector(".janus-widget");
  const input = host?.shadowRoot?.querySelector(".pinned-input");
  return {
    active: host?.shadowRoot?.activeElement === input,
    start: input?.selectionStart,
    end: input?.selectionEnd,
    value: input?.value
  };
});
assert(focus.active, "input should keep focus after the validation re-render");
assert(focus.value === "abc" && focus.start === 3 && focus.end === 3, "caret should survive the re-render");

await click("Save");
await shadowText(".pinned-callout-text", "saved");
assert((await callout()) === "saved", "valid form should run @Set");

// A state change that does not alter the markup must not replace the DOM (no flicker);
// one that does alter it must.
await page.evaluate(() => {
  document.querySelector(".janus-widget").shadowRoot.querySelector(".pinned-image").dataset.marker = "kept";
});
await click("Noise");
await page.waitForTimeout(250);
const afterNoise = await page.evaluate(
  () => document.querySelector(".janus-widget").shadowRoot.querySelector(".pinned-image")?.dataset.marker
);
assert(afterNoise === "kept", "an unrelated state change must not replace the rendered DOM");
await click("Increment");
await shadowText(".pinned-counter", "1");
const afterChange = await page.evaluate(
  () => document.querySelector(".janus-widget").shadowRoot.querySelector(".pinned-image")?.dataset.marker
);
assert(afterChange === undefined, "a visible change must still re-render");

// Query(...) reads the vault through the widget API: only Projects/a.md is "todo".
await page.waitForFunction(
  () => document.querySelector(".janus-widget")?.shadowRoot?.textContent.includes("Todo notes: 1"),
  null,
  { timeout: 3000 }
);

const markdown = await page.evaluate(() => {
  const host = document.querySelector(".janus-widget");
  const wrapper = host?.shadowRoot?.querySelector(".janus-openui-markdown");
  return {
    wrapper: Boolean(wrapper),
    hydrated: !wrapper?.hasAttribute("data-janus-markdown"),
    text: wrapper?.textContent ?? ""
  };
});
assert(markdown.wrapper && markdown.hydrated, "block Markdown should hydrate in the host wrapper");
assert(markdown.text.includes("**Bold**"), "the fixture Markdown renderer should receive the source text");

const image = await page.evaluate(() => document.querySelector(".janus-widget")?.shadowRoot?.querySelector(".pinned-image")?.getAttribute("src"));
assert(image === "https://cdn.test/Janus/assets/verify.svg", "note-relative assets should resolve through the host bridge");

const code = await page.evaluate(() => {
  const root = document.querySelector(".janus-widget")?.shadowRoot;
  const token = root?.querySelector(".pinned-code .token.keyword");
  return {
    token: Boolean(token),
    text: token?.textContent ?? "",
    color: token ? getComputedStyle(token).color : ""
  };
});
assert(code.token, "CodeBlock should receive highlighted HTML");
assert(code.text.includes("const answer"), "the highlighted token should contain the source code");
assert(code.color === "rgb(255, 0, 0)", "token CSS should use the Obsidian code variable");

await page.addStyleTag({ path: path.join(here, "../../styles.css") });
await page.evaluate(() => {
  const probe = document.createElement("div");
  probe.id = "print-probe";
  probe.className = "janus-no-print";
  document.body.append(probe);
});
await page.emulateMedia({ media: "print" });
assert(
  await page.evaluate(() => getComputedStyle(document.getElementById("print-probe")).display === "none"),
  "print-safe controls should be hidden in print"
);
await page.emulateMedia({ media: "screen" });
assert(
  await page.evaluate(() => getComputedStyle(document.getElementById("print-probe")).display !== "none"),
  "print-safe controls should be visible on screen"
);

if (errors.length) throw new Error(`browser errors: ${errors.join(" | ")}`);
console.log("OpenUI local interaction checks passed.");
await browser.close();
