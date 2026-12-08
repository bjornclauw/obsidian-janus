import { Modal, Notice, setIcon, Setting } from "obsidian";
import type { App } from "obsidian";
import { patchKeyProblem } from "./core";
import { parseBlock } from "./janus-block";
import type { ConfigPatch } from "./janus-block";
import type { WidgetConfig } from "./types";

export interface ConfigEditorOptions {
  config: WidgetConfig;
  onSave: (patch: ConfigPatch) => Promise<boolean>;
}

interface ConfigRow {
  el: HTMLElement;
  key: HTMLInputElement;
  value: HTMLInputElement | HTMLTextAreaElement;
}

/** True when an inline or OpenUI block has a trailing `@config` marker. */
export function hasConfigSection(source: string): boolean {
  const block = parseBlock(String(source));
  if (block.mode !== "inline" && block.mode !== "openui") return false;
  return String(source).split(/\r?\n/).some(line => line.trim().toLowerCase() === "@config");
}

/** Only the entries that differ, with null for removed keys. */
export function diffConfig(before: WidgetConfig, after: Record<string, string>): ConfigPatch {
  const patch: ConfigPatch = {};
  for (const [key, value] of Object.entries(after)) {
    if (!(key in before) || String(before[key]) !== value) patch[key] = value;
  }
  for (const key of Object.keys(before)) {
    if (!(key in after)) patch[key] = null;
  }
  return patch;
}

export class ConfigEditorModal extends Modal {
  private rows: ConfigRow[] = [];
  private rowsEl!: HTMLElement;
  private errorEl!: HTMLElement;
  private saving = false;

  constructor(app: App, private readonly options: ConfigEditorOptions) {
    super(app);
  }

  onOpen(): void {
    this.titleEl.setText("Edit block config");
    const { contentEl } = this;
    const hasConfig = Object.keys(this.options.config).length > 0;
    contentEl.empty();
    contentEl.createEl("p", {
      cls: "janus-config-intro",
      text: hasConfig
        ? "Change values here. Existing keys are fixed by the widget; add an optional field or edit the block source to rename or remove a key."
        : "No config lines on this block. Widget-owned state is not shown here. Add an optional field, or edit the block source."
    });
    this.rowsEl = contentEl.createDiv({ cls: "janus-config-rows" });
    this.errorEl = contentEl.createDiv({
      cls: "janus-config-error",
      attr: { role: "alert", "aria-live": "polite" }
    });

    for (const [key, value] of Object.entries(this.options.config)) {
      this.addRow(key, String(value), false, true);
    }
    if (!this.rows.length) this.addRow("", "", false);

    new Setting(contentEl)
      .addButton(button => button.setButtonText("Add field").onClick(() => this.addRow("", "")))
      .addButton(button =>
        button
          .setButtonText("Save")
          .setCta()
          .onClick(() => {
            void this.save();
          })
      )
      .addButton(button => button.setButtonText("Cancel").onClick(() => this.close()));
  }

  onClose(): void {
    this.contentEl.empty();
  }

  private addRow(key: string, value: string, focus = true, lockKey = false): void {
    const row = this.createRow(key, value, lockKey);
    this.rows.push(row);
    this.rowsEl.append(row.el);
    if (focus) row.key.focus();
  }

  private createRow(key: string, value: string, lockKey: boolean): ConfigRow {
    const el = document.createElement("div");
    el.className = "janus-config-row";

    const keyInput = document.createElement("input");
    keyInput.type = "text";
    keyInput.className = "janus-config-key";
    keyInput.placeholder = "key";
    keyInput.value = key;
    keyInput.readOnly = lockKey;
    keyInput.setAttribute("aria-label", lockKey ? "Config key (read-only)" : "Config key");
    if (lockKey) keyInput.classList.add("is-locked");

    const multiline = value.includes("\n") || value.includes("\r");
    let valueInput: HTMLInputElement | HTMLTextAreaElement;
    if (multiline) {
      const area = document.createElement("textarea");
      area.rows = 3;
      el.classList.add("is-multiline");
      valueInput = area;
    } else {
      const input = document.createElement("input");
      input.type = "text";
      valueInput = input;
    }
    valueInput.className = multiline ? "janus-config-value janus-config-textarea" : "janus-config-value";
    valueInput.placeholder = "value";
    valueInput.value = value;
    valueInput.setAttribute("aria-label", "Config value");

    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "janus-config-remove";
    remove.setAttribute("aria-label", "Remove field");
    setIcon(remove, "trash");

    const row: ConfigRow = { el, key: keyInput, value: valueInput };
    if (lockKey) {
      el.append(keyInput, valueInput);
    } else {
      remove.addEventListener("click", () => {
        this.rows = this.rows.filter(item => item !== row);
        el.remove();
      });
      el.append(keyInput, valueInput, remove);
    }
    return row;
  }

  private async save(): Promise<void> {
    if (this.saving) return;
    const after: Record<string, string> = {};
    const seen = new Set<string>();

    for (const row of this.rows) {
      const key = row.key.value.trim();
      const value = row.value.value;
      if (!key) {
        if (value.trim()) {
          this.showError("A field needs a key.");
          row.key.focus();
          return;
        }
        continue;
      }
      if (patchKeyProblem(key)) {
        this.showError(`Invalid key: ${key}`);
        row.key.focus();
        return;
      }
      if (seen.has(key)) {
        this.showError(`Duplicate key: ${key}`);
        row.key.focus();
        return;
      }
      seen.add(key);
      after[key] = value;
    }

    const patch = diffConfig(this.options.config, after);
    if (!Object.keys(patch).length) {
      this.close();
      return;
    }

    this.saving = true;
    this.errorEl.textContent = "";
    try {
      const changed = await this.options.onSave(patch);
      this.close();
      new Notice(changed ? "Janus: config saved." : "Janus: config unchanged.");
    } catch (error) {
      this.showError(error instanceof Error ? error.message : String(error));
    } finally {
      this.saving = false;
    }
  }

  private showError(message: string): void {
    this.errorEl.textContent = message;
  }
}
