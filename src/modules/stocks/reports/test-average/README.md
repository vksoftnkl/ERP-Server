# Test Average — `stock/reports/test-average`

Menu 334 (`TEST_AVERAGE_MENU_ID`), Reports › Stock Reports. One line per business day and bird that had a test average (entered on
the phone), beside the other cleanings of that day. Read-only: no table, nothing stored, nothing cached. Plan and JSON keys:
`Prathap/inventory/meat-shop/test-average-report-2026-12-28/`.

| Route (GET, `/api/v1`) | Query | Rights on 334 |
|---|---|---|
| `/options` | companyId, branchId | View |
| `/` | + from, to, birdItemId? | View |
| `/export` | as `/` | View + Export |
| print `reports.test_average.head` / `.rows` | from_date, to_date, branch_id, bird_item_id | View + Print |

Refusals (422), in this order: `TEST_AVERAGE_RANGE_REVERSED`, `_RANGE_TOO_LONG` (over 92 days), `_BRANCH_NOT_IN_COMPANY`, `_NO_BIRD`.

- **The figures are the Meat Day Report's**: its `testsSql` and `testOf`. A line is `testOf` of one row, the total of all rows, so
  `totals.pct` is its `totals.testKgPer100` for the same bird and dates. Branch, bird family, range and snapshot: `meat-day/meat-day.scope.ts`.
- **`items[]`** (`testItemsSql`) are the same papers one by one, by the same `testDaysOf` conditions and in the same snapshot.
- **others…** = the posted cleanings of that day and bird that are no tests; `othersPct` and `diffPct` null = there were none.
- **`days`** stops at the branch's business day: a period up to the month's end says "6 of 28 days", not "of 31".
