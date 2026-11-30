import type { App } from "obsidian";
import { assetPath, readLocalAsset } from "./assets";

export interface InlineStyleStep {
  content?: string;
  src?: string;
}

export interface InlineScriptStep {
  content?: string;
  src?: string;
}

export interface ParsedInlineHtml {
  renderMarkup: string;
  saveMarkup: string;
  styles: InlineStyleStep[];
  scripts: InlineScriptStep[];
}

export function inlineSaveFiles(parsed: ParsedInlineHtml): { markup: string; css: string; js: string } {
  return {
    markup: parsed.saveMarkup,
    css: parsed.styles
      .filter(step => step.content !== undefined)
      .map(step => step.content)
      .join("\n"),
    js: parsed.scripts
      .filter(step => step.content !== undefined)
      .map(step => step.content)
      .join("\n;\n")
  };
}

function relTokens(link: Element): string[] {
  return (link.getAttribute("rel") || "").toLowerCase().split(/\s+/).filter(Boolean);
}

export function parseInlineHtml(html: string, base?: string): ParsedInlineHtml {
  const source = new DOMParser().parseFromString(html, "text/html");
  const styles: InlineStyleStep[] = [];
  const scripts: InlineScriptStep[] = [];

  source.querySelectorAll("style, script, link").forEach(node => {
    if (node.tagName.toLowerCase() === "style") {
      styles.push({ content: node.textContent ?? "" });
      return;
    }
    if (node.tagName.toLowerCase() === "link") {
      if (!relTokens(node).includes("stylesheet")) return;
      const href = node.getAttribute("href") || "";
      styles.push({ src: assetPath(href, "style", base) });
      return;
    }

    const type = (node.getAttribute("type") || "").toLowerCase();
    if (type === "module") {
      throw new Error("ASSET_MODULE_UNSUPPORTED: ES modules are not supported.");
    }
    const src = node.getAttribute("src");
    if (src) scripts.push({ src: assetPath(src, "script", base) });
    else scripts.push({ content: node.textContent ?? "" });
  });

  const renderTemplate = new DOMParser().parseFromString(html, "text/html");
  renderTemplate.querySelectorAll("style, script, link").forEach(node => node.remove());

  const saveTemplate = new DOMParser().parseFromString(html, "text/html");
  saveTemplate.querySelectorAll("style").forEach(node => node.remove());
  saveTemplate.querySelectorAll("script").forEach(node => {
    if (!node.getAttribute("src")) node.remove();
  });
  saveTemplate.querySelectorAll("link").forEach(node => {
    if (!relTokens(node).includes("stylesheet")) node.remove();
  });

  const saveParts: string[] = [];
  const headAssets = saveTemplate.head
    ? Array.from(saveTemplate.head.querySelectorAll("script[src], link"))
    : [];
  if (headAssets.length) {
    saveParts.push(headAssets.map(node => node.outerHTML).join("\n"));
  }
  if (saveTemplate.body && saveTemplate.body.innerHTML) {
    saveParts.push(saveTemplate.body.innerHTML);
  }

  return {
    renderMarkup: renderTemplate.body ? renderTemplate.body.innerHTML : "",
    saveMarkup: saveParts.join("\n"),
    styles,
    scripts
  };
}

async function resolveAssetSteps(
  app: App,
  markup: string,
  styles: InlineStyleStep[],
  scripts: InlineScriptStep[],
  allowLocalAssets: boolean
): Promise<{ markup: string; css: string; js: string }> {
  const hasLocal = styles.some(step => step.src) || scripts.some(step => step.src);
  if (hasLocal && !allowLocalAssets) {
    throw new Error("ASSET_DISABLED: local assets are disabled in settings.");
  }

  const css: string[] = [];
  for (const step of styles) {
    if (step.content !== undefined) css.push(step.content);
    else if (step.src) css.push((await readLocalAsset(app, step.src, "style")).content);
  }

  const js: string[] = [];
  for (const step of scripts) {
    if (step.content !== undefined) js.push(step.content);
    else if (step.src) js.push((await readLocalAsset(app, step.src, "script")).content);
  }

  return {
    markup,
    css: css.join("\n"),
    js: js.join("\n;\n")
  };
}

export async function resolveInlineAssets(
  app: App,
  parsed: ParsedInlineHtml,
  allowLocalAssets: boolean
): Promise<{ markup: string; css: string; js: string }> {
  return resolveAssetSteps(app, parsed.renderMarkup, parsed.styles, parsed.scripts, allowLocalAssets);
}

export async function resolveWidgetAssets(
  app: App,
  parsed: ParsedInlineHtml,
  allowLocalAssets: boolean
): Promise<{ markup: string; css: string; js: string }> {
  return resolveAssetSteps(
    app,
    parsed.renderMarkup,
    parsed.styles.filter(step => step.src !== undefined),
    parsed.scripts.filter(step => step.src !== undefined),
    allowLocalAssets
  );
}

/** Linked local assets only: inline style and script content is not counted. */
export function collectAssetPaths(parsed: ParsedInlineHtml): string[] {
  const paths: string[] = [];
  for (const step of [...parsed.styles, ...parsed.scripts]) {
    if (step.src && !paths.includes(step.src)) paths.push(step.src);
  }
  return paths;
}
