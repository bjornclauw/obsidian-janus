import type { TAbstractFile, TFile, TFolder } from "obsidian";
import type {
  EventName,
  PlainFrontmatter,
  JanusSettings,
  WidgetConfig
} from "./types";

export const WIDGET_ROOT = "_UI/widgets";
export const ID_RE = /^[a-z0-9][a-z0-9_-]{0,47}$/i;

export const EVENT_NAMES: EventName[] = ["modify", "create", "delete", "rename", "metadata"];

export function isFile(file: TAbstractFile): file is TFile {
  return "extension" in file;
}

export function isFolder(file: TAbstractFile): file is TFolder {
  return "children" in file;
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export const DEFAULT_SETTINGS: JanusSettings = {
  writeFolders: "",
  writeExtensions: "md,txt,json,csv,tsv,yaml,yml",
  readExtensions: "md,txt,json,csv,tsv,yaml,yml,css,js,html",
  maxWriteBytes: 524288,
  confirmDelete: true
};

export function isEventName(value: unknown): value is EventName {
  return typeof value === "string" && EVENT_NAMES.includes(value as EventName);
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function parseConfig(source: string): { widget: string; config: WidgetConfig } {
  const lines = String(source || "").split(/\r?\n/);
  const widget = (lines.shift() || "").trim();
  const config: WidgetConfig = {};
  for (const line of lines) {
    const match = line.match(/^\s*([a-zA-Z0-9_-]+)\s*:\s*(.*?)\s*$/);
    if (!match) continue;
    const raw = match[2];
    let value: string | number | boolean = raw;
    if (raw === "true") value = true;
    else if (raw === "false") value = false;
    else if (/^-?\d+(\.\d+)?$/.test(raw)) value = Number(raw);
    config[match[1]] = value;
  }
  return { widget, config };
}

export function safePath(path: unknown): string {
  if (typeof path !== "string") throw new Error("PATH_INVALID: path must be text.");
  const trimmed = path.trim();
  if (!trimmed || trimmed.includes("\0")) throw new Error("PATH_INVALID: empty or invalid path.");
  const normalized = trimmed.replace(/\\/g, "/").replace(/^\/+/, "");
  const parts = normalized.split("/").filter(Boolean);
  if (!parts.length) throw new Error("PATH_INVALID: empty path.");
  for (const part of parts) {
    if (part === "." || part === "..") throw new Error("PATH_ESCAPE: paths outside the vault are not allowed.");
    if (part.startsWith(".")) throw new Error(`PATH_HIDDEN: hidden folders are not allowed (${part}).`);
    if (part.includes(":")) throw new Error(`PATH_INVALID: invalid character in path (${part}).`);
  }
  return parts.join("/");
}

export function extensionOf(path: string): string {
  const base = String(path).split("/").pop() || "";
  const index = base.lastIndexOf(".");
  return index > 0 ? base.slice(index + 1).toLowerCase() : "";
}

export function parseExtensionList(value: unknown): string[] {
  const source = Array.isArray(value) ? value.join(",") : String(value || "");
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of source.split(/[\s,;]+/)) {
    const item = raw.trim().replace(/^\./, "").toLowerCase();
    if (!item || seen.has(item)) continue;
    if (!/^[a-z0-9]+$/.test(item)) throw new Error(`EXTENSION_INVALID: ${raw}`);
    seen.add(item);
    out.push(item);
  }
  return out;
}

export function parseFolderList(value: unknown): string[] {
  const source = Array.isArray(value) ? value.join("\n") : String(value || "");
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of source.split(/[\n,;]+/)) {
    const item = raw.trim();
    if (!item) continue;
    const folder = safePath(item);
    if (seen.has(folder)) continue;
    seen.add(folder);
    out.push(folder);
  }
  return out;
}

export function isInFolders(path: string, folders: readonly string[] | null | undefined): boolean {
  if (!folders || !folders.length) return true;
  return folders.some(folder => path === folder || path.startsWith(folder + "/"));
}

export function readExpectedMtime(options: unknown): number | null {
  if (!isRecord(options)) return null;
  if (options.expectedMtime === undefined || options.expectedMtime === null) return null;
  const value = Number(options.expectedMtime);
  if (!Number.isFinite(value)) throw new Error("OPTIONS_INVALID: expectedMtime must be a number.");
  return value;
}

export function utf8Bytes(value: unknown): number {
  return new TextEncoder().encode(String(value)).length;
}

export function hashString(value: unknown): string {
  let hash = 0x811c9dc5;
  const text = String(value);
  for (let index = 0; index < text.length; index++) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(36);
}

interface FrontmatterSource {
  frontmatter?: Record<string, unknown> | null;
}

function hasToISOString(value: unknown): value is { toISOString(): string } {
  return typeof value === "object" && value !== null
    && typeof (value as { toISOString?: unknown }).toISOString === "function";
}

export function toPlainFrontmatter(cache: FrontmatterSource | null | undefined): PlainFrontmatter {
  const fm = cache?.frontmatter ?? {};
  const out: PlainFrontmatter = {};
  for (const [key, value] of Object.entries(fm)) {
    if (key === "position") continue;
    if (hasToISOString(value)) out[key] = value.toISOString();
    else if (isRecord(value)) out[key] = String(value);
    else out[key] = value;
  }
  return out;
}

export function parseDateValue(value: unknown): string | null {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : localIsoDate(value);
  }
  if (typeof value !== "string") return null;
  const text = value.trim();
  let match = text.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (match) return `${match[1]}-${match[2]}-${match[3]}`;
  match = text.match(/^(\d{2})-(\d{2})-(\d{4})$/);
  if (match) return `${match[3]}-${match[2]}-${match[1]}`;
  return null;
}

export function parseFileNameDate(name: string): string | null {
  const match = String(name).match(/^(\d{2})-(\d{2})-(\d{4})/);
  return match ? `${match[3]}-${match[2]}-${match[1]}` : null;
}

export function humanizeWidgetId(id: string): string {
  return String(id)
    .replace(/[-_]+/g, " ")
    .replace(/\b\w/g, character => character.toUpperCase());
}

export function insertWidgetName(content: string, nearLine: number, widget: string): string | null {
  const eol = content.includes("\r\n") ? "\r\n" : "\n";
  const lines = content.split(/\r?\n/);
  const start = Math.max(0, Math.min(lines.length - 1, Math.trunc(Number(nearLine) || 0)));

  let open = -1;
  for (let index = Math.max(0, start - 3); index <= Math.min(lines.length - 1, start + 3); index++) {
    if (/^\s*```+\s*ui\s*$/i.test(lines[index])) {
      open = index;
      break;
    }
  }
  if (open === -1) return null;

  let close = -1;
  for (let index = open + 1; index < lines.length; index++) {
    if (/^\s*```+\s*$/.test(lines[index])) {
      close = index;
      break;
    }
  }
  if (close === -1 || close === open) return null;

  const inner = lines.slice(open + 1, close);
  if (inner.some(line => line.trim() !== "")) return null;

  const indent = lines[open].match(/^\s*/)?.[0] ?? "";
  lines.splice(open + 1, 0, `${indent}${widget}`);
  return lines.join(eol);
}

export function localIsoDate(date: Date = new Date()): string {
  const pad = (number: number): string => String(number).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}
