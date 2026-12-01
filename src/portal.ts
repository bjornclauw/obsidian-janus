const CANDIDATE_SELECTOR = '[role="menu"],[role="dialog"],[role="alertdialog"]';
const OBSERVE_ATTRIBUTES = ["hidden", "style", "class", "role"];

const isNode = (value: unknown): value is Node =>
  typeof value === "object" && value !== null && "nodeType" in value;

interface PortalState {
  parent: Node;
  next: Node | null;
  style: string;
  active: HTMLElement | null;
  returnFocus: HTMLElement | null;
}

/**
 * Moves opt-in elements out of the widget's Shadow DOM while they are visible.
 * The element itself is moved, so its listeners and handlers keep working.
 */
export class WidgetPortal {
  private readonly doc: Document;
  private readonly layer: HTMLDivElement;
  private readonly layerRoot: HTMLDivElement;
  private readonly observer: MutationObserver;
  private readonly states = new Map<HTMLElement, PortalState>();
  private readonly onScroll: (event: Event) => void;
  private readonly onResize: () => void;
  private readonly onPointerDown: (event: Event) => void;
  private readonly onKeyDown: (event: KeyboardEvent) => void;
  private scheduled = false;
  private closed = false;

  constructor(
    host: HTMLElement,
    private readonly htmlEl: HTMLElement,
    private readonly shadow: ShadowRoot,
    css: string
  ) {
    this.doc = host.ownerDocument;
    this.layer = this.doc.createElement("div");
    this.layer.className = "janus-portal-layer";
    this.layer.style.cssText = "position:fixed;inset:0;z-index:1000;pointer-events:none;overflow:visible;";

    const layerShadow = this.layer.attachShadow({ mode: "open" });
    const style = this.doc.createElement("style");
    style.textContent = css;
    layerShadow.append(style);
    this.layerRoot = this.doc.createElement("div");
    this.layerRoot.className = "janus-portal-root";
    layerShadow.append(this.layerRoot);
    (this.doc.body ?? this.doc.documentElement).append(this.layer);

    this.observer = new MutationObserver(() => this.schedule());
    this.observer.observe(this.htmlEl, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: OBSERVE_ATTRIBUTES
    });
    this.observer.observe(this.layerRoot, {
      subtree: true,
      attributes: true,
      attributeFilter: ["hidden", "style", "class"]
    });

    this.onScroll = event => {
      const target = event.target;
      if (isNode(target) && (this.layer.contains(target) || this.layerRoot.contains(target))) return;
      this.closeMenus();
    };
    this.onResize = () => this.closeAll();
    this.onPointerDown = event => {
      const path = event.composedPath();
      if (path.includes(this.layerRoot)) return;
      if (isNode(event.target) && this.layer.contains(event.target)) return;
      this.closeAll();
    };
    this.onKeyDown = event => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      if (!this.states.size) return;
      this.closeAll();
    };
    this.doc.addEventListener("scroll", this.onScroll, true);
    this.doc.addEventListener("pointerdown", this.onPointerDown, true);
    this.doc.addEventListener("keydown", this.onKeyDown);
    this.doc.defaultView?.addEventListener("resize", this.onResize);
    this.schedule();
  }

  destroy(): void {
    if (this.closed) return;
    this.closed = true;
    this.observer.disconnect();
    this.doc.removeEventListener("scroll", this.onScroll, true);
    this.doc.removeEventListener("pointerdown", this.onPointerDown, true);
    this.doc.removeEventListener("keydown", this.onKeyDown);
    this.doc.defaultView?.removeEventListener("resize", this.onResize);
    for (const el of Array.from(this.states.keys())) this.restore(el);
    this.layer.remove();
  }

  /** The focused element inside the portal layer, for the widget's scoped root. */
  activeElement(): Element | null {
    return this.layer.shadowRoot?.activeElement ?? null;
  }

  /** A moved element, for widget lookups that still use the scoped root. */
  query(selector: string): Element | null {
    return this.layerRoot.querySelector(selector);
  }

  queryAll(selector: string): Element[] {
    return Array.from(this.layerRoot.querySelectorAll(selector));
  }

  private schedule(): void {
    if (this.scheduled || this.closed) return;
    this.scheduled = true;
    queueMicrotask(() => {
      this.scheduled = false;
      this.sync();
    });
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
      if (this.layerRoot.contains(el)) continue;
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
  }

  private portal(el: HTMLElement): void {
    if (this.isBrowserLayer(el)) return;
    const rect = el.getBoundingClientRect();
    if (rect.width < 1 || rect.height < 1) return;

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
      returnFocus: activeElement && !inside && activeElement.isConnected ? activeElement : null
    };
    this.states.set(el, state);

    this.layerRoot.append(el);
    el.style.position = "fixed";
    el.style.margin = "0";
    el.style.width = `${rect.width}px`;
    el.style.maxWidth = "calc(100vw - 16px)";
    el.style.right = "auto";
    el.style.bottom = "auto";
    el.style.pointerEvents = "auto";
    el.style.zIndex = "1";
    const role = el.getAttribute("role");
    if (role === "dialog" || role === "alertdialog") {
      el.style.height = `${rect.height}px`;
      el.style.maxHeight = "calc(100vh - 16px)";
      el.style.overflow = "auto";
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

    const target = state.returnFocus;
    if (target && target.isConnected) {
      const active = this.doc.activeElement;
      const lost = !active || active === this.doc.body || active === this.layer || this.layer.contains(active);
      if (lost) target.focus({ preventScroll: true });
    }
  }

  /** Menus are anchored to a trigger, so scrolling the note dismisses them. Dialogs stay. */
  private closeMenus(): void {
    for (const el of Array.from(this.states.keys())) {
      if (el.getAttribute("role") !== "menu") continue;
      el.hidden = true;
      this.restore(el);
    }
  }

  private closeAll(): void {
    for (const el of Array.from(this.states.keys())) {
      el.hidden = true;
      this.restore(el);
    }
  }
}
