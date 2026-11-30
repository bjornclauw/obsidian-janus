import { MarkdownRenderChild } from "obsidian";
import type { App, MarkdownPostProcessorContext } from "obsidian";
import type { JanusApi } from "./api";
import type { WidgetApi } from "./widget-api";
import {
  ID_RE,
  SHADOW_BASE_CSS,
  effectiveVaultRoot,
  errorMessage,
  hashString,
  humanizeWidgetId,
  isFile,
  isFolder,
  vaultPaths
} from "./core";
import {
  blockStateSeed,
  insertInlineMarker,
  insertWidgetName,
  parseUiBlock,
  sameBlockStructure,
  updateUiConfig
} from "./ui-block";
import type { UiConfigPatch } from "./ui-block";
import { InlineSaveController } from "./inline-save";
import { blockKind, blockLabel, chromeEnabled, createBlockChrome } from "./block-chrome";
import { addBlockActions } from "./block-actions";
import { parseInlineHtml, resolveInlineAssets, resolveWidgetAssets, collectAssetPaths } from "./inline";
import type { ApiContext, EventRegistration, JanusSettings, WidgetConfig } from "./types";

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

interface MountedWidget {
  key: string | null;
  host: HTMLElement;
  el: HTMLElement;
  ctx: MarkdownPostProcessorContext;
  source: string;
  config: WidgetConfig;
  assets: string[];
  status: "ok" | "error";
  focused: HTMLElement | null;
  owner: object;
  cleanup: () => void;
  done: boolean;
  orphanTimer?: number;
}

function fireWhenReady(target: EventTarget, listener: EventListenerOrEventListenerObject): void {
  const event = new Event("DOMContentLoaded");
  Promise.resolve().then(() => {
    if (typeof listener === "function") listener.call(target, event);
    else listener.handleEvent(event);
  });
}

function truncate(value: string, max: number): string {
  return value.length <= max ? value : `${value.slice(0, max - 1)}…`;
}

function createScopedDocument(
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
              fireWhenReady(shadow, listener);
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

function createScopedWindow(
  scopedDocument: Document,
  api: WidgetApi,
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
            fireWhenReady(target, listener);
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

export class WidgetRenderer {
  private readonly instances = new Map<string, MountedWidget>();
  private readonly pendingAdopt = new Map<string, number>();

  constructor(
    private readonly app: App,
    private readonly getSettings: () => JanusSettings,
    private readonly save: InlineSaveController
  ) {}

  async renderWidget(
    source: string,
    el: HTMLElement,
    ctx: MarkdownPostProcessorContext,
    api: JanusApi
  ): Promise<void> {
    const block = parseUiBlock(source);
    const widgetsRoot = vaultPaths(effectiveVaultRoot(this.app, this.getSettings().vaultRoot)).widgets;
    if (block.mode === "picker") {
      await this.renderWidgetPicker(el, ctx, widgetsRoot);
      return;
    }

    if (block.mode === "invalid") {
      this.renderInvalidWidget(el, ctx, block.widget);
      return;
    }

    const info = ctx.getSectionInfo(el);
    const key = info ? `${ctx.docId}::${info.lineStart}` : null;
    const instanceKey = `${ctx.sourcePath}::${info ? info.lineStart : ""}::${hashString(blockStateSeed(block))}`;
    const adopted = key ? this.takeAdoption(key, source) : null;
    if (!adopted && key) {
      const stale = this.instances.get(key);
      if (stale) this.cleanEntry(stale);
      this.pendingAdopt.delete(key);
    }

    const chrome = chromeEnabled(block.config)
      ? createBlockChrome(el, blockLabel(block), blockKind(block))
      : null;
    if (chrome) {
      addBlockActions(chrome, {
        app: this.app,
        el,
        ctx,
        source,
        block,
        widgetsRoot,
        save: this.save,
        setConfig: patch => this.setBlockConfig(el, ctx, patch)
      });
      const chromeChild = new MarkdownRenderChild(el);
      chromeChild.onunload = () => chrome.root.remove();
      ctx.addChild(chromeChild);
    }

    if (block.mode === "inline") {
      if (this.getSettings().enableInline === false) {
        chrome?.setError("Inline blocks are disabled in settings.");
        el.createEl("div", {
          text: "Janus: inline blocks are disabled in settings.",
          cls: "janus-error"
        });
        return;
      }
      if (adopted) {
        this.adopt(adopted, el, ctx, source, chrome);
        return;
      }
      try {
        const parsed = parseInlineHtml(block.content);
        const assets = collectAssetPaths(parsed);
        chrome?.setAssets(assets);
        const resolved = await resolveInlineAssets(
          this.app,
          parsed,
          this.getSettings().allowLocalAssets !== false
        );
        const mountError = this.mount("inline", block.config, source, resolved.markup, resolved.css, resolved.js, el, ctx, api, {
          key,
          instanceKey,
          assets
        });
        if (mountError) chrome?.setError(mountError);
        else chrome?.setStatus("ok");
      } catch (error) {
        chrome?.setError(errorMessage(error));
        el.createEl("div", {
          text: `Janus – inline: ${errorMessage(error)}`,
          cls: "janus-error"
        });
        console.error("Janus inline error:", error);
      }
      return;
    }

    const { widget, config } = block;
    if (adopted) {
      this.adopt(adopted, el, ctx, source, chrome);
      return;
    }
    const base = `${widgetsRoot}/${widget}`;
    try {
      const [html, css, js] = await Promise.all([
        this.readWidgetFile(`${base}/index.html`),
        this.readWidgetFile(`${base}/style.css`),
        this.readWidgetFile(`${base}/script.js`)
      ]);

      const parsed = parseInlineHtml(html);
      const assets = collectAssetPaths(parsed);
      chrome?.setAssets(assets);
      const resolved = await resolveWidgetAssets(
        this.app,
        parsed,
        this.getSettings().allowLocalAssets !== false
      );
      const combinedCss = resolved.css ? `${resolved.css}\n${css}` : css;
      const combinedJs = resolved.js ? `${resolved.js}\n;\n${js}` : js;
      const mountError = this.mount(widget, config, source, resolved.markup, combinedCss, combinedJs, el, ctx, api, {
        key,
        instanceKey,
        assets
      });
      if (mountError) chrome?.setError(mountError);
      else chrome?.setStatus("ok");
    } catch (error) {
      chrome?.setError(errorMessage(error));
      el.createEl("div", {
        text: `Janus – ${widget}: ${errorMessage(error)}`,
        cls: "janus-error"
      });
      console.error("Janus widget error:", widget, error);
    }
  }

  private mount(
    label: string,
    config: WidgetConfig,
    source: string,
    markup: string,
    css: string,
    js: string,
    el: HTMLElement,
    ctx: MarkdownPostProcessorContext,
    api: JanusApi,
    options: { key: string | null; instanceKey: string; assets: string[] }
  ): string | null {
    const host = el.createDiv({ cls: label === "inline" ? "janus-widget janus-inline" : "janus-widget" });
    const shadow = host.attachShadow({ mode: "open" });

    const styleEl = document.createElement("style");
    styleEl.textContent = SHADOW_BASE_CSS + css;
    shadow.append(styleEl);

    const htmlEl = document.createElement("html");
    const headEl = document.createElement("head");
    const bodyEl = document.createElement("body");
    bodyEl.className = document.body.className;
    htmlEl.append(headEl, bodyEl);
    bodyEl.innerHTML = markup;
    shadow.append(htmlEl);

    // The renderer updates this object after a config write, so ui.context.config
    // stays current when the mounted widget is carried over instead of remounted.
    const liveConfig: WidgetConfig = { ...config };
    const readonlyConfig = new Proxy(liveConfig, {
      set: () => false,
      deleteProperty: () => false
    });
    const apiContext: ApiContext = { sourcePath: ctx.sourcePath, instanceKey: options.instanceKey };
    const activeEvents = new Set<EventRegistration>();
    const windowListeners = new Set<WindowListenerEntry>();
    const unloadCallbacks = new Set<() => void>();

    const owner = {};
    const entry: MountedWidget = {
      key: options.key,
      host,
      el,
      ctx,
      source,
      config: liveConfig,
      assets: options.assets,
      status: "ok",
      focused: null,
      owner,
      done: false,
      cleanup: () => {
        for (const callback of unloadCallbacks) {
          try {
            callback();
          } catch (error) {
            console.error("Janus unload handler error:", error);
          }
        }
        unloadCallbacks.clear();
        for (const item of activeEvents) item.emitter.offref(item.ref);
        activeEvents.clear();
        for (const item of windowListeners) window.removeEventListener(item.type, item.listener, item.options);
        windowListeners.clear();
        host.remove();
      }
    };
    if (entry.key) this.instances.set(entry.key, entry);

    shadow.addEventListener("focusin", event => {
      if (event.target instanceof HTMLElement) entry.focused = event.target;
    });

    const widgetApi = api.createWidgetApi(
      label,
      readonlyConfig,
      apiContext,
      activeEvents,
      unloadCallbacks,
      patch => this.setBlockConfig(entry.el, entry.ctx, patch, { adopt: true })
    );
    const scopedDocument = createScopedDocument(shadow, htmlEl, headEl, bodyEl);
    const scopedWindow = createScopedWindow(scopedDocument, widgetApi, windowListeners);

    const child = new MarkdownRenderChild(el);
    child.onunload = () => this.unloadInstance(entry, owner);
    ctx.addChild(child);

    try {
      const runner = new Function("ui", "root", "host", "document", "window", js);
      runner(widgetApi, shadow, host, scopedDocument, scopedWindow);
      return null;
    } catch (error) {
      entry.status = "error";
      host.createEl("div", {
        text: `Janus – ${label}: ${errorMessage(error)}`,
        cls: "janus-error"
      });
      console.error("Janus widget error:", label, error);
      return errorMessage(error);
    }
  }

  /** Carry a mounted widget into the re-rendered block after a config-only write. */
  private takeAdoption(key: string, source: string): MountedWidget | null {
    const at = this.pendingAdopt.get(key);
    if (at === undefined) return null;
    this.pendingAdopt.delete(key);
    if (Date.now() - at > 3000) return null;
    const entry = this.instances.get(key);
    if (!entry || entry.done || entry.status !== "ok") return null;
    if (!sameBlockStructure(entry.source, source)) return null;
    return entry;
  }

  private adopt(
    entry: MountedWidget,
    el: HTMLElement,
    ctx: MarkdownPostProcessorContext,
    source: string,
    chrome: ReturnType<typeof createBlockChrome> | null
  ): void {
    if (entry.orphanTimer !== undefined) {
      window.clearTimeout(entry.orphanTimer);
      entry.orphanTimer = undefined;
    }

    const block = parseUiBlock(source);
    const config = block.mode === "inline" || block.mode === "widget" ? block.config : {};
    for (const key of Object.keys(entry.config)) {
      if (!(key in config)) delete entry.config[key];
    }
    Object.assign(entry.config, config);

    const owner = {};
    entry.owner = owner;
    entry.el = el;
    entry.ctx = ctx;
    entry.source = source;

    if (!el.contains(entry.host)) el.append(entry.host);
    const child = new MarkdownRenderChild(el);
    child.onunload = () => this.unloadInstance(entry, owner);
    ctx.addChild(child);

    chrome?.setStatus("ok");
    chrome?.setAssets(entry.assets);

    const active = document.activeElement;
    if (entry.focused && entry.focused.isConnected && (!active || active === document.body)) {
      entry.focused.focus({ preventScroll: true });
    }
  }

  private unloadInstance(entry: MountedWidget, owner: object): void {
    if (entry.done || entry.owner !== owner) return;
    if (entry.key && this.pendingAdopt.has(entry.key)) {
      if (entry.orphanTimer === undefined) {
        entry.orphanTimer = window.setTimeout(() => {
          entry.orphanTimer = undefined;
          if (entry.owner === owner && !entry.done) this.cleanEntry(entry);
        }, 2000);
      }
      return;
    }
    this.cleanEntry(entry);
  }

  private cleanEntry(entry: MountedWidget): void {
    if (entry.done) return;
    entry.done = true;
    if (entry.orphanTimer !== undefined) {
      window.clearTimeout(entry.orphanTimer);
      entry.orphanTimer = undefined;
    }
    entry.cleanup();
    if (entry.key && this.instances.get(entry.key) === entry) this.instances.delete(entry.key);
  }

  /** Remove every mounted widget and pending adoption, e.g. when the plugin unloads. */
  destroy(): void {
    for (const entry of [...this.instances.values()]) this.cleanEntry(entry);
    this.pendingAdopt.clear();
  }

  private async setBlockConfig(
    el: HTMLElement,
    ctx: MarkdownPostProcessorContext,
    patch: UiConfigPatch,
    options: { adopt?: boolean } = {}
  ): Promise<boolean> {
    const info = ctx.getSectionInfo(el);
    if (!info) throw new Error("BLOCK_NOT_FOUND: could not locate the code block.");

    const file = this.app.vault.getAbstractFileByPath(ctx.sourcePath);
    if (!file || !isFile(file) || file.extension !== "md") {
      throw new Error(`NOT_FOUND: ${ctx.sourcePath}`);
    }

    const adoptKey = options.adopt ? `${ctx.docId}::${info.lineStart}` : null;
    const entry = adoptKey ? this.instances.get(adoptKey) : undefined;
    if (adoptKey && entry) this.markPendingAdoption(adoptKey);

    let changed = false;
    try {
      await this.app.vault.process(file, content => {
        const next = updateUiConfig(content, info.lineStart, patch);
        if (next === null) throw new Error("BLOCK_NOT_FOUND: could not locate the code block.");
        changed = next !== content;
        return next;
      });
    } catch (error) {
      if (adoptKey) this.pendingAdopt.delete(adoptKey);
      throw error;
    }
    if (!changed) {
      if (adoptKey) this.pendingAdopt.delete(adoptKey);
      return false;
    }
    if (entry && !entry.done) {
      for (const [key, value] of Object.entries(patch)) {
        if (value === null) delete entry.config[key];
        else entry.config[key] = value;
      }
    }
    return true;
  }

  /** Expect a re-render from this block's own panel write and adopt it. */
  private markPendingAdoption(key: string): void {
    const at = Date.now();
    this.pendingAdopt.set(key, at);
    window.setTimeout(() => {
      if (this.pendingAdopt.get(key) === at) this.pendingAdopt.delete(key);
    }, 3000);
  }

  private renderInvalidWidget(el: HTMLElement, ctx: MarkdownPostProcessorContext, name: string): void {
    const card = el.createDiv({ cls: "janus-error" });
    const shown = name.trim() ? `“${truncate(name.trim(), 80)}” is not a widget name.` : "This block has no widget name.";
    card.createDiv({ text: `Janus: ${shown}` });
    card.createDiv({ text: "Add @inline as the first line to render HTML, CSS or JavaScript here." });
    const button = card.createEl("button", { text: "Add @inline", cls: "janus-error-action" });
    button.type = "button";
    button.addEventListener("click", () => {
      void this.addInlineMarker(el, ctx, button);
    });
  }

  private async addInlineMarker(
    el: HTMLElement,
    ctx: MarkdownPostProcessorContext,
    button: HTMLButtonElement
  ): Promise<void> {
    const info = ctx.getSectionInfo(el);
    if (!info) {
      button.textContent = "Add @inline manually";
      button.disabled = true;
      return;
    }

    const file = this.app.vault.getAbstractFileByPath(ctx.sourcePath);
    if (!file || !isFile(file) || file.extension !== "md") {
      button.textContent = "Could not find the note";
      button.disabled = true;
      return;
    }

    button.disabled = true;
    try {
      await this.app.vault.process(file, content => {
        const next = insertInlineMarker(content, info.lineStart);
        if (next === null) throw new Error("BLOCK_NOT_FOUND");
        return next;
      });
      button.textContent = "Added";
    } catch (error) {
      button.textContent = errorMessage(error) === "BLOCK_NOT_FOUND"
        ? "Could not update the block"
        : "Failed; add @inline manually";
      button.disabled = false;
      console.error("Janus inline marker error:", error);
    }
  }

  private async renderWidgetPicker(
    el: HTMLElement,
    ctx: MarkdownPostProcessorContext,
    widgetsRoot: string
  ): Promise<void> {
    const picker = el.createDiv({ cls: "janus-picker" });
    const head = picker.createDiv({ cls: "janus-picker-head" });
    head.createDiv({ cls: "janus-picker-title", text: "Choose a widget" });
    const sub = head.createDiv({ cls: "janus-picker-sub", text: "Select a template for this code block." });
    const count = sub.createEl("span", { cls: "janus-picker-count" });
    const grid = picker.createDiv({ cls: "janus-picker-grid" });
    const message = picker.createDiv({
      cls: "janus-picker-msg",
      attr: { role: "status", "aria-live": "polite" }
    });
    message.textContent = "Loading…";

    try {
      const widgets = await this.listWidgets(widgetsRoot);
      count.textContent = ` · ${widgets.length} available`;
      if (!widgets.length) {
        message.textContent = `No widgets found in ${widgetsRoot}.`;
        return;
      }
      message.textContent = "";
      for (const widget of widgets) {
        const button = grid.createEl("button", { cls: "janus-picker-card" });
        button.type = "button";
        const iconText = widget.icon || widget.title.charAt(0).toUpperCase();
        button.createEl("span", {
          cls: `janus-picker-icon${widget.icon ? "" : " is-fallback"}`,
          text: iconText
        });
        const body = button.createDiv({ cls: "janus-picker-body" });
        body.createDiv({ cls: "janus-picker-name", text: widget.title });
        if (widget.description) {
          body.createDiv({ cls: "janus-picker-desc", text: widget.description });
        }
        button.addEventListener("click", () => {
          void this.chooseWidget(ctx, el, widget.id, button, message);
        });
      }
    } catch (error) {
      message.textContent = `Failed to load widgets: ${errorMessage(error)}`;
    }
  }

  private async listWidgets(widgetsRoot: string): Promise<WidgetEntry[]> {
    const root = this.app.vault.getAbstractFileByPath(widgetsRoot);
    if (!root || !isFolder(root)) return [];

    const entries = await Promise.all(root.children.map(async child => {
      if (isFile(child) || !ID_RE.test(child.name)) return null;
      const base = `${widgetsRoot}/${child.name}`;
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
    const picker = button.closest(".janus-picker");
    const setDisabled = (disabled: boolean): void => {
      picker?.querySelectorAll<HTMLButtonElement>("button").forEach(item => {
        item.disabled = disabled;
      });
    };
    setDisabled(true);
    message.textContent = "Adding…";

    const info = ctx.getSectionInfo(el);
    if (!info) {
      message.textContent = "Could not find the code block; type the widget name manually.";
      setDisabled(false);
      return;
    }

    const file = this.app.vault.getAbstractFileByPath(ctx.sourcePath);
    if (!file || !isFile(file) || file.extension !== "md") {
      message.textContent = "Could not find the note; type the widget name manually.";
      setDisabled(false);
      return;
    }

    try {
      await this.app.vault.process(file, content => {
        const next = insertWidgetName(content, info.lineStart, widgetId);
        if (next === null) throw new Error("BLOCK_NOT_FOUND");
        return next;
      });
      message.textContent = "Widget added.";
    } catch (error) {
      message.textContent = errorMessage(error) === "BLOCK_NOT_FOUND"
        ? "Could not update the code block; type the widget name manually."
        : `Failed to add: ${errorMessage(error)}`;
      setDisabled(false);
    }
  }

  private async readWidgetFile(path: string): Promise<string> {
    const file = this.app.vault.getAbstractFileByPath(path);
    if (!file || !isFile(file)) throw new Error(`WIDGET_FILE_MISSING: ${path}`);
    return this.app.vault.cachedRead(file);
  }
}
