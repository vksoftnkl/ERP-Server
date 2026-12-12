import {
  cardDefaultDisplay,
  defaultsListOf,
  isBlankDefault,
  readFormDefaults,
  readPlainDefault,
  stateDisplay,
  templateBranchIdOf,
  type DefaultValue,
  type ImportResolvedDefault,
} from 'src/common/master-import/import-defaults';
import type { AppSettingEffectiveItem } from 'src/modules/settings/appSettings/types/app-settings-api.types';
import type { SupplierImportMasters } from './supplier-import.lookups';
import type { SupplierImportDefault, SupplierImportDefaultSource } from './types/supplier-import-api.types';

/**
 * Supplier Import plan rev 1 §5.1 / decisions 3, 29, 31 — what a blank cell takes: this
 * branch's default template, else the company's (`masters.supplier_form_defaults`, saved by the
 * Supplier card's "Save as Default Template"), else the card's own default (Purchase type LOCAL,
 * Country India, Active Yes, Credit days 0, Cash disc 0, the ticks No). The GST type never comes
 * from the template; the identity fields the card never templates (decision 29) are never read.
 */
export const SUPPLIER_DEFAULTS_SETTING_KEY = 'masters.supplier_form_defaults';

/** The Purchase type codes the card stores, with their words. */
export const PURCHASE_TYPES: ReadonlyArray<{ code: string; word: string }> = [
  { code: 'LOCAL', word: 'Local' },
  { code: 'IMPORT', word: 'Import' },
];
/** MSME category codes (SaveSupplierDto), with their words. */
export const MSME_CATEGORIES: ReadonlyArray<{ code: string; word: string; aliases?: string[] }> = [
  { code: 'MICRO', word: 'Micro' },
  { code: 'SMALL', word: 'Small' },
  { code: 'MEDIUM', word: 'Medium' },
  { code: 'NONE', word: 'Not MSME', aliases: ['None', 'No'] },
];
/** MSME activity codes (SaveSupplierDto), with their words. */
export const MSME_ACTIVITIES: ReadonlyArray<{ code: string; word: string; aliases?: string[] }> = [
  { code: 'MANUFACTURER', word: 'Manufacturer' },
  { code: 'SERVICE', word: 'Service', aliases: ['Service provider'] },
  { code: 'TRADER', word: 'Trader' },
];

type DefaultKind =
  | 'GROUP'
  | 'STATE'
  | 'PURCHASE_TYPE'
  | 'MSME_CATEGORY'
  | 'MSME_ACTIVITY'
  | 'YESNO'
  | 'INT'
  | 'DECIMAL'
  | 'TEXT'
  | 'DIGITS'
  | 'INT_LIST';

/** Decision 29: every card field the template may fill, with how its value is read. */
export const TEMPLATE_KEYS: ReadonlyArray<{ key: string; kind: DefaultKind; header: string }> = [
  { key: 'supGroupId', kind: 'GROUP', header: 'Supplier group' },
  { key: 'supPurchaseType', kind: 'PURCHASE_TYPE', header: 'Purchase type' },
  { key: 'supIsActive', kind: 'YESNO', header: 'Active' },
  { key: 'supAddr1', kind: 'TEXT', header: 'Address 1' },
  { key: 'supAddr2', kind: 'TEXT', header: 'Address 2' },
  { key: 'supAddr3', kind: 'TEXT', header: 'Address 3' },
  { key: 'supCity', kind: 'TEXT', header: 'City' },
  { key: 'supDistrict', kind: 'TEXT', header: 'District' },
  { key: 'supStateCode', kind: 'STATE', header: 'State' },
  { key: 'supPincode', kind: 'DIGITS', header: 'PIN' },
  { key: 'supCountry', kind: 'TEXT', header: 'Country' },
  { key: 'supCreditDays', kind: 'INT', header: 'Credit days' },
  { key: 'supCashDiscPerc', kind: 'DECIMAL', header: 'Cash disc %' },
  { key: 'supCollectionDays', kind: 'INT_LIST', header: 'Collection days' },
  { key: 'supMsmeCategory', kind: 'MSME_CATEGORY', header: 'MSME category' },
  { key: 'supMsmeActivity', kind: 'MSME_ACTIVITY', header: 'MSME activity' },
  { key: 'supMsmeAgreement', kind: 'YESNO', header: 'Written agreement' },
  { key: 'supMsmeAgreedDays', kind: 'INT', header: 'Agreed days' },
  { key: 'supShowNotesOnEntry', kind: 'YESNO', header: 'Show notes on entry' },
  { key: 'supIsImport', kind: 'YESNO', header: 'Import / overseas' },
  { key: 'supRegionCity', kind: 'TEXT', header: 'Regional City' },
  { key: 'supRegionDistrict', kind: 'TEXT', header: 'Regional District' },
  { key: 'supRegionStateName', kind: 'TEXT', header: 'Regional State' },
  { key: 'supRegionCountry', kind: 'TEXT', header: 'Regional Country' },
];

/** The card's own defaults (a new card's controls), used when the template has no value. */
const CARD_DEFAULTS: Readonly<Record<string, boolean | number | string>> = {
  supPurchaseType: 'LOCAL',
  supIsActive: true,
  supCountry: 'India',
  supCreditDays: 0,
  supCashDiscPerc: '0.00',
  supMsmeAgreement: false,
  supShowNotesOnEntry: false,
  supIsImport: false,
};

export type { DefaultValue };
export { stateDisplay };

export interface SupplierImportDefaults {
  byKey: Map<string, ImportResolvedDefault>;
  /** Template keys whose id / code is no longer a live entry (DEFAULT_GONE), by their key. */
  gone: string[];
  /** Decision 31: always the request's (= the login's) company. */
  companyId: string;
  /** Decision 31: the template's branch when it is a live branch of the company, else null. */
  branchId: string | null;
  branchName: string | null;
  /** Whose template gave the branch (the branch's or the company's). */
  branchSource: SupplierImportDefaultSource;
}

/** The effective template item, as JSON, and where it was set (the engine's readFormDefaults). */
export function templateOf(items: readonly AppSettingEffectiveItem[]): {
  json: Record<string, unknown> | null;
  source: SupplierImportDefaultSource;
} {
  return readFormDefaults(items, SUPPLIER_DEFAULTS_SETTING_KEY);
}

/** A coded list entry by its code, its word or an alias (case and spaces ignored). */
export function codedEntry<T extends { code: string; word: string; aliases?: string[] }>(
  value: string,
  list: readonly T[],
): T | null {
  const key = value.trim().replace(/\s+/g, ' ').toLowerCase();
  return (
    list.find(
      (entry) =>
        entry.code.toLowerCase() === key ||
        entry.word.toLowerCase() === key ||
        (entry.aliases ?? []).some((alias) => alias.toLowerCase() === key),
    ) ?? null
  );
}

/**
 * Reads the template JSON into the defaults, every id / code re-checked against the live masters
 * and lists (a deleted group is no default, and a DEFAULT_GONE note). The names stored beside
 * the ids (supGroupName …) are not trusted.
 */
export function resolveDefaults(input: {
  json: Record<string, unknown> | null;
  source: SupplierImportDefaultSource;
  masters: SupplierImportMasters;
  companyId: string;
  /** The template's branch, when it is a live branch of the company (decision 31). */
  branch: { id: string; name: string } | null;
}): SupplierImportDefaults {
  const { json, source, masters } = input;
  const byKey = new Map<string, ImportResolvedDefault>();
  const gone: string[] = [];
  const put = (key: string, value: DefaultValue, display: string, from: SupplierImportDefaultSource, extra = {}) =>
    byKey.set(key, { key, value, display, source: from, ...extra });

  for (const spec of TEMPLATE_KEYS) {
    const raw = json ? json[spec.key] : undefined;
    if (!isBlankDefault(raw)) {
      switch (spec.kind) {
        case 'GROUP': {
          const group = masters.groups.find((entry) => entry.id === String(raw).trim());
          if (group) {
            put(spec.key, group.id, group.name, source);
          } else {
            gone.push(spec.key);
          }
          break;
        }
        case 'STATE': {
          const code = String(raw).trim().padStart(2, '0');
          const state = masters.states.find((entry) => entry.code === code);
          if (state) {
            put(spec.key, state.code, stateDisplay(state.code, state.name), source, { stateName: state.name });
          } else {
            gone.push(spec.key);
          }
          break;
        }
        case 'PURCHASE_TYPE':
        case 'MSME_CATEGORY':
        case 'MSME_ACTIVITY': {
          const list =
            spec.kind === 'PURCHASE_TYPE' ? PURCHASE_TYPES : spec.kind === 'MSME_CATEGORY' ? MSME_CATEGORIES : MSME_ACTIVITIES;
          const entry = typeof raw === 'string' ? codedEntry(raw, list) : null;
          if (entry) {
            put(spec.key, entry.code, entry.word, source);
          } else {
            gone.push(spec.key);
          }
          break;
        }
        case 'YESNO':
        case 'INT':
        case 'DECIMAL':
        case 'DIGITS':
        case 'TEXT':
        case 'INT_LIST': {
          const plain = readPlainDefault(spec.kind, raw);
          // Agreed days 0 = none (decision 37), as the card's spin.
          if (plain !== null && !(spec.key === 'supMsmeAgreedDays' && plain.value === 0)) {
            put(spec.key, plain.value, plain.display, source);
          }
          break;
        }
      }
    }
    if (!byKey.has(spec.key) && spec.key in CARD_DEFAULTS) {
      const value = CARD_DEFAULTS[spec.key];
      const word = spec.kind === 'PURCHASE_TYPE' ? codedEntry(String(value), PURCHASE_TYPES)?.word : undefined;
      put(spec.key, value, word ?? cardDefaultDisplay(value), 'CARD');
    }
  }

  return {
    byKey,
    gone,
    companyId: input.companyId,
    branchId: input.branch?.id ?? null,
    branchName: input.branch?.name ?? null,
    branchSource: source,
  };
}

/** The template's supBranchId, to check it is a live branch of the company. */
export function templateBranchId(json: Record<string, unknown> | null): string | null {
  return templateBranchIdOf(json, 'supBranchId');
}

/** The header a template key shows in a note / the defaults list. */
export function templateHeaderOf(key: string): string {
  return TEMPLATE_KEYS.find((spec) => spec.key === key)?.header ?? key;
}

/** The check answer's `defaults[]`: every template column of this client plus the template-only keys. */
export function defaultsList(
  defaults: SupplierImportDefaults,
  headers: ReadonlyMap<string, string>,
): SupplierImportDefault[] {
  return defaultsListOf({
    byKey: defaults.byKey,
    headers,
    templateKeys: TEMPLATE_KEYS,
    nameKey: 'supName',
    branch: { key: 'supBranchId', id: defaults.branchId, name: defaults.branchName, source: defaults.branchSource },
  });
}
