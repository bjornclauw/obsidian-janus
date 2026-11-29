import { MarkdownView, Plugin } from "obsidian";
import { JanusApi, parseMaxWriteBytes, parsePolicy } from "./api";
import type { StateEntry } from "./api";
import { assetPath, readLocalAsset } from "./assets";
import {
  DEFAULT_SETTINGS,
  extensionOf,
  findInlineBlockAtLine,
  findUiBlockAtLine,
  hashString,
  humanizeWidgetId,
  insertInlineMarker,
  insertWidgetName,
  isInFolders,
  localIsoDate,
  parseConfig,
  parseDateValue,
  parseExtensionList,
  parseFileNameDate,
  parseFolderList,
  parseUiBlock,
  readExpectedMtime,
  replaceUiBlock,
  safePath,
  toPlainFrontmatter,
  updateUiConfig,
  utf8Bytes,
  widgetBlockSource
} from "./core";
import { WidgetRenderer } from "./renderer";
import { saveInlineWidget, slugifyWidgetId, uniqueWidgetId } from "./save-widget";
import { JanusSettingTab } from "./settings";
import type { SettingsHost } from "./settings";
import type { JanusSettings } from "./types";

export default class JanusPlugin extends Plugin implements SettingsHost {
  settings: JanusSettings = { ...DEFAULT_SETTINGS };

  private readonly stateStore = new Map<string, StateEntry>();
  private api!: JanusApi;
  private renderer!: WidgetRenderer;

  async onload(): Promise<void> {
    await this.loadSettings();
    this.renderer = new WidgetRenderer(this.app, () => this.settings);
    this.addSettingTab(new JanusSettingTab(this.app, this));

    this.registerMarkdownCodeBlockProcessor("ui", (source, el, ctx) => {
      void this.renderer.renderWidget(source, el, ctx, this.api);
    });

    this.addCommand({
      id: "janus-reload-current-note",
      name: "Janus: reload current note",
      callback: () => this.app.workspace.getActiveViewOfType(MarkdownView)?.previewMode?.rerender?.()
    });

    this.addCommand({
      id: "save-inline-widget",
      name: "Janus: save inline block as widget",
      callback: () => {
        void this.renderer.saveInlineFromCommand();
      }
    });
  }

  onunload(): void {
    this.stateStore.clear();
  }

  async loadSettings(): Promise<void> {
    const data = (await this.loadData()) as Partial<JanusSettings> | null;
    this.settings = Object.assign({}, DEFAULT_SETTINGS, data ?? {});
    this.api = new JanusApi(this.app, parsePolicy(this.settings), this.stateStore);
  }

  async saveSettings(): Promise<void> {
    await this.saveData(this.settings);
    await this.loadSettings();
  }
}

export const _internals = {
  assetPath,
  readLocalAsset,
  parseConfig,
  safePath,
  extensionOf,
  parseExtensionList,
  parseFolderList,
  isInFolders,
  readExpectedMtime,
  utf8Bytes,
  hashString,
  toPlainFrontmatter,
  parseDateValue,
  parseFileNameDate,
  findInlineBlockAtLine,
  findUiBlockAtLine,
  humanizeWidgetId,
  insertInlineMarker,
  insertWidgetName,
  localIsoDate,
  replaceUiBlock,
  DEFAULT_SETTINGS,
  parseMaxWriteBytes,
  parseUiBlock,
  saveInlineWidget,
  slugifyWidgetId,
  uniqueWidgetId,
  updateUiConfig,
  widgetBlockSource,
  JanusApi
};
