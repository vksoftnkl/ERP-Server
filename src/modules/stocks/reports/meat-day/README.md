# Meat Day Report — `stock/reports/meat-day`

Menu 327 (`MEAT_DAY_MENU_ID`), Reports › Stock Reports. One line per business day and shift: one live bird in numbers, the
meat made from it in kg. Read-only: no table, nothing stored, nothing cached. Plan:
`Prathap/inventory/meat-shop/plan-meat-shop-step8-one-report-2026-12-26.md`; JSON keys: `step8-server/` beside it.

| Route (GET, `/api/v1`) | Query | Rights on 327 |
|---|---|---|
| `/options` | companyId, branchId | View |
| `/` | + from, to, birdItemId? | View |
| `/line` | companyId, branchId, birdItemId?, date, shift | View |
| `/export` | as `/` | View + Export |
| print `reports.meat_day.head` / `.rows` | from_date, to_date, branch_id, bird_item_id | View + Print |

Refusals (422), in this order: `MEAT_DAY_RANGE_REVERSED`, `_RANGE_TOO_LONG` (over 92 days), `_BRANCH_NOT_IN_COMPANY`, `_NO_BIRD`.

## How a line is made (`meat-day.rules.ts`)
- **From count to count.** Every holding (item, lot, godown; SALEABLE) runs by itself: had = the last counted, else the last
  "should be". It ends at its own last count of the shift; not counted: at the last count of its godown, else of the branch,
  else at the set time (`meatshop.shift2_start`, `till.day_cutoff`). The line is the sum.
- **Time** is the count's own view (`stock-voucher/count-at-time.ts`, `replacedVersionSql`): a cancelled paper nets to zero at
  its first time, an amended one counts from its first version. A movement at exactly the count's time is before it.
- **A sheet dated on another day than the one it was taken on** (24-12 on the sheet, saved 26-12 9 AM) put the stock right at its
  time, so it counts in the shift it was TAKEN in: one of the counts of 26-12 shift 1. On its own date nothing is counted by it.
  `/line` names it in `otherDayCounts` on both days. A shift on such a sheet is not used.
- **The meats** are the recipe's of today and every item the branch has made from this bird (posted Make conversions): a recipe
  changed since does not take a meat out of old lines.
- **Basis: the books.** A bill takes its goods off when it is made. Goods billed but still on the shelf are therefore off
  "should be", and `svi_counted_qty` (= shelf − undelivered) has them off "counted". Birds counted: the same.
- **Short = should be − counted, worked out here**, not what the count posted: a late cleaning corrects its shift. The
  PHYSICAL_* rows are left out altogether.
- **Left out of a count** (a godown, an item): its should be stands inside "counted", no short comes from it, `partCounted`.
- **Birds** come from the paper: a receipt's received count (the birds that arrived alive; the dead ones stand beside them and
  are not taken off again), a cleaning's, a write-off's. A paper without a number: kg ÷ kg a bird of the last receipt, rounded per
  paper, at least one for a paper that sells or sends birds. Never counted before: had = every paper so far.
- **A second live item** (BROILER CUTTING, step 8b) is found by the Made from or by a posted Shop inward of the branch
  (`birdPairsSql`). It is no bird of its own to pick: its birds are in the first bird's lines. An inward is `toCutting`, not `other`
  and not `cleaned`; had, should be and short do not change by it. `/line` gives `places` (store and cutting apart) and `scale`.
  A Shop outward (birds back to the store) takes away from `toCutting`; `places[].back` and `scale.back` show it apart.
  A shop with one live item gets not one key more. Store and cutting counted at different times with an inward between them: it
  stands in two shifts, and the difference is in `other` of both, so each line still adds up.
- **Test average** (step 8b): `/line` gives `test`, the business day's tests beside its other cleanings, on both lines of the day.
  Absent without a test. The tests are in every figure of the line. `totals.testKgPer100` is all tests of the period, added by kg.
- **Rupees** = short kg × the average cost the count was posted at (without tax), birds and meat. The total adds the unrounded values.

## SQL (`meat-day.sql.ts`)
A fixed number of statements for any period. `movementsSql` is the heavy one. A paper is placed by its time, and its date is no safe
bound for that (a back-dated paper has a date far before its time), so it looks into every date the lot has papers of
(`ix_sml_lot`: lot, date, time) and reads only the period's own rows. A godown that is never counted is read from its first paper.

Measured on a private PostgreSQL 18 with the dev server's settings: one branch, 984,098 ledger rows of 6 items in one year (about
2,700 a day), 474,835 vouchers, 9,010 of them replaced versions, 11,192 rows back-dated 1 to 60 days, two counts a day. EXPLAIN
ANALYZE of `movementsSql`, and the whole Show (warm). "Before" = the first version, which read the lots' whole ledger.

| Period | EXPLAIN before | EXPLAIN after | Show before | Show after |
|---|---|---|---|---|
| Today | 761 ms | 54 ms | 0.61 s | 0.10 s |
| One day, six months ago | 1,933 ms | 64 ms | 1.63 s | 0.10 s |
| 92 days up to today | 2,606 ms | 2,677 ms | 2.35 s | 2.45 s |
| 92 days, April to July | 3,693 ms | 2,710 ms | 3.29 s | 2.48 s |

92 days read some 250,000 ledger rows: that is the time, not the search. A trial index on the replaced vouchers gained 4 %: none
needed. One of the 6 items never counted: Today 2.3 s, as before the change.
