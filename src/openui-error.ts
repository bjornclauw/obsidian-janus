import { Notice, setIcon } from "obsidian";
import type { OpenUiDiagnostic } from "./openui";

const GUIDE_URL =
  "https://github.com/bjornclauw/obsidian-janus/blob/main/docs/openui-integration-guide.md";

export function formatOpenUiErrorDetails(
  diagnostics: OpenUiDiagnostic[],
  fallback = ""
): string {
  if (!diagnostics.length) {
    return fallback || "OpenUI could not render this block.";
  }

  const lines = [`OpenUI validation errors (${diagnostics.length})`, ""];
  diagnostics.forEach((diagnostic, index) => {
    const where = [diagnostic.component, diagnostic.statementId, diagnostic.path]
      .filter(Boolean)
      .join(" · ");
    lines.push(`${index + 1}. ${where ? `${where}: ` : ""}${diagnostic.message}`);
    if (diagnostic.hint) lines.push(`   Fix: ${diagnostic.hint}`);
    lines.push(`   ${diagnostic.code} (${diagnostic.source})`);
  });
  return lines.join("\n");
}

/** Read a JSON pointer as dotted paths, e.g. `/rows/0/rightVariant` → `rows[0].rightVariant`. */
export function humanPath(path?: string): string {
  if (!path) return "";
  return path
    .replace(/^\//, "")
    .split("/")
    .map(part => part.replace(/~1/g, "/").replace(/~0/g, "~"))
    .reduce((result, part) => {
      if (!result) return /^\d+$/.test(part) ? `[${part}]` : part;
      return /^\d+$/.test(part) ? `${result}[${part}]` : `${result}.${part}`;
    }, "");
}

const SIGNATURE = /\s*[-–—]\s*signature:\s*/i;

/** Quote the paths the parser writes, without touching the parser's wording. */
function readableMessage(message: string): string {
  return message
    .replace(/"\/((?:[^"\\]|\\.)*)"/g, (_match, pointer: string) => `"${humanPath(`/${pointer}`)}"`)
    .replace(/^([a-z])/, first => first.toUpperCase());
}

/**
 * Present the parser's own message. This only humanises paths and separates the
 * trailing signature; the wording always comes from lang-core/zod, never from a
 * list of per-code replacements.
 */
export function formatOpenUiProblem(
  diagnostic: OpenUiDiagnostic
): { problem: string; fix?: string } {
  const [head, ...signature] = diagnostic.message.split(SIGNATURE);
  const problem = readableMessage(head);
  const hint = diagnostic.hint?.trim();
  const signatureText = signature.join(" ").trim();
  const fix = hint && !problem.includes(hint)
    ? hint
    : signatureText
      ? `Signature: ${signatureText}`
      : undefined;
  return fix ? { problem, fix } : { problem };
}

function addLocation(parent: HTMLElement, diagnostic: OpenUiDiagnostic): void {
  const where = parent.createDiv({ cls: "janus-openui-error-where" });
  const addSeparator = () => where.createSpan({ cls: "janus-openui-error-sep", text: "·" });
  if (diagnostic.component) where.createEl("code", { text: diagnostic.component });
  if (diagnostic.component && (diagnostic.statementId || diagnostic.path)) addSeparator();
  if (diagnostic.statementId) where.createSpan({ text: diagnostic.statementId });
  if ((diagnostic.component || diagnostic.statementId) && diagnostic.path) addSeparator();
  if (diagnostic.path) where.createEl("code", { text: humanPath(diagnostic.path) });
  if (!where.hasChildNodes()) where.createSpan({ text: diagnostic.code });
}

function addErrorSummary(parent: HTMLElement, diagnostic: OpenUiDiagnostic): void {
  addLocation(parent, diagnostic);
  const { problem, fix } = formatOpenUiProblem(diagnostic);
  parent.createDiv({
    cls: "janus-openui-error-problem",
    text: problem
  });
  if (fix) {
    parent.createDiv({
      cls: "janus-openui-error-fix",
      text: fix
    });
  }
}

async function copyDetails(button: HTMLButtonElement, text: string): Promise<void> {
  if (!navigator.clipboard?.writeText) {
    new Notice("Janus: clipboard access is unavailable.");
    return;
  }
  const label = button.textContent;
  try {
    await navigator.clipboard.writeText(text);
    button.textContent = "Copied";
    window.setTimeout(() => {
      button.textContent = label;
    }, 1200);
  } catch {
    new Notice("Janus: could not copy the OpenUI error details.");
  }
}

/** Render the compact, expandable OpenUI error card in the block host. */
export function renderOpenUiError(
  host: HTMLElement,
  diagnostics: OpenUiDiagnostic[] = [],
  fallback = ""
): void {
  host.empty();

  const count = diagnostics.length;
  const card = host.createDiv({
    cls: "janus-openui-error",
    attr: { role: "alert" }
  });

  const head = card.createDiv({ cls: "janus-openui-error-head" });
  const icon = head.createDiv({ cls: "janus-openui-error-icon" });
  setIcon(icon, "alert-triangle");
  icon.setAttribute("aria-hidden", "true");

  const heading = head.createDiv({ cls: "janus-openui-error-heading" });
  heading.createDiv({
    cls: "janus-openui-error-title",
    text: "OpenUI could not render this block"
  });
  heading.createDiv({
    cls: "janus-openui-error-subtitle",
    text: count
      ? `${count} ${count === 1 ? "problem" : "problems"} in this block. Fix the first one, then reload the note.`
      : fallback || "The block could not render."
  });
  if (count) {
    head.createDiv({
      cls: "janus-openui-error-count",
      text: `${count} ${count === 1 ? "error" : "errors"}`
    });
  }

  const body = card.createDiv({ cls: "janus-openui-error-body" });
  if (diagnostics[0]) {
    if (count > 1) {
      const lead = body.createEl("ol", {
        cls: "janus-openui-error-list janus-openui-error-list-lead",
        attr: { start: "1" }
      });
      addErrorSummary(lead.createEl("li"), diagnostics[0]);
    } else {
      addErrorSummary(body, diagnostics[0]);
    }
  } else {
    body.createDiv({
      cls: "janus-openui-error-problem",
      text: fallback || "OpenUI could not render this block."
    });
  }

  if (count > 1) {
    const more = card.createEl("details", { cls: "janus-openui-error-more" });
    more.createEl("summary", {
      text: `Show the other ${count - 1} ${count === 2 ? "error" : "errors"}`
    });
    const list = more.createEl("ol", {
      cls: "janus-openui-error-list",
      attr: { start: "2" }
    });
    diagnostics.slice(1).forEach(diagnostic => {
      const item = list.createEl("li");
      addErrorSummary(item, diagnostic);
    });
  }

  if (count) {
    const raw = card.createEl("details", { cls: "janus-openui-error-raw" });
    raw.createEl("summary", { text: "Raw details" });
    raw.createDiv({
      cls: "janus-openui-error-raw-note",
      text: "Structured diagnostics for debugging or an agent."
    });
    raw.createEl("pre", { text: formatOpenUiErrorDetails(diagnostics, fallback) });
  }

  const actions = card.createDiv({ cls: "janus-openui-error-actions janus-no-print" });
  const copy = actions.createEl("button", {
    cls: "janus-openui-error-copy",
    text: "Copy details",
    attr: { type: "button" }
  });
  copy.addEventListener("click", () => {
    void copyDetails(copy, formatOpenUiErrorDetails(diagnostics, fallback));
  });

  const guide = actions.createEl("button", {
    text: "Open integration guide",
    attr: { type: "button" }
  });
  guide.addEventListener("click", () => {
    window.open(GUIDE_URL, "_blank", "noopener,noreferrer");
  });
}
