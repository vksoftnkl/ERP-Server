import { HttpException } from '@nestjs/common';
import type { ClockService } from 'src/modules/clock/clock.service';
import { TxnDateService } from 'src/modules/txn-date/txn-date.service';
import { PurchaseOrderService } from './purchase-order';

// Txn date rule P2-2 — Purchase Order (menu 23), plan §5.8 + Addendum 12-12 Q6: cancel judged only for a CONFIRMED PO
// (CANCEL on its date); a draft cancel is not. The REAL TxnDateService on a fake database (business day 12/12/2026,
// year 2026-2027 OPEN). The save path through saveIn is proven live (probe_po.py); here the cancel rule and the clone year.

const CO = '019c8ea6-19e9-78a8-b15f-749e1cde7292';
const BR = '019c8ea6-19e9-78a8-b15f-749e1cde7293';
const USER = '019c8ea6-19e9-78a8-b15f-749e1cde7294';
const ID = '019c8ea6-19e9-78a8-b15f-749e1cde7295';
const PAST = new Error('PAST_THE_DATE_GUARD');
const sqlText = (a: unknown) => ((a as { sql?: string }).sql ?? (a as string[]).join('?'));

function harness(lock: string | null, po: Record<string, unknown>) {
  const q = jest.fn(async (a: unknown, ...values: unknown[]) => {
    const t = sqlText(a);
    if (t.includes('fn_app_settings_effective')) return values.includes('till.day_cutoff') ? [{ v: '04:00' }] : [];
    if (t.includes("AT TIME ZONE 'Asia/Kolkata'")) return [{ d: '2026-12-12' }];
    if (t.includes('FROM public.fiscal_years'))
      return [{ fy_id: 'y', fy_year_name: '2026-2027', fy_begin_date: '2026-04-01', fy_end_date: '2027-03-31', fy_books_begin_date: null, fy_status: 'OPEN', fy_is_current: true }];
    if (t.includes('FROM public.companys')) return [{ lock, aato: 'LE_5CR' }];
    if (t.includes('FROM public.user_master')) return [{ tick: true, days: null }];
    if (t.includes('FOR UPDATE')) return [{ locked: 1 }];
    throw PAST;   // poLineUsage: past the date guard
  });
  const tx = { $queryRaw: q, purOrder: { findFirst: jest.fn(async () => po), update: jest.fn() } };
  const prisma = { ...tx, $transaction: jest.fn(async (fn: (t: unknown) => unknown) => fn(tx)) };
  const clock = { settings: jest.fn(async () => ({ check: 'OFF', limitMinutes: 10 })), readServerClock: jest.fn() };
  return new PurchaseOrderService(prisma as never, { getUserId: () => USER } as never, {} as never, new TxnDateService(clock as unknown as ClockService));
}
async function err(p: Promise<unknown>) {
  const e = await p.catch((x: unknown) => x);
  if (e === PAST) return 'PAST';
  if (!(e instanceof HttpException)) throw e;
  const r = e.getResponse() as { errors: { field: string; code: string; rule?: string }[] };
  return { status: e.getStatus(), tags: r.errors.map((x) => `${x.field}:${x.code}${x.rule ? `:${x.rule}` : ''}`) };
}
const po = (status: string) => ({ poId: ID, poStatus: status, poCompanyId: CO, poBranchId: BR, poAccYear: '2026-2027', poRefno: 'PO/1', poDocDate: new Date('2026-12-10T00:00:00Z') });

describe('PO /cancel — Q6', () => {
  it('a CONFIRMED PO dated in locked books → header.docDate TXN_DATE_BOOKS_LOCKED rule CHANGE', async () => {
    expect(await err(harness('2026-12-10', po('POSTED')).cancel({ poId: ID, accYear: '2026-2027', reason: 'x' })))
      .toEqual({ status: 422, tags: ['header.docDate:TXN_DATE_BOOKS_LOCKED:CHANGE'] });
  });
  it('a DRAFT dated in locked books takes no date check; a confirmed PO outside the lock goes on', async () => {
    expect(await err(harness('2026-12-10', po('DRAFT')).cancel({ poId: ID, accYear: '2026-2027', reason: 'x' }))).toBe('PAST');
    expect(await err(harness('2026-12-09', po('POSTED')).cancel({ poId: ID, accYear: '2026-2027', reason: 'x' }))).toBe('PAST');
  });
});
