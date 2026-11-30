import type { App } from "obsidian";
import { extensionOf, isFile, safePath } from "./core";

export type AssetKind = "script" | "style";

export interface LocalAsset {
  path: string;
  kind: AssetKind;
  content: string;
}

const REMOTE_RE = /^[a-z][a-z0-9+.-]*:/i;

export function assetPath(value: unknown, kind: AssetKind, base?: string): string {
  if (typeof value !== "string") throw new Error("ASSET_PATH_INVALID: asset path must be text.");
  const raw = value.trim();
  if (!raw) throw new Error("ASSET_PATH_INVALID: asset path is empty.");
  if (REMOTE_RE.test(raw) || raw.startsWith("//")) {
    throw new Error(`ASSET_REMOTE_UNSUPPORTED: only vault-local assets are allowed (${raw}).`);
  }
  if (raw.startsWith("/") || raw.startsWith("\\")) {
    throw new Error(`ASSET_PATH_INVALID: asset paths must be vault-relative (${raw}).`);
  }

  let normalized: string;
  if (raw.startsWith("./")) {
    if (!base) throw new Error(`ASSET_PATH_INVALID: a relative asset needs a widget base (${raw}).`);
    normalized = safePath(`${safePath(base)}/${raw.slice(2)}`);
  } else {
    normalized = safePath(raw);
  }
  const expected = kind === "script" ? "js" : "css";
  if (extensionOf(normalized) !== expected) {
    throw new Error(`ASSET_EXTENSION_INVALID: expected a .${expected} file (${normalized}).`);
  }
  return normalized;
}

export async function readLocalAsset(
  app: App,
  value: unknown,
  kind: AssetKind
): Promise<LocalAsset> {
  const path = assetPath(value, kind);
  const file = app.vault.getAbstractFileByPath(path);
  if (!file || !isFile(file)) throw new Error(`ASSET_NOT_FOUND: ${path}`);
  const content = await app.vault.cachedRead(file);
  return { path, kind, content };
}
