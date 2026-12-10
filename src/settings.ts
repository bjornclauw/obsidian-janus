import { App, Plugin, PluginSettingTab, Setting, Notice } from "obsidian";
import {
  DEFAULT_SETTINGS,
  DEFAULT_VAULT_ROOT,
  errorMessage,
  parseExtensionList,
  parseFolderList,
  parseMaxWriteBytes,
  safePath,
  vaultPaths
} from "./core";
import { destructiveButton, JanusConfirmModal } from "./confirm";
import type { JanusSettings } from "./types";
import { openUiPacksPath } from "./openui-pack";

export interface SettingsHost extends Plugin {
  settings: JanusSettings;
  saveSettings(): Promise<void>;
  createVaultFolders(): Promise<void>;
  openOpenUiPacksFolder(): Promise<void>;
  reloadOpenUiPacks(): void;
  copyWidgetPrompt(): Promise<void>;
  installWidget(): void;
  openWidgetManager(): void;
}

const MIN_WRITE_KB = 1;
const MAX_WRITE_KB = 10240;
const DEFAULT_WRITE_EXTENSIONS = parseExtensionList(DEFAULT_SETTINGS.writeExtensions).join(", ");
const DEFAULT_READ_EXTENSIONS = parseExtensionList(DEFAULT_SETTINGS.readExtensions).join(", ");

interface Hint {
  text: string;
  error?: boolean;
}

function hintLine(parent: HTMLElement): HTMLElement {
  return parent.createDiv({ cls: "janus-setting-hint" });
}

function applyHint(element: HTMLElement, hint: Hint): void {
  element.textContent = hint.text;
  element.toggleClass("is-error", hint.error === true);
}

function folderHint(value: unknown): Hint {
  try {
    const folders = parseFolderList(value);
    return {
      text: folders.length
        ? `Allowed: ${folders.join(", ")}`
        : "All folders allowed; hidden folders stay blocked."
    };
  } catch (error) {
    return { text: errorMessage(error), error: true };
  }
}

function extensionHint(value: unknown, defaults: string): Hint {
  try {
    const extensions = parseExtensionList(value);
    return {
      text: extensions.length
        ? `Allowed: ${extensions.join(", ")}`
        : `Empty = defaults: ${defaults}`
    };
  } catch (error) {
    return { text: errorMessage(error), error: true };
  }
}

// The declarative settings API arrived in Obsidian 1.13; the manifest still supports
// 1.5.0, so the imperative tab stays until the minimum app version moves.
export class JanusSettingTab extends PluginSettingTab {
  private readonly host: SettingsHost;
  private saveTimer: number | undefined;

  constructor(app: App, host: SettingsHost) {
    super(app, host);
    this.host = host;
  }

  display(): void {
    const { containerEl } = this;
    containerEl.empty();

    new Setting(containerEl).setName("JavaScript").setHeading();

    new Setting(containerEl)
      .setName("Enable JavaScript")
      .setDesc("Allow widget scripts, inline scripts and OpenUI component packs to run. Like DataviewJS, this code has full access to Obsidian (the app object, the network and your vault); the options below only guard the janus API. Turn this on only if you trust every note and widget in your vault, including synced or shared ones. When off, widgets still show their HTML and CSS, but scripts and event-handler attributes are removed and OpenUI blocks do not render.")
      .addToggle(toggle => toggle
        .setValue(this.host.settings.enableJavaScript === true)
        .onChange(async value => {
          if (!value) {
            this.host.settings.enableJavaScript = false;
            await this.host.saveSettings();
            return;
          }
          const confirmed = await new Promise<boolean>(resolve => {
            new JanusConfirmModal(
              this.app,
              "Enable JavaScript? Any note or widget in this vault can then run code with full access to Obsidian and your computer. Only continue if you trust everything in this vault.",
              resolve
            ).open();
          });
          this.host.settings.enableJavaScript = confirmed;
          await this.host.saveSettings();
          if (!confirmed) this.display();
        }));

    new Setting(containerEl)
      .setName("Review widgets before they run")
      .setDesc("Show what a widget's code does the first time it renders, and again when its code changes. You choose to allow or decline it. This is a read of the source, not a sandbox.")
      .addToggle(toggle => toggle
        .setValue(this.host.settings.requireWidgetApproval !== false)
        .onChange(async value => {
          this.host.settings.requireWidgetApproval = value;
          await this.host.saveSettings();
        }));

    new Setting(containerEl)
      .setName("Reset widget approvals")
      .setDesc("Forget every approval. Each widget asks again the next time it renders.")
      .addButton(button => button
        .setButtonText("Reset")
        .onClick(async () => {
          this.host.settings.widgetApprovals = {};
          await this.host.saveSettings();
          new Notice("Janus: widget approvals reset.");
        }));

    new Setting(containerEl).setName("Vault files").setHeading();

    const vaultHintEl = hintLine(containerEl);
    const setVaultHint = (value: string): void => {
      try {
        const path = safePath(value || DEFAULT_VAULT_ROOT);
        applyHint(vaultHintEl, { text: `Folder: ${path}/widgets and ${path}/data` });
      } catch (error) {
        applyHint(vaultHintEl, { text: errorMessage(error), error: true });
      }
    };

    new Setting(containerEl)
      .setName("Vault folder")
      .setDesc("Folder for widgets and data. New installs use Janus. Use a visible folder; the hide option below keeps it out of the File explorer. Reload the note after changing this.")
      .addText(text => text
        .setPlaceholder(DEFAULT_VAULT_ROOT)
        .setValue(String(this.host.settings.vaultRoot ?? DEFAULT_VAULT_ROOT))
        .onChange(value => {
          try {
            const path = safePath(value || DEFAULT_VAULT_ROOT);
            this.host.settings.vaultRoot = path;
            applyHint(vaultHintEl, { text: `Folder: ${path}/widgets and ${path}/data` });
            this.scheduleSave();
          } catch (error) {
            applyHint(vaultHintEl, { text: errorMessage(error), error: true });
          }
        }))
      .addButton(button => button
        .setButtonText("Create folders")
        .onClick(async () => {
          await this.host.createVaultFolders();
        }));
    setVaultHint(String(this.host.settings.vaultRoot ?? DEFAULT_VAULT_ROOT));

    new Setting(containerEl)
      .setName("Hide the vault folder in the File explorer")
      .setDesc("Hides only the configured Vault folder row. Widgets, links, search and the picker keep working. Uses Obsidian's File explorer markup, so an Obsidian update may require an adjustment.")
      .addToggle(toggle => toggle
        .setValue(this.host.settings.hideVaultFolder === true)
        .onChange(async value => {
          this.host.settings.hideVaultFolder = value;
          await this.host.saveSettings();
        }));

    new Setting(containerEl).setName("Write access").setHeading();

    new Setting(containerEl)
      .setName("Write folders")
      .setDesc("Folders widgets may create, change or move files in. Default: the Janus data folder. Empty = the whole vault, which lets any widget change any note. Hidden folders (such as the Obsidian config and trash folders) are always blocked.")
      .addTextArea(text => text
        .setPlaceholder("journal, Janus/data")
        .setValue(String(this.host.settings.writeFolders ?? ""))
        .onChange(value => {
          this.host.settings.writeFolders = value;
          applyHint(folderHintEl, folderHint(value));
          this.scheduleSave();
        }));
    const folderHintEl = hintLine(containerEl);
    applyHint(folderHintEl, folderHint(this.host.settings.writeFolders));

    new Setting(containerEl)
      .setName("Writable extensions")
      .setDesc("File types widgets may create or change through the janus API.")
      .addText(text => text
        .setPlaceholder("md, txt, json, csv")
        .setValue(String(this.host.settings.writeExtensions ?? ""))
        .onChange(value => {
          this.host.settings.writeExtensions = value;
          applyHint(writeHintEl, extensionHint(value, DEFAULT_WRITE_EXTENSIONS));
          this.scheduleSave();
        }));
    const writeHintEl = hintLine(containerEl);
    applyHint(writeHintEl, extensionHint(this.host.settings.writeExtensions, DEFAULT_WRITE_EXTENSIONS));

    new Setting(containerEl)
      .setName("Max. write size (KB)")
      .setDesc(`Per write action through the janus API. ${MIN_WRITE_KB}–${MAX_WRITE_KB} KB; default ${DEFAULT_SETTINGS.maxWriteBytes / 1024} KB.`)
      .addText(text => {
        text.inputEl.type = "number";
        text.inputEl.min = String(MIN_WRITE_KB);
        text.inputEl.max = String(MAX_WRITE_KB);
        text.inputEl.step = "1";
        text.setValue(String(Math.round(parseMaxWriteBytes(this.host.settings.maxWriteBytes) / 1024)));
        text.onChange(value => {
          const kb = Number(value);
          if (!Number.isFinite(kb) || kb < MIN_WRITE_KB || kb > MAX_WRITE_KB) {
            applyHint(sizeHintEl, { text: `Enter a size between ${MIN_WRITE_KB} and ${MAX_WRITE_KB} KB.`, error: true });
            return;
          }
          this.host.settings.maxWriteBytes = parseMaxWriteBytes(kb * 1024);
          applyHint(sizeHintEl, this.sizeHint());
          this.scheduleSave();
        });
      });
    const sizeHintEl = hintLine(containerEl);
    applyHint(sizeHintEl, this.sizeHint());

    new Setting(containerEl)
      .setName("Confirm delete")
      .setDesc("Ask before a widget moves a file to the trash.")
      .addToggle(toggle => toggle
        .setValue(!!this.host.settings.confirmDelete)
        .onChange(async value => {
          this.host.settings.confirmDelete = value;
          await this.host.saveSettings();
        }));

    new Setting(containerEl).setName("Read access").setHeading();

    new Setting(containerEl)
      .setName("Readable extensions")
      .setDesc("File types widgets may read through vault.read, readMany and readJSON. Listing notes and files keeps working.")
      .addText(text => text
        .setPlaceholder(DEFAULT_READ_EXTENSIONS)
        .setValue(String(this.host.settings.readExtensions ?? ""))
        .onChange(value => {
          this.host.settings.readExtensions = value;
          applyHint(readHintEl, extensionHint(value, DEFAULT_READ_EXTENSIONS));
          this.scheduleSave();
        }));
    const readHintEl = hintLine(containerEl);
    applyHint(readHintEl, extensionHint(this.host.settings.readExtensions, DEFAULT_READ_EXTENSIONS));

    new Setting(containerEl).setName("Inline and OpenUI blocks").setHeading();

    new Setting(containerEl)
      .setName("Enable inline and OpenUI blocks")
      .setDesc("Render janus blocks that hold HTML, CSS and JavaScript or an OpenUI program. When off, these blocks are not rendered at all; named widgets are unaffected. Scripts inside them still need Enable JavaScript.")
      .addToggle(toggle => toggle
        .setValue(this.host.settings.enableInline !== false)
        .onChange(async value => {
          this.host.settings.enableInline = value;
          await this.host.saveSettings();
        }));

    new Setting(containerEl)
      .setName("Widgets")
      .setDesc("See installed widgets with their approval status and what their code does. Approve, revoke, edit, update or delete them.")
      .addButton(button => button
        .setButtonText("Manage widgets")
        .onClick(() => {
          this.host.openWidgetManager();
        }));

    new Setting(containerEl)
      .setName("Install widget")
      .setDesc("Paste a widget bundle copied from the catalogue. Nothing is downloaded; you see what will be written first.")
      .addButton(button => button
        .setButtonText("Install widget")
        .onClick(() => {
          this.host.installWidget();
        }));

    new Setting(containerEl)
      .setName("Widget prompt")
      .setDesc("Copy a prompt that teaches an AI model to write Janus widgets. It is generated from the installed API and your settings above, so it stays current.")
      .addButton(button => button
        .setButtonText("Copy prompt")
        .onClick(() => {
          void this.host.copyWidgetPrompt();
        }));

    new Setting(containerEl).setName("OpenUI components").setHeading();

    const packsRoot = openUiPacksPath(this.host.settings.vaultRoot);
    containerEl.createEl("p", {
      text: `Packs live in ${packsRoot}. Each pack needs pack.json, render.js and style.css.`
    });

    new Setting(containerEl)
      .setName("Component packs")
      .setDesc("Open the packs folder or reload packs after editing them.")
      .addButton(button => button
        .setButtonText("Open folder")
        .onClick(() => {
          void this.host.openOpenUiPacksFolder();
        }))
      .addButton(button => button
        .setButtonText("Reload")
        .onClick(() => {
          this.host.reloadOpenUiPacks();
        }));

    new Setting(containerEl).setName("Local assets").setHeading();

    new Setting(containerEl)
      .setName("Allow local assets")
      .setDesc("Let inline blocks and widgets load classic .js and .css files from the vault. Remote URLs and modules stay blocked.")
      .addToggle(toggle => toggle
        .setValue(this.host.settings.allowLocalAssets !== false)
        .onChange(async value => {
          this.host.settings.allowLocalAssets = value;
          await this.host.saveSettings();
        }));

    new Setting(containerEl).setName("Floating panels").setHeading();

    new Setting(containerEl)
      .setName("Close menus on scroll")
      .setDesc("Close open menus, including native popovers with a menu role, when the note scrolls. Dialogs are unaffected by this switch.")
      .addToggle(toggle => toggle
        .setValue(this.host.settings.closeMenusOnScroll !== false)
        .onChange(async value => {
          this.host.settings.closeMenusOnScroll = value;
          await this.host.saveSettings();
        }));

    new Setting(containerEl)
      .setName("Close dialogs on scroll")
      .setDesc("Also close dialog-role panels when the note scrolls. Off keeps dialogs open, which matches the previous behavior.")
      .addToggle(toggle => toggle
        .setValue(this.host.settings.closeDialogsOnScroll === true)
        .onChange(async value => {
          this.host.settings.closeDialogsOnScroll = value;
          await this.host.saveSettings();
        }));

    new Setting(containerEl).setName("Safety").setHeading();

    containerEl.createEl("p", {
      text: "Not a sandbox. Widget and inline code can use app, the network and your vault directly; the settings above only guard the janus API. Node and Electron are hidden so widgets run on mobile too, which is portability, not security. Only run code you wrote or fully reviewed."
    });
    const paths = vaultPaths(this.host.settings.vaultRoot);
    containerEl.createEl("p", {
      text: `Widgets live in ${paths.widgets}/<id>/ and need index.html, style.css and script.js, or a single index.openui for an OpenUI widget. Inline (HTML) and OpenUI blocks live in the note and are detected from their first line. See the Janus skill or repository docs for the API reference.`
    });

    new Setting(containerEl)
      .setName("Reset to defaults")
      .setDesc("Restore all Janus settings above.")
      .addButton(button => destructiveButton(button)
        .setButtonText("Reset")
        .onClick(async () => {
          this.host.settings = { ...DEFAULT_SETTINGS };
          await this.host.saveSettings();
          this.display();
        }));
  }

  private sizeHint(): Hint {
    return { text: `Effective: ${Math.round(parseMaxWriteBytes(this.host.settings.maxWriteBytes) / 1024)} KB` };
  }

  private scheduleSave(): void {
    if (this.saveTimer !== undefined) window.clearTimeout(this.saveTimer);
    this.saveTimer = window.setTimeout(() => {
      void this.host.saveSettings();
    }, 400);
  }
}
