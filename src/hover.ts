const HOVER_CLASS = "janus-hover";

/**
 * Give widget CSS a second way to say "hovered" while Janus keeps the real
 * pointer state across a host move. The replacement keeps the specificity of
 * the original :hover selector because :is() takes the most specific argument.
 *
 * Compact media features such as `@media(hover:hover)` contain the same text
 * but are not selectors; rewriting them would make the media query invalid, so
 * the feature value is matched first and left alone.
 */
export function rewriteHoverSelectors(css: string): string {
  return css.replace(
    /(\((?:any-)?hover\s*:\s*)hover(?=\s*\))|:hover\b/gi,
    (_match: string, mediaPrefix: string | undefined) =>
      mediaPrefix ? `${mediaPrefix}hover` : `:is(:hover, .${HOVER_CLASS})`
  );
}

function isElement(value: EventTarget | Node | null): value is HTMLElement {
  return typeof value === "object" && value !== null &&
    "nodeType" in (value as Node) &&
    (value as Node).nodeType === 1 &&
    "classList" in (value as Element);
}

function deepElementFromPoint(root: Document | ShadowRoot, x: number, y: number): Element | null {
  let element = root.elementFromPoint(x, y);
  while (element?.shadowRoot) {
    const inner = element.shadowRoot.elementFromPoint(x, y);
    if (!inner || inner === element) break;
    element = inner;
  }
  return element;
}

/**
 * One pointer listener set per document. It keeps the last pointer position,
 * paints `.janus-hover` on the elements under it, and clears the class when the
 * pointer leaves the document.
 */
export class HoverManager {
  private static readonly all = new WeakMap<Document, HoverManager>();
  private readonly hosts = new Set<HTMLElement>();
  private readonly roots = new Set<ShadowRoot>();
  private readonly hovered = new Set<HTMLElement>();
  private attached = false;
  private x: number | null = null;
  private y: number | null = null;
  private frame = 0;

  static for(doc: Document): HoverManager {
    let manager = HoverManager.all.get(doc);
    if (!manager) {
      manager = new HoverManager(doc);
      HoverManager.all.set(doc, manager);
    }
    return manager;
  }

  private constructor(private readonly doc: Document) {}

  register(host: HTMLElement, root: ShadowRoot): void {
    this.hosts.add(host);
    this.roots.add(root);
    this.attach();
    this.refresh();
  }

  unregister(host: HTMLElement, root: ShadowRoot): void {
    this.hosts.delete(host);
    this.roots.delete(root);
    for (const element of Array.from(this.hovered)) {
      if (element === host || root.contains(element)) {
        element.classList.remove(HOVER_CLASS);
        this.hovered.delete(element);
      }
    }
    if (this.hosts.size) return;
    this.clear();
    this.detach();
  }

  /** Re-hit-test at the last pointer position, before the next paint. */
  refresh(): void {
    if (this.x === null || this.y === null) return;
    this.apply(this.hitChain(this.x, this.y));
  }

  private readonly onPointer = (event: PointerEvent): void => {
    this.x = event.clientX;
    this.y = event.clientY;
    this.apply(event.composedPath());
  };

  private readonly onScroll = (): void => {
    this.schedule();
  };

  private readonly onLeave = (): void => {
    this.x = null;
    this.y = null;
    this.clear();
  };

  private attach(): void {
    if (this.attached) return;
    this.attached = true;
    this.doc.addEventListener("pointermove", this.onPointer, true);
    this.doc.addEventListener("pointerdown", this.onPointer, true);
    this.doc.addEventListener("scroll", this.onScroll, true);
    this.doc.documentElement.addEventListener("pointerleave", this.onLeave);
    this.doc.defaultView?.addEventListener("blur", this.onLeave);
  }

  private detach(): void {
    if (!this.attached) return;
    this.attached = false;
    this.doc.removeEventListener("pointermove", this.onPointer, true);
    this.doc.removeEventListener("pointerdown", this.onPointer, true);
    this.doc.removeEventListener("scroll", this.onScroll, true);
    this.doc.documentElement.removeEventListener("pointerleave", this.onLeave);
    this.doc.defaultView?.removeEventListener("blur", this.onLeave);
    const view = this.doc.defaultView;
    if (this.frame && view) view.cancelAnimationFrame(this.frame);
    this.frame = 0;
  }

  private schedule(): void {
    if (this.frame || this.x === null) return;
    const view = this.doc.defaultView;
    if (!view) return;
    this.frame = view.requestAnimationFrame(() => {
      this.frame = 0;
      this.refresh();
    });
  }

  private apply(nodes: ArrayLike<EventTarget> | Element[]): void {
    const next = new Set<HTMLElement>();
    for (const node of Array.from(nodes)) {
      if (!isElement(node)) continue;
      if (this.hosts.has(node) || this.owns(node)) next.add(node);
    }

    for (const element of next) element.classList.add(HOVER_CLASS);
    for (const element of this.hovered) {
      if (!next.has(element)) element.classList.remove(HOVER_CLASS);
    }
    this.hovered.clear();
    for (const element of next) this.hovered.add(element);
  }

  private owns(element: HTMLElement): boolean {
    const root = element.getRootNode();
    return root.instanceOf(ShadowRoot) && this.roots.has(root);
  }

  private clear(): void {
    for (const element of this.hovered) element.classList.remove(HOVER_CLASS);
    this.hovered.clear();
  }

  private hitChain(x: number, y: number): Element[] {
    let element: Element | null = deepElementFromPoint(this.doc, x, y);
    const chain: Element[] = [];
    const seen = new Set<Element>();
    while (element && !seen.has(element)) {
      seen.add(element);
      chain.push(element);
      if (element.parentElement) {
        element = element.parentElement;
      } else {
        const root = element.getRootNode();
        element = root.instanceOf(ShadowRoot) ? root.host : null;
      }
    }
    return chain;
  }
}
