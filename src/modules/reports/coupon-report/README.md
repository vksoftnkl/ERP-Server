# Coupon Report (menu 331)

`/reports/coupon-report`: `GET seasons`, `POST summary`, `POST detail`. Read-only. Every figure is defined in section 6.2 of
`Shared/Prathap/sales/coupons/build-plan-steps-4-6-10-2026-12-26.md`; the keys are in `step6-server-keys-2026-12-26.md` there.

- `coupon-report.sql.ts` reads, `coupon-report.build.ts` adds up (no database), the service checks right, dates and branch.
- **Two coupons on one bill:** sales and cost are divided by `lct_amount`, as a difference of running totals.
- **Discount of a free item coupon is 0:** `lct_amount` holds the selling value of the goods there. Their cost is `gifts`.
- **A branch's printing and message cost** is its line of the whole company, so a filtered report and "By branch" agree.
- **Accounting years:** the use rows by the period; the bill and its lines by the year on the use row; returns and
  take-backs from the bill's year upwards; "came before" reads every year on purpose.
- The bill and its lines are read per bill (LATERAL). Joined as whole sets a year took 39 s instead of 0.6 s: the planner
  knows nothing about the size of a CTE.
- **A line sold without stock cost** (`sbi_cogs_amt` 0, not a service) costs the cost price without GST on the bill line x
  `sbi_bill_qty`, the quantity posting uses. The bill says so in `costFrom` (owner, 26-12).
  - Its return gives the same back whatever `sri_cogs_amt` says: (return + free quantity), turned into the bill line's
    unit by the two factors (0 = the unit's own factor). Goods destroyed at the shop give nothing back.
  - Billed from a delivery challan, it costs the challan line's stock cost (`sdi_cost_price`) and is not marked.
- **Quick, Birthday and Wedding rows** hold only what NexERP made (`lcb_is_transferable` false), as the grid coupon_list.
- One LEFT JOIN: a return line need not name its bill line.

Specs: `npx jest coupon-report`. The SQL itself is proved by `coupon-report.db.spec.ts`, which writes a ZT company in one
transaction and rolls it back: `COUPON_REPORT_DB=1 npx jest coupon-report.db`.
