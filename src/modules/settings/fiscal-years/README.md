# fiscal-years — Start New Year (txn date rule P0, menu 312)

Plan: `Shared/Prathap/admin/txn-date-rule/plan-txn-date-rule-2026-12-03.md` rev 2.1 §4.3
(TD-12, decisions 6, 20, 30, 38, 72).

## POST /api/v1/fiscal-years/start-next  `{ companyId }` → 201

`data`: `{ fyId, fyYearName, fyBeginDate, fyEndDate, fyStatus, previousYear }`.

0. A LIVE-role server: 409 `FY_START_ON_LIVE` before any read.
1. `um_can_create` on menu 312 "Start New Year" (its own right): 403 `FY_START_RIGHT`.
2. The company must be the one the login works in: 403 `AUTH_COMPANY_NOT_ALLOWED`.
3. One transaction: the company's year rows locked; the new year begins the day after the
   latest `fy_end_date`; 422 `FY_START_TOO_EARLY` (params accYear, beginDate) before that
   business day; the name re-checked after the lock; inserted OPEN, `fy_books_begin_date` = its
   first day, `fy_prev_fy_id` = the latest, `fy_id` = UUID v5 of `<compId>:<YYYY-YYYY>` in the
   fixed `FY_ID_NAMESPACE` (`fy-id.ts`). `fy_is_current` is never moved (the new row is
   written false). A soft-deleted row with that same v5 `fy_id` (the primary key is not partial,
   so the insert would clash) is revived in the same transaction instead: undeleted and reset as
   the insert writes a year (dates, OPEN, books begin, `fy_prev_fy_id`, `fy_is_current` false, the
   lock / close / carry-forward stamps cleared), `updated_by` = the starter, remark
   "Start New Year (revived a deleted row)". `tally_*` and `created_*` are kept.
4. AFTER the commit, `ensure_acc_year_partitions(name)` in its own statement (~78
   `CREATE TABLE … PARTITION OF` on busy parents must not run under the 5 s transaction timeout
   while holding the year lock). Idempotent; a failure is a logged warning and the 201 still goes
   out. Pressing Start New Year again takes step 5, which runs it again.
5. The year already there (after the lock, or a unique clash on insert): rolled back, the
   partitions ensured in their own statement, then 409 `FY_NEXT_EXISTS` (params accYear).
6. A company with no year at all: 422 `TXN_YEAR_NOT_SET_UP`, params accYear = the April–March
   year holding the business day (never an empty name).
