import { MarkdownView, Notice, Plugin, type TAbstractFile } from "obsidian";
import { JanusApi } from "./api";
import type { StateEntry } from "./api";
import { assetPath, readLocalAsset } from "./assets";
import { auditWidget, widgetFingerprint } from "./widget-audit";
import { diffWidgetFiles, diffAudits, inspectFiles, inspectWidget, listWidgetIds, updateWidgetFiles, deleteWidget } from "./widget-store";
import { collectAssetPaths, inlineSaveFiles } from "./inline";
import { iconCategoryFallback, iconLookupNames } from "./icons";
import { highlightCode } from "./highlight";
import {
  DEFAULT_SETTINGS,
  DEFAULT_VAULT_ROOT,
  effectiveVaultRoot,
  extensionOf,
  hashString,
  humanizeWidgetId,
  isInFolders,
  localIsoDate,
  normalizeSettings,
  parseDateValue,
  parseExtensionList,
  parseFileNameDate,
  parseFolderList,
  parseMaxWriteBytes,
  parsePolicy,
  readExpectedMtime,
  safePath,
  toPlainFrontmatter,
  utf8Bytes,
  vaultPaths,
  SHADOW_BASE_CSS,
  NO_PRINT_CLASS
} from "./core";
import {
  blockStateSeed,
  blockSignature,
  findInlineBlockAtLine,
  findSavableBlockAtLine,
  findBlockAtLine,
  insertBlockMarker,
  insertWidgetName,
  parseConfig,
  parseBlock,
  replaceBlock,
  updateConfig,
  widgetBlockSource
} from "./janus-block";
import { createScopedTimers, WidgetRenderer } from "./renderer";
import { openUiSystemPrompt, renderOpenUi, renderOpenUiTree } from "./openui";
import { formatOpenUiErrorDetails, formatOpenUiProblem, renderOpenUiError } from "./openui-error";
import { insertUnderHeading, replaceText, toggleTask } from "./note-edits";
import { buildWidgetPrompt } from "./widget-prompt";
import { applyNoteQuery, noteQueryListOptions } from "./note-query";
import { createVaultToolProvider } from "./openui-tools";
import { InstallWidgetModal } from "./widget-install-modal";
import { WidgetManagerModal } from "./widget-manager-modal";
import { bundleRunsCode, installWidgetBundle, parseWidgetBundle, serializeWidgetBundle } from "./widget-install";
import { createOpenUiRuntime, OPENUI_STATE_PREFIX, openExternalUrl } from "./openui-runtime";
import { createOpenUiHost, neutralizeCodeFences, OPENUI_MARKDOWN_CSS } from "./openui-host";
import {
  OpenUiPackRegistry,
  buildLibrarySchema,
  openUiPacksPath,
  validatePackManifest
} from "./openui-pack";
import { InlineSaveController } from "./inline-save";
import { blockKind, blockLabel, chromeEnabled } from "./block-chrome";
import { saveInlineWidget, saveOpenUiWidget, slugifyWidgetId, uniqueWidgetId } from "./save-widget";
import { JANUS_API_VERSION } from "./widget-api";
import { diffConfig, hasConfigSection } from "./config-editor";
import { rewriteHoverSelectors } from "./hover";
import { watchForFocusLeave } from "./preserve";
import { JanusSettingTab } from "./settings";
import type { SettingsHost } from "./settings";
import type { JanusSettings } from "./types";

declare const require: (id: string) => unknown;

export default class JanusPlugin extends Plugin implements SettingsHost {
  settings: JanusSettings = { ...DEFAULT_SETTINGS };

  private readonly stateStore = new Map<string, StateEntry>();
  private api!: JanusApi;
  private renderer!: WidgetRenderer;
  private save!: InlineSaveController;
  private packReloadTimer: number | null = null;
  private lastScriptPermission: boolean | null = null;
  /** Widget ids changed since the last reload; null means "any note may be affected". */
  private pendingWidgetIds: Set<string> | null = new Set();
  private widgetReloadTimer: number | null = null;

  async onload(): Promise<void> {
    await this.loadSettings();
    this.save = new InlineSaveController(this.app, () =>
      vaultPaths(effectiveVaultRoot(this.settings.vaultRoot)).widgets
    );
    this.renderer = new WidgetRenderer(this.app, () => this.settings, this.save, async (id, fingerprint) => {
      this.settings.widgetApprovals[id] = fingerprint;
      await this.saveSettings();
      this.rerenderMarkdownPreviews(new Set([id]));
    });
    this.addSettingTab(new JanusSettingTab(this.app, this));

    this.registerMarkdownCodeBlockProcessor("janus", (source, el, ctx) => {
      void this.renderer.renderWidget(source, el, ctx, this.api);
    });

    const reloadPacksOnChange = (): void => {
      if (this.packReloadTimer) window.clearTimeout(this.packReloadTimer);
      this.packReloadTimer = window.setTimeout(() => {
        this.packReloadTimer = null;
        this.renderer.reloadOpenUiPacks();
        this.rerenderMarkdownPreviews();
      }, 250);
    };
    const isPackPath = (path: string): boolean => {
      const root = openUiPacksPath(this.settings.vaultRoot);
      return path === root || path.startsWith(`${root}/`);
    };
    this.registerEvent(this.app.vault.on("modify", file => {
      if (isPackPath(file.path)) reloadPacksOnChange();
    }));
    this.registerEvent(this.app.vault.on("create", file => {
      if (isPackPath(file.path)) reloadPacksOnChange();
    }));
    this.registerEvent(this.app.vault.on("delete", file => {
      if (isPackPath(file.path)) reloadPacksOnChange();
    }));
    this.registerEvent(this.app.vault.on("rename", (file, oldPath) => {
      if (isPackPath(file.path) || isPackPath(oldPath)) reloadPacksOnChange();
    }));

    const reloadWidgetsOnChange = (...paths: string[]): void => {
      const root = vaultPaths(effectiveVaultRoot(this.settings.vaultRoot)).widgets;
      for (const path of paths) {
        const id = path.startsWith(`${root}/`) ? path.slice(root.length + 1).split("/")[0] : "";
        // A change that is not inside one widget folder could affect any note.
        if (!id || !path.slice(root.length + 1).includes("/")) this.pendingWidgetIds = null;
        else if (this.pendingWidgetIds) this.pendingWidgetIds.add(id);
      }
      if (this.widgetReloadTimer) window.clearTimeout(this.widgetReloadTimer);
      this.widgetReloadTimer = window.setTimeout(() => {
        this.widgetReloadTimer = null;
        const ids = this.pendingWidgetIds;
        this.pendingWidgetIds = new Set();
        this.rerenderMarkdownPreviews(ids);
      }, 250);
    };
    const isWidgetPath = (path: string): boolean => {
      const root = vaultPaths(effectiveVaultRoot(this.settings.vaultRoot)).widgets;
      return path === root || path.startsWith(`${root}/`);
    };
    this.registerEvent(this.app.vault.on("modify", file => {
      if (isWidgetPath(file.path)) reloadWidgetsOnChange(file.path);
    }));
    this.registerEvent(this.app.vault.on("create", file => {
      if (isWidgetPath(file.path)) reloadWidgetsOnChange(file.path);
    }));
    this.registerEvent(this.app.vault.on("delete", file => {
      if (isWidgetPath(file.path)) reloadWidgetsOnChange(file.path);
    }));
    this.registerEvent(this.app.vault.on("rename", (file, oldPath) => {
      if (isWidgetPath(file.path) || isWidgetPath(oldPath)) reloadWidgetsOnChange(file.path, oldPath);
    }));

    this.register(() => {
      if (this.packReloadTimer) window.clearTimeout(this.packReloadTimer);
      if (this.widgetReloadTimer) window.clearTimeout(this.widgetReloadTimer);
    });

    this.addCommand({
      id: "reload-current-note",
      name: "reload current note",
      callback: () => {
        const view = this.app.workspace.getActiveViewOfType(MarkdownView);
        if (view) this.rerenderMarkdownView(view);
      }
    });

    this.addCommand({
      id: "save-inline-widget",
      name: "save inline block as widget",
      callback: () => {
        void this.save.saveFromCommand();
      }
    });

    this.addCommand({
      id: "manage-widgets",
      name: "manage widgets",
      callback: () => this.openWidgetManager()
    });

    this.addCommand({
      id: "install-widget",
      name: "install widget",
      callback: () => this.installWidget()
    });

    this.addCommand({
      id: "copy-widget-prompt",
      name: "copy widget prompt",
      callback: () => {
        void this.copyWidgetPrompt();
      }
    });

    this.addCommand({
      id: "copy-openui-prompt",
      name: "copy OpenUI component prompt",
      callback: () => {
        void this.copyOpenUiPrompt();
      }
    });

    this.addCommand({
      id: "create-vault-folders",
      name: "create vault folders",
      callback: () => {
        void this.createVaultFolders();
      }
    });
  }

  onunload(): void {
    this.renderer?.destroy();
    this.stateStore.clear();
    this.removeVaultFolderSheet();
  }

  async loadSettings(): Promise<void> {
    this.settings = normalizeSettings(await this.loadData());
    const scriptsChanged =
      this.lastScriptPermission !== null && this.lastScriptPermission !== this.settings.enableJavaScript;
    this.lastScriptPermission = this.settings.enableJavaScript;

    this.api = new JanusApi(this.app, parsePolicy(this.settings), this.stateStore);
    this.applyVaultFolderVisibility();
    // Mounted widgets keep running the code they started with, so re-render them
    // as soon as the permission flips.
    if (scriptsChanged && this.renderer) this.reloadOpenUiPacks();
  }

  async saveSettings(): Promise<void> {
    await this.saveData(this.settings);
    await this.loadSettings();
  }

  /** Hides the configured root in Obsidian's File explorer. */
  private vaultFolderSheet: CSSStyleSheet | null = null;

  private removeVaultFolderSheet(): void {
    const sheet = this.vaultFolderSheet;
    if (!sheet) return;
    this.vaultFolderSheet = null;
    activeDocument.adoptedStyleSheets = activeDocument.adoptedStyleSheets.filter(item => item !== sheet);
  }

  private applyVaultFolderVisibility(): void {
    this.removeVaultFolderSheet();
    if (!this.settings.hideVaultFolder) return;
    if (typeof CSSStyleSheet === "undefined" || !("adoptedStyleSheets" in activeDocument)) return;

    const root = effectiveVaultRoot(this.settings.vaultRoot);
    const escaped = `"${root.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
    // A constructed stylesheet: the rule depends on the vault path, so it cannot live in styles.css.
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(`.nav-folder:has(> .nav-folder-title[data-path=${escaped}]) { display: none !important; }`);
    activeDocument.adoptedStyleSheets = [...activeDocument.adoptedStyleSheets, sheet];
    this.vaultFolderSheet = sheet;
  }

  async createVaultFolders(): Promise<void> {
    const paths = vaultPaths(this.settings.vaultRoot);
    const packs = openUiPacksPath(this.settings.vaultRoot);
    const openui = `${paths.root}/openui`;
    for (const path of [paths.root, paths.widgets, paths.data, openui, packs]) {
      if (!this.app.vault.getAbstractFileByPath(path)) {
        await this.app.vault.createFolder(path);
      }
    }
    new Notice(`Janus: created ${paths.widgets}, ${paths.data} and ${packs}.`);
  }

  async openOpenUiPacksFolder(): Promise<void> {
    const root = openUiPacksPath(this.settings.vaultRoot);
    if (!this.app.vault.getAbstractFileByPath(root)) {
      await this.createVaultFolders();
    }
    const folder = this.app.vault.getAbstractFileByPath(root);
    if (!folder) {
      new Notice(`Janus: component packs folder not found: ${root}`);
      return;
    }
    const view = this.app.workspace.getLeavesOfType("file-explorer")[0]?.view as unknown as
      | { revealInFolder?: (file: TAbstractFile) => void }
      | undefined;
    if (view?.revealInFolder) {
      view.revealInFolder(folder);
      return;
    }
    new Notice("Janus: open the File explorer to show the component packs folder.");
  }

  reloadOpenUiPacks(): void {
    this.renderer.reloadOpenUiPacks();
    this.rerenderMarkdownPreviews();
  }

  /**
   * Re-render the janus blocks of one note. `widgetIds` limits the work to notes that
   * mention one of those widgets; null or empty re-renders every note with a janus block.
   */
  private rerenderMarkdownView(view: MarkdownView, widgetIds: ReadonlySet<string> | null = null): void {
    // A forced re-render must never re-adopt a widget built from the old files.
    this.renderer.dropParked();
    const text = view.editor?.getValue?.() ?? "";
    if (!/(```|~~~)janus/.test(text)) return;
    if (widgetIds && widgetIds.size && ![...widgetIds].some(id => text.includes(id))) return;

    if (view.getMode() === "preview") {
      view.previewMode?.rerender?.(true);
      return;
    }

    const editor = view.editor as unknown as {
      cm?: {
        state: { doc: { length: number; toString: () => string }; selection: unknown };
        dispatch: (transaction: unknown) => void;
        scrollDOM?: { scrollTop: number };
      };
    };
    const cm = editor.cm;
    if (!cm) {
      view.editor.refresh?.();
      return;
    }

    // Live Preview only rebuilds a block widget when its covered text goes away, so the
    // document is emptied and restored. Both steps are kept out of the undo history, and
    // a failure in between always restores the text so the note is never left empty.
    const scrollTop = cm.scrollDOM?.scrollTop ?? 0;
    const selection = cm.state.selection;
    const current = cm.state.doc.toString();
    let annotations: unknown;
    try {
      // Provided by Obsidian at runtime (listed as external in the bundler config).
      const { Transaction } = require("@codemirror/state") as {
        Transaction: { addToHistory: { of: (value: boolean) => unknown } };
      };
      annotations = Transaction.addToHistory.of(false);
    } catch {
      // Without the annotation the reload lands in the undo history; still safe.
    }
    try {
      cm.dispatch({
        changes: { from: 0, to: cm.state.doc.length },
        ...(annotations ? { annotations } : {})
      });
    } finally {
      cm.dispatch({
        changes: { from: 0, to: cm.state.doc.length, insert: current },
        selection,
        ...(annotations ? { annotations } : {})
      });
    }
    window.requestAnimationFrame(() => {
      if (cm.scrollDOM) cm.scrollDOM.scrollTop = scrollTop;
    });
  }

  private rerenderMarkdownPreviews(widgetIds: ReadonlySet<string> | null = null): void {
    for (const leaf of this.app.workspace.getLeavesOfType("markdown")) {
      if (leaf.view instanceof MarkdownView) this.rerenderMarkdownView(leaf.view, widgetIds);
    }
  }

  installWidget(expectId?: string, onDone?: () => void): void {
    new InstallWidgetModal(this.app, {
      widgetsRoot: vaultPaths(effectiveVaultRoot(this.settings.vaultRoot)).widgets,
      javaScriptEnabled: () => this.settings.enableJavaScript === true,
      approvals: () => this.settings.widgetApprovals,
      expectId,
      onDone: id => {
        this.rerenderMarkdownPreviews(new Set([id]));
        onDone?.();
      }
    }).open();
  }

  openWidgetManager(): void {
    new WidgetManagerModal(this.app, {
      widgetsRoot: vaultPaths(effectiveVaultRoot(this.settings.vaultRoot)).widgets,
      getSettings: () => this.settings,
      setApproval: async (id, fingerprint) => {
        if (fingerprint === null) delete this.settings.widgetApprovals[id];
        else this.settings.widgetApprovals[id] = fingerprint;
        await this.saveSettings();
      },
      onChanged: id => this.rerenderMarkdownPreviews(new Set([id])),
      openInstall: (expectId, onDone) => this.installWidget(expectId, onDone),
      openFile: path => {
        void this.app.workspace.openLinkText(path, "", false);
      }
    }).open();
  }

  async copyWidgetPrompt(): Promise<void> {
    if (!navigator.clipboard?.writeText) {
      new Notice("Janus: clipboard access is unavailable.");
      return;
    }
    try {
      await navigator.clipboard.writeText(await this.renderer.widgetPrompt());
      new Notice("Janus: widget prompt copied.");
    } catch (error) {
      new Notice(`Janus: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  private async copyOpenUiPrompt(): Promise<void> {
    if (!navigator.clipboard?.writeText) {
      new Notice("Janus: clipboard access is unavailable.");
      return;
    }
    try {
      const prompt = await this.renderer.openUiPrompt();
      await navigator.clipboard.writeText(prompt);
      new Notice("Janus: OpenUI component prompt copied.");
    } catch (error) {
      new Notice(`Janus: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
}

export const _internals = {
  JANUS_API_VERSION,
  auditWidget,
  widgetFingerprint,
  diffWidgetFiles,
  diffAudits,
  inspectFiles,
  inspectWidget,
  listWidgetIds,
  updateWidgetFiles,
  deleteWidget,
  assetPath,
  inlineSaveFiles,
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
  findBlockAtLine,
  humanizeWidgetId,
  insertBlockMarker,
  insertWidgetName,
  localIsoDate,
  replaceBlock,
  blockStateSeed,
  blockSignature,
  DEFAULT_SETTINGS,
  normalizeSettings,
  parseMaxWriteBytes,
  parseBlock,
  blockLabel,
  blockKind,
  chromeEnabled,
  rewriteHoverSelectors,
  watchForFocusLeave,
  collectAssetPaths,
  diffConfig,
  hasConfigSection,
  vaultPaths,
  effectiveVaultRoot,
  DEFAULT_VAULT_ROOT,
  SHADOW_BASE_CSS,
  NO_PRINT_CLASS,
  saveInlineWidget,
  saveOpenUiWidget,
  findSavableBlockAtLine,
  slugifyWidgetId,
  uniqueWidgetId,
  updateConfig,
  widgetBlockSource,
  renderOpenUi,
  renderOpenUiTree,
  createOpenUiRuntime,
  createVaultToolProvider,
  parseWidgetBundle,
  serializeWidgetBundle,
  bundleRunsCode,
  installWidgetBundle,
  applyNoteQuery,
  buildWidgetPrompt,
  insertUnderHeading,
  replaceText,
  toggleTask,
  noteQueryListOptions,
  OPENUI_STATE_PREFIX,
  openExternalUrl,
  createOpenUiHost,
  createScopedTimers,
  neutralizeCodeFences,
  iconCategoryFallback,
  iconLookupNames,
  highlightCode,
  OPENUI_MARKDOWN_CSS,
  formatOpenUiErrorDetails,
  formatOpenUiProblem,
  renderOpenUiError,
  openUiSystemPrompt,
  OpenUiPackRegistry,
  buildLibrarySchema,
  validatePackManifest,
  openUiPacksPath,
  JanusApi
};
