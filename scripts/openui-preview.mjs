// Render an OpenUI program to a PNG with the real Janus runtime and a pack, in headless Chromium.
// Used by the Janus catalogue to take screenshots of OpenUI widgets.
//
//   node scripts/openui-preview.mjs --program index.openui --pack <dir with pack.json, render.js, style.css>
//        --out shot.png [--theme-css theme.css] [--config "key: value\nkey2: 3"] [--width 760] [--wait 600]
//
// The vault is empty: Query tools return the fallback value written in the program.
import { chromium } from "playwright";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "../test/browser/build.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const get = flag => {
  const index = args.indexOf(flag);
  return index >= 0 ? args[index + 1] : undefined;
};
const need = flag => {
  const value = get(flag);
  if (!value) {
    console.error(`Missing ${flag}. See the header of scripts/openui-preview.mjs.`);
    process.exit(2);
  }
  return value;
};

const programFile = need("--program");
const packDir = need("--pack");
const out = path.resolve(need("--out"));
const themeCss = get("--theme-css") ? fs.readFileSync(get("--theme-css"), "utf8") : "";
const config = (get("--config") ?? "").replace(/\\n/g, "\n").trim();
const width = Number(get("--width") ?? 760);
const wait = Number(get("--wait") ?? 600);

for (const name of ["pack.json", "render.js"]) {
  if (!fs.existsSync(path.join(packDir, name))) {
    console.error(`The pack folder ${packDir} has no ${name}.`);
    process.exit(2);
  }
}
const optional = name => (fs.existsSync(path.join(packDir, name)) ? fs.readFileSync(path.join(packDir, name), "utf8") : "");
const files = {
  "Janus/openui/packs/preview/pack.json": fs.readFileSync(path.join(packDir, "pack.json"), "utf8"),
  "Janus/openui/packs/preview/render.js": fs.readFileSync(path.join(packDir, "render.js"), "utf8"),
  "Janus/openui/packs/preview/style.css": optional("style.css")
};
const program = fs.readFileSync(programFile, "utf8").replace(/\s+$/, "");
const source = `@openui\n${program}${config ? `\n@config\n${config}` : ""}`;

const bundle = await build();
const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined });
const page = await browser.newPage({ viewport: { width: width + 80, height: 1200 }, deviceScaleFactor: 2 });
const problems = [];
page.on("pageerror", error => problems.push(error.message));
page.on("console", message => {
  if (message.type() === "error" && !message.text().startsWith("Failed to load resource")) problems.push(message.text());
});

await page.setContent(fs.readFileSync(path.join(here, "..", "test", "browser", "page.html"), "utf8"));
await page.addStyleTag({
  content: `${themeCss}\nbody{width:${width}px;padding:24px;margin:0}.janus-widget{padding:24px;box-sizing:border-box;background:var(--background-primary)}.cm-content>p{display:none}`
});
await page.addScriptTag({ content: fs.readFileSync(bundle, "utf8") });
await page.evaluate(({ files, source }) => {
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
    getMarkdownFiles() { return []; },
    async cachedRead() { return ""; },
    getResourcePath(file) { return `https://cdn.test/${file.path}`; }
  };
  const app = {
    vault,
    metadataCache: { on() { return {}; }, offref() {}, getFileCache() { return null; }, getFirstLinkpathDest() { return null; } },
    workspace: { getActiveViewOfType() { return null; } }
  };
  const plugin = new JanusBundle.default(app, {});
  window.__preview = async () => {
    await plugin.onload();
    const element = document.createElement("div");
    element.className = "block-language-janus";
    document.getElementById("slot").append(element);
    const ctx = {
      sourcePath: "Preview.md",
      children: [],
      getSectionInfo: () => ({ lineStart: 1, lineEnd: 2, text: source }),
      addChild(child) { this.children.push(child); }
    };
    element.__ctx = ctx;
    window.__processor(source, element, ctx);
  };
}, { files, source });

try {
  await page.evaluate(() => window.__preview());
  await page.waitForSelector(".janus-widget", { timeout: 10000 });
  await page.waitForFunction(() => {
    const host = document.querySelector(".janus-widget");
    if (host?.querySelector(".janus-openui-error")) return true;
    return host?.shadowRoot && host.shadowRoot.childElementCount > 0 && !host.shadowRoot.querySelector(".janus-loading");
  }, undefined, { timeout: 10000 });
  await page.waitForTimeout(wait);
  const error = await page.evaluate(() => {
    const badge = document.querySelector(".janus-block-badge.is-error");
    const fromBadge = badge?.getAttribute("aria-label") ?? "";
    const card = document.querySelector(".janus-widget .janus-openui-error");
    return (fromBadge || card?.textContent || "").replace(/^Error:\s*/, "").trim();
  });
  if (error) problems.push(error.slice(0, 500));
  if (problems.length) {
    console.error(`The program did not render cleanly:\n- ${problems.join("\n- ")}`);
    process.exitCode = 1;
  } else {
    fs.mkdirSync(path.dirname(out), { recursive: true });
    await page.locator(".janus-widget").first().screenshot({ path: out });
    console.log(`Wrote ${out}`);
  }
} catch (error) {
  if (process.env.PREVIEW_DEBUG) console.error(await page.evaluate(() => document.getElementById("slot").innerHTML.slice(0, 1500) + "\nSHADOW: " + (document.querySelector(".janus-widget")?.shadowRoot?.innerHTML ?? "").slice(0, 1500)));
  console.error(`The program did not render: ${error.message}${problems.length ? `\n- ${problems.join("\n- ")}` : ""}`);
  process.exitCode = 1;
} finally {
  await browser.close();
}
