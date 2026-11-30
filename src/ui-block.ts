import { ID_RE } from "./core";
import type { WidgetConfig } from "./types";

export function parseConfig(source: string): { widget: string; config: WidgetConfig } {
  const lines = String(source || "").split(/\r?\n/);
  const widget = (lines.shift() || "").trim();
  return { widget, config: parseConfigLines(lines) };
}

function parseConfigLines(lines: string[]): WidgetConfig {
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
  return config;
}

export type ParsedUiBlock =
  | { mode: "picker" }
  | { mode: "inline"; content: string; config: WidgetConfig }
  | { mode: "widget"; widget: string; config: WidgetConfig }
  | { mode: "invalid"; widget: string };

export function parseUiBlock(source: string): ParsedUiBlock {
  const text = String(source ?? "");
  if (!text.trim()) return { mode: "picker" };

  const lines = text.split(/\r?\n/);
  const first = (lines[0] ?? "").trim();
  if (first.toLowerCase() === "@inline") {
    const body = lines.slice(1);
    let configIndex = -1;
    for (let index = body.length - 1; index >= 0; index--) {
      if (body[index].trim().toLowerCase() === "@config") {
        configIndex = index;
        break;
      }
    }
    const content = (configIndex === -1 ? body : body.slice(0, configIndex)).join("\n");
    const config = configIndex === -1 ? {} : parseConfigLines(body.slice(configIndex + 1));
    return { mode: "inline", content, config };
  }

  const { widget, config } = parseConfig(text);
  if (!ID_RE.test(widget)) return { mode: "invalid", widget };
  return { mode: "widget", widget, config };
}

/**
 * True when two sources describe the same block body, ignoring config lines.
 * A config-only write must not be mistaken for a different widget or body.
 */
export function sameBlockStructure(left: string, right: string): boolean {
  const a = parseUiBlock(left);
  const b = parseUiBlock(right);
  if (a.mode !== b.mode) return false;
  if (a.mode === "inline" && b.mode === "inline") return a.content === b.content;
  if (a.mode === "widget" && b.mode === "widget") return a.widget === b.widget;
  return false;
}

/** Stable seed for per-instance state: the block body, never its config. */
export function blockStateSeed(block: ParsedUiBlock): string {
  if (block.mode === "inline") return `inline\n${block.content}`;
  if (block.mode === "widget") return `widget\n${block.widget}`;
  return "";
}

interface UiBlockRange {
  open: number;
  close: number;
}

type OpenMode = "near" | "enclosing";

function findOpeningFence(lines: string[], nearLine: number, mode: OpenMode): number {
  const start = Math.max(0, Math.min(lines.length - 1, Math.trunc(Number(nearLine) || 0)));

  if (mode === "near") {
    for (let index = Math.max(0, start - 3); index <= Math.min(lines.length - 1, start + 3); index++) {
      if (/^\s*```+\s*ui\s*$/i.test(lines[index])) return index;
    }
    return -1;
  }

  for (let index = start; index >= 0; index--) {
    if (/^\s*```+\s*ui\s*$/i.test(lines[index])) return index;
    if (/^\s*```+\s*$/.test(lines[index])) break;
  }
  return -1;
}

function findClosingFence(lines: string[], open: number): number {
  for (let index = open + 1; index < lines.length; index++) {
    if (/^\s*```+\s*$/.test(lines[index])) return index;
  }
  return -1;
}

function findUiBlockRange(lines: string[], nearLine: number, mode: OpenMode = "near"): UiBlockRange | null {
  const open = findOpeningFence(lines, nearLine, mode);
  if (open === -1) return null;
  const close = findClosingFence(lines, open);
  return close === -1 ? null : { open, close };
}

export function findUiBlockAtLine(content: string, nearLine: number): { source: string; lineStart: number } | null {
  const lines = content.split(/\r?\n/);
  const range = findUiBlockRange(lines, nearLine, "enclosing");
  if (!range) return null;
  return {
    source: lines.slice(range.open + 1, range.close).join("\n"),
    lineStart: range.open
  };
}

export function widgetBlockSource(widget: string, config: WidgetConfig): string {
  const lines = [String(widget)];
  for (const [key, value] of Object.entries(config ?? {})) {
    lines.push(`${key}: ${serializeConfigValue(value)}`);
  }
  return lines.join("\n");
}

export function findInlineBlockAtLine(
  content: string,
  nearLine: number
): { content: string; config: WidgetConfig; lineStart: number } | null {
  const found = findUiBlockAtLine(content, nearLine);
  if (!found) return null;
  const parsed = parseUiBlock(found.source);
  if (parsed.mode !== "inline") return null;
  return {
    content: parsed.content,
    config: parsed.config,
    lineStart: found.lineStart
  };
}

export function replaceUiBlock(content: string, nearLine: number, replacement: string): string | null {
  const eol = content.includes("\r\n") ? "\r\n" : "\n";
  const lines = content.split(/\r?\n/);
  const range = findUiBlockRange(lines, nearLine);
  if (!range) return null;

  const indent = lines[range.open].match(/^\s*/)?.[0] ?? "";
  const next = String(replacement).split(/\r?\n/).map(line => `${indent}${line}`);
  lines.splice(range.open + 1, range.close - range.open - 1, ...next);
  return lines.join(eol);
}

export function insertWidgetName(content: string, nearLine: number, widget: string): string | null {
  const eol = content.includes("\r\n") ? "\r\n" : "\n";
  const lines = content.split(/\r?\n/);
  const range = findUiBlockRange(lines, nearLine);
  if (!range) return null;

  const inner = lines.slice(range.open + 1, range.close);
  if (inner.some(line => line.trim() !== "")) return null;

  const indent = lines[range.open].match(/^\s*/)?.[0] ?? "";
  lines.splice(range.open + 1, 0, `${indent}${widget}`);
  return lines.join(eol);
}

export function insertInlineMarker(content: string, nearLine: number): string | null {
  const eol = content.includes("\r\n") ? "\r\n" : "\n";
  const lines = content.split(/\r?\n/);
  const range = findUiBlockRange(lines, nearLine);
  if (!range) return null;

  const inner = lines.slice(range.open + 1, range.close);
  if ((inner[0] ?? "").trim().toLowerCase() === "@inline") return content;

  const indent = lines[range.open].match(/^\s*/)?.[0] ?? "";
  lines.splice(range.open + 1, 0, `${indent}@inline`);
  return lines.join(eol);
}

export type UiConfigPatch = Record<string, string | number | boolean | null>;

function serializeConfigValue(value: string | number | boolean): string {
  if (typeof value === "string") return value.replace(/[\r\n]+/g, " ").trim();
  return String(value);
}

export function updateUiConfig(content: string, lineStart: number, patch: UiConfigPatch): string | null {
  const eol = content.includes("\r\n") ? "\r\n" : "\n";
  const lines = content.split(/\r?\n/);
  const start = Math.max(0, Math.min(lines.length - 1, Math.trunc(Number(lineStart) || 0)));

  if (!/^\s*```+\s*ui\s*$/i.test(lines[start])) return null;
  const close = findClosingFence(lines, start);
  if (close === -1) return null;

  const inner = lines.slice(start + 1, close);
  const firstIndex = inner.findIndex(line => line.trim() !== "");
  if (firstIndex === -1) return null;
  const firstContent = inner[firstIndex];

  let configStart: number;
  let indent: string;
  if (firstContent.trim().toLowerCase() === "@inline") {
    let marker = -1;
    for (let index = inner.length - 1; index >= 0; index--) {
      if (inner[index].trim().toLowerCase() === "@config") {
        marker = index;
        break;
      }
    }
    if (marker === -1) throw new Error("CONFIG_UNSUPPORTED: inline blocks need an @config section.");
    configStart = marker + 1;
    indent = inner[marker].match(/^\s*/)?.[0] ?? "";
  } else {
    configStart = firstIndex + 1;
    indent = firstContent.match(/^\s*/)?.[0] ?? "";
  }

  const prefix = inner.slice(0, configStart);
  const config = inner.slice(configStart);

  for (const [key, value] of Object.entries(patch)) {
    const pattern = new RegExp(`^\\s*${key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*:`);
    const indexes: number[] = [];
    config.forEach((line, index) => {
      if (pattern.test(line)) indexes.push(index);
    });

    if (value === null) {
      for (let index = indexes.length - 1; index >= 0; index--) config.splice(indexes[index], 1);
      continue;
    }

    const line = `${indent}${key}: ${serializeConfigValue(value)}`;
    if (indexes.length) {
      config[indexes[0]] = line;
      for (let index = indexes.length - 1; index >= 1; index--) config.splice(indexes[index], 1);
    } else {
      config.push(line);
    }
  }

  const next = prefix.concat(config);
  if (next.length === inner.length && next.every((line, index) => line === inner[index])) return content;
  lines.splice(start + 1, close - start - 1, ...next);
  return lines.join(eol);
}
