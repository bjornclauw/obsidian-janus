import type { NoteInfo, PlainFrontmatter } from "./types";
import { text } from "./text";

/**
 * Filtering, sorting and paging for `janus.vault.query`. Pure functions over the notes that
 * `listNotes` returns, shared by HTML/JS widgets and OpenUI so both behave the same.
 */

export const MAX_QUERY_ROWS = 1000;
const MAX_FIELDS = 20;

export interface NoteQueryOptions {
  /** Defaults to true. */
  recursive?: boolean;
  /** Frontmatter fields to include in each row; at most 20. All fields when omitted. */
  fields?: string[];
  /** Keep notes carrying this tag (frontmatter `tags`/`tag`; a leading # is ignored). */
  tag?: string;
  /** Keep notes whose frontmatter equals every listed value; a list field matches when it contains the value. */
  where?: Record<string, unknown>;
  /** `name`, `path`, `date` or a frontmatter field. Notes without a value come last. */
  sortBy?: string;
  order?: "asc" | "desc";
  /** Defaults and caps at 1000. */
  limit?: number;
  offset?: number;
  dateField?: string;
  /** Inclusive YYYY-MM-DD. */
  from?: string;
  /** Inclusive YYYY-MM-DD. */
  to?: string;
  useFileName?: boolean;
}

export type NoteRow = { path: string; name: string; date?: string } & Record<string, unknown>;

export interface NoteQueryResult {
  rows: NoteRow[];
  /** Matches before `offset` and `limit`. */
  total: number;
}

function invalid(message: string): Error {
  return new Error(`OPTIONS_INVALID: ${message}`);
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function missing(value: unknown): boolean {
  return value === undefined || value === null || value === "";
}

function sameValue(actual: unknown, expected: unknown): boolean {
  if (Array.isArray(actual)) return actual.some(item => sameValue(item, expected));
  if (actual === expected) return true;
  if (missing(actual) || expected === undefined || expected === null) return false;
  return text(actual) === text(expected);
}

function hasTag(frontmatter: PlainFrontmatter, tag: string): boolean {
  const wanted = tag.replace(/^#/, "").toLowerCase();
  const raw = frontmatter.tags ?? frontmatter.tag;
  const list = Array.isArray(raw) ? raw : typeof raw === "string" ? raw.split(/[,\s]+/) : [];
  return list.some(item => String(item).replace(/^#/, "").toLowerCase() === wanted);
}

function compare(a: unknown, b: unknown): number {
  if (typeof a === "number" && typeof b === "number") return a - b;
  return String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: "base" });
}

function check(options: NoteQueryOptions): void {
  if (options.where !== undefined && !isPlainObject(options.where)) {
    throw invalid("where must be an object of frontmatter field values.");
  }
  if (options.fields !== undefined && (!Array.isArray(options.fields) || options.fields.some(item => typeof item !== "string"))) {
    throw invalid("fields must be a list of strings.");
  }
  for (const key of ["tag", "sortBy"] as const) {
    if (options[key] !== undefined && typeof options[key] !== "string") throw invalid(`${key} must be a string.`);
  }
  if (options.order !== undefined && options.order !== "asc" && options.order !== "desc") {
    throw invalid('order must be "asc" or "desc".');
  }
  for (const key of ["limit", "offset"] as const) {
    const value = options[key];
    if (value !== undefined && (typeof value !== "number" || !Number.isFinite(value))) {
      throw invalid(`${key} must be a number.`);
    }
  }
}

/**
 * Options for `listNotes` that fetch every field the query needs to filter and sort, even
 * when `fields` limits what the rows return.
 */
export function noteQueryListOptions(options: NoteQueryOptions): Record<string, unknown> {
  check(options);
  const list: Record<string, unknown> = {
    recursive: options.recursive,
    dateField: options.dateField,
    from: options.from,
    to: options.to,
    useFileName: options.useFileName
  };
  if (options.fields) {
    const needed = new Set(options.fields);
    for (const key of Object.keys(options.where ?? {})) needed.add(key);
    if (options.sortBy && options.sortBy !== "name" && options.sortBy !== "path" && options.sortBy !== "date") {
      needed.add(options.sortBy);
    }
    if (options.tag) {
      needed.add("tags");
      needed.add("tag");
    }
    if (needed.size > MAX_FIELDS) throw invalid(`a query can read at most ${MAX_FIELDS} frontmatter fields.`);
    list.fields = [...needed];
  }
  return list;
}

export function applyNoteQuery(notes: NoteInfo[], options: NoteQueryOptions): NoteQueryResult {
  check(options);
  const filters = Object.entries(options.where ?? {});
  let rows = notes.filter(note =>
    (!options.tag || hasTag(note.frontmatter, options.tag))
    && filters.every(([key, expected]) => sameValue(note.frontmatter[key], expected))
  );

  const sortBy = options.sortBy;
  if (sortBy) {
    const direction = options.order === "desc" ? -1 : 1;
    const valueOf = (note: NoteInfo): unknown =>
      sortBy === "name" ? note.name : sortBy === "path" ? note.path : sortBy === "date" ? note.date : note.frontmatter[sortBy];
    rows = [...rows].sort((a, b) => {
      const va = valueOf(a);
      const vb = valueOf(b);
      // Missing values stay last in both directions.
      if (missing(va) || missing(vb)) return missing(va) === missing(vb) ? 0 : missing(va) ? 1 : -1;
      return compare(va, vb) * direction;
    });
  }

  const total = rows.length;
  const offset = Math.max(0, Math.floor(options.offset ?? 0));
  const limit = Math.min(MAX_QUERY_ROWS, Math.max(0, Math.floor(options.limit ?? MAX_QUERY_ROWS)));
  const keep = options.fields ? new Set(options.fields) : null;
  return {
    total,
    rows: rows.slice(offset, offset + limit).map(note => {
      const row: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(note.frontmatter)) {
        if (!keep || keep.has(key)) row[key] = value;
      }
      // Identity fields win over frontmatter keys of the same name.
      row.path = note.path;
      row.name = note.name;
      if (note.date !== undefined) row.date = note.date;
      return row as NoteRow;
    })
  };
}
