import { Prisma } from '@prisma/client';

/**
 * Turns a report builder's `Prisma.Sql` into plain view text, so a catalogue view can reuse a
 * report's own CTEs (Party Outstanding, Stock Summary) instead of copying their rules.
 *
 * A builder binds every value as a parameter. Here each bound value becomes text:
 *   - a value registered in `slots` (a marker string the view passed in place of, say, the
 *     company id) becomes the given SQL text, e.g. `$1::uuid` or a column of the outer query;
 *   - any other value is a constant the view chose (a flag, a side, a bucket edge) and is
 *     written as a SQL literal.
 * Only the view's own constants reach the literal path, never request text; it still refuses
 * anything it cannot write exactly (NUL, backslash, objects, non-finite numbers).
 */
export type SqlSlots = Readonly<Record<string, string>>;

/** A marker that cannot occur in real data: the view passes it where the builder wants a value. */
export function slot(name: string): string {
  return `⁣ai-slot:${name}⁣`;
}

export function renderSql(sql: Prisma.Sql, slots: SqlSlots): string {
  const { strings, values } = sql;
  let out = strings[0];
  for (let i = 0; i < values.length; i++) {
    out += renderValue(values[i], slots) + strings[i + 1];
  }
  return out;
}

function renderValue(value: unknown, slots: SqlSlots): string {
  if (value === null || value === undefined) return 'NULL';
  if (typeof value === 'string') {
    const hit = Object.prototype.hasOwnProperty.call(slots, value) ? slots[value] : undefined;
    if (hit !== undefined) return `(${hit})`;
    if (value.includes('⁣'))
      throw new Error(`renderSql: slot ${JSON.stringify(value)} has no SQL text`);
    if (/[\0\\]/.test(value)) throw new Error('renderSql: a literal holds NUL or a backslash');
    return `'${value.replace(/'/g, "''")}'`;
  }
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new Error('renderSql: a number literal is not finite');
    return String(value);
  }
  if (typeof value === 'bigint') return value.toString();
  if (Prisma.Decimal.isDecimal(value)) return (value as Prisma.Decimal).toString();
  if (Array.isArray(value)) return `ARRAY[${value.map((v) => renderValue(v, slots)).join(', ')}]`;
  throw new Error(`renderSql: cannot write a ${typeof value} value as SQL text`);
}
