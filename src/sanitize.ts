/**
 * Strips everything that can execute script from widget markup. Used when the global
 * "Enable JavaScript" permission is off, so markup and CSS still render but nothing runs.
 */

const URL_ATTRIBUTES = new Set(["href", "src", "xlink:href", "action", "formaction", "data", "poster", "srcset"]);
const BLOCKED_ELEMENTS = "script, object, embed, applet, base, meta[http-equiv]";

function isScriptUrl(value: string): boolean {
  // Browsers ignore ASCII whitespace and control characters inside the scheme.
  // eslint-disable-next-line no-control-regex -- stripping control characters from URL schemes is the point
  const compact = value.replace(/[\u0000- \u007f]+/g, "").toLowerCase();
  return compact.startsWith("javascript:") || compact.startsWith("vbscript:") || compact.startsWith("data:text/html");
}

export interface StrippedMarkup {
  markup: string;
  /** True when anything was removed, so the caller can tell the user. */
  stripped: boolean;
}

export function stripActiveContent(markup: string): StrippedMarkup {
  const doc = new DOMParser().parseFromString(`<body>${markup}</body>`, "text/html");
  let stripped = false;

  doc.body.querySelectorAll(BLOCKED_ELEMENTS).forEach(node => {
    node.remove();
    stripped = true;
  });

  doc.body.querySelectorAll("*").forEach(node => {
    for (const attr of Array.from(node.attributes)) {
      const name = attr.name.toLowerCase();
      const remove =
        name.startsWith("on") ||
        name === "srcdoc" ||
        (URL_ATTRIBUTES.has(name) && isScriptUrl(attr.value));
      if (!remove) continue;
      node.removeAttribute(attr.name);
      stripped = true;
    }
  });

  return { markup: doc.body.innerHTML, stripped };
}
