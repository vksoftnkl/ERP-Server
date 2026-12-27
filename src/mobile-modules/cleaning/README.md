# Mobile · Cleaning

The shop app's cleaning entry (meat shop step 4). A cleaning **is** a Stock Conversion (Make, menu 43); this module adds only
what a phone cannot know: its device, company, branch and accounting year. Phones reach it over plain HTTP (`/mobile/`).

- `GET /api/v1/mobile/cleaning/open?deviceUid=` — `company`, `branch`, `today`, `dayStart`, `accYear`, `canSave`, `setup` and `day`
  (the shapes of `/stock/cleaning/setup` and `/day`). View on menu 43. The branch is the login's own. A login without one gets
  `branch: null` and `branches` of every active company to pick from ("Branch (Company)"), and sends its pick as `branchId`; the company's default branch is never guessed.
  `today` is the branch's business day, not the calendar day; `dayStart` is its cut-off 'HH:MM' (`till.day_cutoff`, default '04:00'), so a phone offline works out the same day.
  `setup.items[].stock[].kg` is **always null** here (step 6: whoever counts must not read the stock on this page); the rows stay,
  the godown with the most of the bird first. The desktop's `/stock/cleaning/setup` still answers the kg.
  Step 8b: `inwards` (which bird can be moved into which other live item, `stock[].kg` null) and `inwardsToday`. Both are empty in
  a shop with one live item. A Shop inward is never in `setup.items` or `day`.
  `tests`: the last 10 days with a test average (`../yield-test`), beside that day's other cleanings; `day.rows[].isTest`.
- `POST /api/v1/mobile/cleaning/save` — saves and posts one cleaning. Create (Edit when `clientUuid` names a draft) and Post on
  menu 43. `clientUuid` is the entry's id, so the same save sent again answers the posted entry and writes nothing.
  - **Already posted answers first**: after the login, before the phone, branch, rights, cleaner, bird and date checks. The entry
    is found by id, company and branch in whatever accounting year it was posted, so no year has to be worked out for it. A
    cancelled entry is refused (409 `SCV_NOT_DRAFT`), a draft is updated and posted.
  - **It stays a cleaning**: `inputItemId` must be ticked "Count with weight" (422 `SCV_INPUT_NOT_COUNTED`) and be in `itemId`'s
    active Made from (422 `SCV_CHOICE_NOT_LISTED`, rule `CLEANING`), else the desktop's rules would post a plain Make without the
    birds. It is sent on as the picked input, for a meat whose Made from offers several birds.
    An `itemId` that is a live bird itself is a Shop inward and refused here (422 `CLEANING_OUTPUT_IS_LIVE`).
  - **Cleaner**: a person of the entry's company, or of no company; one who has left (inactive) is fine.
  - **Date**: judged kind `MOBILE` through `ScvSaveOptions.phone`, which no request body can set: its own date up to
    `system.mobile_doc_max_days` (7) back without the Change date right (422 `TXN_MOBILE_DATE_TOO_OLD`). A future day, locked books
    and a closed year are refused. A closed till day does not refuse it (`noTill`): a cleaning takes no money.
  - **Time** (step 6): `entryAt` (Save pressed) and `sentAt` (now), both on the phone's clock, give the entry its own time:
    server now − (sentAt − entryAt). A meat count taken before or after it needs that. Without both, the time it arrives.

  `companyId` / `branchId` are the ones `/open` gave when it was typed: a login of another branch since then does not move it.

Refusals: `MOBILE_DEVICE_*`, `MOBILE_BRANCH_*`, `MOBILE_NO_FISCAL_YEAR`, `SCV_*` (409 `SCV_COUNT_KG_OUTSIDE`,
`SCV_LOSS_ABOVE_ALLOWED`, `SCV_PRICE_BELOW_COST` can be confirmed), `TXN_DATE_*`, `TXN_MOBILE_DATE_TOO_OLD`, `STOCK_*`.
