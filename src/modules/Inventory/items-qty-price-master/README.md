# Items Qty Price Master

CRUD for `inventory.item_qty_price` (`ItemQtyPrice`) — quantity/date price slabs per
item + unit, optionally scoped by company, branch, party and price level.

## Slab model

- `iqp_from_qty` is the **inclusive** lower bound; `iqp_to_qty` is the **exclusive**
  upper bound (`null` = "& above"). The service rejects `iqp_to_qty <= iqp_from_qty`.
- `iqp_price_mode` (`Char(1)`): `P` = discount by %, `R` = flat off by qty, `F` = fixed
  price. Defaults to `P`.
- `iqp_effective_from` (required) / `iqp_effective_to` (`null` = open-ended) date window.
  The service rejects `iqp_effective_to < iqp_effective_from`.

## Endpoints (versioned, bearer auth)

- `POST /item-qty-prices/create` — accepts an **array** of rows; each element is created,
  or updated when it carries an `iqp_id`. The whole batch runs in one transaction.
- `GET /item-qty-prices/get` — with `iqp_id` returns a single row; otherwise returns a
  filtered, paginated list. Filters: `iqp_item_id`, `iqp_item_unit_id`, `iqp_company_id`,
  `iqp_branch_id`, `iqp_party_id`, `iqp_price_level`, `iqp_is_active`, plus
  `search`/`page`/`limit`. Uses an admin-configured grid when one exists, else a Prisma
  fallback ordered by item → unit → lower bound.
- `DELETE /item-qty-prices/delete` — soft-deletes by `iqp_id` (query param or body), single or
  array, all-or-nothing. Not a toggle: 409 when a slab is already deleted (notes 70 C1).
- `POST /item-qty-prices/restore` — same payload; 409 when a slab is not deleted or a live slab now
  holds its key.
- One live slab per (item, unit, company, branch, party, level, from, to, effective-from) —
  `uq_iqp_slab`, NULLS NOT DISTINCT (notes 70 D7): a re-POST is a 409, not a second slab.
- Notes 139 A4, checked in the service:
  - `iqp_item_unit_id` must be a live unit row **of `iqp_item_id`** — 400
    `ITEM_QTY_PRICE_UNIT_NOT_OF_ITEM` (the foreign key alone accepted another item's unit).
  - The mode's own figure is required — P `iqp_disc_pct`, R `iqp_flat_off`, F `iqp_price` — 400
    `ITEM_QTY_PRICE_VALUE_REQUIRED`; an update that omits it is judged on the stored one.
    `iqp_disc_pct` is at most 100 (DTO 400 `VALIDATION_MAX`).
  - No two live slabs (inactive included) of one item, unit and scope may share a qty on a shared
    date: `[from, to)` against `[from, to)`, dates inclusive, NULL bounds open — 409
    `ITEM_QTY_PRICE_OVERLAP`, field `<index>.iqp_from_qty` in a batch, `iqp_id` on a restore. A
    batch is judged after all its rows are written, under one advisory lock per item, so a ladder
    re-cut in one save passes.

## Rights and the slab rules (plan 2026-11-05 §4.3, since 2026-11-06)

Every route checks the caller's `user_menus` flags on menu 244 (Qty-wise Prices), no SUPER ADMIN
bypass: `/get` VIEW, `/create` CREATE for a row without `iqp_id` and EDIT for a row with one,
`/delete` and `/restore` DELETE — 403 `ITEM_QTY_PRICE_RIGHT_<RIGHT>`. `/create` also refuses a
price level (after the save: sent, else stored) that is not blank or an ACTIVE level 1–4 of
`fixed.price_levels` (422 `ITEM_QTY_PRICE_LEVEL_NOT_SELLING`, C6 / Q12: levels 5 / 6 / 7 are not
selling levels), and a slab for all branches (branch blank) from a user type that is not HQ (403
`ITEM_QTY_PRICE_CHAIN_HQ_ONLY`, Q9). The routes are no longer cached (`@CacheTTL` dropped): the
HTTP cache key ignores the user, so a cached answer would pass a caller the right refuses.

Review fixes (2026-11-06):
- `/create` reads its CREATE / EDIT rights off the RAW body before validating it
  (`assertSaveRightsOfBody`), so a caller without them gets 403 before any 400; `/delete` and
  `/restore` check DELETE before the payload. An allowed caller's answers are unchanged.
- D16: a user type that is not HQ creates, changes, deletes and restores only slabs of its OWN
  branch — the request context's branch (the token's `branch_id`, the registered device's; never
  a body field). A change needs the stored branch AND the branch after the save to be it. A
  session with no device branch owns none. 403 `ITEM_QTY_PRICE_OTHER_BRANCH`, field
  `<index>.iqp_branch_id` (`/create`), `iqp_id` / `<index>.iqp_id` (`/delete`, `/restore`).
  `CHAIN_HQ_ONLY` (branch blank) is checked first and stays.
- `save(rows, tx, { fieldPrefix })` files every row refusal under `<prefix><index>.<field>`
  (save-with-rates passes `slabs.`); without it `/create` answers exactly as before.
- `judgeSlab` skips a slab whose own level is not an active selling level (no bill applies it).
- Test fixes 2026-12-03: `slabValueErrors` / `assertSlabValues` — a sent `iqp_disc_pct` below 0,
  or 100 or more (review R2), is 422 `ITEM_QTY_PRICE_PCT_RANGE` (a % off takes 0 to below 100),
  a sent `iqp_flat_off` / `iqp_price` below 0 is
  422 `_VALUE_NEGATIVE` (the writer checks each row too; the DTO no longer bounds them).
  `assertOwnCompanySlabs` / `assertOwnCompanySlabIds` (`…Of` on `/create`, `/delete`,
  `/restore`, by the login's company): a slab of another company — stored, or after the save — is
  403 `AUTH_COMPANY_NOT_ALLOWED` (rule `OTHER_COMPANY_SLAB`); company-blank slabs are every
  company's. `readStoredSlabs` carries `companyId` / `companyName`.
  S3b `assertSlabBranchesOfCompany` (`…Of` on `/create`, by the login's company): a slab added or
  changed with a branch names a branch of its company (company blank: the request's) — 403
  `AUTH_BRANCH_NOT_ALLOWED` (rule `SLAB_BRANCH_OF_COMPANY`, field `<i>.iqp_branch_id`); a slab
  sent unchanged (`sameSlabFigures`) is not judged; deletes / restores never are.
  Review fixes 2026-12-03: R1 `slabOwnerCompany` — a company-blank slab on a branch is that
  branch's company's (`readStoredSlabs` carries `branchCompanyId` / `branchCompanyName`); S3
  judges the stored slab by it (company and branch blank stays every company's). R2 a % off of
  100 is `ITEM_QTY_PRICE_PCT_RANGE` too. R3 `assertItemsVisible` (`assertItemsVisibleOf` on
  `/create`, `assertSlabItemsVisibleOf` on `/delete` / `/restore`): the item must be live and
  the login's company's (or shared), and its branch's when the login has one — 404
  `LOOKUP_ITEM_NOT_FOUND` with `itemId`, before S3. `branchesById` reads branch_master by id.
  R5 `dayOfInput` (`qty-slab.rules.ts`): a sent date as the day the writer stores.

`save(rows, tx)`, `softDelete(ids, tx)` and `restore(ids, tx)` run in a caller's transaction —
Qty-wise Prices' `save-with-rates` (`Inventory/item-qty-rates/`). `qty-slab.rules.ts` is the pure
slab rule (filter, rank, pick, price, judge) shared with `/master-lookups/item-price`'s
`qty_slabs` and the Qt port.

## Resolved names

The payload carries the display name for each foreign key alongside its id, resolved via
Prisma joins on the GET (`getById` + Prisma-fallback list) and save paths:
`iqp_item_name`, `iqp_unit_name`, `iqp_company_name`, `iqp_branch_name`,
`iqp_price_level_name`, `iqp_party_name`. `iqp_item_unit_id` stores an `iuc_id`, so
`iqp_unit_name` is the underlying `item_unit_master.unit_name` reached through
`item_unit_conversion`. Names are `null` when the relation is empty or when the list is
served from an admin-configured grid (whose columns come from its own SQL).

## Notes

- Soft delete via `iqp_is_deleted`; all reads scope to `iqp_is_deleted = false`.
- `iqp_created_by` / `iqp_modified_by` resolve from the request body, then the
  request-context user id, then the nil-UUID sentinel.
- Every mutation is audit-logged inside its write transaction.
- The DB-level `CHECK` constraints and the `EXCLUDE`/no-overlap and partial-lookup
  indexes on this table are enforced by the database, not by this module.
