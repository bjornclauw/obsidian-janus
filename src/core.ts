import type { App, TAbstractFile, TFile, TFolder } from "obsidian";
import type {
  PlainFrontmatter,
  JanusSettings
} from "./types";

export const DEFAULT_VAULT_ROOT = "Janus";
/** Legacy location used by existing vaults. */
export const WIDGET_ROOT = "_UI/widgets";
export const ID_RE = /^[a-z0-9][a-z0-9_-]{0,47}$/i;

export interface VaultPaths {
  root: string;
  widgets: string;
  lib: string;
  data: string;
}

/** The folder layout under the configured vault root. */
export function vaultPaths(root: string): VaultPaths {
  const clean = String(root ?? "").trim().replace(/^\/+|\/+$/g, "") || DEFAULT_VAULT_ROOT;
  return {
    root: clean,
    widgets: `${clean}/widgets`,
    lib: `${clean}/lib`,
    data: `${clean}/data`
  };
}

/** Use `Janus` for new vaults, but keep an existing `_UI/widgets` working. */
export function effectiveVaultRoot(app: App, root: string): string {
  const configured = String(root ?? "").trim() || DEFAULT_VAULT_ROOT;
  if (configured !== DEFAULT_VAULT_ROOT) return configured;
  if (app.vault.getAbstractFileByPath(`${configured}/widgets`)) return configured;
  if (app.vault.getAbstractFileByPath(WIDGET_ROOT)) return "_UI";
  return configured;
}

export function isFile(file: TAbstractFile): file is TFile {
  return "extension" in file;
}

export function isFolder(file: TAbstractFile): file is TFolder {
  return "children" in file;
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Put controls that must not appear in a PDF in an element with this class. */
export const NO_PRINT_CLASS = "janus-no-print";

/** Base CSS injected into every widget Shadow DOM before the widget's own CSS. */
export const SHADOW_BASE_CSS =
  ":host{display:block}\n" +
  "html,body{display:block;margin:0;padding:0;}\n" +
  `@media print{.${NO_PRINT_CLASS}{display:none !important}}\n` +
  `.print .${NO_PRINT_CLASS}{display:none !important}\n`;

export const DEFAULT_SETTINGS: JanusSettings = {
  vaultRoot: DEFAULT_VAULT_ROOT,
  hideVaultFolder: false,
  writeFolders: "",
  writeExtensions: "md,txt,json,csv,tsv,yaml,yml",
  readExtensions: "md,txt,json,csv,tsv,yaml,yml,css,js,html",
  maxWriteBytes: 524288,
  confirmDelete: true,
  enableInline: true,
  allowLocalAssets: true
};

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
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

export function localIsoDate(date: Date = new Date()): string {
  const pad = (number: number): string => String(number).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}
