import widgetTypes from "../types/janus-widgets.d.ts?raw";

/**
 * Prompt for AI models that write Janus HTML/CSS/JS widgets.
 *
 * The API reference is the shipped typings file, so the prompt cannot fall behind the
 * plugin. Vault facts (root, write policy, permissions, installed widgets) are filled in
 * from the live settings.
 */

export interface WidgetPromptWidget {
  id: string;
  title: string;
  description: string;
}

export interface WidgetPromptOptions {
  vaultRoot: string;
  /** Comma-separated lists, as stored in the settings. */
  writeFolders: string;
  writeExtensions: string;
  readExtensions: string;
  maxWriteBytes: number;
  confirmDelete: boolean;
  javaScriptEnabled: boolean;
  inlineEnabled: boolean;
  allowLocalAssets: boolean;
  widgets: WidgetPromptWidget[];
}

const FENCE = "```";
const MAX_LISTED_WIDGETS = 40;

/** A fenced block whose fence is longer than any backtick run inside it. */
function code(language: string, body: string): string {
  const longest = Math.max(0, ...(body.match(/`+/g) ?? []).map(run => run.length));
  const fence = "`".repeat(Math.max(3, longest + 1));
  return `${fence}${language}\n${body.trim()}\n${fence}`;
}

function list(value: string): string {
  const items = value.split(",").map(item => item.trim()).filter(Boolean);
  return items.length ? items.join(", ") : "(none)";
}

/** The typings without their leading usage comment, which is written for editors. */
function typings(): string {
  return widgetTypes.replace(/^\/\*\*[\s\S]*?\*\/\s*/, "").trim();
}

function environment(options: WidgetPromptOptions): string {
  const root = options.vaultRoot;
  const lines = [
    `- Janus folder: \`${root}\`. Named widgets live in \`${root}/widgets/<id>/\`; widget data belongs in \`${root}/data/\`.`,
    `- Widgets can write only inside: ${list(options.writeFolders)}. Writable file types: ${list(options.writeExtensions)}. Readable file types: ${list(options.readExtensions)}. A write may be at most ${options.maxWriteBytes} bytes.`,
    options.confirmDelete
      ? "- Deleting a file asks the user to confirm first."
      : "- Deleting a file moves it to the trash without asking.",
    options.javaScriptEnabled
      ? "- JavaScript is enabled in this vault, so widget scripts run."
      : "- JavaScript is currently DISABLED in this vault: scripts and event-handler attributes are removed, so only the HTML and CSS of a widget show. The user turns scripts on in Settings → Janus → JavaScript. Write the widget normally, and tell the user about this.",
    options.inlineEnabled
      ? "- Inline blocks are enabled."
      : "- Inline blocks are DISABLED in this vault: use a named widget.",
    options.allowLocalAssets
      ? "- Local classic assets (`<script src>`, `<link rel=\"stylesheet\">` to vault files) are allowed."
      : "- Local assets are DISABLED: keep all code in the widget's own files."
  ];
  if (options.widgets.length) {
    const shown = options.widgets.slice(0, MAX_LISTED_WIDGETS);
    const rest = options.widgets.length - shown.length;
    lines.push(
      `- Installed widgets (ids you must not reuse for a new widget): ${shown.map(widget => widget.id).join(", ")}${rest > 0 ? `, and ${rest} more` : ""}.`
    );
  } else {
    lines.push("- No widgets are installed yet.");
  }
  return lines.join("\n");
}

export function buildWidgetPrompt(options: WidgetPromptOptions): string {
  const root = options.vaultRoot;
  const sections: string[] = [];

  sections.push(`# Write a Janus widget for Obsidian

You write plain HTML, CSS and JavaScript that the Janus plugin renders inside an Obsidian note, in a Shadow DOM. There is no build step and no framework. The \`janus\` object is the API. Use only the methods in the typings below; never invent a method. Use normal web APIs for everything else. This is not DataviewJS.`);

  sections.push(`## This vault

${environment(options)}`);

  sections.push(`## Choose the surface first

Work down this list and stop at the first match:

1. Content that stays in the note: HTML and CSS only.
2. Show or hide in place: the \`hidden\` attribute.
3. Pick one value: a native \`<select>\`.
4. Floating list of actions: \`<div role="menu" hidden>\`.
5. Floating form or panel: \`<div role="dialog" hidden>\`.
6. Confirm or cancel question: \`<div role="alertdialog" hidden>\`.
7. Short hint: \`title\`. Rich tooltip or preview: \`popover\`.
8. App notice or native yes/no: \`janus.notify\` and \`janus.confirm\`.
9. Vault, frontmatter, metadata, state, events or block config: \`janus.*\`.

Janus moves visible \`role="menu"\`, \`role="dialog"\` and \`role="alertdialog"\` elements out of the widget, closes them on outside click, Escape and resize, and restores focus. Do not invent \`janus.menu\`, \`janus.modal\`, \`janus.toast\` or \`data-janus-layer\`; they do not exist.`);

  sections.push(`## Choose the shape

- One-off UI in one note: an inline block.
- Reused, configurable or picker-visible UI: a named widget.

### Inline block

${code("markdown", `${FENCE}janus
<div id="app">Loading…</div>
<style>
  #app { padding: 12px; }
</style>
<script>
  document.getElementById("app").textContent = "Today: " + janus.dates.today();
</script>
${FENCE}`)}

- The first line must start with an HTML tag (\`<div>\`, \`<style>\`, ...). Write one HTML fragment with embedded \`<style>\` and \`<script>\`. An optional \`@inline\` first line is also accepted.
- Optional config: a line \`@config\` after the code, then \`key: value\` lines. They appear in \`janus.context.config\`. Without \`@config\`, \`janus.block.setConfig\` fails with \`CONFIG_UNSUPPORTED\`.
- If the code contains triple backticks, fence the block with four or more backticks.
- Add \`chrome: none\` to the config to remove the Live Preview header.

### Named widget

${code("text", `${root}/widgets/<id>/
  index.html   markup only, plus <title>, <meta name="description"> and <meta name="icon"> for the picker
  style.css    styling
  script.js    logic, an IIFE`)}

- \`<id>\` starts with a letter or digit, then up to 47 letters, digits, \`_\` or \`-\`.
- \`index.html\` has no \`<script>\` or \`<style>\`; they would be ignored.
- The user inserts it in a note as a block whose first line is the id, optionally followed by \`key: value\` config lines:

${code("markdown", `${FENCE}janus
<id>
height: 340
${FENCE}`)}

Return every file complete, with no placeholders.`);

  sections.push(`## Script contract

${code("js", `((janus, root, host, document, window) => {
  // root: the widget's ShadowRoot. host: the element in the note.
  // document and window are scoped to the widget.
})(...)`)}

- \`root.querySelector(...)\` and \`document.getElementById(...)\` both search inside the widget.
- The markup is mounted before the script runs; \`DOMContentLoaded\` listeners fire immediately.
- \`html, body\` and \`:host\` work in CSS. \`:root\` does not. IDs are scoped per widget.
- Timers, animation frames and observers are cleaned up when the widget unloads; still call \`janus.onUnload\` for anything else, such as a \`fetch\` you can abort.`);

  sections.push(`## API reference (version 1)

These are the shipped typings. Every method is available as \`janus.<name>\`.

${code("ts", typings())}`);

  sections.push(`## How the vault calls behave

- \`janus.vault.query(folder, options)\` is the way to list notes: filter by \`tag\` or frontmatter \`where\`, \`sortBy\`, \`order\`, \`limit\`, \`offset\` and a date range, and get \`{rows, total}\`. A list field in \`where\` matches when it contains the value.
- \`janus.vault.listNotes\` returns \`[{path, name, frontmatter, date?}]\`. Use \`fields\` to limit frontmatter, and \`from\`/\`to\` (YYYY-MM-DD) to filter by the \`date\` frontmatter key or a date in the file name. Pass \`dateField\` for another key.
- Prefer \`query\` or \`listNotes\` plus \`readMany\` (at most 200 files) over a loop of \`read\` calls.
- \`stat\` returns \`null\` when the path is missing. \`create\` fails if the file exists.
- Use \`janus.vault.process(path, text => newText)\` to change a file: it works on the current content, so edits made elsewhere are kept. Use \`expectedMtime\` on \`write\`, \`writeJSON\`, \`append\` and \`prepend\` when you read first; a changed file throws \`CONFLICT\`, so reload and retry.
- \`janus.frontmatter.update(path?, patch)\` merges keys and deletes a key set to \`null\`. The path defaults to the note that holds the widget.
- Paths are vault-relative. Never write outside the write folders above.
- Use \`janus.requestUrl\` for network calls; it is not limited by CORS and works on mobile. \`fetch\` works for CORS-friendly APIs.
- \`janus.platform\` is \`"desktop"\` or \`"mobile"\`. Design for touch and narrow screens: there is no hover on a phone.`);

  sections.push(`## Live data, state and re-rendering

- Use \`janus.live(render)\` for anything that shows vault data: it runs \`render\` now and again, debounced, when notes change, never overlapping, and stops on unload. \`janus.live(render, { filter: { folder: "journal" } })\` limits it to one folder. Never write to the files a live callback depends on from inside it.
- Re-render by replacing content with \`replaceChildren()\` and \`textContent\`. Never put note content in \`innerHTML\`.
- Writing to the note that contains the widget rebuilds the block and runs \`script.js\` again. Variables do not survive that. Keep durable data in notes or \`${root}/data/*.json\`, and UI state in \`janus.state\` (in memory only, survives re-renders).
- \`janus.block.setConfig\` keeps the widget mounted and updates \`janus.context.config\` in place. Use it for small durable choices only.`);

  sections.push(`## Styling

- Use Obsidian variables: \`--background-primary\`, \`--background-secondary\`, \`--background-modifier-border\`, \`--text-normal\`, \`--text-muted\`, \`--text-accent\`, \`--interactive-accent\`, \`--text-on-accent\`, \`--color-green\`, \`--color-red\`, \`--color-orange\`, \`--font-text\`. Theme and light/dark changes then apply by themselves.
- Keep \`body\` background transparent so the note shows through. Avoid \`position: fixed\`.
- If you toggle \`hidden\`, add \`[hidden] { display: none !important; }\`.
- Wrap buttons and toolbars in \`<div class="janus-no-print">\`; Janus hides them in print and PDF.
- Janus measures the rendered height. Set \`min-height\` in the block config only for async or unusually tall widgets.
- Respect \`prefers-reduced-motion\`. Use semantic HTML and labels.`);

  sections.push(`## Portability and safety

- The widget must work on desktop and mobile. Node and Electron are not available to widgets: no \`require\`, \`process\`, \`Buffer\`, files outside the vault or shell commands. Do not use \`app\`.
- Scripts run with the same trust as DataviewJS; the \`janus\` API validates paths and write policy but is not a sandbox. Mention any network use to the user, and keep widgets offline when possible.
- Remote scripts and ES modules are not supported. Use vault-local classic scripts, or keep code in the widget.`);

  sections.push(`## Errors

Every \`janus\` error message starts with a code. Show the message to the user. For \`CONFLICT\`, reload the data before retrying.

\`PATH_INVALID\`, \`PATH_ESCAPE\`, \`PATH_HIDDEN\`, \`PATH_CONFLICT\`, \`PATH_IS_FOLDER\`, \`NOT_FOUND\`, \`ALREADY_EXISTS\`, \`ARGS_INVALID\`, \`OPTIONS_INVALID\`, \`EXTENSION_INVALID\`, \`READ_EXTENSION_DENIED\`, \`WRITE_EXTENSION_DENIED\`, \`WRITE_FOLDER_DENIED\`, \`WRITE_POLICY_INVALID\`, \`WRITE_TOO_LARGE\`, \`CONFLICT\`, \`CANCELLED\`, \`EVENT_INVALID\`, \`EVENT_HANDLER_INVALID\`, \`STATE_KEY_INVALID\`, \`STATE_VALUE_INVALID\`, \`STATE_VALUE_TOO_LARGE\`, \`JSON_INVALID\`, \`REQUEST_INVALID\`, \`REQUEST_TOO_LARGE\`, \`CONFIG_UNSUPPORTED\`, \`BLOCK_NOT_FOUND\`, \`WIDGET_FILE_MISSING\`.`);

  sections.push(`## Example: a live list

${code("js", `(() => {
  const list = root.querySelector("#list");
  async function render() {
    try {
      const { rows, total } = await janus.vault.query("Projects", {
        where: { status: "todo" },
        sortBy: "due",
        fields: ["status", "due"],
        limit: 20
      });
      list.replaceChildren(...rows.map(row => {
        const item = document.createElement("li");
        const link = document.createElement("a");
        link.textContent = row.name;
        link.addEventListener("click", () => janus.navigation.open(row.path).catch(error => janus.notify(error.message)));
        item.append(link);
        return item;
      }));
      root.querySelector("#count").textContent = total + " open";
    } catch (error) {
      list.textContent = "Error: " + error.message;
    }
  }
  janus.live(render, { filter: { folder: "Projects" } });
})();`)}

## Before you answer

1. The right shape: inline block or named widget, with a free id.
2. Every file is complete; \`index.html\` has no script or style.
3. \`script.js\` is an IIFE that uses \`janus\`, \`root\`, \`host\` and \`document\`.
4. Every \`janus\` call is awaited or has \`.catch\`, and errors reach the user.
5. Only the methods in the typings; no \`app\`, \`require\` or Node.
6. Note content goes through \`textContent\`.
7. Vault data uses \`janus.live\`; handlers never write to what they watch.
8. Controls are in \`janus-no-print\`; colors use Obsidian variables.
9. It works on a phone.`);

  return `${sections.join("\n\n")}\n`;
}
