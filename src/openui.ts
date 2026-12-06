import { evaluateRoot } from "@openuidev/lang-core";
import type { ElementNode, Library, OpenUIError, ParseResult } from "@openuidev/lang-core";
import type { WidgetConfig } from "./types";
import {
  buildSystemPrompt,
  type OpenUiPackRegistry,
  type OpenUiRenderContext,
  type OpenUiRenderer,
  type OpenUiRuntime
} from "./openui-pack";
import {
  createOpenUiRuntime,
  type OpenUiHostBridges,
  type OpenUiRuntimeContext,
  type OpenUiRuntimeHandle,
  type OpenUiStateAccessor
} from "./openui-runtime";

export interface OpenUiDiagnostic {
  source: "parser" | "runtime" | "query" | "mutation";
  code: string;
  message: string;
  statementId?: string;
  component?: string;
  path?: string;
  hint?: string;
  severity?: "warning";
}

export interface OpenUiRenderResult {
  markup: string;
  errors: string[];
  diagnostics?: OpenUiDiagnostic[];
  css: string;
  mount?: (root: HTMLElement, config: WidgetConfig) => (() => void) | void;
}

export interface OpenUiRenderOptions {
  host?: OpenUiHostBridges;
  state?: OpenUiStateAccessor;
  onError?: (message: string) => void;
  openUrl?: (url: string) => void;
  confirmExternal?: (url: string) => boolean | Promise<boolean>;
}

function diagnostic(
  source: OpenUiDiagnostic["source"],
  code: string,
  message: string,
  extra: Omit<Partial<OpenUiDiagnostic>, "source" | "code" | "message"> = {}
): OpenUiDiagnostic {
  return { source, code, message, ...extra };
}

function escapeHtml(value: unknown): string {
  return String(value ?? "").replace(/[&<>"']/g, character => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[character] ?? character);
}

function formatNumber(value: number): string {
  if (!Number.isFinite(value)) return "0";
  return Number.isInteger(value) ? String(value) : String(Math.round(value * 10) / 10);
}

function componentName(node: { type?: string; typeName?: string }): string | undefined {
  if (typeof node.typeName === "string") return node.typeName;
  return typeof node.type === "string" && node.type !== "element" ? node.type : undefined;
}

interface MountTask {
  id: string;
  typeName: string;
  renderer: OpenUiRenderer;
  props: Record<string, unknown>;
  formName?: string;
}

/** Render a parsed OpenUI tree with the pack renderers that are installed. */
export function renderOpenUiTree(
  tree: ElementNode,
  runtime: OpenUiRuntime,
  config: WidgetConfig,
  openui?: OpenUiRuntimeContext,
  onError?: (message: string) => void
): Pick<OpenUiRenderResult, "markup" | "errors" | "mount"> {
  const errors: string[] = [];
  const mounts: MountTask[] = [];
  let nextId = 1;

  const render = (value: unknown): string => {
    if (value === null || value === undefined || typeof value === "boolean") return "";
    if (Array.isArray(value)) return value.map(render).join("");
    if (typeof value !== "object") return escapeHtml(value);

    const node = value as { type?: string; typeName?: string; props?: Record<string, unknown> };
    const typeName = componentName(node);
    if (!typeName) return "";
    const props = node.props ?? {};
    const children = (): string => render(props.children);
    const context: OpenUiRenderContext = {
      escape: escapeHtml,
      formatNumber,
      renderChildren: render,
      config,
      openui
    };

    const renderer = runtime.renderers.get(typeName);
    if (!renderer) {
      const known = Boolean(runtime.schema?.$defs?.[typeName]);
      const reason = known ? "has no native renderer yet" : "is not installed";
      return `<div class="janus-openui-missing" data-janus-openui-component="${escapeHtml(typeName)}" role="note"><span>OpenUI component <strong>${escapeHtml(typeName)}</strong> ${reason}.</span>${children()}</div>`;
    }

    if (renderer.mount) {
      const id = `openui-${nextId++}`;
      let inner = "";
      if (renderer.render) {
        try {
          const result = renderer.render(props, context);
          if (typeof result !== "string") throw new Error("render() must return a string");
          inner = result;
        } catch (error) {
          errors.push(`OpenUI component ${typeName}: ${error instanceof Error ? error.message : String(error)}`);
          inner = `<div class="janus-openui-error">${escapeHtml(`OpenUI component ${typeName} failed to render.`)}</div>`;
        }
      }
      mounts.push({ id, typeName, renderer, props, formName: openui?.getFormName() });
      return `<div class="janus-openui-mount" data-janus-openui-mount="${id}">${inner}</div>`;
    }

    if (renderer.render) {
      try {
        const result = renderer.render(props, context);
        if (typeof result !== "string") throw new Error("render() must return a string");
        return result;
      } catch (error) {
        errors.push(`OpenUI component ${typeName}: ${error instanceof Error ? error.message : String(error)}`);
        return `<div class="janus-openui-error">${escapeHtml(`OpenUI component ${typeName} failed to render.`)}</div>`;
      }
    }

    return `<div class="janus-openui-missing" data-janus-openui-component="${escapeHtml(typeName)}" role="note"><span>OpenUI component <strong>${escapeHtml(typeName)}</strong> has no renderer.</span>${children()}</div>`;
  };

  const markup = render(tree);

  const mount = mounts.length
    ? (root: HTMLElement, blockConfig: WidgetConfig): (() => void) => {
        const cleanups: Array<() => void> = [];
        for (const task of mounts) {
          const container = root.querySelector<HTMLElement>(`[data-janus-openui-mount="${task.id}"]`);
          if (!container || !task.renderer.mount) continue;
          const context: OpenUiRenderContext = {
            escape: escapeHtml,
            formatNumber,
            renderChildren: render,
            config: blockConfig,
            openui
          };
          if (task.formName !== undefined) openui?.beginForm(task.formName);
          try {
            const result = task.renderer.mount(container, task.props, context);
            if (typeof result === "function") cleanups.push(result);
            else if (result && typeof result.destroy === "function") cleanups.push(() => result.destroy?.());
          } catch (error) {
            const message = `OpenUI component ${task.typeName}: ${error instanceof Error ? error.message : String(error)}`;
            errors.push(message);
            onError?.(message);
            console.error("Janus OpenUI mount error:", error);
          } finally {
            if (task.formName !== undefined) openui?.endForm();
          }
        }
        return () => {
          for (const cleanup of cleanups.reverse()) {
            try {
              cleanup();
            } catch (error) {
              console.error("Janus OpenUI cleanup error:", error);
            }
          }
        };
      }
    : undefined;

  return { markup, errors, mount };
}

/** Map a lang-core runtime error to the card's structured diagnostic shape. */
function openUiErrorDiagnostic(error: OpenUIError): OpenUiDiagnostic {
  return {
    source: error.source,
    code: error.code,
    message: error.message,
    statementId: error.statementId,
    component: error.component,
    path: error.path,
    hint: error.hint,
    severity: error.severity
  };
}

interface OpenUiBlockOptions {
  parseResult: ParseResult;
  runtime: OpenUiRuntime;
  config: WidgetConfig;
  handle: OpenUiRuntimeHandle;
  library: Library;
  onError?: (message: string) => void;
}

interface OpenUiBlockRender {
  markup: string;
  errors: string[];
  diagnostics: OpenUiDiagnostic[];
  mount?: (root: HTMLElement, config: WidgetConfig) => (() => void) | void;
}

interface FocusSnapshot {
  selector: string;
  start?: number;
  end?: number;
  scrollTop: number;
  scrollLeft: number;
}

function cssEscape(value: string): string {
  return typeof CSS !== "undefined" && typeof CSS.escape === "function"
    ? CSS.escape(value)
    : value.replace(/["\\]/g, "\\$&");
}

function focusSelector(active: HTMLElement): string {
  const mount = active.closest<HTMLElement>("[data-janus-openui-mount]");
  const mountId = mount?.getAttribute("data-janus-openui-mount");
  if (mount && mountId) {
    const path: string[] = [];
    let node: HTMLElement | null = active;
    while (node && node !== mount) {
      const parent: HTMLElement | null = node.parentElement;
      if (!parent) break;
      const index = Array.prototype.indexOf.call(parent.children, node) + 1;
      path.unshift(`${node.tagName.toLowerCase()}:nth-child(${index})`);
      node = parent;
    }
    if (path.length) {
      return `[data-janus-openui-mount="${cssEscape(mountId)}"] ${path.join(" > ")}`;
    }
  }
  if (active.id) return `#${cssEscape(active.id)}`;
  for (const attribute of ["data-name", "data-value", "name", "aria-label"]) {
    const value = active.getAttribute(attribute);
    if (value) return `[${attribute}="${cssEscape(value)}"]`;
  }
  return active.tagName.toLowerCase();
}

function captureFocus(root: HTMLElement): FocusSnapshot | null {
  const scope = root.getRootNode() as Document | ShadowRoot;
  const active = scope.activeElement;
  if (!(active instanceof HTMLElement) || !root.contains(active)) return null;
  const body = root.querySelector<HTMLElement>("body");
  const snapshot: FocusSnapshot = {
    selector: focusSelector(active),
    scrollTop: body?.scrollTop ?? root.scrollTop,
    scrollLeft: body?.scrollLeft ?? root.scrollLeft
  };
  if (
    (typeof HTMLInputElement !== "undefined" && active instanceof HTMLInputElement)
    || (typeof HTMLTextAreaElement !== "undefined" && active instanceof HTMLTextAreaElement)
  ) {
    const input = active as HTMLInputElement | HTMLTextAreaElement;
    snapshot.start = input.selectionStart ?? undefined;
    snapshot.end = input.selectionEnd ?? undefined;
  }
  return snapshot;
}

function restoreFocus(root: HTMLElement, snapshot: FocusSnapshot | null): void {
  if (!snapshot) return;
  const body = root.querySelector<HTMLElement>("body");
  if (body) {
    body.scrollTop = snapshot.scrollTop;
    body.scrollLeft = snapshot.scrollLeft;
  }
  const next = root.querySelector<HTMLElement>(snapshot.selector);
  if (!next) return;
  try {
    next.focus({ preventScroll: true });
  } catch {
    next.focus();
  }
  if (
    (typeof HTMLInputElement !== "undefined" && next instanceof HTMLInputElement)
    || (typeof HTMLTextAreaElement !== "undefined" && next instanceof HTMLTextAreaElement)
  ) {
    const input = next as HTMLInputElement | HTMLTextAreaElement;
    if (snapshot.start !== undefined && snapshot.end !== undefined) {
      try {
        input.setSelectionRange(snapshot.start, snapshot.end);
      } catch {
        // Some input types (number, date) reject selection ranges.
      }
    }
  }
}

/** Evaluate, render and re-render one OpenUI block against its runtime store. */
class OpenUiBlock {
  private config: WidgetConfig;
  private root: HTMLElement | null = null;
  private body: HTMLElement | null = null;
  private mountFn: ((root: HTMLElement, config: WidgetConfig) => (() => void) | void) | null = null;
  private cleanup: (() => void) | null = null;
  private unsubscribe: (() => void) | null = null;
  private scheduled = false;
  private destroyed = false;
  private renderToken = 0;
  /** Signature of the markup currently on screen; null until the first render. */
  private shownSignature: string | null = null;

  private readonly onContentClick = (event: MouseEvent): void => {
    if (this.options.handle.handleContentClick?.(event)) {
      event.preventDefault();
    }
  };

  constructor(private readonly options: OpenUiBlockOptions) {
    this.config = options.config;
  }

  render(): OpenUiBlockRender {
    const evaluationErrors: OpenUIError[] = [];
    const tree = evaluateRoot(this.options.parseResult, {
      ctx: {
        getState: name => this.options.handle.store.get(name),
        resolveRef: () => undefined
      },
      library: this.options.library,
      store: this.options.handle.store,
      errors: evaluationErrors
    });
    const diagnostics = evaluationErrors.map(openUiErrorDiagnostic);
    if (!tree) {
      const message = `OpenUI did not produce a ${this.options.runtime.root} component.`;
      return {
        markup: "",
        errors: [message],
        diagnostics: [...diagnostics, diagnostic("parser", "no-root", message)]
      };
    }
    const rootName = componentName(tree);
    if (rootName !== this.options.runtime.root) {
      const message = `OpenUI root must be ${this.options.runtime.root}, not ${rootName ?? "(unknown)"}.`;
      return {
        markup: "",
        errors: [message],
        diagnostics: [...diagnostics, diagnostic("parser", "root-mismatch", message)]
      };
    }

    const rendered = renderOpenUiTree(
      tree,
      this.options.runtime,
      this.config,
      this.options.handle.openui,
      this.options.onError
    );
    const renderDiagnostics = rendered.errors.map(message =>
      diagnostic("runtime", "render-error", message)
    );
    const errors = [...diagnostics.map(error => error.message), ...rendered.errors];
    if (!errors.length) this.mountFn = rendered.mount ?? null;
    if (this.shownSignature === null && !errors.length) this.shownSignature = markupSignature(rendered.markup);
    return {
      markup: rendered.markup,
      errors,
      diagnostics: [...diagnostics, ...renderDiagnostics],
      mount: rendered.mount
    };
  }

  attach(root: HTMLElement, config: WidgetConfig): () => void {
    this.root = root;
    this.config = config;
    this.body = root.querySelector<HTMLElement>("body") ?? root;
    if (typeof root.addEventListener === "function") {
      root.addEventListener("click", this.onContentClick);
    }
    this.unsubscribe = this.options.handle.subscribe(() => this.schedule());
    try {
      const cleanup = this.mountFn?.(root, config);
      this.cleanup = typeof cleanup === "function" ? cleanup : null;
    } catch (error) {
      this.dispose();
      throw error;
    }
    this.hydrateMarkdown();
    return () => this.dispose();
  }

  private schedule(): void {
    if (this.destroyed || this.scheduled) return;
    this.scheduled = true;
    queueMicrotask(() => {
      this.scheduled = false;
      if (!this.destroyed) {
        void this.rerender().catch(error => {
          console.error("Janus OpenUI re-render error:", error);
        });
      }
    });
  }

  private async rerender(): Promise<void> {
    if (!this.root || !this.body) return;
    const token = ++this.renderToken;
    let next: OpenUiBlockRender;
    try {
      next = this.render();
    } catch (error) {
      console.error("Janus OpenUI re-render error:", error);
      return;
    }
    if (next.errors.length) {
      const message = next.errors.join("; ");
      this.options.onError?.(message);
      console.error("Janus OpenUI re-render errors:", message);
      return;
    }
    // Most state changes do not alter what is on screen. Swapping identical markup would
    // still reset scroll, <details>, selection, animations and component mount state.
    const signature = markupSignature(next.markup);
    if (signature === this.shownSignature) {
      this.options.handle.openui.markdown?.discard?.(next.markup);
      return;
    }
    const markup = await hydrateOpenUiMarkup(next.markup, this.options.handle.openui.markdown);
    if (token !== this.renderToken || this.destroyed || !this.root || !this.body) return;
    const focus = captureFocus(this.root);
    if (this.cleanup) {
      try {
        this.cleanup();
      } catch (error) {
        console.error("Janus OpenUI cleanup error:", error);
      }
    }
    this.cleanup = null;
    this.body.innerHTML = markup;
    this.shownSignature = signature;
    const cleanup = this.mountFn?.(this.root, this.config);
    this.cleanup = typeof cleanup === "function" ? cleanup : null;
    restoreFocus(this.root, focus);
    this.hydrateMarkdown();
  }

  private hydrateMarkdown(): void {
    const markdown = this.options.handle.openui.markdown;
    if (!markdown || typeof markdown.hydrate !== "function" || !this.root) return;
    try {
      const result = markdown.hydrate(this.root);
      if (result && typeof (result as Promise<void>).catch === "function") {
        (result as Promise<void>).catch(error => {
          console.error("Janus OpenUI markdown:", error);
        });
      }
    } catch (error) {
      console.error("Janus OpenUI markdown:", error);
    }
  }

  private dispose(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    if (typeof this.root?.removeEventListener === "function") {
      this.root.removeEventListener("click", this.onContentClick);
    }
    this.unsubscribe?.();
    this.unsubscribe = null;
    if (this.cleanup) {
      try {
        this.cleanup();
      } catch (error) {
        console.error("Janus OpenUI cleanup error:", error);
      }
    }
    this.cleanup = null;
    this.options.handle.dispose();
  }
}

function evaluationLibrary(runtime: OpenUiRuntime): Library {
  const components: Record<string, unknown> = {};
  for (const name of Object.keys(runtime.schema.properties ?? {})) {
    components[name] = { name, props: { shape: {} } };
  }
  return { components } as unknown as Library;
}

/** Markdown placeholders carry a per-render counter; ignore it when comparing markup. */
function markupSignature(markup: string): string {
  return markup.replace(/(data-janus-markdown(?:-inline)?=")janus-md-(?:inline-)?\d+"/g, '$1"');
}

/** Resolve Markdown placeholders before markup reaches the shadow, to avoid a blank frame. */
async function hydrateOpenUiMarkup(
  markup: string,
  markdown?: OpenUiRuntimeContext["markdown"]
): Promise<string> {
  if (!markdown?.hydrate || typeof document === "undefined") return markup;
  const container = document.createElement("div");
  container.innerHTML = markup;
  try {
    await markdown.hydrate(container);
  } catch (error) {
    console.error("Janus OpenUI markdown hydration:", error);
  }
  return container.innerHTML;
}

export async function openUiSystemPrompt(registry: OpenUiPackRegistry): Promise<string> {
  const runtime = await registry.getRuntime();
  if (!runtime) throw new Error("OpenUI component packs are not installed.");
  return buildSystemPrompt(runtime);
}

export async function renderOpenUi(
  source: string,
  registry?: OpenUiPackRegistry | null,
  config: WidgetConfig = {},
  options: OpenUiRenderOptions = {}
): Promise<OpenUiRenderResult> {
  if (!registry) {
    const message = "OpenUI component packs are not available yet. Janus does not ship built-in OpenUI components.";
    return {
      markup: "",
      css: "",
      errors: [message],
      diagnostics: [diagnostic("runtime", "runtime-error", message, {
        hint: "Install the official pack under Janus/openui/packs."
      })]
    };
  }

  let runtime: OpenUiRuntime | null;
  try {
    runtime = await registry.getRuntime();
  } catch (error) {
    const message = `Could not load OpenUI packs: ${error instanceof Error ? error.message : String(error)}`;
    return {
      markup: "",
      css: "",
      errors: [message],
      diagnostics: [diagnostic("runtime", "runtime-error", message)]
    };
  }
  if (!runtime) {
    const message = "OpenUI component packs are not installed. Add a pack under Janus/openui/packs.";
    return {
      markup: "",
      css: "",
      errors: [message],
      diagnostics: [diagnostic("runtime", "runtime-error", message, {
        hint: "Install the official pack under Janus/openui/packs."
      })]
    };
  }

  let result: ParseResult;
  try {
    result = runtime.parser.parse(source);
  } catch (error) {
    const message = `OpenUI could not parse this program: ${error instanceof Error ? error.message : String(error)}`;
    return {
      markup: "",
      css: runtime.css,
      errors: [message],
      diagnostics: [diagnostic("parser", "parse-exception", message)]
    };
  }

  const diagnostics: OpenUiDiagnostic[] = result.meta.errors
    .filter(error => error.severity !== "warning")
    .map(error => ({
      source: "parser",
      code: error.code,
      message: error.message,
      statementId: error.statementId,
      component: error.component,
      path: error.path,
      severity: error.severity
    }));
  const errors = diagnostics.map(error => error.message);

  if (result.meta.incomplete) {
    const message = "The OpenUI program is incomplete.";
    errors.push(message);
    diagnostics.push(diagnostic("parser", "parse-failed", message));
  }
  if (result.meta.unresolved.length) {
    const message = `Unresolved OpenUI references: ${result.meta.unresolved.join(", ")}.`;
    errors.push(message);
    diagnostics.push(diagnostic("parser", "parse-failed", message));
  }
  // Parsed but never executed: without this the UI would render with empty data and no hint.
  if (result.queryStatements?.length) {
    const message = "Query(...) is not available in Janus yet. Use $variables and literal data instead.";
    errors.push(message);
    diagnostics.push(diagnostic("query", "query-unsupported", message, {
      statementId: result.queryStatements[0]?.statementId
    }));
  }
  if (result.mutationStatements?.length) {
    const message = "Mutation(...) is not available in Janus yet. Use @Set and @Reset on $variables instead.";
    errors.push(message);
    diagnostics.push(diagnostic("mutation", "mutation-unsupported", message, {
      statementId: result.mutationStatements[0]?.statementId
    }));
  }
  if (!result.root) {
    if (!errors.length) {
      const message = `OpenUI did not produce a ${runtime.root} component.`;
      errors.push(message);
      diagnostics.push(diagnostic("parser", "no-root", message));
    }
    return { markup: "", errors, diagnostics, css: runtime.css };
  }

  const rootName = componentName(result.root);
  if (rootName !== runtime.root) {
    const message = `OpenUI root must be ${runtime.root}, not ${rootName ?? "(unknown)"}.`;
    errors.push(message);
    diagnostics.push(diagnostic("parser", "root-mismatch", message));
  }
  if (errors.length) return { markup: "", errors, diagnostics, css: runtime.css };

  const library = evaluationLibrary(runtime);
  const handle = createOpenUiRuntime({
    defaults: result.stateDeclarations,
    library,
    host: options.host,
    state: options.state,
    openUrl: options.openUrl,
    confirmExternal: options.confirmExternal,
    onDiagnostic: message => {
      console.warn("Janus OpenUI runtime:", message.message);
      options.onError?.(message.message);
    }
  });
  const block = new OpenUiBlock({
    parseResult: result,
    runtime,
    config,
    handle,
    library,
    onError: options.onError
  });
  const initial = block.render();
  diagnostics.push(...initial.diagnostics);
  if (initial.errors.length) {
    handle.dispose();
    return { markup: "", errors: initial.errors, diagnostics, css: runtime.css };
  }
  const markup = await hydrateOpenUiMarkup(initial.markup, options.host?.markdown);
  return {
    markup,
    errors: [],
    diagnostics,
    css: runtime.css,
    mount: (root, blockConfig) => block.attach(root, blockConfig)
  };
}
