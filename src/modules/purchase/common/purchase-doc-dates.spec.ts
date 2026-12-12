import type { ClockService } from 'src/modules/clock/clock.service';
import { TxnDateService } from 'src/modules/txn-date/txn-date.service';
import { dayOf, docDateRefusals, latestSource, lineIndexOf, mfgPartyDates, type DocDateFacts } from './purchase-doc-dates';

// Txn date rule P2-2 — the shared purchase date judge (purchase-doc-dates.ts) with the REAL TxnDateService on a fake database
// (business day 12/12/2026, year 2026-2027 OPEN, the user holds the Change date tick).

const CO = '019c8ea6-19e9-78a8-b15f-749e1cde7292';
const BR = '019c8ea6-19e9-78a8-b15f-749e1cde7293';
const USER = '019c8ea6-19e9-78a8-b15f-749e1cde7294';
const sqlText = (a: unknown) => ((a as { sql?: string }).sql ?? (a as string[]).join('?'));

function harness(over: { today?: string; calendar?: string; lock?: string | null; tick?: boolean; status?: string } = {}) {
  const w = { today: '2026-12-12', calendar: null as string | null, lock: null as string | null, tick: true, status: 'OPEN', ...over };
  const q = jest.fn(async (a: unknown, ...values: unknown[]) => {
    const t = sqlText(a);
    if (t.includes('fn_app_settings_effective')) return values.includes('till.day_cutoff') ? [{ v: '04:00' }] : [];
    if (t.includes("to_char(now() AT TIME ZONE 'Asia/Kolkata'")) return [{ d: w.calendar ?? w.today }];
    if (t.includes("AT TIME ZONE 'Asia/Kolkata'")) return [{ d: w.today }];
    if (t.includes('FROM public.fiscal_years')) {
      return [{ fy_id: 'fy', fy_year_name: '2026-2027', fy_begin_date: '2026-04-01', fy_end_date: '2027-03-31', fy_books_begin_date: null, fy_status: w.status, fy_is_current: true }];
    }
    if (t.includes('FROM public.companys')) return [{ lock: w.lock, aato: 'LE_5CR' }];
    if (t.includes('FROM public.user_master')) return [{ tick: w.tick, days: null }];
    throw new Error(`unexpected SQL: ${t.slice(0, 80)}`);
  });
  const clock = { settings: jest.fn(async () => ({ check: 'OFF', limitMinutes: 10 })), readServerClock: jest.fn() };
  return { db: { $queryRaw: q } as never, guard: new TxnDateService(clock as unknown as ClockService), q };
}
const facts = (over: Partial<DocDateFacts> = {}): DocDateFacts => ({
  companyId: CO, branchId: BR, accYear: '2026-2027', userId: USER, docDate: '2026-12-11', docField: 'header.docDate', mode: 'NEW', ...over,
});
const tags = (rs: { code: string; field: string; rule?: string }[]) => rs.map((r) => `${r.field}:${r.code}${r.rule ? `:${r.rule}` : ''}`);

describe('docDateRefusals — the doc date, its source (Q8), then the party / mfg dates', () => {
  it('a clean back date with the tick: nothing', async () => {
    const h = harness();
    expect(await docDateRefusals(h.guard, h.db, facts({ party: [{ date: '2026-12-11', field: 'header.supplierInvDate', label: 'supplier invoice date' }] }))).toEqual([]);
  });

  it('order: doc date first, then TXN_DATE_BEFORE_SOURCE on the doc field, then each party date in the order given', async () => {
    const h = harness();
    const out = await docDateRefusals(h.guard, h.db, facts({
      docDate: '2026-12-13',
      sources: [{ date: '2026-12-10', label: 'GRN', ref: 'G1' }, { date: '2026-12-14', label: 'GRN', ref: 'G2' }],
      party: [{ date: '2026-12-14', field: 'header.ewbDate', label: 'e-way bill date' }, { date: null, field: 'x', label: 'x' }],
    }));
    expect(tags(out)).toEqual(['header.docDate:TXN_DATE_FUTURE', 'header.docDate:TXN_DATE_BEFORE_SOURCE', 'header.ewbDate:TXN_PARTY_DATE_AFTER_DOC']);
    expect(out[1].params).toEqual({ date: '13/12/2026', sourceLabel: 'GRN', sourceRef: 'G2', sourceDate: '14/12/2026' });
  });

  it('Q8: the same day as the source passes; a PE from a PO only sends no source', async () => {
    const h = harness();
    expect(await docDateRefusals(h.guard, h.db, facts({ sources: [{ date: '2026-12-11', label: 'GRN', ref: 'G1' }] }))).toEqual([]);
    expect(await docDateRefusals(h.guard, h.db, facts({ sources: [] }))).toEqual([]);
  });

  it('mayFollowDoc (a supplier credit note date): after the doc passes, after today → TXN_PARTY_DATE_FUTURE', async () => {
    const h = harness();
    const ok = await docDateRefusals(h.guard, h.db, facts({ party: [{ date: '2026-12-12', field: 'header.supplierCnDate', label: 'credit note date', mayFollowDoc: true }] }));
    expect(ok).toEqual([]);
    const bad = await docDateRefusals(h.guard, h.db, facts({ party: [{ date: '2026-12-13', field: 'header.supplierCnDate', label: 'credit note date', mayFollowDoc: true }] }));
    expect(tags(bad)).toEqual(['header.supplierCnDate:TXN_PARTY_DATE_FUTURE']);
  });

  it('CANCEL judges only the stored date: party dates and sources are not read', async () => {
    const h = harness({ lock: '2026-12-11' });
    const out = await docDateRefusals(h.guard, h.db, facts({ mode: 'CANCEL', storedDate: '2026-12-11', sources: [{ date: '2026-12-12', label: 'GRN', ref: 'G' }],
                                                             party: [{ date: '2026-12-12', field: 'p', label: 'p' }] }));
    expect(tags(out)).toEqual(['header.docDate:TXN_DATE_BOOKS_LOCKED:CHANGE']);
  });

  it('a null branch (a company-wide document) is judged like any other', async () => {
    const h = harness();
    expect(tags(await docDateRefusals(h.guard, h.db, facts({ branchId: null, docDate: '2026-12-13' })))).toEqual(['header.docDate:TXN_DATE_FUTURE']);
  });

  it('night rule (Addendum 04-12 (2)): a doc dated the business day takes a party date of the IST calendar day', async () => {
    const h = harness({ today: '2026-12-12', calendar: '2026-12-13' });
    expect(await docDateRefusals(h.guard, h.db, facts({ docDate: '2026-12-12', party: [{ date: '2026-12-13', field: 'lines.0.allocs.0.mfgDate', label: 'mfg date' }] }))).toEqual([]);
  });
});

describe('helpers', () => {
  it('latestSource picks the latest dated source', () => {
    expect(latestSource([{ date: '2026-12-01', label: 'GRN', ref: 'a' }, { date: null, label: 'GRN', ref: 'b' }, { date: new Date('2026-12-05T00:00:00Z'), label: 'GRN', ref: 'c' }]))
      .toEqual({ date: '2026-12-05', label: 'GRN', ref: 'c' });
    expect(latestSource([])).toBeNull();
  });
  it('mfgPartyDates: lines.{i}.allocs.{k}.mfgDate with the request\'s places; skip leaves a line out', () => {
    const lines = [{ allocs: [{ mfgDate: '2026-12-01' }, { mfgDate: null }, { mfgDate: '2026-12-02' }] }, { g: 1, allocs: [{ mfgDate: '2026-12-03' }] }];
    expect(mfgPartyDates(lines).map((p) => p.field)).toEqual(['lines.0.allocs.0.mfgDate', 'lines.0.allocs.2.mfgDate', 'lines.1.allocs.0.mfgDate']);
    expect(mfgPartyDates(lines, (l) => 'g' in l).map((p) => p.field)).toEqual(['lines.0.allocs.0.mfgDate', 'lines.0.allocs.2.mfgDate']);
  });
  it('dayOf / lineIndexOf', () => {
    expect(dayOf('2026-12-12T18:30:00+05:30')).toBe('2026-12-12');
    expect(dayOf(' ')).toBeNull();
    expect(lineIndexOf('lines.3.allocs.0.mfgDate')).toBe(3);
    expect(lineIndexOf('header.docDate')).toBeNull();
  });
});
