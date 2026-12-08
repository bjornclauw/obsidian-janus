import { createParser, generateSystemPrompt } from "@openuidev/lang-core";
import { vaultToolSpecs } from "./openui-tools";
import type {
  ComponentGroup,
  ComponentPromptSpec,
  LibraryJSONSchema,
  LibrarySpec,
  Parser
} from "@openuidev/lang-core";
import type { App } from "obsidian";
import { errorMessage, vaultPaths } from "./core";
import type { WidgetConfig } from "./types";
import type { OpenUiRuntimeContext } from "./openui-runtime";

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

export interface OpenUiPackPrompt {
  preamble?: string;
  examples?: string[];
  additionalRules?: string[];
}

export interface OpenUiPackManifest {
  apiVersion: number;
  id: string;
  name?: string;
  version?: string;
  minJanus?: string;
  /** Upstream source and version the manifest was generated from. */
  source?: string;
  /** Only the official pack should declare the root. */
  root?: string;
  /** Shared JSON Schema definitions referenced by component props. */
  defs?: Record<string, unknown>;
  /** Prompt grouping and notes owned by the pack. */
  componentGroups?: ComponentGroup[];
  /** Prompt examples and rules owned by the pack. */
  prompt?: OpenUiPackPrompt;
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
  openui?: OpenUiRuntimeContext;
}

export type OpenUiMountContext = OpenUiRenderContext;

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
  /** Packs that were skipped because they failed to load. */
  warnings: string[];
  componentGroups: ComponentGroup[];
  prompt: { preamble?: string; examples: string[]; additionalRules: string[] };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function optionalString(value: unknown, field: string, where: string): string | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== "string") throw new Error(`OpenUI pack ${field} must be a string${where}.`);
  return value;
}

function optionalStringList(value: unknown, field: string, where: string): string[] | undefined {
  if (value === undefined) return undefined;
  if (!Array.isArray(value) || value.some(item => typeof item !== "string")) {
    throw new Error(`OpenUI pack ${field} must be an array of strings${where}.`);
  }
  return value as string[];
}

function optionalRecord(value: unknown, field: string, where: string): Record<string, unknown> | undefined {
  if (value === undefined) return undefined;
  if (!isRecord(value)) throw new Error(`OpenUI pack ${field} must be an object${where}.`);
  return value;
}

function optionalComponentGroups(value: unknown, where: string): ComponentGroup[] | undefined {
  if (value === undefined) return undefined;
  if (!Array.isArray(value)) throw new Error(`OpenUI pack componentGroups must be an array${where}.`);
  return value.map((group, index) => {
    if (!isRecord(group) || typeof group.name !== "string" || !Array.isArray(group.components)
      || group.components.some(name => typeof name !== "string")) {
      throw new Error(`OpenUI pack componentGroups[${index}] must have a name and a components array${where}.`);
    }
    const notes = optionalStringList(group.notes, `componentGroups[${index}].notes`, where);
    return {
      name: group.name,
      components: group.components as string[],
      ...(notes ? { notes } : {})
    };
  });
}

function optionalPrompt(value: unknown, where: string): OpenUiPackPrompt | undefined {
  if (value === undefined) return undefined;
  if (!isRecord(value)) throw new Error(`OpenUI pack prompt must be an object${where}.`);
  return {
    preamble: optionalString(value.preamble, "prompt.preamble", where),
    examples: optionalStringList(value.examples, "prompt.examples", where),
    additionalRules: optionalStringList(value.additionalRules, "prompt.additionalRules", where)
  };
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
    source: optionalString(value.source, "source", where),
    root,
    defs: optionalRecord(value.defs, "defs", where),
    componentGroups: optionalComponentGroups(value.componentGroups, where),
    prompt: optionalPrompt(value.prompt, where),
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

  const defs: Record<string, unknown> = {};
  const properties: Record<string, unknown> = {};
  const required: string[] = [];
  const owners = new Map<string, string>();

  for (const pack of packs) {
    for (const [name, definition] of Object.entries(pack.manifest.defs ?? {})) {
      if (!isRecord(definition)) {
        throw new Error(`OpenUI schema definition "${name}" must be an object (${pack.manifest.id}).`);
      }
      const owner = owners.get(name);
      if (owner) {
        throw new Error(`OpenUI name "${name}" is already declared by "${owner}" and cannot be reused by "${pack.manifest.id}".`);
      }
      owners.set(name, pack.manifest.id);
      defs[name] = definition;
    }
  }

  for (const pack of packs) {
    for (const [name, component] of Object.entries(pack.manifest.components)) {
      const owner = owners.get(name);
      if (owner) {
        throw new Error(`OpenUI name "${name}" is already declared by "${owner}" and cannot be reused by "${pack.manifest.id}".`);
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
    private readonly packsRoot: () => string,
    /** Pack render.js is user code; it only loads while the global JavaScript permission is on. */
    private readonly allowCode: () => boolean = () => true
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
    if (!this.allowCode()) return null;
    const adapter = this.app.vault.adapter;
    let listing: { files: string[]; folders: string[] };
    try {
      listing = await adapter.list(this.packsRoot());
    } catch {
      return null;
    }

    const packs: OpenUiPack[] = [];
    const renderers = new Map<string, OpenUiRenderer>();
    const warnings: string[] = [];
    const owners = new Map<string, string>();
    let css = "";

    for (const folder of listing.folders ?? []) {
      try {
        const manifestPath = `${folder}/pack.json`;
        if (!(await adapter.exists(manifestPath))) continue;
        const manifest = validatePackManifest(JSON.parse(await adapter.read(manifestPath)), folder);
        const pack: OpenUiPack = { dir: folder, manifest };
        const packRenderers = new Map<string, OpenUiRenderer>();

        const scriptPath = `${pack.dir}/render.js`;
        if (await adapter.exists(scriptPath)) {
          const code = await adapter.read(scriptPath);
          const register = (name: unknown, renderer: unknown): void => {
            if (typeof name !== "string" || !pack.manifest.components[name]) {
              throw new Error(`OpenUI pack "${pack.manifest.id}" registered an unknown component: ${String(name)}.`);
            }
            if (typeof renderer === "function") {
              packRenderers.set(name, { render: renderer as OpenUiRenderer["render"] });
              return;
            }
            if (!isRecord(renderer) || (typeof renderer.render !== "function" && typeof renderer.mount !== "function")) {
              throw new Error(`OpenUI component "${name}" needs a render or mount function.`);
            }
            packRenderers.set(name, {
              render: typeof renderer.render === "function" ? renderer.render as OpenUiRenderer["render"] : undefined,
              mount: typeof renderer.mount === "function" ? renderer.mount as OpenUiRenderer["mount"] : undefined
            });
          };

          try {
            // Packs are code the user installed in their vault; they run only when the JavaScript
            // permission is on, and nothing is fetched remotely.
            // eslint-disable-next-line @typescript-eslint/no-implied-eval -- user-installed pack, see above
            (new Function("janus", code) as (janus: unknown) => void)({ openui: { register } });
          } catch (error) {
            throw new Error(`OpenUI pack "${pack.manifest.id}" failed to load: ${errorMessage(error)}`);
          }
        }

        const names = [
          ...Object.keys(pack.manifest.defs ?? {}),
          ...Object.keys(pack.manifest.components)
        ];
        if (new Set(names).size !== names.length) {
          throw new Error(`OpenUI pack "${pack.manifest.id}" declares a name more than once.`);
        }
        const conflict = names.find(name => owners.has(name));
        if (conflict) {
          throw new Error(`OpenUI name "${conflict}" is already declared by "${owners.get(conflict)}".`);
        }

        let packCss = "";
        const cssPath = `${pack.dir}/style.css`;
        if (await adapter.exists(cssPath)) packCss = await adapter.read(cssPath);

        for (const name of names) owners.set(name, pack.manifest.id);
        packs.push(pack);
        for (const [name, renderer] of packRenderers) renderers.set(name, renderer);
        if (packCss) css += `${css ? "\n" : ""}${packCss}`;
      } catch (error) {
        const message = `OpenUI pack ${folder} skipped: ${errorMessage(error)}`;
        warnings.push(message);
        console.warn("Janus:", message);
      }
    }
    if (!packs.length) return null;

    const { schema, root } = buildLibrarySchema(packs);
    const parser = createParser(schema, root);
    const componentGroups = packs.flatMap(pack => pack.manifest.componentGroups ?? []);
    const examples = packs.flatMap(pack => pack.manifest.prompt?.examples ?? []);
    const additionalRules = packs.flatMap(pack => pack.manifest.prompt?.additionalRules ?? []);
    const preamble = packs
      .map(pack => pack.manifest.prompt?.preamble?.trim())
      .filter((value): value is string => Boolean(value))
      .join("\n\n");

    return {
      root,
      parser,
      schema,
      renderers,
      css,
      packs,
      warnings,
      componentGroups,
      prompt: { preamble: preamble || undefined, examples, additionalRules }
    };
  }
}

/** Keep unsupported action and state syntax out of the prompt while preserving positional slots. */
function promptSignature(signature: string): string {
  return signature
    .replace(/ActionExpression/g, "any")
    .replace(/\$binding<([^>]+)>/g, "$1");
}

const VAULT_TOOL_EXAMPLES = [
  `tasks = Query("vault_notes", {folder: "Projects", fields: ["status", "due"], sortBy: "due", limit: 20}, {rows: [], total: 0})
root = Stack([
  TextContent("Open projects"),
  Table([Col("Note", tasks.rows.name), Col("Due", tasks.rows.due)])
])`,
  `log = Mutation("vault_append", {path: "Janus/data/log.md", text: "- logged\\n"})
root = Stack([Button("Log it", Action([@Run(log)]))])`
];

/** Build the agent prompt from the components that have native renderers. */
export function buildSystemPrompt(runtime: OpenUiRuntime): string {
  const specs = new Map<string, OpenUiComponentManifest>();
  for (const pack of runtime.packs) {
    for (const [name, component] of Object.entries(pack.manifest.components)) {
      specs.set(name, component);
    }
  }

  const components: Record<string, ComponentPromptSpec> = {};
  for (const name of runtime.renderers.keys()) {
    const component = specs.get(name);
    if (!component) continue;
    components[name] = {
      signature: promptSignature(component.signature ?? `${name}()`),
      description: component.description
    };
  }
  if (!Object.keys(components).length) {
    throw new Error("No OpenUI components with native renderers are installed.");
  }

  const available = new Set(Object.keys(components));
  const componentGroups = runtime.componentGroups
    .map(group => ({ ...group, components: group.components.filter(name => available.has(name)) }))
    .filter(group => group.components.length);

  const library: LibrarySpec = {
    root: runtime.root,
    components,
    componentGroups,
    schema: runtime.schema
  };

  return generateSystemPrompt({
    library,
    promptOptions: {
      preamble: runtime.prompt.preamble ?? "Create a clear, compact interface for an Obsidian note. Use only the installed Janus OpenUI components.",
      examples: runtime.prompt.examples.length ? runtime.prompt.examples : undefined,
      toolCalls: true,
      tools: vaultToolSpecs(),
      toolExamples: VAULT_TOOL_EXAMPLES,
      bindings: true,
      builtinFunctions: false,
      additionalRules: [
        ...runtime.prompt.additionalRules,
        "Use $variables for local state and declare them before use.",
        "Actions are limited to @Set($variable, value), @Reset($variable), @OpenUrl(url), @Run(queryOrMutation) and Action([...]) of those.",
        "Query(tool, args, defaults) and Mutation(tool, args) call only the vault tools listed above; every tool returns an object, so give Query defaults the same shape (for example {rows: [], total: 0}).",
        "Reads see the whole vault. Writes only succeed inside the folders the user allows, so write under Janus/data unless the user names another folder.",
        "The block's config lines are available as read-only-by-convention $variables (for example `city: Gent` is $city); declare a default with $city = \"Gent\" and the config overrides it. $widget and $sourcePath hold the widget id and the note path. @Set changes a variable in memory only; Mutation(\"block_set_config\", {city: $draft}) saves it into the config lines in the note.",
        "Do not use assistant or custom actions; they are not available in this build.",
        "When the pack provides Form and FormControl, use rules for input validation; validation runs locally.",
        "Keep the layout compact and readable at note width.",
        "Never ask for custom CSS; the component pack owns the styling."
      ]
    }
  });
}
