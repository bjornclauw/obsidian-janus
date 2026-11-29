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

export interface WidgetApi {
  context: Readonly<{
    widget: string;
    sourcePath: string;
    config: Readonly<WidgetConfig>;
  }>;
  onUnload: (callback: () => void) => () => void;
  block: {
    setConfig: (patch: unknown) => Promise<boolean>;
  };
  vault: {
    listNotes: (folder?: unknown, options?: unknown) => Promise<NoteInfo[]>;
    listFiles: (folder?: unknown, options?: unknown) => FileInfo[];
    read: (path: unknown) => Promise<string>;
    readMany: (paths: unknown) => Promise<ReadManyItem[]>;
    readJSON: (path: unknown) => Promise<unknown>;
    stat: (path: unknown) => StatResult;
    exists: (path: unknown) => boolean;
    create: (path: unknown, content: unknown) => Promise<WriteResult>;
    write: (path: unknown, content: unknown, options?: unknown) => Promise<WriteResult>;
    append: (path: unknown, text: unknown) => Promise<WriteResult>;
    prepend: (path: unknown, text: unknown) => Promise<WriteResult>;
    createFolder: (path: unknown) => Promise<{ path: string }>;
    move: (path: unknown, newPath: unknown) => Promise<MoveResult>;
    delete: (path: unknown) => Promise<boolean>;
    writeJSON: (path: unknown, value: unknown, options?: unknown) => Promise<WriteResult>;
  };
  frontmatter: {
    get: (path?: unknown) => PlainFrontmatter;
    update: (path: unknown, patch: unknown) => Promise<PlainFrontmatter>;
  };
  navigation: {
    open: (path: unknown, options?: unknown) => Promise<boolean>;
  };
  dates: {
    today: () => string;
  };
  events: {
    on: (name: string, handler: (payload: Record<string, unknown>) => void) => () => void;
  };
  state: {
    get: (key: unknown) => unknown;
    set: (key: unknown, value: unknown) => boolean;
    delete: (key: unknown) => boolean;
    clear: () => number;
  };
  ui: {
    notify: (message: unknown) => boolean;
    confirm: (message: unknown) => Promise<boolean>;
    resize: (height?: unknown) => void;
  };
}
