# Price List (Reports › Price List, menu 317)

Plan: `Shared/Prathap/inventory/price-list/plan-price-list-2026-12-14.md` (P1 = §5). Read-only report, plus its
templates (`inventory.price_list_template`) and its Sent log (`inventory.price_list_sent`).

## Rights (menu 317)
Every route checks VIEW first (403 `PRICE_LIST_RIGHT_VIEW`). The other rights:
- EXPORT: `/export`;
- POST (Send): `/sent/record`;
- PRINT or POST: the print providers (the staff copy needs PRINT);
- CREATE / EDIT / DELETE: the templates;
- OVERRIDE: Cost and Min. Without OVERRIDE they are left out of every answer (including Excel); this is not a refusal.

## The run
`POST /run` reads every step in bulk, one query each, inside ONE read-only REPEATABLE READ snapshot (custom plans, JIT off):
- scope;
- levels;
- products, with group / brand / category subtrees walked by parent id;
- units;
- price rows;
- tax;
- the customer's rates;
- qty slabs;
- the change log;
- stock;
- schemes.

It builds the rows in `Prisma.Decimal` (`price-list.build.ts`, pure) and keeps them in `PriceListRunStore`:
- the store is process memory;
- a run lives 15 minutes idle, and each read renews it;
- caps: 4 runs per user, 40 runs and 100,000 rows in all;
- a run answers its own user only (410 `PRICE_LIST_RUN_EXPIRED` otherwise).

`/rows`, `/item`, `/export`, the print providers and `/sent/record` all read that run.

- **Levels.** `fixed.price_levels`: active, not admin, ids 1–4 (A–D). A customer's `cus_price_level_id` and a scheme's `prm_price_level_id` are matched by id.
- **Prices.** The headline row per unit (`resolveEffectivePrice`, `HEADLINE_KEY`):
  - With GST: the stored price.
  - Without GST: the `_wot` column, or derived from the stored price when that column is 0.
  - **Ahead:** a later headline row that changes a level.
- **Customer rate.** The bill's rate at qty 1:
  - start from the level price, less `cust_item_rates.csr_disc_qty` (levels 1–4 only);
  - then, when `sales.apply_qty_prices` is on, the first ranked slab holding qty 1, only when it is lower.
  - Parity with `GET /master-lookups/item-price` `sales_price` is proven live.
- **Schemes.** `price-list.schemes.ts` is a read-only TS copy of `NexERP/src/shared/promotions/promotion_rules.cpp`.
  - Listed schemes: the phone app's filter, plus the dates on As on, the branch, the customer, and the list's levels.
  - Numbered: item schemes by name, then bill schemes.

## Printing (`settings/print-render/data/providers/price-list.providers.ts`)
Providers:
- `reports.price_list.head`;
- `.rows`;
- `.schemes`;
- `.compact_rows` (prompts `lines_first` / `lines_per_half`);
- `.staff_rows`.

How a print finds its run:
- `docId` is the company.
- Prompt `run_id` reads the run on screen.
- With no `run_id` (the designer preview), one default run is built: the login branch, today, the defaults.

What each provider carries:
- The customer providers carry no stock, cost or min key; the spec proves it.
- A refusal reaches the render as PROVIDER_FAILED with the message `CODE: sentence`.

## Grids
These grids are served here and refused on `/configured-grid-sql/run` (`GRIDS_SERVED_ELSEWHERE`):
- 238: `/sent`;
- 239: `/templates`;
- 240: `/send/customers`.
