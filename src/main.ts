import { MarkdownRenderChild, MarkdownView, Notice, Plugin } from "obsidian";
import type {
  MarkdownPostProcessorContext,
  TAbstractFile,
  TFile,
  TFolder
} from "obsidian";
import { UiBridgeConfirmModal } from "./confirm";
import {
  DEFAULT_SETTINGS,
  ID_RE,
  WIDGET_ROOT,
  extensionOf,
  hashString,
  humanizeWidgetId,
  insertWidgetName,
  isEventName,
  isInFolders,
  isRecord,
  localIsoDate,
  parseConfig,
  parseDateValue,
  parseExtensionList,
  parseFileNameDate,
  parseFolderList,
  readExpectedMtime,
  safePath,
  toPlainFrontmatter,
  utf8Bytes
} from "./core";
import { UiBridgeSettingTab } from "./settings";
import type { SettingsHost } from "./settings";
import type {
  ApiContext,
  EventName,
  EventRegistration,
  FileInfo,
  MoveResult,
  NoteInfo,
  PlainFrontmatter,
  ReadManyItem,
  StatResult,
  UiBridgeSettings,
  WidgetConfig,
  WriteResult
} from "./types";

interface StateEntry {
  value: unknown;
}

interface WidgetEntry {
  id: string;
  title: string;
  description: string;
  icon: string;
}

interface WindowListenerEntry {
  type: string;
  listener: EventListenerOrEventListenerObject;
  options?: boolean | AddEventListenerOptions;
}

function isFile(file: TAbstractFile): file is TFile {
  return "extension" in file;
}

function isFolder(file: TAbstractFile): file is TFolder {
  return "children" in file;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export default class UiBridgePlugin extends Plugin implements SettingsHost {
  settings: UiBridgeSettings = { ...DEFAULT_SETTINGS };

  private writeFolders: string[] = [];
  private writeExtensions: string[] = [];
  private readExtensions: string[] = [];
  private writeFoldersInvalid = false;
  private maxWriteBytes: number = DEFAULT_SETTINGS.maxWriteBytes;
  private stateStore = new Map<string, StateEntry>();

  async onload(): Promise<void> {
    await this.loadSettings();
    this.stateStore = new Map();
    this.addSettingTab(new UiBridgeSettingTab(this.app, this));

    this.registerMarkdownCodeBlockProcessor("ui", (source, el, ctx) => {
      void this.renderWidget(source, el, ctx);
    });

    this.addCommand({
      id: "ui-bridge-reload-current-note",
      name: "UI Bridge: herlaad huidige notitie",
      callback: () => this.app.workspace.getActiveViewOfType(MarkdownView)?.previewMode?.rerender?.()
    });

    console.log("UI Bridge loaded");
  }

  onunload(): void {
    this.stateStore.clear();
  }

  async loadSettings(): Promise<void> {
    const data = (await this.loadData()) as Partial<UiBridgeSettings> | null;
    this.settings = Object.assign({}, DEFAULT_SETTINGS, data ?? {});
    this.writeFoldersInvalid = false;
    try {
      this.writeFolders = parseFolderList(this.settings.writeFolders);
    } catch (error) {
      this.writeFolders = [];
      this.writeFoldersInvalid = true;
      console.warn("UI Bridge: ongeldige schrijfmappen-instelling:", errorMessage(error));
    }
    try {
      this.writeExtensions = parseExtensionList(this.settings.writeExtensions);
    } catch {
      this.writeExtensions = parseExtensionList(DEFAULT_SETTINGS.writeExtensions);
    }
    if (!this.writeExtensions.length) this.writeExtensions = parseExtensionList(DEFAULT_SETTINGS.writeExtensions);
    try {
      this.readExtensions = parseExtensionList(this.settings.readExtensions);
    } catch {
      this.readExtensions = parseExtensionList(DEFAULT_SETTINGS.readExtensions);
    }
    if (!this.readExtensions.length) this.readExtensions = parseExtensionList(DEFAULT_SETTINGS.readExtensions);
    const max = Number(this.settings.maxWriteBytes);
    this.maxWriteBytes = Number.isFinite(max)
      ? Math.max(1024, Math.min(10485760, Math.round(max)))
      : DEFAULT_SETTINGS.maxWriteBytes;
  }

  async saveSettings(): Promise<void> {
    await this.saveData(this.settings);
    await this.loadSettings();
  }

  async renderWidget(source: string, el: HTMLElement, ctx: MarkdownPostProcessorContext): Promise<void> {
    if (!source.trim()) {
      await this.renderWidgetPicker(el, ctx);
      return;
    }

    const { widget, config } = parseConfig(source);
    if (!ID_RE.test(widget)) {
      el.createEl("div", { text: "UI Bridge: ongeldige widgetnaam.", cls: "ui-bridge-error" });
      return;
    }

    const base = `${WIDGET_ROOT}/${widget}`;
    try {
      const [html, css, js] = await Promise.all([
        this.readWidgetFile(`${base}/index.html`),
        this.readWidgetFile(`${base}/style.css`),
        this.readWidgetFile(`${base}/script.js`)
      ]);

      const template = new DOMParser().parseFromString(html, "text/html");
      template.querySelectorAll("script").forEach(script => script.remove());
      const bodyContent = template.body ? template.body.innerHTML : "";

      const host = el.createDiv({ cls: "ui-bridge-widget" });
      const shadow = host.attachShadow({ mode: "open" });

      const styleEl = document.createElement("style");
      styleEl.textContent = ":host{display:block}\nhtml,body{display:block;margin:0;padding:0;}\n" + css;
      shadow.append(styleEl);

      const htmlEl = document.createElement("html");
      const headEl = document.createElement("head");
      const bodyEl = document.createElement("body");
      bodyEl.className = document.body.className;
      htmlEl.append(headEl, bodyEl);
      bodyEl.innerHTML = bodyContent;
      shadow.append(htmlEl);

      const instanceKey = `${ctx.sourcePath}::${hashString(source)}`;
      const apiContext: ApiContext = { sourcePath: ctx.sourcePath, instanceKey };
      const activeEvents = new Set<EventRegistration>();
      const windowListeners = new Set<WindowListenerEntry>();
      const unloadCallbacks = new Set<() => void>();

      const api = this.createWidgetApi(widget, config, apiContext, activeEvents, unloadCallbacks);
      const scopedDocument = this.createScopedDocument(shadow, htmlEl, headEl, bodyEl);
      const scopedWindow = this.createScopedWindow(scopedDocument, api, windowListeners);

      const child = new MarkdownRenderChild(el);
      child.onunload = () => {
        for (const callback of unloadCallbacks) {
          try {
            callback();
          } catch (error) {
            console.error("UI Bridge unload handler error:", error);
          }
        }
        unloadCallbacks.clear();
        for (const entry of activeEvents) entry.emitter.offref(entry.ref);
        activeEvents.clear();
        for (const item of windowListeners) window.removeEventListener(item.type, item.listener, item.options);
        windowListeners.clear();
        host.remove();
      };
      ctx.addChild(child);

      try {
        const runner = new Function("ui", "root", "host", "document", "window", js);
        runner(api, shadow, host, scopedDocument, scopedWindow);
      } catch (error) {
        host.createEl("div", {
          text: `UI Bridge – ${widget}: ${errorMessage(error)}`,
          cls: "ui-bridge-error"
        });
        console.error("UI Bridge widget error:", widget, error);
      }
    } catch (error) {
      el.createEl("div", {
        text: `UI Bridge – ${widget}: ${errorMessage(error)}`,
        cls: "ui-bridge-error"
      });
      console.error("UI Bridge widget error:", widget, error);
    }
  }

  private async renderWidgetPicker(el: HTMLElement, ctx: MarkdownPostProcessorContext): Promise<void> {
    const picker = el.createDiv({ cls: "ui-picker" });
    const head = picker.createDiv({ cls: "ui-picker-head" });
    head.createDiv({ cls: "ui-picker-title", text: "Kies een widget" });
    const sub = head.createDiv({ cls: "ui-picker-sub", text: "Selecteer een template voor dit codeblock." });
    const count = sub.createEl("span", { cls: "ui-picker-count" });
    const grid = picker.createDiv({ cls: "ui-picker-grid" });
    const message = picker.createDiv({ cls: "ui-picker-msg" });
    message.textContent = "Laden…";

    try {
      const widgets = await this.listWidgets();
      count.textContent = ` · ${widgets.length} beschikbaar`;
      if (!widgets.length) {
        message.textContent = "Geen widgets gevonden in _UI/widgets.";
        return;
      }
      message.textContent = "";
      for (const widget of widgets) {
        const button = grid.createEl("button", { cls: "ui-picker-card" });
        button.type = "button";
        const iconText = widget.icon || widget.title.charAt(0).toUpperCase();
        button.createEl("span", {
          cls: `ui-picker-icon${widget.icon ? "" : " is-fallback"}`,
          text: iconText
        });
        const body = button.createDiv({ cls: "ui-picker-body" });
        body.createDiv({ cls: "ui-picker-name", text: widget.title });
        if (widget.description) {
          body.createDiv({ cls: "ui-picker-desc", text: widget.description });
        }
        button.addEventListener("click", () => {
          void this.chooseWidget(ctx, el, widget.id, button, message);
        });
      }
    } catch (error) {
      message.textContent = `Widgets laden mislukt: ${errorMessage(error)}`;
    }
  }

  private async listWidgets(): Promise<WidgetEntry[]> {
    const root = this.app.vault.getAbstractFileByPath(WIDGET_ROOT);
    if (!root || !isFolder(root)) return [];

    const entries = await Promise.all(root.children.map(async child => {
      if (isFile(child) || !ID_RE.test(child.name)) return null;
      const base = `${WIDGET_ROOT}/${child.name}`;
      const index = this.app.vault.getAbstractFileByPath(`${base}/index.html`);
      const style = this.app.vault.getAbstractFileByPath(`${base}/style.css`);
      const script = this.app.vault.getAbstractFileByPath(`${base}/script.js`);
      if (!index || !isFile(index) || !style || !isFile(style) || !script || !isFile(script)) return null;

      let title = humanizeWidgetId(child.name);
      let description = "";
      let icon = "";
      try {
        const doc = new DOMParser().parseFromString(await this.app.vault.cachedRead(index), "text/html");
        title = doc.title.trim() || title;
        description = doc.querySelector('meta[name="description"]')?.getAttribute("content")?.trim() ?? "";
        icon = doc.querySelector('meta[name="icon"]')?.getAttribute("content")?.trim() || "";
      } catch {
        // Keep the fallback metadata.
      }
      return { id: child.name, title, description, icon };
    }));

    return entries
      .filter((entry): entry is WidgetEntry => entry !== null)
      .sort((left, right) => left.title.localeCompare(right.title));
  }

  private async chooseWidget(
    ctx: MarkdownPostProcessorContext,
    el: HTMLElement,
    widgetId: string,
    button: HTMLButtonElement,
    message: HTMLElement
  ): Promise<void> {
    const picker = button.closest(".ui-picker");
    const setDisabled = (disabled: boolean): void => {
      picker?.querySelectorAll<HTMLButtonElement>("button").forEach(item => {
        item.disabled = disabled;
      });
    };
    setDisabled(true);
    message.textContent = "Toevoegen…";

    const info = ctx.getSectionInfo(el);
    if (!info) {
      message.textContent = "Kon de codeblock niet vinden; typ de widgetnaam handmatig.";
      setDisabled(false);
      return;
    }

    const file = this.app.vault.getAbstractFileByPath(ctx.sourcePath);
    if (!file || !isFile(file) || file.extension !== "md") {
      message.textContent = "Kon de notitie niet vinden; typ de widgetnaam handmatig.";
      setDisabled(false);
      return;
    }

    try {
      await this.app.vault.process(file, content => {
        const next = insertWidgetName(content, info.lineStart, widgetId);
        if (next === null) throw new Error("BLOCK_NOT_FOUND");
        return next;
      });
      message.textContent = "Widget toegevoegd.";
    } catch (error) {
      message.textContent = errorMessage(error) === "BLOCK_NOT_FOUND"
        ? "Kon de codeblock niet aanpassen; typ de widgetnaam handmatig."
        : `Toevoegen mislukt: ${errorMessage(error)}`;
      setDisabled(false);
    }
  }

  private createWidgetApi(
    widget: string,
    config: WidgetConfig,
    context: ApiContext,
    activeEvents: Set<EventRegistration>,
    unloadCallbacks: Set<() => void>
  ): Record<string, unknown> {
    const call = (method: string, args: unknown[]): Promise<unknown> =>
      this.executeApi(method, args, context);

    const events = {
      on: (name: string, handler: (payload: Record<string, unknown>) => void): (() => void) => {
        if (!isEventName(name)) throw new Error(`EVENT_INVALID: ${name}`);
        if (typeof handler !== "function") throw new Error("EVENT_HANDLER_INVALID: handler moet een functie zijn.");
        const registration = this.attachVaultEvent(name, payload => {
          try {
            handler(payload);
          } catch (error) {
            console.error("UI Bridge event handler error:", error);
          }
        });
        activeEvents.add(registration);
        return () => {
          if (activeEvents.delete(registration)) registration.emitter.offref(registration.ref);
        };
      }
    };

    return {
      context: Object.freeze({
        widget,
        sourcePath: context.sourcePath,
        config: Object.freeze({ ...config })
      }),
      onUnload: (callback: () => void): (() => void) => {
        if (typeof callback !== "function") throw new Error("EVENT_HANDLER_INVALID: callback moet een functie zijn.");
        unloadCallbacks.add(callback);
        return () => {
          unloadCallbacks.delete(callback);
        };
      },
      vault: {
        listNotes: (folder?: unknown, options?: unknown) => call("vault.listNotes", [folder ?? "", options ?? {}]),
        listFiles: (folder?: unknown, options?: unknown) => call("vault.listFiles", [folder ?? "", options ?? {}]),
        read: (path: unknown) => call("vault.read", [path]),
        readMany: (paths: unknown) => call("vault.readMany", [paths]),
        readJSON: (path: unknown) => call("vault.readJSON", [path]),
        stat: (path: unknown) => call("vault.stat", [path]),
        exists: (path: unknown) => call("vault.exists", [path]),
        create: (path: unknown, content: unknown) => call("vault.create", [path, content == null ? "" : String(content)]),
        write: (path: unknown, content: unknown, options?: unknown) => call("vault.write", [path, content == null ? "" : String(content), options ?? {}]),
        append: (path: unknown, text: unknown) => call("vault.append", [path, text == null ? "" : String(text)]),
        prepend: (path: unknown, text: unknown) => call("vault.prepend", [path, text == null ? "" : String(text)]),
        createFolder: (path: unknown) => call("vault.createFolder", [path]),
        move: (path: unknown, newPath: unknown) => call("vault.move", [path, newPath]),
        delete: (path: unknown) => call("vault.delete", [path]),
        writeJSON: (path: unknown, value: unknown, options?: unknown) => call("vault.writeJSON", [path, value, options ?? {}])
      },
      frontmatter: {
        get: (path?: unknown) => call("frontmatter.get", [path ?? context.sourcePath]),
        update: (path: unknown, patch: unknown) => call("frontmatter.update", [path ?? context.sourcePath, patch])
      },
      navigation: {
        open: (path: unknown, options?: unknown) => call("navigation.open", [path, options ?? {}])
      },
      dates: {
        today: () => call("dates.today", [])
      },
      events,
      state: {
        get: (key: unknown) => call("state.get", [key]),
        set: (key: unknown, value: unknown) => call("state.set", [key, value]),
        delete: (key: unknown) => call("state.delete", [key]),
        clear: () => call("state.clear", [])
      },
      ui: {
        notify: (message: unknown) => call("ui.notify", [String(message)]),
        confirm: (message: unknown) => call("ui.confirm", [String(message)]),
        resize: (_height?: unknown): void => {}
      }
    };
  }

  private createScopedDocument(
    shadow: ShadowRoot,
    htmlEl: HTMLElement,
    headEl: HTMLElement,
    bodyEl: HTMLElement
  ): Document {
    return new Proxy(document, {
      get: (target, property) => {
        switch (property) {
          case "body":
            return bodyEl;
          case "documentElement":
            return htmlEl;
          case "head":
            return headEl;
          case "readyState":
            return "complete";
          case "getElementById":
            return (id: string): HTMLElement | null => shadow.querySelector<HTMLElement>(`#${CSS.escape(id)}`);
          case "querySelector":
            return (selector: string): Element | null => shadow.querySelector(selector);
          case "querySelectorAll":
            return (selector: string): NodeListOf<Element> => shadow.querySelectorAll(selector);
          case "getElementsByClassName":
            return (name: string): NodeListOf<Element> => shadow.querySelectorAll(`.${CSS.escape(name)}`);
          case "getElementsByTagName":
            return (name: string): NodeListOf<Element> => shadow.querySelectorAll(name);
          case "addEventListener":
            return (
              type: string,
              listener: EventListenerOrEventListenerObject,
              options?: boolean | AddEventListenerOptions
            ): void => {
              if (type === "DOMContentLoaded") {
                const event = new Event("DOMContentLoaded");
                Promise.resolve().then(() => {
                  if (typeof listener === "function") listener.call(shadow, event);
                  else listener.handleEvent(event);
                });
                return;
              }
              shadow.addEventListener(type, listener, options);
            };
          case "removeEventListener":
            return (
              type: string,
              listener: EventListenerOrEventListenerObject,
              options?: boolean | EventListenerOptions
            ): void => shadow.removeEventListener(type, listener, options);
          default: {
            const value = Reflect.get(target, property, target);
            return typeof value === "function" ? value.bind(target) : value;
          }
        }
      },
      set: (target, property, value) => {
        if (property === "body" || property === "documentElement" || property === "head") return true;
        return Reflect.set(target, property, value, target);
      }
    }) as Document;
  }

  private createScopedWindow(
    scopedDocument: Document,
    api: Record<string, unknown>,
    windowListeners: Set<WindowListenerEntry>
  ): Window {
    return new Proxy(window, {
      get: (target, property) => {
        if (property === "document") return scopedDocument;
        if (property === "ui") return api;
        if (property === "parent" || property === "top") return target;
        if (property === "addEventListener") {
          return (
            type: string,
            listener: EventListenerOrEventListenerObject,
            options?: boolean | AddEventListenerOptions
          ): void => {
            if (type === "DOMContentLoaded") {
              const event = new Event("DOMContentLoaded");
              Promise.resolve().then(() => {
                if (typeof listener === "function") listener.call(target, event);
                else listener.handleEvent(event);
              });
              return;
            }
            windowListeners.add({ type, listener, options });
            target.addEventListener(type, listener, options);
          };
        }
        if (property === "removeEventListener") {
          return (
            type: string,
            listener: EventListenerOrEventListenerObject,
            options?: boolean | EventListenerOptions
          ): void => {
            for (const item of windowListeners) {
              if (item.type === type && item.listener === listener) windowListeners.delete(item);
            }
            target.removeEventListener(type, listener, options);
          };
        }
        const value = Reflect.get(target, property, target);
        return typeof value === "function" ? value.bind(target) : value;
      },
      set: (target, property, value) => {
        if (property === "document" || property === "ui" || property === "parent" || property === "top") return true;
        return Reflect.set(target, property, value, target);
      }
    }) as Window;
  }

  private attachVaultEvent(
    name: EventName,
    handler: (payload: Record<string, unknown>) => void
  ): EventRegistration {
    switch (name) {
      case "modify": {
        const emitter = this.app.vault;
        return { emitter, ref: emitter.on("modify", (file: TAbstractFile) => handler({ path: file.path })) };
      }
      case "create": {
        const emitter = this.app.vault;
        return { emitter, ref: emitter.on("create", (file: TAbstractFile) => handler({ path: file.path })) };
      }
      case "delete": {
        const emitter = this.app.vault;
        return { emitter, ref: emitter.on("delete", (file: TAbstractFile) => handler({ path: file.path })) };
      }
      case "rename": {
        const emitter = this.app.vault;
        return {
          emitter,
          ref: emitter.on("rename", (file: TAbstractFile, oldPath: string) => handler({ path: file.path, oldPath }))
        };
      }
      case "metadata": {
        const emitter = this.app.metadataCache;
        return { emitter, ref: emitter.on("changed", (file: TFile) => handler({ path: file.path })) };
      }
      default:
        throw new Error(`EVENT_INVALID: ${String(name)}`);
    }
  }

  private async readWidgetFile(path: string): Promise<string> {
    const file = this.app.vault.getAbstractFileByPath(path);
    if (!file || !isFile(file)) throw new Error(`WIDGET_FILE_MISSING: ${path}`);
    return this.app.vault.cachedRead(file);
  }

  private async executeApi(method: string, args: unknown[], context: ApiContext): Promise<unknown> {
    switch (method) {
      case "dates.today":
        return localIsoDate();

      case "vault.listNotes":
        return this.listNotes(args[0], args[1]);

      case "vault.listFiles":
        return this.listFiles(args[0], args[1]);

      case "vault.read":
        return this.readText(args[0]);

      case "vault.readMany":
        return this.readMany(args[0]);

      case "vault.readJSON":
        return this.readJson(args[0]);

      case "vault.stat":
        return this.statFile(args[0]);

      case "vault.exists":
        return this.existsFile(args[0]);

      case "vault.create":
        return this.createFile(args[0], this.expectString(args[1], "content"));

      case "vault.write":
        return this.writeFile(args[0], this.expectString(args[1], "content"), args[2]);

      case "vault.append":
        return this.editFile(args[0], this.expectString(args[1], "text"), false);

      case "vault.prepend":
        return this.editFile(args[0], this.expectString(args[1], "text"), true);

      case "vault.createFolder":
        return this.createFolder(args[0]);

      case "vault.move":
        return this.moveFile(args[0], args[1]);

      case "vault.delete":
        return this.deleteFile(args[0]);

      case "vault.writeJSON":
        return this.writeJson(args[0], args[1], args[2]);

      case "frontmatter.get": {
        const path = safePath(args[0] || context.sourcePath);
        const file = this.requireMarkdownFile(path);
        return toPlainFrontmatter(this.app.metadataCache.getFileCache(file));
      }

      case "frontmatter.update": {
        const path = this.assertWritableMarkdown(args[0] || context.sourcePath);
        const patch = args[1];
        if (!isRecord(patch)) {
          throw new Error("ARGS_INVALID: frontmatter-update verwacht een object.");
        }
        const keys = Object.keys(patch);
        if (keys.length > 30) throw new Error("ARGS_INVALID: te veel frontmatter-velden in één update.");
        const file = this.requireMarkdownFile(path);
        for (const key of keys) {
          if (!/^[a-zA-Z0-9_-]{1,64}$/.test(key)) throw new Error(`ARGS_INVALID: ongeldige propertynaam: ${key}`);
          if (key === "__proto__" || key === "constructor" || key === "prototype") {
            throw new Error(`ARGS_INVALID: gereserveerde propertynaam: ${key}`);
          }
        }
        await this.app.fileManager.processFrontMatter(file, frontmatter => {
          for (const [key, value] of Object.entries(patch)) {
            if (value === null) delete frontmatter[key];
            else frontmatter[key] = value;
          }
        });
        return toPlainFrontmatter(this.app.metadataCache.getFileCache(file));
      }

      case "navigation.open": {
        const path = safePath(args[0]);
        const file = this.requireMarkdownFile(path);
        const options = isRecord(args[1]) ? args[1] : {};
        const leaf = this.app.workspace.getLeaf(options.newPane ? "split" : false);
        await leaf.openFile(file);
        return true;
      }

      case "ui.notify":
        new Notice(String(args[0] ?? "").slice(0, 1000));
        return true;

      case "ui.confirm":
        return this.confirm(String(args[0] ?? "").slice(0, 500));

      case "state.get":
        return this.stateGet(args[0], context);

      case "state.set":
        return this.stateSet(args[0], args[1], context);

      case "state.delete":
        return this.stateDelete(args[0], context);

      case "state.clear":
        return this.stateClear(context);

      default:
        throw new Error(`UNKNOWN_METHOD: ${method}`);
    }
  }

  private expectString(value: unknown, name: string): string {
    if (typeof value !== "string") throw new Error(`ARGS_INVALID: ${name} moet tekst zijn.`);
    return value;
  }

  private assertSize(content: string): void {
    const bytes = utf8Bytes(content);
    if (bytes > this.maxWriteBytes) {
      throw new Error(`WRITE_TOO_LARGE: ${bytes} bytes is meer dan ${this.maxWriteBytes}.`);
    }
  }

  private assertWritePolicy(path: unknown, requireMarkdown = false): string {
    const normalized = safePath(path);
    if (this.writeFoldersInvalid) {
      throw new Error("WRITE_POLICY_INVALID: de schrijfmappen-instelling is ongeldig; corrigeer ze in de plugin-instellingen.");
    }
    const extension = extensionOf(normalized);
    if (requireMarkdown && extension !== "md") {
      throw new Error(`WRITE_EXTENSION_DENIED: deze actie vereist een .md-bestand (${normalized}).`);
    }
    if (!this.writeExtensions.includes(extension)) {
      throw new Error(`WRITE_EXTENSION_DENIED: .${extension || "(geen)"} is niet toegestaan. Toegestaan: ${this.writeExtensions.join(", ")}.`);
    }
    if (!isInFolders(normalized, this.writeFolders)) {
      throw new Error(`WRITE_FOLDER_DENIED: ${normalized} valt buiten de schrijfmappen.`);
    }
    return normalized;
  }

  private assertWriteFolder(path: unknown): string {
    const normalized = safePath(path);
    if (this.writeFoldersInvalid) {
      throw new Error("WRITE_POLICY_INVALID: de schrijfmappen-instelling is ongeldig; corrigeer ze in de plugin-instellingen.");
    }
    if (!isInFolders(normalized, this.writeFolders)) {
      throw new Error(`WRITE_FOLDER_DENIED: ${normalized} valt buiten de schrijfmappen.`);
    }
    return normalized;
  }

  private assertWritableMarkdown(path: unknown): string {
    return this.assertWritePolicy(path, true);
  }

  private assertReadable(path: unknown): string {
    const normalized = safePath(path);
    const extension = extensionOf(normalized);
    if (!this.readExtensions.includes(extension)) {
      throw new Error(`READ_EXTENSION_DENIED: .${extension || "(geen)"} is niet toegestaan. Toegestaan: ${this.readExtensions.join(", ")}.`);
    }
    return normalized;
  }

  private requireFile(path: string): TFile {
    const file = this.app.vault.getAbstractFileByPath(path);
    if (!file || !isFile(file)) throw new Error(`NOT_FOUND: ${path}`);
    return file;
  }

  private requireMarkdownFile(path: string): TFile {
    const file = this.requireFile(path);
    if (file.extension !== "md") {
      throw new Error(`NOT_FOUND: markdown-notitie niet gevonden: ${path}`);
    }
    return file;
  }

  private folderFilter(root: string, recursive: boolean): (file: TFile) => boolean {
    return (file: TFile): boolean => {
      if (!root) return recursive ? true : file.parent?.path === "";
      return recursive ? file.path.startsWith(root + "/") : file.parent?.path === root;
    };
  }

  private async listNotes(folder: unknown, options: unknown): Promise<NoteInfo[]> {
    const root = folder ? safePath(folder) : "";
    const opts: Record<string, unknown> = isRecord(options) ? options : {};
    const recursive = opts.recursive !== false;
    const fields = Array.isArray(opts.fields)
      ? opts.fields
        .filter((field): field is string =>
          typeof field === "string"
          && field !== "__proto__"
          && field !== "constructor"
          && field !== "prototype")
        .slice(0, 20)
      : null;
    const dateField = typeof opts.dateField === "string" && opts.dateField ? opts.dateField : "datum";
    const from = opts.from === undefined ? null : parseDateValue(opts.from);
    const to = opts.to === undefined ? null : parseDateValue(opts.to);
    if (opts.from !== undefined && !from) throw new Error("OPTIONS_INVALID: from moet een datum zijn (YYYY-MM-DD).");
    if (opts.to !== undefined && !to) throw new Error("OPTIONS_INVALID: to moet een datum zijn (YYYY-MM-DD).");
    if (from && to && from > to) throw new Error("OPTIONS_INVALID: from ligt na to.");
    const useFileName = opts.useFileName !== false;

    const inFolder = this.folderFilter(root, recursive);
    const matches: Array<{ file: TFile; date: string | null; frontmatter: PlainFrontmatter }> = [];
    for (const file of this.app.vault.getMarkdownFiles()) {
      if (!inFolder(file)) continue;
      const cache = this.app.metadataCache.getFileCache(file);
      let date: string | null = null;
      if (from || to) {
        date = parseDateValue(cache?.frontmatter?.[dateField]);
        if (!date && useFileName) date = parseFileNameDate(file.basename);
        if (from && (!date || date < from)) continue;
        if (to && (!date || date > to)) continue;
      }
      const full = toPlainFrontmatter(cache);
      let frontmatter = full;
      if (fields) {
        frontmatter = {};
        for (const key of fields) {
          if (key in full) frontmatter[key] = full[key];
        }
      }
      matches.push({ file, date, frontmatter });
    }

    return matches.map(({ file, date, frontmatter }) => ({
      path: file.path,
      name: file.basename,
      frontmatter,
      ...(date ? { date } : {})
    }));
  }

  private listFiles(folder: unknown, options: unknown): FileInfo[] {
    const root = folder ? safePath(folder) : "";
    const opts: Record<string, unknown> = isRecord(options) ? options : {};
    const recursive = opts.recursive !== false;
    return this.app.vault.getFiles()
      .filter(this.folderFilter(root, recursive))
      .map(file => ({
        path: file.path,
        name: file.name,
        extension: file.extension,
        size: file.stat.size,
        mtime: file.stat.mtime
      }));
  }

  private async readText(path: unknown): Promise<string> {
    const normalized = this.assertReadable(path);
    const file = this.requireFile(normalized);
    return this.app.vault.cachedRead(file);
  }

  private async readMany(paths: unknown): Promise<ReadManyItem[]> {
    if (!Array.isArray(paths)) throw new Error("ARGS_INVALID: paths moet een lijst zijn.");
    if (paths.length > 200) throw new Error("ARGS_INVALID: maximaal 200 paden per keer.");
    return Promise.all(paths.map(async path => {
      const normalized = this.assertReadable(path);
      const file = this.requireFile(normalized);
      return { path: file.path, content: await this.app.vault.cachedRead(file) };
    }));
  }

  private async readJson(path: unknown): Promise<unknown> {
    const normalized = this.assertReadable(path);
    const content = await this.app.vault.cachedRead(this.requireFile(normalized));
    try {
      return JSON.parse(content) as unknown;
    } catch (error) {
      throw new Error(`JSON_INVALID: ${normalized}: ${errorMessage(error)}`);
    }
  }

  private statFile(path: unknown): StatResult {
    const normalized = safePath(path);
    const file = this.app.vault.getAbstractFileByPath(normalized);
    if (!file) return null;
    if (isFile(file)) {
      return {
        exists: true,
        path: file.path,
        type: "file",
        extension: file.extension,
        size: file.stat.size,
        mtime: file.stat.mtime,
        ctime: file.stat.ctime
      };
    }
    return { exists: true, path: file.path, type: "folder" };
  }

  private existsFile(path: unknown): boolean {
    return !!this.app.vault.getAbstractFileByPath(safePath(path));
  }

  private async ensureFolder(folder: string): Promise<void> {
    if (!folder) return;
    const parts = folder.split("/");
    let current = "";
    for (const part of parts) {
      current = current ? `${current}/${part}` : part;
      const existing = this.app.vault.getAbstractFileByPath(current);
      if (existing) {
        if (isFile(existing)) throw new Error(`PATH_CONFLICT: ${current} is een bestand.`);
        continue;
      }
      await this.app.vault.createFolder(current);
    }
  }

  private async ensureParentFolder(path: string): Promise<void> {
    const parts = path.split("/");
    parts.pop();
    await this.ensureFolder(parts.join("/"));
  }

  private async createFile(path: unknown, content: string): Promise<WriteResult> {
    const normalized = this.assertWritePolicy(path);
    this.assertSize(content);
    if (this.app.vault.getAbstractFileByPath(normalized)) {
      throw new Error(`ALREADY_EXISTS: ${normalized}`);
    }
    await this.ensureParentFolder(normalized);
    const file = await this.app.vault.create(normalized, content);
    return { path: file.path, mtime: file.stat.mtime, created: true };
  }

  private async writeFile(
    path: unknown,
    content: string,
    options: unknown
  ): Promise<WriteResult> {
    const normalized = this.assertWritePolicy(path);
    this.assertSize(content);
    const expected = readExpectedMtime(options);
    const existing = this.app.vault.getAbstractFileByPath(normalized);
    if (existing && !isFile(existing)) throw new Error(`PATH_IS_FOLDER: ${normalized}`);
    if (existing) {
      await this.app.vault.process(existing, () => {
        if (expected !== null && existing.stat.mtime !== expected) {
          throw new Error(`CONFLICT: ${normalized} is gewijzigd (verwacht ${expected}, nu ${existing.stat.mtime}).`);
        }
        return content;
      });
      return { path: normalized, mtime: existing.stat.mtime, created: false };
    }
    if (expected !== null) throw new Error(`CONFLICT: ${normalized} bestaat niet meer.`);
    await this.ensureParentFolder(normalized);
    const file = await this.app.vault.create(normalized, content);
    return { path: file.path, mtime: file.stat.mtime, created: true };
  }

  private async editFile(
    path: unknown,
    text: string,
    prepend: boolean
  ): Promise<WriteResult> {
    const normalized = this.assertWritePolicy(path);
    this.assertSize(text);
    const existing = this.app.vault.getAbstractFileByPath(normalized);
    if (existing && !isFile(existing)) throw new Error(`PATH_IS_FOLDER: ${normalized}`);
    if (!existing) {
      await this.ensureParentFolder(normalized);
      const file = await this.app.vault.create(normalized, text);
      return { path: file.path, mtime: file.stat.mtime, created: true };
    }
    await this.app.vault.process(existing, data => prepend ? text + data : data + text);
    return { path: normalized, mtime: existing.stat.mtime, created: false };
  }

  private async writeJson(
    path: unknown,
    value: unknown,
    options: unknown
  ): Promise<WriteResult> {
    let json: string | undefined;
    try {
      json = JSON.stringify(value, null, 2);
    } catch (error) {
      throw new Error(`ARGS_INVALID: waarde is niet als JSON op te slaan: ${errorMessage(error)}`);
    }
    if (json === undefined) throw new Error("ARGS_INVALID: waarde is niet als JSON op te slaan.");
    return this.writeFile(path, json + "\n", options);
  }

  private async createFolder(path: unknown): Promise<{ path: string }> {
    const normalized = this.assertWriteFolder(path);
    await this.ensureFolder(normalized);
    return { path: normalized };
  }

  private async moveFile(path: unknown, newPath: unknown): Promise<MoveResult> {
    const from = safePath(path);
    const to = this.assertWritePolicy(newPath);
    const file = this.requireFile(from);
    if (this.app.vault.getAbstractFileByPath(to)) throw new Error(`ALREADY_EXISTS: ${to}`);
    await this.ensureParentFolder(to);
    await this.app.fileManager.renameFile(file, to);
    return { path: to, oldPath: from };
  }

  private async deleteFile(path: unknown): Promise<boolean> {
    const normalized = this.assertWriteFolder(path);
    const file = this.requireFile(normalized);
    if (this.settings.confirmDelete) {
      const ok = await this.confirm(`Naar de prullenbak verplaatsen?\n\n${normalized}`);
      if (!ok) throw new Error("CANCELLED: verwijderen geannuleerd.");
    }
    try {
      await this.app.vault.trash(file, true);
    } catch {
      await this.app.vault.trash(file, false);
    }
    return true;
  }

  private confirm(message: string): Promise<boolean> {
    return new Promise(resolve => {
      new UiBridgeConfirmModal(this.app, message, resolve).open();
    });
  }

  private stateKey(context: ApiContext, key: unknown): string {
    if (typeof key !== "string" || !key.trim() || key.length > 64) {
      throw new Error("STATE_KEY_INVALID: key moet 1-64 tekens tekst zijn.");
    }
    return `${context.instanceKey}::${key}`;
  }

  private stateGet(key: unknown, context: ApiContext): unknown {
    const entry = this.stateStore.get(this.stateKey(context, key));
    return entry ? entry.value : null;
  }

  private stateSet(key: unknown, value: unknown, context: ApiContext): boolean {
    const fullKey = this.stateKey(context, key);
    let json: string | undefined;
    try {
      json = JSON.stringify(value);
    } catch (error) {
      throw new Error(`STATE_VALUE_INVALID: ${errorMessage(error)}`);
    }
    if (json === undefined) throw new Error("STATE_VALUE_INVALID: waarde is niet serialiseerbaar.");
    if (utf8Bytes(json) > 65536) throw new Error("STATE_VALUE_TOO_LARGE: maximaal 64 KB per waarde.");
    this.stateStore.delete(fullKey);
    this.stateStore.set(fullKey, { value });
    while (this.stateStore.size > 300) {
      const oldest = this.stateStore.keys().next().value;
      if (oldest === undefined) break;
      this.stateStore.delete(oldest);
    }
    return true;
  }

  private stateDelete(key: unknown, context: ApiContext): boolean {
    return this.stateStore.delete(this.stateKey(context, key));
  }

  private stateClear(context: ApiContext): number {
    const prefix = `${context.instanceKey}::`;
    let count = 0;
    for (const key of Array.from(this.stateStore.keys())) {
      if (key.startsWith(prefix)) {
        this.stateStore.delete(key);
        count++;
      }
    }
    return count;
  }
}

export const _internals = {
  parseConfig,
  safePath,
  extensionOf,
  parseExtensionList,
  parseFolderList,
  isInFolders,
  readExpectedMtime,
  utf8Bytes,
  hashString,
  toPlainFrontmatter,
  parseDateValue,
  parseFileNameDate,
  humanizeWidgetId,
  insertWidgetName,
  localIsoDate,
  DEFAULT_SETTINGS
};
