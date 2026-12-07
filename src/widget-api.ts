import type {
  FileInfo,
  MoveResult,
  NoteInfo,
  PlainFrontmatter,
  ReadManyItem,
  StatResult,
  WidgetConfig,
  WriteResult
} from "./types";

export const JANUS_API_VERSION = 1;

export type WidgetEventName = "modify" | "create" | "delete" | "rename" | "metadata";

export interface WidgetEventPayload {
  path: string;
  oldPath?: string;
}

export interface EventFilter {
  /** Only events for this exact note path. */
  path?: string;
  /** Only events inside this folder. */
  folder?: string;
  /** Include subfolders of `folder`; defaults to true. */
  recursive?: boolean;
}

export interface ListNotesOptions {
  /** Defaults to true. */
  recursive?: boolean;
  /** Frontmatter fields to include; at most 20. */
  fields?: string[];
  /** Frontmatter key used for the date range; defaults to `date`. */
  dateField?: string;
  /** Inclusive YYYY-MM-DD. */
  from?: string;
  /** Inclusive YYYY-MM-DD. */
  to?: string;
  /** Fall back to a date in the file name; defaults to true. */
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
  /** Defaults to true. */
  recursive?: boolean;
}

export interface WriteOptions {
  /** Refuse the write when the file's mtime differs. */
  expectedMtime?: number;
}

export interface OpenOptions {
  newPane?: boolean;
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
  /** Tags with their leading #; includes frontmatter and inline tags. */
  tags: (path?: string) => string[];
  aliases: (path?: string) => string[];
  headings: (path?: string) => HeadingInfo[];
  links: (path?: string) => LinkInfo[];
  /** Notes that link to this one; scans the metadata cache. */
  backlinks: (path?: string) => BacklinkInfo[];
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

export interface WidgetApi {
  /** "mobile" on phones and tablets. Node and Electron are never available to widgets. */
  platform: "desktop" | "mobile";
  /** HTTP request through Obsidian; not limited by CORS and works on mobile. http(s) only. */
  requestUrl: (request: string | RequestOptions) => Promise<RequestResult>;
  context: Readonly<{
    widget: string;
    sourcePath: string;
    config: Readonly<WidgetConfig>;
  }>;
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
    /** Local `file://`-style URL for images and attachments. */
    getResourcePath: (path: string) => string;
    /** Read-modify-write with the write policy applied after the callback. */
    process: (path: string, callback: (content: string) => string) => Promise<WriteResult>;
  };
  frontmatter: {
    get: (path?: string) => PlainFrontmatter;
    update: (path: string | undefined, patch: Record<string, unknown>) => Promise<PlainFrontmatter>;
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
