# Quotation

CRUD API for **sales quotations** — the price quote a company issues to a customer,
composed of a quotation **header** and its nested **line items** (one row per quoted
product/service, with its rates, discounts and tax breakup).

- **Base route:** `quotations` (API-versioned via `@Version(API_VERSION)`)
- **Swagger tag:** `Quotations`
- **Auth:** Bearer `access-token` (required)
- **Primary table:** `sale_quotation` (`sales` schema) — LIST-partitioned by `sqAccYear`, PK
  `(sqId, sqAccYear)` (`sqId` is uuidv7)
- **Line-item table:** `sale_quotation_item` (`sales` schema) — LIST-partitioned by `sqiAccYear`,
  PK `(sqiId, sqiAccYear)`, FK `(sqiQuoteId, sqiAccYear) → (sqId, sqAccYear)`. A line always
  carries its header's accounting year, so header and lines share a partition; the year on an
  incoming line is taken from the header and any value the client sends for it is ignored.
- **Applied-charge table:** `txn_charge_detail` (`public` schema) — partitioned by `cdAccYear`,
  composite PK `(cdId, cdAccYear)`, addressed
  polymorphically by `(cdDocType = 'QUOTATION', cdDocId = sqId)`; there is **no FK** to
  `sale_quotation` because the table is shared by every module (sales, purchase, GRN, invoice)
- **Status-trail table:** `txn_status_log` (`public` schema) — LIST-partitioned by `tslAccYear`,
  composite PK `(tslId, tslAccYear)`, addressed polymorphically by
  `(tslSrcModule = 'SALES', tslSrcDocType = 'QUOTATION', tslSrcDocId = sqId)`. Also has **no FK**
  to `sale_quotation`, and is **append-only**: one row per status STEP, written through the shared
  [`appendTxnStatusLog`](../../../common/txn-status-log/txn-status-log.helper.ts) helper. See
  [Status trail](#status-trail-publictxn_status_log).

## Files

| File | Purpose |
| --- | --- |
| [quotation.module.ts](quotation.module.ts) | Module wiring — imports `AuditLogModule`, **exports `QuotationService`** |
| [quotation.controller.ts](quotation.controller.ts) | HTTP routes + Swagger docs |
| [quotation.service.ts](quotation.service.ts) | Business logic, persistence, line-item reconciliation, audit logging |
| [quotation-exception.filter.ts](quotation-exception.filter.ts) | Registered via `@UseFilters`; a pass-through that re-throws the `HttpException` (error shaping is done in the service) |
| [dto/save-quotation.dto.ts](dto/save-quotation.dto.ts) | Create/update payload for the header + nested `items[]` |
| [dto/save-quotation-item.dto.ts](dto/save-quotation-item.dto.ts) | A single quotation line-item entry |
| [dto/save-quotation-charge.dto.ts](dto/save-quotation-charge.dto.ts) | A single applied-charge entry (`txn_charge_detail` snapshot) |
| [dto/quotation-response.dto.ts](dto/quotation-response.dto.ts) | Swagger success/error response models |
| [types/quotation-api.types.ts](types/quotation-api.types.ts) | Payload / response / error TypeScript contracts |

## Endpoints

| Method | Path | Description |
| --- | --- | --- |
| `POST` | `/create` | Create **or** update a quotation, chosen by `sqId` presence in the body. |
| `GET` | `/get` | Fetch one active quotation by `sqId` (query param), including its active line items and applied charges. |
| `DELETE` | `/delete` | Soft-delete a quotation by `sqId` (query param), cascading to its line items and applied charges. |

Both `/get` and `/delete` take the same query scope — `sqId`, `sqCompanyId` and `sqBranchId`
validated by `ParseUUIDPipe({ version: '7' })`, plus `sqAccYear` as a plain string. A quotation is
only found when all four match, so an id from another company, branch or accounting year answers
not-found rather than reading or deleting across tenants.

### Create / update semantics

- **Omit `sqId` → create; include `sqId` → update** the existing quotation.
- Each operation runs inside a single `$transaction` (header, all line items, and audit entries
  are all-or-nothing).
- On **update**, the header must still be active (`sqIsDeleted = false`) or a not-found error is
  raised.
- On **create**, `sqCustName` is normalized via `normalizeRequiredText` (trimmed and
  required-non-empty), `sqQuoteSlno` / `sqQuoteRefno` are **server-assigned** (see
  [Document numbering](#document-numbering)), `sqQuoteDate` defaults to *now* when omitted, and
  `sqStatus` defaults to `'DRAFT'`.
- Optional header fields are copied through only when present on the payload
  (`applyPresentFields` over the `QUOTATION_OPTIONAL_FIELDS` list); absent fields are left as-is
  on update.

### Document numbering

`sqQuoteSlno` and `sqQuoteRefno` are **not** client-supplied. On create the service consumes the
next number from `accounts.acc_voucher_seq` through
[`allocateVoucherNumber`](../../../common/Sequence/voucher-sequence.helper.ts), using the
`Quo` / *Sales Quotation* voucher type (`vchr_type_id = 21`, `QUOTATION_VCHR_TYPE_ID`):

- The counter is scoped to `(vchr_type_id 21, company, branch, accounting year, device code
  `MAIN`, period key)`. The period key comes from the voucher type's reset frequency — `ALL` for
  `NEVER`, the accounting year for `YEARLY` (what type 21 uses today), otherwise the quote date's
  month or day.
- The consumed running number becomes `sqQuoteSlno`; its printable form —
  `seq_voucher_prefix` + the number zero-padded to `seq_no_width` + `seq_voucher_suffix` — becomes
  `sqQuoteRefno` and is stamped back onto `seq_last_refno`. The row's `seq_company_code` /
  `seq_branch_code` are a format snapshot only and are **not** part of the printed number; company
  and branch are already part of the scope the counter runs in. With the current configuration the
  numbers read `quo00001`, `quo00002`, …
- The sequence row is **created on first use**, seeded from the voucher type's
  `vchr_no_prefix` / `vchr_no_suffix` / `vchr_no_width` plus the company's and branch's codes.
  Editing the voucher type afterwards never rewrites numbers already issued from that row.
- Because type 21 is `AUTO`-numbered with `vchr_allow_manual_no = false`, anything the client sends
  for `sqQuoteSlno` / `sqQuoteRefno` is **ignored**. Both fields remain on the DTO (marked
  `readOnly`) only so `forbidNonWhitelisted` does not reject clients that still send them.
- Neither field is in `QUOTATION_OPTIONAL_FIELDS`, so an **update never renumbers** a quotation —
  the reference number is immutable once issued.
- A sequence row that has been deactivated (`seq_is_active = false`) or soft-deleted makes the save
  fail with a 400 naming the row, rather than silently reviving it.
- The number is allocated inside the caller's transaction, under a `pg_advisory_xact_lock` keyed on
  the sequence scope, so concurrent saves cannot hand out the same number or race each other into
  creating the row twice.

> Switching voucher type 21 to a `DAILY` / `MONTHLY` reset would restart the counter inside an
> accounting year and collide with `ux_sq_slno`, which is unique per
> `(company, branch, accYear, sqQuoteSlno)`. Keep it `YEARLY` (or `NEVER`).

### Nested line items

Line items are managed through the `items[]` array on the create/update payload
(`syncItems` reconciliation):

- Item **with** `sqiId` → updates that existing line (it must belong to this quotation, else a
  not-found error).
- Item **without** `sqiId` → inserts a new line; `sqiItemId` and `sqiItemUnitId` are required for a
  new line (`requireItemField`).
- An existing active line **absent** from the array → **soft deleted** (`sqiIsDeleted = true`).
- Omitting the `items` property entirely (`undefined`) leaves the current lines **untouched**.
- **Write order** (why `syncItems` validates the whole array before writing anything):
  `ux_sqi_quote_line` is unique over the **active** lines only, so the replaced lines are soft
  deleted **first** — a client re-posting its grid without `sqiId` reuses line numbers 1..n, and
  those numbers have to be free before the inserts land. Surviving lines that the payload
  **reorders** are then parked above every requested number in one `updateMany` before being
  renumbered down, so a 1↔2 swap never passes through a state where both rows want the same number.
- Scope keys (`sqiQuoteId`, `sqiCompanyId`, `sqiBranchId`, `sqiTenantId`, `sqiAccYear`,
  `sqiPriceLevel`) are inherited from the parent quotation; any values sent on the item default to
  the parent scope.
- Returned line items are sorted by `sqiLineNo` ascending.

### Nested applied charges

Freight / loading / packing / cash-discount lines are managed through the `charges[]` array on the
same create/update payload (`syncCharges` reconciliation), with **exactly** the item semantics:

- Charge **with** `cdId` → updates that existing charge line (it must belong to this quotation, else
  a not-found error).
- Charge **without** `cdId` → inserts a new line; `cdChgId` (the `charge_master` row) and
  `cdLedgerCode` are required for a new line (`requireChargeField`).
- An existing active charge **absent** from the array → **soft deleted** (`cdIsDeleted = true`).
- Omitting the `charges` property entirely (`undefined`) leaves the current charges **untouched**.
- Scope keys are set by the service: `cdDocType = 'QUOTATION'`, `cdDocId = sqId`, and
  `cdCompId` / `cdBranchId` / `cdAccYear` / `cdVoucherNo` default to the parent quotation's
  company / branch / accounting year / `sqQuoteSlno`.
- `cdSlno` defaults to the 1-based position in the array; a duplicate within one payload raises a
  conflict on `cdSlno`. Returned charges are sorted by `cdSlno` ascending.
- Every `cd*` value other than the amounts is a **snapshot** of the charge master taken at save
  time, so the client sends them explicitly — editing a charge master later never rewrites what was
  already quoted.
- `cdVoucherNo` is a `bigint` column and is emitted as a **string** in the response (JSON has no
  bigint), matching the header's `sqQuoteSlno`.

### Line numbering & uniqueness

- `sqiLineNo` defaults to the **1-based position** of the item within the `items[]` array when
  omitted.
- A **duplicate line number within one payload** raises a conflict (`throwSalesConflict` on
  `sqiLineNo`). At the DB level, `ux_sqi_quote_line` enforces unique `(sqiQuoteId, sqiAccYear,
  sqiLineNo)` among non-deleted lines — the partition key is in the index because Postgres requires
  it, not because the rule changed: a line's year is always its header's.
- Header reference number `sqQuoteRefno` is unique per `(sqCompanyId, sqBranchId, sqAccYear,
  sqQuoteRefno, sqRevisionNo)` among non-deleted rows (`ux_sq_quote_no`); `sqQuoteSlno` is unique
  per `(sqCompanyId, sqBranchId, sqAccYear, sqQuoteSlno)` (`ux_sq_slno`).
- A unique-constraint violation (P2002) is reported as the duplicate it actually is, resolved from
  the index Postgres names in `meta.target` (`describeDuplicate`): `ux_sqi_quote_line` → conflict on
  `sqiLineNo`, `ux_sq_slno` → conflict on `sqQuoteSlno`, otherwise → "Duplicate quotation reference
  number is not allowed" on `sqQuoteRefno`. Mapping every violation to the refno is what once made a
  line-number clash on update look like the server renumbering the quotation.
  Because both tables are partitioned, the name in `meta.target` is the **partition's** index
  (`sale_quotation_2026_2027_sq_company_id_sq_branch_id_sq_acc_idx1`) — auto-generated, truncated to
  63 chars and positional, so `ux_sq_quote_no` and `ux_sq_slno` differ only by a trailing digit.
  `resolveDuplicateIndex` walks `pg_inherits` to get the parent index name back before matching.

### Soft delete

- `DELETE /delete` sets `sqIsDeleted = true` (plus `sqModifiedOn` / `sqModifiedBy`) on the header,
  then cascades the same to all its active line items **and applied charges** so nothing stays
  active under a logically deleted header. Rows are never hard-deleted.
- The header is matched on `(sqId, sqCompanyId, sqBranchId, sqAccYear)`; the cascades key off
  `sqId` alone, which is already the header's primary key. A mismatched scope deletes nothing.
- `GET /get` and the update lookups only ever see rows with `sqIsDeleted = false` (and items with
  `sqiIsDeleted = false`, charges with `cdIsDeleted = false`).

### Validation

- Enforced by the DTO decorators under the global `ValidationPipe`: `sqCompanyId`, `sqBranchId`,
  `sqTenantId`, `sqUserId` are required UUIDs; `sqAccYear` is a fixed 9-char string; `sqPriceLevel`
  is a required integer; `sqCustName` (max 200) is a required non-empty string; `sqQuoteSlno` and
  `sqQuoteRefno` are accepted but ignored (see [Document numbering](#document-numbering));
  nested `items[]` are validated per-element (`@ValidateNested`), each
  requiring `sqiItemId` and `sqiItemUnitId` as UUIDs (`sqiItemUnitId` references
  `item_unit_conversion.iucId`, not `item_unit_master.unit_id`).
- Nested `charges[]` are validated the same way, each requiring `cdChgId` and `cdLedgerCode` as
  UUIDs. The enum columns are `@IsEnum`-checked against the shared charge enums
  (`ChargeRole` / `ChargeMethod` / `ChargeType` / `ChargeApplyOn` / `ChargeCostAlloc` in
  `master/charge-master/types/charge-enum.ts`, where `ChargeDocType.QUOTATION` — the discriminator
  this module writes — also lives).
- `ensureChargeValuesAreAllowed` re-checks those values on the write path (against
  `CHARGE_DETAIL_VALUE_GUARDS`) plus the mutually-exclusive `cdTaxApl` / `cdBeforeTax` pair, so the
  DB CHECK constraints `ck_cd_doc_type` / `ck_cd_type` / `ck_cd_method` / `ck_cd_apply_on` /
  `ck_cd_cost_alloc` / `ck_cd_tax_apl` surface as a 400 with the offending field rather than a raw
  Postgres 23514. On update the stored row supplies whatever the payload omitted, since the
  constraint judges the merged row.

### Audit logging

- **Every mutation is audited** via `AuditLogService.logEntityChange` inside the same transaction,
  capturing original vs. modified records.
  - Header: actions `New` / `update` / `cancel`, `tableName = 'sale_quotation'`,
    `screenName = 'Sale Quotation'`, `screenType = 'transaction'`.
  - A **soft delete is logged as `cancel`**, at every level (header, line, charge). The
    `audit.audit_log_action` enum is `insert | update | approve | cancel` — it has no `delete`
    member, so `AuditLogService.normalizeAction` answers
    `400 Unsupported audit action: delete` and takes the whole save down with it. This is the
    convention every other module already follows.
  - Each line-item insert/update/soft-delete is logged separately against
    `sale_quotation_item`.
  - Each applied-charge insert/update/soft-delete is logged separately against
    `txn_charge_detail`, displayed as `cdChgName` (falling back to `Charge <cdSlno>`).
- The acting user is resolved from the payload's `sqCreatedBy` / `sqModifiedBy`, then the request
  context user (`RequestContextService.getUserId()`), falling back to `DEFAULT_ACTOR`
  (`resolveActor`).

### Status trail (`public.txn_status_log`)

`sq_status` is only ever the quotation's **current** state. How it got there is the append-only
trail on `public.txn_status_log`, written by
[../../../common/txn-status-log/txn-status-log.helper.ts](../../../common/txn-status-log/txn-status-log.helper.ts)
inside the **same transaction** as the save that caused the step. Rows are written once and never
edited; correcting history means appending another row. Same arrangement as
[../bill](../bill#status-trail-publictxn_status_log), with one deliberate difference on delete
(below).

- **Addressed polymorphically**, like the applied charges: `tslSrcModule = 'SALES'`,
  `tslSrcDocType = 'QUOTATION'`, `tslSrcDocId = sqId`. `tslSrcDocRefno` snapshots the
  server-assigned `sqQuoteRefno` so a trail reads on its own.
- **Partitioned by LIST (`tsl_acc_year`)** like `sale_quotation` itself, and the year written is the
  **quotation's** (`sqAccYear`), not today's. A fiscal year that never had
  `public.ensure_acc_year_partitions('YYYY-YYYY')` run against it fails every insert with
  *no partition of relation "txn_status_log" found for row* — and takes the quotation save with it.
- **Only a status STEP is logged.** A save that leaves `sqStatus` where it was adds no row; what
  changed field by field is [audit logging](#audit-logging)'s job.

| When | `tslEvent` | `tslFromStatus` → `tslToStatus` |
| --- | --- | --- |
| `POST /create` (new quotation) | `CREATED` | `NULL` → `DRAFT` (or whatever the payload asked for) |
| `POST /create` moving to `SENT` / `ACCEPTED` / `REJECTED` / `EXPIRED` / `CONVERTED` / `CANCELLED` | the matching event of the same name | *(current)* → *(new)* |
| `POST /create` pulling one back to `DRAFT` | `REOPENED` | *(current)* → `DRAFT` |
| `DELETE /delete` | `DELETED` | *(current)* → `DELETED` |

- The status vocabulary is `ck_sq_status`'s (`DRAFT` / `SENT` / `ACCEPTED` / `REJECTED` / `EXPIRED`
  / `CONVERTED` / `CANCELLED`), and that CHECK is **still live on the column** — unlike `sale_bill`,
  whose `ck_sb_*` were dropped in favour of service-side guards. `QUOTATION_STATUS_EVENTS` only
  *names* a status the DB already validated; it is not a guard.
- **Delete is logged as `DELETED`, not `CANCELLED`.** Deleting a quotation does not move
  `sq_status` the way deleting a bill does, so the trail says the document left play rather than
  claiming a status the column never took. `tslRemarks` carries the quotation's own
  `sqCancelReason`, falling back to `'Quotation deleted'`.
- `tslSeqNo` is `1..n` within the document (`ux_tsl_doc_seq`), read as `max + 1` inside the
  transaction. Two concurrent status steps on **one** quotation would pick the same number; the
  unique index — not the read — is what stops the second committing.
- `ck_tsl_reason_required` covers `CANCELLED` / `CLOSED` / `REJECTED`, so a rejection carries
  `sqCancelReason`; if none was supplied the helper writes `'No reason recorded'` rather than
  letting a 23514 roll the whole save back.
- `tsl_changed_by` is a **uuid** while `sqCreatedBy` / `sqModifiedBy` are free text, so a non-uuid
  actor is recorded as `DEFAULT_ACTOR` there and kept verbatim in `tsl_created_by`. Likewise
  `sqDeviceId` is free text (a device **code**) against a `tsl_device_id` that carries an FK to
  `fixed.device_master`: the helper resolves it by `dev_device_uid` or `dev_id`, and writes `NULL`
  for an unrecognised device rather than failing the save.
- A **revision** (`sqParentQuoteId` / `sqParentAccYear`) is a document of its own: it opens its own
  trail with `CREATED`, and nothing is appended to the parent's — moving the parent to `CANCELLED`
  or `CONVERTED` is a separate save, and logged as one.

### Becoming a bill (`syncQuotationConversion`)

`sq_status`, `sq_converted_doc_type`, `sq_converted_doc_id` and `sq_converted_on` are **not** the
quotation screen's to set: they are derived from the bills that name the quotation. No route on this
module writes them — `QuotationService.syncQuotationConversion` does, called by
[../bill](../bill#converting-a-quotation) from inside the bill save's own transaction.

A bill points at the quotation from its **header**:

```jsonc
{
  "sbSrcDocType": "QUOTATION",
  "sbSrcDocId": "<sq_id>",
  "sbSrcDocYear": "2026-2027", // with sbSrcDocId, this quotation's primary key
}
```

and the quotation is then `CONVERTED` — `sq_converted_doc_type = 'SALE_BILL'`,
`sq_converted_doc_id` the bill's `sb_id`, `sq_converted_on` that bill's `sb_created_on` — for
exactly as long as a **live** bill names it. A `DRAFT` bill counts: raising the invoice is what
converts the quote, and posting it only puts that invoice into the books.

Because the answer is derived rather than stamped once:

- an edit that repoints the bill at another quotation, or the bill's cancel, void or delete (a
  draft), hands this one its **pre-conversion** status back — read off the `CONVERTED` step in the
  trail above, so the quote returns to the `SENT` / `ACCEPTED` / `DRAFT` it actually left, and to
  `ACCEPTED` only when no such step is there to read;
- a recompute that agrees with the row writes nothing — no update, no audit row, no trail step;
- only a stamp naming a `SALE_BILL` is ever withdrawn: a quotation moved to `CONVERTED` by hand, or
  converted into something else, is left alone;
- a quotation billed twice keeps naming the **first** live bill raised against it, and stays
  `CONVERTED` until the last of them is gone;
- a bill cancelled, voided or deleted whose quotation is no longer there skips it (`held`); a bill
  save naming such a quotation is refused.

The quotation is read under its row lock (`quotation-lock.ts`), so two bills saved or cancelled
together cannot each miss the other.

**While it is `CONVERTED` it is not edited or deleted.** `POST /create` with its `sqId` and
`DELETE /delete` answer **409 `QUOTATION_CONVERTED`** before anything is written, judged on the
stored status under the same lock. When the last bill goes, both work again.

The status move is logged as a `CONVERTED` step (remark *Converted to sale bill*), and the reversal
as a step back to the earlier status (*Sale bill conversion withdrawn*). Repointing an
already-`CONVERTED` quotation at a different bill rewrites the columns without adding a step: the
status did not move.

**Header grain only.** `sq_converted_doc_id` names one document, and a quotation LINE has no
conversion columns, so a bill's `sbi_src_doc_*` line references are not read here. A quotation whose
bill names it only on the lines is never stamped.

A reference to a quotation that is not there comes back as a **400 on `sbSrcDocId`** — the bill's own
field, not this module's — and fails the bill save with it.

### Response shape

Success responses follow `{ success: true, message, data }` (`QuotationSuccessResponse`), where
`data` is the quotation payload (header fields with date-times serialized to ISO strings, plus
`items[]` and `charges[]` arrays). Errors use `{ success: false, message, errors: [{ field, message }] }`
(`QuotationErrorResponse`), produced by the shared sales helpers rather than by the exception
filter.

### Resolved master names (GET only)

`/get` also returns the display name behind each master id on the header, so the client does not
have to call the lookup APIs to render a stored quotation. They are **read-only** — never accepted
on `/create` — and are `null` on the create/update responses, exactly like the line items'
`sqiItemName` / `sqiUnitName`.

| Response field | Source | Reached by |
| --- | --- | --- |
| `sqCustAreaName` | `sales.area_master.arm_name` | `custArea` relation on `sqCustAreaId` |
| `sqCustAreaDistanceKm` | `sales.area_master.arm_distance_km` | same relation |
| `sqSalesmanName` | `public.employee_master.emp_name` | `salesman` relation on `sqSalesmanId` |
| `sqAgentName` | `sales.sale_agents.sa_name` | separate `findUnique` — `sq_agent_id` has **no FK** |

A soft-deleted or inactive master row still resolves: a stored quotation must keep showing the
area/salesman/agent it was raised under after that master is retired.

Each line item carries the same kind of resolved fields for its own masters, so the client can
render quantity/rate inputs (decimal places, batch behaviour) and group/brand-driven UI without a
second round trip:

| Response field | Source | Reached by |
| --- | --- | --- |
| `sqiItemName` | `inventory.item_master.item_name_en` | `item` relation on `sqiItemId` |
| `sqiBatchConfig` | `inventory.item_master.item_batch_config` | same relation |
| `sqiGroupId` | `inventory.item_master.item_group_id` | same relation |
| `sqiBrandId` | `inventory.item_master.item_brand_id` | same relation |
| `sqiSectionId` | `inventory.item_master.item_section_id` | same relation |
| `sqiCategoryId` | `inventory.item_master.item_category_id` | same relation |
| `sqiUnitName` | `inventory.item_unit_master.unit_name` | `itemUnitConversion` → `unit` on `sqiItemUnitId` |
| `sqiDecimalCount` | `inventory.item_unit_master.unit_decimal_count` | same relation chain |
| `sqiAllowNegativeStock` | three switches — see below | `item` relation plus one company read |
| `sqiGodownId` | `item_price_master.ipm_godown_id`, else `branch_master.br_default_godown_id` | one batched read per `/get` — see below |
| `sqiGodownName` | `inventory.godown_locations.gdl_name` | looked up from that godown |

`sqiAllowNegativeStock` is the **effective** answer to "may this line go below zero", not
`item_master.item_allow_neg_stock` on its own. It applies the same rule `/item-price` applies when
the line is first added (`item-price.lookup.ts`): a **service** item always may, and otherwise it
is blocked only when the godown (`gdl_negative_stock`), the company (`comp_negstk_apl`) **and** the
item (`item_allow_neg_stock`) all say no. Deriving it the same way means a reloaded quotation
guards exactly as the entry screen did while the line was being typed. A company row that cannot be
read is not a "no" — the godown and the item still decide — and a line whose item join is absent
(the create/update responses) answers `null`.

`sqiGodownId` / `sqiGodownName` are the odd pair out: `sale_quotation_item` has **no godown
column** — a quotation neither moves nor reserves stock — so there is nothing stored per line to
resolve. Every line instead carries the godown a **hand-picked line of that item would get from
`/master-lookups/item-price`** (notes 51 — one rule for "no godown chosen yet",
`src/common/utils/sale-line-godown.utils.ts`): the price row's `ipm_godown_id` for the line's unit
(a branch-specific row beating a branch-less one), else the branch's `br_default_godown_id` while
that godown is live. So a quoted line and the same item picked by hand land in the same godown, and
the godown half of `sqiAllowNegativeStock` is that godown's. A line where neither resolves answers
`null` on both fields rather than prefilling a dead location. Sending
them on a save is ignored, like every other resolved field here.
