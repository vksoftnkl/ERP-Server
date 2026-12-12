/**
 * business-day.ts — "today" for the server, and the year that holds it (txn date rule plan
 * rev 2.1, Shared/Prathap/admin/txn-date-rule/plan-txn-date-rule-2026-12-03.md §4.1 / §4.4,
 * decisions 10, 42, 63). Pure helpers (no DI) so every reader — the guard, the Company
 * master, the fiscal-year lookup, print-log, sticker jobs, the sales context — asks the
 * same question the same way with the client it already holds.
 *
 *   businessToday = ((now() AT TIME ZONE 'Asia/Kolkata') - till.day_cutoff)::date
 *
 * `till.day_cutoff` is a BRANCH-scope setting (default 04:00), read through
 * `public.fn_app_settings_effective` — the one precedence (GLOBAL < COMPANY < BRANCH <
 * DEVICE < USER) `AppSettingValueService.resolveEffective` reads too; this only filters it
 * to the one key. No branch = the company's (else the global) value.
 */
import type { Prisma } from '@prisma/client';
import { businessDateAt, businessDateNow } from '../till/till-dates';

type SqlClient = Pick<Prisma.TransactionClient, '$queryRaw'>;

/** The setting behind the cut-off. */
export const DAY_CUTOFF_KEY = 'till.day_cutoff';
/** What a missing or malformed `till.day_cutoff` reads as (the catalogue default). */
export const DEFAULT_DAY_CUTOFF = '04:00';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const uuidOrNull = (v: string | null | undefined): string | null => (v && UUID.test(v) ? v : null);

/** 'H:MM' / 'HH:MM' → 'HH:MM'; anything else → the default (the till's own pickClock rule). */
export function normalizeCutoff(value: string | null | undefined): string {
  const match = /^(\d{1,2}):(\d{2})$/.exec(value?.trim() ?? '');
  if (!match) {
    return DEFAULT_DAY_CUTOFF;
  }
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) {
    return DEFAULT_DAY_CUTOFF;
  }
  return `${String(hours).padStart(2, '0')}:${match[2]}`;
}

/** The business day now for a known cut-off (the till's one SQL expression, till-dates.ts). */
export const businessDateNowFromCutoff = businessDateNow;
/** The business day of a moment for a known cut-off (till-dates.ts). */
export const businessDateAtFromCutoff = businessDateAt;

/** This company / branch's `till.day_cutoff`, normalized ('04:00' when unset). */
export async function readDayCutoff(
  client: SqlClient,
  scope: { companyId: string | null; branchId?: string | null },
): Promise<string> {
  const rows = await client.$queryRaw<{ v: string | null }[]>`
    SELECT out_effective_value AS v
      FROM public.fn_app_settings_effective(
        ${uuidOrNull(scope.companyId)}::uuid,
        ${uuidOrNull(scope.branchId ?? null)}::uuid,
        NULL::uuid,
        NULL::uuid)
     WHERE out_asd_key = ${DAY_CUTOFF_KEY}`;
  return normalizeCutoff(rows[0]?.v ?? null);
}

/** The shop's business day now, for this company / branch: 'YYYY-MM-DD'. */
export async function businessTodayFor(
  client: SqlClient,
  scope: { companyId: string | null; branchId?: string | null },
): Promise<string> {
  return businessDateNow(client, await readDayCutoff(client, scope));
}

/**
 * The IST CALENDAR day now ('YYYY-MM-DD'): between midnight and the cut-off it is one day after the business day. A party's
 * paper (challan, e-way bill, LR, mfg) carries it then (txn date rule, owner decision 04-12 b — `checkPartyDate`).
 */
export async function istCalendarToday(client: SqlClient): Promise<string> {
  const [row] = await client.$queryRaw<{ d: string }[]>`
    SELECT to_char(now() AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD') AS d`;
  return row.d;
}

/** The business day a moment belongs to (a phone document's own time), on the shop's clock. */
export async function businessDayAtFor(
  client: SqlClient,
  at: Date,
  scope: { companyId: string | null; branchId?: string | null },
): Promise<string> {
  return businessDateAt(client, at, await readDayCutoff(client, scope));
}

/**
 * THE books lock (decision 14): `companys.comp_books_lock_date` as 'YYYY-MM-DD', null = none.
 * Nothing is dated on or before it. The year's `fy_lock_date` is no longer read anywhere.
 */
export async function readBooksLockDate(client: SqlClient, companyId: string): Promise<string | null> {
  const rows = await client.$queryRaw<{ lock: string | null }[]>`
    SELECT to_char(comp_books_lock_date, 'YYYY-MM-DD') AS lock
      FROM public.companys WHERE comp_id = ${companyId}::uuid`;
  return rows[0]?.lock ?? null;
}

/** One `public.fiscal_years` row, as the date rule reads it. Dates are 'YYYY-MM-DD'. */
export interface FiscalYearFacts {
  fyId: string;
  fyYearName: string;
  fyBeginDate: string;
  fyEndDate: string;
  fyBooksBeginDate: string | null;
  fyStatus: string;
  fyIsCurrent: boolean;
}

type FiscalYearRow = {
  fy_id: string;
  fy_year_name: string;
  fy_begin_date: string;
  fy_end_date: string;
  fy_books_begin_date: string | null;
  fy_status: string;
  fy_is_current: boolean;
};

function toFacts(row: FiscalYearRow): FiscalYearFacts {
  return {
    fyId: row.fy_id,
    fyYearName: row.fy_year_name.trim(),
    fyBeginDate: row.fy_begin_date,
    fyEndDate: row.fy_end_date,
    fyBooksBeginDate: row.fy_books_begin_date,
    fyStatus: row.fy_status.trim().toUpperCase(),
    fyIsCurrent: row.fy_is_current,
  };
}

/** The company's year row by name (`fy_year_name` is char(9)), or null. */
export async function loadFiscalYear(
  client: SqlClient,
  companyId: string,
  accYear: string,
): Promise<FiscalYearFacts | null> {
  const rows = await client.$queryRaw<FiscalYearRow[]>`
    SELECT fy_id, fy_year_name,
           to_char(fy_begin_date, 'YYYY-MM-DD')       AS fy_begin_date,
           to_char(fy_end_date, 'YYYY-MM-DD')         AS fy_end_date,
           to_char(fy_books_begin_date, 'YYYY-MM-DD') AS fy_books_begin_date,
           fy_status, fy_is_current
      FROM public.fiscal_years
     WHERE comp_id = ${companyId}::uuid
       AND fy_year_name = ${accYear}::char(9)
       AND is_deleted = false
     LIMIT 1`;
  return rows[0] ? toFacts(rows[0]) : null;
}

/** The year's books-begin date: max(fy_begin_date, fy_books_begin_date) — the one rule (the guard's frame, P2-2's SETUP). */
export function booksBeginOfYear(year: Pick<FiscalYearFacts, 'fyBeginDate' | 'fyBooksBeginDate'>): string {
  return year.fyBooksBeginDate && year.fyBooksBeginDate > year.fyBeginDate ? year.fyBooksBeginDate : year.fyBeginDate;
}

/**
 * P2-2 (Opening Balances, plan §5.8 row 2 / decision 57): the date a screen with no date box is judged on — the year's
 * books-begin date. No year row → the year's nominal first day ('YYYY-04-01' of an 'YYYY-YYYY' name), so the guard's rule 2
 * answers TXN_YEAR_NOT_SET_UP; a name that is not 'YYYY-YYYY' → null (the caller's own format check refuses it).
 */
export async function booksBeginOf(client: SqlClient, companyId: string, accYear: string): Promise<string | null> {
  const year = await loadFiscalYear(client, companyId, accYear);
  if (year) {
    return booksBeginOfYear(year);
  }
  const m = /^(\d{4})-\d{4}$/.exec(accYear.trim());
  return m ? `${m[1]}-04-01` : null;
}

/**
 * Decision 63 (TD-39): "the current year" is the year whose range holds `onDate` (the
 * business day), with `fy_is_current` only as the fallback when no year holds it. Start New
 * Year never moves `fy_is_current` (decision 38), so from 01/04 the flag still names the old
 * year while the new one holds today. Null when neither exists.
 */
export async function yearHoldingDate(
  client: SqlClient,
  companyId: string,
  onDate: string,
): Promise<FiscalYearFacts | null> {
  const rows = await client.$queryRaw<FiscalYearRow[]>`
    SELECT fy_id, fy_year_name,
           to_char(fy_begin_date, 'YYYY-MM-DD')       AS fy_begin_date,
           to_char(fy_end_date, 'YYYY-MM-DD')         AS fy_end_date,
           to_char(fy_books_begin_date, 'YYYY-MM-DD') AS fy_books_begin_date,
           fy_status, fy_is_current
      FROM public.fiscal_years
     WHERE comp_id = ${companyId}::uuid
       AND is_deleted = false
       AND ((${onDate}::date BETWEEN fy_begin_date AND fy_end_date) OR fy_is_current = true)
     ORDER BY (${onDate}::date BETWEEN fy_begin_date AND fy_end_date) DESC, fy_begin_date DESC
     LIMIT 1`;
  return rows[0] ? toFacts(rows[0]) : null;
}

/** `yearHoldingDate` on this company / branch's business day. */
export async function yearHoldingToday(
  client: SqlClient,
  scope: { companyId: string; branchId?: string | null },
): Promise<FiscalYearFacts | null> {
  return yearHoldingDate(client, scope.companyId, await businessTodayFor(client, scope));
}

// ─── date text ────────────────────────────────────────────────────────────────

/** 'YYYY-MM-DD' ± days, on the calendar (no zone involved). */
export function addDaysIso(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** 'YYYY-MM-DD' → 'dd/MM/yyyy' (the house date text, §4.0); anything else as given. */
export function ddmmyyyy(iso: string | null | undefined): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso ?? '');
  return m ? `${m[3]}/${m[2]}/${m[1]}` : (iso ?? '');
}

/** An instant as the shop's clock reads it: 'dd/MM/yyyy hh:mm AM' (Asia/Kolkata, §4.0). */
export function istClockSlash(instant: Date | string | number): string {
  const date = instant instanceof Date ? instant : new Date(instant);
  if (Number.isNaN(date.getTime())) {
    return String(instant);
  }
  const ist = new Date(date.getTime() + IST_OFFSET_MS);
  const hour = ist.getUTCHours();
  const h12 = String(hour % 12 || 12).padStart(2, '0');
  const pad = (n: number) => String(n).padStart(2, '0');
  return (
    `${pad(ist.getUTCDate())}/${pad(ist.getUTCMonth() + 1)}/${ist.getUTCFullYear()} ` +
    `${h12}:${pad(ist.getUTCMinutes())} ${hour < 12 ? 'AM' : 'PM'}`
  );
}

/** Asia/Kolkata is UTC+05:30 all year (no daylight saving). */
const IST_OFFSET_MS = 330 * 60_000;

/** An instant as ISO text on the shop's clock: '2026-12-04T15:30:12.345+05:30' (§4.3 serverTime). */
export function istIso(instant: Date | string | number): string {
  const date = instant instanceof Date ? instant : new Date(instant);
  if (Number.isNaN(date.getTime())) {
    return String(instant);
  }
  return new Date(date.getTime() + IST_OFFSET_MS).toISOString().replace('Z', '+05:30');
}
