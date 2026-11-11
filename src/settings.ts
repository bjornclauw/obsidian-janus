import { App, Plugin, PluginSettingTab, Setting } from "obsidian";
import type { UiBridgeSettings } from "./types";

export interface SettingsHost extends Plugin {
  settings: UiBridgeSettings;
  saveSettings(): Promise<void>;
}

export class UiBridgeSettingTab extends PluginSettingTab {
  private readonly host: SettingsHost;

  constructor(app: App, host: SettingsHost) {
    super(app, host);
    this.host = host;
  }

  display(): void {
    const { containerEl } = this;
    containerEl.empty();
    containerEl.createEl("h2", { text: "UI Bridge" });
    containerEl.createEl("p", {
      text: "Widgets draaien met volledige Obsidian-rechten, net als DataviewJS. Gebruik alleen code die je vertrouwt. De instellingen hieronder beperken alleen schrijfacties via de ui-API."
    });

    let saveTimer: ReturnType<typeof setTimeout> | undefined;
    const scheduleSave = (): void => {
      if (saveTimer !== undefined) clearTimeout(saveTimer);
      saveTimer = setTimeout(() => {
        void this.host.saveSettings();
      }, 400);
    };

    new Setting(containerEl)
      .setName("Schrijfmappen")
      .setDesc("Komma- of regelgescheiden mappen waarbinnen widgets via de ui-API mogen schrijven. Leeg = hele vault. Verborgen mappen (.obsidian, .trash, …) zijn altijd geblokkeerd.")
      .addTextArea(text => text
        .setPlaceholder("journal, _UI/data")
        .setValue(String(this.host.settings.writeFolders ?? ""))
        .onChange(value => {
          this.host.settings.writeFolders = value;
          scheduleSave();
        }));

    new Setting(containerEl)
      .setName("Schrijfbare extensies")
      .setDesc("Komma-gescheiden lijst voor schrijfacties via de ui-API. Standaard alleen tekst- en dataformaten; voeg js/css/html toe als je widgets via de API wilt laten genereren.")
      .addText(text => text
        .setPlaceholder("md,txt,json,csv")
        .setValue(String(this.host.settings.writeExtensions ?? ""))
        .onChange(value => {
          this.host.settings.writeExtensions = value;
          scheduleSave();
        }));

    new Setting(containerEl)
      .setName("Leesbare extensies")
      .setDesc("Komma-gescheiden lijst van bestandstypes die widgets via vault.read mogen lezen.")
      .addText(text => text
        .setValue(String(this.host.settings.readExtensions ?? ""))
        .onChange(value => {
          this.host.settings.readExtensions = value;
          scheduleSave();
        }));

    new Setting(containerEl)
      .setName("Max. schrijfgrootte (bytes)")
      .setDesc("Per schrijfactie via de ui-API. Tussen 1 KB en 10 MB.")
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
      .setName("Bevestig verwijderen")
      .setDesc("Toon een bevestigingsdialoog voordat een widget een bestand naar de prullenbak verplaatst.")
      .addToggle(toggle => toggle
        .setValue(!!this.host.settings.confirmDelete)
        .onChange(async value => {
          this.host.settings.confirmDelete = value;
          await this.host.saveSettings();
        }));

    containerEl.createEl("h3", { text: "Geen sandbox" });
    containerEl.createEl("p", {
      text: "Widgetcode kan rechtstreeks bij app, require, je vault en het netwerk. Review widgets die je niet zelf hebt geschreven voordat je ze uitvoert."
    });
  }
}
