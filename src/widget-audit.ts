import { Parser } from "acorn";
import * as walk from "acorn-walk";

/**
 * Static scan of a named widget's code. It lists what the code appears to do so the
 * user can allow or decline the widget. It is a heuristic read of the source, not a
 * sandbox: code that builds calls at runtime is flagged, but cannot be fully checked.
 */

export type AuditLevel = "high" | "warn" | "info";

export interface AuditFinding {
  level: AuditLevel;
  message: string;
  file: string;
  line?: number;
}

export interface AuditFile {
  name: string;
  text: string;
}

export interface WidgetAudit {
  capabilities: string[];
  hosts: string[];
  findings: AuditFinding[];
  /** "high" when any finding is high or the widget deletes, runs a shell or reaches the filesystem. */
  risk: "low" | "review" | "high";
}

export const CAPABILITY_LABELS: Record<string, string> = {
  vaultRead: "Reads notes and files in your vault",
  vaultWrite: "Creates or changes notes and files",
  vaultDelete: "Deletes notes or files",
  vaultMove: "Moves or renames notes or files",
  frontmatterWrite: "Changes note properties",
  blockConfig: "Rewrites its own block settings in the note",
  navigation: "Opens notes",
  network: "Connects to the internet",
  externalNavigation: "Opens web pages",
  storage: "Stores data in the browser",
  clipboard: "Uses the clipboard",
  downloads: "Downloads files",
  geolocation: "Reads your location",
  media: "Uses the camera or microphone",
  devices: "Talks to hardware devices",
  credentials: "Uses stored credentials",
  workers: "Runs background workers",
  notifications: "Shows notifications",
  peerToPeer: "Opens peer-to-peer connections",
  hostAccess: "Reaches Obsidian or the system directly, past the Janus API",
  filesystem: "Reads or deletes files outside Janus rules (computer filesystem)",
  shell: "Runs system commands"
};

const SEVERE = new Set(["vaultDelete", "filesystem", "shell"]);

const LOOP_TYPES = new Set([
  "ForStatement", "ForInStatement", "ForOfStatement", "WhileStatement", "DoWhileStatement"
]);
const ITERATION_METHODS = new Set(["map", "forEach", "filter", "reduce", "some", "every", "flatMap"]);
const DESTRUCTIVE = new Set(["delete", "trash", "remove", "rmdir", "unlink", "rm", "rmdirSync", "unlinkSync", "rmSync"]);
const MOVE = new Set(["move", "rename", "renameSync", "moveSync"]);
const FILE_ROOTS = /^(?:janus\.vault|app\.vault|app\.fileManager|this\.app\.(?:vault|fileManager)|vault|adapter|fs)(?:\.|$)/;
const FS_RECEIVERS = /^(?:fs|adapter|vault\.adapter|app\.vault\.adapter)(?:\.|$)/;
const HIGH_RISK_MODULES = new Set(["child_process", "fs", "fs/promises", "os", "process", "electron"]);
const VAULT_READ = new Set(["listNotes", "listFiles", "read", "readMany", "readJSON", "stat", "exists", "getResourcePath"]);
const VAULT_WRITE = new Set(["create", "write", "append", "prepend", "writeJSON", "createFolder", "process"]);
const NETWORK_CALLS = new Set(["fetch", "window.fetch", "XMLHttpRequest", "WebSocket", "navigator.sendBeacon"]);
const OBSIDIAN_APP = new Set([
  "vault", "workspace", "metadataCache", "fileManager", "plugins", "commands",
  "keymap", "setting", "appId", "loadLocalStorage", "saveLocalStorage", "customCss"
]);
const IGNORED_HOSTS = new Set(["www.w3.org"]);

const OPENUI_READ_TOOLS = new Set([
  "vault_notes", "vault_files", "vault_read", "vault_read_many", "vault_read_json", "vault_stat",
  "vault_exists", "vault_frontmatter", "vault_tags", "vault_aliases", "vault_headings",
  "vault_links", "vault_backlinks", "vault_today"
]);
const OPENUI_WRITE_TOOLS = new Set([
  "vault_create", "vault_write", "vault_append", "vault_prepend", "vault_replace",
  "vault_toggle_task", "vault_insert_under_heading", "vault_write_json", "vault_create_folder"
]);

interface AstNode {
  type: string;
  loc?: { start: { line: number } };
  [key: string]: unknown;
}

const text = (node: AstNode | null): string => {
  const value = node?.value;
  return typeof value === "string" || typeof value === "number" ? String(value) : "";
};

const asNode = (value: unknown): AstNode | null =>
  typeof value === "object" && value !== null && "type" in value ? (value as AstNode) : null;

function propertyName(node: AstNode | null): string {
  if (!node) return "";
  if (node.type === "Identifier" || node.type === "PrivateIdentifier") return String(node.name);
  if (node.type === "Literal") return String(node.value);
  return "";
}

function memberPath(node: AstNode | null): string {
  if (!node) return "";
  if (node.type === "Identifier") return String(node.name);
  if (node.type === "ThisExpression") return "this";
  if (node.type === "MemberExpression") {
    const left = memberPath(asNode(node.object));
    const right = propertyName(asNode(node.property));
    return left ? `${left}.${right}` : right;
  }
  return "";
}

function hostOf(value: unknown): string | null {
  if (typeof value !== "string" || !/^https?:\/\//i.test(value)) return null;
  try {
    return new URL(value).hostname;
  } catch {
    return null;
  }
}

function urlsIn(node: AstNode | null): string[] {
  if (!node) return [];
  if (node.type === "Literal" && typeof node.value === "string") return [node.value];
  if (node.type === "TemplateLiteral") {
    const quasis = node.quasis as Array<{ value: { cooked?: string; raw: string } }>;
    return quasis.map(quasi => quasi.value.cooked ?? quasi.value.raw);
  }
  if (node.type === "BinaryExpression" && node.operator === "+") {
    return [...urlsIn(asNode(node.left)), ...urlsIn(asNode(node.right))];
  }
  return [];
}

function requiredModule(node: AstNode): string | null {
  const callee = asNode(node.callee);
  const object = asNode(callee?.object);
  if (object?.type !== "CallExpression" || memberPath(asNode(object.callee)) !== "require") return null;
  const first = asNode((object.arguments as unknown[])[0]);
  return text(first);
}

function insideLoop(ancestors: AstNode[]): boolean {
  return ancestors.some(node => LOOP_TYPES.has(node.type)
    || (node.type === "CallExpression"
      && ITERATION_METHODS.has(propertyName(asNode(asNode(node.callee)?.property)))));
}

class Collector {
  readonly capabilities = new Set<string>();
  readonly hosts = new Set<string>();
  readonly findings: AuditFinding[] = [];

  mark(flag: string): void {
    this.capabilities.add(flag);
  }

  host(value: unknown): void {
    const host = hostOf(value);
    if (host && !IGNORED_HOSTS.has(host)) {
      this.capabilities.add("network");
      this.hosts.add(host);
    }
  }

  add(level: AuditLevel, message: string, file: string, line?: number): void {
    this.findings.push({ level, message, file, line });
  }
}

function scanScript(source: string, file: string, out: Collector): void {
  let ast: ReturnType<typeof Parser.parse>;
  try {
    ast = Parser.parse(source, {
      ecmaVersion: "latest",
      sourceType: "script",
      locations: true,
      allowReturnOutsideFunction: true,
      allowAwaitOutsideFunction: true
    });
  } catch (error) {
    out.add("high", `The script could not be read (${error instanceof Error ? error.message : "parse error"}), so it cannot be checked.`, file);
    return;
  }

  const aliases = new Map<string, string>();
  const resolve = (value: string): string => {
    const [head = "", ...rest] = value.split(".");
    const base = aliases.get(head);
    return base ? [base, ...rest].join(".") : value;
  };
  let deletes = 0;
  let deleteInLoop = false;
  let moves = 0;
  let moveInLoop = false;

  walk.fullAncestor(ast, (rawNode: unknown, _state: unknown, rawAncestors: unknown) => {
    const node = rawNode as AstNode;
    const ancestors = rawAncestors as AstNode[];
    const line = node.loc?.start.line;

    if (node.type === "Literal" && typeof node.value === "string") out.host(node.value);
    if (node.type === "TemplateElement") {
      const value = node.value as { cooked?: string; raw: string };
      out.host(value.cooked ?? value.raw);
    }

    if (node.type === "VariableDeclarator") {
      const id = asNode(node.id);
      const init = asNode(node.init);
      if (id?.type === "Identifier" && init && (init.type === "MemberExpression" || init.type === "Identifier")) {
        const value = resolve(memberPath(init));
        if (/^(?:janus|app)\./.test(value)) aliases.set(String(id.name), value);
      }
      return;
    }

    if (node.type === "MemberExpression" && node.computed
      && asNode(node.property)?.type !== "Literal"
      && /^(?:janus|app)(?:\.|$)/.test(resolve(memberPath(asNode(node.object))))) {
      out.add("high", "Chooses an API method at runtime, so its calls cannot be checked.", file, line);
    }

    if (node.type === "ImportDeclaration" || node.type === "ImportExpression") {
      out.add("high", "Uses an ES module import, which widget scripts do not support.", file, line);
      return;
    }

    if (node.type === "NewExpression") {
      const name = resolve(memberPath(asNode(node.callee)));
      const first = asNode((node.arguments as unknown[])[0]);
      if (name === "Function") {
        out.add("high", "Builds code at runtime with new Function.", file, line);
        return;
      }
      if (/(?:^|\.)(?:XMLHttpRequest|WebSocket|EventSource)$/.test(name)) {
        out.mark("network");
        urlsIn(first).forEach(url => out.host(url));
      }
      if (name === "RTCPeerConnection") out.mark("peerToPeer");
      if (name === "Worker" || name === "SharedWorker") out.mark("workers");
      if (name === "Notification") out.mark("notifications");
      if ((name === "Image" || name === "Audio")) urlsIn(first).forEach(url => out.host(url));
      return;
    }

    if (node.type === "AssignmentExpression") {
      const target = resolve(memberPath(asNode(node.left)));
      const right = asNode(node.right);
      if (target.endsWith(".innerHTML") || target.endsWith(".outerHTML")) {
        out.add("warn", `Writes HTML with ${target.split(".").pop()}.`, file, line);
      }
      if (/^(?:window\.)?location(?:\.href)?$/.test(target)) out.mark("externalNavigation");
      if (target === "document.cookie") out.mark("storage");
      if ((target.endsWith(".src") || target.endsWith(".href")) && right?.type === "Literal") out.host(right.value);
      if (target.endsWith(".download")) out.mark("downloads");
      return;
    }

    if (node.type !== "CallExpression") return;
    const calleeNode = asNode(node.callee);
    const callee = resolve(memberPath(calleeNode));
    const property = propertyName(asNode(calleeNode?.property));
    const receiver = callee.split(".").slice(0, -1).join(".");
    const args = node.arguments as unknown[];
    const first = asNode(args[0]);

    if (callee === "require" || callee === "window.require" || callee === "process.mainModule.require") {
      const moduleName = (text(first) || "unknown");
      out.add(HIGH_RISK_MODULES.has(moduleName) ? "high" : "warn", `Loads the "${moduleName}" module, which bypasses the Janus API.`, file, line);
      out.mark("hostAccess");
      if (moduleName === "fs" || moduleName === "fs/promises") out.mark("filesystem");
      if (moduleName === "child_process") out.mark("shell");
      return;
    }

    if (property === "eval" || callee === "eval") {
      out.add("high", "Runs code at runtime with eval.", file, line);
      return;
    }

    if (callee === "process.exit" || callee === "process.kill") {
      out.add("high", `Calls ${callee}, which controls the host process.`, file, line);
      out.mark("shell");
      return;
    }
    if (callee.startsWith("process.")) out.mark("hostAccess");

    if (callee.startsWith("app.") && OBSIDIAN_APP.has(callee.split(".")[1] ?? "")) {
      out.add("warn", "Uses Obsidian's app object directly instead of the Janus API.", file, line);
      out.mark("hostAccess");
    }

    if (callee.startsWith("janus.vault.")) {
      const method = callee.split(".")[2] ?? "";
      if (VAULT_READ.has(method)) out.mark("vaultRead");
      if (VAULT_WRITE.has(method)) out.mark("vaultWrite");
      if (method === "move") out.mark("vaultMove");
      if (DESTRUCTIVE.has(method)) out.mark("vaultDelete");
    }
    if (callee === "janus.frontmatter.get" || callee.startsWith("janus.metadata.")) out.mark("vaultRead");
    if (callee === "janus.frontmatter.update") out.mark("frontmatterWrite");
    if (callee === "janus.block.setConfig") out.mark("blockConfig");
    if (callee === "janus.navigation.open") out.mark("navigation");

    if (callee.startsWith("navigator.geolocation")) out.mark("geolocation");
    if (callee.startsWith("navigator.clipboard")) out.mark("clipboard");
    if (callee.startsWith("navigator.mediaDevices") || callee === "getUserMedia" || callee === "getDisplayMedia") out.mark("media");
    if (/^navigator\.(?:bluetooth|usb|serial|hid|nfc)/.test(callee)) out.mark("devices");
    if (callee.startsWith("navigator.credentials")) out.mark("credentials");
    if (callee === "showOpenFilePicker" || callee === "showSaveFilePicker" || callee === "showDirectoryPicker") out.mark("filesystem");
    if (/^(?:localStorage|sessionStorage|indexedDB|caches)\./.test(callee)) out.mark("storage");
    if (callee === "window.open" || callee === "navigator.share" || callee === "location.assign" || callee === "location.replace") {
      out.mark("externalNavigation");
    }
    if (callee.endsWith(".setAttribute") && ["src", "href"].includes(text(first))) {
      out.host(asNode(args[1])?.value);
    }
    if (callee === "document.execCommand" && ["copy", "cut"].includes(text(first))) out.mark("clipboard");
    if (callee === "navigator.serviceWorker.register") out.mark("workers");
    if (callee === "Notification.requestPermission") out.mark("notifications");

    const fileCall = FILE_ROOTS.test(callee) || /^fs(?:\/promises)?$/.test(requiredModule(node) ?? "");
    const loop = insideLoop(ancestors);
    if (DESTRUCTIVE.has(property) && fileCall) {
      deletes += 1;
      deleteInLoop ||= loop;
      out.add(loop ? "high" : "warn", `Calls ${callee || "a delete method"}, which removes data${loop ? " inside a loop" : ""}.`, file, line);
      out.mark(FS_RECEIVERS.test(receiver) || requiredModule(node) ? "filesystem" : "vaultDelete");
    }
    if (MOVE.has(property) && fileCall) {
      moves += 1;
      moveInLoop ||= loop;
      out.add(loop ? "high" : "warn", `Calls ${callee || "a move method"}, which moves or renames data${loop ? " inside a loop" : ""}.`, file, line);
      out.mark(FS_RECEIVERS.test(receiver) || requiredModule(node) ? "filesystem" : "vaultMove");
    }

    if (property === "insertAdjacentHTML") out.add("warn", "Writes HTML with insertAdjacentHTML.", file, line);
    if (callee === "document.write") out.add("warn", "Uses document.write.", file, line);
    if (callee === "setTimeout" && typeof first?.value === "string") out.add("warn", "Runs a string as code with setTimeout.", file, line);

    if (NETWORK_CALLS.has(callee) || /(?:^|\.)fetch$/.test(callee)) {
      out.mark("network");
      const urls = urlsIn(first);
      if (urls.some(url => hostOf(url))) urls.forEach(url => out.host(url));
      else out.add("info", `${callee} uses an address built at runtime; the host is unknown.`, file, line);
    }
  });

  if (deleteInLoop) out.add("high", "Deletes in a loop, which can remove many files at once.", file);
  else if (deletes > 1) out.add("high", `Makes ${deletes} delete calls; check for bulk removal.`, file);
  if (moveInLoop) out.add("high", "Moves or renames in a loop, which can affect many files at once.", file);
  else if (moves > 1) out.add("warn", `Makes ${moves} move or rename calls.`, file);
}

function scanHtml(source: string, file: string, out: Collector): void {
  if (/\son[a-z]+\s*=/i.test(source)) out.add("warn", "Has inline event handlers.", file);
  if (/javascript\s*:/i.test(source)) out.add("high", "Has a javascript: link.", file);
  if (/<iframe\b/i.test(source)) out.add("warn", "Embeds a frame.", file);
  if (/<(?:webview|object|embed)\b/i.test(source)) {
    out.add("high", "Embeds a browser or plugin element.", file);
    out.mark("hostAccess");
  }
  if (/<a\b[^>]*\bdownload\b/i.test(source)) out.mark("downloads");
  for (const match of source.matchAll(/\b(?:src|poster|data)\s*=\s*["'](https?:\/\/[^"']+)["']/gi)) out.host(match[1]);
  if (/http-equiv\s*=\s*["']?refresh/i.test(source)) out.add("warn", "Can redirect the note with a meta refresh.", file);
}

function scanCss(source: string, file: string, out: Collector): void {
  for (const match of source.matchAll(/url\(\s*["']?(https?:\/\/[^"')]+)/gi)) out.host(match[1]);
  if (/url\(\s*["']?https?:/i.test(source)) out.add("high", "Loads remote CSS resources.", file);
  if (/@import\b/i.test(source)) out.add("high", "Uses CSS @import.", file);
}

function scanOpenUi(source: string, file: string, out: Collector): void {
  const lineOf = (index: number): number => source.slice(0, index).split("\n").length;
  for (const match of source.matchAll(/\b(?:Query|Mutation)\(\s*["']([A-Za-z0-9_]+)["']([^\n]*)/g)) {
    const tool = match[1] ?? "";
    const rest = match[2] ?? "";
    if (OPENUI_READ_TOOLS.has(tool)) out.mark("vaultRead");
    else if (OPENUI_WRITE_TOOLS.has(tool)) out.mark("vaultWrite");
    else if (tool === "vault_update_frontmatter") out.mark("frontmatterWrite");
    else if (tool === "vault_move") out.mark("vaultMove");
    else if (tool === "vault_delete") out.mark("vaultDelete");
    else if (tool === "vault_open") out.mark("navigation");
    else if (tool === "block_set_config") out.mark("blockConfig");
    else if (tool === "http_request") {
      out.mark("network");
      const url = /https?:\/\/[^"'\s,}]+/i.exec(rest)?.[0];
      if (url && hostOf(url)) out.host(url);
      else out.add("warn", "http_request uses a host that is not a literal URL.", file, lineOf(match.index ?? 0));
    } else {
      out.add("warn", `Calls the unknown tool "${tool}".`, file, lineOf(match.index ?? 0));
    }
  }
  if (/@OpenUrl\(/.test(source)) out.mark("externalNavigation");
  for (const match of source.matchAll(/["'](https?:\/\/[^"'\s]+)["']/g)) out.host(match[1]);
}

export function auditWidget(files: AuditFile[]): WidgetAudit {
  const out = new Collector();
  for (const { name, text } of files) {
    if (name.endsWith(".js")) scanScript(text, name, out);
    else if (name.endsWith(".css")) scanCss(text, name, out);
    else if (name.endsWith(".html")) scanHtml(text, name, out);
    else if (name.endsWith(".openui")) scanOpenUi(text, name, out);
  }
  const capabilities = [...out.capabilities].sort();
  const high = out.findings.some(f => f.level === "high") || capabilities.some(flag => SEVERE.has(flag));
  const review = out.findings.some(f => f.level === "warn") || capabilities.some(flag => flag !== "vaultRead");
  return {
    capabilities,
    hosts: [...out.hosts].sort(),
    findings: out.findings,
    risk: high ? "high" : review ? "review" : "low"
  };
}

/** Fingerprint of the runtime files; a changed widget has to be approved again. */
export async function widgetFingerprint(files: AuditFile[]): Promise<string> {
  const sorted = [...files].sort((a, b) => a.name.localeCompare(b.name));
  const data = new TextEncoder().encode(sorted.map(file => `${file.name}\n${file.text}`).join("\u0000"));
  if (globalThis.crypto?.subtle) {
    const digest = await globalThis.crypto.subtle.digest("SHA-256", data);
    return [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, "0")).join("");
  }
  // Insecure contexts have no SubtleCrypto; a 53-bit hash still detects edits.
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (const byte of data) {
    h1 = Math.imul(h1 ^ byte, 2654435761);
    h2 = Math.imul(h2 ^ byte, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return `f${(h2 >>> 0).toString(16)}${(h1 >>> 0).toString(16)}`;
}
