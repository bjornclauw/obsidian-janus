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

function humanPath(path?: string): string {
  if (!path) return "";
  return path
    .replace(/^\//, "")
    .split("/")
    .map(part => part.replace(/~1/g, "/").replace(/~0/g, "~"))
    .join(" → ");
}

/** User-facing problem text. The raw diagnostic stays in the details. */
export function humanProblem(diagnostic: OpenUiDiagnostic): string {
  const field = humanPath(diagnostic.path);
  const component = diagnostic.component || "This component";
  switch (diagnostic.code) {
    case "missing-required":
      return field ? `${field} is required.` : `${component} is missing a required field.`;
    case "null-required":
      return field ? `${field} cannot be empty.` : `${component} has an empty required field.`;
    case "type-mismatch":
      return field ? `${field} has the wrong type.` : `${component} has a value with the wrong type.`;
    case "excess-args":
      return `Too many arguments were passed to ${component}.`;
    case "unknown-component":
      return `${component} is not in the installed component pack.`;
    case "unknown-function":
      return `${component} is not a supported function.`;
    case "inline-reserved":
      return `${component} is a reserved name.`;
    case "query-cycle":
      return "A query refers back to itself.";
    case "no-root":
      return "The program has no root component.";
    case "parse-exception":
      return "The program could not be parsed.";
    default:
      return diagnostic.message;
  }
}

/** User-facing next step. Signature hints stay readable without the raw error. */
export function humanFix(diagnostic: OpenUiDiagnostic): string {
  if (diagnostic.hint?.startsWith("Signature: ")) {
    return `Use the official signature: ${diagnostic.hint.slice("Signature: ".length)}`;
  }
  if (diagnostic.code === "unknown-component") {
    return "Check the name or install a pack that provides it.";
  }
  return diagnostic.hint || "Fix the value at this path, then reload the note.";
}

function addLocation(parent: HTMLElement, diagnostic: OpenUiDiagnostic): void {
  const where = parent.createDiv({ cls: "janus-openui-error-where" });
  const addSeparator = () => where.createSpan({ cls: "janus-openui-error-sep", text: "·" });
  if (diagnostic.component) where.createEl("code", { text: diagnostic.component });
  if (diagnostic.component && (diagnostic.statementId || diagnostic.path)) addSeparator();
  if (diagnostic.statementId) where.createSpan({ text: diagnostic.statementId });
  if ((diagnostic.component || diagnostic.statementId) && diagnostic.path) addSeparator();
  if (diagnostic.path) where.createEl("code", { text: diagnostic.path });
  if (!where.hasChildNodes()) where.createSpan({ text: diagnostic.code });
}

function addErrorSummary(parent: HTMLElement, diagnostic: OpenUiDiagnostic): void {
  addLocation(parent, diagnostic);
  parent.createDiv({
    cls: "janus-openui-error-problem",
    text: humanProblem(diagnostic)
  });
  parent.createDiv({
    cls: "janus-openui-error-fix",
    text: humanFix(diagnostic)
  });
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
      ? `${count} schema ${count === 1 ? "error" : "errors"}. Fix the first one, then reload the note.`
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
    addErrorSummary(body, diagnostics[0]);
  } else {
    body.createDiv({
      cls: "janus-openui-error-problem",
      text: fallback || "OpenUI could not render this block."
    });
  }

  if (count > 1) {
    const more = card.createEl("details", { cls: "janus-openui-error-more" });
    more.createEl("summary", {
      text: `Show all ${count} errors`
    });
    const list = more.createEl("ol", { cls: "janus-openui-error-list" });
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
