"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.businessDateAtFromCutoff = exports.businessDateNowFromCutoff = exports.DEFAULT_DAY_CUTOFF = exports.DAY_CUTOFF_KEY = void 0;
exports.normalizeCutoff = normalizeCutoff;
exports.readDayCutoff = readDayCutoff;
exports.businessTodayFor = businessTodayFor;
exports.istCalendarToday = istCalendarToday;
exports.businessDayAtFor = businessDayAtFor;
exports.readBooksLockDate = readBooksLockDate;
exports.loadFiscalYear = loadFiscalYear;
exports.booksBeginOfYear = booksBeginOfYear;
exports.booksBeginOf = booksBeginOf;
exports.yearHoldingDate = yearHoldingDate;
exports.yearHoldingToday = yearHoldingToday;
exports.addDaysIso = addDaysIso;
exports.ddmmyyyy = ddmmyyyy;
exports.istClockSlash = istClockSlash;
exports.istIso = istIso;
const till_dates_1 = require("../till/till-dates");
exports.DAY_CUTOFF_KEY = 'till.day_cutoff';
exports.DEFAULT_DAY_CUTOFF = '04:00';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const uuidOrNull = (v) => (v && UUID.test(v) ? v : null);
function normalizeCutoff(value) {
    const match = /^(\d{1,2}):(\d{2})$/.exec(value?.trim() ?? '');
    if (!match) {
        return exports.DEFAULT_DAY_CUTOFF;
    }
    const hours = Number(match[1]);
    const minutes = Number(match[2]);
    if (hours > 23 || minutes > 59) {
        return exports.DEFAULT_DAY_CUTOFF;
    }
    return `${String(hours).padStart(2, '0')}:${match[2]}`;
}
exports.businessDateNowFromCutoff = till_dates_1.businessDateNow;
exports.businessDateAtFromCutoff = till_dates_1.businessDateAt;
async function readDayCutoff(client, scope) {
    const rows = await client.$queryRaw `
    SELECT out_effective_value AS v
      FROM public.fn_app_settings_effective(
        ${uuidOrNull(scope.companyId)}::uuid,
        ${uuidOrNull(scope.branchId ?? null)}::uuid,
        NULL::uuid,
        NULL::uuid)
     WHERE out_asd_key = ${exports.DAY_CUTOFF_KEY}`;
    return normalizeCutoff(rows[0]?.v ?? null);
}
async function businessTodayFor(client, scope) {
    return (0, till_dates_1.businessDateNow)(client, await readDayCutoff(client, scope));
}
async function istCalendarToday(client) {
    const [row] = await client.$queryRaw `
    SELECT to_char(now() AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD') AS d`;
    return row.d;
}
async function businessDayAtFor(client, at, scope) {
    return (0, till_dates_1.businessDateAt)(client, at, await readDayCutoff(client, scope));
}
async function readBooksLockDate(client, companyId) {
    const rows = await client.$queryRaw `
    SELECT to_char(comp_books_lock_date, 'YYYY-MM-DD') AS lock
      FROM public.companys WHERE comp_id = ${companyId}::uuid`;
    return rows[0]?.lock ?? null;
}
function toFacts(row) {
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
async function loadFiscalYear(client, companyId, accYear) {
    const rows = await client.$queryRaw `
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
function booksBeginOfYear(year) {
    return year.fyBooksBeginDate && year.fyBooksBeginDate > year.fyBeginDate ? year.fyBooksBeginDate : year.fyBeginDate;
}
async function booksBeginOf(client, companyId, accYear) {
    const year = await loadFiscalYear(client, companyId, accYear);
    if (year) {
        return booksBeginOfYear(year);
    }
    const m = /^(\d{4})-\d{4}$/.exec(accYear.trim());
    return m ? `${m[1]}-04-01` : null;
}
async function yearHoldingDate(client, companyId, onDate) {
    const rows = await client.$queryRaw `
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
async function yearHoldingToday(client, scope) {
    return yearHoldingDate(client, scope.companyId, await businessTodayFor(client, scope));
}
function addDaysIso(iso, days) {
    const d = new Date(`${iso}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + days);
    return d.toISOString().slice(0, 10);
}
function ddmmyyyy(iso) {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso ?? '');
    return m ? `${m[3]}/${m[2]}/${m[1]}` : (iso ?? '');
}
function istClockSlash(instant) {
    const date = instant instanceof Date ? instant : new Date(instant);
    if (Number.isNaN(date.getTime())) {
        return String(instant);
    }
    const ist = new Date(date.getTime() + IST_OFFSET_MS);
    const hour = ist.getUTCHours();
    const h12 = String(hour % 12 || 12).padStart(2, '0');
    const pad = (n) => String(n).padStart(2, '0');
    return (`${pad(ist.getUTCDate())}/${pad(ist.getUTCMonth() + 1)}/${ist.getUTCFullYear()} ` +
        `${h12}:${pad(ist.getUTCMinutes())} ${hour < 12 ? 'AM' : 'PM'}`);
}
const IST_OFFSET_MS = 330 * 60_000;
function istIso(instant) {
    const date = instant instanceof Date ? instant : new Date(instant);
    if (Number.isNaN(date.getTime())) {
        return String(instant);
    }
    return new Date(date.getTime() + IST_OFFSET_MS).toISOString().replace('Z', '+05:30');
}
//# sourceMappingURL=business-day.js.map