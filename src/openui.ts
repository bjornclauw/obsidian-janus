/**
 * OpenUI support is pack-driven.
 *
 * Janus core deliberately ships no OpenUI components, schemas or renderers.
 * The pack loader will read manifests and renderers from the vault. Until that
 * lands, an `@openui` block reports that component packs are unavailable.
 */
export interface OpenUiRenderResult {
  markup: string;
  errors: string[];
}

/** No core CSS: a component pack owns its own styles. */
export const JANUS_OPENUI_CSS = "";

export function renderOpenUi(_source: string): OpenUiRenderResult {
  return {
    markup: "",
    errors: [
      "OpenUI component packs are not available yet. Janus does not ship built-in OpenUI components."
    ]
  };
}
