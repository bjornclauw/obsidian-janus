import { Modal, Notice, Setting } from "obsidian";
import type { App, ButtonComponent } from "obsidian";
import { errorMessage } from "./core";
import {
  bundleBytes,
  bundleRunsCode,
  installWidgetBundle,
  parseWidgetBundle
} from "./widget-install";
import type { WidgetBundle } from "./widget-install";

export interface InstallWidgetOptions {
  widgetsRoot: string;
  javaScriptEnabled: () => boolean;
}

export class InstallWidgetModal extends Modal {
  private bundle: WidgetBundle | null = null;
  private replace = false;
  private summaryEl!: HTMLElement;
  private installButton: ButtonComponent | undefined;

  constructor(app: App, private readonly options: InstallWidgetOptions) {
    super(app);
  }

  onOpen(): void {
    const { contentEl } = this;
    contentEl.empty();
    this.titleEl.setText("Install widget");
    contentEl.createEl("p", {
      text: "Paste a Janus widget bundle copied from the catalogue or another source you trust. Nothing is downloaded. Janus shows what it will write before you install."
    });

    const input = contentEl.createEl("textarea", { cls: "janus-install-input" });
    input.rows = 8;
    input.spellcheck = false;
    input.placeholder = '{"janusWidget": 1, "id": "...", "files": {...}}';
    input.addEventListener("input", () => this.update(input.value));

    this.summaryEl = contentEl.createDiv({ cls: "janus-modal-message" });

    new Setting(contentEl)
      .addButton(button => button.setButtonText("Cancel").onClick(() => this.close()))
      .addButton(button => {
        this.installButton = button;
        button.setButtonText("Install").setCta().setDisabled(true).onClick(() => {
          void this.install();
        });
      });
  }

  onClose(): void {
    this.contentEl.empty();
  }

  private update(text: string): void {
    this.summaryEl.empty();
    this.bundle = null;
    this.installButton?.setDisabled(true);
    if (!text.trim()) return;
    try {
      const bundle = parseWidgetBundle(text);
      this.bundle = bundle;
      const names = Object.keys(bundle.files);
      const kb = Math.max(1, Math.round(bundleBytes(bundle) / 1000));
      const exists = Boolean(this.app.vault.getAbstractFileByPath(`${this.options.widgetsRoot}/${bundle.id}`));
      this.summaryEl.createEl("p", {
        text: `${bundle.id}${bundle.version ? ` ${bundle.version}` : ""}: ${names.length} files, ${kb} KB. Writes to ${this.options.widgetsRoot}/${bundle.id}/.`
      });
      this.summaryEl.createEl("p", { text: names.join(", ") });
      if (bundleRunsCode(bundle)) {
        this.summaryEl.createEl("p", {
          text: this.options.javaScriptEnabled()
            ? "This widget runs code with full access to your vault. Install it only if you trust the source."
            : "This widget runs code. It stays inert until you enable JavaScript in settings."
        });
      }
      if (exists) {
        this.replace = false;
        new Setting(this.summaryEl)
          .setName("Replace existing widget")
          .setDesc("The current folder moves to the trash first.")
          .addToggle(toggle => toggle.setValue(false).onChange(value => {
            this.replace = value;
            this.installButton?.setDisabled(!value);
          }));
        return;
      }
      this.installButton?.setDisabled(false);
    } catch (error) {
      this.summaryEl.setText(errorMessage(error));
    }
  }

  private async install(): Promise<void> {
    const bundle = this.bundle;
    if (!bundle) return;
    this.installButton?.setDisabled(true);
    try {
      const result = await installWidgetBundle(this.app, bundle, this.options.widgetsRoot, this.replace);
      new Notice(`Janus: ${result.replaced ? "replaced" : "installed"} ${bundle.id}.`);
      this.close();
    } catch (error) {
      this.summaryEl.setText(errorMessage(error));
      this.installButton?.setDisabled(false);
    }
  }
}
