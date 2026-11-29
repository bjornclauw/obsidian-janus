import { MarkdownView, Notice } from "obsidian";
import type { App, MarkdownPostProcessorContext } from "obsidian";
import { errorMessage, isFile } from "./core";
import { inlineSaveFiles, parseInlineHtml } from "./inline";
import { findInlineBlockAtLine, replaceUiBlock, widgetBlockSource } from "./ui-block";
import { saveInlineWidget, slugifyWidgetId, uniqueWidgetId } from "./save-widget";
import type { InlineWidgetMeta } from "./save-widget";
import { SaveWidgetModal } from "./save-widget-modal";
import type { WidgetConfig } from "./types";

export class InlineSaveController {
  constructor(private readonly app: App) {}

  addAction(
    el: HTMLElement,
    ctx: MarkdownPostProcessorContext,
    content: string,
    config: WidgetConfig
  ): void {
    const actions = el.createDiv({ cls: "janus-inline-actions" });
    const button = actions.createEl("button", {
      text: "Save as widget",
      cls: "janus-inline-save",
      attr: { "aria-label": "Save this inline block as a widget" }
    });
    button.type = "button";
    button.addEventListener("click", () => {
      const info = ctx.getSectionInfo(el);
      const replace = info
        ? (id: string) => this.replaceBlockAt(ctx.sourcePath, info.lineStart, id, config)
        : undefined;
      void this.open(content, ctx.sourcePath, replace);
    });
  }

  async saveFromCommand(): Promise<void> {
    const view = this.app.workspace.getActiveViewOfType(MarkdownView);
    const file = view?.file;
    if (!view || !file) {
      new Notice("Janus: open a note with an inline block.");
      return;
    }

    const found = findInlineBlockAtLine(view.editor.getValue(), view.editor.getCursor().line);
    if (!found) {
      new Notice("Janus: place the cursor in an inline ui block.");
      return;
    }

    await this.open(
      found.content,
      file.path,
      id => this.replaceBlockAt(file.path, found.lineStart, id, found.config)
    );
  }

  private async open(
    content: string,
    sourcePath: string,
    replace?: (id: string) => Promise<void>
  ): Promise<void> {
    let files: { markup: string; css: string; js: string };
    try {
      files = inlineSaveFiles(parseInlineHtml(content));
    } catch (error) {
      new Notice(`Janus: ${errorMessage(error)}`);
      return;
    }

    new SaveWidgetModal(this.app, {
      meta: this.defaults(content, sourcePath),
      canReplace: replace !== undefined,
      onSave: async (meta, replaceBlock) => {
        await saveInlineWidget(this.app, meta, files);
        if (replaceBlock && replace) await replace(meta.id);
        new Notice(`Janus: saved widget "${meta.id}".`);
      }
    }).open();
  }

  private defaults(content: string, sourcePath: string): InlineWidgetMeta {
    const doc = new DOMParser().parseFromString(content, "text/html");
    const noteName = sourcePath.split("/").pop()?.replace(/\.md$/i, "") ?? "";
    const title = doc.title.trim() || noteName || "Inline widget";
    const description = doc.querySelector('meta[name="description"]')?.getAttribute("content")?.trim() ?? "";
    const icon = doc.querySelector('meta[name="icon"]')?.getAttribute("content")?.trim() ?? "";
    return {
      id: uniqueWidgetId(this.app, slugifyWidgetId(title)),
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
      const next = replaceUiBlock(content, lineStart, replacement);
      if (next === null) throw new Error("BLOCK_NOT_FOUND");
      return next;
    });
  }
}
