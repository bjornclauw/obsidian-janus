/**
 * Public types for Janus widget scripts (API version 1).
 *
 * Use with JSDoc in a plain JavaScript widget:
 *
 *   const api = /** @type {import("./janus-widgets").WidgetApi} *\/ (ui);
 *
 * Or copy this file into the widget project for editor completion.
 */

export type WidgetConfigValue = string | number | boolean;

export interface WidgetConfig {
  [key: string]: WidgetConfigValue;
}

export interface WidgetContext {
  readonly widget: string;
  readonly sourcePath: string;
  readonly config: Readonly<WidgetConfig>;
}

export interface RequestOptions {
  url: string;
  /** GET, POST, PUT, PATCH, DELETE or HEAD; defaults to GET. */
  method?: string;
  headers?: Record<string, string>;
  body?: string;
  contentType?: string;
}

export interface RequestResult {
  status: number;
  headers: Record<string, string>;
  text: string;
  /** Parsed body when it is valid JSON, otherwise null. */
  json: unknown;
}

export interface FileInfo {
  path: string;
  name: string;
  extension: string;
  size: number;
  mtime: number;
}

export interface NoteInfo {
  path: string;
  name: string;
  frontmatter: Record<string, unknown>;
  date?: string;
}

export interface WriteResult {
  path: string;
  mtime: number;
  created: boolean;
}

export interface MoveResult {
  path: string;
  oldPath: string;
}

export interface ReadManyItem {
  path: string;
  content: string;
}

export interface FileStatResult {
  exists: true;
  path: string;
  type: "file";
  extension: string;
  size: number;
  mtime: number;
  ctime: number;
}

export interface FolderStatResult {
  exists: true;
  path: string;
  type: "folder";
}

export type StatResult = FileStatResult | FolderStatResult | null;

export interface ListNotesOptions {
  recursive?: boolean;
  fields?: string[];
  dateField?: string;
  from?: string;
  to?: string;
  useFileName?: boolean;
}

export interface NoteQueryOptions {
  recursive?: boolean;
  /** Frontmatter fields to include in each row; at most 20. All when omitted. */
  fields?: string[];
  tag?: string;
  /** Equality filters on frontmatter; a list field matches when it contains the value. */
  where?: Record<string, unknown>;
  /** `name`, `path`, `date` or a frontmatter field. Notes without a value come last. */
  sortBy?: string;
  order?: "asc" | "desc";
  /** Defaults and caps at 1000. */
  limit?: number;
  offset?: number;
  dateField?: string;
  from?: string;
  to?: string;
  useFileName?: boolean;
}

export type NoteRow = { path: string; name: string; date?: string } & Record<string, unknown>;

export interface NoteQueryResult {
  rows: NoteRow[];
  /** Matches before `offset` and `limit`. */
  total: number;
}

export interface LiveOptions {
  /** Milliseconds to wait after a change; 0 to 5000, default 250. */
  debounce?: number;
  filter?: EventFilter;
}

export interface LiveHandle {
  /** Run now. */
  refresh: () => void;
  stop: () => void;
}

export interface ListFilesOptions {
  recursive?: boolean;
}

export interface WriteOptions {
  expectedMtime?: number;
}

export interface OpenOptions {
  newPane?: boolean;
}

export type WidgetEventName = "modify" | "create" | "delete" | "rename" | "metadata";

export interface WidgetEventPayload {
  path: string;
  oldPath?: string;
}

export interface EventFilter {
  path?: string;
  folder?: string;
  recursive?: boolean;
}

export interface LinkInfo {
  link: string;
  original: string;
  displayText?: string;
}

export interface HeadingInfo {
  heading: string;
  level: number;
}

export interface BacklinkInfo {
  path: string;
  count: number;
}

export interface MetadataApi {
  tags: (path?: string) => string[];
  aliases: (path?: string) => string[];
  headings: (path?: string) => HeadingInfo[];
  links: (path?: string) => LinkInfo[];
  backlinks: (path?: string) => BacklinkInfo[];
}

export interface WidgetApi {
  /** "mobile" on phones and tablets. Node and Electron are never available to widgets. */
  platform: "desktop" | "mobile";
  /** HTTP request through Obsidian; not limited by CORS and works on mobile. http(s) only, 5 MB response cap. */
  requestUrl: (request: string | RequestOptions) => Promise<RequestResult>;
  context: Readonly<WidgetContext>;
  block: {
    setConfig: (patch: Record<string, string | number | boolean | null>) => Promise<boolean>;
  };
  onUnload: (callback: () => void) => () => void;
  /**
   * Run `fn` now and again, debounced, whenever notes change. Runs never overlap and stop
   * when the widget unloads. Re-render from inside `fn`.
   */
  live: (fn: () => unknown, options?: LiveOptions) => LiveHandle;
  vault: {
    listNotes: (folder?: string, options?: ListNotesOptions) => Promise<NoteInfo[]>;
    /** Filter, sort and page notes: tag, frontmatter `where`, `sortBy`, `limit`, `offset`. */
    query: (folder?: string, options?: NoteQueryOptions) => Promise<NoteQueryResult>;
    listFiles: (folder?: string, options?: ListFilesOptions) => FileInfo[];
    read: (path: string) => Promise<string>;
    readMany: (paths: string[]) => Promise<ReadManyItem[]>;
    readJSON: (path: string) => Promise<unknown>;
    stat: (path: string) => StatResult;
    exists: (path: string) => boolean;
    create: (path: string, content: string) => Promise<WriteResult>;
    write: (path: string, content: string, options?: WriteOptions) => Promise<WriteResult>;
    append: (path: string, text: string, options?: WriteOptions) => Promise<WriteResult>;
    prepend: (path: string, text: string, options?: WriteOptions) => Promise<WriteResult>;
    createFolder: (path: string) => Promise<{ path: string }>;
    move: (path: string, newPath: string) => Promise<MoveResult>;
    delete: (path: string) => Promise<boolean>;
    writeJSON: (path: string, value: unknown, options?: WriteOptions) => Promise<WriteResult>;
    getResourcePath: (path: string) => string;
    process: (path: string, callback: (content: string) => string) => Promise<WriteResult>;
  };
  frontmatter: {
    get: (path?: string) => Record<string, unknown>;
    update: (path: string | undefined, patch: Record<string, unknown>) => Promise<Record<string, unknown>>;
  };
  navigation: {
    open: (path: string, options?: OpenOptions) => Promise<boolean>;
  };
  dates: {
    today: () => string;
  };
  events: {
    on: (
      name: WidgetEventName,
      handler: (payload: WidgetEventPayload) => void,
      filter?: EventFilter
    ) => () => void;
  };
  state: {
    get: (key: string) => unknown;
    set: (key: string, value: unknown) => boolean;
    delete: (key: string) => boolean;
    clear: () => number;
  };
  metadata: MetadataApi;
  notify: (message: string) => boolean;
  confirm: (message: string) => Promise<boolean>;
}

/** The object Janus passes as the first argument. */
declare global {
  /** The object Janus passes as the first argument. */
  const ui: WidgetApi;
  /** The widget ShadowRoot. */
  const root: ShadowRoot;
  /** The widget host element in the note. */
  const host: HTMLElement;
}
