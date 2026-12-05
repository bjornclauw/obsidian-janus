import { loadPrism } from "obsidian";

/** The small part of Prism's API the host bridge needs. */
export interface PrismLike {
  languages: Record<string, { alias?: string | string[] } & Record<string, unknown>>;
  highlight(code: string, grammar: unknown, language: string): string;
  util?: { encode(text: string): string };
}

/** Common language aliases that are not guaranteed to be present in Prism's catalog. */
const LANGUAGE_ALIASES: Record<string, string> = {
  js: "javascript",
  jsx: "jsx",
  ts: "typescript",
  tsx: "tsx",
  py: "python",
  rb: "ruby",
  sh: "bash",
  shell: "bash",
  zsh: "bash",
  yml: "yaml",
  md: "markdown",
  html: "markup",
  xml: "markup",
  svg: "markup"
};

let prismPromise: Promise<PrismLike> | null = null;

/** Load Obsidian's Prism once; a failed load can be retried by the next caller. */
export function loadPrismOnce(): Promise<PrismLike> {
  if (!prismPromise) {
    prismPromise = (loadPrism() as Promise<PrismLike>).catch(error => {
      prismPromise = null;
      throw error;
    });
  }
  return prismPromise;
}

function escapeCode(value: string, prism?: PrismLike): string {
  if (prism?.util?.encode) return prism.util.encode(value);
  return value.replace(/[&<>"']/g, character => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[character] ?? character);
}

function grammarFor(prism: PrismLike, language: string): unknown {
  const requested = language.trim().toLowerCase();
  if (!requested) return undefined;

  const direct = Object.prototype.hasOwnProperty.call(prism.languages, requested)
    ? prism.languages[requested]
    : undefined;
  if (direct) return direct;

  const canonical = LANGUAGE_ALIASES[requested];
  if (canonical && Object.prototype.hasOwnProperty.call(prism.languages, canonical)) {
    return prism.languages[canonical];
  }

  for (const grammar of Object.values(prism.languages)) {
    const alias = grammar?.alias;
    if (Array.isArray(alias) ? alias.includes(requested) : alias === requested) return grammar;
  }
  return undefined;
}

/** Highlight code with Prism; unknown languages stay escaped and readable. */
export function highlightCode(prism: PrismLike, code: string, language: string): string {
  const source = String(code ?? "");
  const requested = String(language ?? "").trim().toLowerCase();
  const grammar = grammarFor(prism, requested);
  if (!grammar) return escapeCode(source, prism);
  try {
    return prism.highlight(source, grammar, requested);
  } catch {
    return escapeCode(source, prism);
  }
}
