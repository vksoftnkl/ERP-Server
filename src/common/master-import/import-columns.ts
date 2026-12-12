import type { ImportCheckColumn, ImportColumnKind } from './import-types';

/**
 * Customer Import plan rev 3 §5.1 / §5.2 — a master's column list, and the header matcher. The
 * reader matches columns by header, so a file may drop or reorder columns; only the name column
 * must be there.
 */
export interface ImportColumnSpec {
  /** The save DTO key (cusName …). */
  key: string;
  /** The header written in the template (the client label when there is one). */
  header: string;
  /** Other headers that read as this column: the standard name, the card label, the DTO key. */
  aliases: string[];
  kind: ImportColumnKind;
  maxLength?: number;
  /** Exactly this many characters (PIN 6, Aadhaar 12). */
  exactLength?: number;
  /** In the template even when hidden on the card (decision 16). */
  always: boolean;
  /** Must be typed (only the name); "required" columns of the save take a default when blank. */
  mustType: boolean;
  /** The save needs a value (blank = the default template, else an error). */
  required: boolean;
  /** Hidden on the card here: not in the template, and a file's column is not read. */
  hidden: boolean;
}

/** Headers every import knows and ignores: the problem file's own two columns. */
export const IGNORED_HEADERS = ['problem', 'row'];

/**
 * How a header is compared: case and spaces ignored, a trailing '*' and any '(…)' dropped
 * ("Customer name *" = "customer name", "GSTIN (optional)" = "gstin").
 */
export function headerKey(text: string | null | undefined): string {
  return (text ?? '')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\*/g, ' ')
    .replace(/[_\s]+/g, ' ')
    .trim()
    .toLowerCase();
}

/**
 * Review N6: the header with its '(…)' KEPT (case, spaces and a '*' still ignored), so two
 * columns told apart only by a bracket — "Phone (Office)", "Phone (Mobile)" — stay apart.
 */
export function headerFullKey(text: string | null | undefined): string {
  return (text ?? '')
    .replace(/\*/g, ' ')
    .replace(/[_\s]+/g, ' ')
    .replace(/\s*\(\s*/g, ' (')
    .replace(/\s*\)/g, ')')
    .trim()
    .toLowerCase();
}

export interface HeaderMatch {
  /** File column index → the column it reads. */
  byIndex: Map<number, ImportColumnSpec>;
  /** The DTO keys found in the file. */
  found: Set<string>;
  /** The first header that names a column already matched, as typed; null when none. */
  twice: string | null;
  /** Headers that are no column of the master, as typed. */
  unknown: string[];
  /** Hidden columns the file still has (read for a note only), by their header as typed. */
  hidden: string[];
}

/**
 * Matches a file's header row against the columns (visible and hidden). A header twice is
 * reported (the caller refuses the file); an unknown header becomes a note; a hidden column's
 * header is recognised but its cells are not read.
 */
export function matchHeaders(fileHeaders: readonly string[], specs: readonly ImportColumnSpec[]): HeaderMatch {
  // Review N6: the full header first; the form without '(…)' only when nothing matches in full,
  // and never when it names two different columns ("Phone" for "Phone (Office)" / "(Mobile)").
  const full = new Map<string, ImportColumnSpec>();
  const stripped = new Map<string, ImportColumnSpec | null>();
  for (const spec of specs) {
    for (const name of [spec.header, spec.key, ...spec.aliases]) {
      const fullKey = headerFullKey(name);
      if (fullKey && !full.has(fullKey)) {
        full.set(fullKey, spec);
      }
      const key = headerKey(name);
      if (key) {
        const had = stripped.get(key);
        stripped.set(key, had === undefined || had === spec ? spec : null);
      }
    }
  }
  const lookup = {
    get: (header: string): ImportColumnSpec | undefined =>
      full.get(headerFullKey(header)) ?? stripped.get(headerKey(header)) ?? undefined,
  };
  const byIndex = new Map<number, ImportColumnSpec>();
  const found = new Set<string>();
  const unknown: string[] = [];
  const hidden: string[] = [];
  let twice: string | null = null;
  fileHeaders.forEach((header, index) => {
    const key = headerKey(header);
    if (!key || IGNORED_HEADERS.includes(key)) {
      return;
    }
    const spec = lookup.get(header);
    if (!spec) {
      unknown.push(header.trim());
      return;
    }
    if (found.has(spec.key)) {
      twice ??= header.trim();
      return;
    }
    found.add(spec.key);
    if (spec.hidden) {
      hidden.push(header.trim());
      return;
    }
    byIndex.set(index, spec);
  });
  return { byIndex, found, twice, unknown, hidden };
}

/**
 * Supplier Import plan rev 1 §5.0 (P1-E) — the check answer's `columns[]`: the visible columns in
 * grid order (`lead` first, as the master's mock-up has them, then the rest in template order);
 * the name column is frozen.
 */
export function gridColumnsOf(
  specs: readonly ImportColumnSpec[],
  inFile: ReadonlySet<string>,
  lead: readonly string[],
  nameKey: string,
): ImportCheckColumn[] {
  const visible = specs.filter((spec) => !spec.hidden);
  const first = lead
    .map((key) => visible.find((spec) => spec.key === key))
    .filter((spec): spec is ImportColumnSpec => spec !== undefined);
  const rest = visible.filter((spec) => !lead.includes(spec.key));
  return [...first, ...rest].map((spec) => ({
    key: spec.key,
    header: spec.header,
    required: spec.required,
    inFile: inFile.has(spec.key),
    frozen: spec.key === nameKey,
    kind: spec.kind,
  }));
}

/**
 * Every header / alias / key of `specs`, in both the forms `matchHeaders` compares (moved out of
 * customer-import.columns.ts unchanged, Supplier Import plan rev 1 §5.0).
 */
export function takenHeaderKeys(specs: readonly ImportColumnSpec[]): Set<string> {
  const taken = new Set<string>();
  for (const spec of specs) {
    for (const name of [spec.header, spec.key, ...spec.aliases]) {
      taken.add(`F:${headerFullKey(name)}`);
      taken.add(`S:${headerKey(name)}`);
    }
  }
  return taken;
}

/**
 * A Regional label as its header: as it is, unless it would read as a column already there (in
 * full or without its brackets, review N6) — then "Regional " in front ("City" → "Regional City").
 */
export function regionalHeader(label: string, taken: ReadonlySet<string>): string {
  const clashes = taken.has(`F:${headerFullKey(label)}`) || taken.has(`S:${headerKey(label)}`);
  return clashes && !/^regional\b/i.test(label) ? `Regional ${label}` : label;
}
