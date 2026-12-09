import type { TAbstractFile, TFile, TFolder } from "obsidian";
import type {
  PlainFrontmatter,
  JanusSettings
} from "./types";
import { text } from "./text";

export const DEFAULT_VAULT_ROOT = "Janus";
export const ID_RE = /^[a-z0-9][a-z0-9_-]{0,47}$/i;

export interface VaultPaths {
  root: string;
  widgets: string;
  data: string;
}

/** The folder layout under the configured vault root. */
export function vaultPaths(root: string): VaultPaths {
  const clean = String(root ?? "").trim().replace(/^\/+|\/+$/g, "") || DEFAULT_VAULT_ROOT;
  return {
    root: clean,
    widgets: `${clean}/widgets`,
    data: `${clean}/data`
  };
}

/** The user-selected root, or the default `Janus` folder. */
export function effectiveVaultRoot(root: string): string {
  return String(root ?? "").trim() || DEFAULT_VAULT_ROOT;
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
  `.print .${NO_PRINT_CLASS}{display:none !important}\n` +
  ".janus-error,.janus-js-disabled{margin:4px 0;padding:6px 8px;border-radius:4px;font:12px var(--font-interface,sans-serif)}\n" +
  ".janus-error{border:1px solid var(--text-error,#c00);color:var(--text-error,#c00)}\n" +
  ".janus-js-disabled{border:1px solid var(--background-modifier-border);color:var(--text-muted)}\n";

export const DEFAULT_SETTINGS: JanusSettings = {
  vaultRoot: DEFAULT_VAULT_ROOT,
  hideVaultFolder: false,
  writeFolders: `${DEFAULT_VAULT_ROOT}/data`,
  writeExtensions: "md,txt,json,csv,tsv,yaml,yml",
  readExtensions: "md,txt,json,csv,tsv,yaml,yml,css,js,html",
  maxWriteBytes: 524288,
  confirmDelete: true,
  enableJavaScript: false,
  enableInline: true,
  requireWidgetApproval: true,
  widgetApprovals: {},
  allowLocalAssets: true,
  closeMenusOnScroll: true,
  closeDialogsOnScroll: false
};

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Why a config or frontmatter key cannot be used, or null when it is valid. */
export type PatchKeyProblem = "syntax" | "reserved" | null;

export function patchKeyProblem(key: string): PatchKeyProblem {
  if (!/^[a-zA-Z0-9_-]{1,64}$/.test(key)) return "syntax";
  if (key === "__proto__" || key === "constructor" || key === "prototype") return "reserved";
  return null;
}

export function isSafePatchKey(key: string): boolean {
  return patchKeyProblem(key) === null;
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
  const source = Array.isArray(value) ? value.join(",") : text(value);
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
  const source = Array.isArray(value) ? value.join("\n") : text(value);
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

export interface WritePolicy {
  writeFolders: string[];
  writeExtensions: string[];
  readExtensions: string[];
  maxWriteBytes: number;
  writeFoldersInvalid: boolean;
  confirmDelete: boolean;
}

export function parseMaxWriteBytes(value: unknown): number {
  const max = Number(value);
  return Number.isFinite(max)
    ? Math.max(1024, Math.min(10485760, Math.round(max)))
    : DEFAULT_SETTINGS.maxWriteBytes;
}

export function parsePolicy(settings: JanusSettings): WritePolicy {
  let writeFolders: string[] = [];
  let writeFoldersInvalid = false;
  try {
    writeFolders = parseFolderList(settings.writeFolders);
  } catch (error) {
    writeFolders = [];
    writeFoldersInvalid = true;
    console.warn("Janus: invalid write folders setting:", errorMessage(error));
  }

  let writeExtensions: string[];
  try {
    writeExtensions = parseExtensionList(settings.writeExtensions);
  } catch {
    writeExtensions = parseExtensionList(DEFAULT_SETTINGS.writeExtensions);
  }
  if (!writeExtensions.length) writeExtensions = parseExtensionList(DEFAULT_SETTINGS.writeExtensions);

  let readExtensions: string[];
  try {
    readExtensions = parseExtensionList(settings.readExtensions);
  } catch {
    readExtensions = parseExtensionList(DEFAULT_SETTINGS.readExtensions);
  }
  if (!readExtensions.length) readExtensions = parseExtensionList(DEFAULT_SETTINGS.readExtensions);

  const maxWriteBytes = parseMaxWriteBytes(settings.maxWriteBytes);

  return {
    writeFolders,
    writeExtensions,
    readExtensions,
    maxWriteBytes,
    writeFoldersInvalid,
    confirmDelete: !!settings.confirmDelete
  };
}

/** Merge persisted settings with defaults and reject unsafe or mistyped values. */
export function normalizeSettings(value: unknown): JanusSettings {
  const data = isRecord(value) ? value : {};
  const bool = (key: keyof JanusSettings, fallback: boolean): boolean =>
    typeof data[key] === "boolean" ? data[key] : fallback;

  let vaultRoot = DEFAULT_VAULT_ROOT;
  try {
    vaultRoot = safePath(data.vaultRoot);
  } catch {
    vaultRoot = DEFAULT_VAULT_ROOT;
  }

  return {
    vaultRoot,
    hideVaultFolder: bool("hideVaultFolder", DEFAULT_SETTINGS.hideVaultFolder),
    writeFolders: typeof data.writeFolders === "string" ? data.writeFolders : `${vaultRoot}/data`,
    writeExtensions: typeof data.writeExtensions === "string" ? data.writeExtensions : DEFAULT_SETTINGS.writeExtensions,
    readExtensions: typeof data.readExtensions === "string" ? data.readExtensions : DEFAULT_SETTINGS.readExtensions,
    maxWriteBytes: parseMaxWriteBytes(data.maxWriteBytes),
    confirmDelete: bool("confirmDelete", DEFAULT_SETTINGS.confirmDelete),
    enableJavaScript: data.enableJavaScript === true,
    enableInline: bool("enableInline", DEFAULT_SETTINGS.enableInline),
    requireWidgetApproval: bool("requireWidgetApproval", DEFAULT_SETTINGS.requireWidgetApproval),
    widgetApprovals: readApprovals(data.widgetApprovals),
    allowLocalAssets: bool("allowLocalAssets", DEFAULT_SETTINGS.allowLocalAssets),
    closeMenusOnScroll: bool("closeMenusOnScroll", DEFAULT_SETTINGS.closeMenusOnScroll),
    closeDialogsOnScroll: bool("closeDialogsOnScroll", DEFAULT_SETTINGS.closeDialogsOnScroll)
  };
}

function readApprovals(value: unknown): Record<string, string> {
  const approvals: Record<string, string> = {};
  if (!isRecord(value)) return approvals;
  for (const [id, fingerprint] of Object.entries(value)) {
    if (id === "__proto__" || typeof fingerprint !== "string") continue;
    approvals[id] = fingerprint;
  }
  return approvals;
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

/** Deep copy of frontmatter data: dates become ISO strings, unsafe keys are dropped. */
function clonePlain(value: unknown, depth = 0): unknown {
  if (hasToISOString(value)) return value.toISOString();
  if (depth > 32) return null;
  if (Array.isArray(value)) return value.map(item => clonePlain(item, depth + 1));
  if (isRecord(value)) {
    const out: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value)) {
      if (key === "__proto__" || key === "constructor" || key === "prototype") continue;
      out[key] = clonePlain(item, depth + 1);
    }
    return out;
  }
  return value;
}

export function toPlainFrontmatter(cache: FrontmatterSource | null | undefined): PlainFrontmatter {
  const fm = cache?.frontmatter ?? {};
  const out: PlainFrontmatter = {};
  for (const [key, value] of Object.entries(fm)) {
    if (key === "position" || key === "__proto__" || key === "constructor" || key === "prototype") continue;
    if (hasToISOString(value)) out[key] = value.toISOString();
    else if (isRecord(value) || Array.isArray(value)) out[key] = clonePlain(value);
    else out[key] = value;
  }
  return out;
}

function validDateParts(year: number, month: number, day: number): boolean {
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year
    && date.getUTCMonth() === month - 1
    && date.getUTCDate() === day;
}

export function parseDateValue(value: unknown): string | null {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : localIsoDate(value);
  }
  if (typeof value !== "string") return null;
  const text = value.trim();
  let match = text.match(/^(\d{4})-(\d{2})-(\d{2})(?:$|[T\s])/);
  if (match) {
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    return validDateParts(year, month, day)
      ? `${match[1]}-${match[2]}-${match[3]}`
      : null;
  }
  match = text.match(/^(\d{2})-(\d{2})-(\d{4})$/);
  if (match) {
    const year = Number(match[3]);
    const month = Number(match[2]);
    const day = Number(match[1]);
    return validDateParts(year, month, day)
      ? `${match[3]}-${match[2]}-${match[1]}`
      : null;
  }
  return null;
}

export function parseFileNameDate(name: string): string | null {
  const match = String(name).match(/^(\d{2})-(\d{2})-(\d{4})/);
  if (!match) return null;
  const year = Number(match[3]);
  const month = Number(match[2]);
  const day = Number(match[1]);
  return validDateParts(year, month, day)
    ? `${match[3]}-${match[2]}-${match[1]}`
    : null;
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
