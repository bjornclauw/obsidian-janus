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
const HEADER_VARIANTS = ["atomic", "detached", "overlap", "old-first", "unload-first"];
const HOVER_VARIANTS = ["atomic", "detached", "old-first", "unload-first"];
const ONLY = new Set((process.env.ONLY || "").split(",").map(name => name.trim()).filter(Boolean));
const selected = name => !ONLY.size || ONLY.has(name);
const MANY_WIDGETS = 100;

// A widget's own config write must keep its host; anything else must remount.
const CHECKS = {
  resize: { adopted: true, scriptRuns: 0 },
  headerDuringSave: { adopted: true, scriptRuns: 0, header: true },
  hoverDuringSave: { adopted: true, scriptRuns: 0, hover: true, stableFrames: false },
  focusWatchScaling: { adopted: true, scriptRuns: 0, focusWatch: true, stableFrames: false },
  addCard: { adopted: true, scriptRuns: 0, content: 3 },
  menuOpenDuringSave: { adopted: true, scriptRuns: 0, menu: true },
  dialogOpenDuringSave: { adopted: true, scriptRuns: 0, dialog: true },
  stateDuringSave: { adopted: true, scriptRuns: 0, focus: true, selection: true, scroll: true },
  nativePopoverDuringSave: { adopted: true, scriptRuns: 0, native: true },
  nativeDialogDuringSave: { adopted: true, scriptRuns: 0, nativeDialog: true },
  nativeScrollSettings: { adopted: true, scriptRuns: 0, nativeSettings: true, stableFrames: false },
  portalScrollSettings: { adopted: true, scriptRuns: 0, portalSettings: true, stableFrames: false },
  contenteditableDuringSave: { adopted: true, scriptRuns: 0, focus: true, selection: true },
  clickAwayDuringSave: { adopted: true, scriptRuns: 0, focusLost: true },
  twoPortals: { adopted: true, scriptRuns: 1, content: 2, hosts: 2, stableFrames: false },
  manyWidgets: { adopted: true, content: 2, hosts: 100, manyWidgets: true, stableFrames: false },
  externalEdit: { adopted: false, scriptRuns: 1, content: 2 },
  // Live Preview rebuilds a block with identical source: the live widget must be reused.
  rebuild: { adopted: true, scriptRuns: 0, content: 2 },
  // A phone keyboard resizes the viewport while a dialog field has focus.
  dialogKeyboardResize: { adopted: true, scriptRuns: 0, keyboard: true },
  // Widgets must not see Node or Electron, so they behave the same on mobile.
  nodeHidden: { adopted: true, scriptRuns: 1, hosts: 2, nodeProbe: true, stableFrames: false }
};

async function scenario(browser, variant, name, act) {
  const page = await browser.newPage({ viewport: { width: 940, height: 800 } });
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", message => message.type() === "error" && errors.push(message.text()));

  await page.setContent(read("page.html"));
  // The header check runs against a scrolled editor: the block sits below a
  // spacer and enough content follows it that removing the old block cannot
  // clamp the scroller's scrollTop during old-first/unload-first.
  const scrolledHeader = name === "headerDuringSave";
  if (scrolledHeader) {
    await page.addStyleTag({ content: ".cm-scroller{overflow:auto !important;max-height:420px !important}" });
    await page.evaluate(() => {
      const spacer = document.createElement("div");
      spacer.style.height = "300px";
      document.getElementById("slot").before(spacer);
      const footer = document.createElement("div");
      footer.style.height = "600px";
      document.getElementById("after").after(footer);
    });
  }
  await page.addStyleTag({ path: path.join(here, "../../styles.css") });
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
      setCssProps(props) { for (const [name, value] of Object.entries(props)) this.style.setProperty(name, value); },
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

    window.__docEvents = { add: {}, remove: {} };
    const watchedEvents = ["scroll", "pointerdown", "keydown", "selectionchange"];
    const docAdd = document.addEventListener.bind(document);
    const docRemove = document.removeEventListener.bind(document);
    document.addEventListener = (type, listener, options) => {
      if (watchedEvents.includes(type)) window.__docEvents.add[type] = (window.__docEvents.add[type] || 0) + 1;
      return docAdd(type, listener, options);
    };
    document.removeEventListener = (type, listener, options) => {
      if (watchedEvents.includes(type)) window.__docEvents.remove[type] = (window.__docEvents.remove[type] || 0) + 1;
      return docRemove(type, listener, options);
    };

    window.runs = 0;
    window.Function = new Proxy(Function, {
      construct(target, args, newTarget) {
        if (args[0] === "janus" && args[1] === "root" && args[4] === "window") window.runs++;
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
        if (current === "overlap") setTimeout(() => { old.after(next); sim.render(next); setTimeout(() => { sim.unload(old); old.remove(); }, 30); }, 0);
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
      const headers = document.querySelectorAll(".janus-block-chrome");
      window.frames.push({
        after,
        hosts: hosts.length,
        headers: headers.length,
        headerConnected: [...headers].filter(header => header.isConnected).length,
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
  if (scrolledHeader) {
    await page.evaluate(() => { document.querySelector(".cm-scroller").scrollTop = 200; });
  }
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
  async headerDuringSave(page, result) {
    await page.locator(".block-language-janus").first().hover();
    await page.waitForTimeout(200);
    await page.evaluate(() => {
      window.__header = document.querySelector(".janus-block-chrome");
      window.__header.__id = "ORIGINAL";
      window.__headerAction = window.__header.querySelector(".janus-block-actions button");
      window.__headerRect = window.__header.getBoundingClientRect();
      window.__headerHolds = [];
      window.__headerObserver = new MutationObserver(records => {
        for (const record of records) {
          for (const node of record.addedNodes) {
            if (!(node instanceof HTMLElement) || !node.classList.contains("janus-header-hold")) continue;
            const header = node.querySelector(".janus-block-chrome");
            const style = getComputedStyle(node);
            const rect = header ? header.getBoundingClientRect() : null;
            window.__headerHolds.push({
              parent: String(node.parentElement?.className || ""),
              mode: style.position,
              left: style.left,
              top: style.top,
              headerOpacity: header ? getComputedStyle(header).opacity : null,
              headerLeft: rect ? +rect.left.toFixed(2) : null,
              headerTop: rect ? +rect.top.toFixed(2) : null
            });
          }
        }
      });
      window.__headerObserver.observe(document.body, { childList: true, subtree: true });
      window.resetFrames();
    });
    await page.waitForTimeout(50);
    await page.evaluate(() => {
      const handle = window.deepAll(".cr-handle")[0];
      handle.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    });
    await page.waitForTimeout(1200);
    result.headerKept = await page.evaluate(() => {
      window.__headerObserver.disconnect();
      const headers = [...document.querySelectorAll(".janus-block-chrome")];
      const header = headers[0] ?? null;
      const final = header ? header.getBoundingClientRect() : null;
      const initial = window.__headerRect;
      return {
        same: headers.length === 1 && header === window.__header && header.isConnected,
        headers: headers.length,
        state: header?.dataset.state ?? null,
        gaps: window.frames.filter(frame => frame.headerConnected === 0).length,
        opacity: header ? getComputedStyle(header).opacity : null,
        actionReplaced: !!header &&
          header.querySelector(".janus-block-actions button") !== window.__headerAction,
        samePosition: !!final && !!initial &&
          Math.abs(final.left - initial.left) <= 1 &&
          Math.abs(final.top - initial.top) <= 1,
        initial: initial ? { left: +initial.left.toFixed(2), top: +initial.top.toFixed(2) } : null,
        scroller: (() => {
          const scroller = document.querySelector(".cm-scroller");
          return scroller ? {
            top: Math.round(scroller.scrollTop),
            overflow: getComputedStyle(scroller).overflowY
          } : null;
        })(),
        holdsMatchInitial: !!initial && window.__headerHolds.length > 0 &&
          window.__headerHolds.every(hold =>
            hold.headerLeft !== null && hold.headerTop !== null &&
            Math.abs(hold.headerLeft - initial.left) <= 1 &&
            Math.abs(hold.headerTop - initial.top) <= 1
          ),
        holds: window.__headerHolds
      };
    });
    await page.evaluate(() => {
      window.__copied = "";
      try {
        Object.defineProperty(navigator, "clipboard", {
          configurable: true,
          value: { writeText: async text => { window.__copied = text; } }
        });
      } catch {
        navigator.clipboard.writeText = async text => { window.__copied = text; };
      }
    });
    await page.locator('.janus-block-chrome button[aria-label="More actions"]').first().click();
    await page.evaluate(() => {
      const item = window.__lastMenu?.items.find(entry => entry.title === "Copy source");
      item?.handler?.();
    });
    await page.waitForTimeout(80);
    result.headerActionOk = await page.evaluate(() =>
      typeof window.__copied === "string" && window.__copied.includes('"width":51')
    );
  },
  async hoverDuringSave(page, result) {
    await page.locator(".janus-widget").first().locator(".cr-card").first().hover();
    await page.waitForTimeout(700);
    const before = await page.evaluate(() => {
      const root = document.querySelector(".janus-widget").shadowRoot;
      const card = root.querySelector(".cr-card");
      const tools = card.querySelector(".cr-tools");
      return {
        opacity: tools ? getComputedStyle(tools).opacity : null,
        janus: card.classList.contains("janus-hover")
      };
    });
    await page.evaluate(() => {
      const root = document.querySelector(".janus-widget").shadowRoot;
      const card = root.querySelector(".cr-card");
      const button = [...card.querySelectorAll(".cr-tools button")].find(item => item.textContent === "+ Card");
      button.click();
    });
    await page.waitForTimeout(150);
    const after = await page.evaluate(() => {
      const root = document.querySelector(".janus-widget").shadowRoot;
      const card = root.querySelector(".cr-card");
      const tools = card.querySelector(".cr-tools");
      return {
        opacity: tools ? getComputedStyle(tools).opacity : null,
        janus: card.classList.contains("janus-hover"),
        cards: root.querySelectorAll(".cr-card").length
      };
    });
    await page.mouse.move(5, 5);
    await page.waitForTimeout(120);
    const left = await page.evaluate(() => {
      const root = document.querySelector(".janus-widget").shadowRoot;
      return { classes: root.querySelectorAll(".janus-hover").length };
    });
    result.hoverKept = before.opacity === "1" && after.opacity === "1" && after.janus === true && left.classes === 0;
    result.hover = { before, after, left };
  },
  async focusWatchScaling(page, result) {
    result.focusWatch = await page.evaluate(() => {
      const watch = window.JanusBundle?._internals?.watchForFocusLeave;
      if (typeof watch !== "function") return { error: "watchForFocusLeave unavailable" };
      const active = () => {
        const out = {};
        for (const type of Object.keys(window.__docEvents.add)) {
          out[type] = (window.__docEvents.add[type] || 0) - (window.__docEvents.remove[type] || 0);
        }
        return out;
      };
      const before = active();
      const cleanups = [];
      for (let index = 0; index < 100; index++) {
        const host = document.createElement("div");
        document.body.append(host);
        const shadow = host.attachShadow({ mode: "open" });
        const button = document.createElement("button");
        shadow.append(button);
        cleanups.push(watch(host, {
          active: button,
          selection: null,
          range: null,
          scroll: [],
          layers: [],
          capturedAt: 0,
          left: false
        }));
      }
      const during = active();
      for (const cleanup of cleanups) cleanup();
      const after = active();
      return { before, during, after };
    });
    const value = (state, type) => state?.[type] || 0;
    const watch = result.focusWatch;
    result.focusWatchOk = !watch.error &&
      value(watch.during, "pointerdown") - value(watch.before, "pointerdown") === 1 &&
      value(watch.during, "keydown") - value(watch.before, "keydown") === 1 &&
      value(watch.after, "pointerdown") === value(watch.before, "pointerdown") &&
      value(watch.after, "keydown") === value(watch.before, "keydown");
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
  async nativePopoverDuringSave(page, result) {
    await page.evaluate(() => {
      const shadow = document.querySelector(".janus-widget").shadowRoot;
      const body = shadow.querySelector("body");
      const pop = document.createElement("div");
      pop.id = "native-pop";
      pop.setAttribute("popover", "manual");
      pop.setAttribute("role", "dialog");
      pop.style.cssText = "position:fixed;left:40px;top:80px;padding:8px;background:#333;color:#fff;";
      const input = document.createElement("input");
      input.id = "native-input";
      input.value = "native field";
      pop.append(input);
      body.append(pop);
      pop.showPopover();
      input.focus();
      input.setSelectionRange(2, 7);
      window.resetFrames();
    });
    await page.waitForTimeout(50);
    await page.evaluate(() => {
      const handle = window.deepAll(".cr-handle")[0];
      handle.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    });
    await page.waitForTimeout(1200);
    result.nativeKept = await page.evaluate(() => {
      const shadow = document.querySelector(".janus-widget").shadowRoot;
      const pop = shadow.getElementById("native-pop");
      const input = shadow.getElementById("native-input");
      return {
        open: !!pop && pop.matches(":popover-open"),
        connected: !!pop && pop.isConnected,
        focused: !!input && shadow.activeElement === input,
        selection: input ? [input.selectionStart, input.selectionEnd] : null
      };
    });
  },
  async nativeDialogDuringSave(page, result) {
    await page.evaluate(() => {
      const shadow = document.querySelector(".janus-widget").shadowRoot;
      const body = shadow.querySelector("body");
      const dialog = document.createElement("dialog");
      dialog.id = "native-dialog";
      dialog.style.cssText = "padding:8px;background:#333;color:#fff;";
      const input = document.createElement("input");
      input.id = "native-dialog-input";
      input.value = "dialog field";
      dialog.append(input);
      body.append(dialog);
      dialog.showModal();
      input.focus();
      input.setSelectionRange(3, 8);
      window.resetFrames();
    });
    await page.waitForTimeout(50);
    await page.evaluate(() => {
      const handle = window.deepAll(".cr-handle")[0];
      handle.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    });
    await page.waitForTimeout(1200);
    result.nativeDialogKept = await page.evaluate(() => {
      const shadow = document.querySelector(".janus-widget").shadowRoot;
      const dialog = shadow.getElementById("native-dialog");
      const input = shadow.getElementById("native-dialog-input");
      return {
        open: !!dialog && dialog.hasAttribute("open"),
        modal: !!dialog && dialog.matches(":modal"),
        focused: !!input && shadow.activeElement === input,
        selection: input ? [input.selectionStart, input.selectionEnd] : null
      };
    });
  },
  async nativeScrollSettings(page, result) {
    await page.evaluate(() => {
      const shadow = document.querySelector(".janus-widget").shadowRoot;
      const body = shadow.querySelector("body");
      const menu = document.createElement("div");
      menu.id = "native-menu";
      menu.setAttribute("popover", "manual");
      menu.setAttribute("role", "menu");
      menu.textContent = "native menu";
      const dialog = document.createElement("div");
      dialog.id = "native-dialog";
      dialog.setAttribute("popover", "manual");
      dialog.setAttribute("role", "dialog");
      dialog.textContent = "native dialog";
      for (const pop of [menu, dialog]) {
        pop.style.cssText = "position:fixed;left:40px;top:80px;padding:8px;background:#333;color:#fff;";
        body.append(pop);
      }
      menu.showPopover();
      dialog.showPopover();
      document.body.style.minHeight = "3000px";
      window.scrollTo(0, 100);
      window.__nativeMenu = menu;
      window.__nativeDialog = dialog;
    });
    await page.waitForTimeout(80);
    const first = await page.evaluate(() => ({
      menu: window.__nativeMenu.matches(":popover-open"),
      dialog: window.__nativeDialog.matches(":popover-open")
    }));

    await page.evaluate(() => {
      window.plugin.settings.closeDialogsOnScroll = true;
      if (!window.__nativeDialog.matches(":popover-open")) window.__nativeDialog.showPopover();
      window.__nativeDialog.style.overflow = "auto";
      window.__nativeDialog.style.height = "60px";
      window.__nativeDialog.innerHTML = '<div style="height:200px">panel</div>';
      window.__nativeDialog.scrollTop = 30;
      window.__nativeDialog.dispatchEvent(new Event("scroll", { bubbles: true }));
    });
    await page.waitForTimeout(80);
    const inner = await page.evaluate(() => ({
      open: window.__nativeDialog.matches(":popover-open"),
      scrollTop: window.__nativeDialog.scrollTop
    }));

    await page.evaluate(() => { window.scrollTo(0, 200); });
    await page.waitForTimeout(80);
    const second = await page.evaluate(() => ({
      dialog: window.__nativeDialog.matches(":popover-open")
    }));

    await page.evaluate(() => {
      if (window.__nativeDialog.matches(":popover-open")) window.__nativeDialog.hidePopover();
      const modal = document.createElement("dialog");
      modal.id = "native-modal";
      modal.textContent = "modal";
      document.querySelector(".janus-widget").shadowRoot.querySelector("body").append(modal);
      modal.showModal();
      window.__nativeModal = modal;
      window.scrollTo(0, 250);
    });
    await page.waitForTimeout(80);
    const modal = await page.evaluate(() => ({
      open: window.__nativeModal.hasAttribute("open")
    }));

    await page.evaluate(() => {
      window.plugin.settings.closeMenusOnScroll = false;
      window.__nativeMenu.showPopover();
      window.scrollTo(0, 300);
    });
    await page.waitForTimeout(80);
    const third = await page.evaluate(() => ({
      menu: window.__nativeMenu.matches(":popover-open")
    }));

    result.nativeSettingsOk = !first.menu && first.dialog && inner.open &&
      inner.scrollTop === 30 && !second.dialog && !modal.open && third.menu;
    result.nativeSettings = { first, inner, second, modal, third };
  },
  async portalScrollSettings(page, result) {
    await page.locator(".janus-widget").first().locator(".cr-card").first()
      .dblclick({ position: { x: 40, y: 30 } });
    await page.waitForSelector(".cr-form");
    await page.evaluate(() => {
      document.body.style.minHeight = "3000px";
      window.scrollTo(0, 100);
    });
    await page.waitForTimeout(250);
    const dialogDefault = await page.evaluate(() =>
      window.deepAll(".cr-form").some(form => form.offsetHeight > 0)
    );

    await page.evaluate(() => {
      window.plugin.settings.closeDialogsOnScroll = true;
      window.scrollTo(0, 200);
    });
    await page.waitForTimeout(80);
    const dialogClosed = await page.evaluate(() =>
      window.deepAll(".cr-form").some(form => form.offsetHeight > 0)
    );

    await page.locator(".janus-widget").first().locator(".cr-card").first()
      .click({ button: "right", position: { x: 30, y: 30 } });
    await page.waitForSelector(".cr-menu:not([hidden])");
    // The portal only treats a menu as open once it has moved it into its layer; a scroll
    // created before that point is deliberately ignored.
    await page.waitForFunction(() => window.deepAll(".cr-menu").some(menu =>
      !menu.hidden && menu.getRootNode().host?.classList.contains("janus-portal-layer")));
    // A scroll event is stamped with its frame's start, up to one frame before the call
    // that caused it, so scrolling in the same frame the menu opened would count as stale.
    await page.waitForTimeout(50);
    await page.evaluate(() => window.scrollTo(0, 300));
    await page.waitForFunction(
      () => window.deepAll(".cr-menu").every(menu => menu.hidden),
      undefined,
      { timeout: 1500 }
    ).catch(() => {});
    const menuClosed = await page.evaluate(() =>
      window.deepAll(".cr-menu").filter(menu => !menu.hidden).length
    );

    await page.evaluate(() => { window.plugin.settings.closeMenusOnScroll = false; });
    await page.locator(".janus-widget").first().locator(".cr-card").first()
      .click({ button: "right", position: { x: 30, y: 30 } });
    await page.waitForSelector(".cr-menu:not([hidden])");
    // The portal only treats a menu as open once it has moved it into its layer; a scroll
    // created before that point is deliberately ignored.
    await page.waitForFunction(() => window.deepAll(".cr-menu").some(menu =>
      !menu.hidden && menu.getRootNode().host?.classList.contains("janus-portal-layer")));
    // A scroll event is stamped with its frame's start, up to one frame before the call
    // that caused it, so scrolling in the same frame the menu opened would count as stale.
    await page.waitForTimeout(50);
    await page.evaluate(() => window.scrollTo(0, 400));
    await page.waitForTimeout(250);
    const menuKept = await page.evaluate(() =>
      window.deepAll(".cr-menu").filter(menu => !menu.hidden).length
    );

    result.portalSettingsOk = dialogDefault && !dialogClosed && menuClosed === 0 && menuKept === 1;
    result.portalSettings = { dialogDefault, dialogClosed, menuClosed, menuKept };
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
  async manyWidgets(page, result) {
    page.setDefaultTimeout(20000);
    const start = await page.evaluate(() => document.querySelectorAll(".janus-widget").length);
    await page.evaluate(({ total, first }) => {
      for (let index = first; index < total; index++) {
        const element = document.createElement("div");
        element.className = "block-language-janus";
        document.getElementById("slot").append(element);
        const ctx = {
          sourcePath: "note.md",
          children: [],
          getSectionInfo: () => ({ lineStart: 300 + index, lineEnd: 305 + index, text: "" }),
          addChild(child) { this.children.push(child); }
        };
        element.__ctx = ctx;
        window.__processor(
          'vertical-cards\ncard1: {"title":"Card A","text":"one","width":50}\ncard2: {"title":"Card B","text":"two","width":50}',
          element,
          ctx
        );
      }
    }, { total: MANY_WIDGETS, first: start });
    await page.waitForFunction((total) =>
      document.querySelectorAll(".janus-widget").length === total &&
      window.deepAll(".cr-card").length === total * 2
    , MANY_WIDGETS);
    result.manyWidgets = await page.evaluate(() => {
      const listeners = {};
      for (const type of Object.keys(window.__docEvents.add)) {
        listeners[type] = (window.__docEvents.add[type] || 0) - (window.__docEvents.remove[type] || 0);
      }
      return {
        hosts: document.querySelectorAll(".janus-widget").length,
        layers: document.querySelectorAll(".janus-portal-layer").length,
        listeners
      };
    });
  },
  async twoPortals(page, result) {
    await page.evaluate(() => {
      const second = document.createElement("div");
      second.className = "block-language-janus";
      document.getElementById("slot").append(second);
      const ctx = {
        sourcePath: "note.md",
        children: [],
        getSectionInfo: () => ({ lineStart: 200, lineEnd: 205, text: "" }),
        addChild(child) { this.children.push(child); }
      };
      second.__ctx = ctx;
      window.__processor(
        'vertical-cards\ncard1: {"title":"Alpha","text":"first","width":50}\ncard2: {"title":"Beta","text":"second","width":50}',
        second,
        ctx
      );
    });
    await page.waitForFunction(() =>
      document.querySelectorAll(".janus-widget").length === 2 &&
      window.deepAll(".cr-card").length === 4
    );
    result.portalLayersIdle = await page.evaluate(() => document.querySelectorAll(".janus-portal-layer").length);
    if (result.portalLayersIdle !== 0) throw new Error(`idle portal layers ${result.portalLayersIdle}`);

    await page.locator(".janus-widget").first().locator(".cr-card").first().hover();
    await page.waitForTimeout(80);
    result.hoverIsolation = await page.evaluate(() =>
      [...document.querySelectorAll(".janus-widget")].map(host =>
        host.shadowRoot.querySelectorAll(".janus-hover").length
      )
    );
    if (result.hoverIsolation[0] === 0 || result.hoverIsolation[1] !== 0) {
      throw new Error(`hover isolation ${JSON.stringify(result.hoverIsolation)}`);
    }

    await page.locator(".janus-widget").first().locator(".cr-card").first()
      .click({ button: "right", position: { x: 30, y: 30 } });
    await page.waitForSelector(".cr-menu:not([hidden])");
    await page.evaluate(() => {
      const card = document.querySelectorAll(".janus-widget")[1].shadowRoot.querySelector(".cr-card");
      card.dispatchEvent(new MouseEvent("dblclick", { bubbles: true, composed: true }));
    });
    await page.waitForSelector(".cr-form");
    await page.waitForFunction(() => document.querySelectorAll(".janus-portal-layer").length === 2);
    result.portalLayersOpen = await page.evaluate(() => document.querySelectorAll(".janus-portal-layer").length);
    if (result.portalLayersOpen !== 2) throw new Error(`open portal layers ${result.portalLayersOpen}`);

    await page.evaluate(() => {
      document.body.style.minHeight = "1600px";
      window.scrollTo(0, 60);
    });
    await page.waitForTimeout(120);
    result.afterScroll = await page.evaluate(() => ({
      openMenus: window.deepAll(".cr-menu").filter(menu => !menu.hidden).length,
      dialogVisible: window.deepAll(".cr-form").some(form => form.offsetHeight > 0)
    }));
    if (result.afterScroll.openMenus !== 0) throw new Error("menu stayed open after scroll");
    if (!result.afterScroll.dialogVisible) throw new Error("dialog closed on scroll");

    await page.locator(".cr-form").click({ position: { x: 40, y: 20 } });
    await page.waitForTimeout(100);
    if (!(await page.locator(".cr-form").isVisible())) throw new Error("dialog closed on inside click");

    await page.keyboard.press("Escape");
    await page.waitForTimeout(150);
    result.afterEscape = await page.evaluate(() => ({
      openForms: window.deepAll(".cr-form").filter(form => form.offsetHeight > 0).length,
      layers: document.querySelectorAll(".janus-portal-layer").length
    }));
    if (result.afterEscape.openForms !== 0) throw new Error("dialog stayed open after Escape");
    if (result.afterEscape.layers !== 0) throw new Error(`portal layers remain ${result.afterEscape.layers}`);
  },
  async dialogKeyboardResize(page, result) {
    await page.locator(".janus-widget").first().locator(".cr-card").first()
      .dblclick({ position: { x: 40, y: 30 } });
    await page.waitForSelector(".cr-form");
    await page.evaluate(() => window.deepAll(".cr-form input, .cr-form textarea")[0]?.focus());
    await page.waitForTimeout(100);
    const size = page.viewportSize();
    await page.setViewportSize({ width: size.width, height: Math.round(size.height * 0.55) });
    await page.waitForTimeout(250);
    const openWhileTyping = await page.evaluate(() => window.deepAll(".cr-form").some(form => form.offsetHeight > 0));
    await page.evaluate(() => document.activeElement?.blur?.() || window.deepAll(".cr-form *").forEach(el => el.blur?.()));
    await page.setViewportSize(size);
    await page.waitForTimeout(250);
    const closedWhenIdle = await page.evaluate(() => !window.deepAll(".cr-form").some(form => form.offsetHeight > 0));
    result.keyboardOk = openWhileTyping && closedWhenIdle;
    result.keyboard = { openWhileTyping, closedWhenIdle };
  },
  async nodeHidden(page, result) {
    result.nodeProbe = await page.evaluate(async () => {
      // Stand in for what Electron puts on the desktop global scope.
      window.require = () => { throw new Error("real require was called"); };
      window.process = { env: {} };
      window.Buffer = function Buffer() {};
      window.electron = {};
      window.global = window;
      const source = [
        "@inline",
        '<div id="probe"></div>',
        "<script>",
        "const out = {",
        '  bare: [typeof require, typeof process, typeof Buffer, typeof electron, typeof global],',
        "  viaWindow: [typeof window.require, typeof window.process, typeof window.Buffer],",
        "  aliases: [typeof self.require, typeof globalThis.require, typeof window.parent.require, typeof window.top.require, typeof window.window.require],",
        '  inWindow: "require" in window,',
        "  platform: janus.platform,",
        "  requestUrl: typeof janus.requestUrl",
        "};",
        "host.dataset.probe = JSON.stringify(out);",
        "try { require('fs'); } catch (error) { host.dataset.error = String(error.message); }",
        "</script>"
      ].join("\n");
      const element = sim.newEl();
      document.getElementById("slot").append(element);
      const ctx = {
        sourcePath: "note.md",
        children: [],
        getSectionInfo: () => ({ lineStart: 40, lineEnd: 46, text: "" }),
        addChild(child) { this.children.push(child); }
      };
      element.__ctx = ctx;
      await window.__processor(source, element, ctx);
      await new Promise(resolve => setTimeout(resolve, 300));
      const host = [...document.querySelectorAll(".janus-widget")].find(node => node.dataset.probe);
      const probe = host ? JSON.parse(host.dataset.probe) : null;
      const shadowText = host?.shadowRoot?.textContent ?? "";
      const out = { probe, error: host?.dataset.error ?? null, shadowText };
      sim.unload(element);
      for (const name of ["require", "process", "Buffer", "electron", "global"]) delete window[name];
      return out;
    });
  },
  async rebuild(page) {
    await page.evaluate(() => window.sim.changed());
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
  // "detached" renders the new block while the old one is still in the document, which is
  // indistinguishable from a second pane showing the same note, so it must remount.
  const expected = name === "rebuild" && variant === "detached"
    ? { ...CHECKS.rebuild, adopted: false, scriptRuns: 1 }
    : CHECKS[name];
  const problems = [];
  if (result.errors.length) problems.push(`console: ${result.errors[0]}`);
  if (result.interrupted) problems.push(`interrupted: ${result.interrupted}`);
  const expectedHosts = expected.hosts ?? 1;
  if (result.hosts !== expectedHosts) problems.push(`hosts ${result.hosts}`);
  if (result.sameHost !== expected.adopted) problems.push(`sameHost ${result.sameHost}`);
  if (expected.scriptRuns !== undefined && result.scriptRuns !== expected.scriptRuns) problems.push(`scriptRuns ${result.scriptRuns}`);
  if (expected.content !== undefined && result.content !== expected.content) problems.push(`content ${result.content}`);
  if (expected.menu && !result.menuStillOpen) problems.push("menu closed");
  if (expected.dialog && !result.dialogKept) problems.push("dialog lost");
  if (expected.header) {
    const kept = result.headerKept;
    const holds = kept?.holds ?? [];
    const holdsOk = holds.length > 0 && holds.every(hold =>
      hold.mode === "absolute" &&
      String(hold.parent).includes("cm-scroller") &&
      hold.headerOpacity === "1"
    );
    const scroller = kept?.scroller;
    const scrolledOk = !!scroller && scroller.top > 0 &&
      (scroller.overflow === "auto" || scroller.overflow === "scroll");
    const holdRectOk = kept?.holdsMatchInitial === true;
    if (!kept?.same || kept.state !== "ok" || kept.gaps !== 0 || kept.opacity !== "1" ||
        !kept.samePosition || !kept.actionReplaced || !holdsOk || !holdRectOk ||
        !scrolledOk || !result.headerActionOk) {
      problems.push(`header ${JSON.stringify(kept)}`);
    }
  }
  if (expected.hover && !result.hoverKept) problems.push(`hover ${JSON.stringify(result.hover)}`);
  if (expected.focusWatch && !result.focusWatchOk) {
    problems.push(`focus watches ${JSON.stringify(result.focusWatch)}`);
  }
  if (expected.focus && !result.focusKept) problems.push("focus lost");
  if (expected.focusLost && result.focusKept) problems.push("focus restored after click-away");
  if (expected.native) {
    const kept = result.nativeKept;
    if (!kept?.open || !kept.focused || kept.selection?.[0] !== 2 || kept.selection?.[1] !== 7) {
      problems.push(`native popover ${JSON.stringify(kept)}`);
    }
  }
  if (expected.nativeDialog) {
    const kept = result.nativeDialogKept;
    if (!kept?.open || !kept.modal || !kept.focused || kept.selection?.[0] !== 3 || kept.selection?.[1] !== 8) {
      problems.push(`native dialog ${JSON.stringify(kept)}`);
    }
  }
  if (expected.nativeSettings && !result.nativeSettingsOk) {
    problems.push(`native scroll settings ${JSON.stringify(result.nativeSettings)}`);
  }
  if (expected.nodeProbe) {
    const { probe, error } = result.nodeProbe;
    const hidden = probe
      && probe.bare.every(type => type === "undefined")
      && probe.viaWindow.every(type => type === "undefined")
      && probe.aliases.every(type => type === "undefined")
      && probe.inWindow === false
      && probe.platform === "desktop"
      && probe.requestUrl === "function"
      && /not a function|not defined/.test(error ?? "");
    if (!hidden) problems.push(`node globals visible ${JSON.stringify(result.nodeProbe)}`);
  }
  if (expected.keyboard && !result.keyboardOk) {
    problems.push(`keyboard resize ${JSON.stringify(result.keyboard)}`);
  }
  if (expected.portalSettings && !result.portalSettingsOk) {
    problems.push(`portal scroll settings ${JSON.stringify(result.portalSettings)}`);
  }
  if (expected.manyWidgets) {
    const info = result.manyWidgets;
    const listeners = info?.listeners ?? {};
    const sharedHover = listeners.pointerdown === 1 && listeners.scroll === 1;
    const unexpected = Object.entries(listeners).filter(([type, count]) =>
      !(sharedHover && (type === "pointerdown" || type === "scroll") && count === 1)
    );
    if (info?.layers !== 0) problems.push(`idle portal layers ${info?.layers}`);
    if (!sharedHover || unexpected.length) {
      problems.push(`idle document listeners ${JSON.stringify(info?.listeners)}`);
    }
  }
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

const singleCases = {
  clickAwayDuringSave: "old-first-slow",
  manyWidgets: "atomic",
  focusWatchScaling: "atomic"
};

try {
  const names = Object.keys(actions).filter(item =>
    selected(item) && !singleCases[item] && item !== "headerDuringSave" && item !== "hoverDuringSave"
  );
  for (const variant of VARIANTS) {
    for (const name of names) await runCase(variant, name);
  }
  for (const [name, variant] of Object.entries(singleCases)) {
    if (!selected(name)) continue;
    await runCase(variant, name);
  }
  if (selected("headerDuringSave")) {
    for (const variant of HEADER_VARIANTS) await runCase(variant, "headerDuringSave");
  }
  if (selected("hoverDuringSave")) {
    for (const variant of HOVER_VARIANTS) await runCase(variant, "hoverDuringSave");
  }
  for (const name of ["nativePopoverDuringSave", "nativeDialogDuringSave"]) {
    if (!selected(name)) continue;
    await runCase("overlap", name);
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
