import type { App } from "obsidian";
import { ID_RE } from "./core";

/**
 * Widget bundle: one JSON text a person pastes into Janus. Janus never downloads it;
 * the person copies it from a page they chose, and Janus shows what it will write first.
 */
export interface WidgetBundle {
  id: string;
  version: string;
  files: Record<string, string>;
}

export const BUNDLE_FORMAT_KEY = "janusWidget";
export const BUNDLE_MAX_BYTES = 400_000;
export const BUNDLE_MAX_FILES = 40;

const FIXED_FILES = new Set(["index.html", "style.css", "script.js", "index.openui", "widget.json"]);
const ASSET_FILE = /^assets\/[A-Za-z0-9][A-Za-z0-9._-]{0,63}\.(?:js|css)$/;

function fail(message: string): never {
  throw new Error(`BUNDLE_INVALID: ${message}`);
}

export function bundleBytes(bundle: WidgetBundle): number {
  let total = 0;
  for (const content of Object.values(bundle.files)) total += new TextEncoder().encode(content).length;
  return total;
}

/** True when the bundle runs script code (needs the JavaScript permission). */
export function bundleRunsCode(bundle: WidgetBundle): boolean {
  return Object.keys(bundle.files).some(name => name === "script.js" || name === "index.openui" || name.endsWith(".js"));
}

export function parseWidgetBundle(source: string): WidgetBundle {
  let data: unknown;
  try {
    data = JSON.parse(String(source ?? "").trim());
  } catch {
    fail("the text is not a Janus widget bundle (not valid JSON).");
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) fail("expected a JSON object.");
  const record = data as Record<string, unknown>;
  if (record[BUNDLE_FORMAT_KEY] !== 1) fail(`missing "${BUNDLE_FORMAT_KEY}": 1.`);

  const id = typeof record.id === "string" ? record.id : "";
  if (!ID_RE.test(id)) fail(`widget id "${id}" is not allowed. Use letters, digits, _ and -.`);
  const version = typeof record.version === "string" ? record.version.slice(0, 40) : "";

  const rawFiles = record.files;
  if (!rawFiles || typeof rawFiles !== "object" || Array.isArray(rawFiles)) fail('"files" must be an object.');
  const files: Record<string, string> = Object.create(null) as Record<string, string>;
  const entries = Object.entries(rawFiles as Record<string, unknown>);
  if (entries.length === 0 || entries.length > BUNDLE_MAX_FILES) fail(`expected 1 to ${BUNDLE_MAX_FILES} files.`);
  for (const [name, content] of entries) {
    if (!FIXED_FILES.has(name) && !ASSET_FILE.test(name)) fail(`file "${name}" is not allowed.`);
    if (typeof content !== "string") fail(`file "${name}" must be text.`);
    files[name] = content;
  }

  const classic = ["index.html", "style.css", "script.js"].every(name => name in files);
  if (!classic && !("index.openui" in files)) {
    fail("a widget needs index.html, style.css and script.js, or index.openui.");
  }
  const bundle: WidgetBundle = { id, version, files: { ...files } };
  if (bundleBytes(bundle) > BUNDLE_MAX_BYTES) fail(`the bundle is larger than ${Math.round(BUNDLE_MAX_BYTES / 1000)} KB.`);
  return bundle;
}

async function ensureFolder(app: App, path: string): Promise<void> {
  let current = "";
  for (const part of path.split("/")) {
    current = current ? `${current}/${part}` : part;
    if (!app.vault.getAbstractFileByPath(current)) await app.vault.createFolder(current);
  }
}

/** Write a bundle under the widgets folder. An existing widget is only replaced on request, via the trash. */
export async function installWidgetBundle(
  app: App,
  bundle: WidgetBundle,
  widgetsRoot: string,
  replace = false
): Promise<{ path: string; replaced: boolean }> {
  const path = `${widgetsRoot}/${bundle.id}`;
  const existing = app.vault.getAbstractFileByPath(path);
  if (existing && !replace) throw new Error(`WIDGET_EXISTS: ${path}`);
  if (existing) {
    try {
      await app.vault.trash(existing, true);
    } catch {
      await app.vault.trash(existing, false);
    }
  }
  await ensureFolder(app, path);
  for (const [name, content] of Object.entries(bundle.files)) {
    if (name.includes("/")) await ensureFolder(app, `${path}/${name.slice(0, name.lastIndexOf("/"))}`);
    await app.vault.create(`${path}/${name}`, content);
  }
  return { path, replaced: Boolean(existing) };
}

/** Serialize installed widget files as a bundle text (the reverse of parseWidgetBundle). */
export function serializeWidgetBundle(id: string, version: string, files: Record<string, string>): string {
  const picked: Record<string, string> = {};
  for (const name of Object.keys(files).sort()) {
    if (name === "widget.json") continue;
    if (FIXED_FILES.has(name) || ASSET_FILE.test(name)) picked[name] = files[name] ?? "";
  }
  return JSON.stringify({ [BUNDLE_FORMAT_KEY]: 1, id, version, files: picked });
}
