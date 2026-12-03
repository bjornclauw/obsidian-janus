import { MarkdownRenderChild } from "obsidian";
import type { App, MarkdownPostProcessorContext } from "obsidian";
import type { JanusApi } from "./api";
import type { WidgetApi } from "./widget-api";
import { WidgetPortal } from "./portal";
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
  blockSignature,
  blockStateSeed,
  findBlockAtLine,
  insertInlineMarker,
  insertWidgetName,
  parseBlock,
  updateConfig
} from "./janus-block";
import type { ConfigPatch, ParsedBlock } from "./janus-block";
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

/** The container Obsidian currently renders a mounted widget into. */
interface BlockBinding {
  el: HTMLElement;
  ctx: MarkdownPostProcessorContext;
}

/** A config write this widget made itself, and the block it should produce. */
interface PendingWrite {
  signature: string;
  state: InteractionState | null;
  timer: ReturnType<typeof setTimeout>;
}

/** Focus, selection and inner scroll captured before the note re-renders. */
interface InteractionState {
  active: HTMLElement | null;
  selection: { start: number; end: number; direction: "forward" | "backward" | "none" } | null;
  range: Range | null;
  scroll: Array<{ el: HTMLElement; top: number; left: number }>;
  capturedAt: number;
}

/** How long a widget waits for Obsidian to re-render after its own write. */
const WRITE_WAIT_MS = 4000;
/** How long a detached widget waits to be re-attached before it is cleaned up. */
const PARK_WAIT_MS = 2500;

interface MountedWidget {
  host: HTMLElement;
  cleanup: () => void;
  done: boolean;
  key: string;
  owner: MarkdownRenderChild;
  binding: BlockBinding;
  liveConfig: WidgetConfig;
  pending: PendingWrite[];
  parkTimer: ReturnType<typeof setTimeout> | null;
  assets: string[];
}

interface LoadingShell {
  host: HTMLElement;
  child: MarkdownRenderChild;
  canceled: boolean;
}

/** Explicit `min-height` from block config, or null. */
function configMinHeight(config: WidgetConfig): string | null {
  const value = config["min-height"];
  if (typeof value === "number" && Number.isFinite(value) && value > 0) return `${value}px`;
  if (typeof value === "string" && value.trim()) return value.trim();
  return null;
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
      if (property === "janus") return api;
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
      if (
        property === "document" ||
        property === "janus" ||
        property === "parent" ||
        property === "top"
      ) return true;
      return Reflect.set(target, property, value, target);
    }
  }) as Window;
}

export class WidgetRenderer {
  private readonly mounted = new Set<MountedWidget>();
  private readonly heights = new Map<string, number>();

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
    const block = parseBlock(source);
    const widgetsRoot = vaultPaths(effectiveVaultRoot(this.getSettings().vaultRoot)).widgets;
    if (block.mode === "picker") {
      await this.renderWidgetPicker(el, ctx, widgetsRoot);
      return;
    }

    if (block.mode === "invalid") {
      this.renderInvalidWidget(el, ctx, block.widget);
      return;
    }

    const info = ctx.getSectionInfo(el);
    const instanceKey = `${ctx.sourcePath}::${info ? info.lineStart : ""}::${hashString(blockStateSeed(block))}`;
    const heightKey = info ? `${ctx.sourcePath}::${info.lineStart}` : null;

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

    const adopted = this.adoptLive(instanceKey, block, { el, ctx }, chrome);
    if (adopted) return;

    if (block.mode === "inline") {
      if (this.getSettings().enableInline === false) {
        chrome?.setError("Inline blocks are disabled in settings.");
        el.createEl("div", {
          text: "Janus: inline blocks are disabled in settings.",
          cls: "janus-error"
        });
        return;
      }
      const shell = this.createLoadingShell(el, ctx, "inline", block.config, heightKey);
      try {
        const parsed = parseInlineHtml(block.content);
        const assets = collectAssetPaths(parsed);
        chrome?.setAssets(assets);
        const resolved = await resolveInlineAssets(
          this.app,
          parsed,
          this.getSettings().allowLocalAssets !== false
        );
        if (shell.canceled) return;
        const mountError = this.mount(shell, "inline", block.config, resolved.markup, resolved.css, resolved.js, ctx, api, {
          instanceKey,
          heightKey,
          binding: { el, ctx },
          assets
        });
        if (mountError) chrome?.setError(mountError);
        else chrome?.setStatus("ok");
      } catch (error) {
        if (shell.canceled) return;
        chrome?.setError(errorMessage(error));
        this.renderLoadError(shell.host, `Janus – inline: ${errorMessage(error)}`);
        console.error("Janus inline error:", error);
      }
      return;
    }

    const { widget, config } = block;
    const shell = this.createLoadingShell(el, ctx, widget, config, heightKey);
    const base = `${widgetsRoot}/${widget}`;
    try {
      const [html, css, js] = await Promise.all([
        this.readWidgetFile(`${base}/index.html`),
        this.readWidgetFile(`${base}/style.css`),
        this.readWidgetFile(`${base}/script.js`)
      ]);

      const parsed = parseInlineHtml(html, base);
      const assets = collectAssetPaths(parsed);
      chrome?.setAssets(assets);
      const resolved = await resolveWidgetAssets(
        this.app,
        parsed,
        this.getSettings().allowLocalAssets !== false
      );
      const combinedCss = resolved.css ? `${resolved.css}\n${css}` : css;
      const combinedJs = resolved.js ? `${resolved.js}\n;\n${js}` : js;
      if (shell.canceled) return;
      const mountError = this.mount(shell, widget, config, resolved.markup, combinedCss, combinedJs, ctx, api, {
        instanceKey,
        heightKey,
        binding: { el, ctx },
        assets
      });
      if (mountError) chrome?.setError(mountError);
      else chrome?.setStatus("ok");
    } catch (error) {
      if (shell.canceled) return;
      chrome?.setError(errorMessage(error));
      this.renderLoadError(shell.host, `Janus – ${widget}: ${errorMessage(error)}`);
      console.error("Janus widget error:", widget, error);
    }
  }

  private mount(
    shell: LoadingShell,
    label: string,
    config: WidgetConfig,
    markup: string,
    css: string,
    js: string,
    ctx: MarkdownPostProcessorContext,
    api: JanusApi,
    options: {
      instanceKey: string;
      heightKey: string | null;
      binding: BlockBinding;
      assets: string[];
    }
  ): string | null {
    const { host, child } = shell;
    host.replaceChildren();
    host.classList.remove("janus-loading");
    host.removeAttribute("aria-busy");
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

    const liveConfig: WidgetConfig = { ...config };
    const readonlyConfig = new Proxy(liveConfig, {
      set: () => false,
      deleteProperty: () => false
    });
    const apiContext: ApiContext = {
      sourcePath: ctx.sourcePath,
      instanceKey: options.instanceKey,
      updateBlockConfig: patch => this.writeOwnConfig(entry, patch)
    };
    const activeEvents = new Set<EventRegistration>();
    const windowListeners = new Set<WindowListenerEntry>();
    const unloadCallbacks = new Set<() => void>();
    let observer: ResizeObserver | null = null;

    const portal = new WidgetPortal(host, htmlEl, shadow, styleEl.textContent ?? "");
    unloadCallbacks.add(() => portal.destroy());

    const scopedRoot = new Proxy(shadow, {
      get: (target, property) => {
        if (property === "activeElement") return portal.activeElement() ?? target.activeElement;
        if (property === "querySelector") {
          return (selector: string) => target.querySelector(selector) ?? portal.query(selector);
        }
        if (property === "querySelectorAll") {
          return (selector: string) => {
            const found = new Set<Element>(target.querySelectorAll(selector));
            for (const el of portal.queryAll(selector)) found.add(el);
            return Array.from(found);
          };
        }
        const value = Reflect.get(target, property, target);
        return typeof value === "function" ? value.bind(target) : value;
      }
    });

    const entry: MountedWidget = {
      host,
      done: false,
      key: options.instanceKey,
      owner: child,
      binding: options.binding,
      liveConfig,
      pending: [],
      parkTimer: null,
      assets: options.assets,
      cleanup: () => {
        for (const item of entry.pending) clearTimeout(item.timer);
        entry.pending = [];
        if (entry.parkTimer) clearTimeout(entry.parkTimer);
        entry.parkTimer = null;
        observer?.disconnect();
        observer = null;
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
    this.mounted.add(entry);

    if (options.heightKey && typeof ResizeObserver !== "undefined") {
      const heightKey = options.heightKey;
      const explicitMinHeight = configMinHeight(config);
      observer = new ResizeObserver(() => {
        if (entry.done) return;
        const contentHeight = Math.ceil(htmlEl.getBoundingClientRect().height);
        if (contentHeight <= 0) return;
        const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
        this.heights.set(heightKey, Math.max(contentHeight, Math.ceil(rem * 4)));
        // The shell hint only holds the block until the widget has content.
        if (!explicitMinHeight && host.style.minHeight) host.style.minHeight = "";
      });
      observer.observe(htmlEl);
    }

    const widgetApi = api.createWidgetApi(
      label,
      readonlyConfig,
      apiContext,
      activeEvents,
      unloadCallbacks
    );
    const scopedDocument = createScopedDocument(shadow, htmlEl, headEl, bodyEl);
    const scopedWindow = createScopedWindow(scopedDocument, widgetApi, windowListeners);

    child.onunload = () => this.releaseOwner(entry, child);

    try {
      const runner = new Function("janus", "root", "host", "document", "window", js);
      runner(widgetApi, scopedRoot, host, scopedDocument, scopedWindow);
      return null;
    } catch (error) {
      host.createEl("div", {
        text: `Janus – ${label}: ${errorMessage(error)}`,
        cls: "janus-error"
      });
      console.error("Janus widget error:", label, error);
      return errorMessage(error);
    }
  }

  /** Add a synchronous, lifecycle-managed shell before any file reads begin. */
  private createLoadingShell(
    el: HTMLElement,
    ctx: MarkdownPostProcessorContext,
    label: string,
    config: WidgetConfig,
    heightKey: string | null
  ): LoadingShell {
    const host = el.createDiv({
      cls: label === "inline" ? "janus-widget janus-inline janus-loading" : "janus-widget janus-loading"
    });
    const explicit = configMinHeight(config);
    if (explicit) {
      host.style.minHeight = explicit;
    } else if (heightKey) {
      const hint = this.heights.get(heightKey);
      if (hint) host.style.minHeight = `${hint}px`;
    }
    host.setAttribute("aria-busy", "true");

    const skeleton = host.createDiv({ cls: "janus-loading-skeleton", attr: { "aria-hidden": "true" } });
    skeleton.createDiv({ cls: "janus-skeleton-line janus-skeleton-title" });
    skeleton.createDiv({ cls: "janus-skeleton-line janus-skeleton-wide" });
    skeleton.createDiv({ cls: "janus-skeleton-line janus-skeleton-medium" });
    const status = host.createDiv({ cls: "janus-loading-status", attr: { role: "status" } });
    status.setText("Loading widget");

    const shell: LoadingShell = { host, child: new MarkdownRenderChild(host), canceled: false };
    shell.child.onunload = () => {
      shell.canceled = true;
      host.remove();
    };
    ctx.addChild(shell.child);
    return shell;
  }

  private renderLoadError(host: HTMLElement, message: string): void {
    host.replaceChildren();
    host.classList.remove("janus-loading");
    host.removeAttribute("aria-busy");
    host.createDiv({ text: message, cls: "janus-error" });
  }

  /**
   * Obsidian removed the container this widget was rendered into. Normally the
   * widget goes with it. If the widget just wrote its own config, the block is
   * about to be rendered again; keep the widget alive so that render can adopt it.
   */
  private releaseOwner(entry: MountedWidget, child: MarkdownRenderChild): void {
    if (entry.done || entry.owner !== child) return;
    if (!entry.pending.length) {
      this.cleanEntry(entry);
      return;
    }
    if (entry.parkTimer) clearTimeout(entry.parkTimer);
    entry.parkTimer = setTimeout(() => {
      entry.parkTimer = null;
      this.cleanEntry(entry);
    }, PARK_WAIT_MS);
  }

  /**
   * A block was rendered. If a live widget wrote exactly this block, move that
   * widget into the new container instead of mounting a second copy. The
   * script does not run again, so DOM, focus, timers, open menus and dialogs
   * all survive the note rewrite.
   */
  private adoptLive(
    key: string,
    block: ParsedBlock,
    binding: BlockBinding,
    chrome: { setStatus: (status: "ok") => void; setAssets: (paths: string[]) => void } | null
  ): boolean {
    if (block.mode !== "widget" && block.mode !== "inline") return false;
    const signature = blockSignature(block);
    for (const entry of this.mounted) {
      if (entry.done || entry.key !== key) continue;
      const at = entry.pending.findIndex(item => item.signature === signature);
      if (at === -1) continue;
      const pending = entry.pending[at];
      for (const item of entry.pending.splice(0, at + 1)) clearTimeout(item.timer);
      this.attach(entry, block.config, binding, chrome, pending.state);
      return true;
    }
    return false;
  }

  private attach(
    entry: MountedWidget,
    config: WidgetConfig,
    binding: BlockBinding,
    chrome: { setStatus: (status: "ok") => void; setAssets: (paths: string[]) => void } | null,
    state: InteractionState | null = null
  ): void {
    // Hold the old container open until it is removed, so the note never shrinks.
    const previous = entry.host.parentElement;
    if (previous && previous !== binding.el) {
      const height = previous.getBoundingClientRect().height;
      if (height > 0) previous.style.minHeight = `${height}px`;
    }

    for (const name of Object.keys(entry.liveConfig)) {
      if (!(name in config)) delete entry.liveConfig[name];
    }
    Object.assign(entry.liveConfig, config);

    if (entry.parkTimer) clearTimeout(entry.parkTimer);
    entry.parkTimer = null;
    entry.binding = binding;

    const owner = new MarkdownRenderChild(binding.el);
    owner.onunload = () => this.releaseOwner(entry, owner);
    entry.owner = owner;
    binding.ctx.addChild(owner);

    this.placeWhenConnected(entry, binding.el, state);
    chrome?.setAssets(entry.assets);
    chrome?.setStatus("ok");
  }

  /**
   * Move the live widget into its new container once that container is in the
   * document. While the new container is detached the widget stays where it is;
   * if Obsidian already removed the old block, it is reattached as soon as the
   * new block connects.
   */
  private placeWhenConnected(entry: MountedWidget, el: HTMLElement, state: InteractionState | null): void {
    const place = (): boolean => {
      if (entry.done || entry.binding.el !== el) return true;
      if (!el.isConnected) return false;
      this.moveHost(entry.host, el);
      this.restoreInteraction(entry, state);
      return true;
    };
    if (place()) return;
    const observer = new MutationObserver(() => {
      if (!place()) return;
      observer.disconnect();
      clearTimeout(giveUp);
    });
    const giveUp = setTimeout(() => {
      observer.disconnect();
      if (!entry.done && entry.binding.el === el) {
        this.moveHost(entry.host, el);
        this.restoreInteraction(entry, state);
      }
    }, 1000);
    observer.observe(el.ownerDocument.body, { childList: true, subtree: true });
  }

  /** Prefer the state-preserving move; append when either node is detached. */
  private moveHost(host: HTMLElement, el: HTMLElement): void {
    if (host.isConnected && el.isConnected) {
      const target = el as HTMLElement & { moveBefore?: (node: Node, child: Node | null) => void };
      if (typeof target.moveBefore === "function") {
        try {
          target.moveBefore(host, null);
          if (host.parentElement === el) return;
        } catch {
          // Fall back to the normal append.
        }
      }
    }
    el.append(host);
  }

  /** Capture the focus, selection and scroll a detach would lose. */
  private captureInteraction(entry: MountedWidget): InteractionState | null {
    const root = entry.host.shadowRoot;
    if (!root) return null;

    let active = root.activeElement;
    while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement;

    let selection: InteractionState["selection"] = null;
    if (active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement) {
      selection = {
        start: active.selectionStart ?? 0,
        end: active.selectionEnd ?? 0,
        direction: active.selectionDirection ?? "none"
      };
    }

    let range: Range | null = null;
    if (active instanceof HTMLElement && active.isContentEditable) {
      const scoped = root as ShadowRoot & { getSelection?: () => Selection | null };
      const selected = scoped.getSelection?.() ?? document.getSelection();
      if (selected && selected.rangeCount > 0) range = selected.getRangeAt(0).cloneRange();
    }

    const scroll: InteractionState["scroll"] = [];
    for (const element of [entry.host, ...root.querySelectorAll("*")]) {
      if (!(element instanceof HTMLElement)) continue;
      if (!element.scrollTop && !element.scrollLeft) continue;
      scroll.push({ el: element, top: element.scrollTop, left: element.scrollLeft });
      if (scroll.length >= 20) break;
    }

    if (!active && !scroll.length) return null;
    return {
      active: active instanceof HTMLElement ? active : null,
      selection,
      range,
      scroll,
      capturedAt: Date.now()
    };
  }

  /** Restore what the detach lost, without stealing a deliberate focus change. */
  private restoreInteraction(entry: MountedWidget, state: InteractionState | null): void {
    if (!state || entry.done) return;
    if (Date.now() - state.capturedAt > WRITE_WAIT_MS) return;

    const root = entry.host.shadowRoot;
    if (!root) return;
    const current = this.deepActive(root);
    const focusLost = !current || current === entry.host || current === document.body;
    const active = state.active;

    if (active && active.isConnected && this.isInsideHost(entry, active) && focusLost) {
      try {
        active.focus({ preventScroll: true });
      } catch {
        // Best effort.
      }
    }

    const focused = this.deepActive(root) === active;
    if (focused && (active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement) && state.selection) {
      try {
        active.setSelectionRange(state.selection.start, state.selection.end, state.selection.direction);
      } catch {
        // Best effort.
      }
    } else if (focused && state.range && active instanceof HTMLElement && active.isContentEditable) {
      const scoped = root as ShadowRoot & { getSelection?: () => Selection | null };
      const selected = scoped.getSelection?.() ?? document.getSelection();
      if (selected) {
        try {
          selected.removeAllRanges();
          selected.addRange(state.range);
        } catch {
          // Best effort.
        }
      }
    }

    for (const item of state.scroll) {
      if (!item.el.isConnected || !this.isInsideHost(entry, item.el)) continue;
      try {
        item.el.scrollTop = item.top;
        item.el.scrollLeft = item.left;
      } catch {
        // Best effort.
      }
    }
  }

  private deepActive(root: ShadowRoot): Element | null {
    let active: Element | null = document.activeElement;
    if (active === root.host) active = root.activeElement;
    while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement;
    return active;
  }

  private isInsideHost(entry: MountedWidget, el: Element): boolean {
    let node: Node | null = el;
    while (node) {
      if (node === entry.host) return true;
      const root = node.getRootNode();
      node = root instanceof ShadowRoot ? root.host : null;
    }
    return false;
  }

  /** A config write made by the widget itself, as opposed to the config editor. */
  private writeOwnConfig(entry: MountedWidget, patch: ConfigPatch): Promise<boolean> {
    const state = this.captureInteraction(entry);
    return this.setBlockConfig(entry.binding.el, entry.binding.ctx, patch, entry, state);
  }

  private cleanEntry(entry: MountedWidget): void {
    if (entry.done) return;
    entry.done = true;
    entry.cleanup();
    this.mounted.delete(entry);
  }

  /** Remove every mounted widget when the plugin unloads. */
  destroy(): void {
    for (const entry of [...this.mounted]) this.cleanEntry(entry);
  }

  private async setBlockConfig(
    el: HTMLElement,
    ctx: MarkdownPostProcessorContext,
    patch: ConfigPatch,
    author?: MountedWidget,
    state?: InteractionState | null
  ): Promise<boolean> {
    const info = ctx.getSectionInfo(el);
    if (!info) throw new Error("BLOCK_NOT_FOUND: could not locate the code block.");

    const file = this.app.vault.getAbstractFileByPath(ctx.sourcePath);
    if (!file || !isFile(file) || file.extension !== "md") {
      throw new Error(`NOT_FOUND: ${ctx.sourcePath}`);
    }

    let changed = false;
    let expected: PendingWrite | null = null;
    try {
      await this.app.vault.process(file, content => {
        const next = updateConfig(content, info.lineStart, patch);
        if (next === null) throw new Error("BLOCK_NOT_FOUND: could not locate the code block.");
        changed = next !== content;
        // Register before the write lands: Obsidian may re-render at once.
        if (changed && author && !author.done) {
          const written = findBlockAtLine(next, info.lineStart);
          if (written) {
            const item: PendingWrite = {
              signature: blockSignature(parseBlock(written.source)),
              state: state ?? null,
              timer: setTimeout(() => {
                author.pending = author.pending.filter(other => other !== item);
              }, WRITE_WAIT_MS)
            };
            author.pending.push(item);
            expected = item;
          }
        }
        return next;
      });
    } catch (error) {
      const failed = expected as PendingWrite | null;
      if (author && failed) {
        clearTimeout(failed.timer);
        author.pending = author.pending.filter(other => other !== failed);
      }
      throw error;
    }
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
