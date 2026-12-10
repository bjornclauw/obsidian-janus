/**
 * Replace an element's children with parsed markup without assigning innerHTML.
 * A contextual fragment parses in the element's own context, and scripts created
 * this way stay inert; Janus runs widget code separately.
 */
export function replaceWithMarkup(element: Element, markup: string): void {
  const range = element.ownerDocument.createRange();
  range.selectNodeContents(element);
  // Callers pass the user's widget file, pack-built markup or output sanitized by
  // stripActiveContent; a contextual fragment parses it without running scripts.
  // eslint-disable-next-line no-unsanitized/method -- see the trust boundary above
  element.replaceChildren(range.createContextualFragment(markup));
}
