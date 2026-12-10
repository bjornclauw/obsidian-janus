import { App, Modal, Setting } from "obsidian";
import type { ButtonComponent } from "obsidian";

/**
 * `setDestructive` arrived in Obsidian 1.13, while the manifest still supports
 * 1.5. Use the current style when available and the old warning style otherwise.
 */
export function destructiveButton(button: ButtonComponent): ButtonComponent {
  if (typeof button.setDestructive === "function") {
    button.setDestructive();
  } else {
    button.setWarning();
  }
  return button;
}

export class JanusConfirmModal extends Modal {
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
        .setButtonText("Cancel")
        .onClick(() => this.finish(false)))
      .addButton(button => destructiveButton(button)
        .setCta()
        .setButtonText("Confirm")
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
