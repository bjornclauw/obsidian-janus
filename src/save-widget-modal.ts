import { ButtonComponent, Modal, Setting } from "obsidian";
import type { App } from "obsidian";
import { errorMessage } from "./core";
import type { InlineWidgetMeta } from "./save-widget";

export interface SaveWidgetModalOptions {
  meta: InlineWidgetMeta;
  canReplace: boolean;
  onSave: (meta: InlineWidgetMeta, replace: boolean) => Promise<void>;
}

export class SaveWidgetModal extends Modal {
  private readonly meta: InlineWidgetMeta;
  private readonly canReplace: boolean;
  private replace: boolean;
  private messageEl!: HTMLElement;
  private saveButton: ButtonComponent | undefined;

  constructor(app: App, private readonly options: SaveWidgetModalOptions) {
    super(app);
    this.meta = { ...options.meta };
    this.canReplace = options.canReplace;
    this.replace = options.canReplace;
  }

  onOpen(): void {
    const { contentEl } = this;
    contentEl.empty();
    this.titleEl.setText("Save inline block as widget");

    new Setting(contentEl)
      .setName("Widget id")
      .setDesc("Folder name under the Janus widgets folder. Letters, digits, _ and - only.")
      .addText(text => {
        text.inputEl.spellcheck = false;
        text.setValue(this.meta.id).onChange(value => {
          this.meta.id = value.trim();
        });
      });

    new Setting(contentEl)
      .setName("Title")
      .setDesc("Shown in the picker.")
      .addText(text => text
        .setPlaceholder("My widget")
        .setValue(this.meta.title)
        .onChange(value => {
          this.meta.title = value;
        }));

    new Setting(contentEl)
      .setName("Description")
      .setDesc("Optional picker description.")
      .addText(text => text
        .setValue(this.meta.description ?? "")
        .onChange(value => {
          this.meta.description = value;
        }));

    new Setting(contentEl)
      .setName("Icon")
      .setDesc("Optional emoji or short text for the picker.")
      .addText(text => text
        .setValue(this.meta.icon ?? "")
        .onChange(value => {
          this.meta.icon = value;
        }));

    if (this.canReplace) {
      new Setting(contentEl)
        .setName("Replace this code block")
        .setDesc("Replace the inline block with the new widget name; its @config lines are copied too.")
        .addToggle(toggle => toggle
          .setValue(this.replace)
          .onChange(value => {
            this.replace = value;
          }));
    } else {
      contentEl.createEl("p", {
        text: "Replacement is unavailable here; the inline block will stay as it is."
      });
    }

    this.messageEl = contentEl.createDiv({ cls: "janus-modal-message" });

    new Setting(contentEl)
      .addButton(button => button
        .setButtonText("Cancel")
        .onClick(() => this.close()))
      .addButton(button => {
        this.saveButton = button;
        button
          .setButtonText("Save")
          .setCta()
          .onClick(() => {
            void this.submit();
          });
      });
  }

  onClose(): void {
    this.contentEl.empty();
  }

  private async submit(): Promise<void> {
    this.messageEl.textContent = "";
    this.saveButton?.setDisabled(true);
    try {
      await this.options.onSave({ ...this.meta }, this.replace);
      this.close();
    } catch (error) {
      this.messageEl.textContent = errorMessage(error);
      this.saveButton?.setDisabled(false);
    }
  }
}
