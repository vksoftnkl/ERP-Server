# Mobile · Cleaning

The shop app's cleaning entry (meat shop step 4). A cleaning **is** a Stock Conversion (Make, menu 43); this module adds only
what a phone cannot know: its device, company, branch and accounting year. Phones reach it over plain HTTP (`/mobile/`).

- `GET /api/v1/mobile/cleaning/open?deviceUid=` — `company`, `branch`, `today`, `accYear`, `canSave`, `setup` and `day`
  (the shapes of `/stock/cleaning/setup` and `/day`). View on menu 43. The branch is the login's own. A login without one gets
  `branch: null` and `branches` of every active company to pick from ("Branch (Company)"), and sends its pick as `branchId`; the company's default branch is never guessed.
- `POST /api/v1/mobile/cleaning/save` — saves and posts one cleaning. Create (Edit when `clientUuid` names a draft) and Post on
  menu 43. `clientUuid` is the entry's id, so the same save sent again answers the posted entry and writes nothing.
  `companyId` / `branchId` are the ones `/open` gave when it was typed: a login of another branch since then does not move it.

Refusals: `MOBILE_DEVICE_*`, `MOBILE_BRANCH_*`, `MOBILE_NO_FISCAL_YEAR`, `SCV_*` (409 `SCV_COUNT_KG_OUTSIDE`,
`SCV_LOSS_ABOVE_ALLOWED`, `SCV_PRICE_BELOW_COST` can be confirmed), `TXN_DATE_*`, `STOCK_*`.
