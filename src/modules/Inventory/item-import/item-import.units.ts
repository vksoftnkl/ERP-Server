import { Prisma } from '@prisma/client';

/**
 * Item Import rev 3 (R3-1, R3-2; addendum 1 §4 "Units") — the units as typed, biggest first, turned
 * into the Item card's unit chain (notes 147 A). Unit 1 is the biggest; "Unit 2 in one Unit 1" and
 * "Unit 3 in one Unit 2" are the counts, which ARE the card's iuc_unit_factor (how many of a row
 * make one of the row above); the last unit filled is the base. The to-base factors are products of
 * the counts, never a division, so the card's chain normaliser (normalizeItemUnitConversionFactors)
 * gets exact figures:
 *
 *   Unit 1: slno 1, factor 1,  to-base c2 × c3 (or c2, or 1)
 *   Unit 2: slno 2, factor c2, to-base c3 (or 1)
 *   Unit 3: slno 3, factor c3, to-base 1
 *
 * test17: BOX / DZ 10 / PCS 12 → to-base 120 / 12 / 1, PCS the base.
 */
export interface ChainUnit {
  unitId: string;
  name: string;
  /** How many of it make one of the unit before (Unit 1: 1). */
  count: Prisma.Decimal;
  /** Base units one of it holds (the base = 1): the product of the counts below it. */
  holds: Prisma.Decimal;
  /** Weight in kg of one of it (null = not typed). */
  weight: Prisma.Decimal | null;
}

export interface ChainRow {
  iuc_unit_id: string;
  iuc_base_unit_id: string;
  iuc_unit_slno: number;
  iuc_unit_factor: number;
  iuc_to_base_factor: number;
  iuc_is_base_unit: boolean;
  iuc_is_default_unit: boolean;
  iuc_is_big_unit: boolean;
  iuc_uom_weight: number;
  iuc_uom_remarks: string;
}

const ONE = new Prisma.Decimal(1);

/** The server's factor rounding (roundFactor, 9 places). */
function factor(value: Prisma.Decimal): number {
  return Number(value.toDecimalPlaces(9, Prisma.Decimal.ROUND_HALF_UP).toFixed(9));
}

/**
 * The chain of the typed units, biggest first: each one's holds (to-base) is the product of the
 * counts of the units after it (the last = the base = 1). `units[0].count` is not read (Unit 1).
 */
export function chainOf(units: readonly { unitId: string; name: string; count: Prisma.Decimal | null; weight: Prisma.Decimal | null }[]): ChainUnit[] {
  const holds: Prisma.Decimal[] = units.map(() => ONE);
  for (let index = units.length - 2; index >= 0; index -= 1) {
    holds[index] = holds[index + 1].times(units[index + 1].count ?? ONE);
  }
  return units.map((unit, index) => ({
    unitId: unit.unitId,
    name: unit.name,
    count: index === 0 ? ONE : (unit.count ?? ONE),
    holds: holds[index],
    weight: unit.weight,
  }));
}

/**
 * The card's weight rule (ItemEntry::recalcUnitWeights; R3-2): the kg of one base unit comes from
 * the biggest unit with a typed weight (Unit 1 kg, else Unit 2 kg, else Unit 3 kg) ÷ its holds; a
 * unit whose weight is blank takes that × its holds, 6 places. A typed weight is kept as typed
 * (an override, Q41). Returns the weight of each unit, in the order given, and which were worked out.
 */
export function unitWeights(units: readonly ChainUnit[]): { weights: Prisma.Decimal[]; worked: boolean[] } {
  const typed = [...units].sort((a, b) => b.holds.comparedTo(a.holds)).find((u) => u.weight !== null && u.weight.greaterThan(0));
  const perBase = typed ? typed.weight!.div(typed.holds) : null;
  const weights: Prisma.Decimal[] = [];
  const worked: boolean[] = [];
  for (const unit of units) {
    if (unit.weight !== null) {
      weights.push(unit.weight);
      worked.push(false);
    } else if (perBase) {
      weights.push(perBase.times(unit.holds).toDecimalPlaces(6, Prisma.Decimal.ROUND_HALF_UP));
      worked.push(true);
    } else {
      weights.push(new Prisma.Decimal(0));
      worked.push(false);
    }
  }
  return { weights, worked };
}

/** A positive factor of a stored row (number or text); null when it is not one. */
function positive(value: unknown): Prisma.Decimal | null {
  if (typeof value !== 'number' && typeof value !== 'string') {
    return null;
  }
  try {
    const out = new Prisma.Decimal(value);
    return out.isFinite() && out.greaterThan(0) ? out : null;
  } catch {
    return null;
  }
}

/**
 * How many base units each template row holds: its iuc_to_base_factor, else the product of the
 * iuc_unit_factor of the rows below it down to the base (the rows biggest first, base last; a
 * row's unit factor = how many of it make one of the row above). Null when neither can be read.
 */
export function templateHolds(rows: readonly { isBase: boolean; row: Record<string, unknown> }[]): (Prisma.Decimal | null)[] {
  const baseIndex = rows.findIndex((r) => r.isBase);
  return rows.map((r, index) => {
    if (r.isBase) {
      return new Prisma.Decimal(1);
    }
    const stored = positive(r.row.iuc_to_base_factor);
    if (stored) {
      return stored;
    }
    if (baseIndex < 0 || index > baseIndex) {
      return null;
    }
    let holds = new Prisma.Decimal(1);
    for (let below = index + 1; below <= baseIndex; below++) {
      const step = positive(rows[below].row.iuc_unit_factor);
      if (!step) {
        return null;
      }
      holds = holds.times(step);
    }
    return holds;
  });
}

/**
 * R3-12 — a typed Unit 1 kg on a row whose units come from the default template (Unit 1 blank, 2+
 * template rows): the template's FIRST (biggest) row takes it, and every other row is worked out
 * from it (kg of one base unit × the row's holds, 6 places). A row whose holds cannot be read keeps
 * its stored weight (null here); so does every row when the first row's cannot.
 */
export function templateWeights(
  rows: readonly { unitId: string; name: string; isBase: boolean; row: Record<string, unknown> }[],
  firstWeight: Prisma.Decimal,
): (Prisma.Decimal | null)[] {
  const holds = templateHolds(rows);
  const out: (Prisma.Decimal | null)[] = rows.map(() => null);
  const firstHolds = holds[0];
  if (!firstHolds) {
    return out;
  }
  const perBase = firstWeight.div(firstHolds);
  rows.forEach((_row, index) => {
    const h = holds[index];
    if (index === 0) {
      out[index] = firstWeight;
    } else if (h) {
      out[index] = perBase.times(h).toDecimalPlaces(6, Prisma.Decimal.ROUND_HALF_UP);
    }
  });
  return out;
}

/**
 * The unit_conversions rows of the composite save, in the order typed (biggest first, the last =
 * the base). `defaultUnitId` blank = the base; `bigUnitId` blank = none.
 */
export function unitChain(
  units: readonly ChainUnit[],
  options: { defaultUnitId: string | null; bigUnitId: string | null },
): ChainRow[] {
  const base = units[units.length - 1];
  const { weights } = unitWeights(units);
  const defaultId = options.defaultUnitId ?? base.unitId;
  return units.map((unit, index) => ({
    iuc_unit_id: unit.unitId,
    iuc_base_unit_id: base.unitId,
    iuc_unit_slno: index + 1,
    iuc_unit_factor: index === 0 ? 1 : factor(unit.count),
    iuc_to_base_factor: factor(unit.holds),
    iuc_is_base_unit: unit.unitId === base.unitId,
    iuc_is_default_unit: unit.unitId === defaultId,
    iuc_is_big_unit: options.bigUnitId !== null && unit.unitId === options.bigUnitId,
    iuc_uom_weight: Number(weights[index].toFixed(6)),
    iuc_uom_remarks: '',
  }));
}

/** A ratio or count as shown: up to 4 places, no trailing zeros ("4.1667", "10"). */
export function ratioText(value: Prisma.Decimal): string {
  return value.toDecimalPlaces(4, Prisma.Decimal.ROUND_HALF_UP).toString();
}

/** A count that is not a whole number (R3-1: a Warning). */
export function isWhole(value: Prisma.Decimal): boolean {
  return value.isInteger();
}
