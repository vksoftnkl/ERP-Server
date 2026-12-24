import { Prisma, SaleOrderItem } from '@prisma/client';
import type { SaveSaleOrderItemDto } from './dto/save-sale-order-item.dto';

/**
 * Which row of a save is which stored order line, when the rows carry no soiId (23-12-2026).
 *
 * For lines of ONE item, unit and free flag. They are matched TOGETHER: the screen numbers its rows
 * afresh at every save, so once a row is taken off or moved the number points at another line, and
 * a line matched on its own can take the row that is another's. Of all ways to pair them, the one
 * that is, in this order:
 *   1. refused for the fewest lines (`refused`: the row lowers the line below what was taken);
 *   2. the most rows that are a stored line unchanged;
 *   3. the most alike: quantity, rate, discount, discount amount, godown / size / remarks;
 *   4. the nearest in quantity;
 *   5. on the same line number;
 *   6. in the same order.
 * No row goes to two lines. A line left without a row is not in the answer.
 */
export interface StoredLine {
  line: SaleOrderItem;
  /** Bills or challans took from it: it must have a row. */
  taken: boolean;
}
export interface SentRow {
  row: SaveSaleOrderItemDto;
  /** The number it will have: its soiLineNo, else its place in the payload. */
  lineNo: number;
}

type Value = Prisma.Decimal.Value | null | undefined;
/** At the column's places; not sent = kept. */
const same = (now: Value, was: Value, places: number): boolean =>
  now === undefined ||
  new Prisma.Decimal(now || 0)
    .toDecimalPlaces(places)
    .eq(new Prisma.Decimal(was ?? 0).toDecimalPlaces(places));
const sameText = (now: string | null | undefined, was: string | null): boolean =>
  now === undefined || (now ?? '').trim() === (was ?? '').trim();
const milli = (v: Value): bigint =>
  BigInt(
    new Prisma.Decimal(v || 0).times(1000).toDecimalPlaces(0).toFixed(0),
  );

/** How many of these a line is compared by (alikeness 0 to FIELDS). */
const FIELDS = 5;
function alikeness(r: SaveSaleOrderItemDto, l: SaleOrderItem): number {
  return [
    // A line delivered more than was ordered holds the larger figure in soi_net_qty: the quantity
    // as ordered is what tells it, and the net only of a case or a length.
    same(r.soiOrderQty, l.soiOrderQty, 3) &&
      same(r.soiCaseQty, l.soiCaseQty, 3) &&
      same(r.soiLengthQty, l.soiLengthQty, 3),
    same(r.soiRate, l.soiRate, 4),
    same(r.soiItemDiscPerc, l.soiItemDiscPerc, 4) &&
      same(r.soiItemDiscQty, l.soiItemDiscQty, 3) &&
      same(r.soiSplDiscPerc, l.soiSplDiscPerc, 4) &&
      same(r.soiSplDiscQty, l.soiSplDiscQty, 3),
    same(r.soiItemDiscAmt, l.soiItemDiscAmt, 2) && same(r.soiSplDiscAmt, l.soiSplDiscAmt, 2),
    sameText(r.soiGodownId, l.soiGodownId) &&
      sameText(r.soiSize, l.soiSize) &&
      sameText(r.soiRemarks, l.soiRemarks),
  ].filter(Boolean).length;
}

export function matchOrderLines(
  stored: readonly StoredLine[],
  sent: readonly SentRow[],
  refused: (row: SaveSaleOrderItemDto, line: SaleOrderItem) => boolean,
): Map<string, SaveSaleOrderItemDto> {
  const size = Math.max(stored.length, sent.length);
  if (stored.length === 0 || sent.length === 0) {
    return new Map();
  }
  // One whole number per pair, each step above outweighing all the steps below it together.
  const n = BigInt(size);
  const gaps = stored.map(({ line }) =>
    sent.map(({ row }) => {
      const gap = milli(row.soiOrderQty ?? line.soiOrderQty) - milli(line.soiOrderQty);
      return gap < 0n ? -gap : gap;
    }),
  );
  const widest = gaps.flat().reduce((a, b) => (b > a ? b : a), 0n);
  const number = n * n * n + 1n;
  const gap = number * (n + 1n);
  const unlike = gap * (n * widest + 1n);
  const changed = unlike * (n * BigInt(FIELDS) + 1n);
  const refusal = changed * (n + 1n);

  const cost = Array.from({ length: size }, (_, i) =>
    Array.from({ length: size }, (__, j) => {
      const s = stored[i];
      const r = sent[j];
      if (!s) {
        return 0n; // a new row
      }
      if (!r) {
        return (s.taken ? refusal : 0n) + changed + unlike * BigInt(FIELDS); // no row left for it
      }
      const alike = alikeness(r.row, s.line);
      return (
        (s.taken && refused(r.row, s.line) ? refusal : 0n) +
        (alike === FIELDS ? 0n : changed) +
        unlike * BigInt(FIELDS - alike) +
        gap * gaps[i][j] +
        (r.lineNo === s.line.soiLineNo ? 0n : number) +
        // Squared, so that pairs which cross cost more than the same pairs in order.
        BigInt((i - j) * (i - j))
      );
    }),
  );
  const out = new Map<string, SaveSaleOrderItemDto>();
  cheapestPairs(cost).forEach((j, i) => {
    if (stored[i] && sent[j]) {
      out.set(stored[i].line.soiId, sent[j].row);
    }
  });
  return out;
}

/** The assignment problem on a square cost table (Hungarian method): the column of each row. */
function cheapestPairs(cost: readonly (readonly bigint[])[]): number[] {
  const n = cost.length;
  // 1-based; row / column 0 is the start of each search.
  const rowPrice = new Array<bigint>(n + 1).fill(0n);
  const colPrice = new Array<bigint>(n + 1).fill(0n);
  const rowOf = new Array<number>(n + 1).fill(0);
  for (let i = 1; i <= n; i++) {
    const least = new Array<bigint | null>(n + 1).fill(null);
    const from = new Array<number>(n + 1).fill(0);
    const done = new Array<boolean>(n + 1).fill(false);
    let at = 0;
    rowOf[0] = i;
    do {
      done[at] = true;
      const row = rowOf[at];
      let step: bigint | null = null;
      let next = 0;
      for (let j = 1; j <= n; j++) {
        if (done[j]) {
          continue;
        }
        const extra = cost[row - 1][j - 1] - rowPrice[row] - colPrice[j];
        const known = least[j];
        if (known === null || extra < known) {
          least[j] = extra;
          from[j] = at;
        }
        const best = least[j]!;
        if (step === null || best < step) {
          step = best;
          next = j;
        }
      }
      const by = step ?? 0n;
      for (let j = 0; j <= n; j++) {
        if (done[j]) {
          rowPrice[rowOf[j]] += by;
          colPrice[j] -= by;
        } else if (least[j] !== null) {
          least[j] = least[j]! - by;
        }
      }
      at = next;
    } while (rowOf[at] !== 0);
    do {
      const back = from[at];
      rowOf[at] = rowOf[back];
      at = back;
    } while (at !== 0);
  }
  const out = new Array<number>(n).fill(0);
  for (let j = 1; j <= n; j++) {
    out[rowOf[j] - 1] = j - 1;
  }
  return out;
}
