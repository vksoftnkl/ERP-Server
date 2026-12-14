import { gridColumnsOf, type ImportColumnSpec } from 'src/common/master-import/import-columns';
import type { ImportCheckColumn, ImportColumnKind } from 'src/common/master-import/import-types';
import type { ImportFormField } from 'src/common/master-import/import-visibility';
import type { ItemImportPriceLevel } from './types/item-import-api.types';

/**
 * Item Import plan rev 2 §4.2 / §5.4 (rev 1) — the item column spec, built per company: the price
 * levels switched on, inventory.skip_mrp, and the Item card's Visibility Settings (menu 29,
 * Desktop). File order (decision 24): the must-haves, units, barcodes, prices, reorder, then the
 * card's other fields (More) and its Attributes, in card order. A hidden field, or a hidden block
 * (Unit Conversion grid, Pricing, Barcodes, Reorder, Notes tabs), has no column; Item name, Tax, HSN,
 * Tracked as, Item group, Brand and Base unit are always in the file (" (optional)" when hidden).
 * Left out (decision 22): kit Made from / A pack of its input, scrap, photo, sticker design,
 * purchase unit, branch / godown / qty-wise prices, Disc / Loading / Freight / PV, Inclusive of tax.
 */

interface BaseColumn {
  key: string;
  header: string;
  kind: ImportColumnKind;
  maxLength?: number;
  always?: boolean;
  required?: boolean;
  /** The card's form_field row that shows / hides it (default: the key itself). */
  formField?: string;
  aliases?: string[];
}

/** The keys of the unit block, by unit (1 = base). */
export const UNIT_KEYS = {
  unit: (n: 1 | 2 | 3) => `u${n}_unit`,
  holds: (n: 2 | 3) => `u${n}_holds`,
  weight: (n: 1 | 2 | 3) => `u${n}_weight`,
  barcodes: (n: 1 | 2 | 3) => `u${n}_barcodes`,
} as const;
export const MAIN_BARCODE_KEY = 'u1_barcode';
export const DEFAULT_UNIT_KEY = 'default_unit';
export const BIG_UNIT_KEY = 'big_unit';

/** The price keys of one unit. */
export const PRICE_KEYS = {
  cost: (n: number) => `u${n}_cost`,
  costWot: (n: number) => `u${n}_cost_wot`,
  price: (n: number, slot: string) => `u${n}_price_${slot}`,
  priceWot: (n: number, slot: string) => `u${n}_price_${slot}_wot`,
  mrp: (n: number) => `u${n}_mrp`,
  min: (n: number) => `u${n}_min`,
} as const;

export const REORDER_KEYS = {
  godown: 'ro_godown',
  min: 'ro_min',
  max: 'ro_max',
  level: 'ro_level',
  qty: 'ro_qty',
  type: 'ro_type',
} as const;

const UNIT_BLOCK_FIELD = 'unit_conversions';
const PRICE_BLOCK_FIELD = 'prices';
const BARCODE_BLOCK_FIELD = 'ean_codes';
const REORDER_BLOCK_FIELD = 'reorders';
const NOTES_BLOCK_FIELD = 'notes';

const MUST_HAVES: readonly BaseColumn[] = [
  { key: 'item_name_en', header: 'Item name *', kind: 'TEXT', maxLength: 200, always: true, required: true, aliases: ['Item name', 'Name'] },
  { key: 'item_default_tax_id', header: 'Tax *', kind: 'LOOKUP', always: true, required: true, aliases: ['Tax', 'Tax rate'] },
  { key: 'item_hsn_code', header: 'HSN code *', kind: 'DIGITS', maxLength: 8, always: true, required: true, aliases: ['HSN', 'HSN code', 'HSN / SAC'] },
  { key: 'item_group_id', header: 'Item group *', kind: 'LOOKUP', always: true, required: true, aliases: ['Item group', 'Group'] },
  { key: 'item_brand_id', header: 'Brand *', kind: 'LOOKUP', always: true, required: true, aliases: ['Brand'] },
  {
    key: UNIT_KEYS.unit(1),
    header: 'Base unit *',
    kind: 'LOOKUP',
    always: true,
    required: true,
    formField: UNIT_BLOCK_FIELD,
    aliases: ['Base unit', 'Unit', 'UOM'],
  },
];

const UNIT_BLOCK: readonly BaseColumn[] = [
  { key: UNIT_KEYS.weight(1), header: 'Base weight kg', kind: 'DECIMAL', formField: UNIT_BLOCK_FIELD, aliases: ['Base kg', 'Weight kg'] },
  { key: UNIT_KEYS.unit(2), header: 'Unit 2', kind: 'LOOKUP', formField: UNIT_BLOCK_FIELD },
  { key: UNIT_KEYS.holds(2), header: 'Unit 2 holds', kind: 'DECIMAL', formField: UNIT_BLOCK_FIELD },
  { key: UNIT_KEYS.weight(2), header: 'Unit 2 weight kg', kind: 'DECIMAL', formField: UNIT_BLOCK_FIELD, aliases: ['Unit 2 kg'] },
  { key: UNIT_KEYS.unit(3), header: 'Unit 3', kind: 'LOOKUP', formField: UNIT_BLOCK_FIELD },
  { key: UNIT_KEYS.holds(3), header: 'Unit 3 holds', kind: 'DECIMAL', formField: UNIT_BLOCK_FIELD },
  { key: UNIT_KEYS.weight(3), header: 'Unit 3 weight kg', kind: 'DECIMAL', formField: UNIT_BLOCK_FIELD, aliases: ['Unit 3 kg'] },
  { key: DEFAULT_UNIT_KEY, header: 'Default unit', kind: 'LOOKUP', formField: UNIT_BLOCK_FIELD },
  { key: BIG_UNIT_KEY, header: 'Big unit', kind: 'LOOKUP', formField: UNIT_BLOCK_FIELD },
];

const BARCODE_BLOCK: readonly BaseColumn[] = [
  { key: MAIN_BARCODE_KEY, header: 'Barcode', kind: 'TEXT', maxLength: 64, formField: BARCODE_BLOCK_FIELD, aliases: ['Main barcode', 'EAN'] },
  { key: UNIT_KEYS.barcodes(1), header: 'More barcodes', kind: 'TEXT', formField: BARCODE_BLOCK_FIELD },
  { key: UNIT_KEYS.barcodes(2), header: 'Unit 2 barcodes', kind: 'TEXT', formField: BARCODE_BLOCK_FIELD },
  { key: UNIT_KEYS.barcodes(3), header: 'Unit 3 barcodes', kind: 'TEXT', formField: BARCODE_BLOCK_FIELD },
];

const REORDER_BLOCK: readonly BaseColumn[] = [
  { key: REORDER_KEYS.godown, header: 'Reorder godown', kind: 'LOOKUP', formField: REORDER_BLOCK_FIELD },
  { key: REORDER_KEYS.min, header: 'Min qty', kind: 'DECIMAL', formField: REORDER_BLOCK_FIELD, aliases: ['Min level'] },
  { key: REORDER_KEYS.max, header: 'Max qty', kind: 'DECIMAL', formField: REORDER_BLOCK_FIELD, aliases: ['Max level'] },
  { key: REORDER_KEYS.level, header: 'Reorder level', kind: 'DECIMAL', formField: REORDER_BLOCK_FIELD },
  { key: REORDER_KEYS.qty, header: 'Reorder qty', kind: 'DECIMAL', formField: REORDER_BLOCK_FIELD },
  { key: REORDER_KEYS.type, header: 'Reorder type', kind: 'LOOKUP', formField: REORDER_BLOCK_FIELD },
];

/** The card's other fields (questions v1 rows 50–66), card order. */
const MORE_BLOCK: readonly BaseColumn[] = [
  { key: 'item_name_ta', header: 'Regional name', kind: 'TEXT', maxLength: 200 },
  { key: 'item_alias', header: 'Alias', kind: 'TEXT', maxLength: 200 },
  { key: 'item_sku', header: 'SKU', kind: 'TEXT', maxLength: 60 },
  { key: 'item_code', header: 'Item code', kind: 'TEXT', maxLength: 50 },
  { key: 'item_track_preset_id', header: 'Tracked as', kind: 'LOOKUP', always: true },
  { key: 'item_category_id', header: 'Category', kind: 'LOOKUP' },
  { key: 'item_section_id', header: 'Section', kind: 'LOOKUP' },
  { key: 'item_supplier_id', header: 'Supplier', kind: 'LOOKUP' },
  { key: 'item_sort_order', header: 'Display order', kind: 'INT', aliases: ['Sort order'] },
  { key: 'item_min_shelf_life_pct', header: 'Min shelf life %', kind: 'DECIMAL' },
  { key: 'item_itc_class', header: 'ITC', kind: 'LOOKUP' },
  { key: 'item_shortage_pct', header: 'Normal shortage %', kind: 'DECIMAL' },
  { key: 'item_barcode_sticker', header: 'Sticker', kind: 'YESNO' },
  { key: 'item_is_expiry_item', header: 'Has expiry', kind: 'YESNO' },
  { key: 'item_expiry_days', header: 'Shelf life days', kind: 'INT' },
  { key: 'item_intimate_before_days', header: 'Alert before days', kind: 'INT' },
  { key: 'item_notes', header: 'Notes', kind: 'TEXT', maxLength: 250, formField: NOTES_BLOCK_FIELD },
];

/** The Attributes block (21 of the card's 23: not Inclusive of tax, not A pack of its input). */
export const YESNO_ATTRIBUTES: readonly BaseColumn[] = [
  { key: 'item_is_active', header: 'Active', kind: 'YESNO' },
  { key: 'item_is_service', header: 'Service item', kind: 'YESNO' },
  { key: 'item_is_batch_based', header: 'Batch based', kind: 'YESNO' },
  { key: 'item_allow_sales', header: 'Sales', kind: 'YESNO' },
  { key: 'item_allow_sales_return', header: 'Sales return', kind: 'YESNO' },
  { key: 'item_allow_purchase', header: 'Allow purchase', kind: 'YESNO' },
  { key: 'item_allow_so', header: 'Allow SO', kind: 'YESNO' },
  { key: 'item_allow_neg_stock', header: 'Negative stock', kind: 'YESNO' },
  { key: 'item_allow_negative_so', header: 'Negative SO', kind: 'YESNO' },
  { key: 'item_weigh_scale', header: 'Weigh scale', kind: 'YESNO' },
  { key: 'item_retail_item', header: 'Retail item', kind: 'YESNO' },
  { key: 'item_allow_promo', header: 'Promotion', kind: 'YESNO' },
  { key: 'item_allow_loyalty', header: 'Loyalty', kind: 'YESNO' },
  { key: 'item_price_list', header: 'Price list', kind: 'YESNO' },
  { key: 'item_damagable_product', header: 'Damagable', kind: 'YESNO' },
  { key: 'item_allow_loading', header: 'Loading', kind: 'YESNO' },
  { key: 'item_allow_freight', header: 'Freight', kind: 'YESNO' },
];
const OTHER_ATTRIBUTES: readonly BaseColumn[] = [
  { key: 'item_stock_policy', header: 'Stock policy', kind: 'LOOKUP' },
  { key: 'item_packing_charge', header: 'Packing charge', kind: 'DECIMAL' },
  { key: 'item_food_type', header: 'Food type', kind: 'LOOKUP' },
  { key: 'item_label_note', header: 'Label note', kind: 'TEXT', maxLength: 500 },
];

/** The words of the fixed lists (what the template's Lists sheet offers). */
export const ITC_WORDS: readonly { word: string; value: string | null }[] = [
  { word: 'Eligible', value: null },
  { word: 'Ineligible', value: 'INELIGIBLE' },
  { word: 'Blocked 17(5)', value: 'BLOCKED_17_5' },
];
export const FOOD_TYPE_WORDS: readonly { word: string; value: string }[] = [
  { word: 'Veg', value: 'VEG' },
  { word: 'Non-veg', value: 'NON_VEG' },
  { word: 'Not food', value: 'NOT_FOOD' },
];
/**
 * Stock policy: an imported item has no Made from inputs, and the item save refuses any policy but
 * Normal on an item without a recipe (ITEM_RECIPE_POLICY_NEEDS_RECIPE). So only Normal is offered.
 */
export const STOCK_POLICY_WORDS: readonly { word: string; value: string }[] = [{ word: 'Normal', value: 'NORMAL' }];
export const STOCK_POLICY_ALL_WORDS: Record<string, string> = {
  NORMAL: 'Normal',
  MAKE_WHEN_SHORT: 'Make when short',
  NO_STOCK: 'No stock',
};
export const REORDER_TYPE_WORDS: readonly string[] = ['Purchase', 'Production'];

/** What the spec builder needs of the company. */
export interface ItemColumnsInput {
  formFields: readonly ImportFormField[];
  /** Every level 1–4 with whether it is switched on (in column order). */
  levels: readonly (ItemImportPriceLevel & { on: boolean })[];
  skipMrp: boolean;
}

/**
 * The MRP columns under inventory.skip_mrp (II-J08, 14-12): in the list as hidden, so a file's
 * MRP column is recognised for the MRP_OFF note (not COLUMN_UNKNOWN) and never read.
 */
export function mrpOffKeys(skipMrp: boolean): Set<string> {
  return new Set(skipMrp ? [1, 2, 3].map((n) => PRICE_KEYS.mrp(n)) : []);
}

/** The keys of a switched-off level's columns (their header in a file = LEVEL_OFF note). */
export function offLevelKeys(levels: ItemColumnsInput['levels']): Set<string> {
  const out = new Set<string>();
  for (const level of levels.filter((l) => !l.on)) {
    for (const n of [1, 2, 3]) {
      out.add(PRICE_KEYS.price(n, level.slot));
      out.add(PRICE_KEYS.priceWot(n, level.slot));
    }
  }
  return out;
}

function priceBlock(levels: ItemColumnsInput['levels']): BaseColumn[] {
  const out: BaseColumn[] = [];
  for (const n of [1, 2, 3]) {
    const pre = n === 1 ? '' : `Unit ${n} `;
    const cap = (text: string) => (n === 1 ? text.charAt(0).toUpperCase() + text.slice(1) : text);
    const prefixed = (text: string) => `${pre}${cap(text)}`;
    out.push({ key: PRICE_KEYS.cost(n), header: prefixed('cost'), kind: 'DECIMAL', formField: PRICE_BLOCK_FIELD });
    out.push({ key: PRICE_KEYS.costWot(n), header: prefixed('cost w/o tax'), kind: 'DECIMAL', formField: PRICE_BLOCK_FIELD });
    for (const level of levels) {
      const letter = level.slot.toUpperCase();
      const shortName = level.short?.trim() || '';
      out.push({
        key: PRICE_KEYS.price(n, level.slot),
        header: `${pre}${level.name} price`,
        kind: 'DECIMAL',
        formField: PRICE_BLOCK_FIELD,
        aliases: [`${pre}Price ${letter}`, ...(shortName ? [`${pre}${shortName} price`, `${pre}${shortName}`] : [])],
      });
      out.push({
        key: PRICE_KEYS.priceWot(n, level.slot),
        header: `${pre}${level.name} w/o tax`,
        kind: 'DECIMAL',
        formField: PRICE_BLOCK_FIELD,
        aliases: [`${pre}Price ${letter} w/o tax`, ...(shortName ? [`${pre}${shortName} w/o tax`] : [])],
      });
    }
    // Under inventory.skip_mrp it is hidden (mrpOffKeys), not left out (II-J08).
    out.push({ key: PRICE_KEYS.mrp(n), header: `${pre}MRP`, kind: 'DECIMAL', formField: PRICE_BLOCK_FIELD, aliases: [prefixed('max price')] });
    out.push({ key: PRICE_KEYS.min(n), header: prefixed('min price'), kind: 'DECIMAL', formField: PRICE_BLOCK_FIELD });
  }
  return out;
}

/**
 * The client's columns in file order, each with its header (" (optional)" on an always-column the
 * card hides), its aliases (the card's label, the standard words, the key) and `hidden`. The
 * columns of a switched-off price level are in the list as hidden (a file's column of one is
 * recognised, for the LEVEL_OFF note, and never read); so are the MRP columns under
 * inventory.skip_mrp (the MRP_OFF note).
 */
export function itemColumns(input: ItemColumnsInput): ImportColumnSpec[] {
  const fieldOf = new Map(input.formFields.map((field) => [field.fieldName, field] as const));
  const off = offLevelKeys(input.levels);
  const mrpOff = mrpOffKeys(input.skipMrp);
  const all: BaseColumn[] = [
    ...MUST_HAVES,
    ...UNIT_BLOCK,
    ...BARCODE_BLOCK,
    ...priceBlock(input.levels),
    ...REORDER_BLOCK,
    ...MORE_BLOCK,
    ...YESNO_ATTRIBUTES,
    ...OTHER_ATTRIBUTES,
  ];
  return all.map((base) => {
    const field = fieldOf.get(base.formField ?? base.key) ?? null;
    const hiddenOnCard = field !== null && (!field.sectionVisible || !field.fieldVisible);
    const plain = base.header.replace(/\s*\*$/, '');
    const header = hiddenOnCard && base.always ? `${plain} (optional)` : base.header;
    // The card's own label is an alias only for a field of its own (not a block's tab label).
    const cardLabel = field && !base.formField ? [field.guiName ?? '', field.secondaryText ?? ''] : [];
    const aliases = [plain, ...(base.aliases ?? []), ...cardLabel, base.key]
      .map((alias) => alias.trim())
      .filter((alias) => alias !== '');
    return {
      key: base.key,
      header,
      aliases: [...new Set(aliases)],
      kind: base.kind,
      maxLength: base.maxLength,
      always: base.always === true,
      mustType: base.key === 'item_name_en',
      required: base.required === true,
      hidden: off.has(base.key) || mrpOff.has(base.key) || (hiddenOnCard && base.always !== true),
    };
  });
}

/**
 * The grid's first columns (decision 24): name, Tax, HSN, Group, Base unit, Barcode, Cost, Cost
 * w/o tax, the default level's pair, MRP; then the rest in file order.
 */
export function gridLead(defaultSlot: string | null): string[] {
  return [
    'item_name_en',
    'item_default_tax_id',
    'item_hsn_code',
    'item_group_id',
    UNIT_KEYS.unit(1),
    MAIN_BARCODE_KEY,
    PRICE_KEYS.cost(1),
    PRICE_KEYS.costWot(1),
    ...(defaultSlot ? [PRICE_KEYS.price(1, defaultSlot), PRICE_KEYS.priceWot(1, defaultSlot)] : []),
    PRICE_KEYS.mrp(1),
  ];
}

/** The check answer's `columns[]`: the visible columns in grid order. */
export function gridColumns(
  specs: readonly ImportColumnSpec[],
  inFile: ReadonlySet<string>,
  defaultSlot: string | null,
): ImportCheckColumn[] {
  return gridColumnsOf(specs, inFile, gridLead(defaultSlot), 'item_name_en');
}

/** The unit number (1–3) of a unit / price / barcode / weight key; null for others. */
export function unitNoOf(key: string): 1 | 2 | 3 | null {
  const match = /^u([123])_/.exec(key);
  return match ? (Number(match[1]) as 1 | 2 | 3) : null;
}
