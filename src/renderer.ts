import { stripActiveContent } from "./sanitize";
import { MarkdownRenderChild, Notice } from "obsidian";
import type { App, MarkdownPostProcessorContext } from "obsidian";
import type { JanusApi } from "./api";
import type { WidgetApi } from "./widget-api";
import { WidgetPortal } from "./portal";
import { buildWidgetPrompt } from "./widget-prompt";
import { rewriteHoverSelectors } from "./hover";
import { captureInteraction, moveHost, restoreInteraction, watchForFocusLeave } from "./preserve";
import type { InteractionState } from "./preserve";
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
  insertBlockMarker,
  insertWidgetName,
  parseBlock,
  updateConfig
} from "./janus-block";
import type { ConfigPatch, ParsedBlock } from "./janus-block";
import { InlineSaveController } from "./inline-save";
import { openUiSystemPrompt, renderOpenUi } from "./openui";
import { createOpenUiHost, OPENUI_MARKDOWN_CSS } from "./openui-host";
import { highlightCode, loadPrismOnce } from "./highlight";
import { openExternalUrl } from "./openui-runtime";
import { renderOpenUiError } from "./openui-error";
import { JanusConfirmModal } from "./confirm";
import { OpenUiPackRegistry, openUiPacksPath } from "./openui-pack";
import { blockKind, blockLabel, chromeEnabled, createBlockChrome } from "./block-chrome";
import type { BlockChrome } from "./block-chrome";
import { addBlockActions } from "./block-actions";
import { auditWidget, widgetFingerprint, CAPABILITY_LABELS, type AuditFile, type WidgetAudit } from "./widget-audit";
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
  stopWatching: (() => void) | null;
  at: number;
  timer: ReturnType<typeof setTimeout>;
}

/** How long a widget waits for Obsidian to re-render after its own write. */
const WRITE_WAIT_MS = 4000;
/** How long a detached widget waits to be re-attached before it is cleaned up. */
const PARK_WAIT_MS = 2500;

/** Off-by-default diagnostics for the render order Obsidian actually uses. */
function trace(message: string, data: Record<string, unknown>): void {
  try {
    if (window.localStorage.getItem("janus-trace") !== "1") return;
  } catch {
    return;
  }
  console.debug("[janus-trace]", message, data);
}

/** Short call stack for trace output; empty (and free) while tracing is off. */
function traceStack(): string {
  try {
    if (window.localStorage.getItem("janus-trace") !== "1") return "";
  } catch {
    return "";
  }
  return (new Error().stack ?? "")
    .split("\n")
    .slice(2, 12)
    .map(line => line.trim().replace(/^at /, ""))
    .join("\n");
}

interface MountedWidget {
  host: HTMLElement;
  cleanup: () => void;
  done: boolean;
  key: string;
  /** Signature of the block this widget currently shows (see blockSignature). */
  signature: string;
  /** Set while Obsidian has removed the block and the widget waits to be re-attached. */
  parked: boolean;
  owner: MarkdownRenderChild;
  binding: BlockBinding;
  liveConfig: WidgetConfig;
  pending: PendingWrite[];
  parkTimer: ReturnType<typeof setTimeout> | null;
  releasedAt: number;
  assets: string[];
  chrome: ChromeHandle | null;
  chromeHold: ChromeHold | null;
  portal: WidgetPortal;
}

interface LoadingShell {
  host: HTMLElement;
  child: MarkdownRenderChild;
  canceled: boolean;
}

interface ChromeHandle {
  chrome: BlockChrome;
  child: MarkdownRenderChild;
  /** Keep the header when the old block unloads during the widget's own write. */
  protect: boolean;
  /** Cancel the temporary opacity hold after adoption. */
  revealCleanup: (() => void) | null;
  discard: () => void;
}

/** The header held at its old position while the old block is removed. */
interface ChromeHold {
  layer: HTMLDivElement;
  placeholder: HTMLDivElement;
  style: string;
  opacity: string;
}

type RenderBlock =
  | Extract<ParsedBlock, { mode: "inline" }>
  | Extract<ParsedBlock, { mode: "openui" }>
  | Extract<ParsedBlock, { mode: "widget" }>;

/** Everything needed to mount a block after its mode-specific content is resolved. */
interface ResolvedBlock {
  markup: string;
  css: string;
  js: string;
  assets: string[];
  mount?: (root: HTMLElement, config: WidgetConfig, api?: WidgetApi) => (() => void) | void;
}

interface MountEntryOptions {
  instanceKey: string;
  signature: string;
  heightKey: string | null;
  binding: BlockBinding;
  chrome: ChromeHandle | null;
}

interface BlockResolution {
  block: RenderBlock;
  shell: LoadingShell;
  ctx: MarkdownPostProcessorContext;
  api: JanusApi;
  instanceKey: string;
  widgetsRoot: string;
  chrome: BlockChrome | null;
  /** The widget id when this block came from a named widget. */
  widgetId?: string;
}

/** Loading label shared by the shell, mount and failure paths. */
function blockRenderLabel(block: RenderBlock): string {
  if (block.mode === "openui") return "OpenUI";
  if (block.mode === "inline") return "inline";
  return block.widget;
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
  void Promise.resolve().then(() => {
    if (typeof listener === "function") listener.call(target, event);
    else listener.handleEvent(event);
  });
}

function truncate(value: string, max: number): string {
  return value.length <= max ? value : `${value.slice(0, max - 1)}…`;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function createScopedDocument(
  shadow: ShadowRoot,
  htmlEl: HTMLElement,
  headEl: HTMLElement,
  bodyEl: HTMLElement,
  portal: Pick<WidgetPortal, "query" | "queryAll" | "activeElement">
): Document {
  // Menus and dialogs move out of the shadow root into the portal layer while open;
  // lookups must still find them or `document.getElementById("menu")` returns null.
  const find = (selector: string): Element | null => shadow.querySelector(selector) ?? portal.query(selector);
  const findAll = (selector: string): Element[] => {
    const found = new Set<Element>(shadow.querySelectorAll(selector));
    for (const el of portal.queryAll(selector)) found.add(el);
    return Array.from(found);
  };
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
          return (id: string): HTMLElement | null => find(`#${CSS.escape(id)}`) as HTMLElement | null;
        case "querySelector":
          return (selector: string): Element | null => find(selector);
        case "querySelectorAll":
          return (selector: string): Element[] => findAll(selector);
        case "getElementsByClassName":
          return (name: string): Element[] => findAll(`.${CSS.escape(name)}`);
        case "getElementsByTagName":
          return (name: string): Element[] => findAll(name);
        case "activeElement":
          return portal.activeElement() ?? shadow.activeElement;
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
          const value: unknown = Reflect.get(target, property, target);
          return typeof value === "function" ? (value as (...args: unknown[]) => unknown).bind(target) : value;
        }
      }
    },
    set: (target, property, value) => {
      if (property === "body" || property === "documentElement" || property === "head") return true;
      return Reflect.set(target, property, value, target);
    }
  });
}

/**
 * Timers, animation frames and observers a widget starts are tracked so they stop when
 * the widget unloads. Live Preview destroys and recreates block widgets constantly; an
 * untracked setInterval would keep running (and keep detached DOM alive) every time.
 */
export interface ScopedTimers {
  globals: Record<string, unknown>;
  cleanup(): void;
}

export function createScopedTimers(host: Window = window): ScopedTimers {
  const timeouts = new Set<number>();
  const intervals = new Set<number>();
  const frames = new Set<number>();
  const observers = new Set<{ disconnect(): void }>();

  const globals: Record<string, unknown> = {
    setTimeout: (handler: TimerHandler, delay?: number, ...args: unknown[]): number => {
      if (typeof handler !== "function") return host.setTimeout(handler, delay);
      const id: number = host.setTimeout((...rest: unknown[]) => {
        timeouts.delete(id);
        (handler as (...values: unknown[]) => void)(...rest);
      }, delay, ...args);
      timeouts.add(id);
      return id;
    },
    clearTimeout: (id?: number): void => {
      if (id !== undefined) timeouts.delete(id);
      host.clearTimeout(id);
    },
    setInterval: (handler: TimerHandler, delay?: number, ...args: unknown[]): number => {
      const id = host.setInterval(handler, delay, ...args);
      if (typeof handler === "function") intervals.add(id);
      return id;
    },
    clearInterval: (id?: number): void => {
      if (id !== undefined) intervals.delete(id);
      host.clearInterval(id);
    },
    requestAnimationFrame: (callback: FrameRequestCallback): number => {
      const id: number = host.requestAnimationFrame(time => {
        frames.delete(id);
        callback(time);
      });
      frames.add(id);
      return id;
    },
    cancelAnimationFrame: (id: number): void => {
      frames.delete(id);
      host.cancelAnimationFrame(id);
    }
  };

  for (const name of ["MutationObserver", "ResizeObserver", "IntersectionObserver"] as const) {
    const Native = (host as unknown as Record<string, unknown>)[name] as
      (new (...args: unknown[]) => { disconnect(): void }) | undefined;
    if (typeof Native !== "function") continue;
    globals[name] = class extends Native {
      constructor(...args: unknown[]) {
        super(...args);
        observers.add(this);
      }
      disconnect(): void {
        observers.delete(this);
        super.disconnect();
      }
    };
  }

  return {
    globals,
    cleanup(): void {
      for (const id of timeouts) host.clearTimeout(id);
      for (const id of intervals) host.clearInterval(id);
      for (const id of frames) host.cancelAnimationFrame(id);
      for (const observer of Array.from(observers)) observer.disconnect();
      timeouts.clear();
      intervals.clear();
      frames.clear();
      observers.clear();
    }
  };
}

/**
 * Node and Electron globals only exist in Obsidian on desktop. Widgets must run on a
 * phone too, so Janus hides them everywhere. This is portability, not a sandbox: the
 * JavaScript permission is the trust boundary.
 */
const NODE_GLOBALS = ["require", "process", "Buffer", "electron", "global"] as const;
const NODE_ERROR_HINT =
  "Node and Electron APIs are not available in Janus widgets, so they run on mobile too. Use the janus API, fetch or janus.requestUrl instead.";

function createScopedWindow(
  scopedDocument: Document,
  api: WidgetApi,
  windowListeners: Set<WindowListenerEntry>,
  timers: ScopedTimers
): Window {
  const scoped: Window = new Proxy(window, {
    has: (target, property) =>
      typeof property === "string" && (NODE_GLOBALS as readonly string[]).includes(property)
        ? false
        : Reflect.has(target, property),
    get: (target, property) => {
      if (property === "document") return scopedDocument;
      if (property === "janus") return api;
      if (typeof property === "string" && (NODE_GLOBALS as readonly string[]).includes(property)) return undefined;
      // Every way a script can name its window must lead back here, or window.parent.require wins.
      if (
        property === "parent" || property === "top" || property === "self" ||
        property === "window" || property === "globalThis" || property === "frames"
      ) return scoped;
      if (typeof property === "string" && Object.prototype.hasOwnProperty.call(timers.globals, property)) {
        return timers.globals[property];
      }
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
      const value: unknown = Reflect.get(target, property, target);
      return typeof value === "function" ? (value as (...args: unknown[]) => unknown).bind(target) : value;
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
  });
  return scoped;
}

export class WidgetRenderer {
  private readonly mounted = new Set<MountedWidget>();
  private readonly heights = new Map<string, number>();
  private readonly openUi: OpenUiPackRegistry;

  constructor(
    private readonly app: App,
    private readonly getSettings: () => JanusSettings,
    private readonly save: InlineSaveController,
    private readonly approve: (id: string, fingerprint: string) => Promise<void> = async () => {}
  ) {
    this.openUi = new OpenUiPackRegistry(
      app,
      () => openUiPacksPath(this.getSettings().vaultRoot),
      () => this.getSettings().enableJavaScript === true
    );
  }

  /** Drop the cached OpenUI pack runtime so the next render reads the vault again. */
  reloadOpenUiPacks(): void {
    this.openUi.reset();
  }

  private confirmExternal(url: string): Promise<boolean> {
    return new Promise(resolve => {
      new JanusConfirmModal(this.app, `Open ${url}?`, resolve).open();
    });
  }

  private openExternal(url: string): Promise<boolean> {
    return openExternalUrl(url, {
      confirmExternal: target => this.confirmExternal(target),
      report: message => console.warn("Janus OpenUI URL:", message)
    });
  }

  async openUiPrompt(): Promise<string> {
    return openUiSystemPrompt(this.openUi);
  }

  /** The widget-authoring prompt, filled in from the live settings and installed widgets. */
  async widgetPrompt(): Promise<string> {
    const settings = this.getSettings();
    const widgets = await this.listWidgets(vaultPaths(effectiveVaultRoot(settings.vaultRoot)).widgets);
    return buildWidgetPrompt({
      vaultRoot: vaultPaths(effectiveVaultRoot(settings.vaultRoot)).root,
      writeFolders: settings.writeFolders,
      writeExtensions: settings.writeExtensions,
      readExtensions: settings.readExtensions,
      maxWriteBytes: settings.maxWriteBytes,
      confirmDelete: settings.confirmDelete !== false,
      javaScriptEnabled: settings.enableJavaScript === true,
      inlineEnabled: settings.enableInline !== false,
      allowLocalAssets: settings.allowLocalAssets !== false,
      widgets
    });
  }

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

    const newChrome = chromeEnabled(block.config)
      ? this.createChrome(el, ctx, source, block, widgetsRoot)
      : null;

    const adopted = this.adoptLive(instanceKey, block, { el, ctx }, newChrome);
    if (adopted) return;
    const chrome = newChrome?.chrome ?? null;

    // A widget folder with index.openui is an OpenUI widget; the block keeps its widget chrome.
    const openUiProgram = block.mode === "widget"
      ? await this.readOpenUiWidget(`${widgetsRoot}/${block.widget}`)
      : null;
    const renderBlock: RenderBlock = openUiProgram === null
      ? block
      : { mode: "openui", content: openUiProgram, config: block.config };

    if ((renderBlock.mode === "inline" || renderBlock.mode === "openui") && this.getSettings().enableInline === false) {
      chrome?.setError("Inline and OpenUI blocks are disabled in settings.");
      el.createEl("div", {
        text: "Janus: inline and OpenUI blocks are disabled in settings.",
        cls: "janus-error"
      });
      return;
    }

    if (renderBlock.mode === "openui" && this.getSettings().enableJavaScript !== true) {
      chrome?.setError("JavaScript is disabled in settings.");
      this.renderScriptsDisabled(el, "OpenUI blocks need component packs, which are JavaScript.");
      return;
    }

    if (block.mode === "widget" && this.getSettings().enableJavaScript === true
      && this.getSettings().requireWidgetApproval !== false) {
      const review = await this.reviewWidget(block.widget, `${widgetsRoot}/${block.widget}`, openUiProgram);
      if (review && !review.approved) {
        chrome?.setError("Waiting for your approval.");
        this.renderApprovalCard(el, block.widget, review);
        return;
      }
    }

    const label = blockRenderLabel(block);
    const shell = this.createLoadingShell(el, ctx, label, block.config, heightKey);
    try {
      const content = await this.resolveBlock({ block: renderBlock, shell, ctx, api, instanceKey, widgetsRoot, chrome, widgetId: block.mode === "widget" ? block.widget : undefined });
      if (!content) return;
      const mountError = this.mount(shell, label, block.config, content, ctx, api, {
        instanceKey,
        signature: blockSignature(block),
        heightKey,
        binding: { el, ctx },
        chrome: newChrome
      });
      if (mountError) chrome?.setError(mountError);
      else chrome?.setStatus("ok");
    } catch (error) {
      if (shell.canceled) return;
      chrome?.setError(this.renderBlockFailure(renderBlock, shell, error));
      console.error(`Janus ${label} error:`, error);
    }
  }

  /**
   * Resolve the mode-specific content while the shell is visible. Returns null when
   * the shell was canceled or the failure was already rendered into it.
   */
  private async resolveBlock(input: BlockResolution): Promise<ResolvedBlock | null> {
    const { block, shell, ctx, api, instanceKey, widgetsRoot, chrome } = input;

    if (block.mode === "openui") {
      chrome?.setAssets([]);
      let highlight: ((code: string, language: string) => string) | undefined;
      try {
        const prism = await loadPrismOnce();
        highlight = (code, language) => highlightCode(prism, code, language);
      } catch (error) {
        console.warn("Janus OpenUI: code highlighting unavailable:", error);
      }
      const host = createOpenUiHost({
        app: this.app,
        sourcePath: ctx.sourcePath,
        component: shell.child,
        openExternal: url => this.openExternal(url),
        highlight
      });
      const rendered = await renderOpenUi(block.content, this.openUi, block.config, {
        host,
        state: api.createStateAccessor(instanceKey),
        context: { widget: input.widgetId ?? "openui", sourcePath: ctx.sourcePath },
        confirmExternal: url => this.confirmExternal(url),
        onError: message => {
          chrome?.setError(message);
          if (!chrome) new Notice(`Janus OpenUI: ${message}`);
        }
      });
      if (shell.canceled) return null;
      if (rendered.errors.length) {
        const message = rendered.errors.join("; ");
        const count = rendered.diagnostics?.length ?? 0;
        chrome?.setError(count > 1 ? `${count} OpenUI errors` : message);
        renderOpenUiError(shell.host, rendered.diagnostics ?? [], message);
        return null;
      }
      return {
        markup: rendered.markup,
        css: `${rendered.css}\n${OPENUI_MARKDOWN_CSS}`,
        js: "",
        assets: [],
        mount: rendered.mount
      };
    }

    if (block.mode === "inline") {
      const parsed = parseInlineHtml(block.content);
      const assets = collectAssetPaths(parsed);
      chrome?.setAssets(assets);
      const resolved = await resolveInlineAssets(
        this.app,
        parsed,
        this.getSettings().allowLocalAssets !== false
      );
      if (shell.canceled) return null;
      return {
        markup: resolved.markup,
        css: resolved.css,
        js: resolved.js,
        assets
      };
    }

    const { widget } = block;
    const base = `${widgetsRoot}/${widget}`;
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
    if (shell.canceled) return null;
    return {
      markup: resolved.markup,
      css: combinedCss,
      js: combinedJs,
      assets
    };
  }

  /**
   * Read the widget's runtime files and scan them. Returns null when the widget has no
   * code (HTML and CSS only), so nothing needs approving.
   */
  private async reviewWidget(
    id: string,
    base: string,
    openUiProgram: string | null
  ): Promise<{ audit: WidgetAudit; fingerprint: string; approved: boolean } | null> {
    const files: AuditFile[] = [];
    const read = async (name: string, path: string): Promise<string> => {
      try {
        const text = await this.readWidgetFile(path);
        files.push({ name, text });
        return text;
      } catch {
        return "";
      }
    };
    if (openUiProgram !== null) {
      files.push({ name: "index.openui", text: openUiProgram });
    } else {
      const html = await read("index.html", `${base}/index.html`);
      await read("style.css", `${base}/style.css`);
      const script = await read("script.js", `${base}/script.js`);
      let hasCode = script.trim().length > 0;
      try {
        for (const asset of collectAssetPaths(parseInlineHtml(html, base))) {
          const text = await read(asset.slice(base.length + 1), asset);
          if (asset.endsWith(".js") && text.trim()) hasCode = true;
        }
      } catch {
        // A broken asset reference is reported when the widget renders.
      }
      if (!hasCode) return null;
    }
    const fingerprint = await widgetFingerprint(files);
    return {
      audit: auditWidget(files),
      fingerprint,
      approved: this.getSettings().widgetApprovals[id] === fingerprint
    };
  }

  private renderApprovalCard(
    parent: HTMLElement,
    id: string,
    review: { audit: WidgetAudit; fingerprint: string }
  ): void {
    const { audit } = review;
    const card = parent.createDiv({ cls: "janus-approval" });
    card.createEl("strong", { text: `Review "${id}" before it runs` });
    card.createEl("p", {
      text: audit.capabilities.length
        ? "This widget's code appears to do the following:"
        : "The scan found no vault, network or system access in this widget's code."
    });
    if (audit.capabilities.length) {
      const list = card.createEl("ul");
      for (const flag of audit.capabilities) {
        const item = list.createEl("li", { text: CAPABILITY_LABELS[flag] ?? flag });
        if (flag === "vaultDelete" || flag === "filesystem" || flag === "shell") item.addClass("janus-approval-severe");
      }
    }
    if (audit.hosts.length) card.createEl("p", { text: `Hosts: ${audit.hosts.join(", ")}` });
    const notes = audit.findings.filter(finding => finding.level !== "info").slice(0, 8);
    if (notes.length) {
      const list = card.createEl("ul", { cls: "janus-approval-notes" });
      for (const note of notes) {
        list.createEl("li", { text: `${note.file}${note.line ? `:${note.line}` : ""} ${note.message}` });
      }
    }
    card.createEl("p", {
      cls: "janus-approval-hint",
      text: "This is a scan of the source, not a sandbox. Allow only widgets you trust. You are asked again if the code changes."
    });
    const buttons = card.createDiv({ cls: "janus-approval-buttons" });
    const allow = buttons.createEl("button", { text: "Allow and run", cls: "mod-cta" });
    const decline = buttons.createEl("button", { text: "Don't run" });
    allow.addEventListener("click", () => {
      allow.disabled = true;
      decline.disabled = true;
      void this.approve(id, review.fingerprint);
    });
    decline.addEventListener("click", () => {
      buttons.remove();
      card.createEl("p", { text: "Not running. Reload the note to review again." });
    });
  }

  /** Visible "scripts are off" notice with a shortcut to the setting. */
  private renderScriptsDisabled(parent: ParentNode, reason: string): void {
    const notice = document.createElement("div");
    notice.className = "janus-error janus-js-disabled";
    notice.append(`Janus: JavaScript is disabled. ${reason} `);
    const button = document.createElement("button");
    button.textContent = "Open settings";
    button.addEventListener("click", () => this.openSettings());
    notice.append(button);
    parent.append(notice);
  }

  private openSettings(): void {
    const setting = (this.app as unknown as {
      setting?: { open?: () => void; openTabById?: (id: string) => void };
    }).setting;
    setting?.open?.();
    setting?.openTabById?.("janus");
  }

  private renderBlockFailure(block: RenderBlock, shell: LoadingShell, error: unknown): string {
    const message = errorMessage(error);
    if (block.mode === "openui") renderOpenUiError(shell.host, [], message);
    else this.renderLoadError(shell.host, `Janus – ${blockRenderLabel(block)}: ${message}`);
    return message;
  }

  private createChrome(
    el: HTMLElement,
    ctx: MarkdownPostProcessorContext,
    source: string,
    block: RenderBlock,
    widgetsRoot: string
  ): ChromeHandle {
    const chrome = createBlockChrome(el, blockLabel(block), blockKind(block));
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
    const handle = {
      chrome,
      child: null as unknown as MarkdownRenderChild,
      protect: false,
      revealCleanup: null as (() => void) | null,
      discard: () => {
        handle.revealCleanup?.();
        handle.revealCleanup = null;
        chrome.root.remove();
        handle.child?.unload();
      }
    };
    const child = new MarkdownRenderChild(el);
    child.onunload = () => {
      if (handle.child === child && !handle.protect) chrome.root.remove();
    };
    handle.child = child;
    ctx.addChild(child);
    return handle;
  }

  private mount(
    shell: LoadingShell,
    label: string,
    config: WidgetConfig,
    content: ResolvedBlock,
    ctx: MarkdownPostProcessorContext,
    api: JanusApi,
    options: MountEntryOptions
  ): string | null {
    const { host, child } = shell;
    host.replaceChildren();
    host.classList.remove("janus-loading");
    host.removeAttribute("aria-busy");
    const shadow = host.attachShadow({ mode: "open" });

    const styleEl = document.createElement("style");
    styleEl.textContent = SHADOW_BASE_CSS + rewriteHoverSelectors(content.css);
    shadow.append(styleEl);

    const htmlEl = document.createElement("html");
    const headEl = document.createElement("head");
    const bodyEl = document.createElement("body");
    bodyEl.className = document.body.className;
    htmlEl.append(headEl, bodyEl);
    const scriptsAllowed = this.getSettings().enableJavaScript === true;
    let scriptsSkipped = !scriptsAllowed && content.js.trim().length > 0;
    // The markup is the user's own widget file from their vault. With JavaScript off it first
    // passes stripActiveContent (scripts, event handlers, javascript: URLs).
    if (scriptsAllowed) {
      // eslint-disable-next-line no-unsanitized/property -- the user's own widget markup, rendered inside a Shadow DOM
      bodyEl.innerHTML = content.markup;
    } else {
      const safe = stripActiveContent(content.markup);
      // eslint-disable-next-line no-unsanitized/property -- sanitized by stripActiveContent just above
      bodyEl.innerHTML = safe.markup;
      if (safe.stripped) scriptsSkipped = true;
    }
    shadow.append(htmlEl);
    if (scriptsSkipped) {
      this.renderScriptsDisabled(shadow, "This widget's scripts did not run.");
    }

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

    const portal = new WidgetPortal(host, htmlEl, shadow, styleEl.textContent ?? "", this.getSettings);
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
        const value: unknown = Reflect.get(target, property, target);
        return typeof value === "function" ? (value as (...args: unknown[]) => unknown).bind(target) : value;
      }
    });

    const entry: MountedWidget = {
      host,
      done: false,
      key: options.instanceKey,
      signature: options.signature,
      parked: false,
      owner: child,
      binding: options.binding,
      liveConfig,
      pending: [],
      parkTimer: null,
      releasedAt: 0,
      assets: content.assets,
      chrome: options.chrome,
      chromeHold: null,
      portal,
      cleanup: () => {
        for (const item of entry.pending) {
          clearTimeout(item.timer);
          item.stopWatching?.();
        }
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
        this.releaseChromeHold(entry);
        entry.chrome?.discard();
        entry.chrome = null;
        host.remove();
      }
    };
    trace("widget mounted", { key: options.instanceKey, label, live: this.mounted.size + 1 });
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
    const scopedDocument = createScopedDocument(shadow, htmlEl, headEl, bodyEl, portal);
    const timers = createScopedTimers();
    unloadCallbacks.add(() => timers.cleanup());
    const scopedWindow = createScopedWindow(scopedDocument, widgetApi, windowListeners, timers);

    child.onunload = () => this.releaseOwner(entry, child);

    try {
      if (!scriptsAllowed) return null;
      if (content.mount) {
        const cleanup = content.mount(htmlEl, readonlyConfig, widgetApi);
        if (typeof cleanup === "function") unloadCallbacks.add(cleanup);
      }
      // Bare names (setInterval, ResizeObserver, ...) resolve to the tracked versions too.
      const globalNames = Object.keys(timers.globals);
      const aliases = ["self", "globalThis"];
      // Running the widget's own script is the plugin's purpose: it is code the user wrote in their
      // vault, it runs only when the JavaScript permission is on, and nothing is fetched remotely.
      // eslint-disable-next-line @typescript-eslint/no-implied-eval -- user widget script, see above
      const runner = new Function(
        "janus", "root", "host", "document", "window",
        ...globalNames, ...aliases, ...NODE_GLOBALS,
        content.js
      ) as (...args: unknown[]) => unknown;
      runner(
        widgetApi, scopedRoot, host, scopedDocument, scopedWindow,
        ...globalNames.map(name => timers.globals[name]),
        ...aliases.map(() => scopedWindow),
        ...NODE_GLOBALS.map(() => undefined)
      );
      return null;
    } catch (error) {
      // The host's light DOM is never rendered (the shadow tree has no slot), so the
      // error must live inside the shadow root to be visible.
      const failure = document.createElement("div");
      failure.className = "janus-error";
      const detail = errorMessage(error);
      const nodeUse = /\b(require|process|Buffer|electron|global)\b/.test(detail);
      failure.textContent = `Janus – ${label}: ${detail}${nodeUse ? ` ${NODE_ERROR_HINT}` : ""}`;
      shadow.append(failure);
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
    status.setText(label === "OpenUI" ? "Loading OpenUI" : "Loading widget");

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
    if (entry.done || entry.owner !== child || entry.parked) return;
    if (!entry.pending.length) {
      // Live Preview often removes a block and renders the identical one a moment
      // later. Wait briefly so that render can take this widget over instead of
      // running its script again.
      entry.parked = true;
      trace("widget parked", { key: entry.key, waitMs: PARK_WAIT_MS });
      if (entry.parkTimer) clearTimeout(entry.parkTimer);
      entry.parkTimer = setTimeout(() => {
        entry.parkTimer = null;
        this.cleanEntry(entry);
      }, PARK_WAIT_MS);
      return;
    }
    entry.releasedAt = performance.now();
    trace("old container unloaded", { hostStillInDocument: entry.host.isConnected });
    this.holdChrome(entry);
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
    newChrome: ChromeHandle | null
  ): boolean {
    if (block.mode !== "widget" && block.mode !== "inline" && block.mode !== "openui") return false;
    const signature = blockSignature(block);
    for (const entry of this.mounted) {
      if (entry.done || entry.key !== key) continue;
      // Parked, or its block is already out of the document but Obsidian has not
      // unloaded it yet. A block that is still in a document belongs to another pane.
      if ((entry.parked || !entry.binding.el.isConnected) && entry.signature === signature) {
        trace("parked widget adopted", { key, hostStillInDocument: entry.host.isConnected });
        entry.parked = false;
        // The old header went away with the old block; use the freshly built one.
        entry.chrome?.discard();
        entry.chrome = null;
        const usedChrome = this.adoptChrome(entry, block, binding, newChrome);
        this.attach(entry, block.config, binding, usedChrome?.chrome ?? null, null);
        return true;
      }
      const at = entry.pending.findIndex(item => item.signature === signature);
      if (at === -1) continue;
      const pending = entry.pending[at];
      trace("render arrived", {
        sinceWriteMs: Math.round(performance.now() - pending.at),
        hostStillInDocument: entry.host.isConnected,
        layers: pending.state?.layers.length ?? 0,
        order: entry.host.isConnected ? "old block still present" : "host already detached at render"
      });
      for (const item of entry.pending.splice(0, at + 1)) {
        clearTimeout(item.timer);
        item.stopWatching?.();
      }
      entry.signature = signature;
      const usedChrome = this.adoptChrome(entry, block, binding, newChrome);
      this.attach(entry, block.config, binding, usedChrome?.chrome ?? null, pending.state);
      return true;
    }
    return false;
  }

  /** Reuse the existing header DOM; only rewire its actions for the new block. */
  private adoptChrome(
    entry: MountedWidget,
    block: RenderBlock,
    binding: BlockBinding,
    newChrome: ChromeHandle | null
  ): ChromeHandle | null {
    if (!chromeEnabled(block.config)) {
      this.releaseChromeHold(entry);
      entry.chrome?.discard();
      entry.chrome = null;
      newChrome?.discard();
      return null;
    }

    if (entry.chrome) {
      const handle = entry.chrome;
      handle.protect = false;
      if (newChrome) {
        const actions = Array.from(newChrome.chrome.actions.children);
        newChrome.discard();
        handle.chrome.actions.replaceChildren(...actions);
      }
      const target = binding.el;
      const child = new MarkdownRenderChild(target);
      child.onunload = () => { if (handle.child === child) handle.chrome.root.remove(); };
      handle.child = child;
      binding.ctx.addChild(child);
      return handle;
    }

    if (newChrome) {
      entry.chrome = newChrome;
      return newChrome;
    }
    return null;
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
      this.moveEntry(entry, el, state);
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
      if (!entry.done && entry.binding.el === el) this.moveEntry(entry, el, state);
    }, 1000);
    observer.observe(el.ownerDocument.body, { childList: true, subtree: true });
  }

  /** Hold the header at its old position while the old block is removed. */
  private holdChrome(entry: MountedWidget): void {
    if (entry.chromeHold || !entry.chrome) return;
    entry.chrome.revealCleanup?.();
    entry.chrome.revealCleanup = null;
    const root = entry.chrome.chrome.root;
    if (!root.isConnected) return;
    const rect = root.getBoundingClientRect();
    if (rect.width < 1 || rect.height < 1) return;
    const doc = root.ownerDocument;
    // Start above the whole code-block wrapper; the preview block is removed with the old block.
    const block = entry.binding.el.closest(".cm-embed-block") ?? entry.binding.el;
    let view = block.parentElement;
    while (view && view !== doc.body && view !== doc.documentElement) {
      const position = doc.defaultView?.getComputedStyle(view).position;
      if (position && position !== "static") break;
      view = view.parentElement;
    }
    if (!view) view = doc.body ?? doc.documentElement;
    if (!view) return;

    const computed = doc.defaultView?.getComputedStyle(root);
    const marginTop = parseFloat(computed?.marginTop ?? "0") || 0;
    const marginBottom = parseFloat(computed?.marginBottom ?? "0") || 0;
    const fixed = view === doc.body || view === doc.documentElement;
    const viewRect = view.getBoundingClientRect();
    const left = fixed
      ? rect.left
      : rect.left - viewRect.left - view.clientLeft + view.scrollLeft;
    const top = fixed
      ? rect.top - marginTop
      : rect.top - viewRect.top - view.clientTop + view.scrollTop - marginTop;
    const layer = doc.createElement("div");
    layer.className = "janus-header-hold";
    layer.style.cssText = (fixed ? "position:fixed;" : "position:absolute;") +
      "left:" + left + "px;top:" + top +
      "px;width:" + rect.width + "px;height:" + (rect.height + marginTop + marginBottom) +
      "px;z-index:1000;pointer-events:none;overflow:visible;display:flex;";
    const placeholder = doc.createElement("div");
    placeholder.className = "janus-header-placeholder";
    placeholder.style.cssText = "height:" + rect.height + "px;width:" + rect.width +
      "px;margin:" + marginTop + "px 0 " + marginBottom +
      "px;visibility:hidden;pointer-events:none;";
    const opacity = computed?.opacity ?? "1";
    entry.chromeHold = { layer, placeholder, style: root.getAttribute("style") ?? "", opacity };
    trace("header held", {
      opacity,
      height: round2(rect.height),
      width: round2(rect.width),
      marginBottom,
      left: round2(rect.left),
      top: round2(rect.top),
      layerLeft: round2(left),
      layerTop: round2(top),
      mode: fixed ? "fixed" : "absolute",
      container: view.tagName + "." + String(view.className).split(" ")[0],
      padding: computed?.padding,
      fontSize: computed?.fontSize,
      dpr: doc.defaultView?.devicePixelRatio
    });

    root.parentNode?.insertBefore(placeholder, root);
    root.classList.add("janus-chrome-held");
    root.style.opacity = opacity;
    // Resolve inherited metrics before leaving the editor context.
    if (computed) {
      root.style.padding = computed.padding;
      root.style.fontFamily = computed.fontFamily;
      root.style.fontSize = computed.fontSize;
      root.style.fontWeight = computed.fontWeight;
      root.style.lineHeight = computed.lineHeight;
      root.style.letterSpacing = computed.letterSpacing;
      root.style.boxSizing = computed.boxSizing;
      root.style.borderBottom = computed.borderBottom;
      root.style.gap = computed.gap;
      root.style.alignItems = computed.alignItems;
    }
    view.append(layer);
    layer.append(root);
  }

  /** Move a held header into the new block, or detach it when the entry ends. */
  private releaseChromeHold(entry: MountedWidget, target?: HTMLElement | null): void {
    const hold = entry.chromeHold;
    if (!hold) return;
    entry.chromeHold = null;
    const root = entry.chrome?.chrome.root;
    if (root && target) {
      if (hold.placeholder.isConnected && hold.placeholder.parentElement === target) {
        hold.placeholder.replaceWith(root);
      } else {
        target.prepend(root);
      }
      if (hold.style) root.setAttribute("style", hold.style);
      else root.removeAttribute("style");
      root.classList.remove("janus-chrome-held");
      root.classList.add("janus-chrome-instant");
      root.style.opacity = hold.opacity;
      this.keepChromeVisible(entry, root);
      this.traceChrome(root, "header placed");
    } else {
      entry.chrome?.revealCleanup?.();
      entry.chrome && (entry.chrome.revealCleanup = null);
      hold.placeholder.remove();
    }
    hold.layer.remove();
    trace("header released", { to: target ? "block" : "none" });
  }

  /**
   * The rebuilt block can briefly lose :hover. Keep the captured opacity until
   * the pointer moves again (or a short fallback) instead of dropping it after
   * two frames, which made the header fade on some saves.
   */
  private keepChromeVisible(entry: MountedWidget, root: HTMLElement): void {
    const handle = entry.chrome;
    if (!handle) return;
    handle.revealCleanup?.();
    const doc = root.ownerDocument;
    const view = doc.defaultView;
    let finished = false;
    let frame = 0;
    const timer = view?.setTimeout(finish, 2000) ?? 0;
    const removeListeners = (): void => {
      doc.removeEventListener("pointermove", finish, true);
      doc.removeEventListener("pointerdown", finish, true);
      doc.removeEventListener("scroll", finish, true);
      doc.removeEventListener("wheel", finish, true);
      doc.removeEventListener("keydown", finish, true);
    };
    function finish(): void {
      if (finished) return;
      finished = true;
      removeListeners();
      if (timer) view?.clearTimeout(timer);
      if (view) {
        frame = view.requestAnimationFrame(() => {
          frame = 0;
          if (!entry.chrome || entry.chrome.chrome.root !== root) return;
          root.style.removeProperty("opacity");
          root.classList.remove("janus-chrome-instant");
        });
      }
      if (entry.chrome) entry.chrome.revealCleanup = null;
    }
    const cancel = (): void => {
      if (finished) return;
      finished = true;
      removeListeners();
      if (timer) view?.clearTimeout(timer);
      if (frame && view) view.cancelAnimationFrame(frame);
      frame = 0;
      if (entry.chrome) entry.chrome.revealCleanup = null;
    };
    handle.revealCleanup = cancel;
    for (const type of ["pointermove", "pointerdown", "scroll", "wheel", "keydown"]) {
      doc.addEventListener(type, finish, { capture: true, once: true });
    }
  }

  /** Move the reused header only when the new container is in the document. */
  private placeChrome(entry: MountedWidget, el: HTMLElement): void {
    if (entry.chromeHold) this.releaseChromeHold(entry, el);
    const root = entry.chrome?.chrome.root;
    if (!root) return;
    if (root.parentElement === el) return;
    if (root.isConnected && el.isConnected) {
      try {
        el.moveBefore(root, el.firstChild);
        this.traceChrome(root, "header placed");
        return;
      } catch {
        // Fall back to a normal prepend.
      }
    }
    el.prepend(root);
    this.traceChrome(root, "header placed");
  }

  /** Log where the header actually landed after the current frame. */
  private traceChrome(root: HTMLElement, message: string): void {
    const view = root.ownerDocument.defaultView;
    view?.requestAnimationFrame(() => {
      if (!root.isConnected) return;
      const rect = root.getBoundingClientRect();
      const scroller = root.ownerDocument.querySelector<HTMLElement>(".cm-scroller");
      trace(message, {
        left: round2(rect.left),
        top: round2(rect.top),
        width: round2(rect.width),
        height: round2(rect.height),
        scrollTop: scroller ? Math.round(scroller.scrollTop) : null,
        dpr: root.ownerDocument.defaultView?.devicePixelRatio
      });
    });
  }

  /** Move the host, then restore what the move may have dropped. */
  private moveEntry(entry: MountedWidget, el: HTMLElement, state: InteractionState | null): void {
    const fresh = entry.host.isConnected ? captureInteraction(entry.host) : null;
    const layers = fresh?.layers.length ? fresh.layers : state?.layers ?? [];
    const effective = fresh
      ? { ...fresh, layers, left: state?.left ?? false }
      : state;
    if (entry.chrome) this.placeChrome(entry, el);
    const how = moveHost(entry.host, el);
    restoreInteraction(entry.host, effective);
    entry.portal.refreshHover();
    trace("moved", {
      how,
      gapMs: entry.releasedAt ? Math.round(performance.now() - entry.releasedAt) : 0
    });
    entry.releasedAt = 0;
  }

  /** A config write made by the widget itself, as opposed to the config editor. */
  private async writeOwnConfig(entry: MountedWidget, patch: ConfigPatch): Promise<boolean> {
    if (entry.chrome) {
      entry.chrome.protect = true;
      // Move the header out before Obsidian removes the old block. Start from the current
      // hover opacity, because the rebuilt block can briefly lose :hover.
      this.holdChrome(entry);
    }
    const state = captureInteraction(entry.host);
    const stopWatching = state ? watchForFocusLeave(entry.host, state) : null;
    try {
      const changed = await this.setBlockConfig(
        entry.binding.el,
        entry.binding.ctx,
        patch,
        entry,
        state,
        stopWatching
      );
      if (!entry.done && entry.chromeHold && !entry.pending.length) {
        this.releaseChromeHold(entry, entry.binding.el.isConnected ? entry.binding.el : null);
      }
      return changed;
    } catch (error) {
      if (!entry.done && entry.chromeHold && !entry.pending.length) {
        this.releaseChromeHold(entry, entry.binding.el.isConnected ? entry.binding.el : null);
      }
      throw error;
    }
  }

  private cleanEntry(entry: MountedWidget): void {
    if (entry.done) return;
    entry.done = true;
    trace("widget cleaned", {
      key: entry.key,
      hadPendingWrite: entry.pending.length > 0,
      hostConnected: entry.host.isConnected,
      containerConnected: entry.binding.el.isConnected,
      live: this.mounted.size - 1,
      stack: traceStack()
    });
    entry.cleanup();
    this.mounted.delete(entry);
  }

  /** Remove every mounted widget when the plugin unloads. */
  /** Clean up widgets that are only waiting to be re-attached (before a forced re-render). */
  dropParked(): void {
    for (const entry of [...this.mounted]) {
      if (entry.parked) this.cleanEntry(entry);
    }
  }

  destroy(): void {
    for (const entry of [...this.mounted]) this.cleanEntry(entry);
  }

  private async setBlockConfig(
    el: HTMLElement,
    ctx: MarkdownPostProcessorContext,
    patch: ConfigPatch,
    author?: MountedWidget,
    state?: InteractionState | null,
    stopWatching?: (() => void) | null
  ): Promise<boolean> {
    let changed = false;
    let expected: PendingWrite | null = null;
    try {
      const info = ctx.getSectionInfo(el);
      if (!info) throw new Error("BLOCK_NOT_FOUND: could not locate the code block.");

      const file = this.app.vault.getAbstractFileByPath(ctx.sourcePath);
      if (!file || !isFile(file) || file.extension !== "md") {
        throw new Error(`NOT_FOUND: ${ctx.sourcePath}`);
      }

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
              stopWatching: stopWatching ?? null,
              at: performance.now(),
              timer: setTimeout(() => {
                author.pending = author.pending.filter(other => other !== item);
                item.stopWatching?.();
                item.stopWatching = null;
                if (!author.pending.length && author.chromeHold) {
                  this.releaseChromeHold(author, author.binding.el.isConnected ? author.binding.el : null);
                }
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
        failed.stopWatching?.();
      } else {
        stopWatching?.();
      }
      throw error;
    }
    if (!expected) stopWatching?.();
    return changed;
  }

  private renderInvalidWidget(el: HTMLElement, ctx: MarkdownPostProcessorContext, name: string): void {
    const card = el.createDiv({ cls: "janus-error" });
    const shown = name.trim() ? `“${truncate(name.trim(), 80)}” is not a widget name.` : "This block has no widget name.";
    card.createDiv({ text: `Janus: ${shown}` });
    card.createDiv({ text: "Start the block with an HTML tag for HTML, CSS or JavaScript, or a statement like root = ... for OpenUI. You can also add a marker as the first line." });
    const actions = card.createDiv({ cls: "janus-error-actions janus-no-print" });
    for (const marker of ["@inline", "@openui"]) {
      const button = actions.createEl("button", { text: `Add ${marker}`, cls: "janus-error-action" });
      button.type = "button";
      button.addEventListener("click", () => {
        void this.addBlockMarker(el, ctx, button, marker);
      });
    }
  }

  private async addBlockMarker(
    el: HTMLElement,
    ctx: MarkdownPostProcessorContext,
    button: HTMLButtonElement,
    marker: string
  ): Promise<void> {
    const info = ctx.getSectionInfo(el);
    if (!info) {
      button.textContent = `Add ${marker} manually`;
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
        const next = insertBlockMarker(content, info.lineStart, marker);
        if (next === null) throw new Error("BLOCK_NOT_FOUND");
        return next;
      });
      button.textContent = "Added";
    } catch (error) {
      button.textContent = errorMessage(error) === "BLOCK_NOT_FOUND"
        ? "Could not update the block"
        : `Failed; add ${marker} manually`;
      button.disabled = false;
      console.error("Janus block marker error:", error);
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

  /** The program of an OpenUI widget folder, or null when it has no index.openui. */
  private async readOpenUiWidget(base: string): Promise<string | null> {
    const file = this.app.vault.getAbstractFileByPath(`${base}/index.openui`);
    if (!file || !isFile(file)) return null;
    return this.app.vault.cachedRead(file);
  }

  private async listWidgets(widgetsRoot: string): Promise<WidgetEntry[]> {
    const root = this.app.vault.getAbstractFileByPath(widgetsRoot);
    if (!root || !isFolder(root)) return [];

    const entries = await Promise.all(root.children.map(async child => {
      if (isFile(child) || !ID_RE.test(child.name)) return null;
      const base = `${widgetsRoot}/${child.name}`;
      const program = this.app.vault.getAbstractFileByPath(`${base}/index.openui`);
      if (program && isFile(program)) {
        let title = humanizeWidgetId(child.name);
        let description = "";
        let icon = "";
        try {
          const meta = this.app.vault.getAbstractFileByPath(`${base}/widget.json`);
          if (meta && isFile(meta)) {
            const parsed: unknown = JSON.parse(await this.app.vault.cachedRead(meta));
            const record = parsed && typeof parsed === "object" ? parsed as Record<string, unknown> : {};
            if (typeof record.title === "string" && record.title.trim()) title = record.title.trim();
            if (typeof record.description === "string") description = record.description.trim();
            if (typeof record.icon === "string") icon = record.icon.trim();
          }
        } catch {
          // Keep the fallback metadata.
        }
        return { id: child.name, title, description, icon };
      }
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
