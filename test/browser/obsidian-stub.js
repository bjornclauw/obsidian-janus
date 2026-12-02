// Minimal browser stand-in for the `obsidian` module, enough to run Janus's renderer.
class Events {
  constructor() { this.refs = []; }
  on(name, handler) { const ref = { name, handler, emitter: this }; this.refs.push(ref); return ref; }
  offref(ref) { this.refs = this.refs.filter(r => r !== ref); }
}
class Plugin {
  constructor(app, manifest) { this.app = app; this.manifest = manifest; }
  addCommand() {} addSettingTab() {} registerEvent() {}
  registerMarkdownCodeBlockProcessor(lang, cb) { window.__processor = cb; }
  async loadData() { return null; }
  async saveData() {}
}
class MarkdownRenderChild {
  constructor(el) { this.containerEl = el; }
  unload() { if (this.onunload) this.onunload(); }
}
class MarkdownView {}
class Notice { constructor(m) { window.__notices = (window.__notices || []).concat(m); } }
class Modal { constructor(app) { this.app = app; } open() {} close() {} }
class Menu {}
class Setting {}
class ButtonComponent {}
class PluginSettingTab {}
function setIcon(el, name) { el.dataset.icon = name; }
function getAllTags() { return null; }
module.exports = { Events, Plugin, MarkdownRenderChild, MarkdownView, Notice, Modal, Menu, Setting, ButtonComponent, PluginSettingTab, setIcon, getAllTags };
