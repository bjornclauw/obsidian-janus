import { App, Modal, Setting } from "obsidian";

export class UiBridgeConfirmModal extends Modal {
  private readonly message: string;
  private readonly resolver: (value: boolean) => void;
  private settled = false;

  constructor(app: App, message: string, resolver: (value: boolean) => void) {
    super(app);
    this.message = message;
    this.resolver = resolver;
  }

  onOpen(): void {
    const { contentEl } = this;
    contentEl.empty();
    contentEl.createEl("p", { text: this.message });
    new Setting(contentEl)
      .addButton(button => button
        .setButtonText("Annuleren")
        .onClick(() => this.finish(false)))
      .addButton(button => button
        .setButtonText("Bevestigen")
        .setWarning()
        .onClick(() => this.finish(true)));
  }

  onClose(): void {
    this.contentEl.empty();
    if (!this.settled) {
      this.settled = true;
      this.resolver(false);
    }
  }

  private finish(value: boolean): void {
    if (this.settled) return;
    this.settled = true;
    this.resolver(value);
    this.close();
  }
}
