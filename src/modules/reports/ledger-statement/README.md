# Ledger Statement — `reports/ledger-statement`

A read-only report over the `acc_vouchers` legs of ONE ledger for ONE period,
starting from that year's `acc_opening_balance`. It writes nothing. Built from
the plan of 2026-09-25 (Prathap/report); its decisions L1–L7 are taken as that
plan recommends, except where noted below.

## Routes — all `GET /api/v1/reports/ledger-statement/…`

| Route | Serves |
| --- | --- |
| `ledgers` | the picker: `companyId`, `search?`, `groupId?`, `limit?` (30, max 100) |
| `header` | LEDGER DETAIL + PERIOD SUMMARY (the three top panels) |
| `vouchers` | the grid — one row per voucher, running balance, paged (`page`, `pageSize` ≤ 1000) |
| `voucher-legs` | every leg of one voucher (Alt+F1 / ▾) |
| `daily` | one row per date with movement |
| `monthly` | every month of the fiscal year (the MONTH-WISE panel, and menu 144) |
| `export` | header + every row, unpaged, capped at 20,000 (422 `RANGE_TOO_LARGE`) |

Common keys: `companyId`, `accYear`, `branchId?` (absent = All), `ledgerId`,
`fromDate` / `toDate` (YYYY-MM-DD, inside the year). `/vouchers` and `/export`
also take `includeCancelled` (default true), `withBillRefs` (default true) and
`withLegs` (default false — L4's inline flag). Amounts are strings with two
decimals; sides are `DR` / `CR`, never a minus sign.

The module shares no URL, DTO or payload with any other module (plan §2), and
calls none of the `accounts.fn_*reconcile*` functions — the SQL is in
[ledger-statement.service.ts](ledger-statement.service.ts), and the balance
fragments (counted legs, opening set) in
[../common/voucher-books.sql.ts](../common/voucher-books.sql.ts), which the
Account Day Summary reads too.

## The one definition of a balance (§4)

    balance(asOf) = opening set ('D' +, 'C' −)
                  + Σ av_signed_amount of live legs dated ≤ asOf
                    whose header is POSTED or CANCELLED

- **CANCELLED counts.** A cancel keeps the original's legs and posts a POSTED
  mirror with the opposite ones; the pair nets to zero. DRAFT / APPROVED never.
- **Company-scoped** always. A shared ledger (`led_company_id IS NULL`) shows only
  this company's movement.
- **Branch:** one branch = its own opening set and legs; All = every opening set
  (company-level + every branch's) and every leg (L2). A branch view of a ledger
  opened only at company level opens at 0 with `openingNote: COMPANY_LEVEL_ONLY`.
- Year begin = `fy_begin_date`, or `fy_books_begin_date` when later. A range
  never crosses a year end (L5, `RANGE_OUTSIDE_YEAR`).

## Rows (§6–§8)

- Ordered by date, `avh_voucher_slno`, voucher id. `debit` / `credit` are this
  ledger's GROSS DR / CR legs in the voucher (L3); the balance moves by the net.
- The running balance is a window over the whole filtered range, so
  `broughtForward` / `carriedForward` are exact on any page.
- `rowKind`: `CANCELLED` (the header is), `REVERSAL` (a POSTED header another
  header names in `avh_reversal_voucher_id` — index `ix_avh_reversal`, L7),
  `NORMAL`. `includeCancelled=false` hides a pair only when both halves are in the
  range; a lone half stays, flagged `pairOutsideRange`.
- Particulars: this ledger's legs all naming one `av_opp_ledger_id` → it; else
  exactly one ledger on the opposite side → it; else `asPerDetails: true`.
- Bill refs: bills the voucher settles for this party (net of retracted rows),
  and the bill it raises with its due date (`"bil00242 due 08-11"`).

## Access

View on menu **258 "Ledger Statement"** (under 137, seeded by
`prisma/seed/Menu_Master.sql`) **or 144 "Ledger Monthly Summary"** (L1: the same
screen on the Monthly tab). Anything else is 403 `NO_MENU_RIGHT` on all seven
routes, the picker included. Grant through the user-rights screen — remember a
`menus[]` save there is a FULL replace.

## Differences from the plan

- **L6 / `creditLimit`:** the plan found no credit-limit column. `sales.customers`
  has `cus_credit_amt_limit`, so a customer ledger returns it; any other ledger
  returns null.
- `groupId` is a uuid (`acc_group_master.acc_group_id`), not the integer in the
  plan's example.
- `/monthly` also returns `closing` (the year's closing) beside `opening`.
- Response models are TypeScript types only; Swagger describes each route in
  prose.

## Defects fixed alongside (§3)

- `accounts.fn_ledger_book_balance` read every `'D'` opening as a credit
  (`op_dr_cr` is one letter) — migration `20260925130000`. This was notes 47's D2.
- Opening-balance `closingByLedger` and carry-forward's P&L now count CANCELLED
  headers as well as POSTED, so the year-end closing and the carried opening
  agree with this report.

## Redesign keys (2026-12-15)

Plan `Shared/Prathap/accounts/ledger-statement/plan-ledger-statement-2026-12-15.md`
§5 (LS-02 … LS-10). Every key is **additive**: the keys above keep their names
and meaning, so the print datasets and the old Qt screen read the same answer.

| Route | New query keys | New answer keys |
| --- | --- | --- |
| `ledgers` | `withBalance` (default false), `accYear` (needed with `withBalance`, else 400 `YEAR_UNKNOWN`); `search` also matches `cus_code` | per item `code`, `area` (customers only), `mobile`; `balance` only with `withBalance` |
| `header` | — | `ledger.code / area / groupParentName / whatsappNo / waLang / waOff`; `closingPctOfLimit`; `bills` (null unless bill by bill); `typesInPeriod` |
| `vouchers`, `export` | `voucherTypeIds` (`"3,12,24"`) | `hiddenRows`, `shownTotals {debit, credit}`; per row `mainLedger`, `moreLedgers`, `open`, `filterTypeId` (2026-12-16) |
| `voucher-legs` | — | `head`, `items`, `bill`, `settles`; `ratesHidden`, `ratesHiddenReason` (2026-12-16) |
| `monthly` | `fromDate` + `toDate` (both or neither), `voucherTypeIds` | — (months clipped to the range) |

- **Type filter (decision 7):** the running balance is taken over every row,
  then the rows of other types are dropped, so a shown row keeps the ledger's
  true balance. `hiddenRows` = rows before the filter − rows after it.
  An id not in `accounts.acc_voucher_types` → 422 `VOUCHER_TYPE_UNKNOWN`
  (field `voucherTypeIds`, catalogue row in `prisma/seed/Error_Messages.json`).
  Day-wise ignores it (N3).
- **A cancelled pair filters together (2026-12-16, owner, review SF-1 option a):**
  a REVERSAL row is filtered, counted (`hiddenRows`, `shownTotals`, `/monthly`
  debit / credit) and grouped (`typesInPeriod`) under the type of the voucher it
  reverses (`ftype_id` in the kind CTEs; per row `filterTypeId`). `voucherTypeId`
  stays the row's own type (23 Reversal, or 12 / 33 for receipt / payment
  mirrors). Reversal is no `typesInPeriod` entry of its own (every type-23
  voucher on dev mirrors an original). With no filter nothing changes.
- **`mainLedger`:** the other ledger with the largest total on the side
  opposite this ledger's net in the voucher (ties: lowest `av_row_no`; a net of
  zero looks at both sides); `moreLedgers` = other ledgers − 1, never below 0.
- **`open`:** the row's voucher, or for a REVERSAL row the voucher it reverses.
  `baseTypeCode / baseMenuId / baseInRegister` come from the root of the type's
  `vchr_parent_id` chain (ZT-Retail → `Bil`).
- **`bills` (PENDING BILLS tile):** Party Outstanding's `billsWith` (imported
  read-only from `../party-outstanding/party-outstanding.sql`), as on `toDate`,
  one party, the statement's branch scope, on-account in, PDC not deducted,
  aged by due date with the default edges. Side: customer RECEIVABLE, supplier
  PAYABLE, both → the closing's side, neither → Assets / Expenses RECEIVABLE,
  Liabilities / Income PAYABLE. `differenceFromClosing` = the closing signed to
  the owed side − `pendingAmount` (signed text).
- **`closingPctOfLimit`:** closing ÷ credit limit × 100, half up, no decimals;
  null without a limit above 0 or when the closing is a credit.
- **`waLang`:** `led_wa_lang`, else the company's `whatsapp.default_language`,
  else `en` (Price List's rule). `whatsappNo` = `led_whatsapp_no`, else `led_phone1`.
- **`/voucher-legs` items** are read in
  [ledger-statement.items.sql.ts](ledger-statement.items.sql.ts) (no sales or
  purchase file changes): sale bill (`ix_sbi_bill`), sale return, delivery
  challan, DC return, purchase bill, purchase return; `[]` for anything else.
- **Purchase item rates (2026-12-16, owner):** for a purchase-side document
  (`PURCHASE_SIDE_DOC_TYPES`: PURCHASE_BILL, PURCHASE_RETURN, GRN) each item's
  `rate` and `amount` are null unless the caller has View on menu 24 (Purchase
  Entry), read with the house `loadRights` (no SUPER ADMIN bypass). The answer
  carries `ratesHidden` (bool) and `ratesHiddenReason` (`NO_PURCHASE_VIEW` |
  null). Item name, qty, unit and every leg amount stay. Sales documents unchanged.
- **Net of retracted rows** (`bill.settledBy`, `settles`): a reversal row
  (`abj_reversal_of_id`) is summed with the row it retracts, whichever voucher
  carries it, so a cancelled or amended receipt drops out. A NOTE / ADVANCE
  adjustment with no voucher is credited to the voucher of the bill it was set
  against (the return, the advance). `settles` leaves out the voucher's own
  bill (a counter tender is an ALLOCATION of the bill's own voucher; `bill.settledBy`
  shows it).
