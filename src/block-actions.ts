import { Menu, Notice, setIcon } from "obsidian";
import type { App, MarkdownPostProcessorContext, TAbstractFile } from "obsidian";
import type { BlockChrome } from "./block-chrome";
import { ConfigEditorModal, hasConfigSection } from "./config-editor";
import { isFolder } from "./core";
import type { InlineSaveController } from "./inline-save";
import type { ConfigPatch } from "./janus-block";
import type { WidgetConfig } from "./types";

type ActionBlock =
  | { mode: "inline"; content: string; config: WidgetConfig }
  | { mode: "openui"; content: string; config: WidgetConfig }
  | { mode: "widget"; widget: string; config: WidgetConfig };

export interface BlockActionsContext {
  app: App;
  el: HTMLElement;
  ctx: MarkdownPostProcessorContext;
  source: string;
  block: ActionBlock;
  widgetsRoot: string;
  save: InlineSaveController;
  setConfig: (patch: ConfigPatch) => Promise<boolean>;
}

function iconButton(
  chrome: BlockChrome,
  icon: string,
  label: string,
  onClick: (event: MouseEvent) => void
): HTMLButtonElement {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "clickable-icon";
  button.setAttribute("aria-label", label);
  setIcon(button, icon);
  button.addEventListener("click", onClick);
  chrome.actions.append(button);
  return button;
}

async function copyText(text: string, message: string): Promise<void> {
  try {
    if (!navigator.clipboard?.writeText) throw new Error("clipboard unavailable");
    await navigator.clipboard.writeText(text);
    new Notice(message);
  } catch {
    new Notice("Janus: could not copy to the clipboard.");
  }
}

function showWidgetFolder(app: App, widgetsRoot: string, widget: string): void {
  const folder = app.vault.getAbstractFileByPath(`${widgetsRoot}/${widget}`);
  if (!folder || !isFolder(folder)) {
    new Notice(`Janus: widget folder not found: ${widgetsRoot}/${widget}`);
    return;
  }
  // The file explorer view is not in the public typings; use it when present and fall back to a notice.
  const view = app.workspace.getLeavesOfType("file-explorer")[0]?.view as unknown as
    | { revealInFolder?: (file: TAbstractFile) => void }
    | undefined;
  if (view?.revealInFolder) {
    view.revealInFolder(folder);
    return;
  }
  new Notice("Janus: open the File explorer to show the widget folder.");
}

export function addBlockActions(chrome: BlockChrome, context: BlockActionsContext): void {
  const { block } = context;

  if (block.mode === "inline" || block.mode === "openui") {
    iconButton(chrome, "save", "Save as widget", () => {
      context.save.saveWidget(context.ctx, context.el, block.content, block.config, block.mode);
    });
  } else if (block.mode === "widget") {
    iconButton(chrome, "folder-open", "Show widget folder", () => {
      showWidgetFolder(context.app, context.widgetsRoot, block.widget);
    });
  }

  const more = iconButton(chrome, "more-horizontal", "More actions", () => {
    const menu = new Menu();
    menu.addItem(item =>
      item
        .setTitle("Copy source")
        .setIcon("copy")
        .onClick(() => {
          void copyText(context.source, "Janus: block source copied.");
        })
    );

    if (block.mode === "widget") {
      menu.addItem(item =>
        item
          .setTitle("Copy widget id")
          .setIcon("hash")
          .onClick(() => {
            void copyText(block.widget, "Janus: widget id copied.");
          })
      );
    }

    if (block.mode === "widget" || hasConfigSection(context.source)) {
      menu.addItem(item =>
        item
          .setTitle("Edit config")
          .setIcon("settings")
          .onClick(() => {
            new ConfigEditorModal(context.app, {
              config: block.config,
              onSave: context.setConfig
            }).open();
          })
      );
    }

    const rect = more.getBoundingClientRect();
    chrome.root.addClass("is-menu-open");
    menu.onHide(() => chrome.root.removeClass("is-menu-open"));
    menu.showAtPosition({ x: rect.left, y: rect.bottom + 2 });
  });
  more.setAttribute("aria-haspopup", "menu");
}
