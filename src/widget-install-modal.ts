import { Modal, Notice, Setting } from "obsidian";
import type { App, ButtonComponent } from "obsidian";
import { errorMessage } from "./core";
import { CAPABILITY_LABELS } from "./widget-audit";
import {
  bundleBytes,
  bundleRunsCode,
  installWidgetBundle,
  parseWidgetBundle
} from "./widget-install";
import type { WidgetBundle } from "./widget-install";
import { diffAudits, diffWidgetFiles, inspectFiles, inspectWidget, updateWidgetFiles } from "./widget-store";
import type { InstalledWidget } from "./widget-store";

export interface InstallWidgetOptions {
  widgetsRoot: string;
  javaScriptEnabled: () => boolean;
  approvals?: () => Record<string, string>;
  /** Only accept a bundle for this widget id (the Update button of the manager). */
  expectId?: string;
  onDone?: (id: string) => void;
}

const label = (flag: string): string => CAPABILITY_LABELS[flag] ?? flag;

export class InstallWidgetModal extends Modal {
  private bundle: WidgetBundle | null = null;
  private updating = false;
  private summaryEl!: HTMLElement;
  private installButton: ButtonComponent | undefined;
  private run = 0;

  constructor(app: App, private readonly options: InstallWidgetOptions) {
    super(app);
  }

  onOpen(): void {
    const { contentEl } = this;
    contentEl.empty();
    this.titleEl.setText(this.options.expectId ? `Update ${this.options.expectId}` : "Install widget");
    contentEl.createEl("p", {
      text: this.options.expectId
        ? "Paste a newer bundle for this widget. Janus shows what changes before it writes anything."
        : "Paste a Janus widget bundle copied from the catalogue or another source you trust. Nothing is downloaded. Janus shows what it will write before you install. A bundle for a widget you already have is shown as an update."
    });

    const input = contentEl.createEl("textarea", { cls: "janus-install-input" });
    input.rows = 8;
    input.spellcheck = false;
    input.placeholder = '{"janusWidget": 1, "id": "...", "files": {...}}';
    input.addEventListener("input", () => void this.update(input.value));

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

  private async update(text: string): Promise<void> {
    const run = ++this.run;
    this.summaryEl.empty();
    this.bundle = null;
    this.updating = false;
    this.installButton?.setDisabled(true);
    this.installButton?.setButtonText("Install");
    if (!text.trim()) return;
    try {
      const bundle = parseWidgetBundle(text);
      if (this.options.expectId && bundle.id !== this.options.expectId) {
        throw new Error(`BUNDLE_INVALID: this bundle is for "${bundle.id}", not "${this.options.expectId}".`);
      }
      const approvals = this.options.approvals?.() ?? {};
      const next = await inspectFiles(bundle.id, this.options.widgetsRoot, bundle.files, approvals);
      const exists = Boolean(this.app.vault.getAbstractFileByPath(`${this.options.widgetsRoot}/${bundle.id}`));
      const current = exists ? await inspectWidget(this.app, this.options.widgetsRoot, bundle.id, approvals) : null;
      if (run !== this.run) return;
      this.bundle = bundle;
      this.updating = exists;
      this.summaryEl.empty();
      if (current) this.describeUpdate(bundle, current, next);
      else this.describeInstall(bundle);
      this.installButton?.setButtonText(exists ? "Update" : "Install");
      this.installButton?.setDisabled(false);
    } catch (error) {
      if (run === this.run) this.summaryEl.setText(errorMessage(error));
    }
  }

  private describeInstall(bundle: WidgetBundle): void {
    const names = Object.keys(bundle.files);
    const kb = Math.max(1, Math.round(bundleBytes(bundle) / 1000));
    this.summaryEl.createEl("p", {
      text: `${bundle.id}${bundle.version ? ` ${bundle.version}` : ""}: ${names.length} files, ${kb} KB. Writes to ${this.options.widgetsRoot}/${bundle.id}/.`
    });
    this.summaryEl.createEl("p", { text: names.join(", ") });
    if (bundleRunsCode(bundle)) {
      this.summaryEl.createEl("p", {
        text: this.options.javaScriptEnabled()
          ? "This widget runs code. You are asked to approve it the first time it renders. Install it only if you trust the source."
          : "This widget runs code. It stays inert until you enable JavaScript in settings."
      });
    }
  }

  private describeUpdate(bundle: WidgetBundle, current: InstalledWidget, next: InstalledWidget): void {
    const diff = diffWidgetFiles(current.files, bundle.files);
    const audit = diffAudits(current.hasCode ? current.audit : null, next.audit);
    this.summaryEl.createEl("p", {
      text: `${bundle.id} is installed${current.version ? ` (${current.version})` : ""}. Update to ${bundle.version || "the pasted version"}:`
    });
    const lines: string[] = [];
    for (const name of diff.changed) lines.push(`changed: ${name}`);
    for (const name of diff.added) lines.push(`new: ${name}`);
    for (const name of diff.removed) lines.push(`removed (to trash): ${name}`);
    if (!lines.length) lines.push("No file differences.");
    const list = this.summaryEl.createEl("ul");
    for (const line of lines) list.createEl("li", { text: line });
    if (diff.unchanged.length) this.summaryEl.createEl("p", { text: `Unchanged: ${diff.unchanged.join(", ")}` });

    const access = this.summaryEl.createEl("ul");
    for (const flag of audit.addedCapabilities) {
      const item = access.createEl("li", { text: `Now also: ${label(flag)}` });
      if (["vaultDelete", "filesystem", "shell"].includes(flag)) item.addClass("janus-approval-severe");
    }
    for (const flag of audit.removedCapabilities) access.createEl("li", { text: `No longer: ${label(flag)}` });
    for (const host of audit.addedHosts) access.createEl("li", { text: `New host: ${host}` });
    for (const host of audit.removedHosts) access.createEl("li", { text: `Host removed: ${host}` });
    if (!access.childElementCount) {
      access.remove();
      this.summaryEl.createEl("p", { text: "Access found by the scan is unchanged." });
    }
    if (audit.riskBefore && audit.riskBefore !== audit.riskAfter) {
      this.summaryEl.createEl("p", { text: `Risk: ${audit.riskBefore} to ${audit.riskAfter}.` });
    }
    if (next.hasCode) {
      this.summaryEl.createEl("p", {
        text: current.fingerprint === next.fingerprint
          ? "The code is unchanged, so the current approval stays."
          : "The code changes, so the widget asks for approval again."
      });
    }
  }

  private async install(): Promise<void> {
    const bundle = this.bundle;
    if (!bundle) return;
    this.installButton?.setDisabled(true);
    try {
      if (this.updating) {
        const result = await updateWidgetFiles(this.app, this.options.widgetsRoot, bundle);
        new Notice(`Janus: updated ${bundle.id} (${result.written.length} written, ${result.removed.length} removed).`);
      } else {
        await installWidgetBundle(this.app, bundle, this.options.widgetsRoot);
        new Notice(`Janus: installed ${bundle.id}.`);
      }
      this.options.onDone?.(bundle.id);
      this.close();
    } catch (error) {
      this.summaryEl.setText(errorMessage(error));
      this.installButton?.setDisabled(false);
    }
  }
}
