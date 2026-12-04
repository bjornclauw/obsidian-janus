import type { ElementNode, ParseResult, ValidationError } from "@openuidev/lang-core";
import type { WidgetConfig } from "./types";
import type { WidgetApi } from "./widget-api";
import {
  buildSystemPrompt,
  type OpenUiPackRegistry,
  type OpenUiRenderContext,
  type OpenUiRenderer,
  type OpenUiRuntime
} from "./openui-pack";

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
  mount?: (root: HTMLElement, janus: WidgetApi, config: WidgetConfig) => (() => void) | void;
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
}

/** Render a parsed OpenUI tree with the pack renderers that are installed. */
export function renderOpenUiTree(
  tree: ElementNode,
  runtime: OpenUiRuntime,
  config: WidgetConfig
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
      config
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
      mounts.push({ id, typeName, renderer, props });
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
    ? (root: HTMLElement, janus: WidgetApi, blockConfig: WidgetConfig): (() => void) => {
        const cleanups: Array<() => void> = [];
        for (const task of mounts) {
          const container = root.querySelector<HTMLElement>(`[data-janus-openui-mount="${task.id}"]`);
          if (!container || !task.renderer.mount) continue;
          const context: OpenUiRenderContext & { janus: WidgetApi } = {
            escape: escapeHtml,
            formatNumber,
            renderChildren: render,
            config: blockConfig,
            janus
          };
          try {
            const result = task.renderer.mount(container, task.props, context);
            if (typeof result === "function") cleanups.push(result);
            else if (result && typeof result.destroy === "function") cleanups.push(() => result.destroy?.());
          } catch (error) {
            errors.push(`OpenUI component ${task.typeName}: ${error instanceof Error ? error.message : String(error)}`);
            console.error("Janus OpenUI mount error:", error);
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

export async function openUiSystemPrompt(registry: OpenUiPackRegistry): Promise<string> {
  const runtime = await registry.getRuntime();
  if (!runtime) throw new Error("OpenUI component packs are not installed.");
  return buildSystemPrompt(runtime);
}

function componentSignature(runtime: OpenUiRuntime, name?: string): string | undefined {
  if (!name) return undefined;
  for (const pack of runtime.packs) {
    const signature = pack.manifest.components[name]?.signature;
    if (signature) return signature;
  }
  return undefined;
}

function validationHint(error: ValidationError, runtime: OpenUiRuntime): string | undefined {
  const signature = componentSignature(runtime, error.component);
  switch (error.code) {
    case "type-mismatch":
    case "missing-required":
    case "null-required":
    case "excess-args":
      return signature ? `Signature: ${signature}` : "Check the component signature for this field.";
    case "unknown-component":
      return "Check the component name or install a pack that provides it.";
    case "inline-reserved":
      return "This name is reserved; choose a different component name.";
    case "unknown-function":
      return "Use a supported built-in function or remove the call.";
    case "query-cycle":
      return "Break the query reference cycle.";
    case "no-root":
      return `Wrap the program in root = ${runtime.root}([...]).`;
    default:
      return undefined;
  }
}

export async function renderOpenUi(
  source: string,
  registry?: OpenUiPackRegistry | null,
  config: WidgetConfig = {}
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
      hint: validationHint(error, runtime),
      severity: error.severity
    }));
  const errors = diagnostics.map(error => error.message);

  if (result.meta.incomplete) {
    const message = "The OpenUI program is incomplete.";
    errors.push(message);
    diagnostics.push(diagnostic("parser", "parse-failed", message, {
      hint: "Complete the program and reload the note."
    }));
  }
  if (result.meta.unresolved.length) {
    const message = `Unresolved OpenUI references: ${result.meta.unresolved.join(", ")}.`;
    errors.push(message);
    diagnostics.push(diagnostic("parser", "parse-failed", message, {
      hint: "Define the missing statement or remove the reference."
    }));
  }
  if (!result.root) {
    if (!errors.length) {
      const message = `OpenUI did not produce a ${runtime.root} component.`;
      errors.push(message);
      diagnostics.push(diagnostic("parser", "no-root", message, {
        hint: `Wrap the program in root = ${runtime.root}([...]).`
      }));
    }
    return { markup: "", errors, diagnostics, css: runtime.css };
  }

  const rootName = componentName(result.root);
  if (rootName !== runtime.root) {
    const message = `OpenUI root must be ${runtime.root}, not ${rootName ?? "(unknown)"}.`;
    errors.push(message);
    diagnostics.push(diagnostic("parser", "root-mismatch", message, {
      hint: `Use root = ${runtime.root}([...]).`
    }));
  }
  if (errors.length) return { markup: "", errors, diagnostics, css: runtime.css };

  const tree = renderOpenUiTree(result.root, runtime, config);
  return {
    ...tree,
    diagnostics: tree.errors.map(message => diagnostic("runtime", "render-error", message)),
    css: runtime.css
  };
}
