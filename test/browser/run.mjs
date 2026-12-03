import { chromium } from "playwright";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "./build.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const widgetDir = path.join(here, "widgets", "vertical-cards");
const read = name => fs.readFileSync(path.join(here, name), "utf8");
const bundle = await build();

const files = Object.fromEntries(
  ["index.html", "style.css", "script.js"].map(name => [name, fs.readFileSync(path.join(widgetDir, name), "utf8")])
);
const NOTE = "# Note\n\n```janus\nvertical-cards\ncard1: {\"title\":\"One\",\"text\":\"first\",\"width\":50}\ncard2: {\"title\":\"Two\",\"text\":\"second\",\"width\":50}\n```\n\nafter\n";

const VARIANTS = (process.env.VARIANTS || "atomic,detached,old-first,unload-first").split(",").filter(Boolean);
const ONLY = process.env.ONLY;

// A widget's own config write must keep its host; anything else must remount.
const CHECKS = {
  resize: { adopted: true, scriptRuns: 0 },
  addCard: { adopted: true, scriptRuns: 0, content: 3 },
  menuOpenDuringSave: { adopted: true, scriptRuns: 0, menu: true },
  dialogOpenDuringSave: { adopted: true, scriptRuns: 0, dialog: true },
  stateDuringSave: { adopted: true, scriptRuns: 0, focus: true, selection: true, scroll: true },
  contenteditableDuringSave: { adopted: true, scriptRuns: 0, focus: true, selection: true },
  clickAwayDuringSave: { adopted: true, scriptRuns: 0, focusLost: true },
  externalEdit: { adopted: false, scriptRuns: 1, content: 2 }
};

async function scenario(browser, variant, name, act) {
  const page = await browser.newPage({ viewport: { width: 940, height: 800 } });
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", message => message.type() === "error" && errors.push(message.text()));

  await page.setContent(read("page.html"));
  await page.addScriptTag({ content: fs.readFileSync(bundle, "utf8") });
  await page.evaluate(({ files, NOTE, variant }) => {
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
      addClass(name) { this.classList.add(name); },
      removeClass(name) { this.classList.remove(name); }
    });

    window.deepAll = (selector, root = document) => {
      const out = [...root.querySelectorAll(selector)];
      for (const element of root.querySelectorAll("*")) {
        if (element.shadowRoot) out.push(...window.deepAll(selector, element.shadowRoot));
      }
      return out;
    };

    window.runs = 0;
    window.Function = new Proxy(Function, {
      construct(target, args, newTarget) {
        if (args.length === 6) window.runs++;
        return Reflect.construct(target, args, newTarget);
      }
    });

    const note = { path: "note.md", extension: "md", content: NOTE, stat: { size: 1, mtime: 1, ctime: 1 } };
    const widgetFile = (name, content) => ({
      path: "Janus/widgets/vertical-cards/" + name,
      extension: name.split(".").pop(),
      content,
      stat: { size: content.length, mtime: 1, ctime: 1 }
    });
    const all = [note, ...Object.entries(files).map(([name, content]) => widgetFile(name, content))];

    const vault = new (class extends Object {
      constructor() { super(); this.refs = []; }
      on(name, handler) { const ref = { name, handler, emitter: this }; this.refs.push(ref); return ref; }
      offref(ref) { this.refs = this.refs.filter(item => item !== ref); }
      getAbstractFileByPath(filePath) { return all.find(file => file.path === filePath) || null; }
      getFiles() { return all; }
      getMarkdownFiles() { return [note]; }
      async cachedRead(file) { return file.content; }
      async read(file) { return file.content; }
      async process(file, fn) { file.content = fn(file.content); window.sim.changed(); return file.content; }
    })();
    const app = {
      vault,
      metadataCache: { on() { return {}; }, offref() {}, getFileCache() { return null; } },
      workspace: { getActiveViewOfType() { return null; } }
    };
    const plugin = new JanusBundle.default(app, {});
    plugin.onload().then(() => { window.plugin = plugin; });

    const sim = window.sim = {
      current: null,
      inner() { const match = note.content.match(/```janus\n([\s\S]*?)\n```/); return match[1]; },
      line() { return note.content.slice(0, note.content.indexOf("```janus")).split("\n").length - 1; },
      render(element) {
        const ctx = {
          sourcePath: "note.md",
          children: [],
          getSectionInfo: () => ({ lineStart: sim.line(), lineEnd: sim.line() + 5, text: note.content }),
          addChild(child) { this.children.push(child); }
        };
        element.__ctx = ctx;
        window.__processor(sim.inner(), element, ctx);
      },
      newEl() { const element = document.createElement("div"); element.className = "block-language-janus"; return element; },
      unload(element) { element.__ctx.children.forEach(child => child.unload()); },
      mount() { const element = sim.newEl(); document.getElementById("slot").append(element); sim.current = element; sim.render(element); },
      changed() {
        const old = sim.current;
        const next = sim.newEl();
        sim.current = next;
        const current = window.variant;
        if (current === "atomic") setTimeout(() => { old.replaceWith(next); sim.render(next); sim.unload(old); }, 0);
        if (current === "detached") setTimeout(() => { sim.render(next); setTimeout(() => { old.replaceWith(next); sim.unload(old); }, 30); }, 0);
        if (current === "old-first") setTimeout(() => { sim.unload(old); old.remove(); setTimeout(() => { document.getElementById("slot").append(next); sim.render(next); }, 60); }, 0);
        if (current === "old-first-slow") setTimeout(() => { sim.unload(old); old.remove(); setTimeout(() => { document.getElementById("slot").append(next); sim.render(next); }, 400); }, 0);
        if (current === "late") setTimeout(() => { sim.unload(old); old.remove(); setTimeout(() => { document.getElementById("slot").append(next); sim.render(next); }, 3200); }, 0);
        if (current === "unload-first") setTimeout(() => { sim.unload(old); old.replaceWith(next); setTimeout(() => sim.render(next), 20); }, 0);
      }
    };
    window.variant = variant;

    window.frames = [];
    window.base = null;
    const tick = () => {
      const after = document.getElementById("after").getBoundingClientRect().top;
      const hosts = document.querySelectorAll(".janus-widget");
      window.frames.push({
        after,
        hosts: hosts.length,
        loading: document.querySelectorAll(".janus-loading").length,
        visibleHost: [...hosts].some(host => host.offsetHeight > 20)
      });
      requestAnimationFrame(tick);
    };
    window.startSampling = () => { window.frames = []; requestAnimationFrame(tick); };
    window.resetFrames = () => { window.frames = []; };
  }, { files, NOTE, variant });

  await page.waitForFunction(() => window.plugin);
  await page.evaluate(() => sim.mount());
  await page.waitForSelector(".cr-card", { timeout: 5000 }).catch(async () => {
    console.log("ERRS", JSON.stringify(errors), await page.evaluate(() => document.getElementById("slot").innerHTML.slice(0, 600)));
    throw new Error("widget did not mount");
  });
  await page.waitForTimeout(150);
  await page.evaluate(() => {
    document.querySelector(".janus-widget").__id = "ORIGINAL";
    window.runs0 = window.runs;
    window.base = document.getElementById("after").getBoundingClientRect().top;
    window.startSampling();
  });

  const result = { errors };
  page.setDefaultTimeout(2500);
  try {
    await act(page, result);
  } catch (error) {
    result.interrupted = String(error.message).split("\n")[0].slice(0, 60);
  }
  await page.waitForTimeout(variant === "late" ? 4300 : 400);
  Object.assign(result, await page.evaluate(() => {
    const hosts = [...document.querySelectorAll(".janus-widget")];
    const frames = window.frames;
    return {
      hosts: hosts.length,
      sameHost: hosts.some(host => host.__id === "ORIGINAL"),
      scriptRuns: window.runs - window.runs0,
      content: (window.plugin.app.vault.getAbstractFileByPath("note.md").content.match(/card\d+:/g) || []).length,
      emptyFrames: frames.filter(frame => !frame.visibleHost && !frame.loading).length,
      afterMin: frames.length ? Math.round(Math.min(...frames.map(frame => frame.after))) : null,
      afterMax: frames.length ? Math.round(Math.max(...frames.map(frame => frame.after))) : null
    };
  }));
  result.page = page;
  return result;
}

const actions = {
  async resize(page) {
    const handle = await page.locator(".cr-handle").first().boundingBox();
    await page.mouse.move(handle.x + handle.width / 2, handle.y + 40);
    await page.mouse.down();
    await page.mouse.move(handle.x + handle.width / 2 + 120, handle.y + 40, { steps: 6 });
    await page.mouse.up();
  },
  async addCard(page) {
    await page.locator(".cr-card").first().click({ button: "right", position: { x: 30, y: 30 } });
    await page.locator(".cr-menu button", { hasText: /^Add card right$/ }).click();
  },
  async menuOpenDuringSave(page, result) {
    await page.locator(".cr-card").nth(1).click({ button: "right", position: { x: 40, y: 30 } });
    await page.waitForSelector(".cr-menu:not([hidden])");
    await page.evaluate(() => {
      window.__menu = window.deepAll(".cr-menu").find(menu => !menu.hidden);
      const handle = window.deepAll(".cr-handle")[0];
      handle.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    });
    await page.waitForTimeout(1200);
    result.menuStillOpen = await page.evaluate(() => {
      const menu = window.deepAll(".cr-menu").find(item => !item.hidden);
      return !!menu && menu === window.__menu && menu.offsetHeight > 0;
    });
  },
  async dialogOpenDuringSave(page, result) {
    await page.locator(".cr-card").first().dblclick({ position: { x: 40, y: 30 } });
    await page.waitForSelector(".cr-form");
    await page.locator(".cr-form textarea").fill("typed but not saved yet");
    await page.evaluate(() => {
      const handle = window.deepAll(".cr-handle")[0];
      handle.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    });
    await page.waitForTimeout(1200);
    result.dialogKept = await page.evaluate(() => {
      const textarea = window.deepAll(".cr-form textarea")[0];
      return !!textarea && textarea.value === "typed but not saved yet" && textarea.offsetHeight > 0;
    });
  },
  async stateDuringSave(page, result) {
    await page.evaluate(() => {
      const shadow = document.querySelector(".janus-widget").shadowRoot;
      const body = shadow.querySelector("body");
      const input = document.createElement("input");
      input.id = "state-probe";
      input.value = "hello world";
      input.style.cssText = "display:block;width:240px;margin:8px 0";
      body.append(input);
      const scroll = document.createElement("div");
      scroll.id = "scroll-probe";
      scroll.style.cssText = "height:60px;overflow:auto;border:1px solid #555";
      const inner = document.createElement("div");
      inner.style.height = "400px";
      scroll.append(inner);
      body.append(scroll);
      input.focus();
      input.setSelectionRange(0, 5);
      scroll.scrollTop = 120;
      window.resetFrames();
    });
    await page.waitForTimeout(50);
    await page.evaluate(() => {
      const handle = window.deepAll(".cr-handle")[0];
      handle.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    });
    await page.waitForTimeout(1200);
    const state = await page.evaluate(() => {
      const shadow = document.querySelector(".janus-widget").shadowRoot;
      const input = shadow.getElementById("state-probe");
      const scroll = shadow.getElementById("scroll-probe");
      return {
        focused: !!input && shadow.activeElement === input,
        selection: input ? [input.selectionStart, input.selectionEnd] : null,
        scrollTop: scroll ? scroll.scrollTop : null
      };
    });
    result.focusKept = state.focused;
    result.selectionKept = !!state.selection && state.selection[0] === 0 && state.selection[1] === 5;
    result.scrollKept = state.scrollTop === 120;
    result.probeScroll = state.scrollTop;
  },
  async contenteditableDuringSave(page, result) {
    await page.evaluate(() => {
      const shadow = document.querySelector(".janus-widget").shadowRoot;
      const body = shadow.querySelector("body");
      const editor = document.createElement("div");
      editor.id = "editor-probe";
      editor.contentEditable = "true";
      editor.textContent = "hello world";
      editor.style.cssText = "display:block;width:240px;margin:8px 0;padding:4px;border:1px solid #555";
      body.append(editor);
      editor.focus();
      const range = document.createRange();
      range.setStart(editor.firstChild, 0);
      range.setEnd(editor.firstChild, 5);
      const selection = shadow.getSelection ? shadow.getSelection() : document.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      window.resetFrames();
    });
    await page.waitForTimeout(50);
    await page.evaluate(() => {
      const handle = window.deepAll(".cr-handle")[0];
      handle.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    });
    await page.waitForTimeout(1200);
    const state = await page.evaluate(() => {
      const shadow = document.querySelector(".janus-widget").shadowRoot;
      const editor = shadow.getElementById("editor-probe");
      const selection = shadow.getSelection ? shadow.getSelection() : document.getSelection();
      return {
        focused: !!editor && shadow.activeElement === editor,
        text: selection ? selection.toString() : ""
      };
    });
    result.focusKept = state.focused;
    result.selectionKept = state.text === "hello";
    result.probeText = state.text;
  },
  async clickAwayDuringSave(page, result) {
    await page.evaluate(() => {
      const shadow = document.querySelector(".janus-widget").shadowRoot;
      const body = shadow.querySelector("body");
      const input = document.createElement("input");
      input.id = "guard-probe";
      input.value = "hello world";
      body.append(input);
      input.focus();
      input.setSelectionRange(0, 5);
      window.resetFrames();
    });
    await page.waitForTimeout(50);
    await page.evaluate(() => {
      const handle = window.deepAll(".cr-handle")[0];
      handle.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    });
    await page.waitForFunction(() => !document.querySelector(".janus-widget"), null, { timeout: 3000 });
    await page.locator("#after").click({ position: { x: 10, y: 10 } });
    await page.waitForTimeout(900);
    const state = await page.evaluate(() => {
      const shadow = document.querySelector(".janus-widget").shadowRoot;
      const input = shadow.getElementById("guard-probe");
      return {
        focused: !!input && shadow.activeElement === input,
        hosts: document.querySelectorAll(".janus-widget").length
      };
    });
    result.focusKept = state.focused;
    result.hosts = state.hosts;
  },
  async externalEdit(page) {
    await page.evaluate(() => {
      const file = window.plugin.app.vault.getAbstractFileByPath("note.md");
      file.content = file.content.replace('"width":50}\ncard2', '"width":40}\ncard2');
      window.sim.changed();
    });
  }
};

const failures = [];
const rows = [];
const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined });

async function runCase(variant, name) {
  const { page, ...result } = await scenario(browser, variant, name, actions[name]);
  await page.close();
  const expected = CHECKS[name];
  const problems = [];
  if (result.errors.length) problems.push(`console: ${result.errors[0]}`);
  if (result.interrupted) problems.push(`interrupted: ${result.interrupted}`);
  if (result.hosts !== 1) problems.push(`hosts ${result.hosts}`);
  if (result.sameHost !== expected.adopted) problems.push(`sameHost ${result.sameHost}`);
  if (expected.scriptRuns !== undefined && result.scriptRuns !== expected.scriptRuns) problems.push(`scriptRuns ${result.scriptRuns}`);
  if (expected.content !== undefined && result.content !== expected.content) problems.push(`content ${result.content}`);
  if (expected.menu && !result.menuStillOpen) problems.push("menu closed");
  if (expected.dialog && !result.dialogKept) problems.push("dialog lost");
  if (expected.focus && !result.focusKept) problems.push("focus lost");
  if (expected.focusLost && result.focusKept) problems.push("focus restored after click-away");
  if (expected.selection && !result.selectionKept) problems.push("selection lost");
  if (expected.scroll && !result.scrollKept) problems.push(`scroll ${result.probeScroll}`);
  if (expected.stableFrames !== false && (variant === "atomic" || variant === "detached")) {
    if (result.emptyFrames !== 0) problems.push(`empty frames ${result.emptyFrames}`);
    if (result.afterMin === null || result.afterMax === null || Math.abs(result.afterMax - result.afterMin) > 2) {
      problems.push(`below shift ${result.afterMin}-${result.afterMax}`);
    }
  }
  if (problems.length) failures.push(`${variant}/${name}: ${problems.join(", ")}`);
  rows.push({
    variant,
    name,
    adopted: result.sameHost,
    scriptRuns: result.scriptRuns,
    content: result.content,
    menu: result.menuStillOpen,
    dialog: result.dialogKept,
    focus: result.focusKept,
    selection: result.selectionKept,
    scroll: result.probeScroll,
    empty: result.emptyFrames,
    after: result.afterMin === result.afterMax ? result.afterMin : `${result.afterMin}-${result.afterMax}`,
    problems: problems.join("; ")
  });
}

try {
  const names = Object.keys(actions).filter(item => (!ONLY || item === ONLY) && item !== "clickAwayDuringSave");
  for (const variant of VARIANTS) {
    for (const name of names) await runCase(variant, name);
  }
  if (!ONLY || ONLY === "clickAwayDuringSave") {
    for (const variant of ["old-first-slow"]) await runCase(variant, "clickAwayDuringSave");
  }
} finally {
  await browser.close();
}

const columns = ["variant", "name", "adopted", "scriptRuns", "content", "menu", "dialog", "focus", "selection", "scroll", "empty", "after", "problems"];
console.log(columns.join("\t"));
for (const row of rows) console.log(columns.map(column => row[column] === undefined ? "-" : row[column]).join("\t"));

if (failures.length) {
  console.error(`\n${failures.length} browser check(s) failed:`);
  for (const failure of failures) console.error(`- ${failure}`);
  process.exitCode = 1;
} else {
  console.log(`\n${rows.length} browser checks passed.`);
}
