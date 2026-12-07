import { Notice, Platform, getAllTags, requestUrl } from "obsidian";
import type { App, CachedMetadata, TAbstractFile, TFile } from "obsidian";
import { JanusConfirmModal } from "./confirm";
import { applyNoteQuery, noteQueryListOptions } from "./note-query";
import type { NoteQueryOptions, NoteQueryResult } from "./note-query";
import {
  errorMessage,
  extensionOf,
  isFile,
  isInFolders,
  isRecord,
  localIsoDate,
  parseDateValue,
  parseFileNameDate,
  patchKeyProblem,
  readExpectedMtime,
  safePath,
  toPlainFrontmatter,
  utf8Bytes
} from "./core";
import type { WritePolicy } from "./core";
import type {
  ApiContext,
  EventRegistration,
  FileInfo,
  MoveResult,
  NoteInfo,
  PlainFrontmatter,
  ReadManyItem,
  StatResult,
  WidgetConfig,
  WriteResult
} from "./types";
import type {
  RequestResult,
  WidgetApi,
  WidgetEventPayload
} from "./widget-api";
import type { ConfigPatch } from "./janus-block";
export interface StateEntry {
  value: unknown;
}

/** Internal access to the same per-block state store used by `ui.state`. */
export interface StateAccessor {
  get(key: string): unknown;
  set(key: string, value: unknown): boolean;
  has(key: string): boolean;
  keys(): string[];
  delete(key: string): boolean;
  clear(): number;
}

type EventPayload = Record<string, unknown>;

function normalizeConfigPatch(value: unknown): ConfigPatch {
  if (!isRecord(value)) throw new Error("ARGS_INVALID: block config expects an object.");
  const entries = Object.entries(value);
  if (entries.length > 20) throw new Error("ARGS_INVALID: too many block config fields.");
  const patch: ConfigPatch = {};
  for (const [key, item] of entries) {
    if (patchKeyProblem(key)) {
      throw new Error(`ARGS_INVALID: invalid config key: ${key}`);
    }
    if (item === null || typeof item === "boolean") {
      patch[key] = item;
    } else if (typeof item === "string" && item.length <= 500) {
      patch[key] = item;
    } else if (typeof item === "number" && Number.isFinite(item)) {
      patch[key] = item;
    } else {
      throw new Error(`ARGS_INVALID: invalid config value for ${key}.`);
    }
  }
  return patch;
}

/** True for values that survive a JSON round-trip without losing data. */
function isJsonValue(value: unknown, seen = new WeakSet<object>()): boolean {
  if (value === null || typeof value === "string" || typeof value === "boolean") return true;
  if (typeof value === "number") return Number.isFinite(value);
  if (!Array.isArray(value) && !isRecord(value)) return false;
  if (seen.has(value)) return false;
  seen.add(value);
  return Object.values(value).every(item => isJsonValue(item, seen));
}

/** Keep widget code from mutating the stored value through a read. */
function cloneStateValue(value: unknown): unknown {
  if (value === null || typeof value !== "object") return value;
  try {
    return JSON.parse(JSON.stringify(value));
  } catch {
    return value;
  }
}

type EventSource = (app: App, handler: (payload: EventPayload) => void) => EventRegistration;

const EVENT_SOURCES = {
  modify: (app: App, handler: (payload: EventPayload) => void): EventRegistration => {
    const emitter = app.vault;
    return { emitter, ref: emitter.on("modify", (file: TAbstractFile) => handler({ path: file.path })) };
  },
  create: (app: App, handler: (payload: EventPayload) => void): EventRegistration => {
    const emitter = app.vault;
    return { emitter, ref: emitter.on("create", (file: TAbstractFile) => handler({ path: file.path })) };
  },
  delete: (app: App, handler: (payload: EventPayload) => void): EventRegistration => {
    const emitter = app.vault;
    return { emitter, ref: emitter.on("delete", (file: TAbstractFile) => handler({ path: file.path })) };
  },
  rename: (app: App, handler: (payload: EventPayload) => void): EventRegistration => {
    const emitter = app.vault;
    return {
      emitter,
      ref: emitter.on("rename", (file: TAbstractFile, oldPath: string) => handler({ path: file.path, oldPath }))
    };
  },
  metadata: (app: App, handler: (payload: EventPayload) => void): EventRegistration => {
    const emitter = app.metadataCache;
    return { emitter, ref: emitter.on("changed", (file: TFile) => handler({ path: file.path })) };
  }
} satisfies Record<string, EventSource>;

export type EventName = keyof typeof EVENT_SOURCES;

function isEventName(value: unknown): value is EventName {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(EVENT_SOURCES, value);
}

interface NormalizedEventFilter {
  path?: string;
  folder?: string;
  recursive: boolean;
}

const LIVE_EVENTS = ["modify", "create", "delete", "rename", "metadata"] as const;
const LIVE_DEBOUNCE_MS = 250;

function normalizeEventFilter(value: unknown): NormalizedEventFilter {
  const opts = isRecord(value) ? value : {};
  const rawPath = typeof opts.path === "string" && opts.path.trim() ? safePath(opts.path) : undefined;
  let folder: string | undefined;
  if (opts.folder === "") folder = "";
  else if (typeof opts.folder === "string" && opts.folder.trim()) folder = safePath(opts.folder);
  if (rawPath && folder !== undefined) {
    throw new Error("ARGS_INVALID: use either path or folder in an event filter, not both.");
  }
  return { path: rawPath, folder, recursive: opts.recursive !== false };
}

function matchesEventFilter(filter: NormalizedEventFilter, payload: EventPayload): boolean {
  const path = String(payload.path ?? "");
  if (filter.path) return path === filter.path;
  if (filter.folder === undefined) return true;
  if (filter.folder === "") return filter.recursive ? true : !path.includes("/");
  if (filter.recursive) return path.startsWith(filter.folder + "/");
  const index = path.lastIndexOf("/");
  return (index === -1 ? "" : path.slice(0, index)) === filter.folder;
}

const MAX_REQUEST_BYTES = 5_000_000;

export class JanusApi {
  constructor(
    private readonly app: App,
    private readonly policy: WritePolicy,
    private readonly stateStore: Map<string, StateEntry>
  ) {}

  /** Reuse the widget state store for internal per-block state. */
  createStateAccessor(instanceKey: string): StateAccessor {
    const context = { instanceKey } as ApiContext;
    const prefix = `${instanceKey}::`;
    return {
      get: key => this.stateGet(key, context),
      set: (key, value) => this.stateSet(key, value, context),
      has: key => this.stateStore.has(this.stateKey(context, key)),
      keys: () => Array.from(this.stateStore.keys())
        .filter(key => key.startsWith(prefix))
        .map(key => key.slice(prefix.length)),
      delete: key => this.stateDelete(key, context),
      clear: () => this.stateClear(context)
    };
  }

  private async httpRequest(input: unknown): Promise<RequestResult> {
    const options = typeof input === "string"
      ? { url: input }
      : input && typeof input === "object" ? input as Record<string, unknown> : null;
    if (!options || typeof options.url !== "string") throw new Error("REQUEST_INVALID: url is required.");
    let url: URL;
    try {
      url = new URL(options.url);
    } catch {
      throw new Error(`REQUEST_INVALID: not a valid URL: ${options.url}`);
    }
    if (url.protocol !== "https:" && url.protocol !== "http:") {
      throw new Error("REQUEST_INVALID: only http and https URLs are allowed.");
    }
    const method = String(options.method ?? "GET").toUpperCase();
    if (!["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD"].includes(method)) {
      throw new Error(`REQUEST_INVALID: unsupported method ${method}.`);
    }
    const headers: Record<string, string> = {};
    if (options.headers !== undefined) {
      if (!options.headers || typeof options.headers !== "object") {
        throw new Error("REQUEST_INVALID: headers must be an object of strings.");
      }
      for (const [name, value] of Object.entries(options.headers as Record<string, unknown>)) {
        if (typeof value !== "string") throw new Error(`REQUEST_INVALID: header ${name} must be a string.`);
        headers[name] = value;
      }
    }
    if (options.body !== undefined && typeof options.body !== "string") {
      throw new Error("REQUEST_INVALID: body must be a string.");
    }
    const response = await requestUrl({
      url: url.href,
      method,
      headers,
      body: options.body as string | undefined,
      contentType: typeof options.contentType === "string" ? options.contentType : undefined,
      throw: false
    });
    const text = response.text ?? "";
    if (text.length > MAX_REQUEST_BYTES) throw new Error("REQUEST_TOO_LARGE: response is over 5 MB.");
    let json: unknown = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = null;
    }
    return { status: response.status, headers: { ...response.headers }, text, json };
  }

  createWidgetApi(
    widget: string,
    config: WidgetConfig,
    context: ApiContext,
    activeEvents: Set<EventRegistration>,
    unloadCallbacks: Set<() => void>
  ): WidgetApi {
    const events = {
      on: (
        name: string,
        handler: (payload: WidgetEventPayload) => void,
        filterValue?: unknown
      ): (() => void) => {
        if (!isEventName(name)) throw new Error(`EVENT_INVALID: ${name}`);
        if (typeof handler !== "function") throw new Error("EVENT_HANDLER_INVALID: handler must be a function.");
        const filter = normalizeEventFilter(filterValue);
        const registration = this.attachVaultEvent(name, payload => {
          if (!matchesEventFilter(filter, payload)) return;
          try {
            handler(payload as unknown as WidgetEventPayload);
          } catch (error) {
            console.error("Janus event handler error:", error);
          }
        });
        activeEvents.add(registration);
        return () => {
          if (activeEvents.delete(registration)) registration.emitter.offref(registration.ref);
        };
      }
    };

    const live = (fn: unknown, options?: unknown): { refresh: () => void; stop: () => void } => {
      if (typeof fn !== "function") throw new Error("ARGS_INVALID: live needs a function.");
      const opts = isRecord(options) ? options : {};
      const wait = typeof opts.debounce === "number" && Number.isFinite(opts.debounce)
        ? Math.min(5000, Math.max(0, opts.debounce))
        : LIVE_DEBOUNCE_MS;
      let timer: ReturnType<typeof setTimeout> | null = null;
      let running = false;
      let again = false;
      let stopped = false;
      const run = async (): Promise<void> => {
        if (stopped) return;
        // One run at a time; changes that arrive meanwhile trigger exactly one more run.
        if (running) {
          again = true;
          return;
        }
        running = true;
        try {
          await (fn as () => unknown)();
        } catch (error) {
          console.error("Janus live error:", error);
        } finally {
          running = false;
          if (again && !stopped) {
            again = false;
            schedule();
          }
        }
      };
      const schedule = (): void => {
        if (stopped) return;
        if (timer) clearTimeout(timer);
        timer = setTimeout(() => {
          timer = null;
          void run();
        }, wait);
      };
      const unsubscribers = LIVE_EVENTS.map(name => events.on(name, schedule, opts.filter));
      const stop = (): void => {
        if (stopped) return;
        stopped = true;
        if (timer) clearTimeout(timer);
        timer = null;
        for (const unsubscribe of unsubscribers) unsubscribe();
        unloadCallbacks.delete(stop);
      };
      unloadCallbacks.add(stop);
      void run();
      return { refresh: () => void run(), stop };
    };

    return {
      platform: Platform.isMobile ? "mobile" : "desktop",
      live,
      requestUrl: (request: unknown) => this.httpRequest(request),
      context: Object.freeze({
        widget,
        sourcePath: context.sourcePath,
        config
      }),
      block: {
        setConfig: async (patch: unknown) => context.updateBlockConfig(normalizeConfigPatch(patch))
      },
      onUnload: (callback: () => void): (() => void) => {
        if (typeof callback !== "function") throw new Error("EVENT_HANDLER_INVALID: callback must be a function.");
        unloadCallbacks.add(callback);
        return () => {
          unloadCallbacks.delete(callback);
        };
      },
      vault: {
        listNotes: (folder?: unknown, options?: unknown) => this.listNotes(folder ?? "", options ?? {}),
        query: (folder?: unknown, options?: unknown) => this.queryNotes(folder ?? "", options ?? {}),
        listFiles: (folder?: unknown, options?: unknown) => this.listFiles(folder ?? "", options ?? {}),
        read: (path: unknown) => this.readText(path),
        readMany: (paths: unknown) => this.readMany(paths),
        readJSON: (path: unknown) => this.readJson(path),
        stat: (path: unknown) => this.statFile(path),
        exists: (path: unknown) => this.existsFile(path),
        create: (path: unknown, content: unknown) =>
          this.createFile(path, content == null ? "" : String(content)),
        write: (path: unknown, content: unknown, options?: unknown) =>
          this.writeFile(path, content == null ? "" : String(content), options ?? {}),
        append: (path: unknown, text: unknown, options?: unknown) =>
          this.editFile(path, text == null ? "" : String(text), false, options ?? {}),
        prepend: (path: unknown, text: unknown, options?: unknown) =>
          this.editFile(path, text == null ? "" : String(text), true, options ?? {}),
        createFolder: (path: unknown) => this.createFolder(path),
        move: (path: unknown, newPath: unknown) => this.moveFile(path, newPath),
        delete: (path: unknown) => this.deleteFile(path),
        writeJSON: (path: unknown, value: unknown, options?: unknown) =>
          this.writeJson(path, value, options ?? {}),
        getResourcePath: (path: unknown) => this.getResourcePath(path),
        process: (path: unknown, callback: (content: string) => string) => this.processFile(path, callback)
      },
      frontmatter: {
        get: (path?: unknown) => this.frontmatterGet(path || context.sourcePath),
        update: (path: unknown, patch: unknown) => this.frontmatterUpdate(path || context.sourcePath, patch)
      },
      navigation: {
        open: (path: unknown, options?: unknown) => this.openPath(path, options ?? {})
      },
      dates: {
        today: () => localIsoDate()
      },
      events,
      state: {
        get: (key: unknown) => this.stateGet(key, context),
        set: (key: unknown, value: unknown) => this.stateSet(key, value, context),
        delete: (key: unknown) => this.stateDelete(key, context),
        clear: () => this.stateClear(context)
      },
      metadata: {
        tags: (path?: unknown) => this.metadataTags(path || context.sourcePath),
        aliases: (path?: unknown) => this.metadataAliases(path || context.sourcePath),
        headings: (path?: unknown) => this.metadataHeadings(path || context.sourcePath),
        links: (path?: unknown) => this.metadataLinks(path || context.sourcePath),
        backlinks: (path?: unknown) => this.metadataBacklinks(path || context.sourcePath)
      },
      notify: (message: unknown) => this.notify(String(message)),
      confirm: (message: unknown) => this.confirm(String(message).slice(0, 500))
    };
  }

  private attachVaultEvent(
    name: EventName,
    handler: (payload: Record<string, unknown>) => void
  ): EventRegistration {
    return EVENT_SOURCES[name](this.app, handler);
  }

  private metadataFor(path: unknown): { file: TFile; cache: CachedMetadata | null } {
    const normalized = safePath(path);
    const file = this.requireMarkdownFile(normalized);
    return { file, cache: this.app.metadataCache.getFileCache(file) };
  }

  private getResourcePath(path: unknown): string {
    const normalized = safePath(path);
    const file = this.requireFile(normalized);
    return this.app.vault.adapter.getResourcePath(file.path);
  }

  private async processFile(path: unknown, callback: (content: string) => string): Promise<WriteResult> {
    if (typeof callback !== "function") throw new Error("ARGS_INVALID: process expects a callback.");
    const normalized = this.assertWritePolicy(path);
    const file = this.requireFile(normalized);
    await this.app.vault.process(file, data => {
      const next = callback(data);
      if (typeof next !== "string") throw new Error("ARGS_INVALID: process callback must return text.");
      this.assertSize(next);
      return next;
    });
    return { path: file.path, mtime: file.stat.mtime, created: false };
  }

  private metadataTags(path: unknown): string[] {
    const { cache } = this.metadataFor(path);
    return cache ? getAllTags(cache) ?? [] : [];
  }

  private metadataAliases(path: unknown): string[] {
    const { cache } = this.metadataFor(path);
    const raw = cache?.frontmatter?.aliases ?? cache?.frontmatter?.alias;
    if (typeof raw === "string") return [raw];
    return Array.isArray(raw) ? raw.filter((value): value is string => typeof value === "string") : [];
  }

  private metadataHeadings(path: unknown): Array<{ heading: string; level: number }> {
    const { cache } = this.metadataFor(path);
    return (cache?.headings ?? []).map(heading => ({ heading: heading.heading, level: heading.level }));
  }

  private metadataLinks(path: unknown): Array<{ link: string; original: string; displayText?: string }> {
    const { cache } = this.metadataFor(path);
    return (cache?.links ?? []).map(link => ({
      link: link.link,
      original: link.original,
      displayText: link.displayText
    }));
  }

  private metadataBacklinks(path: unknown): Array<{ path: string; count: number }> {
    const { file } = this.metadataFor(path);
    const result: Array<{ path: string; count: number }> = [];
    for (const [source, targets] of Object.entries(this.app.metadataCache.resolvedLinks)) {
      if (source === file.path) continue;
      const count = targets[file.path];
      if (typeof count === "number" && count > 0) result.push({ path: source, count });
    }
    return result.sort((left, right) => left.path.localeCompare(right.path));
  }

  private frontmatterGet(path: unknown): PlainFrontmatter {
    const normalized = safePath(path);
    const file = this.requireMarkdownFile(normalized);
    return toPlainFrontmatter(this.app.metadataCache.getFileCache(file));
  }

  private async frontmatterUpdate(path: unknown, patch: unknown): Promise<PlainFrontmatter> {
    const normalized = this.assertWritableMarkdown(path);
    if (!isRecord(patch)) {
      throw new Error("ARGS_INVALID: frontmatter update expects an object.");
    }
    const keys = Object.keys(patch);
    if (keys.length > 30) throw new Error("ARGS_INVALID: too many frontmatter fields in one update.");
    const file = this.requireMarkdownFile(normalized);
    for (const key of keys) {
      const problem = patchKeyProblem(key);
      if (problem === "syntax") throw new Error(`ARGS_INVALID: invalid property name: ${key}`);
      if (problem === "reserved") throw new Error(`ARGS_INVALID: reserved property name: ${key}`);
    }
    for (const [key, value] of Object.entries(patch)) {
      if (!isJsonValue(value)) {
        throw new Error(`ARGS_INVALID: invalid frontmatter value for ${key}.`);
      }
    }
    this.assertSize(JSON.stringify(patch));
    await this.app.fileManager.processFrontMatter(file, frontmatter => {
      for (const [key, value] of Object.entries(patch)) {
        if (value === null) delete frontmatter[key];
        else frontmatter[key] = value;
      }
    });
    return toPlainFrontmatter(this.app.metadataCache.getFileCache(file));
  }

  private async openPath(path: unknown, options: unknown): Promise<boolean> {
    const normalized = safePath(path);
    const file = this.requireMarkdownFile(normalized);
    const opts = isRecord(options) ? options : {};
    const leaf = this.app.workspace.getLeaf(opts.newPane ? "split" : false);
    await leaf.openFile(file);
    return true;
  }

  private notify(message: string): boolean {
    new Notice(message.slice(0, 1000));
    return true;
  }

  private assertSize(content: string): void {
    const bytes = utf8Bytes(content);
    if (bytes > this.policy.maxWriteBytes) {
      throw new Error(`WRITE_TOO_LARGE: ${bytes} bytes exceeds ${this.policy.maxWriteBytes}.`);
    }
  }

  private assertWritePolicyConfigured(): void {
    if (this.policy.writeFoldersInvalid) {
      throw new Error("WRITE_POLICY_INVALID: the write folders setting is invalid; fix it in the plugin settings.");
    }
  }

  private assertInWriteFolders(normalized: string): void {
    if (!isInFolders(normalized, this.policy.writeFolders)) {
      throw new Error(`WRITE_FOLDER_DENIED: ${normalized} is outside the write folders.`);
    }
  }

  private assertWritePolicy(path: unknown, requireMarkdown = false): string {
    const normalized = safePath(path);
    this.assertWritePolicyConfigured();
    const extension = extensionOf(normalized);
    if (requireMarkdown && extension !== "md") {
      throw new Error(`WRITE_EXTENSION_DENIED: this action requires a .md file (${normalized}).`);
    }
    if (!this.policy.writeExtensions.includes(extension)) {
      throw new Error(`WRITE_EXTENSION_DENIED: .${extension || "(none)"} is not allowed. Allowed: ${this.policy.writeExtensions.join(", ")}.`);
    }
    this.assertInWriteFolders(normalized);
    return normalized;
  }

  private assertWriteFolder(path: unknown): string {
    const normalized = safePath(path);
    this.assertWritePolicyConfigured();
    this.assertInWriteFolders(normalized);
    return normalized;
  }

  private assertWritableMarkdown(path: unknown): string {
    return this.assertWritePolicy(path, true);
  }

  private assertReadable(path: unknown): string {
    const normalized = safePath(path);
    const extension = extensionOf(normalized);
    if (!this.policy.readExtensions.includes(extension)) {
      throw new Error(`READ_EXTENSION_DENIED: .${extension || "(none)"} is not allowed. Allowed: ${this.policy.readExtensions.join(", ")}.`);
    }
    return normalized;
  }

  private requireFile(path: string): TFile {
    const file = this.app.vault.getAbstractFileByPath(path);
    if (!file || !isFile(file)) throw new Error(`NOT_FOUND: ${path}`);
    return file;
  }

  private requireMarkdownFile(path: string): TFile {
    const file = this.requireFile(path);
    if (file.extension !== "md") {
      throw new Error(`NOT_FOUND: markdown note not found: ${path}`);
    }
    return file;
  }

  private folderFilter(root: string, recursive: boolean): (file: TFile) => boolean {
    return (file: TFile): boolean => {
      if (!root) return recursive ? true : file.parent?.path === "";
      return recursive ? file.path.startsWith(root + "/") : file.parent?.path === root;
    };
  }

  private async queryNotes(folder: unknown, options: unknown): Promise<NoteQueryResult> {
    if (!isRecord(options)) throw new Error("OPTIONS_INVALID: options must be an object.");
    const query = options as NoteQueryOptions;
    const notes = await this.listNotes(folder, noteQueryListOptions(query));
    return applyNoteQuery(notes, query);
  }

  private async listNotes(folder: unknown, options: unknown): Promise<NoteInfo[]> {
    const root = folder ? safePath(folder) : "";
    const opts: Record<string, unknown> = isRecord(options) ? options : {};
    const recursive = opts.recursive !== false;
    const fields = Array.isArray(opts.fields)
      ? opts.fields
        .filter((field): field is string =>
          typeof field === "string"
          && field !== "__proto__"
          && field !== "constructor"
          && field !== "prototype")
        .slice(0, 20)
      : null;
    const dateField = typeof opts.dateField === "string" && opts.dateField ? opts.dateField : "date";
    const from = opts.from === undefined ? null : parseDateValue(opts.from);
    const to = opts.to === undefined ? null : parseDateValue(opts.to);
    if (opts.from !== undefined && !from) throw new Error("OPTIONS_INVALID: from must be a date (YYYY-MM-DD).");
    if (opts.to !== undefined && !to) throw new Error("OPTIONS_INVALID: to must be a date (YYYY-MM-DD).");
    if (from && to && from > to) throw new Error("OPTIONS_INVALID: from is after to.");
    const useFileName = opts.useFileName !== false;

    const inFolder = this.folderFilter(root, recursive);
    const matches: Array<{ file: TFile; date: string | null; frontmatter: PlainFrontmatter }> = [];
    for (const file of this.app.vault.getMarkdownFiles()) {
      if (!inFolder(file)) continue;
      const cache = this.app.metadataCache.getFileCache(file);
      let date: string | null = null;
      if (from || to) {
        date = parseDateValue(cache?.frontmatter?.[dateField]);
        if (!date && useFileName) date = parseFileNameDate(file.basename);
        if (from && (!date || date < from)) continue;
        if (to && (!date || date > to)) continue;
      }
      const full = toPlainFrontmatter(cache);
      let frontmatter = full;
      if (fields) {
        frontmatter = {};
        for (const key of fields) {
          if (Object.prototype.hasOwnProperty.call(full, key)) frontmatter[key] = full[key];
        }
      }
      matches.push({ file, date, frontmatter });
    }

    return matches.map(({ file, date, frontmatter }) => ({
      path: file.path,
      name: file.basename,
      frontmatter,
      ...(date ? { date } : {})
    }));
  }

  private listFiles(folder: unknown, options: unknown): FileInfo[] {
    const root = folder ? safePath(folder) : "";
    const opts: Record<string, unknown> = isRecord(options) ? options : {};
    const recursive = opts.recursive !== false;
    return this.app.vault.getFiles()
      .filter(this.folderFilter(root, recursive))
      .map(file => ({
        path: file.path,
        name: file.name,
        extension: file.extension,
        size: file.stat.size,
        mtime: file.stat.mtime
      }));
  }

  private async readText(path: unknown): Promise<string> {
    const normalized = this.assertReadable(path);
    const file = this.requireFile(normalized);
    return this.app.vault.cachedRead(file);
  }

  private async readMany(paths: unknown): Promise<ReadManyItem[]> {
    if (!Array.isArray(paths)) throw new Error("ARGS_INVALID: paths must be a list.");
    if (paths.length > 200) throw new Error("ARGS_INVALID: at most 200 paths per call.");
    return Promise.all(paths.map(async path => {
      const normalized = this.assertReadable(path);
      const file = this.requireFile(normalized);
      return { path: file.path, content: await this.app.vault.cachedRead(file) };
    }));
  }

  private async readJson(path: unknown): Promise<unknown> {
    const normalized = this.assertReadable(path);
    const content = await this.app.vault.cachedRead(this.requireFile(normalized));
    try {
      return JSON.parse(content) as unknown;
    } catch (error) {
      throw new Error(`JSON_INVALID: ${normalized}: ${errorMessage(error)}`);
    }
  }

  private statFile(path: unknown): StatResult {
    const normalized = safePath(path);
    const file = this.app.vault.getAbstractFileByPath(normalized);
    if (!file) return null;
    if (isFile(file)) {
      return {
        exists: true,
        path: file.path,
        type: "file",
        extension: file.extension,
        size: file.stat.size,
        mtime: file.stat.mtime,
        ctime: file.stat.ctime
      };
    }
    return { exists: true, path: file.path, type: "folder" };
  }

  private existsFile(path: unknown): boolean {
    return !!this.app.vault.getAbstractFileByPath(safePath(path));
  }

  private async ensureFolder(folder: string): Promise<void> {
    if (!folder) return;
    const parts = folder.split("/");
    let current = "";
    for (const part of parts) {
      current = current ? `${current}/${part}` : part;
      const existing = this.app.vault.getAbstractFileByPath(current);
      if (existing) {
        if (isFile(existing)) throw new Error(`PATH_CONFLICT: ${current} is a file.`);
        continue;
      }
      await this.app.vault.createFolder(current);
    }
  }

  private async ensureParentFolder(path: string): Promise<void> {
    const parts = path.split("/");
    parts.pop();
    await this.ensureFolder(parts.join("/"));
  }

  private async createFile(path: unknown, content: string): Promise<WriteResult> {
    const normalized = this.assertWritePolicy(path);
    this.assertSize(content);
    if (this.app.vault.getAbstractFileByPath(normalized)) {
      throw new Error(`ALREADY_EXISTS: ${normalized}`);
    }
    await this.ensureParentFolder(normalized);
    const file = await this.app.vault.create(normalized, content);
    return { path: file.path, mtime: file.stat.mtime, created: true };
  }

  private async writeFile(
    path: unknown,
    content: string,
    options: unknown
  ): Promise<WriteResult> {
    const normalized = this.assertWritePolicy(path);
    this.assertSize(content);
    const expected = readExpectedMtime(options);
    const existing = this.app.vault.getAbstractFileByPath(normalized);
    if (existing && !isFile(existing)) throw new Error(`PATH_IS_FOLDER: ${normalized}`);
    if (existing) {
      await this.app.vault.process(existing, () => {
        if (expected !== null && existing.stat.mtime !== expected) {
          throw new Error(`CONFLICT: ${normalized} has changed (expected ${expected}, now ${existing.stat.mtime}).`);
        }
        return content;
      });
      return { path: normalized, mtime: existing.stat.mtime, created: false };
    }
    if (expected !== null) throw new Error(`CONFLICT: ${normalized} no longer exists.`);
    await this.ensureParentFolder(normalized);
    const file = await this.app.vault.create(normalized, content);
    return { path: file.path, mtime: file.stat.mtime, created: true };
  }

  private async editFile(
    path: unknown,
    text: string,
    prepend: boolean,
    options: unknown = {}
  ): Promise<WriteResult> {
    const normalized = this.assertWritePolicy(path);
    this.assertSize(text);
    const expected = readExpectedMtime(options);
    const existing = this.app.vault.getAbstractFileByPath(normalized);
    if (existing && !isFile(existing)) throw new Error(`PATH_IS_FOLDER: ${normalized}`);
    if (!existing) {
      if (expected !== null) throw new Error(`CONFLICT: ${normalized} no longer exists.`);
      await this.ensureParentFolder(normalized);
      const file = await this.app.vault.create(normalized, text);
      return { path: file.path, mtime: file.stat.mtime, created: true };
    }
    await this.app.vault.process(existing, data => {
      if (expected !== null && existing.stat.mtime !== expected) {
        throw new Error(`CONFLICT: ${normalized} has changed (expected ${expected}, now ${existing.stat.mtime}).`);
      }
      const next = prepend ? text + data : data + text;
      this.assertSize(next);
      return next;
    });
    return { path: normalized, mtime: existing.stat.mtime, created: false };
  }

  private async writeJson(
    path: unknown,
    value: unknown,
    options: unknown
  ): Promise<WriteResult> {
    let json: string | undefined;
    try {
      json = JSON.stringify(value, null, 2);
    } catch (error) {
      throw new Error(`ARGS_INVALID: value cannot be stored as JSON: ${errorMessage(error)}`);
    }
    if (json === undefined) throw new Error("ARGS_INVALID: value cannot be stored as JSON.");
    return this.writeFile(path, json + "\n", options);
  }

  private async createFolder(path: unknown): Promise<{ path: string }> {
    const normalized = this.assertWriteFolder(path);
    await this.ensureFolder(normalized);
    return { path: normalized };
  }

  private async moveFile(path: unknown, newPath: unknown): Promise<MoveResult> {
    const from = this.assertWriteFolder(path);
    const to = this.assertWritePolicy(newPath);
    const file = this.requireFile(from);
    if (this.app.vault.getAbstractFileByPath(to)) throw new Error(`ALREADY_EXISTS: ${to}`);
    await this.ensureParentFolder(to);
    await this.app.fileManager.renameFile(file, to);
    return { path: to, oldPath: from };
  }

  private async deleteFile(path: unknown): Promise<boolean> {
    const normalized = this.assertWriteFolder(path);
    const file = this.requireFile(normalized);
    if (this.policy.confirmDelete) {
      const ok = await this.confirm(`Move to trash?\n\n${normalized}`);
      if (!ok) throw new Error("CANCELLED: delete cancelled.");
    }
    try {
      await this.app.vault.trash(file, true);
    } catch {
      await this.app.vault.trash(file, false);
    }
    return true;
  }

  private confirm(message: string): Promise<boolean> {
    return new Promise(resolve => {
      new JanusConfirmModal(this.app, message, resolve).open();
    });
  }

  private stateKey(context: ApiContext, key: unknown): string {
    if (typeof key !== "string" || !key.trim() || key.length > 64) {
      throw new Error("STATE_KEY_INVALID: key must be 1-64 characters of text.");
    }
    return `${context.instanceKey}::${key}`;
  }

  private stateGet(key: unknown, context: ApiContext): unknown {
    const entry = this.stateStore.get(this.stateKey(context, key));
    return entry ? cloneStateValue(entry.value) : null;
  }

  private stateSet(key: unknown, value: unknown, context: ApiContext): boolean {
    const fullKey = this.stateKey(context, key);
    let json: string | undefined;
    try {
      json = JSON.stringify(value);
    } catch (error) {
      throw new Error(`STATE_VALUE_INVALID: ${errorMessage(error)}`);
    }
    if (json === undefined) throw new Error("STATE_VALUE_INVALID: value is not serializable.");
    if (utf8Bytes(json) > 65536) throw new Error("STATE_VALUE_TOO_LARGE: at most 64 KB per value.");
    this.stateStore.delete(fullKey);
    this.stateStore.set(fullKey, { value });
    while (this.stateStore.size > 300) {
      const oldest = this.stateStore.keys().next().value;
      if (oldest === undefined) break;
      this.stateStore.delete(oldest);
    }
    return true;
  }

  private stateDelete(key: unknown, context: ApiContext): boolean {
    return this.stateStore.delete(this.stateKey(context, key));
  }

  private stateClear(context: ApiContext): number {
    const prefix = `${context.instanceKey}::`;
    let count = 0;
    for (const key of Array.from(this.stateStore.keys())) {
      if (key.startsWith(prefix)) {
        this.stateStore.delete(key);
        count++;
      }
    }
    return count;
  }
}
