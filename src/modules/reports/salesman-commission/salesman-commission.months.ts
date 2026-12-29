import type { ApprovalRow } from './salesman-commission.sql';

/** Which months are approved, and which one comes next (plan 4.8). Months are 'YYYY-MM-01'. */
export const nextMonth = (month: string, by = 1): string => {
  const n = Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7)) - 1 + by;
  return `${Math.floor(n / 12)}-${String((n % 12) + 1).padStart(2, '0')}-01`;
};

export const lastDayOf = (month: string): string => {
  const d = new Date(`${nextMonth(month)}T00:00:00Z`);
  d.setUTCDate(0);
  return d.toISOString().slice(0, 10);
};

export interface Approved {
  byMonth: Map<string, ApprovalRow>;
  /** Null when nothing is approved yet: then any month that is over may be the first. */
  first: string | null;
  /** The month after the last approved one. A gap before it is a month without a paper. */
  next: string | null;
  /** Approvals that do not count: cancelled, or the second one of a month (two servers, then a sync). */
  ignored: string[];
  /** Months with two approvals. */
  twice: string[];
}

/** `rows` come month by month, the earliest approval of a month first. */
export function approvedMonths(rows: readonly ApprovalRow[]): Approved {
  const byMonth = new Map<string, ApprovalRow>();
  const ignored: string[] = [];
  const twice = new Set<string>();
  for (const row of rows) {
    if (row.status === 'APPROVED' && !byMonth.has(row.month)) {
      byMonth.set(row.month, row);
      continue;
    }
    ignored.push(row.monthId);
    if (row.status === 'APPROVED') twice.add(row.month);
  }
  const first = [...byMonth.keys()].sort().at(0) ?? null;
  const last = [...byMonth.keys()].sort().at(-1);
  const next = last ? nextMonth(last) : null;
  return { byMonth, first, next, ignored, twice: [...twice] };
}
