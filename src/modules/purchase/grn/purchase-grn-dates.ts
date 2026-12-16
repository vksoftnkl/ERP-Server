import { Prisma } from '@prisma/client';
import { dayOf } from '../common/purchase-doc-dates';
import type { TxnDateService } from 'src/modules/txn-date/txn-date.service';
import type { TxnDateMode, TxnDateRefusal } from 'src/modules/txn-date/txn-date.types';

/**
 * Txn date rule P2-1 — Purchase Note / GRN (menu 196), plan rev 2.1 §5.8 row 1
 * (Shared/Prathap/admin/txn-date-rule/plan-txn-date-rule-2026-12-03.md; the route inventory is
 * p2-1-grn-route-inventory.md beside it).
 *
 *   A  header.docDate          assert / checkDocDate, kind OTHER: NEW (a draft save, a re-save, save + post,
 *                              /grns/post of a stored draft), AMEND (a POSTED GRN saved with post), CANCEL
 *   B  header.challanDate,     ≤ the doc date (checkPartyDate; challanDate has its own catalogue variant)
 *      header.ewbDate,
 *      header.transport.lrDate
 *   C  allocs[].mfgDate        ≤ the doc date. The plan has no "≤ doc date" plan-date helper (checkPlanDate is
 *                              ≥), so checkPartyDate is used: its plain row reads "The mfg date … is after the
 *                              document date …".
 *      header.receivedAt       not judged; composed by BUSINESS day (review 04-12): the moment whose business day
 *                              (IST − till.day_cutoff) is docDate at the sent IST time of day — before the cut-off
 *                              that is docDate + 1, else docDate — never after now (NIT 9: clamped to now)
 *
 * B / C ceiling (owner decision 04-12 b, in TxnDateService.checkPartyDate): on a GRN dated the business day, a party
 * date may be the IST calendar day now (between midnight and the cut-off the challan already carries it); a back-dated
 * GRN keeps ≤ docDate.
 *
 * Fields a refusal names (the screen focuses them): docDate, challanDate, ewbDate, transport.lrDate,
 * lines.{i}.allocs.{k}.mfgDate (i, k 0-based; the module's lines.{i} convention).
 *
 * Warnings the guard returns (rule 1 while system.clock_check is WARN) are left out: WARN is "log only"
 * (decision 12), and the GRN strip shows nothing for it.
 */

type Db = Pick<Prisma.TransactionClient, '$queryRaw'>;
// P2-2: the time helpers live in common/purchase-doc-dates.ts (the Shortage Receipt composes receivedAt the same way)
export { businessDayOf, dayOf, receivedAtClock, receivedAtOnDocDate } from '../common/purchase-doc-dates';
export type GrnDateGuard = Pick<TxnDateService, 'checkDocDate' | 'checkPartyDate' | 'partyDateDays'>;

export const GRN_DATE_FIELD = {
  DOC: 'docDate',
  CHALLAN: 'challanDate',
  EWB: 'ewbDate',
  LR: 'transport.lrDate',
} as const;

/** `lines.{i}.allocs.{k}.mfgDate` — i, k 0-based (the line's / batch row's place in the request). */
export const grnMfgField = (line: number, row: number) => `lines.${line}.allocs.${row}.mfgDate`;

export interface GrnMfgDate {
  /** 0-based line index. */
  line: number;
  /** 0-based batch-row index within the line. */
  row: number;
  date: string;
}

export interface GrnDateFacts {
  companyId: string;
  branchId: string;
  /** The GRN's year: the stored one on amend / cancel. */
  accYear: string;
  userId: string;
  /** The (new) document date, 'YYYY-MM-DD'. */
  docDate: string;
  mode: TxnDateMode;
  /** AMEND / CANCEL: the date the GRN is stored with. */
  storedDate?: string | null;
  challanDate?: string | null;
  ewbDate?: string | null;
  lrDate?: string | null;
  mfg?: GrnMfgDate[];
}

/** Every date refusal of a GRN, the doc date first, then B (challan, e-way bill, LR), then C (mfg). Never throws. */
export async function grnDateRefusals(guard: GrnDateGuard, db: Db, f: GrnDateFacts): Promise<TxnDateRefusal[]> {
  const doc = await guard.checkDocDate(db, {
    companyId: f.companyId,
    branchId: f.branchId,
    accYear: f.accYear,
    docDate: f.docDate,
    field: GRN_DATE_FIELD.DOC,
    userId: f.userId,
    kind: 'OTHER',
    mode: f.mode,
    storedDate: f.storedDate ?? null,
  });
  const out = doc.filter((r) => !r.warning);
  if (f.mode === 'CANCEL') return out;   // a cancel takes no new dates
  // decision 04-12 (b): the business day and the IST calendar day, read only when a party date is there to judge
  const dated = [f.challanDate, f.ewbDate, f.lrDate, ...(f.mfg ?? []).map((m) => m.date)].some((d) => dayOf(d));
  const days = dated ? await guard.partyDateDays(db, { companyId: f.companyId, branchId: f.branchId }) : null;
  const party = (partyDate: string | null | undefined, field: string, label: string) =>
    out.push(...guard.checkPartyDate({ docDate: f.docDate, partyDate: dayOf(partyDate), field, label,
                                       ...(days ? { today: days.today, calendarToday: days.calendarToday } : {}) }));
  party(f.challanDate, GRN_DATE_FIELD.CHALLAN, 'challan date');
  party(f.ewbDate, GRN_DATE_FIELD.EWB, 'e-way bill date');
  party(f.lrDate, GRN_DATE_FIELD.LR, 'LR date');
  for (const m of f.mfg ?? []) party(m.date, grnMfgField(m.line, m.row), 'mfg date');
  return out;
}

/** The mfg dates a request carries, with their line / batch-row places. */
export function mfgDatesOf(lines: { allocs?: { mfgDate?: string | null }[] | null }[]): GrnMfgDate[] {
  const out: GrnMfgDate[] = [];
  lines.forEach((l, i) => (l.allocs ?? []).forEach((a, k) => {
    const date = dayOf(a.mfgDate);
    if (date) out.push({ line: i, row: k, date });
  }));
  return out;
}

/** The dated facts of a stored GRN header (null = no live row): the amend's stored date, a draft's /grns/post. */
export interface StoredGrnDates {
  status: string;
  companyId: string;
  branchId: string;
  accYear: string;
  /** The GRN number (a re-save from another branch names it: PUR_DOC_OTHER_BRANCH). */
  refno: string;
  docDate: string;
  challanDate: string | null;
  ewbDate: string | null;
}

/** `forUpdate`: the read takes the row lock (/grns/post: the guard and postInTx share the transaction — NIT 13). */
export async function storedGrnDates(db: Db, grnId: string, accYear: string, forUpdate = false): Promise<StoredGrnDates | null> {
  const [r] = await db.$queryRaw<{ status: string; company_id: string; branch_id: string; acc_year: string; refno: string; doc_date: string;
                                   challan_date: string | null; ewb_date: string | null }[]>`
    SELECT grn_status AS status, grn_company_id AS company_id, grn_branch_id AS branch_id, grn_acc_year AS acc_year, grn_refno AS refno,
           to_char(grn_doc_date, 'YYYY-MM-DD') AS doc_date, to_char(grn_challan_date, 'YYYY-MM-DD') AS challan_date,
           to_char(grn_ewb_date, 'YYYY-MM-DD') AS ewb_date
      FROM purchase.pur_grn WHERE grn_id = ${grnId}::uuid AND grn_acc_year = ${accYear}::bpchar AND NOT grn_is_deleted
      ${forUpdate ? Prisma.sql`FOR UPDATE` : Prisma.empty}`;
  if (!r) return null;
  return { status: r.status, companyId: r.company_id, branchId: r.branch_id, accYear: r.acc_year.trim(), refno: r.refno, docDate: r.doc_date,
           challanDate: r.challan_date, ewbDate: r.ewb_date };
}

/** A stored GRN's LR date (its transport band; a save that omits header.transport keeps the band). */
export async function storedGrnLrDate(db: Db, grnId: string, accYear: string): Promise<string | null> {
  const [band] = await db.$queryRaw<{ d: string | null }[]>`
    SELECT to_char(ttd_lr_date, 'YYYY-MM-DD') AS d FROM public.txn_transport_detail
     WHERE ttd_doc_type = 'GRN' AND ttd_doc_id = ${grnId}::uuid AND ttd_acc_year = ${accYear}::bpchar AND NOT ttd_is_deleted LIMIT 1`;
  return band?.d ?? null;
}

/** A stored GRN's LR date and batch-row mfg dates (line index = line no − 1, as the shelf-life rows). */
export async function storedGrnPartyDates(db: Db, grnId: string, accYear: string): Promise<{ lrDate: string | null; mfg: GrnMfgDate[] }> {
  const lrDate = await storedGrnLrDate(db, grnId, accYear);
  const rows = await db.$queryRaw<{ line_no: number; row_no: number; d: string }[]>`
    SELECT gri.gri_line_no AS line_no, a.pia_row_no AS row_no, to_char(a.pia_mfg_date, 'YYYY-MM-DD') AS d
      FROM purchase.pur_item_alloc a
      JOIN purchase.pur_grn_item gri ON gri.gri_id = a.pia_line_id AND gri.gri_acc_year = a.pia_acc_year AND NOT gri.gri_is_deleted
     WHERE a.pia_doc_type = 'GRN' AND a.pia_doc_id = ${grnId}::uuid AND a.pia_acc_year = ${accYear}::bpchar AND NOT a.pia_is_deleted
       AND a.pia_mfg_date IS NOT NULL
     ORDER BY gri.gri_line_no, a.pia_row_no`;
  return { lrDate, mfg: rows.map((r) => ({ line: Number(r.line_no) - 1, row: Number(r.row_no) - 1, date: r.d })) };
}
