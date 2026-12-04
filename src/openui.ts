import type { ElementNode, ParseResult } from "@openuidev/lang-core";
import type { WidgetConfig } from "./types";
import type { WidgetApi } from "./widget-api";
import {
  buildSystemPrompt,
  type OpenUiPackRegistry,
  type OpenUiRenderContext,
  type OpenUiRenderer,
  type OpenUiRuntime
} from "./openui-pack";

export interface OpenUiRenderResult {
  markup: string;
  errors: string[];
  css: string;
  mount?: (root: HTMLElement, janus: WidgetApi, config: WidgetConfig) => (() => void) | void;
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

export async function renderOpenUi(
  source: string,
  registry?: OpenUiPackRegistry | null,
  config: WidgetConfig = {}
): Promise<OpenUiRenderResult> {
  if (!registry) {
    return {
      markup: "",
      css: "",
      errors: ["OpenUI component packs are not available yet. Janus does not ship built-in OpenUI components."]
    };
  }

  let runtime: OpenUiRuntime | null;
  try {
    runtime = await registry.getRuntime();
  } catch (error) {
    return {
      markup: "",
      css: "",
      errors: [`Could not load OpenUI packs: ${error instanceof Error ? error.message : String(error)}`]
    };
  }
  if (!runtime) {
    return {
      markup: "",
      css: "",
      errors: ["OpenUI component packs are not installed. Add a pack under Janus/openui/packs."]
    };
  }

  let result: ParseResult;
  try {
    result = runtime.parser.parse(source);
  } catch (error) {
    return {
      markup: "",
      css: runtime.css,
      errors: [`OpenUI could not parse this program: ${error instanceof Error ? error.message : String(error)}`]
    };
  }

  const errors = result.meta.errors
    .filter(error => error.severity !== "warning")
    .map(error => error.message);
  if (result.meta.incomplete) errors.push("The OpenUI program is incomplete.");
  if (result.meta.unresolved.length) {
    errors.push(`Unresolved OpenUI references: ${result.meta.unresolved.join(", ")}.`);
  }
  if (!result.root) {
    if (!errors.length) errors.push(`OpenUI did not produce a ${runtime.root} component.`);
    return { markup: "", errors, css: runtime.css };
  }

  const rootName = componentName(result.root);
  if (rootName !== runtime.root) {
    errors.push(`OpenUI root must be ${runtime.root}, not ${rootName ?? "(unknown)"}.`);
  }
  if (errors.length) return { markup: "", errors, css: runtime.css };

  return {
    ...renderOpenUiTree(result.root, runtime, config),
    css: runtime.css
  };
}
