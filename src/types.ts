import type { EventRef, Events } from "obsidian";

export type WidgetConfigValue = string | number | boolean;

export interface WidgetConfig {
  [key: string]: WidgetConfigValue;
}

export interface JanusSettings {
  vaultRoot: string;
  hideVaultFolder: boolean;
  writeFolders: string;
  writeExtensions: string;
  readExtensions: string;
  maxWriteBytes: number;
  confirmDelete: boolean;
  /** Global permission to run JavaScript from notes, widgets and OpenUI packs. Off by default. */
  enableJavaScript: boolean;
  enableInline: boolean;
  /** Ask before a named widget with code runs for the first time, and again when its code changes. */
  requireWidgetApproval: boolean;
  /** Approved widgets: id to fingerprint of the approved files. */
  widgetApprovals: Record<string, string>;
  allowLocalAssets: boolean;
  closeMenusOnScroll: boolean;
  closeDialogsOnScroll: boolean;
}

export interface PlainFrontmatter {
  [key: string]: unknown;
}

export interface NoteInfo {
  path: string;
  name: string;
  frontmatter: PlainFrontmatter;
  date?: string;
}

export interface FileInfo {
  path: string;
  name: string;
  extension: string;
  size: number;
  mtime: number;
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

export interface EventRegistration {
  emitter: Events;
  ref: EventRef;
}

export interface ApiContext {
  sourcePath: string;
  instanceKey: string;
  updateBlockConfig: (patch: Record<string, string | number | boolean | null>) => Promise<boolean>;
}
