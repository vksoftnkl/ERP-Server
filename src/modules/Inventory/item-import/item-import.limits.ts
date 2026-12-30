import { Prisma } from '@prisma/client';

/**
 * The most each numeric column of the item save holds, read from the live columns. The import is one
 * transaction, so a number too big for its column must be an ERROR of its own row at the check, not
 * a "numeric field overflow" that undoes the whole file (29-12).
 */
export interface NumberLimit {
  scale: number;
  /** The column holds figures below this: 10 ^ (precision - scale). */
  below: Prisma.Decimal;
}
/** By column name (iuc_ / ipm_ / ir_ / item_ make them unique). */
export type NumberLimits = ReadonlyMap<string, NumberLimit>;

export function numberLimit(precision: number, scale: number): NumberLimit {
  return { scale, below: new Prisma.Decimal(10).pow(precision - scale) };
}

export async function loadNumberLimits(client: Pick<Prisma.TransactionClient, '$queryRaw'>): Promise<NumberLimits> {
  // numeric(p,s) keeps ((p << 16) | s) + 4 in atttypmod.
  const rows = await client.$queryRaw<{ name: string; precision: number; scale: number }[]>`
    SELECT a.attname::text AS name, ((a.atttypmod - 4) >> 16)::int AS precision, ((a.atttypmod - 4) & 2047)::int AS scale
      FROM pg_catalog.pg_attribute a
     WHERE a.attrelid IN ('inventory.item_master'::regclass, 'inventory.item_unit_conversion'::regclass,
                          'inventory.item_price_master'::regclass, 'inventory.item_reorders'::regclass)
       AND a.atttypid = 'numeric'::regtype AND a.atttypmod > 4 AND a.attnum > 0 AND NOT a.attisdropped`;
  return new Map(rows.map((row) => [row.name, numberLimit(row.precision, row.scale)] as const));
}

/** Whether the column holds the figure as the save sends it (a JS number, rounded to the column's places). */
export function fitsColumn(limits: NumberLimits, column: string, value: Prisma.Decimal): boolean {
  const limit = limits.get(column);
  return (
    !limit ||
    new Prisma.Decimal(value.toNumber())
      .toDecimalPlaces(limit.scale, Prisma.Decimal.ROUND_HALF_UP)
      .abs()
      .lessThan(limit.below)
  );
}

/** The most to type in a cell of `places` decimals, cut to the 15 digits a JS number (and Excel) keeps. */
export function mostOf(limits: NumberLimits, column: string, places: number): Prisma.Decimal {
  const limit = limits.get(column);
  if (!limit) {
    return new Prisma.Decimal(0);
  }
  const whole = limit.below.toFixed(0).length - 1;
  const shown = Math.max(0, Math.min(places, limit.scale, 15 - whole));
  return limit.below.minus(new Prisma.Decimal(10).pow(-shown));
}
