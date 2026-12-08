import type { App } from "obsidian";
import { DEFAULT_VAULT_ROOT, ID_RE, humanizeWidgetId, vaultPaths } from "./core";
import { text } from "./text";

export interface InlineWidgetMeta {
  id: string;
  title: string;
  description?: string;
  icon?: string;
}

export interface InlineWidgetFiles {
  markup: string;
  css: string;
  js: string;
}

export interface SavedWidget {
  id: string;
  path: string;
}

function escapeHtml(value: unknown): string {
  return text(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function slugifyWidgetId(value: string): string {
  const slug = String(value ?? "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  return slug || "inline";
}

export function uniqueWidgetId(app: App, preferred: string, widgetsRoot = vaultPaths(DEFAULT_VAULT_ROOT).widgets): string {
  const base = ID_RE.test(preferred) ? preferred : slugifyWidgetId(preferred);
  if (!app.vault.getAbstractFileByPath(`${widgetsRoot}/${base}`)) return base;
  for (let index = 2; index < 1000; index++) {
    const suffix = `-${index}`;
    const candidate = `${base.slice(0, 48 - suffix.length)}${suffix}`;
    if (!app.vault.getAbstractFileByPath(`${widgetsRoot}/${candidate}`)) return candidate;
  }
  throw new Error(`WIDGET_ID_EXHAUSTED: ${base}`);
}

async function ensureFolder(app: App, path: string): Promise<void> {
  const parts = path.split("/");
  let current = "";
  for (const part of parts) {
    current = current ? `${current}/${part}` : part;
    if (!app.vault.getAbstractFileByPath(current)) {
      await app.vault.createFolder(current);
    }
  }
}

function buildWidgetIndex(meta: InlineWidgetMeta, files: InlineWidgetFiles): string {
  const title = String(meta.title ?? "").trim() || humanizeWidgetId(meta.id);
  return [
    "<!doctype html>",
    "<html>",
    "<head>",
    '  <meta charset="utf-8">',
    `  <title>${escapeHtml(title)}</title>`,
    `  <meta name="description" content="${escapeHtml(meta.description)}">`,
    `  <meta name="icon" content="${escapeHtml(meta.icon)}">`,
    "</head>",
    "<body>",
    String(files.markup ?? ""),
    "</body>",
    "</html>",
    ""
  ].join("\n");
}

export async function saveInlineWidget(
  app: App,
  meta: InlineWidgetMeta,
  files: InlineWidgetFiles,
  widgetsRoot = vaultPaths(DEFAULT_VAULT_ROOT).widgets
): Promise<SavedWidget> {
  const id = String(meta.id ?? "").trim();
  if (!ID_RE.test(id)) throw new Error(`WIDGET_ID_INVALID: ${id || "(empty)"}`);

  const path = `${widgetsRoot}/${id}`;
  if (app.vault.getAbstractFileByPath(path)) throw new Error(`WIDGET_EXISTS: ${path}`);

  await ensureFolder(app, path);
  await app.vault.create(`${path}/index.html`, buildWidgetIndex({ ...meta, id }, files));
  await app.vault.create(`${path}/style.css`, String(files.css ?? ""));
  await app.vault.create(`${path}/script.js`, String(files.js ?? ""));

  return { id, path };
}

/** Save an OpenUI program as a widget folder: index.openui plus widget.json for the picker. */
export async function saveOpenUiWidget(
  app: App,
  meta: InlineWidgetMeta,
  program: string,
  widgetsRoot = vaultPaths(DEFAULT_VAULT_ROOT).widgets
): Promise<SavedWidget> {
  const id = String(meta.id ?? "").trim();
  if (!ID_RE.test(id)) throw new Error(`WIDGET_ID_INVALID: ${id || "(empty)"}`);

  const path = `${widgetsRoot}/${id}`;
  if (app.vault.getAbstractFileByPath(path)) throw new Error(`WIDGET_EXISTS: ${path}`);

  await ensureFolder(app, path);
  await app.vault.create(`${path}/index.openui`, `${String(program).replace(/\s+$/, "")}\n`);
  const info = {
    title: String(meta.title ?? "").trim() || humanizeWidgetId(id),
    description: String(meta.description ?? ""),
    icon: String(meta.icon ?? "")
  };
  await app.vault.create(`${path}/widget.json`, `${JSON.stringify(info, null, 2)}\n`);
  return { id, path };
}
