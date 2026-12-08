import { getIcon, MarkdownRenderer, normalizePath } from "obsidian";
import type { App, Component } from "obsidian";
import { safePath } from "./core";
import { iconLookupNames } from "./icons";
import type { OpenUiHostBridges } from "./openui-runtime";
import { text } from "./text";

export interface OpenUiHostOptions {
  app: App;
  sourcePath: string;
  component: Component;
  icon?: (name: string, category?: string) => string;
  openExternal?: (url: string) => boolean | void | Promise<boolean | void>;
  highlight?: (code: string, language: string) => string;
  renderMarkdown?: (
    app: App,
    markdown: string,
    el: HTMLElement,
    sourcePath: string,
    component: Component
  ) => Promise<void>;
}

/** Host-side styles for Markdown rendered inside the OpenUI shadow. */
export const OPENUI_MARKDOWN_CSS = `
:where(.janus-openui-markdown) h1,
:where(.janus-openui-markdown) h2,
:where(.janus-openui-markdown) h3,
:where(.janus-openui-markdown) h4 {
  margin: .8em 0 .35em;
  line-height: 1.25;
}
:where(.janus-openui-markdown) h1 { font-size: 1.45em; }
:where(.janus-openui-markdown) h2 { font-size: 1.25em; }
:where(.janus-openui-markdown) h3 { font-size: 1.1em; }
:where(.janus-openui-markdown) ul,
:where(.janus-openui-markdown) ol {
  margin: .4em 0;
  padding-left: 1.4em;
}
:where(.janus-openui-markdown) li { margin: .15em 0; }
:where(.janus-openui-markdown) blockquote {
  margin: .5em 0;
  padding-left: .8em;
  border-left: 2px solid var(--background-modifier-border);
  color: var(--text-muted);
}
:where(.janus-openui-markdown) a { color: var(--text-accent); }
:where(.janus-openui-markdown) a.is-unresolved { color: var(--text-faint); }
:where(.janus-openui-markdown) code {
  padding: .1em .25em;
  border-radius: var(--radius-s, 4px);
  background: var(--background-primary-alt);
  font-family: var(--font-monospace);
  font-size: .9em;
}
:where(.janus-openui-markdown) pre {
  margin: .5em 0;
  padding: .6em .75em;
  overflow-x: auto;
  border-radius: var(--radius-s, 4px);
  background: var(--background-primary-alt);
}
:where(.janus-openui-markdown) pre code {
  padding: 0;
  background: none;
}
:where(.janus-openui-markdown) table {
  width: 100%;
  border-collapse: collapse;
}
:where(.janus-openui-markdown) th,
:where(.janus-openui-markdown) td {
  padding: .25em .5em;
  border: 1px solid var(--background-modifier-border);
  text-align: left;
}
:where(.janus-openui-markdown) > :first-child { margin-top: 0; }
:where(.janus-openui-markdown) > :last-child { margin-bottom: 0; }
:where(.janus-openui-inline-markdown) a { color: var(--text-accent); }
:where(.janus-openui-inline-markdown) a.is-unresolved { color: var(--text-faint); }
:where(.janus-openui-inline-markdown) code {
  padding: .05em .2em;
  border-radius: var(--radius-s, 4px);
  background: var(--background-primary-alt);
  font-family: var(--font-monospace);
  font-size: .92em;
}
/* Prism tokens, mirroring Obsidian's app CSS inside the shadow root. */
.token.important,
.token.bold { font-weight: bold; }
.token.italic { font-style: italic; }
.token.entity { cursor: help; }
.token.comment,
.token.prolog,
.token.doctype,
.token.cdata { color: var(--code-comment); }
.token.namespace { opacity: .7; }
.token.tag,
.token.constant,
.token.symbol,
.token.deleted { color: var(--code-tag); }
.token.punctuation { color: var(--code-punctuation); }
.token.boolean,
.token.number { color: var(--code-value); }
.token.selector,
.token.attr-name,
.token.string,
.token.char,
.token.inserted { color: var(--code-string); }
.token.operator { color: var(--code-operator); }
.token.entity,
.token.parameter,
.token.property,
.token.url,
.language-css .token.string,
.style .token.string,
.token.variable { color: var(--code-property); }
.token.atrule,
.token.attr-value,
.token.builtin,
.token.function,
.token.class-name,
.token.property-access { color: var(--code-function); }
.token.keyword { color: var(--code-keyword); }
.token.regex,
.token.important { color: var(--code-important); }
`;

function escapeHtml(value: unknown): string {
  return text(value).replace(/[&<>"']/g, character => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[character] ?? character);
}

function fallbackHtml(text: string): string {
  return String(text ?? "")
    .split(/\r?\n\r?\n/)
    .map(paragraph => `<p>${paragraph.split(/\r?\n/).map(escapeHtml).join("<br>")}</p>`)
    .join("");
}

function fallbackInlineHtml(text: string): string {
  return escapeHtml(String(text ?? "").replace(/\r?\n/g, " "));
}

/** Flatten block wrappers so a rendered Markdown string stays inline. */
function flattenInline(target: HTMLElement): void {
  const blocks = Array.from(target.querySelectorAll<HTMLElement>(
    "p,h1,h2,h3,h4,h5,h6,ul,ol,li,blockquote,pre,div,table,thead,tbody,tr,td,th"
  ));
  for (let index = blocks.length - 1; index >= 0; index -= 1) {
    const block = blocks[index];
    if (!block.parentNode) continue;
    if (/^(P|H[1-6]|LI|BLOCKQUOTE|PRE)$/.test(block.tagName) && block.nextSibling) {
      block.after(block.ownerDocument.createTextNode(" "));
    }
    block.replaceWith(...Array.from(block.childNodes));
  }
}

function isExternalPath(src: string): boolean {
  return /^[a-z][a-z0-9+.-]*:/i.test(src) || src.startsWith("//");
}

/** Remote images are fine in <img>; schemes that reach scripts or local files are not. */
function isAllowedRemoteImage(src: string): boolean {
  return /^https?:\/\//i.test(src) || /^data:image\//i.test(src);
}

/** Fence languages that only ever display code; every other fence is shown as plain text. */
const DISPLAY_FENCE_LANGUAGES = new Set([
  "", "text", "txt", "plain", "plaintext", "md", "markdown", "json", "yaml", "yml", "toml", "ini", "xml",
  "html", "css", "scss", "js", "javascript", "jsx", "ts", "typescript", "tsx", "bash", "sh", "shell",
  "zsh", "powershell", "python", "py", "ruby", "rb", "php", "java", "kotlin", "swift", "c", "cpp", "csharp",
  "cs", "go", "rust", "rs", "sql", "diff", "csv", "tsv", "graphql", "lua", "r", "perl", "scala", "dart"
]);

/**
 * Markdown inside an OpenUI document may come from a model or from vault data. Obsidian
 * hands every fenced block to whichever plugin registered that language (janus,
 * dataviewjs, js-engine, ...), so a fence in this text could run code that the OpenUI
 * block itself never asked for. Fences outside a display-only allowlist are re-labelled
 * "text" so they render as inert code.
 */
export function neutralizeCodeFences(text: string): string {
  const lines = text.split("\n");
  let open: { char: string; length: number } | null = null;
  for (let index = 0; index < lines.length; index += 1) {
    const match = /^( {0,3})(`{3,}|~{3,})(.*)$/.exec(lines[index]);
    if (!match) continue;
    const [, indent, fence, rest] = match;
    if (open) {
      if (fence[0] === open.char && fence.length >= open.length && rest.trim() === "") open = null;
      continue;
    }
    // A backtick fence cannot have backticks in its info string; that is inline code.
    if (fence[0] === "`" && rest.includes("`")) continue;
    open = { char: fence[0], length: fence.length };
    const info = rest.trim();
    const language = info.split(/[\s{]/)[0].toLowerCase();
    if (!DISPLAY_FENCE_LANGUAGES.has(language)) lines[index] = `${indent}${fence}text`;
  }
  return lines.join("\n");
}

interface PendingMarkdown {
  text: string;
  inline: boolean;
}

/** Build the Obsidian-backed host bridges passed to `ctx.openui`. */
export function createOpenUiHost(options: OpenUiHostOptions): OpenUiHostBridges {
  const pending = new Map<string, PendingMarkdown>();
  let nextId = 0;

  const markdown = {
    render(text: string): string {
      const value = String(text ?? "");
      const id = `janus-md-${++nextId}`;
      pending.set(id, { text: value, inline: false });
      return `<div class="janus-openui-markdown janus-openui-markdown-host" data-janus-markdown="${id}">${fallbackHtml(value)}</div>`;
    },
    renderInline(text: string): string {
      const value = String(text ?? "");
      const id = `janus-md-inline-${++nextId}`;
      pending.set(id, { text: value, inline: true });
      return `<span class="janus-openui-inline-markdown" data-janus-markdown-inline="${id}">${fallbackInlineHtml(value)}</span>`;
    },
    discard(markup: string): void {
      for (const match of String(markup).matchAll(/data-janus-markdown(?:-inline)?="([^"]+)"/g)) {
        pending.delete(match[1]);
      }
    },
    async hydrate(root: HTMLElement): Promise<void> {
      const placeholders = Array.from(root.querySelectorAll<HTMLElement>(
        "[data-janus-markdown], [data-janus-markdown-inline]"
      ));
      for (const element of placeholders) {
        const inline = element.hasAttribute("data-janus-markdown-inline");
        const attribute = inline ? "data-janus-markdown-inline" : "data-janus-markdown";
        const id = element.getAttribute(attribute);
        if (!id) continue;
        const entry = pending.get(id);
        pending.delete(id);
        if (!entry) continue;
        const documentRef = element.ownerDocument
          ?? (typeof document !== "undefined" ? document : null);
        const target = documentRef ? documentRef.createElement("div") : element;
        if (target === element) element.replaceChildren();
        try {
          const render = options.renderMarkdown
            ?? ((app, markdown, el, path, component) => MarkdownRenderer.render(app, markdown, el, path, component));
          await render(options.app, neutralizeCodeFences(entry.text), target, options.sourcePath, options.component);
          if (entry.inline) {
            if (target !== element) {
              flattenInline(target);
              element.replaceChildren(...Array.from(target.childNodes));
            } else {
              flattenInline(element);
            }
            element.removeAttribute(attribute);
          } else {
            if (target !== element) element.replaceChildren(...Array.from(target.childNodes));
            element.removeAttribute(attribute);
          }
        } catch (error) {
          // eslint-disable-next-line no-unsanitized/property -- fallback markup is built from escaped text only
          element.innerHTML = entry.inline ? fallbackInlineHtml(entry.text) : fallbackHtml(entry.text);
          element.removeAttribute(attribute);
          console.error("Janus OpenUI markdown bridge:", error);
        }
      }
    }
  };

  return {
    markdown,
    icon: (name, category) => {
      if (options.icon) return options.icon(name, category);
      for (const candidate of iconLookupNames(name, category)) {
        const icon = getIcon(candidate);
        if (icon) return icon.outerHTML;
      }
      return "";
    },
    highlight: options.highlight,
    resolveAsset: src => {
      if (!src) return src;
      if (isExternalPath(src)) return isAllowedRemoteImage(src) ? src : "";
      try {
        const file = options.app.metadataCache?.getFirstLinkpathDest?.(src, options.sourcePath);
        if (file) return options.app.vault.getResourcePath(file);
        // Same path rules as every other vault path: no "..", no hidden folders.
        return options.app.vault.adapter.getResourcePath(normalizePath(safePath(src)));
      } catch {
        return "";
      }
    },
    handleContentClick: event => {
      const target = event.target as Element | null;
      if (!target || typeof target.closest !== "function") return false;
      const link = target.closest<HTMLAnchorElement>("a.internal-link");
      const href = link?.getAttribute("data-href") || link?.getAttribute("href");
      if (link && href) {
        event.preventDefault();
        event.stopPropagation();
        void options.app.workspace.openLinkText(href, options.sourcePath, false).catch(error => {
          console.error("Janus OpenUI internal link:", error);
        });
        return true;
      }
      const external = target.closest<HTMLAnchorElement>("a.external-link, a[href^='http://'], a[href^='https://']");
      const externalHref = external?.getAttribute("href");
      if (external && externalHref && options.openExternal) {
        event.preventDefault();
        event.stopPropagation();
        void Promise.resolve(options.openExternal?.(externalHref)).catch(error => {
          console.error("Janus OpenUI external link:", error);
        });
        return true;
      }
      return false;
    }
  };
}
