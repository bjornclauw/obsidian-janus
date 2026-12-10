import { HoverManager } from "./hover";

const CANDIDATE_SELECTOR = '[role="menu"],[role="dialog"],[role="alertdialog"]';
const OBSERVE_ATTRIBUTES = ["hidden", "style", "class", "role"];

const isNode = (value: unknown): value is Node =>
  typeof value === "object" && value !== null && "nodeType" in value;

export interface PortalSettings {
  closeMenusOnScroll: boolean;
  closeDialogsOnScroll: boolean;
}

interface PortalState {
  parent: Node;
  next: Node | null;
  style: string;
  active: HTMLElement | null;
  returnFocus: HTMLElement | null;
  /** performance.now() when the panel opened; scroll events created earlier must not close it. */
  openedAt: number;
}

/**
 * One listener set per document, attached only while a widget has a menu,
 * dialog or native panel open. It routes scroll, pointerdown, Escape and resize
 * to the portals that are active, so an idle note pays for none of it.
 */
class PortalManager {
  private readonly portals = new Set<WidgetPortal>();
  private listening = false;

  private readonly onScroll = (event: Event): void => {
    for (const portal of [...this.portals]) portal.handleScroll(event);
  };

  private readonly onResize = (): void => {
    for (const portal of [...this.portals]) portal.handleResize();
  };

  private readonly onPointerDown = (event: Event): void => {
    for (const portal of [...this.portals]) portal.handlePointerDown(event);
  };

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    if (event.key !== "Escape" || event.defaultPrevented) return;
    for (const portal of [...this.portals]) portal.handleEscape();
  };

  constructor(private readonly doc: Document) {}

  activate(portal: WidgetPortal): void {
    this.portals.add(portal);
    if (this.listening) return;
    this.listening = true;
    this.doc.addEventListener("scroll", this.onScroll, true);
    this.doc.addEventListener("pointerdown", this.onPointerDown, true);
    this.doc.addEventListener("keydown", this.onKeyDown);
    this.doc.defaultView?.addEventListener("resize", this.onResize);
  }

  deactivate(portal: WidgetPortal): void {
    this.portals.delete(portal);
    if (!this.listening || this.portals.size) return;
    this.listening = false;
    this.doc.removeEventListener("scroll", this.onScroll, true);
    this.doc.removeEventListener("pointerdown", this.onPointerDown, true);
    this.doc.removeEventListener("keydown", this.onKeyDown);
    this.doc.defaultView?.removeEventListener("resize", this.onResize);
  }
}

const managers = new WeakMap<Document, PortalManager>();

function portalManager(doc: Document): PortalManager {
  let manager = managers.get(doc);
  if (!manager) {
    manager = new PortalManager(doc);
    managers.set(doc, manager);
  }
  return manager;
}

const PORTALED_ATTRIBUTE = "data-janus-portaled";

// The layer styles itself and the elements moved into it from inside its own shadow root.
// !important keeps the priority inline styles had over page and widget CSS.
const PORTAL_LAYER_CSS =
  ":host{position:fixed !important;inset:0 !important;z-index:1000 !important;pointer-events:none !important;overflow:visible !important}\n" +
  `[${PORTALED_ATTRIBUTE}]{position:fixed !important;margin:0 !important;max-width:calc(100vw - 16px) !important;right:auto !important;bottom:auto !important;pointer-events:auto !important;z-index:1 !important}\n` +
  `[${PORTALED_ATTRIBUTE}][role=dialog],[${PORTALED_ATTRIBUTE}][role=alertdialog]{max-height:calc(100vh - 16px) !important;overflow:auto !important}\n`;

/**
 * Moves opt-in elements out of the widget's Shadow DOM while they are visible.
 * The element itself is moved, so its listeners and handlers keep working.
 * The layer and its listeners exist only while something is open.
 */
export class WidgetPortal {
  private readonly doc: Document;
  private readonly manager: PortalManager;
  private readonly hover: HoverManager;
  private readonly observer: MutationObserver;
  private readonly states = new Map<HTMLElement, PortalState>();
  private layer: HTMLDivElement | null = null;
  private layerRoot: HTMLDivElement | null = null;
  private layerObserver: MutationObserver | null = null;
  private scheduled = false;
  private hoverPending = false;
  private closed = false;
  private nativeOpen = false;
  private readonly onToggle = (): void => {
    this.refreshNative();
    this.updateActive();
  };

  constructor(
    private readonly host: HTMLElement,
    private readonly htmlEl: HTMLElement,
    private readonly shadow: ShadowRoot,
    private readonly css: string,
    private readonly getSettings: () => PortalSettings
  ) {
    this.doc = host.ownerDocument;
    this.manager = portalManager(this.doc);
    this.hover = HoverManager.for(this.doc);
    this.hover.register(host, shadow);
    this.observer = new MutationObserver(records => {
      if (records.some(record => record.type === "childList")) this.hoverPending = true;
      this.schedule();
    });
    this.observer.observe(this.htmlEl, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: OBSERVE_ATTRIBUTES
    });
    // The browser owns native popovers and dialogs; Janus only tracks whether
    // one is open so a note scroll can close it according to the settings.
    shadow.addEventListener("toggle", this.onToggle, true);
    shadow.addEventListener("close", this.onToggle, true);
    this.schedule();
  }

  destroy(): void {
    if (this.closed) return;
    this.closed = true;
    this.observer.disconnect();
    this.shadow.removeEventListener("toggle", this.onToggle, true);
    this.shadow.removeEventListener("close", this.onToggle, true);
    for (const el of Array.from(this.states.keys())) this.restore(el);
    this.releaseLayer();
    this.hover.unregister(this.host, this.shadow);
    this.manager.deactivate(this);
  }

  /** Reapply the hovered state after the host is moved or its content changes. */
  refreshHover(): void {
    this.hover.refresh();
  }

  /** The focused element inside the portal layer, for the widget's scoped root. */
  activeElement(): Element | null {
    return this.layer?.shadowRoot?.activeElement ?? null;
  }

  /** A moved element, for widget lookups that still use the scoped root. */
  query(selector: string): Element | null {
    return this.layerRoot?.querySelector(selector) ?? null;
  }

  queryAll(selector: string): Element[] {
    return this.layerRoot ? Array.from(this.layerRoot.querySelectorAll(selector)) : [];
  }

  handleScroll(event: Event): void {
    const target = event.target;
    if (isNode(target) && this.layer && this.layer.contains(target)) return;
    if (isNode(target) && this.layerRoot?.contains(target)) return;
    // A panel scrolling inside itself is not the note scrolling.
    if (event.composedPath().some(node => node instanceof HTMLElement && this.isOpenLayer(node))) return;

    // A scroll that was queued before a panel opened (a right-click that scrolled its
    // target into view, say) can be delivered afterwards; it must not close that panel.
    const since = event.timeStamp;
    const settings = this.getSettings();
    if (settings.closeMenusOnScroll) this.closeByRole(role => role === "menu", since);
    if (settings.closeDialogsOnScroll) this.closeByRole(role => role !== "menu", since);
  }

  handlePointerDown(event: Event): void {
    if (this.insideLayers(event)) return;
    this.closeAll();
  }

  /**
   * A phone keyboard resizes the viewport while someone types into a dialog;
   * closing then would make portalled forms unusable on mobile.
   */
  handleResize(): void {
    const active = this.activeElement();
    const typing = active !== null && active.instanceOf(HTMLElement) &&
      (active.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(active.tagName));
    if (typing) return;
    this.closeAll();
  }

  handleEscape(): void {
    if (!this.states.size) return;
    this.closeAll();
  }

  closeAll(): void {
    for (const el of Array.from(this.states.keys())) {
      el.hidden = true;
      this.restore(el);
    }
    this.afterChange();
  }

  private insideLayers(event: Event): boolean {
    const path = event.composedPath();
    if (this.layerRoot && path.includes(this.layerRoot)) return true;
    if (this.layer && path.includes(this.layer)) return true;
    return false;
  }

  private isOpenLayer(el: HTMLElement): boolean {
    if (this.states.has(el)) return true;
    if (el.tagName === "DIALOG") return el.hasAttribute("open");
    return el.hasAttribute("popover") && el.matches(":popover-open");
  }

  /** Close what is open and whose role matches: portalled and native panels. */
  private closeByRole(match: (role: string) => boolean, since = Infinity): void {
    for (const [el, state] of Array.from(this.states.entries())) {
      if (!match(el.getAttribute("role") ?? "")) continue;
      if (state.openedAt > since) continue;
      el.hidden = true;
      this.restore(el);
    }
    for (const el of this.openNative()) {
      const role = el.getAttribute("role") ?? (el.tagName === "DIALOG" ? "dialog" : "");
      if (!match(role)) continue;
      try {
        if (el.tagName === "DIALOG") (el as HTMLDialogElement).close();
        else (el as HTMLElement & { hidePopover(): void }).hidePopover();
      } catch {
        // The panel closed between the check and the call.
      }
    }
    this.afterChange();
  }

  private schedule(): void {
    if (this.scheduled || this.closed) return;
    this.scheduled = true;
    queueMicrotask(() => {
      this.scheduled = false;
      this.sync();
    });
  }

  private ensureLayer(): HTMLDivElement {
    if (this.layerRoot && this.layer) return this.layerRoot;

    const layer = this.doc.createElement("div");
    layer.className = "janus-portal-layer";

    const layerShadow = layer.attachShadow({ mode: "open" });
    const style = this.doc.createElement("style");
    style.textContent = PORTAL_LAYER_CSS + this.css;
    layerShadow.append(style);
    const root = this.doc.createElement("div");
    root.className = "janus-portal-root";
    layerShadow.append(root);
    (this.doc.body ?? this.doc.documentElement).append(layer);

    this.layer = layer;
    this.layerRoot = root;
    this.layerObserver = new MutationObserver(() => this.schedule());
    this.layerObserver.observe(root, {
      subtree: true,
      attributes: true,
      attributeFilter: ["hidden", "style", "class"]
    });
    return root;
  }

  private releaseLayer(): void {
    this.layerObserver?.disconnect();
    this.layerObserver = null;
    this.layer?.remove();
    this.layer = null;
    this.layerRoot = null;
  }

  private releaseLayerIfEmpty(): void {
    if (!this.layer || this.states.size) return;
    this.releaseLayer();
  }

  private openNative(): HTMLElement[] {
    const found: HTMLElement[] = [];
    for (const el of Array.from(this.htmlEl.querySelectorAll<HTMLElement>("[popover], dialog"))) {
      if (el.tagName === "DIALOG" ? el.hasAttribute("open") : el.matches(":popover-open")) found.push(el);
    }
    return found;
  }

  private refreshNative(): void {
    this.nativeOpen = this.openNative().length > 0;
  }

  /** Listen to the document only while something is open. */
  private updateActive(): void {
    if (!this.closed && (this.states.size > 0 || this.nativeOpen)) this.manager.activate(this);
    else this.manager.deactivate(this);
  }

  private afterChange(): void {
    this.refreshNative();
    this.releaseLayerIfEmpty();
    this.updateActive();
  }

  private visible(el: HTMLElement): boolean {
    if (el.hasAttribute("hidden")) return false;
    for (let node = el.parentElement; node && node !== this.htmlEl; node = node.parentElement) {
      if (node.hasAttribute("hidden")) return false;
    }
    const style = this.doc.defaultView?.getComputedStyle(el);
    if (style && (style.display === "none" || style.visibility === "hidden")) return false;
    return el.getClientRects().length > 0;
  }

  /** The browser owns popovers and native dialogs; Janus must not move them. */
  private isBrowserLayer(el: HTMLElement): boolean {
    return el.hasAttribute("popover") || el.tagName === "DIALOG";
  }

  private sync(): void {
    if (this.closed) return;

    for (const el of Array.from(this.htmlEl.querySelectorAll<HTMLElement>(CANDIDATE_SELECTOR))) {
      if (this.layerRoot?.contains(el)) continue;
      if (this.isBrowserLayer(el)) continue;
      if (this.states.has(el)) {
        if (!this.visible(el)) this.restore(el);
      } else if (this.visible(el)) {
        this.portal(el);
      }
    }

    for (const [el] of Array.from(this.states)) {
      if (!el.isConnected) {
        this.states.delete(el);
      } else if (!this.visible(el)) {
        this.restore(el);
      }
    }

    this.afterChange();
    if (this.hoverPending) {
      this.hoverPending = false;
      this.hover.refresh();
    }
  }

  private portal(el: HTMLElement): void {
    if (this.isBrowserLayer(el)) return;
    const rect = el.getBoundingClientRect();
    if (rect.width < 1 || rect.height < 1) return;

    const layerRoot = this.ensureLayer();
    const active = this.shadow.activeElement;
    const activeElement = active && typeof (active as HTMLElement).focus === "function"
      ? active as HTMLElement
      : null;
    const inside = activeElement ? el.contains(activeElement) : false;
    const state: PortalState = {
      parent: el.parentNode ?? this.htmlEl,
      next: el.nextSibling,
      style: el.getAttribute("style") ?? "",
      active: activeElement && inside ? activeElement : null,
      returnFocus: activeElement && !inside && activeElement.isConnected ? activeElement : null,
      openedAt: performance.now()
    };
    this.states.set(el, state);

    layerRoot.append(el);
    el.setAttribute(PORTALED_ATTRIBUTE, "");
    el.style.width = `${rect.width}px`;
    const role = el.getAttribute("role");
    if (role === "dialog" || role === "alertdialog") {
      el.style.height = `${rect.height}px`;
    }

    const width = el.offsetWidth;
    const height = el.offsetHeight;
    const margin = 8;
    const view = this.doc.defaultView;
    const maxLeft = Math.max(margin, (view?.innerWidth ?? rect.right) - width - margin);
    const maxTop = Math.max(margin, (view?.innerHeight ?? rect.bottom) - height - margin);
    el.style.left = `${Math.min(Math.max(margin, rect.left), maxLeft)}px`;
    el.style.top = `${Math.min(Math.max(margin, rect.top), maxTop)}px`;

    state.active?.focus({ preventScroll: true });
    this.updateActive();
  }

  private restore(el: HTMLElement): void {
    const state = this.states.get(el);
    if (!state) return;
    this.states.delete(el);

    if (state.parent.isConnected) {
      const next = state.next && state.next.parentNode === state.parent ? state.next : null;
      state.parent.insertBefore(el, next);
    } else {
      el.remove();
    }
    if (state.style) el.setAttribute("style", state.style);
    else el.removeAttribute("style");
    el.removeAttribute(PORTALED_ATTRIBUTE);

    const target = state.returnFocus;
    if (target && target.isConnected) {
      const active = this.doc.activeElement;
      const lost = !active || active === this.doc.body || active === this.layer || !!this.layer?.contains(active);
      if (lost) target.focus({ preventScroll: true });
    }
  }
}
