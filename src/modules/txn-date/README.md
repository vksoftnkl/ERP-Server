# txn-date — the transaction date rule (P0)

Plan of record: `Shared/Prathap/admin/txn-date-rule/plan-txn-date-rule-2026-12-03.md` rev 2.1,
§4.1 / §4.3 / §4.4 (TD-01 … TD-03, decisions 10, 14, 42, 63).

## Files

| File | What |
|---|---|
| `business-day.ts` | Pure helpers (no DI): `businessTodayFor`, `businessDayAtFor`, `readDayCutoff`, `readBooksLockDate`, `loadFiscalYear`, `yearHoldingDate` / `yearHoldingToday`, `addDaysIso`, `ddmmyyyy`, `istClockSlash`, `istIso`. |
| `txn-date.service.ts` | `TxnDateService`: `businessToday`, `window`, `checkDocDate`, `assertDocDate`, `checkPartyDate`, `checkPlanDate`, `checkBankEventDate`. |
| `txn-date.types.ts` / `txn-date.errors.ts` | `DocDateCheck`, `TxnDateRefusal`, `TxnDateWindow`; the codes and `throwTxnDate` (422). |
| `txn-date.controller.ts`, `dto/date-window.dto.ts` | `GET /api/v1/txn/date-window?accYear=`. |

## Today

`businessToday = to_char((now() AT TIME ZONE 'Asia/Kolkata') - till.day_cutoff, 'YYYY-MM-DD')`,
worked out in the database (`till-dates.ts businessDateNow`). The zone is named in the
expression, so a UTC session (RDS) gives the same day. `till.day_cutoff` is read at BRANCH scope
through `fn_app_settings_effective` (no branch = the company's, else the global 04:00).
`SalesCallContext.businessToday` carries it for every sales verb.

## The year

`yearHoldingDate(client, companyId, date)`: the year whose range holds the date, else the
`fy_is_current` row. Start New Year never moves `fy_is_current` (decision 38). Readers:
print-log, sticker jobs, Company master (`currentYear`), `GET /master-lookups/fiscal-years/by-company`.

## The one books lock

`companys.comp_books_lock_date` (decision 14). `fiscal_years.fy_lock_date` is no longer read
(receipt / opening-balance guards, voucher register / cancel, sale-return closed years).

## The guard (P0: wired into NO form; P2 wires it form by form)

Wired so far: **P2-1 Purchase Note / GRN** (menu 196) — `purchase/grn/purchase-grn-dates.ts` (save NEW / AMEND,
validate collects, post of a stored draft NEW, cancel CANCEL; challan / e-way bill / LR / mfg ≤ doc date via
`checkPartyDate`; receivedAt is composed by business day — the moment whose business day, IST minus till.day_cutoff, is docDate at the sent time of day, never after now; owner decision 04-12 b in `checkPartyDate`: on a document dated the business day a party date may be the IST calendar day now, read with `partyDateDays`). Route inventory:
`Shared/Prathap/admin/txn-date-rule/p2-1-grn-route-inventory.md`.

`assertDocDate(client, { companyId, branchId, accYear, docDate, field, userId, kind?, mode?,
storedDate?, docTime?, einv? })` throws 422 with every refusal and returns the warnings.

| # | Rule | Code |
|---|---|---|
| 1 | server clock behind the mark (BLOCK; WARN = warning) | `TXN_CLOCK_BEHIND_LAST_ENTRY` |
| 2 | no year row (stops) | `TXN_YEAR_NOT_SET_UP` |
| 3 | year not OPEN | `VCH_YEAR_CLOSED` |
| 4 | outside the year / before the books begin | `TXN_DATE_OUTSIDE_YEAR` (rule=BOOKS_BEGIN) |
| 5 | after the business day | `TXN_DATE_FUTURE` |
| 6 | on or before the books lock | `TXN_DATE_BOOKS_LOCKED` |
| 7 | before today without the "Change date" tick | `TXN_DATE_NO_RIGHT` |
| 8 | before today − `usr_back_date_days` | `TXN_DATE_BEYOND_USER_DAYS` |
| 9 | TILL / MOBILE on a CLOSED till day | `SALES_DAY_CLOSED` |
| 10 | B2B e-invoice older than EINV_REPORT_DAYS (GT_10CR) | `SALES_EINV_DATE_TOO_OLD` |

Kinds: OTHER / TILL 1–9 (+10); SETUP 1–7; MOBILE 1–6, 9, 10 + `system.mobile_doc_max_days`
(default 7; `TXN_MOBILE_DATE_TOO_OLD`) on the business day of its own time. AMEND with the same
date and CANCEL: 1, 2, 3, 6 (rule=CHANGE), 9 on the stored date. AMEND with a new date: the tick
(`TXN_DATE_NO_RIGHT` rule=CHANGE), 6 and 9 on the stored date (rule=CHANGE), then the full NEW
list on the new date under the stored year (rule 7's plain `TXN_DATE_NO_RIGHT` is left out once
rule=CHANGE is there: one NO_RIGHT per amend). `TXN_MOBILE_DATE_TOO_OLD` and
`SALES_EINV_DATE_TOO_OLD` get their catalogue rows with P2-4.

## GET /txn/date-window

Logged in, no menu right; company / branch from the token or the checked X-Company-Id /
X-Branch-Id. `data`: `serverTime, businessToday, dayCutoff, accYear, yearBegin, yearEnd,
booksBegin, yearStatus, booksLockDate, canChangeDate, backDateDays, minDate, maxDate, minReason,
maxReason, clock { check, limitMinutes }`. maxDate = min(today, year end); minDate = max(books
begin, lock + 1, [no tick → today], [tick + N → today − N]); both null when the year is not OPEN
or nothing fits. Never cached.
