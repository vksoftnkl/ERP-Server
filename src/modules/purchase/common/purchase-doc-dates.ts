import type { Prisma } from '@prisma/client';
import { readDayCutoff } from 'src/modules/txn-date/business-day';
import { checkSourceDate, type TxnDateService } from 'src/modules/txn-date/txn-date.service';
import type { TxnDateKind, TxnDateMode, TxnDateRefusal } from 'src/modules/txn-date/txn-date.types';

/**
 * Txn date rule P2-2 — the date judge every purchase document shares (Purchase Entry, Purchase Return, Shortage Receipt,
 * Purchase Order, the claim / close events), generalised from P2-1's GRN helper (grn/purchase-grn-dates.ts keeps its own
 * field names and re-exports the time helpers from here). Plan rev 2.1 §5.8 rows 4–7 + Addendum 12-12
 * (Shared/Prathap/admin/txn-date-rule/plan-txn-date-rule-2026-12-03.md; the routes are p2-2-route-inventory.md).
 *
 *   A  the document date      TxnDateService.checkDocDate (kind OTHER unless given; NEW / AMEND / CANCEL)
 *   Q8 its source              TXN_DATE_BEFORE_SOURCE: not dated before the LATEST document it comes from (checkSourceDate)
 *   B  party dates             checkPartyDate: ≤ the doc date with the night rule (Addendum 04-12 (2)); `mayFollowDoc` (a
 *                              supplier's credit note date, decision 4): ≤ today only → TXN_PARTY_DATE_FUTURE
 *   C  mfg dates               ≤ the doc date (owner Q9), through checkPartyDate with the label 'mfg date'
 *
 * A CANCEL takes no new dates: only the stored date is judged. Warnings (rule 1 in WARN mode) are left out.
 */

type Db = Pick<Prisma.TransactionClient, '$queryRaw'>;
export type DocDateGuard = Pick<TxnDateService, 'checkDocDate' | 'checkPartyDate' | 'partyDateDays'>;

/** 'YYYY-MM-DD' of a date / date-time text (or a Date); null for blank. */
export const dayOf = (v: string | Date | null | undefined): string | null =>
  v instanceof Date ? (Number.isNaN(v.getTime()) ? null : v.toISOString().slice(0, 10)) : v && v.trim() ? v.trim().slice(0, 10) : null;

/** A party / bank / mfg date to judge against the document date. */
export interface PartyDateFact {
  date: string | Date | null | undefined;
  field: string;
  label: string;
  /** decision 4: a supplier's credit note date may follow the document, never today. */
  mayFollowDoc?: boolean;
}

/** A document this one comes from (owner Q8). */
export interface SourceDateFact {
  date: string | Date | null | undefined;
  /** 'GRN', 'purchase bill' … */
  label: string;
  ref: string;
}

export interface DocDateFacts {
  companyId: string;
  branchId: string | null;
  /** The document's year: the stored one on a re-save / amend / cancel. */
  accYear: string;
  userId: string;
  /** The (new) document date, 'YYYY-MM-DD'. */
  docDate: string;
  /** The field the doc-date refusals (and TXN_DATE_BEFORE_SOURCE) name. */
  docField: string;
  kind?: TxnDateKind;
  mode: TxnDateMode;
  /** AMEND / CANCEL: the date the document is stored with. */
  storedDate?: string | null;
  party?: PartyDateFact[];
  sources?: SourceDateFact[];
}

/** Every date refusal of a purchase document: the doc date, then its source (Q8), then B / C in the order given. Never throws. */
export async function docDateRefusals(guard: DocDateGuard, db: Db, f: DocDateFacts): Promise<TxnDateRefusal[]> {
  const doc = await guard.checkDocDate(db, {
    companyId: f.companyId,
    branchId: f.branchId,
    accYear: f.accYear,
    docDate: f.docDate,
    field: f.docField,
    userId: f.userId,
    kind: f.kind ?? 'OTHER',
    mode: f.mode,
    storedDate: f.storedDate ?? null,
  });
  const out = doc.filter((r) => !r.warning);
  if (f.mode === 'CANCEL') return out;   // a cancel takes no new dates
  const latest = latestSource(f.sources ?? []);
  if (latest) out.push(...checkSourceDate({ docDate: f.docDate, sourceDate: latest.date, field: f.docField, sourceLabel: latest.label, sourceRef: latest.ref }));
  const dated = (f.party ?? []).map((p) => ({ ...p, day: dayOf(p.date) })).filter((p) => p.day);
  // decision 04-12 (b): the business day and the IST calendar day, read only when a party date is there to judge
  const days = dated.length ? await guard.partyDateDays(db, { companyId: f.companyId, branchId: f.branchId }) : null;
  for (const p of dated) {
    out.push(...guard.checkPartyDate({ docDate: f.docDate, partyDate: p.day, field: p.field, label: p.label, ...(p.mayFollowDoc ? { mayFollowDoc: true } : {}),
                                       ...(days ? { today: days.today, calendarToday: days.calendarToday } : {}) }));
  }
  return out;
}

/** The latest source (ties: the first given); null when none is dated. */
export function latestSource(sources: SourceDateFact[]): { date: string; label: string; ref: string } | null {
  let best: { date: string; label: string; ref: string } | null = null;
  for (const s of sources) {
    const d = dayOf(s.date);
    if (d && (!best || d > best.date)) best = { date: d, label: s.label, ref: s.ref };
  }
  return best;
}

/** The mfg dates a request's lines carry (C, owner Q9): `lines.{i}.allocs.{k}.mfgDate`, i / k 0-based; `skip` leaves a line out. */
export function mfgPartyDates<L extends { allocs?: { mfgDate?: string | null }[] | null }>(lines: L[], skip?: (line: L) => boolean): PartyDateFact[] {
  const out: PartyDateFact[] = [];
  lines.forEach((l, i) => {
    if (skip?.(l)) return;
    (l.allocs ?? []).forEach((a, k) => {
      if (dayOf(a.mfgDate)) out.push({ date: dayOf(a.mfgDate), field: `lines.${i}.allocs.${k}.mfgDate`, label: 'mfg date' });
    });
  });
  return out;
}

/** The index of `lines.{i}…` in a refusal's field (0-based), or null. */
export const lineIndexOf = (field: string): number | null => {
  const m = /^lines\.(\d+)/.exec(field);
  return m ? Number(m[1]) : null;
};

// ─── received date-time by business day (P2-1, moved here for the Shortage Receipt) ─────────────────────────────────

/** Asia/Kolkata is UTC+05:30 all year. */
const IST_MS = 330 * 60_000;

/** 'HH:MM' → minutes (the till cut-off, already normalized by readDayCutoff); anything else → 0. */
const cutoffMinutes = (cutoff: string): number => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(cutoff.trim());
  return m ? Number(m[1]) * 60 + Number(m[2]) : 0;
};

/** The business day an instant belongs to: (IST) − till.day_cutoff, as businessDateAt computes it in SQL. */
export function businessDayOf(at: Date, cutoff: string): string {
  return new Date(at.getTime() + IST_MS - cutoffMinutes(cutoff) * 60_000).toISOString().slice(0, 10);
}

/**
 * A received moment follows the doc date (one date-time widget on the screen), composed by BUSINESS day (review 04-12):
 * the moment whose business day (IST − till.day_cutoff) is docDate, at the sent IST time of day — a time before the
 * cut-off lands on docDate + 1, any other on docDate. The screen sends docDate + the time of day, so 04/12 02:00 on a
 * 04/12 document is 05/12 02:00; a value already on that business day is kept as sent. Never after `now` (NIT 9).
 */
export function receivedAtOnDocDate(docDate: string, at: Date, cutoff: string, now: Date): Date {
  const doc = dayOf(docDate);
  if (!doc || Number.isNaN(at.getTime())) return at;
  const ist = new Date(at.getTime() + IST_MS);
  const beforeCutoff = ist.getUTCHours() * 60 + ist.getUTCMinutes() < cutoffMinutes(cutoff);
  const [y, m, d] = doc.split('-').map(Number);
  const composed = new Date(Date.UTC(y, m - 1, d + (beforeCutoff ? 1 : 0), ist.getUTCHours(), ist.getUTCMinutes(), ist.getUTCSeconds(),
                                     ist.getUTCMilliseconds()) - IST_MS);
  const out = composed.getTime() === at.getTime() ? at : composed;
  return out.getTime() > now.getTime() ? now : out;
}

/** What receivedAtOnDocDate needs from the shop: its cut-off and the DB's now (the guard's clock). */
export async function receivedAtClock(db: Db, scope: { companyId: string; branchId: string }): Promise<{ cutoff: string; now: Date }> {
  const cutoff = await readDayCutoff(db, scope);
  const [row] = await db.$queryRaw<{ now: Date }[]>`SELECT now() AS now`;
  return { cutoff, now: row?.now ? new Date(row.now) : new Date() };
}

/** A stored document's LR date (its transport band, public.txn_transport_detail); a save that omits header.transport keeps the band. */
export async function storedLrDate(db: Db, docType: string, docId: string, accYear: string): Promise<string | null> {
  const [band] = await db.$queryRaw<{ d: string | null }[]>`
    SELECT to_char(ttd_lr_date, 'YYYY-MM-DD') AS d FROM public.txn_transport_detail
     WHERE ttd_doc_type = ${docType} AND ttd_doc_id = ${docId}::uuid AND ttd_acc_year = ${accYear}::bpchar AND NOT ttd_is_deleted LIMIT 1`;
  return band?.d ?? null;
}

/** A stored document's batch-row mfg dates (pur_item_alloc), placed as `lines.{line no − 1}.allocs.{row no − 1}.mfgDate`. */
export async function storedMfgDates(db: Db, docType: string, docId: string, accYear: string,
                                     lineTable: 'INVOICE' | 'SHORTAGE_RECEIPT'): Promise<PartyDateFact[]> {
  const rows = lineTable === 'INVOICE'
    ? await db.$queryRaw<{ line_no: number; row_no: number; d: string }[]>`
        SELECT l.pii_line_no AS line_no, a.pia_row_no AS row_no, to_char(a.pia_mfg_date, 'YYYY-MM-DD') AS d
          FROM purchase.pur_item_alloc a
          JOIN purchase.pur_invoice_item l ON l.pii_id = a.pia_line_id AND l.pii_acc_year = a.pia_acc_year AND NOT l.pii_is_deleted
         WHERE a.pia_doc_type = ${docType} AND a.pia_doc_id = ${docId}::uuid AND a.pia_acc_year = ${accYear}::bpchar AND NOT a.pia_is_deleted
           AND a.pia_mfg_date IS NOT NULL
         ORDER BY l.pii_line_no, a.pia_row_no`
    : await db.$queryRaw<{ line_no: number; row_no: number; d: string }[]>`
        SELECT l.psri_line_no AS line_no, a.pia_row_no AS row_no, to_char(a.pia_mfg_date, 'YYYY-MM-DD') AS d
          FROM purchase.pur_item_alloc a
          JOIN purchase.pur_shortage_receipt_item l ON l.psri_id = a.pia_line_id AND l.psri_acc_year = a.pia_acc_year AND NOT l.psri_is_deleted
         WHERE a.pia_doc_type = ${docType} AND a.pia_doc_id = ${docId}::uuid AND a.pia_acc_year = ${accYear}::bpchar AND NOT a.pia_is_deleted
           AND a.pia_mfg_date IS NOT NULL
         ORDER BY l.psri_line_no, a.pia_row_no`;
  return rows.map((r) => ({ date: r.d, field: `lines.${Number(r.line_no) - 1}.allocs.${Number(r.row_no) - 1}.mfgDate`, label: 'mfg date' }));
}
