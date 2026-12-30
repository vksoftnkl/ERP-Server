import { gridColumnsOf, headerKey, type ImportColumnSpec } from 'src/common/master-import/import-columns';
import type { ImportCheckColumn, ImportColumnKind } from 'src/common/master-import/import-types';
import type { ImportFormField } from 'src/common/master-import/import-visibility';
import type { ItemImportPriceLevel } from './types/item-import-api.types';

/**
 * Item Import rev 3 (addendum 1 of plan-item-import-2026-12-14, 17-12) — the item column spec,
 * built per company: the price levels switched on, inventory.skip_mrp, and the Item card's
 * Visibility Settings (menu 29, Desktop). File order (R3-11): Item name, Item group, Brand, Tax,
 * HSN code, Prices with tax?, then the Unit 1 block, the Unit 2 block, the Unit 3 block (each:
 * unit, count or kg, barcode, cost, one price per level, MRP), then MORE (optional) — Units, Prices,
 * Item, Expiry · label, Reorder, the Yes / No ticks. Units go biggest first: "Unit 2 in one Unit 1"
 * = how many Unit 2 make one Unit 1 (the card's own iuc_unit_factor); the last unit filled is the
 * base. A hidden field, or a hidden block (Unit Conversion grid, Pricing, Barcodes, Reorder, Notes
 * tabs), has no column; Item name, Tax, HSN, Tracked as, Item group, Brand and Unit 1 are always in
 * the file (" (optional)" when hidden). Gone in rev 3: the "w/o tax" twins (one switch instead),
 * Base unit / holds / Base weight, More barcodes, Stock policy (always Normal). Left out (decision
 * 22): kit Made from / A pack of its input, scrap, photo, purchase unit, branch / godown / qty-wise
 * prices, Disc / Loading / Freight / PV, Inclusive of tax. The sticker's Design is in since 30-12.
 */

/** The block a column sits in (the band row of the template, R3-9). */
export type ItemColumnBlock = 'ITEM' | 'U1' | 'U2' | 'U3' | 'MORE';

interface BaseColumn {
  key: string;
  header: string;
  kind: ImportColumnKind;
  block: ItemColumnBlock;
  maxLength?: number;
  always?: boolean;
  required?: boolean;
  /** The card's form_field row that shows / hides it (default: the key itself). */
  formField?: string;
  aliases?: string[];
}

/** The keys of the unit blocks, by unit (1 = the biggest, the last filled = the base). */
export const UNIT_KEYS = {
  unit: (n: 1 | 2 | 3) => `u${n}_unit`,
  /** How many of unit n make one of unit n − 1 (the card's iuc_unit_factor). */
  count: (n: 2 | 3) => `u${n}_count`,
  weight: (n: 1 | 2 | 3) => `u${n}_weight`,
  /** The unit's barcodes, a comma list. */
  barcode: (n: 1 | 2 | 3) => `u${n}_barcode`,
} as const;
export const DEFAULT_UNIT_KEY = 'default_unit';
export const BIG_UNIT_KEY = 'big_unit';
/** The Item card's Design: the label design its stickers print in. */
export const DESIGN_KEY = 'item_barcode_sticker_id';

/** R3-5: one switch for the row's cost and prices; MORE's own one for the cost (blank = the first). */
export const SWITCH_KEYS = {
  prices: 'price_with_tax',
  cost: 'cost_with_tax',
} as const;

/** The price keys of one unit (each typed with or without tax by its switch). */
export const PRICE_KEYS = {
  cost: (n: number) => `u${n}_cost`,
  price: (n: number, slot: string) => `u${n}_price_${slot}`,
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

const ITEM_BLOCK: readonly BaseColumn[] = [
  { key: 'item_name_en', header: 'Item name *', kind: 'TEXT', block: 'ITEM', maxLength: 200, always: true, required: true, aliases: ['Item name', 'Name'] },
  { key: 'item_group_id', header: 'Item group *', kind: 'LOOKUP', block: 'ITEM', always: true, required: true, aliases: ['Item group', 'Group'] },
  { key: 'item_brand_id', header: 'Brand', kind: 'LOOKUP', block: 'ITEM', always: true },
  { key: 'item_default_tax_id', header: 'Tax *', kind: 'LOOKUP', block: 'ITEM', always: true, required: true, aliases: ['Tax', 'Tax rate'] },
  { key: 'item_hsn_code', header: 'HSN code *', kind: 'DIGITS', block: 'ITEM', maxLength: 8, always: true, required: true, aliases: ['HSN', 'HSN code', 'HSN / SAC'] },
  { key: SWITCH_KEYS.prices, header: 'Prices with tax?', kind: 'YESNO', block: 'ITEM', formField: PRICE_BLOCK_FIELD, aliases: ['Prices with tax', 'Price with tax'] },
];

/** A level's name that would read as another column of the block ("Unit 1 MRP"): it keeps " price". */
const RESERVED_LEVEL_WORDS = new Set(['mrp', 'cost', 'barcode', 'barcodes', 'kg', 'min price', 'max price']);

/** One unit's block (R3-11): unit, count (Unit 1: kg), barcode, cost, a price per level, MRP. */
function unitBlock(n: 1 | 2 | 3, levels: ItemColumnsInput['levels']): BaseColumn[] {
  const block = `U${n}` as ItemColumnBlock;
  const name = `Unit ${n}`;
  const first = n === 1;
  const out: BaseColumn[] = [];
  out.push(
    first
      ? { key: UNIT_KEYS.unit(1), header: 'Unit 1 *', kind: 'LOOKUP', block, always: true, required: true, formField: UNIT_BLOCK_FIELD, aliases: ['Unit 1', 'Unit', 'UOM'] }
      : { key: UNIT_KEYS.unit(n), header: name, kind: 'LOOKUP', block, formField: UNIT_BLOCK_FIELD, aliases: [`UOM ${n}`] },
  );
  if (first) {
    out.push({ key: UNIT_KEYS.weight(1), header: 'Unit 1 kg', kind: 'DECIMAL', block, formField: UNIT_BLOCK_FIELD, aliases: ['Unit 1 weight kg', 'Unit 1 weight', 'Weight kg'] });
  } else {
    const count = n as 2 | 3;
    out.push({ key: UNIT_KEYS.count(count), header: `${name} in one Unit ${n - 1}`, kind: 'DECIMAL', block, formField: UNIT_BLOCK_FIELD, aliases: [`${name} count`] });
  }
  out.push({
    key: UNIT_KEYS.barcode(n),
    header: `${name} barcode`,
    kind: 'TEXT',
    block,
    formField: BARCODE_BLOCK_FIELD,
    aliases: [`${name} barcodes`, ...(first ? ['Barcode', 'Barcodes', 'EAN'] : [])],
  });
  out.push({
    key: PRICE_KEYS.cost(n),
    header: `${name} cost`,
    kind: 'DECIMAL',
    block,
    formField: PRICE_BLOCK_FIELD,
    aliases: [`${name} cost price`, ...(first ? ['Cost', 'Cost price'] : [])],
  });
  for (const level of levels) {
    const letter = level.slot.toUpperCase();
    const shortName = level.short?.trim() || '';
    const reserved = RESERVED_LEVEL_WORDS.has(level.name.trim().toLowerCase());
    out.push({
      key: PRICE_KEYS.price(n, level.slot),
      header: reserved ? `${name} ${level.name} price` : `${name} ${level.name}`,
      kind: 'DECIMAL',
      block,
      formField: PRICE_BLOCK_FIELD,
      aliases: [
        `${name} ${level.name} price`,
        `${name} Price ${letter}`,
        ...(shortName ? [`${name} ${shortName}`, `${name} ${shortName} price`] : []),
        ...(first ? [`${level.name} price`, `Price ${letter}`, ...(shortName ? [shortName, `${shortName} price`] : [])] : []),
      ],
    });
  }
  // Under inventory.skip_mrp it is hidden (mrpOffKeys), not left out (II-J08).
  out.push({
    key: PRICE_KEYS.mrp(n),
    header: `${name} MRP`,
    kind: 'DECIMAL',
    block,
    formField: PRICE_BLOCK_FIELD,
    aliases: [`${name} max price`, ...(first ? ['MRP', 'Max price'] : [])],
  });
  return out;
}

/** MORE (optional), R3-8: grouped as on the card (mockup v3 F). */
const MORE_UNITS: readonly BaseColumn[] = [
  { key: DEFAULT_UNIT_KEY, header: 'Default unit', kind: 'LOOKUP', block: 'MORE', formField: UNIT_BLOCK_FIELD },
  { key: BIG_UNIT_KEY, header: 'Big unit', kind: 'LOOKUP', block: 'MORE', formField: UNIT_BLOCK_FIELD },
  { key: UNIT_KEYS.weight(2), header: 'Unit 2 kg', kind: 'DECIMAL', block: 'MORE', formField: UNIT_BLOCK_FIELD, aliases: ['Unit 2 weight kg', 'Unit 2 weight'] },
  { key: UNIT_KEYS.weight(3), header: 'Unit 3 kg', kind: 'DECIMAL', block: 'MORE', formField: UNIT_BLOCK_FIELD, aliases: ['Unit 3 weight kg', 'Unit 3 weight'] },
];
const MORE_PRICES: readonly BaseColumn[] = [
  { key: SWITCH_KEYS.cost, header: 'Cost with tax?', kind: 'YESNO', block: 'MORE', formField: PRICE_BLOCK_FIELD, aliases: ['Cost with tax'] },
  { key: PRICE_KEYS.min(1), header: 'Unit 1 min price', kind: 'DECIMAL', block: 'MORE', formField: PRICE_BLOCK_FIELD, aliases: ['Min price'] },
  { key: PRICE_KEYS.min(2), header: 'Unit 2 min price', kind: 'DECIMAL', block: 'MORE', formField: PRICE_BLOCK_FIELD },
  { key: PRICE_KEYS.min(3), header: 'Unit 3 min price', kind: 'DECIMAL', block: 'MORE', formField: PRICE_BLOCK_FIELD },
];
const MORE_ITEM: readonly BaseColumn[] = [
  { key: 'item_track_preset_id', header: 'Tracked as', kind: 'LOOKUP', block: 'MORE', always: true },
  { key: 'item_category_id', header: 'Category', kind: 'LOOKUP', block: 'MORE' },
  { key: 'item_section_id', header: 'Section', kind: 'LOOKUP', block: 'MORE' },
  { key: 'item_supplier_id', header: 'Supplier', kind: 'LOOKUP', block: 'MORE' },
  { key: 'item_name_ta', header: 'Regional name', kind: 'TEXT', block: 'MORE', maxLength: 200 },
  { key: 'item_alias', header: 'Alias', kind: 'TEXT', block: 'MORE', maxLength: 200 },
  { key: 'item_sku', header: 'SKU', kind: 'TEXT', block: 'MORE', maxLength: 60 },
  { key: 'item_code', header: 'Item code', kind: 'TEXT', block: 'MORE', maxLength: 50 },
  { key: 'item_sort_order', header: 'Display order', kind: 'INT', block: 'MORE', aliases: ['Sort order'] },
  { key: 'item_min_shelf_life_pct', header: 'Min shelf life %', kind: 'DECIMAL', block: 'MORE' },
  { key: 'item_itc_class', header: 'ITC', kind: 'LOOKUP', block: 'MORE' },
  { key: 'item_shortage_pct', header: 'Normal shortage %', kind: 'DECIMAL', block: 'MORE' },
  { key: 'item_notes', header: 'Notes', kind: 'TEXT', block: 'MORE', maxLength: 250, formField: NOTES_BLOCK_FIELD },
];
const MORE_EXPIRY_LABEL: readonly BaseColumn[] = [
  { key: 'item_barcode_sticker', header: 'Sticker', kind: 'YESNO', block: 'MORE' },
  { key: DESIGN_KEY, header: 'Design', kind: 'LOOKUP', block: 'MORE' },
  { key: 'item_is_expiry_item', header: 'Has expiry', kind: 'YESNO', block: 'MORE' },
  { key: 'item_expiry_days', header: 'Shelf life days', kind: 'INT', block: 'MORE' },
  { key: 'item_intimate_before_days', header: 'Alert before days', kind: 'INT', block: 'MORE' },
  { key: 'item_packing_charge', header: 'Packing charge', kind: 'DECIMAL', block: 'MORE' },
  { key: 'item_food_type', header: 'Food type', kind: 'LOOKUP', block: 'MORE' },
  { key: 'item_label_note', header: 'Label note', kind: 'TEXT', block: 'MORE', maxLength: 500 },
];
const MORE_REORDER: readonly BaseColumn[] = [
  { key: REORDER_KEYS.godown, header: 'Reorder godown', kind: 'LOOKUP', block: 'MORE', formField: REORDER_BLOCK_FIELD },
  { key: REORDER_KEYS.min, header: 'Min qty', kind: 'DECIMAL', block: 'MORE', formField: REORDER_BLOCK_FIELD, aliases: ['Min level'] },
  { key: REORDER_KEYS.max, header: 'Max qty', kind: 'DECIMAL', block: 'MORE', formField: REORDER_BLOCK_FIELD, aliases: ['Max level'] },
  { key: REORDER_KEYS.level, header: 'Reorder level', kind: 'DECIMAL', block: 'MORE', formField: REORDER_BLOCK_FIELD },
  { key: REORDER_KEYS.qty, header: 'Reorder qty', kind: 'DECIMAL', block: 'MORE', formField: REORDER_BLOCK_FIELD },
  { key: REORDER_KEYS.type, header: 'Reorder type', kind: 'LOOKUP', block: 'MORE', formField: REORDER_BLOCK_FIELD },
];

/** The Attributes block (17 Yes / No ticks; not Inclusive of tax, not A pack of its input). */
export const YESNO_ATTRIBUTES: readonly BaseColumn[] = [
  { key: 'item_is_active', header: 'Active', kind: 'YESNO', block: 'MORE' },
  { key: 'item_is_service', header: 'Service item', kind: 'YESNO', block: 'MORE' },
  { key: 'item_is_batch_based', header: 'Batch based', kind: 'YESNO', block: 'MORE' },
  { key: 'item_allow_sales', header: 'Sales', kind: 'YESNO', block: 'MORE' },
  { key: 'item_allow_sales_return', header: 'Sales return', kind: 'YESNO', block: 'MORE' },
  { key: 'item_allow_purchase', header: 'Allow purchase', kind: 'YESNO', block: 'MORE' },
  { key: 'item_allow_so', header: 'Allow SO', kind: 'YESNO', block: 'MORE' },
  { key: 'item_allow_neg_stock', header: 'Negative stock', kind: 'YESNO', block: 'MORE' },
  { key: 'item_allow_negative_so', header: 'Negative SO', kind: 'YESNO', block: 'MORE' },
  { key: 'item_weigh_scale', header: 'Weigh scale', kind: 'YESNO', block: 'MORE' },
  { key: 'item_retail_item', header: 'Retail item', kind: 'YESNO', block: 'MORE' },
  { key: 'item_allow_promo', header: 'Promotion', kind: 'YESNO', block: 'MORE' },
  { key: 'item_allow_loyalty', header: 'Loyalty', kind: 'YESNO', block: 'MORE' },
  { key: 'item_price_list', header: 'Price list', kind: 'YESNO', block: 'MORE' },
  { key: 'item_damagable_product', header: 'Damagable', kind: 'YESNO', block: 'MORE' },
  { key: 'item_allow_loading', header: 'Loading', kind: 'YESNO', block: 'MORE' },
  { key: 'item_allow_freight', header: 'Freight', kind: 'YESNO', block: 'MORE' },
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
 * Stock policy (rev 3: no column, R3-8): an imported item has no Made from inputs, and the item save
 * refuses any policy but Normal on an item without a recipe (ITEM_RECIPE_POLICY_NEEDS_RECIPE). So
 * every imported item is saved Normal; the words are for the defaults list only.
 */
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
    }
  }
  return out;
}

/** Every column in file order (R3-11), each with its block. */
function allColumns(levels: ItemColumnsInput['levels']): BaseColumn[] {
  return [
    ...ITEM_BLOCK,
    ...unitBlock(1, levels),
    ...unitBlock(2, levels),
    ...unitBlock(3, levels),
    ...MORE_UNITS,
    ...MORE_PRICES,
    ...MORE_ITEM,
    ...MORE_EXPIRY_LABEL,
    ...MORE_REORDER,
    ...YESNO_ATTRIBUTES,
  ];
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
  return allColumns(input.levels).map((base) => {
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

/** Each column key's block (ITEM, U1, U2, U3, MORE), for the template's band row. */
export function itemColumnBlocks(levels: ItemColumnsInput['levels']): Map<string, ItemColumnBlock> {
  return new Map(allColumns(levels).map((base) => [base.key, base.block] as const));
}

/**
 * The grid's first columns (R3-13, replaces decision 24): Item name, Group, Tax, HSN, Unit 1, Unit 2,
 * in Unit 1, Unit 3, in Unit 2 (the screen puts Problem here), then the prices of Unit 1, 2 and 3
 * (cost, each switched-on level, MRP); then the rest in file order.
 */
export function gridLead(slots: readonly string[]): string[] {
  return [
    'item_name_en',
    'item_group_id',
    'item_default_tax_id',
    'item_hsn_code',
    UNIT_KEYS.unit(1),
    UNIT_KEYS.unit(2),
    UNIT_KEYS.count(2),
    UNIT_KEYS.unit(3),
    UNIT_KEYS.count(3),
    ...[1, 2, 3].flatMap((n) => [PRICE_KEYS.cost(n), ...slots.map((slot) => PRICE_KEYS.price(n, slot)), PRICE_KEYS.mrp(n)]),
  ];
}

/** The check answer's `columns[]`: the visible columns in grid order. */
export function gridColumns(
  specs: readonly ImportColumnSpec[],
  inFile: ReadonlySet<string>,
  slots: readonly string[],
): ImportCheckColumn[] {
  return gridColumnsOf(specs, inFile, gridLead(slots), 'item_name_en');
}

/** The unit number (1–3) of a unit / price / barcode / weight / count key; null for others. */
export function unitNoOf(key: string): 1 | 2 | 3 | null {
  const match = /^u([123])_/.exec(key);
  return match ? (Number(match[1]) as 1 | 2 | 3) : null;
}

/**
 * R3-10 — the headers that only the 14-12 template had (units base first, counted in base units, a
 * "w/o tax" twin per price). Its numbers would be read the other way round now, so such a file (or a
 * problem file saved from an old check) is refused before any row is read.
 */
export const OLD_TEMPLATE_HEADERS: readonly string[] = ['Base unit', 'Unit 2 holds', 'Unit 3 holds', 'Base weight kg', 'More barcodes'];

/** The first header of `headers` that marks a 14-12 file, as typed; null when there is none. */
export function oldTemplateMarker(headers: readonly string[]): string | null {
  const markers = new Set(OLD_TEMPLATE_HEADERS.map((header) => headerKey(header)));
  for (const header of headers) {
    const key = headerKey(header);
    if (key && (markers.has(key) || /w\/o tax$/.test(key))) {
      return header.trim();
    }
  }
  return null;
}
