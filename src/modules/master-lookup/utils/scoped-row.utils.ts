import { Prisma } from '@prisma/client';

type Num = Prisma.Decimal | number;

/** What a scoped master row (company / branch, each blank = every one) is ranked by. */
export interface ScopedRowShape<T> {
  companyId: (row: T) => string | null;
  branchId: (row: T) => string | null;
  /** The row's range, for the tie rule. Left out: a tie keeps the first row. */
  band?: { from: (row: T) => Num; to: (row: T) => Num };
}

/**
 * THE scope rule of the freight / loading charge masters, for rows a caller has already
 * narrowed to one value (a km, a weight). The most specific row wins, company before branch:
 *
 *   company + branch (3) > company, any branch (2) > branch only (1) > global (0)
 *
 * With `band`, a tie goes to the narrower range, then the lower "from", then the first row;
 * without it, to the first row. Used by the item-price lookup (selectLoadingSlab) and by the
 * Sales Bill's charge work-out (sales/bill/bill-auto-charges.ts).
 */
export function pickScopedRow<T>(
  rows: readonly T[],
  companyId: string,
  branchId: string,
  shape: ScopedRowShape<T>,
): T | null {
  let best: T | null = null;
  let bestScore = -1;
  for (const row of rows) {
    const score =
      (shape.companyId(row) === companyId ? 2 : 0) + (shape.branchId(row) === branchId ? 1 : 0);
    if (
      best === null ||
      score > bestScore ||
      (score === bestScore && shape.band && isTighter(row, best, shape.band))
    ) {
      best = row;
      bestScore = score;
    }
  }
  return best;
}

function isTighter<T>(row: T, best: T, band: NonNullable<ScopedRowShape<T>['band']>): boolean {
  const from = (r: T) => new Prisma.Decimal(band.from(r));
  const width = (r: T) => new Prisma.Decimal(band.to(r)).minus(from(r));
  const byWidth = width(row).cmp(width(best));
  return byWidth !== 0 ? byWidth < 0 : from(row).lt(from(best));
}
