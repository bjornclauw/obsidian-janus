import { Modal, Notice } from "obsidian";
import type { App } from "obsidian";
import { errorMessage } from "./core";
import type { JanusSettings } from "./types";
import { JanusConfirmModal } from "./confirm";
import { CAPABILITY_LABELS } from "./widget-audit";
import type { WidgetAudit } from "./widget-audit";
import { serializeWidgetBundle } from "./widget-install";
import { deleteWidget, inspectWidget, listWidgetIds } from "./widget-store";
import type { ApprovalStatus, InstalledWidget } from "./widget-store";

export interface WidgetManagerOptions {
  widgetsRoot: string;
  getSettings: () => JanusSettings;
  /** Store (or with null, remove) the approval for a widget id. */
  setApproval: (id: string, fingerprint: string | null) => Promise<void>;
  /** Notes showing this widget should render again. */
  onChanged: (id: string) => void;
  /** Open the install dialog; `expectId` limits it to updating that widget. */
  openInstall: (expectId: string | undefined, onDone: () => void) => void;
  openFile: (path: string) => void;
}

const STATUS_TEXT: Record<ApprovalStatus, string> = {
  approved: "Approved",
  changed: "Changed since approval",
  pending: "Not approved yet",
  "no-code": "No code"
};

export const SEVERE_CAPABILITIES = new Set(["vaultDelete", "filesystem", "shell"]);

/** Capability list, hosts and findings of an audit, as DOM. Shared by the card-style views. */
export function renderAudit(parent: HTMLElement, audit: WidgetAudit, maxNotes = 8): void {
  if (audit.capabilities.length) {
    const list = parent.createEl("ul");
    for (const flag of audit.capabilities) {
      const item = list.createEl("li", { text: CAPABILITY_LABELS[flag] ?? flag });
      if (SEVERE_CAPABILITIES.has(flag)) item.addClass("janus-approval-severe");
    }
  } else {
    parent.createEl("p", { text: "No vault, network or system access found." });
  }
  if (audit.hosts.length) parent.createEl("p", { text: `Hosts: ${audit.hosts.join(", ")}` });
  const notes = audit.findings.filter(finding => finding.level !== "info").slice(0, maxNotes);
  if (notes.length) {
    const list = parent.createEl("ul", { cls: "janus-approval-notes" });
    for (const note of notes) {
      list.createEl("li", { text: `${note.file}${note.line ? `:${note.line}` : ""} ${note.message}` });
    }
  }
}

export class WidgetManagerModal extends Modal {
  constructor(app: App, private readonly options: WidgetManagerOptions) {
    super(app);
  }

  onOpen(): void {
    this.modalEl.addClass("janus-manager");
    this.titleEl.setText("Widgets");
    void this.render();
  }

  onClose(): void {
    this.contentEl.empty();
  }

  private async render(): Promise<void> {
    const { contentEl } = this;
    const settings = this.options.getSettings();
    const ids = listWidgetIds(this.app, this.options.widgetsRoot);
    const widgets: InstalledWidget[] = [];
    for (const id of ids) widgets.push(await inspectWidget(this.app, this.options.widgetsRoot, id, settings.widgetApprovals));

    contentEl.empty();
    const top = contentEl.createDiv({ cls: "janus-manager-top" });
    top.createEl("span", { text: `${widgets.length} installed in ${this.options.widgetsRoot}/` });
    const install = top.createEl("button", { text: "Install widget", cls: "mod-cta" });
    install.addEventListener("click", () => this.options.openInstall(undefined, () => void this.render()));
    if (settings.requireWidgetApproval === false) {
      contentEl.createEl("p", {
        cls: "janus-approval-hint",
        text: "Review before run is off in settings, so approvals are not asked for."
      });
    }
    if (!widgets.length) contentEl.createEl("p", { text: "No widgets installed yet." });
    for (const widget of widgets) this.renderWidget(contentEl, widget);
  }

  private renderWidget(parent: HTMLElement, widget: InstalledWidget): void {
    const card = parent.createDiv({ cls: "janus-manager-item" });
    const head = card.createDiv({ cls: "janus-manager-head" });
    head.createEl("strong", { text: widget.id });
    if (widget.version) head.createEl("span", { cls: "janus-manager-version", text: widget.version });
    head.createEl("span", { cls: `janus-manager-status janus-status-${widget.status}`, text: STATUS_TEXT[widget.status] });
    if (widget.hasCode && widget.audit.risk !== "low") {
      head.createEl("span", {
        cls: `janus-manager-status janus-risk-${widget.audit.risk}`,
        text: widget.audit.risk === "high" ? "High risk" : "Review"
      });
    }

    const summary = widget.audit.capabilities.length
      ? widget.audit.capabilities.map(flag => CAPABILITY_LABELS[flag] ?? flag).join("; ")
      : widget.hasCode ? "No vault, network or system access found." : "HTML and CSS only.";
    card.createEl("p", { cls: "janus-manager-summary", text: summary });

    const details = card.createEl("details");
    details.createEl("summary", { text: "Details" });
    details.createEl("p", { text: `Files: ${Object.keys(widget.files).join(", ") || "none"}` });
    if (widget.hasCode) renderAudit(details, widget.audit, 20);

    const buttons = card.createDiv({ cls: "janus-approval-buttons" });
    const add = (label: string, run: () => void | Promise<void>, cta = false): void => {
      const button = buttons.createEl("button", { text: label });
      if (cta) button.addClass("mod-cta");
      button.addEventListener("click", () => {
        void (async () => {
          try {
            await run();
          } catch (error) {
            new Notice(`Janus: ${errorMessage(error)}`);
          }
        })();
      });
    };

    if (widget.hasCode && widget.status !== "approved") {
      add("Approve", async () => {
        await this.options.setApproval(widget.id, widget.fingerprint);
        this.options.onChanged(widget.id);
        await this.render();
      }, true);
    }
    if (widget.status === "approved") {
      add("Revoke", async () => {
        await this.options.setApproval(widget.id, null);
        this.options.onChanged(widget.id);
        await this.render();
      });
    }
    add("Edit", () => {
      this.options.openFile(widget.mainFile);
      this.close();
    });
    add("Update", () => this.options.openInstall(widget.id, () => void this.render()));
    add("Copy bundle", async () => {
      if (!navigator.clipboard?.writeText) {
        new Notice("Janus: clipboard access is unavailable.");
        return;
      }
      await navigator.clipboard.writeText(serializeWidgetBundle(widget.id, widget.version || "1.0.0", widget.files));
      new Notice(`Janus: bundle of ${widget.id} copied. Paste it into the catalogue submission form or Install widget.`);
    });
    add("Delete", async () => {
      const confirmed = await new Promise<boolean>(resolve => {
        new JanusConfirmModal(
          this.app,
          `Move widget "${widget.id}" to the trash? Notes that use it will show an error.`,
          resolve
        ).open();
      });
      if (!confirmed) return;
      await deleteWidget(this.app, this.options.widgetsRoot, widget.id);
      await this.options.setApproval(widget.id, null);
      this.options.onChanged(widget.id);
      await this.render();
    });
  }
}
