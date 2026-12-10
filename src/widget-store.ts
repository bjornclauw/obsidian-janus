import type { App, TAbstractFile, TFile } from "obsidian";
import { ID_RE } from "./core";
import { auditWidget, widgetFingerprint } from "./widget-audit";
import type { AuditFile, WidgetAudit } from "./widget-audit";
import type { WidgetBundle } from "./widget-install";

/** Reading, inspecting, updating and deleting installed widget folders. */

const FIXED_FILES = ["index.html", "style.css", "script.js", "index.openui", "widget.json"];
const ASSET_FILE = /^assets\/[A-Za-z0-9][A-Za-z0-9._-]{0,63}\.(?:js|css)$/;

export type ApprovalStatus = "approved" | "changed" | "pending" | "no-code";

export interface InstalledWidget {
  id: string;
  version: string;
  kind: "openui" | "html";
  files: Record<string, string>;
  audit: WidgetAudit;
  fingerprint: string;
  hasCode: boolean;
  status: ApprovalStatus;
  /** Vault path of the file a person edits to change the widget. */
  mainFile: string;
}

const isFile = (file: TAbstractFile | null): file is TFile =>
  Boolean(file) && "extension" in (file as object);

/** Ids of the widget folders that hold at least one file. */
export function listWidgetIds(app: App, widgetsRoot: string): string[] {
  const prefix = `${widgetsRoot}/`;
  const ids = new Set<string>();
  for (const file of app.vault.getFiles()) {
    if (!file.path.startsWith(prefix)) continue;
    const id = file.path.slice(prefix.length).split("/")[0] ?? "";
    if (ID_RE.test(id)) ids.add(id);
  }
  return [...ids].sort();
}

/** The widget's files by relative name (fixed names and assets/*.js|css). */
export async function readWidgetFiles(app: App, base: string): Promise<Record<string, string>> {
  const files: Record<string, string> = {};
  const read = async (name: string): Promise<void> => {
    const file = app.vault.getAbstractFileByPath(`${base}/${name}`);
    if (isFile(file)) files[name] = await app.vault.cachedRead(file);
  };
  await Promise.all(FIXED_FILES.map(read));
  const prefix = `${base}/`;
  const assets = app.vault.getFiles()
    .map(file => file.path)
    .filter(path => path.startsWith(prefix) && ASSET_FILE.test(path.slice(prefix.length)))
    .map(path => path.slice(prefix.length));
  await Promise.all(assets.map(read));
  return files;
}

/** The files that run (and so are scanned and fingerprinted). */
export function reviewSetFromMap(map: Record<string, string>): { files: AuditFile[]; hasCode: boolean } {
  if ("index.openui" in map) return { files: [{ name: "index.openui", text: map["index.openui"] ?? "" }], hasCode: true };
  const names = Object.keys(map)
    .filter(name => ["index.html", "style.css", "script.js"].includes(name) || ASSET_FILE.test(name))
    .sort();
  const files = names.map(name => ({ name, text: map[name] ?? "" }));
  const hasCode = names.some(name => name.endsWith(".js") && (map[name] ?? "").trim().length > 0);
  return { files, hasCode };
}

function versionOf(files: Record<string, string>): string {
  try {
    const meta = JSON.parse(files["widget.json"] ?? "{}") as { version?: unknown };
    return typeof meta.version === "string" ? meta.version.slice(0, 40) : "";
  } catch {
    return "";
  }
}

export async function inspectFiles(
  id: string,
  widgetsRoot: string,
  files: Record<string, string>,
  approvals: Record<string, string>
): Promise<InstalledWidget> {
  const review = reviewSetFromMap(files);
  const fingerprint = await widgetFingerprint(review.files);
  const approved = approvals[id];
  const openui = "index.openui" in files;
  return {
    id,
    version: versionOf(files),
    kind: openui ? "openui" : "html",
    files,
    audit: auditWidget(review.files),
    fingerprint,
    hasCode: review.hasCode,
    status: !review.hasCode ? "no-code" : approved === fingerprint ? "approved" : approved ? "changed" : "pending",
    mainFile: `${widgetsRoot}/${id}/${openui ? "index.openui" : "index.html"}`
  };
}

export async function inspectWidget(
  app: App,
  widgetsRoot: string,
  id: string,
  approvals: Record<string, string>
): Promise<InstalledWidget> {
  return inspectFiles(id, widgetsRoot, await readWidgetFiles(app, `${widgetsRoot}/${id}`), approvals);
}

export interface FileDiff {
  added: string[];
  removed: string[];
  changed: string[];
  unchanged: string[];
}

/** Compare the widget's current files with the bundle's. widget.json is metadata but is compared too. */
export function diffWidgetFiles(current: Record<string, string>, next: Record<string, string>): FileDiff {
  const diff: FileDiff = { added: [], removed: [], changed: [], unchanged: [] };
  for (const name of Object.keys(next).sort()) {
    if (!(name in current)) diff.added.push(name);
    else if (current[name] === next[name]) diff.unchanged.push(name);
    else diff.changed.push(name);
  }
  for (const name of Object.keys(current).sort()) if (!(name in next)) diff.removed.push(name);
  return diff;
}

export interface AuditDiff {
  addedCapabilities: string[];
  removedCapabilities: string[];
  addedHosts: string[];
  removedHosts: string[];
  riskBefore: WidgetAudit["risk"] | null;
  riskAfter: WidgetAudit["risk"];
}

export function diffAudits(before: WidgetAudit | null, after: WidgetAudit): AuditDiff {
  const had = new Set(before?.capabilities ?? []);
  const has = new Set(after.capabilities);
  const hadHosts = new Set(before?.hosts ?? []);
  const hasHosts = new Set(after.hosts);
  return {
    addedCapabilities: after.capabilities.filter(flag => !had.has(flag)),
    removedCapabilities: (before?.capabilities ?? []).filter(flag => !has.has(flag)),
    addedHosts: after.hosts.filter(host => !hadHosts.has(host)),
    removedHosts: (before?.hosts ?? []).filter(host => !hasHosts.has(host)),
    riskBefore: before?.risk ?? null,
    riskAfter: after.risk
  };
}

async function ensureFolder(app: App, path: string): Promise<void> {
  let current = "";
  for (const part of path.split("/")) {
    current = current ? `${current}/${part}` : part;
    if (!app.vault.getAbstractFileByPath(current)) await app.vault.createFolder(current);
  }
}

async function trash(app: App, file: TAbstractFile): Promise<void> {
  try {
    await app.vault.trash(file, true);
  } catch {
    await app.vault.trash(file, false);
  }
}

/**
 * Write a newer bundle into an installed widget: changed files are modified, new files
 * created, files the bundle no longer has go to the trash. Files Janus does not manage stay.
 */
export async function updateWidgetFiles(
  app: App,
  widgetsRoot: string,
  bundle: WidgetBundle
): Promise<{ written: string[]; removed: string[] }> {
  const base = `${widgetsRoot}/${bundle.id}`;
  if (!isFolderLike(app.vault.getAbstractFileByPath(base))) throw new Error(`WIDGET_MISSING: ${base}`);
  const current = await readWidgetFiles(app, base);
  const diff = diffWidgetFiles(current, bundle.files);
  const written: string[] = [];
  const removed: string[] = [];
  for (const name of [...diff.added, ...diff.changed]) {
    const path = `${base}/${name}`;
    const existing = app.vault.getAbstractFileByPath(path);
    const content = bundle.files[name] ?? "";
    if (isFile(existing)) {
      await app.vault.modify(existing, content);
    } else {
      if (name.includes("/")) await ensureFolder(app, `${base}/${name.slice(0, name.lastIndexOf("/"))}`);
      await app.vault.create(path, content);
    }
    written.push(name);
  }
  for (const name of diff.removed) {
    const existing = app.vault.getAbstractFileByPath(`${base}/${name}`);
    if (existing) {
      await trash(app, existing);
      removed.push(name);
    }
  }
  return { written, removed };
}

function isFolderLike(file: TAbstractFile | null): boolean {
  return Boolean(file);
}

/** Move the widget folder to the trash. */
export async function deleteWidget(app: App, widgetsRoot: string, id: string): Promise<void> {
  if (!ID_RE.test(id)) throw new Error(`WIDGET_ID_INVALID: ${id}`);
  const folder = app.vault.getAbstractFileByPath(`${widgetsRoot}/${id}`);
  if (!folder) throw new Error(`WIDGET_MISSING: ${widgetsRoot}/${id}`);
  await trash(app, folder);
}
