import type { ToolProvider, ToolSpec } from "@openuidev/lang-core";
import { insertUnderHeading, replaceText, toggleTask } from "./note-edits";
import { MAX_QUERY_ROWS } from "./note-query";
import type { WidgetApi } from "./widget-api";

/**
 * Vault tools for OpenUI `Query(...)` and `Mutation(...)`.
 *
 * Every tool is a thin wrapper over the same `WidgetApi` that HTML/JS widgets use, so read
 * and write policies (`writeFolders`, own-note rules, size limits) apply unchanged. The
 * tools never touch Obsidian directly.
 */

type Args = Record<string, unknown>;

interface VaultTool {
  kind: "query" | "mutation";
  description: string;
  /** One-line argument and result summary shown to the model. */
  signature: string;
  run: (api: WidgetApi, args: Args, hooks?: VaultToolHooks) => unknown;
}

/** Callbacks the runtime hands to tools that change block state. */
export interface VaultToolHooks {
  /** Called after the block config was written, so config variables follow. */
  onConfigSet?: (patch: Record<string, string | number | boolean | null>) => void;
}

function text(args: Args, key: string, required = true): string {
  const value = args[key];
  if (typeof value === "string" && value.length) return value;
  if (required) throw new Error(`"${key}" must be a non-empty string`);
  return "";
}

function optionalText(args: Args, key: string): string | undefined {
  const value = args[key];
  return typeof value === "string" && value.length ? value : undefined;
}

function optionalBool(args: Args, key: string): boolean | undefined {
  const value = args[key];
  return typeof value === "boolean" ? value : undefined;
}

function optionalNumber(args: Args, key: string): number | undefined {
  const value = args[key];
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function stringList(args: Args, key: string): string[] | undefined {
  const value = args[key];
  if (value === undefined || value === null) return undefined;
  if (!Array.isArray(value) || value.some(item => typeof item !== "string")) {
    throw new Error(`"${key}" must be a list of strings`);
  }
  return value as string[];
}

function notes(api: WidgetApi, args: Args): Promise<unknown> {
  const where = args.where;
  if (where !== undefined && (typeof where !== "object" || where === null || Array.isArray(where))) {
    throw new Error('"where" must be an object of frontmatter field values');
  }
  return api.vault.query(optionalText(args, "folder"), {
    recursive: optionalBool(args, "recursive"),
    fields: stringList(args, "fields"),
    tag: optionalText(args, "tag"),
    where: where as Record<string, unknown> | undefined,
    sortBy: optionalText(args, "sortBy"),
    order: args.order === "desc" ? "desc" : args.order === "asc" ? "asc" : undefined,
    limit: optionalNumber(args, "limit"),
    offset: optionalNumber(args, "offset"),
    dateField: optionalText(args, "dateField"),
    from: optionalText(args, "from"),
    to: optionalText(args, "to"),
    useFileName: optionalBool(args, "useFileName")
  });
}

const TOOLS: Record<string, VaultTool> = {
  vault_notes: {
    kind: "query",
    description: "List notes with their frontmatter, optionally filtered, sorted and paged. Rows contain path, name, date and the frontmatter fields.",
    signature: '{folder?, recursive?, fields?: string[], tag?, where?: {field: value}, sortBy?, order?: "asc"|"desc", limit?, offset?, from?, to?, dateField?} -> {rows: [{path, name, date?, ...frontmatter}], total}',
    run: notes
  },
  vault_files: {
    kind: "query",
    description: "List files (any type) under a folder.",
    signature: "{folder?, recursive?} -> {rows: [{path, name, extension, size, mtime}], total}",
    run: (api, args) => {
      const rows = api.vault.listFiles(optionalText(args, "folder"), { recursive: optionalBool(args, "recursive") });
      return { rows: rows.slice(0, MAX_QUERY_ROWS), total: rows.length };
    }
  },
  vault_read: {
    kind: "query",
    description: "Read a text file.",
    signature: "{path} -> {path, content}",
    run: async (api, args) => ({ path: text(args, "path"), content: await api.vault.read(text(args, "path")) })
  },
  vault_read_many: {
    kind: "query",
    description: "Read several text files at once.",
    signature: "{paths: string[]} -> {rows: [{path, content}]}",
    run: async (api, args) => ({ rows: await api.vault.readMany(stringList(args, "paths") ?? []) })
  },
  vault_read_json: {
    kind: "query",
    description: "Read and parse a JSON file.",
    signature: "{path} -> {path, data}",
    run: async (api, args) => ({ path: text(args, "path"), data: await api.vault.readJSON(text(args, "path")) })
  },
  vault_stat: {
    kind: "query",
    description: "File information; exists is false when missing.",
    signature: "{path} -> {exists, path?, type?, extension?, size?, ctime?, mtime?}",
    run: (api, args) => api.vault.stat(text(args, "path"))
  },
  vault_exists: {
    kind: "query",
    description: "Whether a path exists.",
    signature: "{path} -> {exists}",
    run: (api, args) => ({ exists: api.vault.exists(text(args, "path")) })
  },
  vault_frontmatter: {
    kind: "query",
    description: "Frontmatter of a note; defaults to the note that holds this block.",
    signature: "{path?} -> {path?, frontmatter}",
    run: (api, args) => {
      const path = optionalText(args, "path");
      return { path: path ?? api.context.sourcePath, frontmatter: api.frontmatter.get(path) };
    }
  },
  vault_tags: {
    kind: "query",
    description: "Tags of a note; defaults to the note that holds this block.",
    signature: "{path?} -> {rows: string[]}",
    run: (api, args) => ({ rows: api.metadata.tags(optionalText(args, "path")) })
  },
  vault_aliases: {
    kind: "query",
    description: "Aliases of a note; defaults to the note that holds this block.",
    signature: "{path?} -> {rows: string[]}",
    run: (api, args) => ({ rows: api.metadata.aliases(optionalText(args, "path")) })
  },
  vault_headings: {
    kind: "query",
    description: "Headings of a note; defaults to the note that holds this block.",
    signature: "{path?} -> {rows: [{heading, level}]}",
    run: (api, args) => ({ rows: api.metadata.headings(optionalText(args, "path")) })
  },
  vault_links: {
    kind: "query",
    description: "Outgoing links of a note; defaults to the note that holds this block.",
    signature: "{path?} -> {rows: [{link, original, ...}]}",
    run: (api, args) => ({ rows: api.metadata.links(optionalText(args, "path")) })
  },
  vault_backlinks: {
    kind: "query",
    description: "Notes that link to a note; defaults to the note that holds this block.",
    signature: "{path?} -> {rows: [{path, count}]}",
    run: (api, args) => ({ rows: api.metadata.backlinks(optionalText(args, "path")) })
  },
  vault_today: {
    kind: "query",
    description: "Today's date as YYYY-MM-DD.",
    signature: "{} -> {date}",
    run: api => ({ date: api.dates.today() })
  },
  http_request: {
    kind: "query",
    description: "HTTP GET through Obsidian (http and https only). Queries re-run automatically, so only GET and HEAD are allowed.",
    signature: "{url, method?: \"GET\"|\"HEAD\", headers?} -> {status, text, json}",
    run: async (api, args) => {
      const method = (optionalText(args, "method") ?? "GET").toUpperCase();
      if (method !== "GET" && method !== "HEAD") throw new Error("http_request only allows GET and HEAD in a Query");
      const response = await api.requestUrl({
        url: text(args, "url"),
        method,
        headers: (args.headers ?? undefined) as Record<string, string> | undefined
      });
      return { status: response.status, text: response.text, json: response.json };
    }
  },

  vault_create: {
    kind: "mutation",
    description: "Create a new file; fails when it already exists.",
    signature: "{path, content} -> {path, mtime, created}",
    run: (api, args) => api.vault.create(text(args, "path"), typeof args.content === "string" ? args.content : "")
  },
  vault_write: {
    kind: "mutation",
    description: "Create or overwrite a file. Pass expectedMtime to refuse when the file changed.",
    signature: "{path, content, expectedMtime?} -> {path, mtime, created}",
    run: (api, args) => api.vault.write(text(args, "path"), typeof args.content === "string" ? args.content : "", {
      expectedMtime: optionalNumber(args, "expectedMtime")
    })
  },
  vault_append: {
    kind: "mutation",
    description: "Append text to a file, creating it when missing.",
    signature: "{path, text} -> {path, mtime, created}",
    run: (api, args) => api.vault.append(text(args, "path"), typeof args.text === "string" ? args.text : "")
  },
  vault_prepend: {
    kind: "mutation",
    description: "Prepend text to a file (after any frontmatter).",
    signature: "{path, text} -> {path, mtime, created}",
    run: (api, args) => api.vault.prepend(text(args, "path"), typeof args.text === "string" ? args.text : "")
  },
  vault_replace: {
    kind: "mutation",
    description: "Replace text in a file. Fails when the text is not found. Edits the current content, so changes made elsewhere are kept.",
    signature: "{path, find, replace, all?} -> {path, mtime, created}",
    run: (api, args) => {
      const find = text(args, "find");
      const replacement = typeof args.replace === "string" ? args.replace : "";
      return api.vault.process(text(args, "path"), content => replaceText(content, find, replacement, args.all === true));
    }
  },
  vault_toggle_task: {
    kind: "mutation",
    description: "Check or uncheck a Markdown task (- [ ]). Identify it by line number or by text that exactly one task contains; pass done to set it instead of flipping it.",
    signature: "{path, line? | text?, done?} -> {path, mtime, created}",
    run: (api, args) => {
      const target = { line: optionalNumber(args, "line"), text: optionalText(args, "text"), done: optionalBool(args, "done") };
      return api.vault.process(text(args, "path"), content => toggleTask(content, target));
    }
  },
  vault_insert_under_heading: {
    kind: "mutation",
    description: "Add text at the end of the section under a heading, such as a log entry under ## Today. Fails when the heading is missing.",
    signature: "{path, heading, text} -> {path, mtime, created}",
    run: (api, args) => {
      const heading = text(args, "heading");
      const added = text(args, "text");
      return api.vault.process(text(args, "path"), content => insertUnderHeading(content, heading, added));
    }
  },
  vault_write_json: {
    kind: "mutation",
    description: "Write a value as formatted JSON.",
    signature: "{path, value} -> {path, mtime, created}",
    run: (api, args) => api.vault.writeJSON(text(args, "path"), args.value)
  },
  vault_update_frontmatter: {
    kind: "mutation",
    description: "Merge fields into a note's frontmatter; null removes a field. Defaults to the note that holds this block.",
    signature: "{path?, patch: {field: value}} -> {path?, frontmatter}",
    run: async (api, args) => {
      const patch = args.patch;
      if (typeof patch !== "object" || patch === null || Array.isArray(patch)) {
        throw new Error('"patch" must be an object of frontmatter fields');
      }
      const path = optionalText(args, "path");
      return { path: path ?? api.context.sourcePath, frontmatter: await api.frontmatter.update(path, patch as Args) };
    }
  },
  vault_create_folder: {
    kind: "mutation",
    description: "Create a folder.",
    signature: "{path} -> {path}",
    run: (api, args) => api.vault.createFolder(text(args, "path"))
  },
  vault_move: {
    kind: "mutation",
    description: "Move or rename a file.",
    signature: "{path, newPath} -> {path, oldPath}",
    run: (api, args) => api.vault.move(text(args, "path"), text(args, "newPath"))
  },
  vault_delete: {
    kind: "mutation",
    description: "Delete a file (moves it to the trash).",
    signature: "{path} -> {deleted}",
    run: async (api, args) => ({ deleted: await api.vault.delete(text(args, "path")) })
  },
  block_set_config: {
    kind: "mutation",
    description: "Save settings in this block's config lines in the note. Keys become $variables.",
    signature: "{<key>: string|number|boolean|null, ...} -> {updated}",
    run: async (api, args, hooks) => {
      const patch: Record<string, string | number | boolean | null> = {};
      for (const [key, value] of Object.entries(args)) {
        if (value === null || ["string", "number", "boolean"].includes(typeof value)) {
          patch[key] = value as string | number | boolean | null;
        } else {
          throw new Error(`ARGS_INVALID: config value "${key}" must be a string, number, boolean or null.`);
        }
      }
      const updated = await api.block.setConfig(patch);
      if (updated) hooks?.onConfigSet?.(patch);
      return { updated };
    }
  },
  vault_open: {
    kind: "mutation",
    description: "Open a note in the editor.",
    signature: "{path, newPane?} -> {opened}",
    run: async (api, args) => ({
      opened: await api.navigation.open(text(args, "path"), { newPane: optionalBool(args, "newPane") })
    })
  }
};

export const OPENUI_VAULT_TOOL_NAMES = Object.keys(TOOLS);

export function isVaultMutation(toolName: string): boolean {
  return TOOLS[toolName]?.kind === "mutation";
}

/** A tool provider bound to one block's widget API. */
export function createVaultToolProvider(api: WidgetApi, hooks?: VaultToolHooks): ToolProvider {
  return {
    async callTool(toolName: string, args: Args): Promise<unknown> {
      const tool = Object.prototype.hasOwnProperty.call(TOOLS, toolName) ? TOOLS[toolName] : undefined;
      if (!tool) {
        throw new Error(`Unknown tool "${toolName}". Available: ${OPENUI_VAULT_TOOL_NAMES.join(", ")}.`);
      }
      return tool.run(api, args && typeof args === "object" ? args : {}, hooks);
    }
  };
}

/**
 * Tool descriptions for the model prompt. Result shapes are described in the description
 * because the tools return plain JSON.
 */
export function vaultToolSpecs(): ToolSpec[] {
  return OPENUI_VAULT_TOOL_NAMES.map(name => {
    const tool = TOOLS[name];
    return {
      name,
      description: `${tool.description} Arguments and result: ${tool.signature}`,
      inputSchema: { type: "object", additionalProperties: true },
      outputSchema: { type: "object", additionalProperties: true },
      annotations: tool.kind === "query" ? { readOnlyHint: true } : { destructiveHint: name === "vault_delete" }
    };
  });
}
