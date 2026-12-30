import type { ImportColumnSpec } from 'src/common/master-import/import-columns';
import { isBlankDefault, readPlainDefault, type ImportResolvedDefault } from 'src/common/master-import/import-defaults';
import type { ImportDefaultEntry, ImportDefaultSource } from 'src/common/master-import/import-types';
import {
  DESIGN_KEY,
  FOOD_TYPE_WORDS,
  ITC_WORDS,
  STOCK_POLICY_ALL_WORDS,
  SWITCH_KEYS,
  UNIT_KEYS,
  YESNO_ATTRIBUTES,
} from './item-import.columns';
import type { ItemImportMasters, MasterEntry, UnitEntry } from './item-import.lookups';

/**
 * Item Import plan rev 2 decision 13 — what a blank cell takes: the Item card's default template
 * (masters.item_form_defaults, "Save as Default Template": this branch's, else the company's) →
 * the group's, then the category's Tax / HSN / Unit (the row check) → the card's new-item start.
 * A template id is re-checked against the live masters: a retired one is "gone" (a file note,
 * and the row's NO_DEFAULT becomes DEFAULT_GONE). The retired template keys item_is_kit /
 * item_auto_make / item_auto_break and the card-only ones (company, branch, customer group, batch
 * config, stock type, storage location) are not read.
 */
export const ITEM_TEMPLATE_SETTING_KEY = 'masters.item_form_defaults';

/** The template's lookup keys and the master each one names. Not its brand: a blank Brand = no brand (29-12). */
const LOOKUP_KEYS: readonly { key: string; master: keyof ItemImportMasters }[] = [
  { key: 'item_default_tax_id', master: 'taxes' },
  { key: 'item_group_id', master: 'groups' },
  { key: 'item_category_id', master: 'categories' },
  { key: 'item_section_id', master: 'sections' },
  { key: 'item_supplier_id', master: 'suppliers' },
  { key: 'item_track_preset_id', master: 'presets' },
  { key: DESIGN_KEY, master: 'designs' },
];

/** The ticks a template may carry: the Attributes block, Sticker, Has expiry, Inclusive of tax. */
export const TEMPLATE_YESNO_KEYS: readonly string[] = [
  ...YESNO_ATTRIBUTES.map((column) => column.key),
  'item_barcode_sticker',
  'item_is_expiry_item',
  'item_incl_tax',
];
const TEMPLATE_INT_KEYS: readonly string[] = ['item_sort_order', 'item_expiry_days', 'item_intimate_before_days'];

/**
 * The card's new-item start (NexERP item_entry.ui: the ticks checked on a new card; numbers 0;
 * ITC Eligible; no Food type; Stock policy Normal; reorder type Purchase).
 */
export const CARD_START: Readonly<Record<string, boolean | number | string | null>> = {
  item_is_active: true,
  item_is_service: false,
  item_is_batch_based: false,
  item_allow_sales: true,
  item_allow_sales_return: true,
  item_allow_purchase: true,
  item_allow_so: true,
  item_allow_neg_stock: true,
  item_allow_negative_so: true,
  item_weigh_scale: false,
  item_retail_item: false,
  item_allow_promo: true,
  item_allow_loyalty: true,
  item_price_list: true,
  item_damagable_product: true,
  item_allow_loading: true,
  item_allow_freight: true,
  item_barcode_sticker: false,
  item_is_expiry_item: false,
  item_incl_tax: true,
  item_sort_order: 0,
  item_expiry_days: 0,
  item_intimate_before_days: 0,
  item_itc_class: null,
  item_stock_policy: 'NORMAL',
};

/** One unit row of the template, live, as the composite save takes it. */
export interface TemplateUnitRow {
  unitId: string;
  name: string;
  isBase: boolean;
  row: Record<string, unknown>;
}

export interface ItemImportDefaults {
  source: ImportDefaultSource;
  /** Template values by key (ids re-checked); `u1_unit` stands for the template's unit rows. */
  byKey: Map<string, ImportResolvedDefault>;
  /** The template's unit rows (all live), base last as stored; null = none. */
  units: TemplateUnitRow[] | null;
  /** Keys whose template value names a master entry that is no longer live. */
  gone: string[];
  /** The template's Stock policy when it is not Normal (an imported item has no recipe: Normal is saved). */
  policyNotNormal: string | null;
}

const UNIT_ROW_KEYS = [
  'iuc_unit_id',
  'iuc_unit_slno',
  'iuc_unit_factor',
  'iuc_to_base_factor',
  'iuc_is_base_unit',
  'iuc_is_default_unit',
  'iuc_is_big_unit',
  'iuc_uom_weight',
  'iuc_uom_remarks',
] as const;

function templateUnits(raw: unknown, units: readonly UnitEntry[]): { rows: TemplateUnitRow[] | null; gone: boolean } {
  if (!Array.isArray(raw) || raw.length === 0) {
    return { rows: null, gone: false };
  }
  const byId = new Map(units.map((unit) => [unit.id, unit] as const));
  const rows: TemplateUnitRow[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') {
      continue;
    }
    const source = entry as Record<string, unknown>;
    const unitId = typeof source.iuc_unit_id === 'string' ? source.iuc_unit_id : '';
    const unit = byId.get(unitId);
    if (!unit) {
      return { rows: null, gone: true };
    }
    const row: Record<string, unknown> = {};
    for (const key of UNIT_ROW_KEYS) {
      if (source[key] !== undefined && source[key] !== null) {
        row[key] = key === 'iuc_uom_remarks' ? String(source[key]) : source[key];
      }
    }
    rows.push({ unitId, name: unit.name, isBase: source.iuc_is_base_unit === true, row });
  }
  if (rows.length === 0) {
    return { rows: null, gone: false };
  }
  if (!rows.some((row) => row.isBase)) {
    rows[rows.length - 1].isBase = true;
    rows[rows.length - 1].row.iuc_is_base_unit = true;
  }
  return { rows, gone: false };
}

/** The template's values, each re-checked; what is gone. */
export function resolveItemDefaults(input: {
  json: Record<string, unknown> | null;
  source: ImportDefaultSource;
  masters: ItemImportMasters;
}): ItemImportDefaults {
  const byKey = new Map<string, ImportResolvedDefault>();
  const gone: string[] = [];
  const json = input.json ?? {};
  const set = (key: string, value: ImportResolvedDefault['value'], display: string) =>
    byKey.set(key, { key, value, display, source: input.source });

  for (const { key, master } of LOOKUP_KEYS) {
    const raw = json[key];
    if (isBlankDefault(raw)) {
      continue;
    }
    const id = String(raw).trim();
    const entry = (input.masters[master] as MasterEntry[]).find((candidate) => candidate.id === id);
    if (entry) {
      set(key, entry.id, entry.name);
    } else {
      gone.push(key);
    }
  }
  if (!isBlankDefault(json.item_hsn_code)) {
    const hsn = String(json.item_hsn_code).trim();
    if (/^\d{1,8}$/.test(hsn)) {
      set('item_hsn_code', hsn, hsn);
    }
  }
  for (const key of TEMPLATE_YESNO_KEYS) {
    const read = isBlankDefault(json[key]) ? null : readPlainDefault('YESNO', json[key]);
    if (read) set(key, read.value, read.display);
  }
  for (const key of TEMPLATE_INT_KEYS) {
    const read = isBlankDefault(json[key]) ? null : readPlainDefault('INT', json[key]);
    if (read) set(key, read.value, read.display);
  }
  const itc = ITC_WORDS.find((word) => word.value !== null && word.value === json.item_itc_class);
  if (itc) set('item_itc_class', itc.value!, itc.word);
  const food = FOOD_TYPE_WORDS.find((word) => word.value === json.item_food_type);
  if (food) set('item_food_type', food.value, food.word);
  let policyNotNormal: string | null = null;
  if (typeof json.item_stock_policy === 'string' && STOCK_POLICY_ALL_WORDS[json.item_stock_policy]) {
    if (json.item_stock_policy === 'NORMAL') {
      set('item_stock_policy', 'NORMAL', 'Normal');
    } else {
      policyNotNormal = json.item_stock_policy;
    }
  }
  const units = templateUnits(json.unit_conversions, input.masters.units);
  if (units.gone) {
    gone.push(UNIT_KEYS.unit(1));
  } else if (units.rows) {
    set(UNIT_KEYS.unit(1), units.rows.map((row) => row.unitId).join(','), unitsDisplay(units.rows));
  }
  return { source: input.source, byKey, units: units.rows, gone, policyNotNormal };
}

/** "PCS", or the chain biggest first: "CASE · BOX · PCS (base)". */
export function unitsDisplay(rows: readonly TemplateUnitRow[]): string {
  return rows.length === 1 ? rows[0].name : rows.map((row) => (row.isBase ? `${row.name} (base)` : row.name)).join(' · ');
}

/** The card's start of `key` as the screen shows it; undefined when the card has none. */
export function cardStartDisplay(key: string): { value: boolean | number | string | null; display: string } | undefined {
  if (!(key in CARD_START)) {
    return undefined;
  }
  const value = CARD_START[key];
  if (key === 'item_itc_class') return { value, display: 'Eligible' };
  if (key === 'item_stock_policy') return { value, display: 'Normal' };
  return { value, display: typeof value === 'boolean' ? (value ? 'Yes' : 'No') : String(value) };
}

/** The template's header of a key (for the DEFAULT_GONE note). */
export function templateHeaderOf(specs: readonly ImportColumnSpec[]) {
  return (key: string): string => specs.find((spec) => spec.key === key)?.header.replace(/\s*\*$/, '') ?? key;
}

/**
 * The check answer's `defaults[]`: every visible column but the name, in file order, with what a
 * blank cell takes (the template's, else the card's start, else nothing), then the two template
 * values with no column (Inclusive of tax; Stock policy, which has no column since rev 3).
 * `inFile` (the file's own columns; the template has none) leaves Design out of a file without it:
 * its rows take no design.
 */
export function defaultsList(
  defaults: ItemImportDefaults,
  specs: readonly ImportColumnSpec[],
  inFile?: ReadonlySet<string>,
): ImportDefaultEntry[] {
  const out: ImportDefaultEntry[] = [];
  const entry = (key: string, header: string): ImportDefaultEntry => {
    if (key === 'item_stock_policy' && defaults.policyNotNormal) {
      return {
        key,
        header,
        value: 'NORMAL',
        display: `Normal (the template's ${STOCK_POLICY_ALL_WORDS[defaults.policyNotNormal]} needs a recipe)`,
        source: 'CARD',
      };
    }
    const own = defaults.byKey.get(key);
    if (own) {
      return {
        key,
        header,
        value: Array.isArray(own.value) ? own.value.join(',') : own.value,
        display: own.display,
        source: own.source,
      };
    }
    const card = cardStartDisplay(key);
    if (card) {
      return { key, header, value: card.value, display: card.display, source: 'CARD' };
    }
    // Rev 3 (R3-5): a blank "Prices with tax?" is Yes; a blank "Cost with tax?" follows it.
    if (key === SWITCH_KEYS.prices) {
      return { key, header, value: true, display: 'Yes', source: 'CARD' };
    }
    if (key === SWITCH_KEYS.cost) {
      return { key, header, value: null, display: 'As Prices with tax?', source: 'CARD' };
    }
    if (key === 'ro_type') {
      return { key, header, value: 'Purchase', display: 'Purchase', source: 'CARD' };
    }
    return { key, header, value: null, display: '', source: null };
  };
  for (const spec of specs) {
    if (spec.hidden || spec.key === 'item_name_en') {
      continue;
    }
    if (spec.key === DESIGN_KEY && inFile && !inFile.has(DESIGN_KEY)) {
      continue;
    }
    out.push(entry(spec.key, spec.header.replace(/\s*\*$/, '')));
  }
  out.push(entry('item_incl_tax', 'Inclusive of tax'));
  if (!specs.some((spec) => spec.key === 'item_stock_policy' && !spec.hidden)) {
    out.push(entry('item_stock_policy', 'Stock policy'));
  }
  return out;
}
