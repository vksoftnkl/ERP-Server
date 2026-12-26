# Customer Master

CRUD API for **customers** — the sales-side party master. Each customer is 1:1 linked to an
account ledger (`acc_ledger_master`) that shares its primary key, so a customer and its ledger
are provisioned and kept in sync together.

- **Base route:** `customers` (API-versioned via `API_VERSION`)
- **Swagger tag:** `Customers`
- **Auth:** Bearer `access-token` (required)
- **Primary table:** `customers` — PK `cusId` (UUID v7)
- **Linked table:** `acc_ledger_master` — shares the customer's `cusId` as its `ledId` (see below)

## Files

| File | Purpose |
| --- | --- |
| [customer.module.ts](customer.module.ts) | Module wiring — imports `AuditLogModule` and `AccountLedgerMastersModule` |
| [customer.controller.ts](customer.controller.ts) | HTTP routes + Swagger docs (`@CacheTTL(1)`) |
| [customer.service.ts](customer.service.ts) | Business logic, persistence, linked-ledger sync, audit logging |
| [customer-exception.filter.ts](customer-exception.filter.ts) | Extends `SalesExceptionFilter`, mapping DB/domain errors to `cus*` field names |
| [dto/save-customer.dto.ts](dto/save-customer.dto.ts) | Single create/update payload |
| [dto/customer-response.dto.ts](dto/customer-response.dto.ts) | Swagger response models |
| [types/customer-api.types.ts](types/customer-api.types.ts) | Payload / response TypeScript contracts |

## Endpoints

| Method | Path | Description |
| --- | --- | --- |
| `POST` | `/create` | Create **or** update a customer, chosen by `cusId` presence. Accepts a single object. |
| `GET` | `/get` | Fetch one customer by `cusId` (required UUID-v7 query param), with related names embedded. |
| `DELETE` | `/delete` | Soft-delete a customer by `cusId` (required UUID-v7 query param). |

### Create / update semantics

- **Omit `cusId` → create; include `cusId` → update** the existing customer.
- On create, `cusName` is required and normalized ([`normalizeRequiredText`](customer.service.ts));
  it becomes both the customer name and the linked ledger's required `ledName`.
- `cusStateName` is required and normalized; `cusStateCode` is trimmed, upper-cased, and must be
  **exactly 2 characters** ([`normalizeStateCode`](customer.service.ts)) **and an active row in
  `fixed.state_codes`** ([`ensureStateCodeExists`](customer.service.ts)) — an unknown code is a 400
  naming `cusStateCode`. `sales.customers` has no foreign key to that table, but the sales
  documents that snapshot the customer's state as their **place of supply** do (`sale_bill`'s
  `fk_sb_pos_state` and its `sale_order` / `sale_quotation` siblings), so a customer saved with a
  code that is not a GST state code (`TN` for Tamil Nadu instead of `33`) could not be billed at
  all — the bill failed on the FK. The code is refused here, where there is a field to name and a
  state list to pick from, rather than at the transaction.
- `cusBirthDate` / `cusMarriageDate` are parsed to dates (invalid ISO strings 400) and
  `cusCollectionDays` defaults to an empty array.
- On create, `cusBilledDate` is set to now and `cusBilledCount` to `1`; on update, `cusBilledDate`
  is refreshed to now and `cusBilledCount` is **incremented**.
- Optional fields are copied only when actually present on the payload
  ([`applyOptionalFields`](customer.service.ts) via `applyPresentFields`); on update, area / group /
  company / price-level ids fall back to the existing row when the key is absent.
- `cusWaOffers` ("Agreed to get offers on WhatsApp") left out keeps the stored value. When it
  changes, either way, the server stamps `cus_wa_offers_on` / `_by`; the same value again keeps the
  first stamp. The customer import never sets it: the permission must come from the customer.
- The whole create and the whole update each run in a single Prisma `$transaction`, so the customer
  write and its linked-ledger write are atomic.

### Linked account ledger (shared PK)

Every customer is backed by a row in `acc_ledger_master` that uses the **same id** as the customer:

- **On create**, the ledger is provisioned **first** via
  `accountLedgerMastersService.createLedgerWithinTx(ledgerDto, tx)`, and the returned `ledId` is
  reused as the new customer's `cusId` — establishing the 1:1 identity link.
- **On update**, if a non-deleted linked ledger exists it is kept in sync via
  `accountLedgerMastersService.updateLedgerWithinTx(ledgerDto, tx)`. This is a **guarded no-op** for
  legacy customers that have no linked ledger.
- The ledger DTO is built by [`buildLinkedLedgerDto`](customer.service.ts): `ledGroupId` is taken
  from `cusAreaId` (the area shares its id with a linked account group), and the remaining shared
  fields are copied through `CUSTOMER_TO_LEDGER_FIELD_MAP` **only when present** on the customer
  payload (e.g. `cusEmail → ledEmail`, `cusGstNo → ledGstinNo`, `cusNotes → ledRemarks`,
  `cusEnableSms → ledAllowSms`, `cusSortOrder → ledSortOrder`, `cusIsActive → ledIsActive`).
- Three statutory fields can't be copied one-to-one, so `buildLinkedLedgerDto` derives them after
  the map (again, only when the payload carries the deciding column):
  - `cusGstType` (free-text `VarChar(30)`) → `ledGstPartyRegType`, matched case- and
    separator-insensitively against `REGULAR` / `COMPOSITION` / `UNREGISTERED`. A value outside that
    vocabulary syncs as `NULL` — the customer keeps its raw text and its save never fails over it.
  - `cusTcsApplicable` and the legacy `cusItcollType` / `cusItcollExempted` pair →
    `ledIsTcsApplicable` / `ledIsTdsApplicable`, which is what
    [`receipt-lines.ts`](../../accountsModule/receipt/receipt-lines.ts) reads to require the TCS and
    `TDS_RECEIVABLE` legs. TCS is on when the flag is set **or** the IT-collection type is `TCS`;
    TDS when that type is `TDS`; `cusItcollExempted = true` vetoes both — the same reading
    [`customer-detail.lookup.ts`](../../master-lookup/lookups/customer-detail.lookup.ts) uses for
    `tcs_customer`.
  - `ledItcEligibility` is **not** synced: it is GST input-credit eligibility
    (`ELIGIBLE` / `INELIGIBLE_17_5` / …, behind `chk_led_itc_eligibility`), and no customer column
    describes it. `cus_itcoll_*` is income-tax collection, a different tax.
- On update, a name collision raised by the ledger write (`ConflictException`, from the ledger's
  company-scoped name uniqueness) is re-surfaced in the customer's vocabulary as a `cusName`
  conflict rather than leaking the `ledName` field.

### Soft delete

- **Soft delete only** — the customer is never hard-deleted. `DELETE /delete` sets
  `cusIsDeleted = true`, `cusIsActive = false`, and stamps `cusModifiedOn` / `cusModifiedBy`.
- Within the same transaction, the **linked ledger is soft-deleted too** (`updateMany` where
  `ledId = cusId`, setting `ledIsDeleted = true` / `ledIsActive = false`) so it can't stay active
  while the customer is logically deleted; a no-op for rows with no linked ledger.
- **Unless the ledger is also a live supplier's** (notes 81): then the ledger is kept and takes the
  supplier's active flag; only the customer row is soft-deleted.

### One party as customer and supplier (notes 81)

A party we sell to and buy from keeps **one ledger**, as in Tally: `cus_id = sup_id = led_id`, a
sale debits the ledger, a purchase credits it, and the statement shows the net.

- **Link create** — `POST /create` with `cusLinkLedId` (and no `cusId`) makes that existing ledger a
  customer. No ledger is created and the ledger is **not written**: no rename, no field sync, and
  no move to the area's group (a supplier's ledger stays under Suppliers). Only the customer row is
  inserted, with `cusId = cusLinkLedId`. `cusAreaId` is still required and stored, for beats and
  area filters.
  - 400 when the ledger is missing, deleted, or not `led_ledger_type = PARTY` (a NULL type is
    accepted when the ledger already backs a live supplier; June 2026 ledgers predate the stamp).
  - 409 (`cusLinkLedId`) when the ledger is already a live customer. A customer row that was
    soft-deleted while the ledger lived on is **restored** in place (audit `update`), because
    `cus_id` is the PK and refusing would block the party for good.
  - Blank (`undefined`, `null`, `''`) name, state, address, contact, region, GSTIN, PAN, Aadhaar,
    company and branch default from the ledger (`CUSTOMER_FIELDS_FROM_LINKED_LEDGER`); so
    `cusName`, `cusStateName` and `cusStateCode` may be left out. A ledger value wider than the
    customer column (`cusEmail`, `cusAadharNo`, `cusRegionName`) is left out rather than cut.
  - The ledger's name is not checked for uniqueness: it is this party's own.
  - `cusLinkLedId` on an update is ignored when it equals `cusId`, 400 otherwise.
- **Edit** — when the ledger also has a live supplier row, the ledger sync keeps the ledger's
  current group (an area change moves the customer's beat, not the ledger) and sets
  `ledIsActive = cusIsActive OR supIsActive`. Other shared fields sync as usual: the last save of
  either master wins. A customer-only ledger still follows `cusAreaId`.

## Validation & business rules

- **Referenced masters must exist and be active** before create/update:
  `cusCompanyId` (when provided), `cusAreaId`, and `cusGroupId` are checked via
  [`ensureCompanyExists`](customer.service.ts), [`ensureAreaExists`](customer.service.ts), and
  [`ensureCustomerGroupExists`](customer.service.ts); a missing/inactive reference yields a 400 on
  the corresponding `cus*` field.
- **Uniqueness** — Prisma unique-constraint violations are mapped to a `409` "Customer already
  exists" against `cusName` ([`throwOnUniqueConstraintError`](customer.service.ts)).
- The exception filter narrows raw errors to `cus*` field names via the regex `\b(cus[A-Za-z0-9]+)\b`.

## Audit logging

Every mutation is audited through `AuditLogService.logEntityChange` (table `customers`, screen
`Customer Master`, screen type `master`), capturing original vs. modified records:

- Create → action `New`; Update → action `update`; Soft delete → action `cancel`.
- The acting user comes from `RequestContextService.getUserId()`, falling back to `DEFAULT_ACTOR`
  (create/update also honor an explicit `cusCreatedBy` / `cusModifiedBy` via `resolveActor`).

## Related names on read

`GET /get` enriches the payload with names resolved from linked masters
([`resolveRelatedNames`](customer.service.ts)): `cusCompanyName`, `cusBranchName`, `cusAreaName`,
`cusGroupName`, and `cusPriceLevelName`.
