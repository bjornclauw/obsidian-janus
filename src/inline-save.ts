import { MarkdownView, Notice } from "obsidian";
import type { App, MarkdownPostProcessorContext } from "obsidian";
import { DEFAULT_VAULT_ROOT, errorMessage, isFile, vaultPaths } from "./core";
import { inlineSaveFiles, parseInlineHtml } from "./inline";
import { findSavableBlockAtLine, replaceBlock, widgetBlockSource } from "./janus-block";
import { saveInlineWidget, saveOpenUiWidget, slugifyWidgetId, uniqueWidgetId } from "./save-widget";
import type { InlineWidgetMeta } from "./save-widget";
import { SaveWidgetModal } from "./save-widget-modal";
import type { WidgetConfig } from "./types";

export class InlineSaveController {
  constructor(
    private readonly app: App,
    private readonly getWidgetsRoot: () => string = () => vaultPaths(DEFAULT_VAULT_ROOT).widgets
  ) {}

  saveWidget(
    ctx: MarkdownPostProcessorContext,
    el: HTMLElement,
    content: string,
    config: WidgetConfig,
    mode: "inline" | "openui" = "inline"
  ): void {
    const info = ctx.getSectionInfo(el);
    const replace = info
      ? (id: string) => this.replaceBlockAt(ctx.sourcePath, info.lineStart, id, config)
      : undefined;
    void this.open(content, ctx.sourcePath, replace, mode);
  }

  async saveFromCommand(): Promise<void> {
    const view = this.app.workspace.getActiveViewOfType(MarkdownView);
    const file = view?.file;
    if (!view || !file) {
      new Notice("Janus: open a note with an inline or OpenUI block.");
      return;
    }

    const found = findSavableBlockAtLine(view.editor.getValue(), view.editor.getCursor().line);
    if (!found) {
      new Notice("Janus: place the cursor in an inline or OpenUI janus block.");
      return;
    }

    await this.open(
      found.content,
      file.path,
      id => this.replaceBlockAt(file.path, found.lineStart, id, found.config),
      found.mode
    );
  }

  private async open(
    content: string,
    sourcePath: string,
    replace?: (id: string) => Promise<void>,
    mode: "inline" | "openui" = "inline"
  ): Promise<void> {
    let files: { markup: string; css: string; js: string };
    try {
      files = mode === "openui" ? { markup: "", css: "", js: "" } : inlineSaveFiles(parseInlineHtml(content));
    } catch (error) {
      new Notice(`Janus: ${errorMessage(error)}`);
      return;
    }

    new SaveWidgetModal(this.app, {
      meta: this.defaults(content, sourcePath, mode),
      canReplace: replace !== undefined,
      onSave: async (meta, replaceBlock) => {
        if (mode === "openui") await saveOpenUiWidget(this.app, meta, content, this.getWidgetsRoot());
        else await saveInlineWidget(this.app, meta, files, this.getWidgetsRoot());
        if (replaceBlock && replace) await replace(meta.id);
        new Notice(`Janus: saved widget "${meta.id}".`);
      }
    }).open();
  }

  private defaults(content: string, sourcePath: string, mode: "inline" | "openui"): InlineWidgetMeta {
    const doc = new DOMParser().parseFromString(mode === "openui" ? "" : content, "text/html");
    const noteName = sourcePath.split("/").pop()?.replace(/\.md$/i, "") ?? "";
    const title = doc.title.trim() || noteName || (mode === "openui" ? "OpenUI widget" : "Inline widget");
    const description = doc.querySelector('meta[name="description"]')?.getAttribute("content")?.trim() ?? "";
    const icon = doc.querySelector('meta[name="icon"]')?.getAttribute("content")?.trim() ?? "";
    return {
      id: uniqueWidgetId(this.app, slugifyWidgetId(title), this.getWidgetsRoot()),
      title,
      description,
      icon
    };
  }

  private async replaceBlockAt(
    sourcePath: string,
    lineStart: number,
    id: string,
    config: WidgetConfig
  ): Promise<void> {
    const file = this.app.vault.getAbstractFileByPath(sourcePath);
    if (!file || !isFile(file) || file.extension !== "md") {
      throw new Error(`NOT_FOUND: ${sourcePath}`);
    }
    const replacement = widgetBlockSource(id, config);
    await this.app.vault.process(file, content => {
      const next = replaceBlock(content, lineStart, replacement);
      if (next === null) throw new Error("BLOCK_NOT_FOUND");
      return next;
    });
  }
}
