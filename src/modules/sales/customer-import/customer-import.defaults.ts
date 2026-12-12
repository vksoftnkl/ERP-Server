import {
  cardDefaultDisplay,
  defaultsListOf,
  readFormDefaults,
  readPlainDefault,
  stateDisplay,
  templateBranchIdOf,
  type DefaultValue,
} from 'src/common/master-import/import-defaults';
import { nameKey } from 'src/common/party/party-name-offer';
import type { AppSettingEffectiveItem } from 'src/modules/settings/appSettings/types/app-settings-api.types';
import type { CustomerImportMasters } from './customer-import.lookups';
import type { CustomerImportDefault, CustomerImportDefaultSource } from './types/customer-import-api.types';

/**
 * Customer Import plan rev 3 §5.1 / decisions 19, 25, 26 — what a blank cell takes: this
 * branch's default template, else the company's (`masters.customer_form_defaults`, saved by the
 * Customer card's "Save as Default Template"), else the card's own default (Active Yes, Country
 * India, credit No / 0, the ticks No). The GST type never comes from the template (Q7); the
 * identity keys the card never templates (customer_entry.cpp kNotTemplated) are never read.
 */
export const CUSTOMER_DEFAULTS_SETTING_KEY = 'masters.customer_form_defaults';

type DefaultKind = 'AREA' | 'GROUP' | 'PRICE_LEVEL' | 'STATE' | 'YESNO' | 'INT' | 'DECIMAL' | 'TEXT' | 'DIGITS' | 'INT_LIST';

/** Decision 26: every card field the template may fill, with how its value is read. */
const TEMPLATE_KEYS: ReadonlyArray<{ key: string; kind: DefaultKind; header: string }> = [
  { key: 'cusGroupId', kind: 'GROUP', header: 'Customer type' },
  { key: 'cusAreaId', kind: 'AREA', header: 'Area' },
  { key: 'cusPriceLevelId', kind: 'PRICE_LEVEL', header: 'Price level' },
  { key: 'cusIsActive', kind: 'YESNO', header: 'Active' },
  { key: 'cusAddr1', kind: 'TEXT', header: 'Address 1' },
  { key: 'cusAddr2', kind: 'TEXT', header: 'Address 2' },
  { key: 'cusAddr3', kind: 'TEXT', header: 'Address 3' },
  { key: 'cusCity', kind: 'TEXT', header: 'City' },
  { key: 'cusDistrict', kind: 'TEXT', header: 'District' },
  { key: 'cusStateCode', kind: 'STATE', header: 'State' },
  { key: 'cusPin', kind: 'DIGITS', header: 'PIN' },
  { key: 'cusCountry', kind: 'TEXT', header: 'Country' },
  { key: 'cusCreditAllowed', kind: 'YESNO', header: 'Credit allowed' },
  { key: 'cusCreditDays', kind: 'INT', header: 'Credit days' },
  { key: 'cusCreditBillLimit', kind: 'INT', header: 'Credit bill limit' },
  { key: 'cusCreditAmtLimit', kind: 'DECIMAL', header: 'Credit amount limit' },
  { key: 'cusDebitGraceDays', kind: 'INT', header: 'Grace days' },
  { key: 'cusAllowDiscount', kind: 'YESNO', header: 'Allow discount' },
  { key: 'cusAllowLoyalty', kind: 'YESNO', header: 'Allow loyalty' },
  { key: 'cusAllowPromotion', kind: 'YESNO', header: 'Allow promotion' },
  { key: 'cusEnableSms', kind: 'YESNO', header: 'Enable SMS' },
  { key: 'cusOverdueSms', kind: 'YESNO', header: 'Overdue SMS' },
  { key: 'cusOverdueBilling', kind: 'YESNO', header: 'Overdue billing' },
  { key: 'cusTcsApplicable', kind: 'YESNO', header: 'TCS applicable' },
  { key: 'cusItcollExempted', kind: 'YESNO', header: 'IT coll. exempted' },
  { key: 'cusFreightCharge', kind: 'YESNO', header: 'Freight charge' },
  { key: 'cusLoadingCharge', kind: 'YESNO', header: 'Loading charge' },
  { key: 'cusUnloadingCharge', kind: 'YESNO', header: 'Unloading charge' },
  { key: 'cusTransportName', kind: 'TEXT', header: 'Transport name' },
  { key: 'cusLandmark', kind: 'TEXT', header: 'Landmark' },
  { key: 'cusDistanceKm', kind: 'INT', header: 'Distance (km)' },
  { key: 'cusCollectionDays', kind: 'INT_LIST', header: 'Collection days' },
  { key: 'cusRegionName', kind: 'TEXT', header: 'Regional Name' },
  { key: 'cusRegionAddr1', kind: 'TEXT', header: 'Regional Address 1' },
  { key: 'cusRegionAddr2', kind: 'TEXT', header: 'Regional Address 2' },
  { key: 'cusRegionAddr3', kind: 'TEXT', header: 'Regional Address 3' },
  { key: 'cusRegionCity', kind: 'TEXT', header: 'Regional City' },
  { key: 'cusRegionDistrict', kind: 'TEXT', header: 'Regional District' },
  { key: 'cusRegionStateName', kind: 'TEXT', header: 'Regional State' },
  { key: 'cusRegionCountry', kind: 'TEXT', header: 'Regional Country' },
];

/** The card's own defaults (a new card's controls), used when the template has no value. */
const CARD_DEFAULTS: Readonly<Record<string, boolean | number | string>> = {
  cusIsActive: true,
  cusCountry: 'India',
  cusCreditAllowed: false,
  cusCreditDays: 0,
  cusCreditBillLimit: 0,
  cusCreditAmtLimit: '0.00',
  cusDebitGraceDays: 0,
  cusAllowDiscount: false,
  cusAllowLoyalty: false,
  cusAllowPromotion: false,
  cusEnableSms: false,
  cusOverdueSms: false,
  cusOverdueBilling: false,
  cusTcsApplicable: false,
  cusItcollExempted: false,
  cusFreightCharge: false,
  cusLoadingCharge: false,
  cusUnloadingCharge: false,
};

export type { DefaultValue };
export { stateDisplay };

export interface ResolvedDefault {
  key: string;
  /** The value the save takes (an id, a code, a number …). */
  value: DefaultValue;
  display: string;
  source: CustomerImportDefaultSource;
  /** cusStateCode only: the state's name for cusStateName. */
  stateName?: string;
}

export interface CustomerImportDefaults {
  byKey: Map<string, ResolvedDefault>;
  /** Template keys whose id is no longer a live entry (DEFAULT_GONE), by their key. */
  gone: string[];
  /** Decision 25: always the request's (= the login's) company. */
  companyId: string;
  /** Decision 25: the template's branch when it is a live branch of the company, else null. */
  branchId: string | null;
  branchName: string | null;
  /** Review N9: whose template gave the branch (the branch's or the company's). */
  branchSource: CustomerImportDefaultSource;
}

/** The effective template item, as JSON, and where it was set (the engine's readFormDefaults). */
export function templateOf(items: readonly AppSettingEffectiveItem[]): {
  json: Record<string, unknown> | null;
  source: CustomerImportDefaultSource;
} {
  return readFormDefaults(items, CUSTOMER_DEFAULTS_SETTING_KEY);
}

/**
 * Reads the template JSON into the defaults, every id re-checked against the live masters (a
 * deleted area is no default, and a DEFAULT_GONE note). The names stored beside the ids
 * (cusAreaName …) are not trusted.
 */
export function resolveDefaults(input: {
  json: Record<string, unknown> | null;
  source: CustomerImportDefaultSource;
  masters: CustomerImportMasters;
  companyId: string;
  branchLive: boolean;
}): CustomerImportDefaults {
  const { json, source, masters } = input;
  const byKey = new Map<string, ResolvedDefault>();
  const gone: string[] = [];
  const put = (key: string, value: DefaultValue, display: string, from: CustomerImportDefaultSource, extra = {}) =>
    byKey.set(key, { key, value, display, source: from, ...extra });

  for (const spec of TEMPLATE_KEYS) {
    const raw = json ? json[spec.key] : undefined;
    const blank = raw === null || raw === undefined || (typeof raw === 'string' && raw.trim() === '');
    if (!blank) {
      switch (spec.kind) {
        case 'AREA': {
          const area = masters.areas.find((entry) => entry.id === String(raw));
          if (area) {
            put(spec.key, area.id, area.name, source);
          } else {
            gone.push(spec.key);
          }
          break;
        }
        case 'GROUP': {
          const group = masters.groups.find((entry) => entry.id === String(raw));
          if (group) {
            put(spec.key, group.id, group.name, source);
          } else {
            gone.push(spec.key);
          }
          break;
        }
        case 'PRICE_LEVEL': {
          const level = masters.priceLevels.find((entry) => String(entry.id) === String(raw).trim());
          if (level) {
            put(spec.key, level.id, level.name, source);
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
        case 'YESNO':
        case 'INT':
        case 'DECIMAL':
        case 'DIGITS':
        case 'TEXT':
        case 'INT_LIST': {
          const plain = readPlainDefault(spec.kind, raw);
          if (plain !== null) {
            put(spec.key, plain.value, plain.display, source);
          }
          break;
        }
      }
    }
    if (!byKey.has(spec.key) && spec.key in CARD_DEFAULTS) {
      const value = CARD_DEFAULTS[spec.key];
      put(spec.key, value, cardDefaultDisplay(value), 'CARD');
    }
  }

  // Decision 25: the template's branch when it is a live branch of this company, else none.
  const templateBranch = json && typeof json.cusBranchId === 'string' ? json.cusBranchId : null;
  const branchId = templateBranch && input.branchLive ? templateBranch : null;
  const branchName =
    branchId && json && typeof json.cusBranchName === 'string' ? json.cusBranchName.trim() || null : null;
  return { byKey, gone, companyId: input.companyId, branchId, branchName, branchSource: source };
}

/** The template's cusBranchId, to check it is a live branch of the company. */
export function templateBranchId(json: Record<string, unknown> | null): string | null {
  return templateBranchIdOf(json, 'cusBranchId');
}

/** The header a template key shows in a note / the defaults list. */
export function templateHeaderOf(key: string): string {
  return TEMPLATE_KEYS.find((spec) => spec.key === key)?.header ?? key;
}

/**
 * The check answer's `defaults[]`: every template column of this client (`headers`, key →
 * header as the client sees it) plus the template-only keys, each with its value or none.
 */
export function defaultsList(
  defaults: CustomerImportDefaults,
  headers: ReadonlyMap<string, string>,
): CustomerImportDefault[] {
  return defaultsListOf({
    byKey: defaults.byKey,
    headers,
    templateKeys: TEMPLATE_KEYS,
    nameKey: 'cusName',
    // Review N9: the branch carries its template's scope (it read COMPANY even for a branch's own).
    branch: { key: 'cusBranchId', id: defaults.branchId, name: defaults.branchName, source: defaults.branchSource },
  });
}

/** Case and spaces ignored (the lookups' compare). */
export const lookupKey = nameKey;
