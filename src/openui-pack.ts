import { createParser, generateSystemPrompt } from "@openuidev/lang-core";
import type {
  ComponentPromptSpec,
  LibraryJSONSchema,
  LibrarySpec,
  Parser
} from "@openuidev/lang-core";
import type { App } from "obsidian";
import { vaultPaths } from "./core";
import type { WidgetConfig } from "./types";
import type { WidgetApi } from "./widget-api";

/** Where OpenUI component packs live inside the vault root. */
export function openUiPacksPath(vaultRoot: string): string {
  return `${vaultPaths(vaultRoot).root}/openui/packs`;
}

export interface OpenUiComponentManifest {
  description?: string;
  signature?: string;
  props: Record<string, unknown>;
  render?: string;
}

export interface OpenUiPackManifest {
  apiVersion: number;
  id: string;
  name?: string;
  version?: string;
  minJanus?: string;
  /** Only the official pack should declare the root. */
  root?: string;
  components: Record<string, OpenUiComponentManifest>;
}

export interface OpenUiPack {
  dir: string;
  manifest: OpenUiPackManifest;
}

export interface OpenUiRenderContext {
  escape: (value: unknown) => string;
  formatNumber: (value: number) => string;
  renderChildren: (value: unknown) => string;
  config: WidgetConfig;
}

export interface OpenUiMountContext extends OpenUiRenderContext {
  janus: WidgetApi;
}

export type OpenUiRenderer = {
  render?: (props: Record<string, unknown>, context: OpenUiRenderContext) => string;
  mount?: (
    container: HTMLElement,
    props: Record<string, unknown>,
    context: OpenUiMountContext
  ) => void | (() => void) | { destroy?: () => void };
};

export interface OpenUiRuntime {
  root: string;
  parser: Parser;
  schema: LibraryJSONSchema;
  renderers: Map<string, OpenUiRenderer>;
  css: string;
  packs: OpenUiPack[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Validate one pack manifest and normalise its optional fields. */
export function validatePackManifest(value: unknown, dir = ""): OpenUiPackManifest {
  const where = dir ? ` (${dir})` : "";
  if (!isRecord(value)) throw new Error(`OpenUI pack.json must be an object${where}.`);
  if (value.apiVersion !== 1) throw new Error(`OpenUI pack apiVersion must be 1${where}.`);

  const id = typeof value.id === "string" ? value.id.trim() : "";
  if (!/^[a-z0-9][a-z0-9_-]{0,47}$/i.test(id)) {
    throw new Error(`OpenUI pack id is invalid${where}.`);
  }

  const root = typeof value.root === "string" && value.root.trim() ? value.root.trim() : undefined;
  const rawComponents = value.components;
  if (!isRecord(rawComponents) || !Object.keys(rawComponents).length) {
    throw new Error(`OpenUI pack needs a non-empty components object${where}.`);
  }

  const components: Record<string, OpenUiComponentManifest> = {};
  for (const [name, raw] of Object.entries(rawComponents)) {
    if (!/^[A-Za-z][A-Za-z0-9_]*$/.test(name)) {
      throw new Error(`OpenUI component name "${name}" is invalid${where}.`);
    }
    if (!isRecord(raw) || !isRecord(raw.props)) {
      throw new Error(`OpenUI component "${name}" needs a props schema${where}.`);
    }
    if (raw.props.type !== "object") {
      throw new Error(`OpenUI component "${name}" props must describe an object${where}.`);
    }
    components[name] = {
      description: typeof raw.description === "string" ? raw.description : undefined,
      signature: typeof raw.signature === "string" ? raw.signature : undefined,
      props: raw.props,
      render: typeof raw.render === "string" ? raw.render : undefined
    };
  }

  if (root && !components[root]) {
    throw new Error(`OpenUI pack root must name one of its components${where}.`);
  }

  return {
    apiVersion: 1,
    id,
    name: typeof value.name === "string" ? value.name : id,
    version: typeof value.version === "string" ? value.version : undefined,
    minJanus: typeof value.minJanus === "string" ? value.minJanus : undefined,
    root,
    components
  };
}

/** Merge installed pack manifests into the schema lang-core expects. */
export function buildLibrarySchema(packs: OpenUiPack[]): { schema: LibraryJSONSchema; root: string } {
  if (!packs.length) throw new Error("No OpenUI packs are installed.");
  const roots = new Set(packs.map(pack => pack.manifest.root).filter((root): root is string => Boolean(root)));
  if (roots.size === 0) throw new Error("No OpenUI pack declares a root component.");
  if (roots.size > 1) throw new Error("OpenUI packs declare more than one root component.");
  const root = [...roots][0];

  const defs: Record<string, Record<string, unknown>> = {};
  const properties: Record<string, unknown> = {};
  const required: string[] = [];
  const owners = new Map<string, string>();

  for (const pack of packs) {
    for (const [name, component] of Object.entries(pack.manifest.components)) {
      const owner = owners.get(name);
      if (owner) {
        throw new Error(`OpenUI component "${name}" is declared by both "${owner}" and "${pack.manifest.id}".`);
      }
      owners.set(name, pack.manifest.id);
      defs[name] = {
        ...component.props,
        ...(component.description ? { description: component.description } : {})
      };
      properties[name] = { $ref: `#/$defs/${name}` };
      required.push(name);
    }
  }

  return {
    root,
    schema: {
      type: "object",
      properties,
      required,
      additionalProperties: false,
      $defs: defs
    } as unknown as LibraryJSONSchema
  };
}

/** One loaded pack runtime. The registry caches it until `reset()`. */
export class OpenUiPackRegistry {
  private runtime: OpenUiRuntime | null = null;
  private loading: Promise<OpenUiRuntime | null> | null = null;

  constructor(
    private readonly app: App,
    private readonly packsRoot: () => string
  ) {}

  reset(): void {
    this.runtime = null;
    this.loading = null;
  }

  async getRuntime(): Promise<OpenUiRuntime | null> {
    if (this.runtime) return this.runtime;
    if (!this.loading) {
      this.loading = this.load().finally(() => {
        this.loading = null;
      });
    }
    this.runtime = await this.loading;
    return this.runtime;
  }

  private async load(): Promise<OpenUiRuntime | null> {
    const adapter = this.app.vault.adapter;
    let listing: { files: string[]; folders: string[] };
    try {
      listing = await adapter.list(this.packsRoot());
    } catch {
      return null;
    }

    const packs: OpenUiPack[] = [];
    for (const folder of listing.folders ?? []) {
      const manifestPath = `${folder}/pack.json`;
      if (!(await adapter.exists(manifestPath))) continue;
      const manifest = validatePackManifest(JSON.parse(await adapter.read(manifestPath)), folder);
      packs.push({ dir: folder, manifest });
    }
    if (!packs.length) return null;

    const { schema, root } = buildLibrarySchema(packs);
    const parser = createParser(schema, root);
    const renderers = new Map<string, OpenUiRenderer>();
    let css = "";

    for (const pack of packs) {
      const scriptPath = `${pack.dir}/render.js`;
      if (await adapter.exists(scriptPath)) {
        const code = await adapter.read(scriptPath);
        const register = (name: unknown, renderer: unknown): void => {
          if (typeof name !== "string" || !pack.manifest.components[name]) {
            throw new Error(`OpenUI pack "${pack.manifest.id}" registered an unknown component: ${String(name)}.`);
          }
          if (typeof renderer === "function") {
            renderers.set(name, { render: renderer as OpenUiRenderer["render"] });
            return;
          }
          if (!isRecord(renderer) || (typeof renderer.render !== "function" && typeof renderer.mount !== "function")) {
            throw new Error(`OpenUI component "${name}" needs a render or mount function.`);
          }
          renderers.set(name, {
            render: typeof renderer.render === "function" ? renderer.render as OpenUiRenderer["render"] : undefined,
            mount: typeof renderer.mount === "function" ? renderer.mount as OpenUiRenderer["mount"] : undefined
          });
        };

        try {
          new Function("janus", code)({ openui: { register } });
        } catch (error) {
          throw new Error(`OpenUI pack "${pack.manifest.id}" failed to load: ${error instanceof Error ? error.message : String(error)}`);
        }
      }

      const cssPath = `${pack.dir}/style.css`;
      if (await adapter.exists(cssPath)) css += `${css ? "\n" : ""}${await adapter.read(cssPath)}`;
    }

    return { root, parser, schema, renderers, css, packs };
  }
}

/** Build the agent prompt from the components that are actually installed. */
export function buildSystemPrompt(runtime: OpenUiRuntime): string {
  const components: Record<string, ComponentPromptSpec> = {};
  for (const pack of runtime.packs) {
    for (const [name, component] of Object.entries(pack.manifest.components)) {
      components[name] = {
        signature: component.signature ?? `${name}()`,
        description: component.description
      };
    }
  }

  const library: LibrarySpec = {
    root: runtime.root,
    components,
    schema: runtime.schema
  };

  return generateSystemPrompt({
    library,
    promptOptions: {
      preamble: "Create a clear, compact interface for an Obsidian note. Use only the installed Janus OpenUI components.",
      additionalRules: [
        "Keep the layout compact and readable at note width.",
        "Use Card and CardHeader for titled sections.",
        "Never ask for custom CSS; the component pack owns the styling."
      ]
    }
  });
}
