import { Logger } from '@nestjs/common';
import type { AppSettingEffectiveItem } from '../../modules/settings/appSettings/types/app-settings-api.types';
import { readDecimal, readDigits, readInt, readText, readYesNo, type CellResult } from './import-cells';
import type { ImportDefaultEntry, ImportDefaultSource, RawCell } from './import-types';

/**
 * Supplier Import plan rev 1 §5.0 (P1-E) — the generic half of "what a blank cell takes", moved
 * out of customer-import.defaults.ts unchanged: the card's default template as JSON (saved by
 * the card's "Save as Default Template": this branch's, else the company's), the plain kinds a
 * template value is read as, and the check answer's `defaults[]`. Each master keeps its own key
 * list, lookups (ids re-checked against the live masters) and card defaults.
 */

const logger = new Logger('MasterImportDefaults');

/** A template value as the save takes it. */
export type DefaultValue = string | number | boolean | number[];

/** One resolved default: the value, what the screen shows, and where it came from. */
export interface ImportResolvedDefault {
  key: string;
  value: DefaultValue;
  display: string;
  source: ImportDefaultSource;
  /** A State default only: the state's name (for the save's *StateName). */
  stateName?: string;
}

/**
 * The effective `settingKey` item (AppSettingValueService.resolveEffective), as a JSON object,
 * and where it was set (BRANCH, else COMPANY). Blank, or not a JSON object = no template (a log
 * warning for the latter).
 */
export function readFormDefaults(
  items: readonly AppSettingEffectiveItem[],
  settingKey: string,
): { json: Record<string, unknown> | null; source: ImportDefaultSource } {
  const item = items.find((entry) => entry.asdKey === settingKey);
  const source: ImportDefaultSource = item?.override?.asvScope === 'BRANCH' ? 'BRANCH' : 'COMPANY';
  const raw = item?.value;
  if (raw === null || raw === undefined || (typeof raw === 'string' && raw.trim() === '')) {
    return { json: null, source };
  }
  try {
    const parsed: unknown = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return { json: parsed as Record<string, unknown>, source };
    }
  } catch {
    // fall through
  }
  logger.warn(`${settingKey} is not a JSON object; the import uses no template`);
  return { json: null, source };
}

/** A template value blank: absent, null or only spaces. */
export function isBlankDefault(raw: unknown): boolean {
  return raw === null || raw === undefined || (typeof raw === 'string' && raw.trim() === '');
}

function asRaw(value: unknown): RawCell {
  if (value === null || value === undefined) {
    return null;
  }
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return value;
  }
  return null;
}

function okValue<T>(result: CellResult<T>): T | null {
  return result.kind === 'OK' ? result.value : null;
}

/** The kinds a template value is read as with no master behind it. */
export type PlainDefaultKind = 'YESNO' | 'INT' | 'DECIMAL' | 'TEXT' | 'DIGITS' | 'INT_LIST';

/** A template value of a plain kind, with the text the screen shows; null when unreadable. */
export function readPlainDefault(kind: PlainDefaultKind, raw: unknown): { value: DefaultValue; display: string } | null {
  switch (kind) {
    case 'YESNO': {
      const value = okValue(readYesNo(asRaw(raw)));
      return value === null ? null : { value, display: value ? 'Yes' : 'No' };
    }
    case 'INT': {
      const value = okValue(readInt(asRaw(raw)));
      return value === null ? null : { value, display: String(value) };
    }
    case 'DECIMAL': {
      const value = okValue(readDecimal(asRaw(raw)));
      return value === null ? null : { value, display: value };
    }
    case 'DIGITS': {
      const value = okValue(readDigits(asRaw(raw)));
      return value === null ? null : { value, display: value };
    }
    case 'TEXT': {
      const value = okValue(readText(asRaw(raw)));
      return value === null ? null : { value, display: value };
    }
    case 'INT_LIST':
      return Array.isArray(raw) && raw.every((n) => Number.isInteger(n) && n >= 0)
        ? { value: raw as number[], display: (raw as number[]).join(', ') }
        : null;
  }
}

/** A card default (Active Yes, credit days 0 …) as the screen shows it. */
export function cardDefaultDisplay(value: boolean | number | string): string {
  return typeof value === 'boolean' ? (value ? 'Yes' : 'No') : String(value);
}

/** "33 · Tamil Nadu". */
export function stateDisplay(code: string, name: string): string {
  return `${code} · ${name}`;
}

/** The template's `<branchKey>` when it looks like a uuid (to check it is a live branch). */
export function templateBranchIdOf(json: Record<string, unknown> | null, branchKey: string): string | null {
  const raw = json ? json[branchKey] : undefined;
  const id = typeof raw === 'string' ? raw.trim() : '';
  return /^[0-9a-f-]{36}$/i.test(id) ? id : null;
}

/**
 * The check answer's `defaults[]`: every template column of this client (`headers`, key → header
 * as the client sees it) plus the template-only keys, each with its value or none, then the
 * branch the template gives (with that template's scope).
 */
export function defaultsListOf(input: {
  byKey: ReadonlyMap<string, ImportResolvedDefault>;
  headers: ReadonlyMap<string, string>;
  templateKeys: readonly { key: string; header: string }[];
  /** The name column: never in the list. */
  nameKey: string;
  branch: { key: string; id: string | null; name: string | null; source: ImportDefaultSource };
}): ImportDefaultEntry[] {
  const out: ImportDefaultEntry[] = [];
  const seen = new Set<string>();
  const push = (key: string, header: string) => {
    if (seen.has(key) || key === input.nameKey) {
      return;
    }
    seen.add(key);
    const entry = input.byKey.get(key);
    out.push({
      key,
      header,
      value: entry ? (Array.isArray(entry.value) ? entry.value.join(',') : entry.value) : null,
      display: entry?.display ?? '',
      source: entry?.source ?? null,
    });
  };
  for (const [key, header] of input.headers) {
    push(key, header);
  }
  for (const spec of input.templateKeys) {
    push(spec.key, spec.header);
  }
  out.push({
    key: input.branch.key,
    header: 'Branch',
    value: input.branch.id,
    display: input.branch.name ?? '',
    // Review N9: the branch comes from the template like every other default, so it carries
    // that template's scope.
    source: input.branch.id ? input.branch.source : null,
  });
  return out;
}
