import { Prisma } from '@prisma/client';
import { nameKey } from 'src/common/party/party-name-offer';

/**
 * Item Import plan rev 1 §5.1 — every master the item file names, loaded once per call (units,
 * groups, brands, categories, sections, taxes, presets, the company's suppliers, the branch's
 * godowns, the price levels), and who already holds the file's names, codes, SKUs and barcodes
 * (in bulk). Read-only.
 */
type RawClient = Pick<Prisma.TransactionClient, '$queryRaw'>;

/** One master entry: its id, its name, and the other words that may name it. */
export interface MasterEntry {
  id: string;
  name: string;
  /** Alias, short name, code: tried only when no entry has the typed name. */
  others: (string | null)[];
}

export interface UnitEntry extends MasterEntry {
  decimals: number;
}
export interface GroupEntry extends MasterEntry {
  taxId: string | null;
  hsn: string | null;
  unitId: string | null;
  presetId: string | null;
}
export interface CategoryEntry extends MasterEntry {
  taxId: string | null;
  hsn: string | null;
  unitId: string | null;
}
export interface TaxEntry extends MasterEntry {
  rate: Prisma.Decimal;
  cessPerc: Prisma.Decimal;
  cessQty: Prisma.Decimal;
}
export interface PresetEntry extends MasterEntry {
  code: string | null;
}

export interface ItemImportMasters {
  units: UnitEntry[];
  groups: GroupEntry[];
  brands: MasterEntry[];
  categories: CategoryEntry[];
  sections: MasterEntry[];
  taxes: TaxEntry[];
  presets: PresetEntry[];
  suppliers: MasterEntry[];
  godowns: MasterEntry[];
  /** The label designs the Item card's Design offers (dropdown 81). */
  designs: MasterEntry[];
}

/** The price levels 1–4 (fixed.price_levels) with their switch. */
export interface PriceLevelRow {
  id: number;
  name: string;
  short: string | null;
  active: boolean;
}

const dec = (value: Prisma.Decimal | string | number | null | undefined): Prisma.Decimal =>
  new Prisma.Decimal(value ?? 0);

/** The live (active, not deleted) masters an item names; suppliers and presets of this company or shared. */
export async function loadItemImportMasters(
  client: RawClient,
  scope: { companyId: string; branchId: string },
): Promise<ItemImportMasters> {
  const [units, groups, brands, categories, sections, taxes, presets, suppliers, godowns, designs] = await Promise.all([
    client.$queryRaw<{ id: string; name: string; alias: string | null; code: string | null; decimals: number | null }[]>`
      SELECT unit_id::text AS id, unit_name AS name, unit_alias AS alias, unit_code AS code,
             unit_decimal_count::int AS decimals
        FROM inventory.item_unit_master
       WHERE unit_is_active AND NOT unit_is_deleted
       ORDER BY unit_name`,
    client.$queryRaw<
      {
        id: string;
        name: string;
        alias: string | null;
        short: string | null;
        tax_id: string | null;
        hsn: string | null;
        unit_id: string | null;
        preset_id: string | null;
      }[]
    >`
      SELECT itg_id::text AS id, itg_name AS name, itg_alias AS alias, itg_short AS short,
             itg_default_tax_id::text AS tax_id, itg_default_hsn AS hsn, itg_default_uom_id::text AS unit_id,
             itg_track_preset_id::text AS preset_id
        FROM inventory.item_group_master
       WHERE itg_is_active AND NOT itg_is_deleted
       ORDER BY itg_name`,
    client.$queryRaw<{ id: string; name: string; alias: string | null; short: string | null }[]>`
      SELECT brand_id::text AS id, brand_name AS name, brand_alias AS alias, brand_short AS short
        FROM inventory.item_brand_master
       WHERE brand_is_active AND NOT brand_is_deleted
       ORDER BY brand_name`,
    client.$queryRaw<
      { id: string; name: string; alias: string | null; short: string | null; tax_id: string | null; hsn: string | null; unit_id: string | null }[]
    >`
      SELECT category_id::text AS id, category_name AS name, category_alias AS alias, category_short AS short,
             category_default_tax_id::text AS tax_id, category_default_hsn AS hsn,
             category_default_uom_id::text AS unit_id
        FROM inventory.item_category_master
       WHERE category_is_active AND NOT category_is_deleted
       ORDER BY category_name`,
    client.$queryRaw<{ id: string; name: string; alias: string | null; short: string | null }[]>`
      SELECT sec_id::text AS id, sec_name AS name, sec_alias AS alias, sec_short AS short
        FROM inventory.item_section_master
       WHERE sec_is_active AND NOT sec_is_deleted
       ORDER BY sec_name`,
    client.$queryRaw<
      {
        id: string;
        name: string;
        code: string | null;
        rate: Prisma.Decimal | null;
        cess: Prisma.Decimal | null;
        acess: Prisma.Decimal | null;
        cess_unit: Prisma.Decimal | null;
        acess_unit: Prisma.Decimal | null;
      }[]
    >`
      SELECT tax_id::text AS id, tax_name AS name, tax_code AS code, tax_rate_perc AS rate,
             tax_cess_perc AS cess, tax_acess_perc AS acess,
             tax_cess_per_unit AS cess_unit, tax_acess_per_unit AS acess_unit
        FROM inventory.tax_rate_master
       WHERE tax_is_active AND NOT tax_is_deleted
       ORDER BY tax_sort_order NULLS LAST, tax_name`,
    client.$queryRaw<{ id: string; name: string; code: string | null }[]>`
      SELECT spt_id::text AS id, spt_name AS name, spt_code AS code
        FROM stock.stock_track_preset
       WHERE spt_is_active AND NOT spt_is_deleted
         AND (spt_company_id IS NULL OR spt_company_id = ${scope.companyId}::uuid)
       ORDER BY spt_name`,
    client.$queryRaw<{ id: string; name: string; short: string | null }[]>`
      SELECT sup_id::text AS id, sup_name AS name, sup_short AS short
        FROM purchase.suppliers
       WHERE sup_is_active AND NOT sup_is_deleted
         AND (sup_company_id IS NULL OR sup_company_id = ${scope.companyId}::uuid)
       ORDER BY sup_name`,
    client.$queryRaw<{ id: string; name: string; short: string | null; code: string | null }[]>`
      SELECT gdl_id::text AS id, gdl_name AS name, gdl_short AS short, gdl_code AS code
        FROM inventory.godown_locations
       WHERE gdl_is_active AND NOT gdl_is_deleted AND gdl_branch_id = ${scope.branchId}::uuid
       ORDER BY gdl_name`,
    // Dropdown 81 for an item of the company; the save judges it again (assertStickerDesign).
    client.$queryRaw<{ id: string; name: string }[]>`
      SELECT t.ptl_id::text AS id, t.ptl_name AS name
        FROM public.print_template t
        JOIN public.print_purpose p ON p.ppo_id = t.ptl_purpose_id
        JOIN public.print_template_version v ON v.ptv_id = t.ptl_published_rev_id
       WHERE t.ptl_is_active AND NOT t.ptl_is_deleted AND NOT p.ppo_is_deleted
         AND p.ppo_code IN ('ITEM_LABEL', 'PACK_LABEL', 'SHELF_LABEL')
         AND v.ptv_status = 'PUBLISHED' AND NOT v.ptv_is_deleted AND v.ptv_label_width_mm IS NOT NULL
         AND (t.ptl_company_id IS NULL OR t.ptl_company_id = ${scope.companyId}::uuid)
         AND (p.ppo_company_id IS NULL OR p.ppo_company_id = ${scope.companyId}::uuid)
       ORDER BY p.ppo_sort_order, t.ptl_name`,
  ]);
  return {
    units: units.map((u) => ({ id: u.id, name: u.name, others: [u.alias, u.code], decimals: u.decimals ?? 0 })),
    groups: groups.map((g) => ({
      id: g.id,
      name: g.name,
      others: [g.alias, g.short],
      taxId: g.tax_id,
      hsn: g.hsn,
      unitId: g.unit_id,
      presetId: g.preset_id,
    })),
    brands: brands.map((b) => ({ id: b.id, name: b.name, others: [b.alias, b.short] })),
    categories: categories.map((c) => ({
      id: c.id,
      name: c.name,
      others: [c.alias, c.short],
      taxId: c.tax_id,
      hsn: c.hsn,
      unitId: c.unit_id,
    })),
    sections: sections.map((s) => ({ id: s.id, name: s.name, others: [s.alias, s.short] })),
    taxes: taxes.map((t) => ({
      id: t.id,
      name: t.name,
      others: [t.code],
      rate: dec(t.rate),
      cessPerc: dec(t.cess).plus(dec(t.acess)),
      cessQty: dec(t.cess_unit).plus(dec(t.acess_unit)),
    })),
    presets: presets.map((p) => ({ id: p.id, name: p.name, others: [p.code], code: p.code })),
    suppliers: suppliers.map((s) => ({ id: s.id, name: s.name, others: [s.short] })),
    godowns: godowns.map((g) => ({ id: g.id, name: g.name, others: [g.short, g.code] })),
    designs: designs.map((d) => ({ id: d.id, name: d.name, others: [] })),
  };
}

/** fixed.price_levels 1–4, as stored. */
export async function loadPriceLevels(client: RawClient): Promise<PriceLevelRow[]> {
  const rows = await client.$queryRaw<{ id: number; name: string; short: string | null; active: boolean }[]>`
    SELECT price_lvl_id::int AS id, price_lvl_name AS name, price_lvl_short AS short,
           (price_lvl_is_active AND NOT COALESCE("price_lvl_isDeleted", false)) AS active
      FROM fixed.price_levels
     WHERE price_lvl_id BETWEEN 1 AND 4
     ORDER BY price_lvl_id`;
  return rows;
}

/** A cell matched against a master: the entry, none, or the names it matches. */
export type MasterMatch<T> = { kind: 'OK'; entry: T } | { kind: 'NONE' } | { kind: 'MANY'; names: string[] };

/**
 * A master list indexed for matchMaster (review fix 6): the entries under their name as typed
 * (trimmed), under nameKey(name) (case and spaces ignored), and under nameKey of each other word.
 * Each list keeps the entries' order, so a match reads the same as a scan of the list.
 */
interface MasterIndex<T extends MasterEntry> {
  size: number;
  exact: Map<string, T[]>;
  key: Map<string, T[]>;
  other: Map<string, T[]>;
}

/** One index per master list (the lists are read once per call and never changed after). */
const MASTER_INDEXES = new WeakMap<readonly MasterEntry[], MasterIndex<MasterEntry>>();

function pushTo<T>(map: Map<string, T[]>, key: string, entry: T): void {
  const list = map.get(key);
  if (list) {
    list.push(entry);
  } else {
    map.set(key, [entry]);
  }
}

function indexOf<T extends MasterEntry>(entries: readonly T[]): MasterIndex<T> {
  const cached = MASTER_INDEXES.get(entries) as MasterIndex<T> | undefined;
  if (cached && cached.size === entries.length) {
    return cached;
  }
  const index: MasterIndex<T> = { size: entries.length, exact: new Map(), key: new Map(), other: new Map() };
  for (const entry of entries) {
    pushTo(index.exact, entry.name.trim(), entry);
    pushTo(index.key, nameKey(entry.name), entry);
    for (const other of entry.others) {
      if (other !== null && other.trim() !== '') {
        pushTo(index.other, nameKey(other), entry);
      }
    }
  }
  MASTER_INDEXES.set(entries, index as unknown as MasterIndex<MasterEntry>);
  return index;
}

/**
 * Plan decision 15: the exact name (as typed, trimmed) first; then the name with case and spaces
 * ignored; then the other words (alias, short name, code). Two hits at the step that finds any =
 * MANY (dev has both "Box" and "BOX": "BOX" is one, "box" is two). Review fix 6: read from the
 * list's index (built once per list), not a scan of every entry per cell; the answer is the same.
 */
export function matchMaster<T extends MasterEntry>(value: string, entries: readonly T[]): MasterMatch<T> {
  const typed = value.trim();
  const index = indexOf(entries);
  const typedKey = nameKey(typed);
  for (const found of [index.exact.get(typed), index.key.get(typedKey), index.other.get(typedKey)]) {
    if (!found || found.length === 0) {
      continue;
    }
    const hits = new Map<string, T>();
    for (const entry of found) {
      hits.set(entry.id, entry);
    }
    if (hits.size === 1) {
      return { kind: 'OK', entry: [...hits.values()][0] };
    }
    return { kind: 'MANY', names: [...hits.values()].map((entry) => entry.name) };
  }
  return { kind: 'NONE' };
}

/** "5", "5%", "5.0 %" → 5 (a tax typed by its rate); null when not a rate. */
export function rateOf(value: string): Prisma.Decimal | null {
  const text = value.trim().replace(/\s*%$/, '');
  return /^\d+(\.\d+)?$/.test(text) ? new Prisma.Decimal(text) : null;
}

/** The tax a cell names: by name (decision 15), else by rate when exactly one live tax has it (decision 17). */
export function matchTax(
  value: string,
  taxes: readonly TaxEntry[],
): MasterMatch<TaxEntry> | { kind: 'RATE_MANY'; names: string[] } {
  const byName = matchMaster(value, taxes);
  if (byName.kind !== 'NONE') {
    return byName;
  }
  const rate = rateOf(value);
  if (!rate) {
    return byName;
  }
  const hits = taxes.filter((tax) => tax.rate.equals(rate));
  if (hits.length === 1) {
    return { kind: 'OK', entry: hits[0] };
  }
  return hits.length > 1 ? { kind: 'RATE_MANY', names: hits.map((tax) => tax.name) } : { kind: 'NONE' };
}

/** Who already holds the file's names, codes, SKUs (this company's items and shared ones) and barcodes (any item). */
export interface ItemImportHolders {
  /** nameKey → the item's name and when it was added. */
  names: Map<string, { name: string; createdOn: Date | null }>;
  /** lower(code) → the holder's name. */
  codes: Map<string, string>;
  skus: Map<string, string>;
  /** UPPER(barcode) → the holder's name. */
  barcodes: Map<string, string>;
}

export async function loadItemHolders(
  client: RawClient,
  input: { companyId: string; names: string[]; codes: string[]; skus: string[]; barcodes: string[] },
): Promise<ItemImportHolders> {
  const lower = (list: string[]) => [...new Set(list.map((v) => v.trim().toLowerCase()).filter((v) => v !== ''))];
  const upper = [...new Set(input.barcodes.map((v) => v.trim().toUpperCase()).filter((v) => v !== ''))];
  // As the save compares (assertUniqueKeys): lower(name), the file's name trimmed and its spaces
  // collapsed (the name cell is read so).
  const names = [...new Set(input.names.map((v) => nameKey(v)).filter((v) => v !== ''))];
  const codes = lower(input.codes);
  const skus = lower(input.skus);
  const [nameRows, codeRows, skuRows, barcodeRows] = await Promise.all([
    names.length
      ? client.$queryRaw<{ name: string; created_on: Date | null }[]>`
          SELECT item_name_en AS name, item_created_on AS created_on
            FROM inventory.item_master
           WHERE NOT item_is_deleted
             AND (item_company_id IS NULL OR item_company_id = ${input.companyId}::uuid)
             AND lower(item_name_en) = ANY(${names}::text[])
           ORDER BY item_created_on`
      : Promise.resolve([]),
    codes.length
      ? client.$queryRaw<{ value: string; name: string }[]>`
          SELECT lower(item_code) AS value, item_name_en AS name
            FROM inventory.item_master
           WHERE NOT item_is_deleted AND item_code IS NOT NULL
             AND (item_company_id IS NULL OR item_company_id = ${input.companyId}::uuid)
             AND lower(item_code) = ANY(${codes}::text[])`
      : Promise.resolve([]),
    skus.length
      ? client.$queryRaw<{ value: string; name: string }[]>`
          SELECT lower(item_sku) AS value, item_name_en AS name
            FROM inventory.item_master
           WHERE NOT item_is_deleted AND item_sku IS NOT NULL
             AND (item_company_id IS NULL OR item_company_id = ${input.companyId}::uuid)
             AND lower(item_sku) = ANY(${skus}::text[])`
      : Promise.resolve([]),
    upper.length
      ? client.$queryRaw<{ value: string; name: string }[]>`
          SELECT upper(m.item_default_barcode) AS value, m.item_name_en AS name
            FROM inventory.item_master m
           WHERE NOT m.item_is_deleted AND upper(m.item_default_barcode) = ANY(${upper}::text[])
          UNION
          SELECT upper(e.ean_code), m.item_name_en
            FROM inventory.item_ean_codes e
            JOIN inventory.item_master m ON m.item_id = e.ean_item_id AND NOT m.item_is_deleted
           WHERE NOT e.ean_is_deleted AND upper(e.ean_code) = ANY(${upper}::text[])`
      : Promise.resolve([]),
  ]);
  const holders: ItemImportHolders = { names: new Map(), codes: new Map(), skus: new Map(), barcodes: new Map() };
  for (const row of nameRows) {
    const key = nameKey(row.name);
    if (!holders.names.has(key)) {
      holders.names.set(key, { name: row.name, createdOn: row.created_on });
    }
  }
  for (const row of codeRows) holders.codes.set(row.value, row.name);
  for (const row of skuRows) holders.skus.set(row.value, row.name);
  for (const row of barcodeRows) {
    if (!holders.barcodes.has(row.value)) holders.barcodes.set(row.value, row.name);
  }
  return holders;
}
