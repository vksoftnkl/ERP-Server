import { Prisma } from '@prisma/client';
import { resolveStatutoryLimit } from 'src/common/posting/statutory.service';
import { STATUTORY_CODES } from 'src/common/posting/statutory.types';

/**
 * Kit phase 1 B2 (sticker S-P3, plan §14.2 item 2, decisions 31 / S13): the pack-label fields of
 * the `label` row that come from the item's Made from tab and the law —
 *
 *   net_qty        from the recipe: ONE input line → its qty per 1 × the label unit's factor, in
 *                  g / kg (mass UQC) or ml / L (volume UQC) by the input's base unit UQC; another
 *                  UQC prints the qty and the input's unit name. Several input lines (a hamper)
 *                  → "1 <the label's unit>". No recipe → blank.
 *   unit_price     MRP ÷ net qty (2 dp, half up): per g / ml while the net qty is BELOW
 *                  LM_UNIT_PRICE_SMALL_MAX, else per kg / L — exactly 1 kg / 1 L prints per kg / L
 *                  (review SHOULD-FIX 5, user 2026-12-09). Only for a mass / volume net qty; a
 *                  hamper, no MRP or no statutory row → blank.
 *   food_mark      item_food_type VEG / NON_VEG (NOT_FOOD and blank print nothing).
 *   label_note     item_label_note.
 *   packed_on_text / use_by_text   FSSAI 5(10): DD/MM/YY when the shelf life is at most
 *                  FSSAI_DATE_DDMMYY_MAX_DAYS, else MMM YYYY (upper case). The shelf life is the
 *                  SHORTER of the item's expiry days and the label's own span (use by − packed
 *                  on) when both are known — a use by capped by an input lot shortens it (review
 *                  SHOULD-FIX 4, food safety); an item without days uses the span; no span uses
 *                  the item's days; neither known → MMM YYYY. No statutory row → DD/MM/YY.
 *
 * The law numbers are read per company through the statutory_limits resolver, on the day the
 * label is laid out (IST). A Make job reads the Make's frozen recipe (stock_conversion_use)
 * instead of the item's current one.
 */

export type PackRecipe =
  | {
      kind: 'ONE';
      /** In the input's base unit, per 1 base unit of the made item. */
      qtyPer1: Prisma.Decimal;
      /** The input base unit's GST UQC (KGS, GMS, LTR, MLT, NOS …). */
      uqc: string | null;
      unitName: string | null;
    }
  | { kind: 'MANY' };

export interface PackItemFacts {
  foodType: string | null;
  labelNote: string | null;
  /** item_expiry_days (> 0), else null. */
  expiryDays: number | null;
  /** The item's live recipe (first choice of each line); null = no recipe. */
  recipe: PackRecipe | null;
}

export interface PackLaw {
  /** FSSAI_DATE_DDMMYY_MAX_DAYS; null = no row in force (not applicable). */
  ddmmyyMaxDays: number | null;
  /** LM_UNIT_PRICE_SMALL_MAX in g / ml; null = no row in force (not applicable). */
  unitPriceSmallMax: number | null;
}

/** The six label keys this module fills (STICKER_LABEL_FIELDS). */
export interface PackLabelValues {
  net_qty: string | null;
  unit_price: string | null;
  food_mark: string | null;
  label_note: string | null;
  packed_on_text: string | null;
  use_by_text: string | null;
}

export const BLANK_PACK_VALUES: PackLabelValues = {
  net_qty: null,
  unit_price: null,
  food_mark: null,
  label_note: null,
  packed_on_text: null,
  use_by_text: null,
};

/** g per 1 of a mass UQC; ml per 1 of a volume UQC (the GST UQC list). */
const MASS_G: Readonly<Record<string, number>> = {
  MGS: 0.001,
  GMS: 1,
  KGS: 1000,
  QTL: 100_000,
  TON: 1_000_000,
  MTS: 1_000_000,
};
const VOLUME_ML: Readonly<Record<string, number>> = {
  MLT: 1,
  CCM: 1,
  LTR: 1000,
  KLR: 1_000_000,
  CBM: 1_000_000,
};

type Measure = { kind: 'MASS' | 'VOLUME'; small: Prisma.Decimal };

const D = (value: Prisma.Decimal.Value) => new Prisma.Decimal(value);

/** A quantity as a person writes it: at most 3 dp, no trailing zeros ("0.5", "250", "1.25"). */
export function qtyText(value: Prisma.Decimal): string {
  const fixed = value.toDecimalPlaces(3, Prisma.Decimal.ROUND_HALF_UP).toFixed(3);
  return fixed.replace(/\.?0+$/, '') || '0';
}

/** The net qty in g (mass) or ml (volume), or null for another UQC. */
export function netMeasure(recipe: PackRecipe | null, unitFactor: Prisma.Decimal): Measure | null {
  if (!recipe || recipe.kind !== 'ONE') {
    return null;
  }
  const uqc = (recipe.uqc ?? '').trim().toUpperCase();
  const base = recipe.qtyPer1.times(unitFactor);
  if (MASS_G[uqc] !== undefined) {
    return { kind: 'MASS', small: base.times(MASS_G[uqc]) };
  }
  if (VOLUME_ML[uqc] !== undefined) {
    return { kind: 'VOLUME', small: base.times(VOLUME_ML[uqc]) };
  }
  return null;
}

/** "500 g", "1 kg", "750 ml", "1.5 L"; another UQC "6 NOS"; a hamper "1 <unit>". */
export function netQtyText(
  recipe: PackRecipe | null,
  unitFactor: Prisma.Decimal,
  labelUnitName: string | null,
): string | null {
  if (!recipe) {
    return null;
  }
  if (recipe.kind === 'MANY') {
    return `${qtyText(unitFactor)} ${labelUnitName ?? ''}`.trim();
  }
  if (recipe.qtyPer1.lessThanOrEqualTo(0)) {
    return null;
  }
  const measure = netMeasure(recipe, unitFactor);
  if (!measure) {
    return `${qtyText(recipe.qtyPer1.times(unitFactor))} ${recipe.unitName ?? ''}`.trim();
  }
  const [smallUnit, bigUnit] = measure.kind === 'MASS' ? ['g', 'kg'] : ['ml', 'L'];
  return measure.small.lessThan(1000)
    ? `${qtyText(measure.small)} ${smallUnit}`
    : `${qtyText(measure.small.dividedBy(1000))} ${bigUnit}`;
}

/** "0.05 per g", "68.00 per kg"; null when it does not apply. */
export function unitPriceText(
  mrp: Prisma.Decimal | null,
  recipe: PackRecipe | null,
  unitFactor: Prisma.Decimal,
  smallMax: number | null,
): string | null {
  const measure = netMeasure(recipe, unitFactor);
  if (
    !measure ||
    smallMax === null ||
    !mrp ||
    mrp.lessThanOrEqualTo(0) ||
    measure.small.lessThanOrEqualTo(0)
  ) {
    return null;
  }
  const [smallUnit, bigUnit] = measure.kind === 'MASS' ? ['g', 'kg'] : ['ml', 'L'];
  // Below the limit only: exactly 1000 g / ml is 1 kg / L and prints per kg / L.
  const perSmall = measure.small.lessThan(D(smallMax));
  const per = perSmall ? measure.small : measure.small.dividedBy(1000);
  return `${mrp.dividedBy(per).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP).toFixed(2)} per ${perSmall ? smallUnit : bigUnit}`;
}

const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

/** Whole days from one 'YYYY-MM-DD' to another; null when either is not a date. */
function daysBetween(from: string, to: string): number | null {
  const days = Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
  return Number.isFinite(days) ? days : null;
}

/**
 * The shelf life the FSSAI rule judges: the shorter of the item's expiry days
 * and the label's own span (use by − packed on) when both are known — a use
 * by capped by an input lot is a shorter life than the item's days, and the
 * label must then print the full date. One known → that one; none → null.
 */
export function shelfLifeDays(
  expiryDays: number | null,
  packedOn: string | null,
  useBy: string | null,
): number | null {
  const itemDays = expiryDays !== null && expiryDays > 0 ? expiryDays : null;
  const span = packedOn && useBy ? daysBetween(packedOn, useBy) : null;
  if (itemDays !== null && span !== null) {
    return Math.min(itemDays, span);
  }
  return itemDays ?? span;
}

/** FSSAI 5(10): 'YYYY-MM-DD' → "DD/MM/YY" (short shelf life / no row) or "MMM YYYY". */
export function fssaiDateText(
  day: string | null,
  shelfDays: number | null,
  ddmmyyMaxDays: number | null,
): string | null {
  if (!day || !/^\d{4}-\d{2}-\d{2}$/.test(day)) {
    return null;
  }
  const full = ddmmyyMaxDays === null || (shelfDays !== null && shelfDays <= ddmmyyMaxDays);
  if (full) {
    return `${day.slice(8, 10)}/${day.slice(5, 7)}/${day.slice(2, 4)}`;
  }
  return `${MONTHS[Number(day.slice(5, 7)) - 1]} ${day.slice(0, 4)}`;
}

export function foodMark(foodType: string | null): string | null {
  const value = (foodType ?? '').trim().toUpperCase();
  return value === 'VEG' || value === 'NON_VEG' ? value : null;
}

/** The six pack fields of one label line. */
export function packLabelValues(
  input: {
    facts: PackItemFacts | undefined;
    /** A Make's frozen recipe of the line; absent = the item's own. */
    recipe?: PackRecipe | null;
    /** The label unit's factor to the base unit (0 / null → 1). */
    unitFactor: Prisma.Decimal | null;
    unitName: string | null;
    mrp: Prisma.Decimal | null;
    /** 'YYYY-MM-DD'. */
    packedOn: string | null;
    useBy: string | null;
  },
  law: PackLaw,
): PackLabelValues {
  const facts = input.facts;
  const factor = input.unitFactor && !input.unitFactor.isZero() ? input.unitFactor : D(1);
  const recipe =
    input.recipe !== undefined && input.recipe !== null ? input.recipe : (facts?.recipe ?? null);
  const shelf = shelfLifeDays(facts?.expiryDays ?? null, input.packedOn, input.useBy);
  return {
    net_qty: netQtyText(recipe, factor, input.unitName),
    unit_price: unitPriceText(input.mrp, recipe, factor, law.unitPriceSmallMax),
    food_mark: foodMark(facts?.foodType ?? null),
    label_note: facts?.labelNote ?? null,
    packed_on_text: fssaiDateText(input.packedOn, shelf, law.ddmmyyMaxDays),
    use_by_text: fssaiDateText(input.useBy, shelf, law.ddmmyyMaxDays),
  };
}

/** Today in IST as 'YYYY-MM-DD' (the day the label is laid out). */
export function istDay(at: Date = new Date()): string {
  return new Date(at.getTime() + 330 * 60_000).toISOString().slice(0, 10);
}

type Db = Pick<Prisma.TransactionClient, '$queryRaw'>;

/** The law a pack label reads, for this company on this day. */
export async function loadPackLaw(db: Db, companyId: string, onDate: string): Promise<PackLaw> {
  const client = db as Prisma.TransactionClient;
  const [dates, price] = await Promise.all([
    resolveStatutoryLimit(client, companyId, STATUTORY_CODES.FSSAI_DATE_DDMMYY_MAX_DAYS, onDate),
    resolveStatutoryLimit(client, companyId, STATUTORY_CODES.LM_UNIT_PRICE_SMALL_MAX, onDate),
  ]);
  return {
    ddmmyyMaxDays: dates?.value ?? null,
    unitPriceSmallMax: price?.value ?? null,
  };
}

interface PackItemRow {
  item_id: string;
  food_type: string | null;
  label_note: string | null;
  expiry_days: number | null;
  recipe_lines: number;
  qty: Prisma.Decimal | string | null;
  uqc: string | null;
  unit_name: string | null;
}

/** A recipe from its line count and its first line's first choice. */
export function recipeOf(
  lines: number,
  qty: Prisma.Decimal | string | null,
  uqc: string | null,
  unitName: string | null,
): PackRecipe | null {
  if (lines <= 0) {
    return null;
  }
  if (lines > 1) {
    return { kind: 'MANY' };
  }
  return { kind: 'ONE', qtyPer1: D(qty ?? 0), uqc, unitName };
}

/** Food type, label note, shelf life and the live recipe (Phase A columns) of these items. */
export async function loadPackItems(
  db: Db,
  itemIds: readonly string[],
): Promise<Map<string, PackItemFacts>> {
  const ids = [...new Set(itemIds.filter(Boolean))];
  if (ids.length === 0) {
    return new Map();
  }
  const rows = await db.$queryRaw<PackItemRow[]>`
    SELECT i.item_id, i.item_food_type AS food_type,
           NULLIF(btrim(i.item_label_note), '') AS label_note,
           NULLIF(i.item_expiry_days, 0) AS expiry_days,
           COALESCE(r.lines, 0)::int AS recipe_lines, r.qty, r.uqc, r.unit_name
      FROM inventory.item_master i
      LEFT JOIN LATERAL (
            SELECT count(DISTINCT x.iri_line_no) AS lines,
                   (array_agg(x.iri_qty ORDER BY x.iri_line_no, x.iri_choice_no, x.iri_created_on, x.iri_id))[1] AS qty,
                   (array_agg(m.unit_uqc ORDER BY x.iri_line_no, x.iri_choice_no, x.iri_created_on, x.iri_id))[1] AS uqc,
                   (array_agg(m.unit_name ORDER BY x.iri_line_no, x.iri_choice_no, x.iri_created_on, x.iri_id))[1] AS unit_name
              FROM inventory.item_recipe_input x
              JOIN inventory.item_master n ON n.item_id = x.iri_input_item_id
              LEFT JOIN inventory.item_unit_master m ON m.unit_id = n.item_base_unit_id
             WHERE x.iri_item_id = i.item_id
               AND x.iri_is_deleted = false
               AND x.iri_is_active = true) r ON true
     WHERE i.item_id = ANY(${ids}::uuid[])`;
  return new Map(
    rows.map((row) => [
      row.item_id,
      {
        foodType: row.food_type,
        labelNote: row.label_note,
        expiryDays: row.expiry_days === null ? null : Number(row.expiry_days),
        recipe: recipeOf(Number(row.recipe_lines), row.qty, row.uqc, row.unit_name),
      },
    ]),
  );
}
