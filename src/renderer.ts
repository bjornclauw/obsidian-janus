import { MarkdownRenderChild, MarkdownView, Notice } from "obsidian";
import type { App, MarkdownPostProcessorContext } from "obsidian";
import type { JanusApi } from "./api";
import {
  ID_RE,
  WIDGET_ROOT,
  errorMessage,
  findInlineBlockAtLine,
  hashString,
  humanizeWidgetId,
  insertInlineMarker,
  insertWidgetName,
  isFile,
  isFolder,
  parseUiBlock,
  replaceUiBlock,
  updateUiConfig,
  widgetBlockSource
} from "./core";
import type { UiConfigPatch } from "./core";
import { SaveWidgetModal } from "./save-widget-modal";
import { saveInlineWidget, slugifyWidgetId, uniqueWidgetId } from "./save-widget";
import type { InlineWidgetMeta } from "./save-widget";
import { parseInlineHtml, resolveInlineAssets, resolveWidgetAssets } from "./inline";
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
  constructor(
    private readonly app: App,
    private readonly getSettings: () => JanusSettings
  ) {}

  async renderWidget(
    source: string,
    el: HTMLElement,
    ctx: MarkdownPostProcessorContext,
    api: JanusApi
  ): Promise<void> {
    const block = parseUiBlock(source);
    if (block.mode === "picker") {
      await this.renderWidgetPicker(el, ctx);
      return;
    }

    if (block.mode === "invalid") {
      this.renderInvalidWidget(el, ctx, block.widget);
      return;
    }

    if (block.mode === "inline") {
      if (this.getSettings().enableInline === false) {
        el.createEl("div", {
          text: "Janus: inline blocks are disabled in settings.",
          cls: "janus-error"
        });
        return;
      }
      try {
        const parsed = parseInlineHtml(block.content);
        const resolved = await resolveInlineAssets(
          this.app,
          parsed,
          this.getSettings().allowLocalAssets !== false
        );
        el.addClass("janus-inline-block");
        this.mount("inline", block.config, source, resolved.markup, resolved.css, resolved.js, el, ctx, api);
        this.addSaveAction(el, ctx, block.content, block.config);
      } catch (error) {
        el.createEl("div", {
          text: `Janus – inline: ${errorMessage(error)}`,
          cls: "janus-error"
        });
        console.error("Janus inline error:", error);
      }
      return;
    }

    const { widget, config } = block;
    const base = `${WIDGET_ROOT}/${widget}`;
    try {
      const [html, css, js] = await Promise.all([
        this.readWidgetFile(`${base}/index.html`),
        this.readWidgetFile(`${base}/style.css`),
        this.readWidgetFile(`${base}/script.js`)
      ]);

      const parsed = parseInlineHtml(html);
      const resolved = await resolveWidgetAssets(
        this.app,
        parsed,
        this.getSettings().allowLocalAssets !== false
      );
      const combinedCss = resolved.css ? `${resolved.css}\n${css}` : css;
      const combinedJs = resolved.js ? `${resolved.js}\n;\n${js}` : js;
      this.mount(widget, config, source, resolved.markup, combinedCss, combinedJs, el, ctx, api);
    } catch (error) {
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
    api: JanusApi
  ): void {
    const host = el.createDiv({ cls: label === "inline" ? "janus-widget janus-inline" : "janus-widget" });
    const shadow = host.attachShadow({ mode: "open" });

    const styleEl = document.createElement("style");
    styleEl.textContent = ":host{display:block}\nhtml,body{display:block;margin:0;padding:0;}\n" + css;
    shadow.append(styleEl);

    const htmlEl = document.createElement("html");
    const headEl = document.createElement("head");
    const bodyEl = document.createElement("body");
    bodyEl.className = document.body.className;
    htmlEl.append(headEl, bodyEl);
    bodyEl.innerHTML = markup;
    shadow.append(htmlEl);

    const instanceKey = `${ctx.sourcePath}::${hashString(source)}`;
    const apiContext: ApiContext = { sourcePath: ctx.sourcePath, instanceKey };
    const activeEvents = new Set<EventRegistration>();
    const windowListeners = new Set<WindowListenerEntry>();
    const unloadCallbacks = new Set<() => void>();

    const widgetApi = api.createWidgetApi(
      label,
      config,
      apiContext,
      activeEvents,
      unloadCallbacks,
      patch => this.setBlockConfig(el, ctx, patch)
    );
    const scopedDocument = createScopedDocument(shadow, htmlEl, headEl, bodyEl);
    const scopedWindow = createScopedWindow(scopedDocument, widgetApi, windowListeners);

    const child = new MarkdownRenderChild(el);
    child.onunload = () => {
      for (const callback of unloadCallbacks) {
        try {
          callback();
        } catch (error) {
          console.error("Janus unload handler error:", error);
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
      runner(widgetApi, shadow, host, scopedDocument, scopedWindow);
    } catch (error) {
      host.createEl("div", {
        text: `Janus – ${label}: ${errorMessage(error)}`,
        cls: "janus-error"
      });
      console.error("Janus widget error:", label, error);
    }
  }

  private async setBlockConfig(
    el: HTMLElement,
    ctx: MarkdownPostProcessorContext,
    patch: UiConfigPatch
  ): Promise<boolean> {
    const info = ctx.getSectionInfo(el);
    if (!info) throw new Error("BLOCK_NOT_FOUND: could not locate the code block.");

    const file = this.app.vault.getAbstractFileByPath(ctx.sourcePath);
    if (!file || !isFile(file) || file.extension !== "md") {
      throw new Error(`NOT_FOUND: ${ctx.sourcePath}`);
    }

    let changed = false;
    await this.app.vault.process(file, content => {
      const next = updateUiConfig(content, info.lineStart, patch);
      if (next === null) throw new Error("BLOCK_NOT_FOUND: could not locate the code block.");
      changed = next !== content;
      return next;
    });
    return changed;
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

  private addSaveAction(
    el: HTMLElement,
    ctx: MarkdownPostProcessorContext,
    source: string,
    config: WidgetConfig
  ): void {
    const actions = el.createDiv({ cls: "janus-inline-actions" });
    const button = actions.createEl("button", {
      text: "Save as widget",
      cls: "janus-inline-save",
      attr: { "aria-label": "Save this inline block as a widget" }
    });
    button.type = "button";
    button.addEventListener("click", () => {
      const info = ctx.getSectionInfo(el);
      const replace = info
        ? (id: string) => this.replaceBlockAt(ctx.sourcePath, info.lineStart, id, config)
        : undefined;
      void this.openSaveWidget(source, ctx.sourcePath, replace);
    });
  }

  async saveInlineFromCommand(): Promise<void> {
    const view = this.app.workspace.getActiveViewOfType(MarkdownView);
    const file = view?.file;
    if (!view || !file) {
      new Notice("Janus: open a note with an inline block.");
      return;
    }

    const found = findInlineBlockAtLine(view.editor.getValue(), view.editor.getCursor().line);
    if (!found) {
      new Notice("Janus: place the cursor in an inline ui block.");
      return;
    }

    await this.openSaveWidget(
      found.content,
      file.path,
      id => this.replaceBlockAt(file.path, found.lineStart, id, found.config)
    );
  }

  private async openSaveWidget(
    source: string,
    sourcePath: string,
    replace?: (id: string) => Promise<void>
  ): Promise<void> {
    let files: { markup: string; css: string; js: string };
    try {
      const parsed = parseInlineHtml(source);
      files = { markup: parsed.saveMarkup, css: parsed.css, js: parsed.js };
    } catch (error) {
      new Notice(`Janus: ${errorMessage(error)}`);
      return;
    }

    new SaveWidgetModal(this.app, {
      meta: this.saveWidgetDefaults(source, sourcePath),
      canReplace: replace !== undefined,
      onSave: async (meta, replaceBlock) => {
        await saveInlineWidget(this.app, meta, files);
        if (replaceBlock && replace) await replace(meta.id);
        new Notice(`Janus: saved widget "${meta.id}".`);
      }
    }).open();
  }

  private saveWidgetDefaults(source: string, sourcePath: string): InlineWidgetMeta {
    const doc = new DOMParser().parseFromString(source, "text/html");
    const noteName = sourcePath.split("/").pop()?.replace(/\.md$/i, "") ?? "";
    const title = doc.title.trim() || noteName || "Inline widget";
    const description = doc.querySelector('meta[name="description"]')?.getAttribute("content")?.trim() ?? "";
    const icon = doc.querySelector('meta[name="icon"]')?.getAttribute("content")?.trim() ?? "";
    return {
      id: uniqueWidgetId(this.app, slugifyWidgetId(title)),
      title,
      description,
      icon
    };
  }

  private async replaceBlockAt(
    sourcePath: string,
    lineStart: number,
    id: string,
    config: WidgetConfig
  ): Promise<void> {
    const file = this.app.vault.getAbstractFileByPath(sourcePath);
    if (!file || !isFile(file) || file.extension !== "md") {
      throw new Error(`NOT_FOUND: ${sourcePath}`);
    }
    const replacement = widgetBlockSource(id, config);
    await this.app.vault.process(file, content => {
      const next = replaceUiBlock(content, lineStart, replacement);
      if (next === null) throw new Error("BLOCK_NOT_FOUND");
      return next;
    });
  }

  private async renderWidgetPicker(el: HTMLElement, ctx: MarkdownPostProcessorContext): Promise<void> {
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
      const widgets = await this.listWidgets();
      count.textContent = ` · ${widgets.length} available`;
      if (!widgets.length) {
        message.textContent = "No widgets found in _UI/widgets.";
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
