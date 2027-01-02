# Bill

CRUD API for **sale bills** — the tax invoice a company raises against a customer,
composed of a bill **header** and its nested **line items** (one row per BATCH
ALLOCATION, with rates, discounts, tax breakup and the stock it was picked from).

- **Base route:** `bills` (API-versioned via `@Version(API_VERSION)`)
- **Swagger tag:** `Bills`
- **Auth:** Bearer `access-token` (required)
- **Primary table:** `sale_bill` (`sales` schema) — **partitioned by LIST (`sb_acc_year`)**,
  composite PK `(sbId, sbAccYear)`
- **Line-item table:** `sale_bill_item` (`sales` schema) — also partitioned by `sbiAccYear`,
  composite PK `(sbiId, sbiAccYear)`, composite FK `(sbiBillId, sbiAccYear) → (sbId, sbAccYear)`
- **Applied-charge table:** `txn_charge_detail` (`public` schema) — partitioned by `cdAccYear`,
  composite PK `(cdId, cdAccYear)`, addressed
  polymorphically by `(cdDocType = 'INVOICE', cdDocId = sbId)`; a bill IS the tax invoice, so it
  reuses the `INVOICE` discriminator rather than a `BILL` value `ck_cd_doc_type` does not allow.
  There is **no FK** to `sale_bill` because the table is shared by every module (sales, purchase,
  GRN, quotation). It is **owned by [../../master/charge-detail](../../master/charge-detail)** —
  this module hands that service the `charges[]` array and its own transaction rather than writing
  the table itself.
- **Tender table:** `acc_tender_detail` (`accounts` schema) — **partitioned by LIST
  (`td_acc_year`)**, composite PK `(tdId, tdAccYear)`, addressed polymorphically by
  `(tdSrcModule = 'SALES', tdSrcDocType = 'SALE_BILL', tdSrcDocId = sbId)`. Also has **no FK** to
  `sale_bill`, and is likewise **owned by
  [../../accountsModule/tenderDetail](../../accountsModule/tenderDetail)** — the money the customer
  handed over, captured on the draft bill and carried through to posting.

- **Status-trail table:** `txn_status_log` (`public` schema) — **partitioned by LIST
  (`tsl_acc_year`)**, composite PK `(tslId, tslAccYear)`, addressed polymorphically by
  `(tslSrcModule = 'SALES', tslSrcDocType = 'SALE_BILL', tslSrcDocId = sbId)`. Also has **no FK** to
  `sale_bill`, and is **append-only**: one row per status STEP, written through the shared
  [`appendTxnStatusLog`](../../../common/txn-status-log/txn-status-log.helper.ts) helper. See
  [Status trail](#status-trail-publictxn_status_log).

- **Source order:** `sale_order` / `sale_order_item` (`sales` schema) — a bill line converted from a
  sale order names the order LINE in `sbi_src_doc_type` / `sbi_src_doc_id` (`soi_id`) /
  `sbi_src_doc_year`, the header names the order it was raised against in `sb_src_doc_type` /
  `sb_src_doc_id` / `sb_src_doc_year`, and that order's fulfilment caches and status are re-derived
  from both. **Owned by [../sale-order](../sale-order)** — this module hands `SaleOrderService` the
  orders and lines it touched rather than writing those tables itself. See
  [Converting a sale order](#converting-a-sale-order).

This module is the sibling of [../quotation](../quotation) — same reconciliation shape for line
items and applied charges, same audit/soft-delete conventions — with two structural differences
called out below: the partitioned/composite-key tables, and how the document is numbered. A bill
additionally carries the **tendered amounts** a quotation has no use for: a quote is never paid.

## Files

| File                                                   | Purpose                                                                                                                               |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------- |
| [bill.module.ts](bill.module.ts)                       | Module wiring — imports `AuditLogModule` + `ChargeDetailModule` + `TenderDetailModule` + `SaleOrderModule`, **exports `BillService`** |
| [bill.controller.ts](bill.controller.ts)               | HTTP routes + Swagger docs                                                                                                            |
| [bill.service.ts](bill.service.ts)                     | Business logic, persistence, line-item reconciliation, audit logging                                                                  |
| [bill-exception.filter.ts](bill-exception.filter.ts)   | Registered via `@UseFilters`; a pass-through that re-throws the `HttpException` (error shaping is done in the service)                |
| [dto/save-bill.dto.ts](dto/save-bill.dto.ts)           | Create/update payload for the header + nested `items[]` / `charges[]` / `tenders[]`                                                   |
| [dto/save-bill-item.dto.ts](dto/save-bill-item.dto.ts) | A single bill line-item entry                                                                                                         |
| [dto/cancel-bill.dto.ts](dto/cancel-bill.dto.ts)       | `POST /delete` payload — the bill's four identifiers plus the required `remarks` / `username`                                         |
| [dto/bill-response.dto.ts](dto/bill-response.dto.ts)   | Swagger success/error response models                                                                                                 |

| [types/bill-api.types.ts](types/bill-api.types.ts) | Payload / response / error TypeScript contracts |

Charge and tender lines have **no DTO, payload type or writer of their own here** — `charges[]` is
the charge-detail module's [`SaveChargeDetailDto`](../../master/charge-detail/dto/save-charge-detail.dto.ts)
and `tenders[]` the tender-detail module's
[`SaveTenderDetailDto`](../../accountsModule/tenderDetail/dto/save-tender-detail.dto.ts); the rows
are written and read back by `ChargeDetailService` / `TenderDetailService`. See
[Nested applied charges](#nested-applied-charges) and
[Nested tendered amounts](#nested-tendered-amounts).

## Endpoints

| Method | Path      | Description                                                                                                       |
| ------ | --------- | ----------------------------------------------------------------------------------------------------------------- |
| `POST` | `/create` | Create **or** update a bill, chosen by `sbId` presence in the body.                                               |
| `GET`  | `/get`    | Fetch one active bill by `sbId` (query param), including its active line items, applied charges and tender lines. |
| `POST` | `/delete` | **Cancel the sale order the bill was raised against.** Despite the path, this deletes nothing.                    |

`GET /get` requires `sbCompanyId`, `sbBranchId` and `sbAccYear` as query parameters alongside
`sbId` — the row is looked up by all four together, so a bill can only be read from within its own
company/branch/year scope. `POST /delete` takes the same four in its **body**, plus `remarks` and
`username`.

### Create / update semantics

- **Omit `sbId` → create; include `sbId` → update** the existing bill.
- Each operation runs inside a single `$transaction` (header, all line items, applied charges,
  tender lines, and audit entries are all-or-nothing).
- On **update**, the header must still be active (`sbIsDeleted = false`) or a not-found error is
  raised. Because `sale_bill`'s primary key is the composite `(sbId, sbAccYear)`, the update
  targets that compound key (`sbId_sbAccYear`), resolved from the row `findFirst` already loaded.
- On **create**, `sbCustName` is normalized via `normalizeRequiredText` (trimmed and
  required-non-empty), `sbBillSlno` / `sbBillRefno` are allocated from the voucher sequence,
  `sbBillDate` defaults to _now_ when omitted, and `sbStatus` defaults to `'DRAFT'`.
- **Save and post in one call (notes 94 B / 106).** `post: true` — or `sbStatus: 'POSTED'`, the
  same instruction — runs the draft save, every guard `/bills/validate` runs and the whole of
  `/bills/post` in ONE transaction (`BillLifecycleService.saveAndPost`, which shares `postDraftInTx`
  with `/post`). A refusal rolls all of it back: no header, no lines, **no number consumed**,
  nothing in the list — and the answer is exactly `/post`'s (codes, line numbers, the WARN list,
  `overrides[]`), because it is the same guard run. Judged on the Post right (94 A). Any other
  `sbStatus` is ignored. `/post` stays, for a draft somebody saved on purpose. Why: every Save & Post
  used to be `/create` then `/post`, and when `/post` refused something `/validate` had not caught,
  the draft already existed and its number was gone (eleven of them on 2026-10-12 alone).
- Optional header fields are copied through only when present on the payload
  (`applyPresentFields` over the `BILL_OPTIONAL_FIELDS` list); absent fields are left as-is on
  update. The partition/scope keys (`sbCompanyId`, `sbBranchId`, `sbAccYear`, `sbPriceLevel`,
  `sbUserId`) and the server-assigned number (`sbBillSlno` / `sbBillRefno`) are **not** in that
  list — they are immutable after creation.

### Bill numbering

Exactly like [../quotation](../quotation), **`sbBillSlno` and `sbBillRefno` are server-assigned**:
`createBill` calls `allocateVoucherNumber` (`src/common/Sequence/voucher-sequence.helper.ts`)
inside the save transaction and writes back what it consumed. Whatever the client sends for either
field is ignored.

- The numbers come from the `accounts.acc_voucher_seq` counter for **voucher type 22** (`Bil` /
  Sales Bill, seeded by `prisma/seed/Acc_Voucher_Types_Sale_Bill.sql`). `lastNo` becomes
  `sbBillSlno`; its printable form — `prefix + zero-padded number + suffix`, e.g. `bil00001` —
  becomes `sbBillRefno`.
- Scope: `(vchrTypeId, companyId, branchId, accYear, deviceCode, periodKey)`. The bill passes no
  `deviceCode`, so all counters share the default `MAIN` series, and voucher type 22 resets
  `YEARLY`, so `periodKey` is the accounting year. `sbBillDate` is passed as the document date, so
  a back-dated bill draws from its own period's bucket rather than today's.
  (Since then: `billSeriesDeviceCode` in `bill-voucher-type.helper.ts` picks the counter. A POS bill
  of type 3 numbers per device only with `sales.pos_series_per_device` on, which R2 turned off by
  default; a type whose prefix / suffix prints `{DV}` keeps its per-device series whenever the
  bill names a device, base 3 or a child, so a type saved with `{DV}` before R2 C2 refused it
  still saves (R2 review m10).)
- The sequence row is created on first use, seeded from the voucher type's format;
  `prisma/seed/Acc_Voucher_Seq_Sale_Bill.sql` pre-creates it for a known company/branch/year.
  A row that has been deactivated (`seq_is_active = false` / `seq_is_deleted = true`) makes the
  save fail with a 400 rather than being silently revived.
- Concurrency: the helper takes a transaction-scoped advisory lock on the counter and increments
  with a relative `{ increment: 1 }`, so two simultaneous saves in the same scope cannot draw the
  same number. The document insert commits in the same transaction as the number it consumed.
- Since R2 (migration `20261218200000_sales_bill_r2_lines`) `sale_bill` has the partial unique index
  `ux_sb_bill_refno` on `(company, branch, accYear, billRefno)` for live, numbered bills (each partition
  carries a child index with a generated name). A clash on it answers **409 `SALE_BILL_BILL_NO_TAKEN`**
  (field `sbBillRefno`, `params.refno`) through `throwIfDuplicate` → `isBillNoClash` in
  `bill-duplicate.helper.ts`, which knows the clash by the reported columns, by the index name (the parent
  through `pg_inherits`, or the child-name pattern), and otherwise by re-reading the attempted number.
  The sequence's advisory lock is still what keeps numbers unique in normal use.
- **Create only.** `allocateVoucherNumber` is called from `createBill` and nowhere else, and both
  fields are excluded from `BILL_OPTIONAL_FIELDS`, so an **update never renumbers** a bill and
  never consumes a number from the sequence — a `sbBillSlno` / `sbBillRefno` sent on an update is
  dropped along with the rest of the non-whitelisted fields. The reference number is immutable
  once issued, exactly like the quotation module's `sqQuoteSlno` / `sqQuoteRefno`.
- Offline counters: `sbCounterId` still records which till raised the document, but it no longer
  owns the number series — a save now needs to reach the central sequence. A deployment that
  really raises bills offline should give each counter its own series by passing `deviceCode` into
  `allocateVoucherNumber`.

### Partitioning

`sale_bill` and `sale_bill_item` are declaratively partitioned by `LIST (accYear)` — the first
partitioned tables in this schema. Consequences that shape this module:

- Every primary key is composite (`sbId, sbAccYear` / `sbiId, sbiAccYear`) because Postgres
  requires the partition key in every unique index including the PK. Prisma's generated compound
  unique input names are `sbId_sbAccYear` and `sbiId_sbiAccYear` — `bill.service.ts` uses these
  wherever it calls `.update()` on a single row (`.updateMany()` calls filter by `sbId` alone and
  do not need the compound key).
  `sale_bill_item.sbiBillId` is likewise a **composite FK** — `(sbiBillId, sbiAccYear) →
(sbId, sbAccYear)` — so `sbiAccYear` must always match the parent bill's, and every line-item
  `.update()` needs the item's own `sbiId_sbiAccYear` key (the loaded row's `sbiAccYear`, not the
  bill's, though the two are always equal).
- The `CREATE TABLE ... PARTITION BY LIST` statement only declares the **parent shell**. Postgres
  rejects any insert until at least one child partition exists for that `sbAccYear` value (e.g.
  `sale_bill_2026_2027`). This module does not create partitions — migration
  `20260804112944_add_acc_year_partitions` is the bootstrap: it defines
  `public.ensure_acc_year_partitions('YYYY-YYYY')`, which idempotently creates the `sale_bill`,
  `sale_bill_item` and `acc_tender_detail` partitions for one accounting year, and runs it over
  every year in `public.fiscal_years`. **Opening a new fiscal year means calling that function
  again** — until then every save in the new year fails with
  `no partition of relation "sale_bill" found for row`.
- The DB originally defined CHECK constraints for the enum-shaped columns (`ck_sb_doc_type`,
  `ck_sb_bill_type`, `ck_sb_status`, `ck_sb_pay_status`, `ck_sb_return_status`, `ck_sbi_free_type`,
  `ck_sbi_split_no`, `ck_sbi_batch_split`). They were dropped from the migration SQL before it was
  ever applied (Prisma cannot express CHECK constraints, so they were never in `saleBill.prisma` /
  `saleBillItem.prisma` either) and are enforced in the application layer instead — see
  [Validation](#validation) below.

### Nested line items

Line items are managed through the `items[]` array on the create/update payload
(`syncItems` reconciliation) — identical semantics to the quotation module's `syncItems`, plus two
extra fields required for a new line:

- Item **with** `sbiId` → updates that existing line (it must belong to this bill, else a
  not-found error).
- Item **without** `sbiId` → inserts a new line; `sbiItemId`, `sbiItemUnitId`, `sbiGodownId` and
  `sbiStockId` are all required (`requireItemField`, a **400** naming the missing field) — a bill
  line allocates real stock, so it must say which godown and which batch/stock row the quantity
  came from. (This module does not
  itself move stock or validate availability; it trusts the client, exactly as `sqiAvailableStock`
  is informational-only on a quotation. Actual stock deduction is a separate concern.)
- An existing active line **absent** from the array → **soft deleted** (`sbiIsDeleted = true`).
- Omitting the `items` property entirely (`undefined`) leaves the current lines **untouched**.
- **Write order**: exactly the quotation module's dance — replaced lines are soft deleted first
  (freeing their line numbers for reuse), then surviving lines the payload **reorders** are parked
  above every requested number in one `updateMany` before being renumbered down, so a 1↔2 swap
  never passes through a state where both rows want the same number. `sale_bill_item` has no DB
  unique index enforcing this today (see [Partitioning](#partitioning) above on why), but the
  in-memory duplicate check and the reorder dance are kept anyway, both for parity with the
  quotation module and so the invariant holds if that index is added later.
- Scope keys (`sbiBillId`, `sbiCompanyId`, `sbiBranchId`, `sbiTenantId`, `sbiAccYear`,
  `sbiPriceLevel`) are inherited from the parent bill; any values sent on the item default to the
  parent scope.
- `sbiQtyPriceId` (R2 S1, the qty slab the screen priced the line with) is **stored unchecked**:
  no foreign key, no check that the slab exists, belongs to the item or holds the line's qty.
  Nothing computes money from it (the rate lock re-reads the slabs itself); it is a record of
  what the screen chose, and must stay so unless that check is added first.
- A **new** line whose item is not for sale (`item_allow_sales` off) is refused on the draft save,
  `/validate`, `/post` and `/amend`: **422 `SALE_BILL_ITEM_NOT_FOR_SALE`**, field `sbiItemId`,
  `line`, `params.item` (`bill-line-sale-item.rule.ts`, R2 review m7). Owner, 19-12 ("new lines
  only"): a line already on the stored bill (the saved draft, or the posted bill an amend changes)
  with the same item, and a line carried from a sales order or a delivery challan, are not judged,
  so an item turned off later never blocks editing, posting or amending a bill that holds it. A
  line naming its stored `sbiId` is new when its item changed; a line without one (the Qt bill
  sends none) is matched by item: it is new when the stored bill has no live line of that item.
  A free line a promotion scheme gave (`sbiIsFree` with `sbiSchemeId`, the screen's promotion
  binder mark) is not judged either (owner, 19-12: a gift item is often not sold on its own); the
  scheme id is taken as sent, as the rate lock takes it.
- Rate lock, a kept slab rate (R2 re-review #9, owner 19-12 "back to card rate"): for a user
  without the rate right, a line that keeps its rate while its qty changed is judged on its rate
  at the new qty. When the kept rate is none of the rates the item gives at the new qty but one of
  the qty-slab rates the old qty reached, it is refused: **403 `SALES_RATE_CHANGE_NOT_ALLOWED`**
  `{line}`. A kept rate that was no slab's (a user with the right typed it) stays; the same qty
  keeps any rate it had. It judges qty, not `sbiQtyPriceId` (which the screen clears on a loaded
  line).
- A line priced from its held lot's own sticker (item-price `price_source` `LOT`) has **no minimum**
  and **no qty slab** (owner, 19-12): item-price answers `min_price` 0 and `qty_slabs` [], the
  `RATE_BELOW_MIN` guard re-asks the shared resolver before refusing such a line, and the rate lock
  takes no slab rate for it (R2 review m2 / m3).
- Returned line items are sorted by `sbiLineNo` ascending.

### Converting a sale order

A bill line raised against a sale order says so on itself, and the order's fulfilment caches are
drawn down from it:

```jsonc
{
  "sbiSrcDocType": "SALES_ORDER", // the discriminator — nothing happens without it
  "sbiSrcDocId": "<soi_id>", // the ORDER LINE's own id — it addresses the line by itself
  "sbiSrcDocYear": "2026-2027", // the ORDER's acc year; with sbiSrcDocId, the line's primary key
  "sbiSrcDocRefno": "sor00042", // so_order_refno, for display / reprint only
  "sbiNetQty": 4, // ← what draws down off soi_delivered_qty
}
```

`sbiSrcDocId` may also be the **order's** `so_id` rather than a line's `soi_id`, in which case
`sbiSrcDocLineNo` (`soi_line_no`, the printed line) must come with it to say which line was drawn
down. The sale-order module tells the two grains apart on the way in — no uuid is ever both — so
bills keyed either way sum together against the same order line.

The quantity that draws down is **`sbiNetQty`**, not `sbiBillQty`: it is the quantity in the order
line's own terms, which is what `soi_order_qty` / `soi_delivered_qty` are counted in. A line that
sends `sbiBillQty` but leaves `sbiNetQty` at its `0` default therefore delivers **nothing** — both
columns are optional on the payload and neither is derived from the other.

The back-write needs `sbiSrcDocId` + `sbiSrcDocYear` together for the order to move — but the save
does **not** enforce that. A line naming `SALES_ORDER` with either missing is stored as sent and
skipped by the fulfilment sync, leaving the order at whatever state it already had.

The header's own `sb_src_doc_*` columns say which order the **bill** was raised against:

```jsonc
{
  "sbSrcDocType": "SALES_ORDER", // same discriminator, one grain coarser
  "sbSrcDocId": "<so_id>",
  "sbSrcDocYear": "2026-2027", // with sbSrcDocId, the order's primary key
  "sbSrcDocRefno": "sor00042", // display / reprint only
  "sbSrcDocDate": "2026-07-20",
}
```

They name no line and so deliver nothing by themselves — every quantity comes from the bill lines.
What they do is put that order into the recompute, so a bill that fills in only its header still
leaves `so_status` and `so_fulfil_status` telling the truth. An edit that repoints `sbSrcDocId`
recomputes the order it left as well as the one it moved to; an id naming an order that is not
there answers 400 on `sbSrcDocId`.

One order line routinely becomes several bill lines (a batch split within one bill, or a part
delivery across several bills); they are summed per **order** line.

**What the order gets.** After the lines are written and the accounts posting has run,
`BillService` hands `SaleOrderService.syncOrderFulfilment` every order this bill touches — what it
points at now **and** what it pointed at before the save, header references included — inside the
same transaction. The order then re-derives `soi_delivered_qty` / `soi_pending_qty` /
`soi_billed_amt` / `soi_line_status` and its header roll-ups. A bill that delivers **more** than the
line ordered raises `soi_order_qty` to what actually went out rather than being refused. Full
details, including the recompute-not-increment rationale, are in
[../sale-order/README.md](../sale-order/README.md#converting-an-order-to-a-bill-syncorderfulfilment).

**Only a `POSTED` bill draws quantity down.** A draft bill can name an order all it likes and the
order will not move; posting it is what delivers, and moving it back to `DRAFT` or repointing one of
its lines hands the quantity straight back to `soi_pending_qty`.

Note the direction: `POST /delete` does the **opposite** — it writes the open balance off into
`soi_cancelled_qty` rather than releasing it, and the quantity the bill delivered stays delivered.
Releasing is now only ever something a _save_ does.

**Rejections** raised by the order module, surfaced as 400s on the bill save and naming this
module's fields: `sbiSrcDocId` — or `sbSrcDocId`, whichever named it — for no such active order, and
`sbiSrcDocLineNo` for an order that has no such line. Billing more than the line ordered is **not**
one of them: the order is revised up to what went out.

A bill with no `sbiSrcDocType` on any line and no `sbSrcDocType` on its header — a walk-in sale,
which is most of them — never reaches the sale-order module at all.

### Converting a quotation

A bill raised from a quotation says so on its **header**, and the quotation is stamped with what it
became:

```jsonc
{
  "sbSrcDocType": "QUOTATION", // the discriminator — nothing happens without it
  "sbSrcDocId": "<sq_id>", // the QUOTATION's own id
  "sbSrcDocYear": "2026-2027", // with sbSrcDocId, the quotation's primary key
  "sbSrcDocRefno": "quo00007", // sq_quote_refno, for display / reprint only
  "sbSrcDocDate": "2026-07-20",
}
```

**What the quotation gets.** `BillService` hands `QuotationService.syncQuotationConversion` the
reference, inside the same transaction as the save, and the quote's four conversion columns are
re-derived:

| column                  | becomes                     |
| ----------------------- | --------------------------- |
| `sq_status`             | `CONVERTED`                 |
| `sq_converted_doc_type` | `SALE_BILL`                 |
| `sq_converted_doc_id`   | the `sb_id` of the bill     |
| `sq_converted_on`       | that bill's `sb_created_on` |

**Header grain only.** `sq_converted_doc_id` names one document and a quotation LINE has no
conversion columns, so `sbi_src_doc_*` is **not** read for this — a bill that names the quotation
only on its lines leaves the quote exactly where it was. This is the one place the quotation chain
and the sale-order chain differ: an order is converted line by line, a quotation as a whole.

**A DRAFT bill converts it.** Raising the invoice is what turns the quote into one; posting it only
puts that invoice into the books. This is deliberately _unlike_ the sale-order fulfilment sync
above, where only a `POSTED` bill draws quantity down.

**Derived, not stamped once.** A quotation is `CONVERTED` exactly while a live bill names it — one
that is neither soft deleted nor `CANCELLED`. So an edit that repoints `sbSrcDocId` at another
quotation, or the bill's cancel, void or delete (`releaseQuotation`), hands the abandoned quote its
**previous** status back, read off the `CONVERTED` step in its own status trail (`ACCEPTED` if the
trail has no such step to read). Both sides of an edit are recomputed, exactly as the order
fulfilment sync does.

Two safeguards on that reversal: only a stamp naming a `SALE_BILL` is ever taken back — a quotation
converted by hand, or into something else, is left alone — and a recompute that agrees with what the
row already says writes nothing at all, so re-saving a converted bill costs no update, no audit row
and no trail step. A quotation billed twice keeps naming the **first** live bill raised against it.
A cancel or delete skips a quotation that is no longer there.

**Rejections**: `sbSrcDocId` — a 400 — when the id and year name no active quotation. A reference
missing either half of that pair is ignored rather than rejected, the same way the order refs are.

### Nested applied charges

Freight / loading / packing / cash-discount lines are still sent as the `charges[]` array on the
same create/update payload, but **this module does not implement them** — `txn_charge_detail` is
owned by [../../master/charge-detail](../../master/charge-detail), and `BillService` delegates the
whole array to `ChargeDetailService.syncDocumentCharges(tx, scope, charges, actor, audit)`:

- The **payload entry is `SaveChargeDetailDto`**, the charge-detail module's own create/update DTO
  — the same body the standalone `POST /charge-details/create` takes. There is no bill-specific
  charge DTO, payload type or Swagger model.
- `syncDocumentCharges` takes **the bill's transaction**, so the header, its line items and its
  charges are still all-or-nothing.
- Reconciliation is unchanged in shape: a line with `cdId` updates that line, a line without one is
  created, an existing line absent from the array is soft deleted (`cdIsDeleted = true` **and**
  `cdIsActive = false`, matching the charge module's own soft delete), and omitting the property
  entirely leaves the stored charges untouched.
- `cdSlno` defaults to the line's 1-based position in the array; a duplicate within one payload is
  a 409 on `cdSlno`.
- The bill passes its **document scope** (`toChargeScope`): `cdDocType = 'INVOICE'` (a bill IS the
  tax invoice), `cdDocId = sbId`, and `cdCompId` / `cdBranchId` / `cdAccYear` / `cdVoucherNo`
  inherited from the header — the last one being the bill's own `sbBillSlno`. A line may override
  any of those except the document itself: sending a `cdDocType` / `cdDocId` that is not this bill
  is a 400, the mirror of the standalone endpoint's immutability rule.
- Every guard the charge module applies on its own endpoints now applies here too:
  `CHARGE_DETAIL_VALUE_GUARDS` over the snapshot enums, the `cdTaxApl` / `cdBeforeTax` mutual
  exclusion judged on the merged row, `cdChgId` / `cdLedgerCode` required on a new line, and both
  references checked to be **active** (a soft-deleted `charge_master` or `acc_ledger_master` row is
  a 400 naming the field rather than an FK error). Errors surface through the same
  `{ success, message, errors[] }` shape, and `BillExceptionFilter` already recognises `cd*` fields.
- Charge rows written during a bill save are audited against the bill (`tableName =
'txn_charge_detail'`, `screenName = 'Sale Bill'`, notes `Bill charge created/updated/soft
deleted`) — that labelling is the `BILL_CHARGE_AUDIT` argument, not a fork of the writer.

The quotation module still has its own `syncCharges`; see
[../quotation/README.md#nested-applied-charges](../quotation/README.md#nested-applied-charges).

### Nested tendered amounts

What the customer actually paid with — cash, card, UPI, loyalty points, a voucher, or several at
once — is sent as the `tenders[]` array on the same create/update payload, and is owned by
[../../accountsModule/tenderDetail](../../accountsModule/tenderDetail) exactly as the charges are
owned by the charge module. `BillService` delegates the array to
`TenderDetailService.syncDocumentTenders(tx, scope, tenders, actor, audit)` inside the bill's own
transaction, so header + items + charges + tenders remain all-or-nothing.

- The **payload entry is `SaveTenderDetailDto`**, the tender module's own create/update DTO. Only
  `tdTenderId` (which `acc_tender_master` row the operator picked) is required on a new line.
- Reconciliation is the same as everywhere else: `tdId` → update, no `tdId` → create, an existing
  line absent from the array → soft deleted (`tdIsDeleted = true`; this table has no `is_active`
  column), property omitted → stored tenders untouched. `tdRowNo` defaults to the 1-based position,
  and a duplicate within one payload is a 409 on `tdRowNo`.
- The bill passes its **document scope** (`toTenderScope`): `tdSrcModule = 'SALES'`,
  `tdSrcDocType = 'SALE_BILL'`, `tdSrcDocId = sbId`, plus `tdCompanyId` / `tdBranchId` /
  `tdTenantId` / `tdAccYear` / `tdDocDate` (the bill's date) / `tdUserId` / `tdSessionId` /
  `tdDeviceId` inherited from the header, `tdDrCr = 'DR'` (money in on a sale) and
  `tdPartyLedgerId = sbCustId`. That last default holds because a customer and its account ledger
  **share one primary key** — every customer is mirrored into `acc_ledger_master` under the same id
  — so the bill's customer _is_ the ledger the money is owed by. Any of these may be overridden per
  line except the document itself, which is a 400 if it names another document. A bill that names
  no customer at all cannot carry tenders — see [Bills with no customer](#bills-with-no-customer).
- `tdTenderTypeId` / `tdTenderLedgerId` are snapshotted from the picked tender master when the line
  does not carry them, `tdTotalAmt` is derived as `round(tdAmount + tdSurchargeAmt, 2)`, and the
  remaining `ck_td_*` rules are enforced app-side on the merged row — see the tender module's
  [README](../../accountsModule/tenderDetail/README.md) for the full list.
- Tender rows written during a bill save are audited against the bill (`tableName =
'acc_tender_detail'`, `screenName = 'Sale Bill'`, notes `Bill tender created/updated/soft
deleted`) via the `BILL_TENDER_AUDIT` argument.
- The header's own money columns (`sbTenderAmt`, `sbPaidAmt`, `sbBalanceAmt`, `sbSurchargeAmt`,
  `sbRefundAmt`, `sbPayMode`, `sbPayStatus`) are **not** recomputed from `tenders[]` — like every
  other amount on this module they are whatever the client sends. The tender lines are the detail
  behind them, not their source.
- `acc_tender_detail` is partitioned by `td_acc_year`, so — exactly like `sale_bill` — **a
  partition must exist for the bill's accounting year** before a tender can be inserted.

### Line numbering & uniqueness

- `sbiLineNo` defaults to the **1-based position** of the item within the `items[]` array when
  omitted. A **duplicate line number within one payload** raises a conflict (`throwSalesConflict`
  on `sbiLineNo`) — enforced in application code only; see [Partitioning](#partitioning) above.
- `cdSlno` on a charge line likewise defaults to its 1-based position, and a duplicate within one
  payload raises a conflict on `cdSlno`.
- Apart from the bill-number clash above (409 `SALE_BILL_BILL_NO_TAKEN`), a P2002 can only come from
  the composite PK or `ux_sb_client_uuid` — which should not happen given `sbId` / `sbiId` are
  uuidv7-generated. For those, `describeDuplicate` in `bill.service.ts` returns a generic "Bill
  already exists" conflict rather than guessing at a specific field.

### `POST /delete` — cancelling the order behind the bill

**The route no longer deletes anything.** It used to soft-delete the bill and unwind everything
hanging off it; it now cancels the **sale order** the bill was raised against and leaves the bill
itself completely untouched — `sbIsDeleted`, `sbStatus`, its line items, its applied charges, its
tendered money and its voucher posting all stay exactly as they were.

The reading behind that: a bill is a delivery that happened, and a cancellation is the customer
saying they do not want the _rest_. So what the bill delivered stays delivered, and the order's
**open balance** is written off.

- **Body**, not query params (`CancelBillDto`): `sbId`, `sbCompanyId`, `sbBranchId`, `sbAccYear` —
  the same four the old query string carried — plus two required fields:
  - `remarks` (max **250**, the width of `sale_order_item.soi_cancel_reason`) — why.
  - `username` (max **50**, matching the `created_by` / `modified_by` columns) — who. It becomes
    the actor on every row the call writes, in preference to the request context.

  Either one missing, blank or over-length is a **400** naming the field.

- **`POST`, not `DELETE`**: the payload is the reason it moved. `DELETE`-with-a-body is not
  reliably carried by every client in the path. The path itself is unchanged so the calling screens
  do not have to move.
- **What it writes**, all in one transaction, per order the bill references:
  1. Every **open** line gets `soi_cancelled_qty += soi_pending_qty` and `soi_cancel_reason` =
     `remarks`. `soi_pending_qty` and `soi_line_status` are **GENERATED** columns (migration
     `20260814060000`), so they are never written — moving the quantity is what drives pending to
     zero and the status to `CANCELLED`. A line already closed is skipped.
  2. The **header** roll-ups are recomputed from what the lines then hold: `so_cancelled_amt`,
     `so_pending_amt` (0), `so_tot_items` / `so_delivered_items`, and the two status columns. An
     order with nothing delivered lands on `so_status` = `so_fulfil_status` = `CANCELLED`; one that
     part-delivered settles as `COMPLETED`, since every line is closed and nothing is outstanding.
  3. A **`CANCELLED` step on the order's status trail** (`public.txn_status_log`), carrying
     `remarks` in `tsl_remarks` and `username` in `tsl_created_by` — only when the status actually
     moved. `sale_order` has no cancellation columns of its own by design (see the comment on
     `so_status`), so the trail _is_ where the reason is retrievable from. Plus an
     `audit.audit_log` entry per order, and one against the bill the caller addressed.
- **Which orders**: whatever the bill points at, at either grain — the header's `sb_src_doc_id` and
  each line's `sbi_src_doc_id`, deduped, so a twenty-line bill off one order cancels it once. Both
  grains cancel the **whole** order's open balance: a bill says "this order is finished", not
  "write off this one line".
- **Idempotent by construction**: a second call finds nothing open, writes nothing, appends no trail
  row and answers 200 with `cancelledLines: 0`.
- **Rejections**: a bill referencing no order at all → **400** on `sbSrcDocId` (there is nothing to
  cancel, and a 200 would claim otherwise). An order still holding an advance balance that would go
  fully `CANCELLED` → **400** on `soAdvanceBalanceAmt`; refund, forfeit or transfer it first. A
  missing bill → **404**.

> **Gap this opens.** There is now **no API route that deletes a bill.** The unwind that used to run
> here — cascading `sbIsDeleted` to lines, charges and tenders, and `deleteBillPosting` taking the
> voucher and receivable back out of the books, refusing when a receivable had been discounted or
> written off — has no caller. `deleteBillPosting` is deliberately left in
> [bill-posting.helper.ts](bill-posting.helper.ts) for whatever replaces it. Unposting through
> `POST /create` is unaffected and still cancels the voucher and retires the receivable.

- `GET /get` and the update lookup still only ever see rows with `sbIsDeleted = false` (and items
  with `sbiIsDeleted = false`, charges with `cdIsDeleted = false`, tenders with
  `tdIsDeleted = false`) — nothing about the soft-delete _reads_ changed, only the route that used
  to set the flag.

### Bills with no customer

`sb_cust_id` is nullable (migration `20260916100000_sale_bill_customer_optional`). A **walk-in** is
billed to a name and nothing else: the operator types who the goods went to, and there is no
customer to create, no ledger to open and no outstanding to track. `sb_cust_name` stays NOT NULL —
a bill always says who it was billed to, even when nobody is on file.

Nothing in accounts is relaxed by that. `acc_voucher_header.avh_party_id`,
`acc_bill_balance.abl_party_id`, `acc_tender_detail.td_party_ledger_id` and
`acc_bill_adjustment.abj_party_id` are all still NOT NULL, because each of them is money owed by or
to somebody. So a bill with no customer:

- can be **kept and edited** as a `DRAFT`, with items, charges and everything else;
- **cannot be POSTED** — 400 `Bill cannot be posted` on `sbCustId`
  (`requirePartyLedgerId` in [bill-posting.helper.ts](./bill-posting.helper.ts));
- **cannot carry tenders** — 400 `Bill cannot be saved` on `tenders`;
- **cannot be settled against a credit** — 400 `Bill cannot be saved` on `adjustments`
  (both from `BillService.requireCustomerLedgerId`).

All four are answered as a 400 naming the field rather than being left to Postgres, which would
come back as a raw 23502 on a column the client never sent.

### Validation

- Enforced by the DTO decorators under the global `ValidationPipe`: `sbCompanyId`, `sbBranchId`,
  `sbCounterId`, `sbUserId` are required UUIDs; `sbCustId` is an **optional** UUID (see
  [Bills with no customer](#bills-with-no-customer)); `sbAccYear` is a fixed 9-char string;
  `sbDeviceType` / `sbDeviceId` are required (non-uuid) strings; `sbPriceLevel` is a required
  integer; `sbBillSlno` and `sbBillRefno` are optional and **ignored** (server-assigned — see
  [Bill numbering](#bill-numbering)); `sbCustName` (max 200) is a required non-empty string;
  nested `items[]` are validated
  per-element (`@ValidateNested`), each requiring `sbiItemId`, `sbiItemUnitId`, `sbiGodownId` and
  `sbiStockId` as UUIDs (`sbiItemUnitId` references `item_unit_conversion.iucId`, not
  `item_unit_master.unit_id`, same as the quotation module).
- Nested `charges[]` are validated by the charge-detail module's own DTO and service guards (see
  [Nested applied charges](#nested-applied-charges)): `cdChgId` and `cdLedgerCode` are UUIDs
  required on a new line, and the enum-shaped columns use the shared charge enums from
  `master/charge-master/types/charge-enum.ts`.
- Nested `tenders[]` likewise carry the tender-detail module's DTO and guards (see
  [Nested tendered amounts](#nested-tendered-amounts)): `tdTenderId` is a UUID required on a new
  line, the amount columns are non-negative numbers, `tdRowNo` is at least 1, and the enum-shaped
  columns use `TenderSrcModule` / `TenderSrcDocType` / `TenderDrCr` / `TenderSettleStatus` from
  `accountsModule/tenderDetail/types/tender-detail-api.types.ts`. `BillExceptionFilter` recognises
  `td*` field names alongside `sb*` / `sbi*` / `cd*`, so a nested `tenders.0.tdX` validation error
  comes back naming the field.
- `sbSalesmanId`, `sbLoadmanId` and `sbPackedId` are `uuid[]` columns (a bill can have several
  salesmen/loadmen/packers on one document, unlike the quotation header's single `sqSalesmanId`):
  the DTO accepts an array, a comma-separated string, or `null`/`''` to clear it
  (`toUuidArray`), each entry validated as a UUID. "Clear" normalises to `[]`, **not** `null` — a
  Prisma scalar list has no nullable form, and passing `null` makes the create fall through to the
  checked input variant and fail with the unrelated-looking `Argument \`customer\` is missing`.
- `ensureBillValuesAreAllowed` re-checks the header's enum-shaped columns on every save — whatever
  the payload actually sends, an omitted field is left untouched and not re-validated —
  against the value sets the DB's `ck_sb_*` constraints used to define: `sbDocType` (`TAX_INVOICE` /
  `BILL_OF_SUPPLY`), `sbBillType` (`CASH` / `CREDIT`), `sbStatus` (`DRAFT` / `POSTED` /
  `CANCELLED`), `sbPayStatus` (`UNPAID` / `PARTIAL` / `PAID`), and the nullable `sbReturnStatus`
  (`PARTIAL` / `FULL`). A bad value comes back as a 400 naming the field rather than a raw Postgres 23514.
- `ensurePosStateExists` checks `sbPosStcd` against `fixed.state_codes` before the write whenever
  the payload carries one, because `sb_pos_stcd` is the only header column with a foreign key to
  that table (`fk_sb_pos_state`). The place of supply is normally copied off the customer, whose
  own `cus_state_code` has no such key, so a customer holding something that is not a GST state
  code (`TN` instead of `33`) used to reach the insert and come back as a raw Postgres 23503 — a 500. It is now a 400 naming `sbPosStcd`. The customer master refuses such a code outright (see
  the [customer module](../customer/README.md)); this guard is what keeps the bill's answer
  readable for rows saved before it did.
- `ensureBillItemValuesAreAllowed` does the same for each line item: `sbiFreeType` (`SCHEME` /
  `SAMPLE` / `REPLACEMENT`, nullable) mirrors `ck_sbi_free_type`, and the cross-field
  `ck_sbi_batch_split` rule (`sbiSplitNo = 1 OR sbiBatchNo IS NOT NULL`) is judged on the line's
  final resolved values — the payload's, falling back to the existing row's on update — the same
  way `ChargeDetailService.ensureValuesAreAllowed` judges a charge line's `cdTaxApl` /
  `cdBeforeTax` on the merged row.
  `ck_sbi_split_no` (`sbiSplitNo >= 1`) is not separately re-checked in the service: the
  `@OptionalInteger(1)` decorator on `SaveBillItemDto.sbiSplitNo` already rejects a smaller value
  at the DTO layer whenever it is sent.

### Audit logging

- **Every mutation is audited** via `AuditLogService.logEntityChange` inside the same transaction,
  capturing original vs. modified records — same conventions as the quotation module: header
  actions `New` / `update` / `cancel` against `tableName = 'sale_bill'`,
  `screenName = 'Sale Bill'`, `screenType = 'transaction'`; a soft delete is logged as `cancel` at
  every level (header, line, charge); each line-item and applied-charge insert/update/soft-delete
  is logged separately against `sale_bill_item` / `txn_charge_detail`.
- The acting user is resolved from the payload's `sbCreatedBy` / `sbModifiedBy`, then the request
  context user (`RequestContextService.getUserId()`), falling back to `DEFAULT_ACTOR`
  (`resolveActor`). Note `sbCreatedBy` / `sbModifiedBy` on the **header** are free-text columns
  (matching the quotation module), but `sbiCreatedBy` / `sbiModifiedBy` on the **line item** are
  `uuid` columns in the DB — the item DTO validates them as UUIDs accordingly, unlike the header
  and unlike the quotation module's line items (which are also free text).

### Status trail (`public.txn_status_log`)

`sb_status` is only ever the bill's **current** state. How it got there is the append-only trail on
`public.txn_status_log`, written by
[../../../common/txn-status-log/txn-status-log.helper.ts](../../../common/txn-status-log/txn-status-log.helper.ts)
inside the **same transaction** as the save that caused the step — a bill that says `CANCELLED`
with nothing saying who cancelled it is what this prevents. Rows are written once and never edited;
correcting history means appending another row.

- **Addressed polymorphically**, like the charges and tenders: `tslSrcModule = 'SALES'`,
  `tslSrcDocType = 'SALE_BILL'`, `tslSrcDocId = sbId`. There is **no FK** to `sale_bill` — the table
  is shared by every module's documents. `tslSrcDocRefno` snapshots `sbBillRefno` so a trail reads
  on its own.
- **Partitioned by LIST (`tsl_acc_year`)** like `sale_bill` itself, and the year written is the
  **bill's** (`sbAccYear`), not today's. A fiscal year that never had
  `public.ensure_acc_year_partitions('YYYY-YYYY')` run against it fails every insert with
  _no partition of relation "txn_status_log" found for row_ — and takes the bill save down with it.
- **Only a status STEP is logged.** An ordinary save that leaves `sbStatus` where it was adds no
  row; what changed field by field is [audit logging](#audit-logging)'s job.

| When                                 | `tslEvent`       | `tslFromStatus` → `tslToStatus`                                                    |
| ------------------------------------ | ---------------- | ---------------------------------------------------------------------------------- |
| `POST /create` (new bill)            | `CREATED`        | `NULL` → `DRAFT`, or `NULL` → `POSTED` when it was created straight into the books |
| `POST /create` moving into `POSTED`  | `POSTED`         | `DRAFT` → `POSTED`                                                                 |
| `POST /create` leaving `POSTED`      | `UNPOSTED`       | `POSTED` → `DRAFT`                                                                 |
| `POST /create` moving to `CANCELLED` | `CANCELLED`      | _(current)_ → `CANCELLED`                                                          |
| any other status move                | `STATUS_CHANGED` | _(as saved)_                                                                       |
| `DELETE /delete`                     | `CANCELLED`      | _(current)_ → `CANCELLED`                                                          |

- `tslSeqNo` is `1..n` within the document (`ux_tsl_doc_seq`), read as `max + 1` inside the
  transaction. Two concurrent status steps on **one** bill would pick the same number; the unique
  index — not the read — is what stops the second committing.
- **A cancellation must say why** (`ck_tsl_reason_required` covers `CANCELLED` / `CLOSED` /
  `REJECTED`): `tslRemarks` takes the bill's own `sbCancelReason` (so a delete carries
  `'Bill deleted'`, or the reason it was already cancelled with). If a caller somehow supplies none,
  the helper writes `'No reason recorded'` rather than letting a 23514 roll the whole save back.
- `tsl_changed_by` is a **uuid** while the header's `sbCreatedBy` / `sbModifiedBy` are free text, so
  a non-uuid actor is recorded as `DEFAULT_ACTOR` there and kept verbatim in `tsl_created_by`.
  Likewise `sbDeviceId` is free text (a device **code**) against a `tsl_device_id` that carries an
  FK to `fixed.device_master`: the helper resolves it by `dev_device_uid` or `dev_id`, and writes
  `NULL` for an unrecognised device rather than failing the save — the device is already recorded on
  the bill.
- Payment and return status (`sbPayStatus` / `sbReturnStatus`) are **not** trailed: the table has a
  single `tsl_to_status`, which the document status owns.

### Response shape

Success responses follow `{ success: true, message, data }` (`BillSuccessResponse`), where `data`
is the bill payload (header fields with date-times serialized to ISO strings, plus `items[]`,
`charges[]` and `tenders[]` arrays). `sbBillSlno` (bigint) and each charge's `cdVoucherNo` (bigint) are emitted as
strings because JSON has no bigint. Each entry of `charges[]` is the charge-detail module's
`ChargeDetailPayload` verbatim — the same object `GET /charge-details/get` answers with, so its
decimal columns come back as **numbers** and it carries the mapped ledger's `cdLedgerName`
(read-only, resolved from `acc_ledger_master`, never stored). Each entry of `tenders[]` is likewise
the tender-detail module's `TenderDetailPayload` verbatim — decimals as numbers, date-only columns
as `YYYY-MM-DD`, plus the read-only `tdTenderName` / `tdTenderLedgerName`. Errors use
`{ success: false, message, errors: [{ field, message }] }` (`BillErrorResponse`), produced by the
shared sales helpers rather than by the exception filter.

### Resolved master names (GET only)

Unlike the quotation header (which resolves `sqCustAreaName` / `sqSalesmanName` / `sqAgentName`),
the bill header has no id-only columns that need this treatment: the customer, price level and
place-of-supply state are all either FK'd master ids with an adequate snapshot already stored on
the row (`sbCustName`, `sbStateName`, ...), or — for `sbSalesmanId` (now an array),
`sbAgentId`, `sbDriverId`, etc. — columns with no FK at all in the DDL. `GET /get` therefore
returns the header as-is.

Each line item **does** carry the same resolved-name fields the quotation module's items do, read
via the identical `item` / `itemUnitConversion` → `unit` relations:

| Response field    | Source                                          | Reached by                                               |
| ----------------- | ----------------------------------------------- | -------------------------------------------------------- |
| `sbiItemName`     | `inventory.item_master.item_name_en`            | `item` relation on `sbiItemId`                           |
| `sbiGroupId`      | `inventory.item_master.item_group_id`           | same relation                                            |
| `sbiBrandId`      | `inventory.item_master.item_brand_id`           | same relation                                            |
| `sbiSectionId`    | `inventory.item_master.item_section_id`         | same relation                                            |
| `sbiCategoryId`   | `inventory.item_master.item_category_id`        | same relation                                            |
| `sbiUnitName`     | `inventory.item_unit_master.unit_name`          | `itemUnitConversion` → `unit` on `sbiItemUnitId`         |
| `sbiDecimalCount` | `inventory.item_unit_master.unit_decimal_count` | same relation chain                                      |
| `sbiGodownName`   | `inventory.godown_locations.gdl_name`           | batched `findMany` on the bill's distinct `sbiGodownId`s |
| `sbiAllowNegativeStock` | three switches — see below                | `item` relation plus that `findMany` and one company read |

`sbi_godown_id` has no FK to `godown_locations`, so there is no relation to `include` — `getById`
issues one extra `godownLocation.findMany` over the distinct godown ids on the bill and maps the
names back onto the lines. A line whose godown row no longer exists comes back with
`sbiGodownName: null`.

`sbiAllowNegativeStock` is the **effective** answer to "may this line go below zero", not
`item_master.item_allow_neg_stock` on its own. It applies the same rule `/item-price` applies when
the line is first added (`item-price.lookup.ts`): a **service** item always may, and otherwise it
is blocked only when the godown (`gdl_negative_stock`), the company (`comp_negstk_apl`) **and** the
item (`item_allow_neg_stock`) all say no. Deriving it the same way means a reloaded bill guards
exactly as the entry screen did while the line was being typed. Unlike a quotation's, a bill line
names its **own** godown, so the godown half of the answer is that line's — two lines on one bill
can disagree. A godown or company row that cannot be read is not a "no"; the item still decides.

These are read-only — never accepted on `/create` — and are `null` on the create/update responses.
---

## 2026-09-23 — the party pick, the rights block and the e-way band

Three gaps the client's route test of 2026-09-23 raised (*notes 40*), and what each
one is now.

### `GET /bills/party-context` carries the whole BILL-TO snapshot

§1.5 of the sales plan says this route "replaces `fetchPartyCredit` +
`fetchCustomerDetail` — one call", and it did not: `party` answered identity,
GST, PAN and the credit flags, but **no address**, so the screen still called
`/master-lookups/customer-detail` to fill the band. Two calls replacing two.

`party` now also carries, from `sales.customers`:

| key | column | note |
| --- | --- | --- |
| `addr` | `cus_addr1 ‖ ', ' ‖ cus_addr2 ‖ ', ' ‖ cus_addr3` | joined exactly the way `shipTo[].addr` is, so the two bands read identically |
| `place` | `cus_city` | |
| `pin` | `cus_pin` | |
| `phone` | `cus_phone1` | |
| `areaId` / `areaName` | `cus_area_id` → `sales.area_master.arm_name` | |
| `distanceKm` | `sales.area_master.arm_distance_km` | the **area's** distance — the same figure `customer-detail` returned. `cus_distance_km` exists and is not it |
| `salesmanId` / `salesmanName` | `cus_default_salesman` → `public.employee_master.emp_name` | the salesman join is on a live employee row |
| `freightCharge` · `loadingCharge` · `unloadingCharge` | `cus_freight_charge` · `cus_loading_charge` · `cus_unloading_charge` | |
| `allowDiscount` · `allowPromotion` · `allowLoyalty` | the matching `cus_allow_*` columns | |

That is the whole `sb_cust_*` snapshot plus every flag the note listed, so the
customer pick is **one call**. Two joins were added to the single customer read,
not two more round trips.

What `customer-detail` still answers and this does **not**: `state_name`,
`cust_disc_perc`, `tcs_company` / `tcs_customer`, `local_sales`, `billed_date`
and the regional-language name/address (`iregional`). None was asked for; say so
and they can follow the same way.

### `rights.retender`

`loadRights` has always read all five flags (`um_can_post`, `_cancel`, `_amend`,
`_override`, `_retender`), and `SalesContextService.rights()` then rebuilt the
object naming four of them — so `/bills/get` answered four keys and §1.7b's
re-tender dialog could not tell a **denied** right from an **absent** one.

`RightsBlock` now declares all five and `rights()` returns what `loadRights`
read, whole. Re-listing the keys was the defect; there is now one list.

`retender` is reported on every document that carries a rights block, not only
the bill. It is meaningful on Sales Entry alone — `menu_verbs` holds `RETENDER`
on menu 12 and nowhere else — but a missing key and `false` are the same answer
to *may this user re-tender here*, and only one of them is a shape the client has
to defend against.

### `posting.ewb.vehicleNo`

§1.6a wants the vehicle shown once an e-way bill exists; the block carried
status, number, dates and the last message, so the band could only say
"declared". `gdw_vehicle_no` now travels with them — `null` until an e-way bill
exists, and `null` on a Part-A-only bill, which is the honest answer rather than
a blank the screen has to interpret.

## 2026-09-25 — a CHEQUE tender reaches the cheque register (notes 46)

A type-5 tender posted DR Cheques In Hand / CR party and stopped: no
`acc_pdc_register` row, so the cheque could not be deposited, cleared or bounced,
and the bill read PAID on a piece of paper.
[bill-pdc-posting.helper.ts](bill-pdc-posting.helper.ts) now registers it, through
the same mapping the sale order uses
([../posting/pdc-register.helper.ts](../posting/pdc-register.helper.ts)): one row per
cheque, tra type R, HELD, ON_RECEIPT naming the bill's voucher,
`apd_tender_id` = the td row.

| Path | What happens to the register |
| --- | --- |
| `/bills/post` (`postCore` step 3b) | one row per live, non-voided cheque tender |
| `/bills/amend` | refused up front while any cheque is past HELD; the re-post keeps the row of every td row that kept its id, registers new ones, cancels the rest |
| `/bills/cancel` | HELD rows → CANCELLED with the reason; refused up front (before the IRN is touched) while any is past HELD |
| `/bills/retender` | a voided cheque's row is cancelled; a new cheque is registered against the CONTRA voucher; the others keep the bill's voucher |

The refusal is **409 `SALES_BILL_PDC_MOVED`** (new, not in HANDOVER §9 — tell the
Qt side). `/bills/retender`'s `SALES_RETENDER_PDC_MOVED` and the retender view's
`pdcMoved` now read the register row's status as well.

Unlike the order, a bill takes a cheque dated before the bill (a current cheque
written a few days earlier); only `ck_apd_dates`' own window is enforced, as a
400 naming the cheque. A cheque with no number or no date refuses the post (400).

Bounce, return and re-present live in the cheques module — see its README.
Existing posted bills: `npx tsx scripts/backfill-bill-pdc-register.ts [--apply]`.

## 2026-09-25 — cheque details on the tender row (notes 48)

A CHEQUE tender row takes an optional `cheque` object, the same shape as the
receipt's (`TenderChequeDetailDto`, shared):

```json
"cheque": { "drawerName": "…", "bankBranch": "…", "ifsc": "SBIN0001234", "micr": "600002003" }
```

All four nullable; `drawerName` ≤ 150, `bankBranch` ≤ 100, `ifsc` upper-cased then
`^[A-Z]{4}0[A-Z0-9]{6}$`, `micr` `^[0-9]{9}$` — a malformed one is a 400 naming the
field. They are **not** stored on `acc_tender_detail`: the cheque register row is
their home (`apd_drawer_name / apd_bank_branch / apd_ifsc / apd_micr`).

- A DRAFT keeps them in `sale_bill.sb_draft_cheques` (jsonb, keyed by td_id —
  migration `20260925120000_sale_bill_draft_cheques`) because the register row
  is only written at `/bills/post`. `/post` copies them in and sets the column
  back to NULL. [bill-cheque-details.ts](bill-cheque-details.ts).
- `/bills/get` echoes `cheque` on every CHEQUE row — from the register row once
  posted, from the draft before — so an amend re-sends what was keyed. `null` on
  other rows. The column itself never appears in the response.
- Omitted on a save = keep what is already held; `null` = cleared (the register
  row's drawer falls back to the customer name, the other three NULL).
- `/bills/retender`: a new cheque row's `cheque` goes to the register (POSTED) or
  the draft (DRAFT).

The sale order takes the same object on its tender rows and writes it straight
into its register rows (the order registers on save); its reads echo it the
same way. The receipt's `SaveReceiptChequeDto` now extends the shared DTO, so its
IFSC / MICR are pattern-checked too.

## 2026-09-25 — counter payments are adjustment rows; cancels number as reversals (notes 49)

**D1 — what was paid at the counter is an `ALLOCATION` row.** `/post` (and an
amend's re-post) writes one `acc_bill_adjustment` row per settling tender (not
CREDIT / TEMP_CR, not voided), after the receivable and before the set-offs,
capped at bill − set-offs: `abj_tender_id` = the tender row, `abj_cheque_id` =
its register row for a cheque, `abj_voucher_id` = the bill's voucher.
[bill-counter-allocation.helper.ts](bill-counter-allocation.helper.ts). Before
this the counter payment was only a seeded `abl_alloc_amount`, which the
recompute every receipt runs threw away (bil00685 read 5 settled instead of
3,773).

- cancel / amend retire the rows with the receivable;
- `/bills/retender` drops the voided tenders' rows, adds rows for the new ones
  (naming the contra), then RECOMPUTES — it no longer overwrites
  `abl_alloc_amount` with the tenders alone, which also wiped receipts;
- a bounced / returned bill cheque is reversed by the standard cheque path
  (`abj_cheque_id`) and re-presented by RESTORE; only the bill header's
  paid / balance caches are moved by `sale-bill-cheque.helper`;
- `assertCancellable` and the lock counts ignore these rows (they are the
  bill's own, not somebody else's allocation).

Existing bills: `npx tsx scripts/backfill-bill-counter-allocations.ts
[--apply]` — one transaction, prints `fn_books_reconcile` before and after.

**D3 — a cancel's mirror is numbered in the Reversal series** (`Rev`,
`rev00001…`, migration `20260925150000`), for bills, sale returns, challans and
challan returns alike. It never draws on the document's own series again.
Mirrors written before: `npx tsx scripts/renumber-sales-reversals.ts [--apply]`.
