"use strict";

// Obsidian provides a window object and a cross-window `instanceOf` helper.
// Node has neither, so the stub supplies just enough of both.
globalThis.window = globalThis;
if (!Object.prototype.instanceOf) {
  Object.defineProperty(Object.prototype, "instanceOf", {
    value(type) { return this instanceof type; },
    configurable: true
  });
}

class Events {
  constructor() {
    this.refs = [];
  }

  on(name, handler) {
    const ref = { name, handler, emitter: this };
    this.refs.push(ref);
    return ref;
  }

  offref(ref) {
    this.refs = this.refs.filter(item => item !== ref);
  }
}

class Plugin {
  constructor(app = {}, manifest = {}) {
    this.app = app;
    this.manifest = manifest;
  }

  addCommand() {}
  addSettingTab() {}
  register() {}
  registerMarkdownCodeBlockProcessor() {}
  registerEvent() {}

  async loadData() {
    return null;
  }

  async saveData() {}
}

class Vault extends Events {
  constructor() {
    super();
    this.files = [];
  }

  getAbstractFileByPath(path) {
    return this.files.find(file => file.path === path) || null;
  }

  getMarkdownFiles() {
    return this.files.filter(file => file.extension === "md");
  }

  getFiles() {
    return this.files.slice();
  }
}

class MarkdownRenderChild {
  constructor(el) {
    this.el = el;
  }
}

class MarkdownView {}

class Notice {
  constructor(message) {
    this.message = message;
  }
}

class Modal {
  constructor(app) {
    this.app = app;
    this.contentEl = {
      empty() {},
      createEl() {
        return {};
      }
    };
  }

  open() {}
  close() {}
}

class PluginSettingTab {
  constructor(app, plugin) {
    this.app = app;
    this.plugin = plugin;
    this.containerEl = {
      empty() {},
      createEl() {
        return { createEl() {} };
      }
    };
  }
}

class Setting {
  setName() {
    return this;
  }

  setDesc() {
    return this;
  }

  addTextArea() {
    return this;
  }

  addText() {
    return this;
  }

  addToggle() {
    return this;
  }

  addButton() {
    return this;
  }
}

function setIcon(el, name) {
  if (!el.dataset) el.dataset = {};
  el.dataset.icon = name;
}

function getIcon() {
  return null;
}

class MarkdownRenderer {
  static async render(app, markdown, el) {
    el.innerHTML = `<p>${markdown}</p>`;
  }

  static async renderMarkdown(markdown, el) {
    el.innerHTML = `<p>${markdown}</p>`;
  }
}

function normalizePath(path) {
  return String(path).replace(/\\/g, "/").replace(/^\/+|\/+$/g, "");
}

function getAllTags(cache) {
  const tags = [];
  for (const tag of cache?.tags ?? []) {
    const value = typeof tag === "string" ? tag : tag.tag;
    if (value) tags.push(value.startsWith("#") ? value : `#${value}`);
  }
  const frontmatter = cache?.frontmatter?.tags;
  if (typeof frontmatter === "string") tags.push(frontmatter.startsWith("#") ? frontmatter : `#${frontmatter}`);
  if (Array.isArray(frontmatter)) {
    for (const tag of frontmatter) {
      if (typeof tag === "string") tags.push(tag.startsWith("#") ? tag : `#${tag}`);
    }
  }
  return tags.length ? [...new Set(tags)] : null;
}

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
  requestUrl,
  Events,
  MarkdownRenderChild,
  MarkdownView,
  Modal,
  Notice,
  Plugin,
  PluginSettingTab,
  Setting,
  Vault,
  MarkdownRenderer,
  getAllTags,
  getIcon,
  loadPrism,
  normalizePath,
  setIcon
};
