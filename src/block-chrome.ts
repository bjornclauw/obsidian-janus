import { setIcon } from "obsidian";
import type { WidgetConfig } from "./types";

export type ChromeStatus = "idle" | "ok" | "error";

/** `chrome: none` opts a block out of the Live Preview header. */
export function chromeEnabled(config: WidgetConfig): boolean {
  return String(config.chrome ?? "").trim().toLowerCase() !== "none";
}

type ChromeBlock =
  | { mode: "inline" }
  | { mode: "openui" }
  | { mode: "widget"; widget: string };

/** The header identity value: `block` for inline blocks, `OpenUI` for OpenUI blocks, the widget id otherwise. */
export function blockLabel(block: ChromeBlock): string {
  if (block.mode === "inline") return "block";
  if (block.mode === "openui") return "OpenUI";
  return block.widget;
}

/** The label column: `inline` for inline blocks, `openui` for OpenUI blocks. */
export function blockKind(block: ChromeBlock): string {
  if (block.mode === "inline") return "inline";
  if (block.mode === "openui") return "openui";
  return "widget";
}

export interface BlockChrome {
  root: HTMLElement;
  actions: HTMLElement;
  setStatus: (status: ChromeStatus) => void;
  setAssets: (paths: string[]) => void;
  setError: (message: string) => void;
}

function createBadge(icon: string, text: string, title: string, isError = false): HTMLElement {
  const badge = document.createElement("span");
  badge.className = isError ? "janus-block-badge is-error" : "janus-block-badge";

  const iconEl = document.createElement("span");
  iconEl.className = "janus-block-badge-icon";
  setIcon(iconEl, icon);

  const label = document.createElement("span");
  label.textContent = text;

  badge.append(iconEl, label);
  badge.setAttribute("aria-label", isError ? `Error: ${title}` : `${text}: ${title}`);
  return badge;
}

/**
 * Build the Live Preview header outside the widget Shadow DOM.
 * CSS shows it only inside the Live Preview view and hides it in print.
 */
export function createBlockChrome(el: HTMLElement, label: string, kindLabel = "widget"): BlockChrome {
  const root = document.createElement("div");
  root.className = "janus-block-chrome";
  root.dataset.state = "idle";

  const dot = document.createElement("span");
  dot.className = "janus-block-dot";
  dot.setAttribute("aria-hidden", "true");

  const kind = document.createElement("span");
  kind.className = "janus-block-kind";
  kind.textContent = kindLabel;

  const divider = document.createElement("span");
  divider.className = "janus-block-divider";
  divider.setAttribute("aria-hidden", "true");

  const name = document.createElement("span");
  name.className = "janus-block-name";
  name.textContent = label;

  const badges = document.createElement("span");
  badges.className = "janus-block-badges";

  const spacer = document.createElement("span");
  spacer.className = "janus-block-spacer";

  const actions = document.createElement("span");
  actions.className = "janus-block-actions";

  root.append(dot, kind, divider, name, badges, spacer, actions);

  let assets: string[] = [];
  let error = "";

  const renderBadges = (): void => {
    badges.replaceChildren();
    if (error) {
      badges.append(createBadge("alert-triangle", "Error", error, true));
    }
    if (assets.length) {
      const text = `${assets.length} asset${assets.length === 1 ? "" : "s"}`;
      badges.append(createBadge("paperclip", text, assets.join("\n")));
    }
  };

  el.prepend(root);

  return {
    root,
    actions,
    setStatus(status) {
      root.dataset.state = status;
    },
    setAssets(paths) {
      assets = [...new Set(paths.filter(Boolean))];
      renderBadges();
    },
    setError(message) {
      error = message || "The block failed to render.";
      root.dataset.state = "error";
      renderBadges();
    }
  };
}
