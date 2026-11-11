import { App, Plugin, PluginSettingTab, Setting } from "obsidian";
import type { JanusSettings } from "./types";

export interface SettingsHost extends Plugin {
  settings: JanusSettings;
  saveSettings(): Promise<void>;
}

export class JanusSettingTab extends PluginSettingTab {
  private readonly host: SettingsHost;

  constructor(app: App, host: SettingsHost) {
    super(app, host);
    this.host = host;
  }

  display(): void {
    const { containerEl } = this;
    containerEl.empty();
    containerEl.createEl("h2", { text: "Janus" });
    containerEl.createEl("p", {
      text: "Widgets run with full Obsidian privileges, like DataviewJS. Only use code you trust. The settings below restrict write actions made through the ui-API only."
    });

    let saveTimer: ReturnType<typeof setTimeout> | undefined;
    const scheduleSave = (): void => {
      if (saveTimer !== undefined) clearTimeout(saveTimer);
      saveTimer = setTimeout(() => {
        void this.host.saveSettings();
      }, 400);
    };

    new Setting(containerEl)
      .setName("Write folders")
      .setDesc("Comma- or newline-separated folders that widgets may write to via the ui-API. Empty = whole vault. Hidden folders (.obsidian, .trash, …) are always blocked.")
      .addTextArea(text => text
        .setPlaceholder("journal, _UI/data")
        .setValue(String(this.host.settings.writeFolders ?? ""))
        .onChange(value => {
          this.host.settings.writeFolders = value;
          scheduleSave();
        }));

    new Setting(containerEl)
      .setName("Writable extensions")
      .setDesc("Comma-separated list for write actions via the ui-API. Defaults to text and data formats; add js/css/html if you want widgets to generate them via the API.")
      .addText(text => text
        .setPlaceholder("md,txt,json,csv")
        .setValue(String(this.host.settings.writeExtensions ?? ""))
        .onChange(value => {
          this.host.settings.writeExtensions = value;
          scheduleSave();
        }));

    new Setting(containerEl)
      .setName("Readable extensions")
      .setDesc("Comma-separated list of file types that widgets may read via vault.read.")
      .addText(text => text
        .setValue(String(this.host.settings.readExtensions ?? ""))
        .onChange(value => {
          this.host.settings.readExtensions = value;
          scheduleSave();
        }));

    new Setting(containerEl)
      .setName("Max. write size (bytes)")
      .setDesc("Per write action via the ui-API. Between 1 KB and 10 MB.")
      .addText(text => {
        text.inputEl.type = "number";
        text.setValue(String(this.host.settings.maxWriteBytes))
          .onChange(value => {
            const parsed = Number(value);
            if (Number.isFinite(parsed)) {
              this.host.settings.maxWriteBytes = parsed;
              scheduleSave();
            }
          });
      });

    new Setting(containerEl)
      .setName("Confirm delete")
      .setDesc("Show a confirmation dialog before a widget moves a file to the trash.")
      .addToggle(toggle => toggle
        .setValue(!!this.host.settings.confirmDelete)
        .onChange(async value => {
          this.host.settings.confirmDelete = value;
          await this.host.saveSettings();
        }));

    containerEl.createEl("h3", { text: "Not a sandbox" });
    containerEl.createEl("p", {
      text: "Widget code can directly access app, require, your vault and the network. Review widgets you did not write yourself before running them."
    });
  }
}
