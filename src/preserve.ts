/** A browser-owned layer (popover or dialog) that was open. */
export interface OpenLayer {
  el: HTMLElement;
  kind: "popover" | "modal" | "dialog";
}

/** Focus, selection, inner scroll and native layers captured before the note re-renders. */
export interface InteractionState {
  active: HTMLElement | null;
  selection: { start: number; end: number; direction: "forward" | "backward" | "none" } | null;
  range: Range | null;
  scroll: Array<{ el: HTMLElement; top: number; left: number }>;
  /** Native popovers and dialogs that were open. A detach closes them; they are opened again. */
  layers: OpenLayer[];
  capturedAt: number;
  /** The user deliberately moved focus away while the write was pending. */
  left: boolean;
}

type SelectionHost = ShadowRoot & { getSelection?: () => Selection | null };

const MAX_SCROLL_REGIONS = 20;

const isNode = (value: unknown): value is Node =>
  typeof value === "object" && value !== null && "nodeType" in value;

/** Descend through nested open shadow roots to the element that has focus. */
function deepActive(host: HTMLElement): HTMLElement | null {
  let root = host.shadowRoot;
  let active: HTMLElement | null = null;
  while (root) {
    const next = root.activeElement as HTMLElement | null;
    if (!next) break;
    active = next;
    root = next.shadowRoot;
  }
  return active && active !== host ? active : null;
}

export function insideHost(node: Node, host: HTMLElement): boolean {
  let current: Node | null = node;
  while (current) {
    if (current === host) return true;
    const root = current.getRootNode();
    current = root && "host" in root ? (root as ShadowRoot).host : null;
  }
  return false;
}

function allElements(root: ShadowRoot | Element, out: Element[] = []): Element[] {
  for (const element of Array.from(root.querySelectorAll("*"))) {
    out.push(element);
    if (element.shadowRoot) allElements(element.shadowRoot, out);
  }
  return out;
}

/** Popovers and dialogs that are open right now, in document order. */
export function captureLayers(host: HTMLElement): OpenLayer[] {
  const out: OpenLayer[] = [];
  const root = host.shadowRoot;
  if (!root) return out;
  for (const element of allElements(root)) {
    if (!(element instanceof HTMLElement)) continue;
    if (element.tagName === "DIALOG") {
      if (element.hasAttribute("open")) {
        out.push({ el: element, kind: element.matches(":modal") ? "modal" : "dialog" });
      }
    } else if (element.hasAttribute("popover") && element.matches(":popover-open")) {
      out.push({ el: element, kind: "popover" });
    }
  }
  return out;
}

function readSelection(active: HTMLElement): InteractionState["selection"] {
  if (active.tagName === "INPUT" || active.tagName === "TEXTAREA") {
    const field = active as HTMLInputElement | HTMLTextAreaElement;
    try {
      return {
        start: field.selectionStart ?? 0,
        end: field.selectionEnd ?? 0,
        direction: field.selectionDirection ?? "none"
      };
    } catch {
      return null;
    }
  }
  return null;
}

function readRange(active: HTMLElement, root: ShadowRoot | null): Range | null {
  if (!active.isContentEditable) return null;
  const host: SelectionHost | null = root;
  const selected = host?.getSelection?.() ?? active.ownerDocument.getSelection();
  if (!selected || selected.rangeCount === 0) return null;
  const range = selected.getRangeAt(0);
  if (!active.contains(range.startContainer) && active !== range.startContainer) return null;
  return range.cloneRange();
}

/** Capture the focus, selection and scroll a detach would lose. */
export function captureInteraction(host: HTMLElement): InteractionState | null {
  const root = host.shadowRoot;
  if (!root) return null;

  const active = deepActive(host);
  const selection = active ? readSelection(active) : null;
  const range = active ? readRange(active, root) : null;

  const scroll: InteractionState["scroll"] = [];
  for (const element of [host, ...allElements(root)]) {
    const top = (element as HTMLElement).scrollTop;
    const left = (element as HTMLElement).scrollLeft;
    if (typeof top !== "number" || typeof left !== "number") continue;
    if (!top && !left) continue;
    scroll.push({ el: element as HTMLElement, top, left });
    if (scroll.length >= MAX_SCROLL_REGIONS) break;
  }

  const layers = captureLayers(host);
  if (!active && !scroll.length && !layers.length) return null;
  return {
    active,
    selection,
    range,
    scroll,
    layers,
    capturedAt: Date.now(),
    left: false
  };
}

/**
 * A move that detaches the host closes its popovers and modal dialogs. Open
 * them again, in the same task, so no frame is painted without them.
 */
function reopenLayers(layers: OpenLayer[]): boolean {
  let reopened = false;
  for (const { el, kind } of layers) {
    if (!el.isConnected) continue;
    try {
      if (kind === "popover") {
        if (!el.matches(":popover-open")) {
          (el as HTMLElement & { showPopover(): void }).showPopover();
          reopened = true;
        }
      } else if (kind === "modal") {
        // A removed dialog keeps its `open` attribute but is no longer modal.
        const dialog = el as HTMLDialogElement;
        if (!dialog.matches(":modal")) {
          dialog.removeAttribute("open");
          dialog.showModal();
          reopened = true;
        }
      }
      // A non-modal dialog is an ordinary open element and survives the move.
    } catch {
      // The element changed under us (for example it can no longer open).
    }
  }
  return reopened;
}

function restoreSelection(active: HTMLElement, root: ShadowRoot, state: InteractionState): void {
  if (state.selection && (active.tagName === "INPUT" || active.tagName === "TEXTAREA")) {
    try {
      (active as HTMLInputElement).setSelectionRange(
        state.selection.start,
        state.selection.end,
        state.selection.direction
      );
    } catch {
      // The field type does not support selection.
    }
    return;
  }
  if (!state.range || !active.isContentEditable) return;
  const selected = (root as SelectionHost).getSelection?.() ?? hostDocument(active).getSelection();
  if (!selected) return;
  try {
    selected.removeAllRanges();
    selected.addRange(state.range);
  } catch {
    // The text changed under the saved range.
  }
}

function hostDocument(element: Element): Document {
  return element.ownerDocument;
}

/** Restore what the detach lost. A deliberate leave suppresses focus and selection. */
export function restoreInteraction(host: HTMLElement, state: InteractionState | null): void {
  if (!state) return;
  const root = host.shadowRoot;
  if (!root) return;

  const reopened = reopenLayers(state.layers);
  for (const item of state.scroll) {
    if (!item.el.isConnected || !insideHost(item.el, host)) continue;
    try {
      item.el.scrollTop = item.top;
      item.el.scrollLeft = item.left;
    } catch {
      // Best effort.
    }
  }

  if (state.left) return;
  const active = state.active;
  if (!active || !active.isConnected || !insideHost(active, host)) return;

  const doc = hostDocument(host);
  const current = deepActive(host);
  const documentActive = doc.activeElement;
  // Reopening a modal moves focus into it; the tracked field wins.
  const focusLost = reopened || (!current && (!documentActive || documentActive === doc.body || documentActive === host));
  if (focusLost) {
    try {
      active.focus({ preventScroll: true });
    } catch {
      // Best effort.
    }
  }

  if (deepActive(host) === active) restoreSelection(active, root, state);
}

interface FocusWatch {
  onPointerDown(event: Event): void;
  onKeyDown(event: KeyboardEvent): void;
}

/**
 * One document listener set for every pending focus watch, however many widgets
 * are writing. The per-widget focusout listener stays on its own shadow root.
 */
class FocusWatchHub {
  private static readonly all = new WeakMap<Document, FocusWatchHub>();
  private readonly watches = new Set<FocusWatch>();
  private attached = false;

  static for(doc: Document): FocusWatchHub {
    let hub = FocusWatchHub.all.get(doc);
    if (!hub) {
      hub = new FocusWatchHub(doc);
      FocusWatchHub.all.set(doc, hub);
    }
    return hub;
  }

  private constructor(private readonly doc: Document) {}

  private readonly onPointerDown = (event: Event): void => {
    for (const watch of Array.from(this.watches)) watch.onPointerDown(event);
  };

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    for (const watch of Array.from(this.watches)) watch.onKeyDown(event);
  };

  add(watch: FocusWatch): void {
    this.watches.add(watch);
    this.sync();
  }

  delete(watch: FocusWatch): void {
    this.watches.delete(watch);
    this.sync();
  }

  private sync(): void {
    const wanted = this.watches.size > 0;
    if (wanted === this.attached) return;
    this.attached = wanted;
    if (wanted) {
      this.doc.addEventListener("pointerdown", this.onPointerDown, true);
      this.doc.addEventListener("keydown", this.onKeyDown, true);
    } else {
      this.doc.removeEventListener("pointerdown", this.onPointerDown, true);
      this.doc.removeEventListener("keydown", this.onKeyDown, true);
    }
  }
}

/**
 * Watch a pending write for a deliberate focus change. A pointerdown outside,
 * Tab out, or focus moving to the rest of the note cancels focus restoration;
 * a move-induced detach does not.
 */
export function watchForFocusLeave(host: HTMLElement, state: InteractionState): () => void {
  const shadow = host.shadowRoot;
  if (!shadow || !state.active) return () => {};
  const doc = hostDocument(host);
  let timer: ReturnType<typeof setTimeout> | null = null;

  const later = (fn: () => void): void => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      fn();
    }, 0);
  };

  const check = (): void => {
    if (!host.isConnected) return;
    const active = deepActive(host);
    if (!active || active !== state.active) state.left = true;
  };

  const onPointerDown = (event: Event): void => {
    const target = event.target;
    if (isNode(target) && insideHost(target, host)) {
      later(check);
    } else {
      state.left = true;
    }
  };

  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.key !== "Tab") return;
    const target = event.target;
    if (isNode(target) && insideHost(target, host)) {
      later(check);
    } else {
      state.left = true;
    }
  };

  const onFocusOut = (event: Event): void => {
    const related = (event as FocusEvent).relatedTarget;
    if (isNode(related) && !insideHost(related, host)) {
      state.left = true;
      return;
    }
    if (!related) {
      const wasConnected = host.isConnected;
      later(() => {
        if (wasConnected && host.isConnected && !deepActive(host)) state.left = true;
      });
    }
  };

  const watch: FocusWatch = { onPointerDown, onKeyDown };
  const hub = FocusWatchHub.for(doc);
  hub.add(watch);
  shadow.addEventListener("focusout", onFocusOut, true);

  return () => {
    hub.delete(watch);
    shadow.removeEventListener("focusout", onFocusOut, true);
    if (timer) clearTimeout(timer);
    timer = null;
  };
}

/** Prefer the state-preserving move; append when either node is detached. */
export function moveHost(host: HTMLElement, into: HTMLElement): "moveBefore" | "append" {
  if (host.isConnected && into.isConnected) {
    const target = into as HTMLElement & { moveBefore?: (node: Node, child: Node | null) => void };
    if (typeof target.moveBefore === "function") {
      try {
        target.moveBefore(host, null);
        if (host.parentElement === into) return "moveBefore";
      } catch {
        // Fall back to the normal append.
      }
    }
  }
  into.append(host);
  return "append";
}
