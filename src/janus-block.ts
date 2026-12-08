import { ID_RE, isSafePatchKey } from "./core";
import type { WidgetConfig } from "./types";

const JSON_MARKER = "@json ";

export function parseConfig(source: string): { widget: string; config: WidgetConfig } {
  const lines = String(source || "").split(/\r?\n/);
  const widget = (lines.shift() || "").trim();
  return { widget, config: parseConfigLines(lines) };
}

function decodeConfigValue(raw: string): string | null {
  if (!raw.startsWith(JSON_MARKER)) return null;
  try {
    const parsed: unknown = JSON.parse(raw.slice(JSON_MARKER.length));
    return typeof parsed === "string" ? parsed : null;
  } catch {
    return null;
  }
}

function parseConfigLines(lines: string[]): WidgetConfig {
  const config: WidgetConfig = {};
  for (const line of lines) {
    const match = line.match(/^\s*([a-zA-Z0-9_-]+)\s*:\s*(.*?)\s*$/);
    if (!match || !isSafePatchKey(match[1])) continue;
    const raw = match[2];
    const decoded = decodeConfigValue(raw);
    let value: string | number | boolean = decoded ?? raw;
    if (decoded === null) {
      if (raw === "true") value = true;
      else if (raw === "false") value = false;
      else if (/^-?\d+(\.\d+)?$/.test(raw)) value = Number(raw);
    }
    config[match[1]] = value;
  }
  return config;
}

export type ParsedBlock =
  | { mode: "picker" }
  | { mode: "inline"; content: string; config: WidgetConfig }
  | { mode: "openui"; content: string; config: WidgetConfig }
  | { mode: "widget"; widget: string; config: WidgetConfig }
  | { mode: "invalid"; widget: string };

/**
 * Which kind of content an unmarked block holds, judged from its first
 * non-empty line only. Used for blocks that are not a valid widget id, so a
 * widget block never changes meaning. `@inline` and `@openui` always win.
 */
export function detectContentMode(firstLine: string): "inline" | "openui" | null {
  const line = firstLine.trim();
  const lower = line.toLowerCase();
  if (lower === "@openui") return "openui";
  if (lower === "@inline") return "inline";
  // HTML: a tag, comment or doctype.
  if (/^<(?:[a-z][\w:-]*[\s/>]|[a-z][\w:-]*$|!--|!doctype\b)/i.test(line)) return "inline";
  // OpenUI: a statement such as `root = Stack(...)` or `$name = "x"`.
  if (/^\$?[A-Za-z_][\w]*\s*=(?!=)\s*\S/.test(line)) return "openui";
  return null;
}

function firstContentIndex(lines: string[]): number {
  return lines.findIndex(line => line.trim() !== "");
}

export function parseBlock(source: string): ParsedBlock {
  const text = String(source ?? "");
  if (!text.trim()) return { mode: "picker" };

  const lines = text.split(/\r?\n/);
  const first = (lines[0] ?? "").trim();
  const marked = ["@inline", "@openui"].includes(first.toLowerCase());
  let mode: "inline" | "openui" | null = marked ? detectContentMode(first) : null;
  if (!mode && !ID_RE.test(first)) mode = detectContentMode(lines[firstContentIndex(lines)] ?? "");

  if (mode) {
    const body = marked ? lines.slice(1) : lines;
    let configIndex = -1;
    for (let index = body.length - 1; index >= 0; index--) {
      if (body[index].trim().toLowerCase() === "@config") {
        configIndex = index;
        break;
      }
    }
    const content = (configIndex === -1 ? body : body.slice(0, configIndex)).join("\n");
    const config = configIndex === -1 ? {} : parseConfigLines(body.slice(configIndex + 1));
    return { mode, content, config };
  }

  const { widget, config } = parseConfig(text);
  if (!ID_RE.test(widget)) return { mode: "invalid", widget };
  return { mode: "widget", widget, config };
}

/**
 * A canonical string for what a block means: its mode, widget or content, and
 * parsed config. Two sources with the same signature render the same widget,
 * whatever their whitespace, line endings or key order.
 */
export function blockSignature(block: ParsedBlock): string {
  const config = "config" in block ? block.config : {};
  const entries = Object.keys(config).sort().map(key => [key, typeof config[key], config[key]]);
  const body = block.mode === "inline" || block.mode === "openui" ? block.content : block.mode === "widget" ? block.widget : "";
  return JSON.stringify([block.mode, body, entries]);
}

/** Stable seed for per-instance state: widget id or block content, never config. */
export function blockStateSeed(block: ParsedBlock): string {
  if (block.mode === "inline") return `inline\n${block.content}`;
  if (block.mode === "openui") return `openui\n${block.content}`;
  if (block.mode === "widget") return `widget\n${block.widget}`;
  return "";
}

interface BlockRange {
  open: number;
  close: number;
}

type OpenMode = "near" | "enclosing";

function findOpeningFence(lines: string[], nearLine: number, mode: OpenMode): number {
  const start = Math.max(0, Math.min(lines.length - 1, Math.trunc(Number(nearLine) || 0)));

  if (mode === "near") {
    for (let index = Math.max(0, start - 3); index <= Math.min(lines.length - 1, start + 3); index++) {
      if (/^\s*```+\s*janus\s*$/i.test(lines[index])) return index;
    }
    return -1;
  }

  for (let index = start; index >= 0; index--) {
    if (/^\s*```+\s*janus\s*$/i.test(lines[index])) return index;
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

function findBlockRange(lines: string[], nearLine: number, mode: OpenMode = "near"): BlockRange | null {
  const open = findOpeningFence(lines, nearLine, mode);
  if (open === -1) return null;
  const close = findClosingFence(lines, open);
  return close === -1 ? null : { open, close };
}

export function findBlockAtLine(content: string, nearLine: number): { source: string; lineStart: number } | null {
  const lines = content.split(/\r?\n/);
  const range = findBlockRange(lines, nearLine, "enclosing");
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

/** The inline or OpenUI block near a line, for saving it as a widget. */
export function findSavableBlockAtLine(
  content: string,
  nearLine: number
): { mode: "inline" | "openui"; content: string; config: WidgetConfig; lineStart: number } | null {
  const found = findBlockAtLine(content, nearLine);
  if (!found) return null;
  const parsed = parseBlock(found.source);
  if (parsed.mode !== "inline" && parsed.mode !== "openui") return null;
  return { mode: parsed.mode, content: parsed.content, config: parsed.config, lineStart: found.lineStart };
}

export function findInlineBlockAtLine(
  content: string,
  nearLine: number
): { content: string; config: WidgetConfig; lineStart: number } | null {
  const found = findBlockAtLine(content, nearLine);
  if (!found) return null;
  const parsed = parseBlock(found.source);
  if (parsed.mode !== "inline") return null;
  return {
    content: parsed.content,
    config: parsed.config,
    lineStart: found.lineStart
  };
}

export function replaceBlock(content: string, nearLine: number, replacement: string): string | null {
  const eol = content.includes("\r\n") ? "\r\n" : "\n";
  const lines = content.split(/\r?\n/);
  const range = findBlockRange(lines, nearLine);
  if (!range) return null;

  const indent = lines[range.open].match(/^\s*/)?.[0] ?? "";
  const next = String(replacement).split(/\r?\n/).map(line => `${indent}${line}`);
  lines.splice(range.open + 1, range.close - range.open - 1, ...next);
  return lines.join(eol);
}

export function insertWidgetName(content: string, nearLine: number, widget: string): string | null {
  const eol = content.includes("\r\n") ? "\r\n" : "\n";
  const lines = content.split(/\r?\n/);
  const range = findBlockRange(lines, nearLine);
  if (!range) return null;

  const inner = lines.slice(range.open + 1, range.close);
  if (inner.some(line => line.trim() !== "")) return null;

  const indent = lines[range.open].match(/^\s*/)?.[0] ?? "";
  lines.splice(range.open + 1, 0, `${indent}${widget}`);
  return lines.join(eol);
}

/** Add an `@inline` or `@openui` marker as the first line of a `janus` block. */
export function insertBlockMarker(content: string, nearLine: number, marker = "@inline"): string | null {
  const eol = content.includes("\r\n") ? "\r\n" : "\n";
  const lines = content.split(/\r?\n/);
  const range = findBlockRange(lines, nearLine);
  if (!range) return null;

  const value = marker.trim().toLowerCase();
  const inner = lines.slice(range.open + 1, range.close);
  const first = (inner[0] ?? "").trim().toLowerCase();
  if (first === value || first === "@inline" || first === "@openui") return content;

  const indent = lines[range.open].match(/^\s*/)?.[0] ?? "";
  lines.splice(range.open + 1, 0, `${indent}${value}`);
  return lines.join(eol);
}

export type ConfigPatch = Record<string, string | number | boolean | null>;

function serializeConfigValue(value: string | number | boolean): string {
  if (typeof value !== "string") return String(value);
  // Control characters must be detected here so the value is stored as JSON.
  // eslint-disable-next-line no-control-regex -- matching control characters is the point
  const hasControlCharacter = /[\u0000-\u001f]/.test(value);
  const needsJson =
    hasControlCharacter ||
    value !== value.trim() ||
    value.startsWith(JSON_MARKER);
  return needsJson ? `${JSON_MARKER}${JSON.stringify(value)}` : value;
}

export function updateConfig(content: string, lineStart: number, patch: ConfigPatch): string | null {
  const eol = content.includes("\r\n") ? "\r\n" : "\n";
  const lines = content.split(/\r?\n/);
  const start = Math.max(0, Math.min(lines.length - 1, Math.trunc(Number(lineStart) || 0)));

  if (!/^\s*```+\s*janus\s*$/i.test(lines[start])) return null;
  const close = findClosingFence(lines, start);
  if (close === -1) return null;

  const inner = lines.slice(start + 1, close);
  const firstIndex = inner.findIndex(line => line.trim() !== "");
  if (firstIndex === -1) return null;
  const firstContent = inner[firstIndex];

  let configStart: number;
  let indent: string;
  const firstTrim = firstContent.trim();
  if (detectContentMode(firstTrim) !== null) {
    let marker = -1;
    for (let index = inner.length - 1; index >= 0; index--) {
      if (inner[index].trim().toLowerCase() === "@config") {
        marker = index;
        break;
      }
    }
    if (marker === -1) throw new Error("CONFIG_UNSUPPORTED: this block needs an @config section.");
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
