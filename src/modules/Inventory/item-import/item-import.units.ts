import { Prisma } from '@prisma/client';

/**
 * Item Import plan rev 2 decision 4 — "Unit N holds" (how many BASE units one of it holds) turned
 * into the Item card's unit chain (notes 147 A): the rows biggest first, base last; row 1's
 * iuc_unit_factor is 1 and each next row's is how many of it make one of the row above (the
 * previous row's holds ÷ this row's); iuc_to_base_factor = the row's holds (the base = 1). The
 * server's chain normaliser re-derives the same numbers (normalizeItemUnitConversionFactors).
 */
export interface ChainUnit {
  unitId: string;
  name: string;
  /** Base units one of it holds (the base = 1). */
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

/** The server's factor rounding (roundFactor, 9 places). */
function factor(value: Prisma.Decimal): number {
  return Number(value.toDecimalPlaces(9, Prisma.Decimal.ROUND_HALF_UP).toFixed(9));
}

/**
 * The card's weight rule (ItemEntry::recalcUnitWeights): weights follow the units' sizes. The kg of
 * one base unit comes from the biggest unit with a typed weight; a unit whose weight is blank takes
 * that × its holds (6 places). A typed weight is kept as typed. Returns the weight of each unit, in
 * the order given, and which were worked out.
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
 * Review fix 3 — a typed Base weight on a row whose units come from the default template (Base
 * unit blank, 2+ template rows): the base row takes it and every other row is worked out from it
 * as for typed units (unitWeights: kg of one base unit × the row's holds, 6 places). A row whose
 * holds cannot be read keeps its stored weight (null here).
 */
export function templateWeights(
  rows: readonly { unitId: string; name: string; isBase: boolean; row: Record<string, unknown> }[],
  baseWeight: Prisma.Decimal,
): (Prisma.Decimal | null)[] {
  const holds = templateHolds(rows);
  const known = rows
    .map((r, index) => ({ index, holds: holds[index], r }))
    .filter((entry): entry is { index: number; holds: Prisma.Decimal; r: (typeof rows)[number] } => entry.holds !== null);
  const { weights } = unitWeights(
    known.map(({ r, holds: h }) => ({ unitId: r.unitId, name: r.name, holds: h, weight: r.isBase ? baseWeight : null })),
  );
  const out: (Prisma.Decimal | null)[] = rows.map(() => null);
  known.forEach((entry, position) => {
    out[entry.index] = weights[position];
  });
  return out;
}

/**
 * The unit_conversions rows of the composite save, biggest first. `units[0]` is the base (holds 1);
 * the others hold more. `defaultUnitId` blank = the base; `bigUnitId` blank = none.
 */
export function unitChain(
  units: readonly ChainUnit[],
  options: { defaultUnitId: string | null; bigUnitId: string | null },
): ChainRow[] {
  const base = units[0];
  const { weights } = unitWeights(units);
  const weightOf = new Map(units.map((unit, index) => [unit.unitId, weights[index]] as const));
  const ordered = [...units].sort((a, b) => b.holds.comparedTo(a.holds));
  const defaultId = options.defaultUnitId ?? base.unitId;
  return ordered.map((unit, index) => ({
    iuc_unit_id: unit.unitId,
    iuc_base_unit_id: base.unitId,
    iuc_unit_slno: index + 1,
    iuc_unit_factor: index === 0 ? 1 : factor(ordered[index - 1].holds.div(unit.holds)),
    iuc_to_base_factor: factor(unit.holds),
    iuc_is_base_unit: unit.unitId === base.unitId,
    iuc_is_default_unit: unit.unitId === defaultId,
    iuc_is_big_unit: options.bigUnitId !== null && unit.unitId === options.bigUnitId,
    iuc_uom_weight: Number((weightOf.get(unit.unitId) ?? new Prisma.Decimal(0)).toFixed(6)),
    iuc_uom_remarks: '',
  }));
}

/** A ratio as shown in a warning: up to 4 places, no trailing zeros ("4.1667"). */
export function ratioText(value: Prisma.Decimal): string {
  return value.toDecimalPlaces(4, Prisma.Decimal.ROUND_HALF_UP).toString();
}

/** A neighbour step that is not a whole number (decision 4: a Warning). */
export function isWhole(value: Prisma.Decimal): boolean {
  return value.isInteger();
}
