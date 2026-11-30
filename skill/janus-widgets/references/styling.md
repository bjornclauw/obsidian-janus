# Widget styling and DOM

## Theme variables

Use Obsidian theme variables so light, dark and custom themes work:

| Purpose | Variables |
| --- | --- |
| Page and panels | `--background-primary`, `--background-secondary`, `--background-modifier-border`, `--background-modifier-hover` |
| Text | `--text-normal`, `--text-muted`, `--text-faint`, `--text-accent`, `--text-on-accent` |
| Actions | `--interactive-accent`, `--background-modifier-hover` |
| Status | `--color-green`, `--color-red`, `--color-orange`, `--text-error` |
| Fonts | `--font-text`, `--font-interface`, `--font-monospace` |
| Shape | `--radius-s`, `--radius-m`, `--radius-l` |

Do not hard-code hex colours. Do not lower text contrast with opacity below about .65.

## Shadow DOM

Each widget has its own Shadow DOM:

- `html`, `body` and `:host` styles work.
- `:root` does not work.
- IDs are scoped per widget, so `#app` is safe.
- The plugin injects `style.css` before the widget markup.
- The widget inherits the note width.

Use `root.querySelector()` or `document.getElementById()` to find elements inside the widget.

## Loading and `min-height`

Janus measures the rendered widget and reuses that height for the loading shell, so you normally do not need `min-height`.

- Add `min-height` to the block config only as an override for async or unusually tall widgets: `18rem`, `38rem`, `240px`.
- Without an explicit `min-height`, the skeleton uses a `4rem` minimum and the measured height once the widget has rendered.
- The skeleton has no animation or delay timer and is hidden in print and PDF export.
- It does not preserve focus, scroll or in-flight requests. A normal remount runs `script.js` again; restore temporary state from `ui.state` and durable values from frontmatter or block config.

## Layout

- Give the widget `width: 100%` and a max-width only when the content reads better narrower.
- Use flex or grid that works at narrow note widths.
- Reflow around 420–520px with a media query or container query.
- Avoid fixed heights; let the widget grow with its content.
- `position: fixed` is relative to the Obsidian window, not the widget. Avoid it.
- Use `box-sizing: border-box` for predictable sizing.
- Use a 1px border and 8–12px radius only for panels; page content can stay borderless.

## Type

- Use `--font-text` for widget content and `--font-interface` for controls.
- Use `--font-monospace` for paths, ids and code.
- Sizes in `rem` follow Obsidian's font-size setting.
- Keep labels legible; do not go below .55rem.
- Use weights to build hierarchy instead of many colours.

## Controls

- Use real `<button>` and `<input>` elements.
- Put controls that must not print in an element with `class="janus-no-print"`; Janus hides it in print and PDF export.
- One primary action per view; secondary actions can be quiet.
- A destructive action needs a label and, for delete or trash, a confirmation.
- Buttons and inputs need visible focus and a `title` or accessible label when icon-only.
- Do not use a div as a button when a button works.

## Accessibility

- Everything is reachable by keyboard.
- Focus is visible: a 2px outline or a clear focus ring.
- Meaning is never carried by colour alone; add a word or glyph.
- Icon-only controls need `aria-label`; do not rely on hover tooltips.
- Keep text readable in light and dark themes.
- Respect `prefers-reduced-motion` for non-essential animation.
- Text must not clip when the user increases Obsidian's font size.

## Local styles

- Named widgets can keep assets inside their own folder: `./assets/shared.css` resolves under the widget folder, so the folder can be copied to another vault or root.
- Use a vault-relative path such as `Janus/lib/shared.css` only for a library shared by several widgets.
- `../` is rejected; assets always stay inside the widget folder when you use `./`.
- Inline blocks use vault-relative asset paths.
- Remote stylesheets and fonts are rejected.
- Inline `<style>` in a widget `index.html` is ignored; use `style.css`.
- Inline blocks may embed `<style>` directly.
