"use strict";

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

module.exports = {
  Events,
  MarkdownRenderChild,
  MarkdownView,
  Modal,
  Notice,
  Plugin,
  PluginSettingTab,
  Setting,
  Vault
};
