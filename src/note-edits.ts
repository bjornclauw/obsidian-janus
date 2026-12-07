/**
 * Fixed text edits for OpenUI tools. Each is a pure function over a note's content and is run
 * inside `janus.vault.process`, so it always sees the current file. They throw when the target
 * is not found, so a stale UI never silently does nothing.
 */

function fail(code: string, message: string): Error {
  return new Error(`${code}: ${message}`);
}

export function replaceText(content: string, find: string, replacement: string, all = false): string {
  if (!find) throw fail("ARGS_INVALID", "find must not be empty.");
  const first = content.indexOf(find);
  if (first === -1) throw fail("NOT_FOUND", `The text to replace was not found: ${find.slice(0, 60)}`);
  if (all) return content.split(find).join(replacement);
  return content.slice(0, first) + replacement + content.slice(first + find.length);
}

const TASK = /^(\s*(?:[-*+]|\d+[.)])\s+\[)([ xX])(\])/;

export interface ToggleTarget {
  /** 1-based line number. */
  line?: number;
  /** Text that exactly one task line contains. */
  text?: string;
  /** Set the checkbox instead of flipping it. */
  done?: boolean;
}

export function toggleTask(content: string, target: ToggleTarget): string {
  const lines = content.split("\n");
  let index = -1;
  if (target.line !== undefined) {
    index = Math.floor(target.line) - 1;
    if (!(index >= 0 && index < lines.length) || !TASK.test(lines[index])) {
      throw fail("NOT_FOUND", `Line ${target.line} is not a task.`);
    }
  } else if (target.text) {
    const matches = lines
      .map((line, i) => (TASK.test(line) && line.includes(target.text as string) ? i : -1))
      .filter(i => i >= 0);
    if (!matches.length) throw fail("NOT_FOUND", `No task contains: ${target.text.slice(0, 60)}`);
    if (matches.length > 1) throw fail("AMBIGUOUS", `${matches.length} tasks contain: ${target.text.slice(0, 60)}`);
    index = matches[0];
  } else {
    throw fail("ARGS_INVALID", "Give a line number or task text.");
  }
  lines[index] = lines[index].replace(TASK, (_match, before: string, mark: string, after: string) => {
    const checked = mark !== " ";
    const next = target.done === undefined ? !checked : target.done;
    return `${before}${next ? "x" : " "}${after}`;
  });
  return lines.join("\n");
}

const HEADING = /^(#{1,6})\s+(.*?)\s*#*\s*$/;
const FENCE = /^\s*(```|~~~)/;

/** Add text at the end of the section that starts at `heading`. */
export function insertUnderHeading(content: string, heading: string, text: string): string {
  const wanted = heading.replace(/^#+\s*/, "").trim();
  if (!wanted) throw fail("ARGS_INVALID", "heading must not be empty.");
  const lines = content.split("\n");
  let inFence = false;
  let start = -1;
  let level = 0;
  let end = lines.length;
  for (let i = 0; i < lines.length; i += 1) {
    if (FENCE.test(lines[i])) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;
    const match = HEADING.exec(lines[i]);
    if (!match) continue;
    if (start === -1) {
      if (match[2] === wanted) {
        start = i;
        level = match[1].length;
      }
    } else if (match[1].length <= level) {
      end = i;
      break;
    }
  }
  if (start === -1) throw fail("NOT_FOUND", `Heading not found: ${wanted}`);
  // Insert after the section's last non-blank line so blank lines before the next heading stay.
  let at = end;
  while (at > start + 1 && lines[at - 1].trim() === "") at -= 1;
  lines.splice(at, 0, ...text.replace(/\n+$/, "").split("\n"));
  return lines.join("\n");
}
