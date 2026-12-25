import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { resolveStatutoryLimit } from '../../common/posting/statutory.service';
import type { AatoClass } from '../../common/posting/statutory.types';
import { STATUTORY_CODES } from '../../common/posting/statutory.types';
import { ClockService } from '../clock/clock.service';
import { loadDayClosed } from '../sales/posting/sales.guards';
import {
  addDaysIso,
  booksBeginOfYear,
  businessDateAtFromCutoff,
  businessDateNowFromCutoff,
  ddmmyyyy,
  istClockSlash,
  istCalendarToday,
  istIso,
  loadFiscalYear,
  readDayCutoff,
  yearHoldingDate,
  type FiscalYearFacts,
} from './business-day';
import { TXN_DATE_ERR, TXN_DATE_RULE, throwTxnDate, throwYearNotSetUp } from './txn-date.errors';
import type {
  DocDateCheck,
  TxnDateKind,
  TxnDateMinReason,
  TxnDateRefusal,
  TxnDateWindow,
} from './txn-date.types';

type SqlClient = Pick<Prisma.TransactionClient, '$queryRaw'>;

/** `system.mobile_doc_max_days` (P2-4 adds the setting); until then the plan's default. */
export const MOBILE_DOC_MAX_DAYS_KEY = 'system.mobile_doc_max_days';
export const MOBILE_DOC_MAX_DAYS_DEFAULT = 7;

/** What one check reads once: the year, the company's lock, the user's right, today, the clock. */
interface Frame {
  year: FiscalYearFacts | null;
  booksBegin: string | null;
  today: string;
  cutoff: string;
  lock: string | null;
  aatoClass: AatoClass | null;
  tick: boolean;
  days: number | null;
}

/**
 * Txn date rule plan rev 2.1 §4.1 (TD-01 … TD-03) — the ONE server judge of a document date.
 *
 * A document's date is never after the business day (now in Asia/Kolkata − till.day_cutoff),
 * never outside an OPEN year, never on or before the company's books lock
 * (`companys.comp_books_lock_date`, the one lock: decision 14), never before the books-begin
 * date (max(fy_begin_date, fy_books_begin_date)), and never before today without the
 * "Change date" tick (`usr_edit_date`) — at most `usr_back_date_days` back with it.
 *
 * Rules, in order (each refusal carries its code, field, params and variant):
 *   1  server clock behind the mark (BLOCK; WARN = a warning)     TXN_CLOCK_BEHIND_LAST_ENTRY
 *   2  no year row                                                TXN_YEAR_NOT_SET_UP
 *   3  the year is not OPEN                                       VCH_YEAR_CLOSED
 *   4  outside the year / before the books begin                  TXN_DATE_OUTSIDE_YEAR (rule=BOOKS_BEGIN)
 *   5  after the business day                                     TXN_DATE_FUTURE
 *   6  on or before the books lock                                TXN_DATE_BOOKS_LOCKED
 *   7  before today without the tick                              TXN_DATE_NO_RIGHT
 *   8  before today − N                                           TXN_DATE_BEYOND_USER_DAYS
 *   9  kind TILL / MOBILE and that day's till is CLOSED           SALES_DAY_CLOSED (skipped: noTill)
 *  10  e-invoice B2B bill, GT_10CR, older than EINV_REPORT_DAYS   SALES_EINV_DATE_TOO_OLD
 *
 * Which run, by kind and mode: NEW OTHER / TILL 1–9 (+10); SETUP 1–7; MOBILE 1–6, 9, 10 + max
 * age, on businessDateAt(docTime); AMEND same date / CANCEL 1, 2, 3, 6 (rule=CHANGE), 9 on the
 * STORED date; AMEND with a new date: the tick (TXN_DATE_NO_RIGHT rule=CHANGE), then 6 and 9
 * on the stored date (rule=CHANGE), then the full NEW list on the new date under the stored
 * year (B1: no document moves out of or into a locked or closed day, nor into another year).
 *
 * P0 wires NO form (P2 does, form by form). `/txn/date-window` and the jest specs are its only
 * callers in P0. Nothing here writes: rule 1 only READS the mark.
 */
@Injectable()
export class TxnDateService {
  constructor(private readonly clock: ClockService) {}

  /** The shop's business day for this company / branch: 'YYYY-MM-DD'. */
  async businessToday(
    client: SqlClient,
    s: { companyId: string; branchId?: string | null },
  ): Promise<string> {
    return businessDateNowFromCutoff(client, await readDayCutoff(client, s));
  }

  /**
   * P2-2 (owner Q2, 12-12): the year a dated event belongs to when the request names none — the year whose range holds
   * the event's date (`yearHoldingDate`, decision 63); null when the company has no such year (the caller falls back).
   */
  async yearHolding(client: SqlClient, companyId: string, onDate: string): Promise<string | null> {
    return (await yearHoldingDate(client, companyId, onDate))?.fyYearName ?? null;
  }

  /** GET /txn/date-window — the range the screens may offer, with why it ends where it does. */
  async window(
    client: SqlClient,
    s: { companyId: string; branchId?: string | null; accYear: string; userId: string | null },
  ): Promise<TxnDateWindow> {
    const frame = await this.frame(client, {
      companyId: s.companyId,
      branchId: s.branchId ?? null,
      accYear: s.accYear,
      userId: s.userId,
    });
    if (!frame.year || !frame.booksBegin) {
      throwYearNotSetUp(s.accYear);
    }
    const year = frame.year;
    const booksBegin = frame.booksBegin;
    const today = frame.today;
    const clockSettings = await this.clock.settings();
    const [nowRow] = await client.$queryRaw<{ now: Date }[]>`SELECT now() AS now`;
    const backDateDays = frame.tick ? frame.days : null;

    const maxIsToday = today <= year.fyEndDate;
    let maxDate: string | null = maxIsToday ? today : year.fyEndDate;
    let maxReason: TxnDateWindow['maxReason'] = maxIsToday ? 'TODAY' : 'YEAR_END';

    // The floor: the latest of these. On a tie the user's own limit is named first (the screen's
    // popup text follows minReason: no right, 0 days back, books locked, books begin).
    const floors: { date: string; reason: TxnDateMinReason }[] = [];
    if (!frame.tick) {
      floors.push({ date: today, reason: 'TODAY_ONLY' });
    } else if (frame.days !== null) {
      floors.push({ date: addDaysIso(today, -frame.days), reason: 'USER_DAYS' });
    }
    if (frame.lock) {
      floors.push({ date: addDaysIso(frame.lock, 1), reason: 'BOOKS_LOCK' });
    }
    floors.push({ date: booksBegin, reason: 'BOOKS_BEGIN' });
    let min: { date: string; reason: TxnDateMinReason } | null = null;
    for (const f of floors) {
      if (!min || f.date > min.date) {
        min = f;
      }
    }
    let minDate: string | null = min?.date ?? null;
    let minReason: TxnDateWindow['minReason'] = min?.reason ?? null;

    if (year.fyStatus !== 'OPEN' || minDate === null || maxDate === null || minDate > maxDate) {
      minDate = null;
      maxDate = null;
      minReason = null;
      maxReason = null;
    }

    return {
      serverTime: istIso(nowRow?.now ?? new Date()),
      businessToday: today,
      dayCutoff: frame.cutoff,
      accYear: year.fyYearName,
      yearBegin: year.fyBeginDate,
      yearEnd: year.fyEndDate,
      booksBegin,
      yearStatus: toYearStatus(year.fyStatus),
      booksLockDate: frame.lock,
      canChangeDate: frame.tick && minDate !== null && maxDate !== null && minDate < maxDate,
      backDateDays,
      minDate,
      maxDate,
      minReason,
      maxReason,
      clock: { check: clockSettings.check, limitMinutes: clockSettings.limitMinutes },
    };
  }

  /** /validate: every refusal (and warning) for this date, nothing thrown. */
  async checkDocDate(client: SqlClient, c: DocDateCheck): Promise<TxnDateRefusal[]> {
    const kind: TxnDateKind = c.kind ?? 'OTHER';
    const mode = c.mode ?? 'NEW';
    const frame = await this.frame(client, c);
    const out: TxnDateRefusal[] = [];

    // 1 · the server clock (read in the caller's transaction; never raised here)
    await this.ruleClock(client, c.field, out);

    // 2 · the year
    if (!frame.year || !frame.booksBegin) {
      out.push({
        code: TXN_DATE_ERR.YEAR_NOT_SET_UP,
        field: c.field,
        message: `${c.accYear} is not started for this company`,
        params: { accYear: c.accYear },
      });
      return out;
    }
    // 3
    if (frame.year.fyStatus !== 'OPEN') {
      out.push({
        code: TXN_DATE_ERR.YEAR_CLOSED,
        field: c.field,
        message: `Accounting year ${frame.year.fyYearName} is ${frame.year.fyStatus}`,
        params: { accYear: frame.year.fyYearName },
      });
    }

    if (mode === 'CANCEL' || (mode === 'AMEND' && (c.storedDate ?? c.docDate) === c.docDate)) {
      // B1: the STORED date may not sit in locked books or a closed till day.
      const stored = c.storedDate ?? c.docDate;
      this.ruleLock(frame, stored, c.field, out, true);
      await this.ruleDayClosed(client, c, kind, stored, out, true);
      return out;
    }

    if (mode === 'AMEND') {
      const stored = c.storedDate as string;
      // a · only a right holder moves a date
      if (!frame.tick) {
        out.push({
          code: TXN_DATE_ERR.NO_RIGHT,
          field: c.field,
          rule: TXN_DATE_RULE.CHANGE,
          message: `Only a user with the Change date right may change the date from ${stored}`,
          params: { date: ddmmyyyy(stored) },
        });
      }
      // b · not OUT of a locked / closed day
      this.ruleLock(frame, stored, c.field, out, true);
      await this.ruleDayClosed(client, c, kind, stored, out, true);
      // c · the full NEW list on the new date, under the stored year (not INTO one, nor another year)
      await this.newDateRules(client, c, kind, frame, c.docDate, out);
      return out;
    }

    const judged =
      kind === 'MOBILE' && c.docTime ? await this.mobileDay(client, c, frame.cutoff) : c.docDate;
    await this.newDateRules(client, c, kind, frame, judged, out);
    return out;
  }

  /** Every refusal at once as a 422; warnings are returned (never refused). */
  async assertDocDate(client: SqlClient, c: DocDateCheck): Promise<TxnDateRefusal[]> {
    const all = await this.checkDocDate(client, c);
    const refusals = all.filter((r) => !r.warning);
    if (refusals.length > 0) {
      throwTxnDate(refusals);
    }
    return all.filter((r) => r.warning);
  }

  /**
   * The two "todays" a party date is judged against (`checkPartyDate`'s `today` / `calendarToday`): the business day and
   * the IST calendar day now. They differ only between midnight and the cut-off.
   */
  async partyDateDays(
    client: SqlClient,
    s: { companyId: string; branchId?: string | null },
  ): Promise<{ today: string; calendarToday: string }> {
    const today = await this.businessToday(client, s);
    const calendarToday = await istCalendarToday(client);
    return { today, calendarToday };
  }

  /**
   * B: a party's date (challan, supplier invoice, e-way bill, LR, mfg) — never after the document; `mayFollowDoc`: never
   * after today.
   *
   * Owner decision 04-12 (b): between midnight and the cut-off the party's paper already carries the IST CALENDAR date.
   * When `today` (the business day) and `calendarToday` are given and the document is dated the business day, the
   * party date may be up to max(docDate, calendarToday); a back-dated document keeps the strict rule (≤ docDate).
   * `mayFollowDoc`'s "today" is likewise max(today, calendarToday). Without `calendarToday` nothing changes.
   */
  checkPartyDate(p: {
    docDate: string;
    partyDate?: string | null;
    field: string;
    label: string;
    mayFollowDoc?: boolean;
    today?: string;
    calendarToday?: string;
  }): TxnDateRefusal[] {
    if (!p.partyDate) {
      return [];
    }
    const later = (a: string, b?: string) => (b && b > a ? b : a);
    if (p.mayFollowDoc) {
      const today = p.today ? later(p.today, p.calendarToday) : null;
      if (today && p.partyDate > today) {
        return [
          {
            code: TXN_DATE_ERR.PARTY_DATE_FUTURE,
            field: p.field,
            message: `The ${p.label} ${p.partyDate} is after today (${today})`,
            params: { label: p.label, partyDate: ddmmyyyy(p.partyDate), today: ddmmyyyy(today) },
          },
        ];
      }
      return [];
    }
    const max = p.today && p.docDate === p.today ? later(p.docDate, p.calendarToday) : p.docDate;
    if (p.partyDate > max) {
      return [
        {
          code: TXN_DATE_ERR.PARTY_DATE_AFTER_DOC,
          field: p.field,
          message:
            max === p.docDate
              ? `The ${p.label} ${p.partyDate} is after the document date ${p.docDate}`
              : `The ${p.label} ${p.partyDate} is after the document date ${p.docDate} and today's date ${max}`,
          params: {
            label: p.label,
            partyDate: ddmmyyyy(p.partyDate),
            docDate: ddmmyyyy(p.docDate),
            ...(max === p.docDate ? {} : { maxDate: ddmmyyyy(max) }),
          },
        },
      ];
    }
    return [];
  }

  /** P2-2 (owner Q8): a document never dated before the document it comes from (`checkSourceDate`, the pure rule). */
  checkSourceDate(p: SourceDateCheck): TxnDateRefusal[] {
    return checkSourceDate(p);
  }

  /** C: a plan date (due, delivery by) — never before the document. */
  checkPlanDate(p: {
    docDate: string;
    planDate?: string | null;
    field: string;
    label: string;
  }): TxnDateRefusal[] {
    if (!p.planDate || p.planDate >= p.docDate) {
      return [];
    }
    return [
      {
        code: TXN_DATE_ERR.PLAN_DATE_BEFORE_DOC,
        field: p.field,
        message: `The ${p.label} ${p.planDate} is before the document date ${p.docDate}`,
        params: { label: p.label, planDate: ddmmyyyy(p.planDate), docDate: ddmmyyyy(p.docDate) },
      },
    ];
  }

  /** A bank event (deposit, clear, bounce): needs no tick; never after today, never in locked books or a shut year. */
  async checkBankEventDate(
    client: SqlClient,
    p: {
      companyId: string;
      accYear: string;
      eventDate: string;
      field: string;
      label: string;
      today: string;
    },
  ): Promise<TxnDateRefusal[]> {
    const out: TxnDateRefusal[] = [];
    if (p.eventDate > p.today) {
      out.push({
        code: TXN_DATE_ERR.PARTY_DATE_FUTURE,
        field: p.field,
        message: `The ${p.label} ${p.eventDate} is after today (${p.today})`,
        params: { label: p.label, partyDate: ddmmyyyy(p.eventDate), today: ddmmyyyy(p.today) },
      });
    }
    const lock = await this.loadLock(client, p.companyId);
    if (lock.lock && p.eventDate <= lock.lock) {
      out.push({
        code: TXN_DATE_ERR.BOOKS_LOCKED,
        field: p.field,
        message: `The books are locked up to ${lock.lock}`,
        params: { lockDate: ddmmyyyy(lock.lock), firstDate: ddmmyyyy(addDaysIso(lock.lock, 1)) },
      });
    }
    const year = await loadFiscalYear(client, p.companyId, p.accYear);
    if (year && year.fyStatus !== 'OPEN') {
      out.push({
        code: TXN_DATE_ERR.YEAR_CLOSED,
        field: p.field,
        message: `Accounting year ${year.fyYearName} is ${year.fyStatus}`,
        params: { accYear: year.fyYearName },
      });
    }
    return out;
  }

  // ─── the rules ──────────────────────────────────────────────────────────────

  /** Rules 4–10 on `date` (the new date, or a phone document's business day). */
  private async newDateRules(
    client: SqlClient,
    c: DocDateCheck,
    kind: TxnDateKind,
    frame: Frame,
    date: string,
    out: TxnDateRefusal[],
  ): Promise<void> {
    const year = frame.year as FiscalYearFacts;
    const booksBegin = frame.booksBegin as string;
    const today = frame.today;
    // 4
    if (date < year.fyBeginDate || date > year.fyEndDate) {
      out.push({
        code: TXN_DATE_ERR.OUTSIDE_YEAR,
        field: c.field,
        message: `${date} is not in ${year.fyYearName} (${year.fyBeginDate} – ${year.fyEndDate})`,
        params: {
          date: ddmmyyyy(date),
          accYear: year.fyYearName,
          yearBegin: ddmmyyyy(year.fyBeginDate),
          yearEnd: ddmmyyyy(year.fyEndDate),
        },
      });
    } else if (date < booksBegin) {
      out.push({
        code: TXN_DATE_ERR.OUTSIDE_YEAR,
        field: c.field,
        rule: TXN_DATE_RULE.BOOKS_BEGIN,
        message: `The books of this company begin on ${booksBegin}; ${date} is before them`,
        params: { date: ddmmyyyy(date), booksBegin: ddmmyyyy(booksBegin) },
      });
    }
    // 5 (owner Q3, 12-12: SETUP dated exactly the books-begin date passes even when that day is still to come — a company
    //    set up ahead of its books enters its openings now; any later SETUP date stays "not after today")
    if (date > today && !(kind === 'SETUP' && date === booksBegin)) {
      out.push({
        code: TXN_DATE_ERR.FUTURE,
        field: c.field,
        message: `${date} is after today (${today})`,
        params: { date: ddmmyyyy(date), today: ddmmyyyy(today) },
      });
    }
    // 6
    this.ruleLock(frame, date, c.field, out, false);
    if (kind === 'MOBILE') {
      // 7–8 skipped; the phone's own age limit instead
      const maxDays = await this.mobileMaxDays(client, c);
      if (date < addDaysIso(today, -maxDays)) {
        out.push({
          code: TXN_DATE_ERR.MOBILE_DATE_TOO_OLD,
          field: c.field,
          message: `${date} is more than ${maxDays} days old`,
          params: { date: ddmmyyyy(date), days: String(maxDays) },
        });
      }
    } else {
      // 7 (an AMEND that already has TXN_DATE_NO_RIGHT rule=CHANGE gets no second NO_RIGHT)
      const changeRefused = out.some(
        (r) => r.code === TXN_DATE_ERR.NO_RIGHT && r.rule === TXN_DATE_RULE.CHANGE,
      );
      if (date < today && !frame.tick && !changeRefused) {
        out.push({
          code: TXN_DATE_ERR.NO_RIGHT,
          field: c.field,
          message: `Only today (${today}) without the Change date right; ${date} is before it`,
          params: { today: ddmmyyyy(today), date: ddmmyyyy(date) },
        });
      }
      // 8 (SETUP skips the day limit)
      if (kind !== 'SETUP' && frame.tick && frame.days !== null) {
        const first = addDaysIso(today, -frame.days);
        if (date < first) {
          out.push({
            code: TXN_DATE_ERR.BEYOND_USER_DAYS,
            field: c.field,
            message: `${date} is more than ${frame.days} days back; ${first} is the first day allowed`,
            params: { days: String(frame.days), firstDate: ddmmyyyy(first), date: ddmmyyyy(date) },
          });
        }
      }
    }
    // 9
    if (kind !== 'SETUP') {
      await this.ruleDayClosed(client, c, kind, date, out, false);
    }
    // 10
    if (c.einv && (kind === 'OTHER' || kind === 'TILL' || kind === 'MOBILE')) {
      await this.ruleEinvoice(client, c, frame, date, out);
    }
  }

  private async ruleClock(client: SqlClient, field: string, out: TxnDateRefusal[]): Promise<void> {
    const s = await this.clock.settings();
    if (s.check === 'OFF') {
      return;
    }
    const reading = await this.clock.readServerClock(client, s.limitMinutes);
    if (!reading.behind || !reading.markAt) {
      return;
    }
    out.push({
      code: TXN_DATE_ERR.CLOCK_BEHIND,
      field,
      message: `The server's clock (${reading.serverTime}) is behind work saved at ${reading.markAt}`,
      params: {
        serverTime: istClockText(reading.serverTime),
        markAt: istClockText(reading.markAt),
      },
      ...(s.check === 'WARN' ? { warning: true } : {}),
    });
  }

  private ruleLock(
    frame: Frame,
    date: string,
    field: string,
    out: TxnDateRefusal[],
    change: boolean,
  ): void {
    if (!frame.lock || date > frame.lock) {
      return;
    }
    out.push({
      code: TXN_DATE_ERR.BOOKS_LOCKED,
      field,
      ...(change ? { rule: TXN_DATE_RULE.CHANGE } : {}),
      message: change
        ? `This document is dated ${date}, inside the books locked up to ${frame.lock}`
        : `The books are locked up to ${frame.lock}; ${date} is inside them`,
      params: {
        date: ddmmyyyy(date),
        lockDate: ddmmyyyy(frame.lock),
        firstDate: ddmmyyyy(addDaysIso(frame.lock, 1)),
      },
    });
  }

  private async ruleDayClosed(
    client: SqlClient,
    c: DocDateCheck,
    kind: TxnDateKind,
    date: string,
    out: TxnDateRefusal[],
    change: boolean,
  ): Promise<void> {
    if ((kind !== 'TILL' && kind !== 'MOBILE') || c.noTill || !c.branchId) {
      return;
    }
    if (!(await loadDayClosed(client as Prisma.TransactionClient, c.companyId, c.branchId, date))) {
      return;
    }
    out.push({
      code: TXN_DATE_ERR.DAY_CLOSED,
      field: c.field,
      ...(change ? { rule: TXN_DATE_RULE.CHANGE } : {}),
      message: `The till day ${date} is closed at this branch`,
      params: { date: ddmmyyyy(date) },
    });
  }

  private async ruleEinvoice(
    client: SqlClient,
    c: DocDateCheck,
    frame: Frame,
    date: string,
    out: TxnDateRefusal[],
  ): Promise<void> {
    if (!c.einv?.b2b || !c.einv.applicable) {
      return;
    }
    // Decision 56: the class filter finds no row for a company under ₹10 Cr — no cap there.
    const cap = await resolveStatutoryLimit(
      client as Prisma.TransactionClient,
      c.companyId,
      STATUTORY_CODES.EINV_REPORT_DAYS,
      date,
      'ALL',
      frame.aatoClass,
    );
    if (!cap || cap.value === null) {
      return;
    }
    const days = Math.trunc(cap.value);
    const first = addDaysIso(frame.today, -days);
    if (date >= first) {
      return;
    }
    const age = Math.round(
      (Date.parse(`${frame.today}T00:00:00Z`) - Date.parse(`${date}T00:00:00Z`)) / 86_400_000,
    );
    out.push({
      code: TXN_DATE_ERR.EINV_DATE_TOO_OLD,
      field: c.field,
      message: `An e-invoice must be reported within ${days} days; ${date} is ${age} days back`,
      params: {
        days: String(days),
        date: ddmmyyyy(date),
        age: String(age),
        firstDate: ddmmyyyy(first),
      },
      ...(cap.enforce === 'REFUSE' ? {} : { warning: true }),
    });
  }

  // ─── reads ──────────────────────────────────────────────────────────────────

  private async frame(
    client: SqlClient,
    s: { companyId: string; branchId?: string | null; accYear: string; userId: string | null },
  ): Promise<Frame> {
    const cutoff = await readDayCutoff(client, {
      companyId: s.companyId,
      branchId: s.branchId ?? null,
    });
    const today = await businessDateNowFromCutoff(client, cutoff);
    const year = await loadFiscalYear(client, s.companyId, s.accYear);
    const company = await this.loadLock(client, s.companyId);
    const user = await this.loadUser(client, s.userId);
    const booksBegin = year ? booksBeginOfYear(year) : null;
    return {
      year,
      booksBegin,
      today,
      cutoff,
      lock: company.lock,
      aatoClass: company.aatoClass,
      tick: user.tick,
      days: user.days,
    };
  }

  private async loadLock(
    client: SqlClient,
    companyId: string,
  ): Promise<{ lock: string | null; aatoClass: AatoClass | null }> {
    const rows = await client.$queryRaw<{ lock: string | null; aato: string | null }[]>`
      SELECT to_char(comp_books_lock_date, 'YYYY-MM-DD') AS lock, comp_aato_class AS aato
        FROM public.companys WHERE comp_id = ${companyId}::uuid`;
    const aato = rows[0]?.aato?.trim() || null;
    return { lock: rows[0]?.lock ?? null, aatoClass: (aato as AatoClass | null) ?? null };
  }

  private async loadUser(
    client: SqlClient,
    userId: string | null,
  ): Promise<{ tick: boolean; days: number | null }> {
    if (!userId || !UUID.test(userId)) {
      return { tick: false, days: null };
    }
    const rows = await client.$queryRaw<{ tick: boolean | null; days: number | null }[]>`
      SELECT usr_edit_date AS tick, usr_back_date_days AS days
        FROM public.user_master WHERE usr_id = ${userId}::uuid`;
    const tick = rows[0]?.tick === true;
    const days = rows[0]?.days;
    return { tick, days: tick && days !== null && days !== undefined ? Number(days) : null };
  }

  private async mobileDay(client: SqlClient, c: DocDateCheck, cutoff: string): Promise<string> {
    const at = new Date(c.docTime as string);
    if (Number.isNaN(at.getTime())) {
      return c.docDate;
    }
    return businessDateAtFromCutoff(client, at, cutoff);
  }

  private async mobileMaxDays(client: SqlClient, c: DocDateCheck): Promise<number> {
    const rows = await client.$queryRaw<{ v: string | null }[]>`
      SELECT out_effective_value AS v
        FROM public.fn_app_settings_effective(${c.companyId}::uuid, ${c.branchId}::uuid, NULL::uuid, NULL::uuid)
       WHERE out_asd_key = ${MOBILE_DOC_MAX_DAYS_KEY}`;
    const n = Number.parseInt((rows[0]?.v ?? '').trim(), 10);
    return Number.isInteger(n) && n >= 0 ? n : MOBILE_DOC_MAX_DAYS_DEFAULT;
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** What `checkSourceDate` judges: the document's date and the date of the one source it may not come before. */
export interface SourceDateCheck {
  /** The document's (new) date, 'YYYY-MM-DD'. */
  docDate: string;
  /** The source's date, 'YYYY-MM-DD' (the LATEST source when the document has several); null = no source. */
  sourceDate?: string | null;
  /** The field the refusal names (the document date's: header.docDate). */
  field: string;
  /** What the source is, in words: 'GRN', 'purchase bill' … (params.sourceLabel). */
  sourceLabel: string;
  /** The source's number (params.sourceRef). */
  sourceRef: string;
}

/**
 * P2-2 (owner Q8, 12-12) — TXN_DATE_BEFORE_SOURCE: a document is never dated before the document it comes from (a
 * Purchase Entry before its GRN, a Purchase Return before the bill / GRN it returns from, a Shortage Receipt before the
 * GRN / bill whose short it receives). The same day is fine. Pure; never throws.
 */
export function checkSourceDate(p: SourceDateCheck): TxnDateRefusal[] {
  if (!p.sourceDate || !p.docDate || p.docDate >= p.sourceDate) {
    return [];
  }
  return [
    {
      code: TXN_DATE_ERR.BEFORE_SOURCE,
      field: p.field,
      message: `${p.docDate} is before the ${p.sourceLabel} ${p.sourceRef} it comes from (dated ${p.sourceDate})`,
      params: {
        date: ddmmyyyy(p.docDate),
        sourceLabel: p.sourceLabel,
        sourceRef: p.sourceRef,
        sourceDate: ddmmyyyy(p.sourceDate),
      },
    },
  ];
}

function toYearStatus(status: string): TxnDateWindow['yearStatus'] {
  return status === 'CLOSED' || status === 'LOCKED' ? status : 'OPEN';
}

/** 'dd/MM/yyyy hh:mm AM' for an ISO instant. */
function istClockText(iso: string): string {
  return istClockSlash(iso);
}
