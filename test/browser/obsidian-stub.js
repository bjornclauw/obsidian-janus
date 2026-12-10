// Minimal browser stand-in for the `obsidian` module, enough to run Janus's renderer.

// Obsidian augments the DOM with cross-window `instanceOf` checks and global
// create helpers. The browser tests run plain Chromium, so provide them.
globalThis.activeDocument = document;
if (!Object.prototype.instanceOf) {
  Object.defineProperty(Object.prototype, "instanceOf", {
    value(type) { return this instanceof type; },
    configurable: true
  });
}
function obsidianCreateEl(tag, options) {
  const element = document.createElement(tag);
  if (typeof options === "string") {
    element.className = options;
  } else if (options) {
    if (options.cls) element.className = Array.isArray(options.cls) ? options.cls.join(" ") : options.cls;
    if (options.text != null) element.textContent = options.text;
    if (options.attr) for (const [key, value] of Object.entries(options.attr)) element.setAttribute(key, value);
  }
  return element;
}
globalThis.createEl = obsidianCreateEl;
globalThis.createDiv = options => obsidianCreateEl("div", options);
globalThis.createSpan = options => obsidianCreateEl("span", options);

class Events {
  constructor() { this.refs = []; }
  on(name, handler) { const ref = { name, handler, emitter: this }; this.refs.push(ref); return ref; }
  offref(ref) { this.refs = this.refs.filter(r => r !== ref); }
}
class Plugin {
  constructor(app, manifest) { this.app = app; this.manifest = manifest; }
  addCommand() {} addSettingTab() {} register() {} registerEvent() {}
  registerMarkdownCodeBlockProcessor(lang, cb) { window.__processor = cb; }
  async loadData() { return { enableJavaScript: true, requireWidgetApproval: false }; }
  async saveData() {}
}
class MarkdownRenderChild {
  constructor(el) { this.containerEl = el; }
  unload() { if (this.onunload) this.onunload(); }
}
class MarkdownView {}
class Notice { constructor(m) { window.__notices = (window.__notices || []).concat(m); } }
class Modal { constructor(app) { this.app = app; } open() {} close() {} }
class Menu {
  constructor() { this.items = []; this.hideCallback = null; }
  addItem(build) {
    const item = {
      title: "",
      icon: "",
      handler: null,
      setTitle(value) { this.title = value; return this; },
      setIcon(value) { this.icon = value; return this; },
      onClick(handler) { this.handler = handler; return this; }
    };
    build(item);
    this.items.push(item);
  }
  onHide(callback) { this.hideCallback = callback; }
  showAtPosition() { globalThis.__lastMenu = this; }
  hide() {
    globalThis.__lastMenu = null;
    if (this.hideCallback) this.hideCallback();
  }
}
class Setting {}
class ButtonComponent {}
class PluginSettingTab {}
function setIcon(el, name) { el.dataset.icon = name; }
function getIcon() { return null; }
class MarkdownRenderer {
  static async render(app, markdown, el) { el.innerHTML = `<p>${markdown}</p>`; }
  static async renderMarkdown(markdown, el) { el.innerHTML = `<p>${markdown}</p>`; }
}
function normalizePath(path) { return String(path).replace(/\\/g, "/").replace(/^\/+|\/+$/g, ""); }
function getAllTags() { return null; }
function loadPrism() {
  return Promise.resolve({
    languages: {
      javascript: { alias: ["js", "jsx"] },
      typescript: { alias: ["ts", "tsx"] }
    },
    highlight(code, _grammar, language) {
      return `<span class="token keyword" data-language="${language}">${String(code)}</span>`;
    },
    util: {
      encode(text) {
        return String(text).replace(/[&<>"']/g, character => ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;"
        })[character] ?? character);
      }
    }
  });
}
const Platform = { isMobile: false, isDesktop: true };
async function requestUrl(request) {
  if (globalThis.__requestUrl) return globalThis.__requestUrl(request);
  return { status: 200, headers: {}, text: "" };
}

module.exports = {
  Platform,
  requestUrl, Events, Plugin, MarkdownRenderChild, MarkdownView, Notice, Modal, Menu, Setting, ButtonComponent, PluginSettingTab, MarkdownRenderer, setIcon, getIcon, loadPrism, normalizePath, getAllTags };
