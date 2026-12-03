---
status: investigation
created: 2026-12-01
checked: 2026-12-01
---

# Card inline editing and file pickers

## Question

The cards (`vertical-cards`, `horizontal-cards`) edit a card in a 16-field dialog. Replace that modal with controls on the card itself: type title and text directly, change the image layout with icon buttons, and open a picker to choose a note or image.

Second question: should Janus provide an image picker to widgets?

The phrase "select another modal" is read here as "select another note". If it meant a picker that opens a different kind of modal, the picker analysis is the same; only the data the picker returns changes.

## Short answer

- **Inline editing is feasible**, but the hard constraint is not the UI. `janus.block.setConfig` writes the note and the block re-renders, so saving on every keystroke would destroy focus and the caret. Use an explicit edit mode with a draft and one save on **Done**.
- **Do not move all 16 fields onto the card.** Put title, text, image and image layout inline; keep width, colors, radius and row settings in the existing menu or one compact advanced panel.
- **The current image "picker" is a `<datalist>` of every image path.** It has no previews and no useful search. In this vault that is 1,795 images / 461 MB (checked 2026-12-01), so a thumbnail grid of the full vault is not viable.
- **Janus already exposes the data needed**: `janus.vault.listFiles`, `janus.vault.listNotes`, `janus.vault.getResourcePath`. What is missing is not data, it is a good chooser.
- **A narrow native picker is worth considering**, as one system surface like `janus.confirm`, not as a picker framework. Alternatively build a text-first picker inside the card with the existing data.
- **Do not add a Janus thumbnail grid or a form/modal builder.** That would be the layout/chrome growth the API rule forbids.

## What exists today

### Card data and save

A card is a `cardN` block-config line holding JSON. `serialize` writes `data` plus `width`; `save()` writes **all** cards and row settings in one `janus.block.setConfig(patch)` call (`vertical-cards/script.js:64-94`). The queue serialises writes, but every save still rewrites the note source.

### The editor

`openEditor` builds 16 fields: title, show title, show image, text (Markdown), image (vault file or URL), image side/size (horizontal only), image height, fit, position, radius, text alignment, vertical alignment, border color, title color, width (`script.js:620-648`). `openForm` renders them in the `cr-editor` panel, a `role="dialog"` that Janus floats (`script.js:535-608`).

Entry points: double-click on the card (`script.js:290-292`) and `Edit card` in the menu (`script.js:472`).

### The image field

The image input attaches a `<datalist>` containing every image path in the vault (`script.js:570-576`). `files()` caches `janus.vault.listFiles("")` (`script.js:105-112`); `findFile` resolves a name, path or wiki link (`script.js:114-123`); `imageUrl` turns the result into a resource URL (`script.js:125-130`).

That is a suggestion list, not a picker: no thumbnails, no folder filter, no recents, and the browser's substring filter over 1,795 paths.

### Interactions around the card

- double-click opens the editor;
- right-click opens the card menu;
- a resize handle sits between cards and on the last card's right edge;
- a `cr-more` button appears on hover/focus (`style.css:54-62`);
- the card itself is focusable (`tabIndex = 0`).

## Constraints that shape the design

### 1. Saving re-renders the widget

`janus.block.setConfig` updates the block config and Obsidian re-renders the note; the widget is rebuilt and `script.js` runs again (`docs/decisions/2026-11-30-static-block-config-and-normal-render-lifecycle.md:14-36`, `janus-widgets/references/lifecycle.md:40-77`). There is no focus or caret preservation across that rebuild. **(Superseded on 2026-12-02: a widget's own `setConfig` write keeps the widget mounted; see the update below.)**

**Consequence:** saving per keystroke or per field blur is not acceptable. Typing in the title, then tabbing to the text, would save and rebuild the widget between the two fields. Save once, on an explicit action.

**Update (2026-12-02):** a widget's own `janus.block.setConfig` write no longer rebuilds it. Janus moves the live widget into the re-rendered block and `script.js` does not run (`docs/decisions/2026-12-02-keep-widget-mounted-after-its-own-write.md`), so open menus, portalled dialogs and in-memory state survive. The widget still has to redraw what it changed. The prototype keeps one save on Done and the outside-click commit; per-field saving is now possible but is not needed for correctness.

**Correction (2026-12-02):** focus, caret and inner scroll position inside the widget did **not** survive at first; the host is detached before it is moved, and portalled dialogs kept focus only because they live outside the host. **Fixed later on 2026-12-02:** Janus captures and restores focus, selection and inner scroll, and the browser suite covers a non-portalled input. See [State preservation in live DOM adoption](2026-12-02-live-dom-adoption.md). Per-field saving can rely on the restore path for caret continuity; the old-first layout gap still argues for one save on Done.

### 2. Drafting needs `janus.state`

`janus.state` survives a config-triggered rebuild while the widget identity stays the same (`lifecycle.md:40-48`, `src/api.ts:727-773`). A draft plus an "editing card N" flag can be stored there, so an incidental re-render does not lose a half-typed card. Values are capped at 64 KB each and the store at 300 entries, which is ample for a card draft.

### 3. Typing must not reach the note editor

The current dialog stops `keydown`, `keyup`, `keypress`, `input`, `beforeinput`, `paste`, `copy`, `cut`, `mousedown`, `click` and `contextmenu` from escaping (`script.js:615-618`). Inline fields need the same guard, or typing will edit the note source behind the widget.

### 4. Double-click, drag and resize

- While editing, double-click inside a text field must select a word, not reopen the editor.
- The card menu on right-click must yield to the native text context menu inside inputs.
- Resizing during editing is fine, but pointer events in the editor must not start a card interaction.
- On touch, hover-only controls are unreachable; edit mode should show its controls without hover.

### 5. The data stays visible in the note

Card data lives in the block config. That is deliberate: the note remains the source of truth and a copied block stays self-contained. Moving card data to `Janus/data/cards.json` would remove the re-render problem (file writes do not rebuild the note), but it hides the data, breaks block portability and contradicts the accepted decision that `Janus/data` is for exports, not runtime settings. It is worth mentioning as an option, not as the recommendation.

Long text makes the `cardN` JSON line long and hard to read in source view. That is already true with the dialog; inline editing does not make it worse, but it is a reason not to add more fields to the same line.

### 6. Image browsing is the real performance problem

Checked in this vault on 2026-12-01: **1,795 image files, 461.4 MB, 2,930 notes**.

- `janus.vault.listFiles` returns every file synchronously as `FileInfo` (path, name, extension, size, mtime) (`src/api.ts:529-542`, `src/types.ts:32-38`).
- `janus.vault.getResourcePath` gives an `app://` URL for any file (`src/api.ts:304-308`); it does not create thumbnails.
- The Obsidian API exposes `getResourcePath` but no thumbnail generator (`node_modules/obsidian/obsidian.d.ts:2649`, `3305`; no `thumbnail` member).
- A grid of full-size images over 461 MB is not viable without search and a strict result cap; `loading="lazy"` helps but does not create thumbnails.

So the picker must be **search-first**: type a name or folder, get a short result list, preview one image at a time.

## Options for the editor

### A. Explicit edit mode on the card (recommended)

Double-click or a pencil button puts that one card into edit mode:

- the title bar becomes a single-line input;
- the body becomes an auto-growing textarea with the raw Markdown;
- the image gets a small overlay toolbar (choose image, fit, position, height/size, radius, side for horizontal, remove);
- a footer has **Done** and **Cancel**, or the card menu keeps a "Cancel edit";
- the rest of the row stays visible and interactive; only this card is in edit mode.

On input, update the local draft and store it in `janus.state`. On Done, write the card data once and call `save()`; the note re-renders and the card returns to display mode. Cancel discards the draft.

This is the closest fit to "type freely, use icon buttons, no modal". It is also the easiest to make reliable: one save, no focus restoration across a rebuild.

### B. Always-editable fields

Every title and text is a contenteditable or transparent input; image controls appear on hover.

This feels the most direct, but it is the most fragile: every click needs to distinguish "edit" from "open menu", every blur can trigger a save, and Markdown text in a contenteditable field is hard to keep faithful. Not recommended for the first version.

### C. Keep the dialog, improve the fields

Add a visual image picker and a note picker to the existing dialog. Least work, but it does not answer the request: editing still happens in a modal.

## Proposed inline editor

**Entry:** double-click the card, the menu item `Edit card`, or a pencil icon in the card's hover toolbar. Keyboard: Enter on a focused card could enter edit mode; Escape leaves it.

**Fields inline:**

| Field | Control |
| --- | --- |
| Title | raw input overlaid on the rendered title; the mirror stays in flow |
| Text | raw Markdown textarea overlaid on the rendered text; the mirror stays in flow |
| Image | the same image; picker and remove are floating icon buttons |
| Fit | floating icon button cycling cover → contain → fill → none |
| Position | floating 3×3 grid (center, edges, corners) |
| Height / width | floating icon panel with a range input |
| Radius | same floating panel |
| Image side (horizontal) | floating left/right icon |
| Text alignment | floating icon buttons |
| Note link | the same chip; in edit it opens the note picker |
| Hint | the same element; only its text changes |

**Saving:** none while typing. `Done` writes once; clicking outside the card also commits, so the raw editor does not stay visible after a click on the note. Store the draft and the editing index in `janus.state`; on remount, restore the draft and edit mode if the config still matches the draft's base.

**Multiline text:** block config is one line per key. Janus now encodes a string with newlines or surrounding whitespace as `@json "line one\nline two"` and decodes it for `context.config`, so the widget stores plain text and paragraphs/lists survive. The prototype keeps a small legacy decoder for values written before this platform change; after one save they use the `@json` marker.

**Keep the height identical:** the rendered title and text mirrors stay in the card's flow in both modes. The raw title/text inputs are absolute overlays on those mirrors, so they add no layout height and cannot make edit mode taller. On each input the mirrors are repainted from the draft, so the card height is always the height the final view will have. Markdown rendering can grow or shrink the card as content changes, but never because the mode changed. The raw source may scroll inside the rendered box when the Markdown is longer than its rendered result; that is the cost of exact parity.

**Markdown:** the card renderer is local widget code, not an API. It handles inline `**bold**`, `*italic*`, `` `code` ``, `==highlight==`, `~~strike~~`, `[[wiki links]]`, `[text](url)`, plus paragraphs, line breaks, lists and headings. The raw overlays keep the Markdown source; the mirrors show the rendered result. Links open the note or URL through `janus.navigation.open`/`window.open`.

**What stays in the existing menu:** add/duplicate/copy/move/delete, width presets, row settings. Add `Card settings` there for colors and the less-used options.

**Accessibility:** every icon gets `title` and `aria-label`; entry focuses the text at the end; Enter in the title moves to the text; Ctrl/Cmd+Enter or Done saves; Done returns focus to the card (a `focusCard` state flag after the rebuild); touch shows the controls in edit mode.

## Image picker

### Today

`<datalist>` with all image paths. Cheap to build, poor for 1,795 files, no visual preview.

### Build it in the widget

A `role="dialog"` (Janus floats it) with:

- a search input;
- results limited to image extensions, filtered by name/path, sorted by recent or path;
- the first ~24–48 matches rendered as a single-column list with one preview, or a grid with `loading="lazy"`;
- a "paste URL" field for remote images;
- Cancel, and a clear "Use this image" action.

Data comes from `janus.vault.listFiles("")` filtered by `extension`, and `janus.vault.getResourcePath` for the preview. This adds no Janus API and keeps the picker styled like the card.

Cost: the search/filter/keyboard/empty states are repeated in every widget that needs a picker, and the 461 MB vault is still decoded image by image.

### A native Janus picker

Obsidian provides `FuzzySuggestModal` and `SuggestModal` (`node_modules/obsidian/obsidian.d.ts:4935`, `9571`). A native picker could:

- search all vault files with Obsidian's own fuzzy matching;
- filter by `kind` (`image`, `note`) and folder;
- show a small preview of the highlighted image via `renderSuggestion`;
- return one vault path.

This is fast because it renders a text list, not 1,795 images.

Trade-offs:

- It is an **app-level modal**: it blocks the note while open. For a focused choice that is normal, but it is another modal in a flow that is trying to remove modals.
- It is a **UI helper**, which the API rule normally excludes.
- It needs its own modal implementation (or `FuzzySuggestModal`) and a preview; that is more than a one-line convenience but still far less than a picker framework.
- It returns a path only; the widget still renders and stores it.

Against the API rule: the rule allows a UI helper when the platform has no reasonable HTML equivalent and the helper cannot become a mini-framework. There is no HTML way to search the Obsidian vault's files with previews, and one `pickFile` call is not a framework. It is the same category as `janus.confirm` and `janus.notify`: a platform surface that Obsidian owns.

The counter-argument: the card picker is a widget concern, the data is already exposed, and a native picker is a modal. Adding it makes the API grow exactly where the project is trying to stay small.

### Recommendation

1. **Do not add a Janus thumbnail grid.** It would be a picker framework and it would perform badly on this vault.
2. **Add a data filter first**, not a picker: `janus.vault.listFiles(folder, { extensions: ["png", "jpg", ...] })` (or a small `listImages`). This is data, allowed by the rule, and makes a widget-built picker cheap.
3. **Prototype the widget picker** for the cards: search-first, a small result set, one preview. If it is good, no native API is needed.
4. **If two or three widgets need the same chooser**, add one narrow native `janus.pickFile({ kind: "image" | "note", folder? })` as a system surface, documented as an optional shortcut, not as the primary path. Keep it out of the main ladder.
5. **Do not add `janus.pickImage` and `janus.pickNote` separately**; one file/note chooser with a kind filter is the smaller surface.

## Note picker

The cards have no dedicated note/link field; text links are Markdown. If a card should open a note, add `data.link` (a vault path) and a link chip:

- the link icon opens the same picker with `kind: "note"`;
- `janus.vault.listNotes` already returns notes and metadata for a search list (`docs/widget-api.md`, `janus.vault.listNotes`);
- clicking the chip calls `janus.navigation.open(path)`;
- storing a path (not a wiki link) is unambiguous; resolve it through `findFile` when rendering for compatibility.

The same picker trade-off applies: native fuzzy suggester (fast, modal, one API) versus a widget-built search list (more code, no API).

## Janus API assessment

**Data already available**

- `janus.vault.listFiles` — all files, sync, with extension and mtime (`src/api.ts:529-542`).
- `janus.vault.listNotes` — notes with optional frontmatter fields.
- `janus.vault.getResourcePath` — renderable URL for images (`src/api.ts:304-308`).
- `janus.navigation.open` — open the chosen note.

**Missing, and worth adding as data**

- An `extensions` option on `listFiles` (or `listImages`). This avoids handing thousands of unrelated files to the widget and makes the intent explicit. It does not add UI.

**Missing, and not a data API**

- Search, preview, keyboard navigation, empty states: widget UI.
- A native chooser: a system surface, if justified.

**Do not add**

- `janus.modal`, `janus.form`, `janus.imageGrid`, `janus.pickImage` + `pickNote` as separate UI APIs.
- A thumbnail service; Obsidian exposes none, and generating thumbnails is a plugin-level feature with cache and storage concerns.

## Recommendation

1. Implement **Option A** on both cards: one editing card at a time, draft in `janus.state`, inline title/text, image toolbar for fit/position/height/size/side/radius, pickers for image/note, one save on Done.
2. Keep the existing menu for width/row/actions and put colors/advanced options in a compact `More` row or a menu section. Do not keep the 16-field dialog for common edits.
3. Build the **picker as a search-first widget dialog** with the existing data. Cap the results and preview one image at a time.
4. Add `listFiles({ extensions })` as a data convenience if the picker code needs it; do not add a picker UI to Janus yet.
5. Revisit a native `pickFile` only if the same chooser is needed in more than one widget and the widget version proves too slow. If added, one function, `kind` filter, documented as optional.

## Prototype plan

1. Split the card renderer so one card can render in display or edit mode without rebuilding the row.
2. Add the edit-mode draft and state (`janus.state`) with a base snapshot to detect external edits.
3. Title/text fields with the same event-stop guard as the dialog.
4. Image toolbar mutating the draft and re-rendering only that card (no `setConfig`).
5. Image picker dialog: search, capped results, one preview.
6. Note picker and `data.link` if wanted.
7. Save once on Done; restore focus to the card after the rebuild; Cancel restores the base.
8. Test: typing does not re-render; one save; focus after Done; mobile; a vault with 1,795 images; horizontal and vertical layouts.

## Prototype status

`Janus/widgets/inline-card/` is the first prototype of Option A: one card, inline title and text, an image toolbar, image and note pickers, a draft in `janus.state`, and one save on Done. It was checked in `test/inline-harness.html` with mocked Janus data and the real portal:

- typing produced **0** `setConfig` calls; Done produced **1**;
- the card height was identical in display and edit mode for the same content (100.28 px before and after entering edit); after adding an image and a note link it grew to 351.45 px, and the edit height and the view height were still identical; adding an image grew the card in both modes;
- Markdown renders in the view: bold, italic, code, wiki links and URLs are produced by the local renderer; the raw source keeps the Markdown; multiline text is stored with Janus's `@json "..."` marker so newlines survive the line-based format;
- the rendered title and text mirrors stay in flow and repaint from the draft; the raw inputs overlay them and add no height; the raw source scrolls inside if it is longer than the rendered text;
- multiline bold text and a Markdown list were saved and read back: 3 rendered blocks in the view, with the same height in edit and after Done (149.09 px; 400.27 px after adding the image and link); on the real plugin the platform stores the text as `@json "..."` and returns it decoded;
- the image picker and the note picker were portaled as `role="dialog"` and returned a path;
- fit, position and height updated the preview without writing;
- Cancel wrote nothing and restored the saved card;
- a second mount restored the draft from `janus.state`;
- the harness showed 3 images and 2 notes; the widget caps at 24 images and 30 notes.

Known gap: the image grid decodes full images. With 1,795 images and no thumbnail API, keep the result set small (search first), or use a native picker if the grid proves too heavy. The prototype caps at 24.

## Sources

- `C:\Users\Bjorn\Documents\werk-vault\Janus\widgets\vertical-cards\script.js` — save 64-94, image 125-130/235-252, card 223-295, menu 458-501, form 535-618, editor 620-648; horizontal-cards shares the code through `LAYOUT`/`HORIZONTAL`.
- `C:\Users\Bjorn\Documents\werk-vault\Janus\widgets\vertical-cards\style.css` — `.cr-more` 54-62, `.cr-form` 77, card/image rules 8-29.
- `C:\Users\Bjorn\Documents\GIT\obsidian-janus\src\api.ts` — `listFiles` 529-542, `getResourcePath` 304-308, state 727-773.
- `C:\Users\Bjorn\Documents\GIT\obsidian-janus\src\types.ts` — `FileInfo` 32-38.
- `C:\Users\Bjorn\Documents\GIT\obsidian-janus\docs\decisions\2026-11-30-static-block-config-and-normal-render-lifecycle.md` — re-render and state, 14-36.
- `C:\Users\Bjorn\Documents\GIT\janus-catalog\skills\janus-widgets\references\lifecycle.md` — re-renders 40-77.
- `C:\Users\Bjorn\Documents\GIT\janus-catalog\docs\widget-api.md` — vault API; `getResourcePath`, `listNotes`.
- `C:\Users\Bjorn\Documents\GIT\obsidian-janus\node_modules\obsidian\obsidian.d.ts` — `FuzzySuggestModal` 4935, `SuggestModal` 9571, `getResourcePath` 2649/3305; no thumbnail member.
- Obsidian API typings: <https://github.com/obsidianmd/obsidian-api/blob/master/obsidian.d.ts> (checked 2026-12-01).
- Vault size: 1,795 images / 461.4 MB / 2,930 notes (local count, 2026-12-01).

## What could become outdated

- Obsidian's file suggest and resource-path APIs, and any future thumbnail API.
- Janus block-config re-render behaviour and `janus.state` limits.
- The exact card code line numbers; the design points remain.
- The vault counts; a different vault changes the picker performance argument, not the re-render or focus constraints.
