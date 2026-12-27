# Mobile · Meat count

The shop app's count of live birds and meat (meat shop step 6). A count **is** a Physical Stock voucher (menu 45,
`svh_count_shift` 1 = shift change, 2 = night; birds in `svi_count`) and dead birds **are** a Damage write-off (menu 264,
reason `DEAD`). This module adds what a phone needs. Phones reach it over plain HTTP (`/mobile/`).

- `GET /api/v1/mobile/meat-count/open?deviceUid=&branchId=`: items (birds, then their meat), godowns, last receipt's kg a bird,
  today's posted counts. **Never a stock figure, under any name.** View on menu 45. Branch pick as `/mobile/cleaning/open`.
- `POST /api/v1/mobile/meat-count/save`: one count of one godown with its dead birds, saved and posted in **one transaction**:
  after a refusal nothing remains, and the same body can be sent again. Only the answer says what it should have been.
  - **Already saved answers first**, by `clientUuid` and `dead[].clientUuid` (they are the voucher ids): after the login, View on
    menu 45, company and branch, before everything else. Only what this phone (`deviceUid`) wrote here and is still POSTED; a
    count the office cancelled since is 409 `MEAT_COUNT_CANCELLED`, any other paper 409 `MOBILE_CLIENT_UUID_REUSED`.
  - **Time**: counted at = server now − (sentAt − entryAt), so a wrong phone clock does no harm. The document date is the
    business day of that time.
  - **Book = the stock at that time** (`stock-voucher/count-at-time.ts`): stock now less every movement with a later time of its
    own. An amended bill, purchase or return keeps the time of its first version (`earlierVersionSql`), so a quantity the amend
    adds counts as before the count: a known limit. The preflight at posting reads the same figure. Dead birds carry the count's own time and are posted first, so they
    are out of the book before the count is compared.
  - **A later count of the same item and godown is already posted**: refused (409 `MEAT_COUNT_COUNTED_LATER`), all covered
    entries at once with their place and the later count. The later count put the stock right already; posting this one behind it
    would take the same shortage twice. Nothing is stored: the phone sends the rest under the same `clientUuid`.
  - **Dead birds entered since the last count** (step 8b, `meat-dead-since.ts`): `/open` gives them as `items[].deadSince`. With
    `confirmDeadAgain: false` a dead-birds entry of such a bird is asked about (409 `MEAT_COUNT_DEAD_ALREADY_ENTERED`), `true` saves
    it. Left out = not asked: app 1.1.0 does not know the question and would drop the count.
  - **No refusal tells the stock**: the engine words its own with figures, so only its code goes out (`withoutFigures`, `meat-entry.ts`); the words
    are in the log.
  - **Kg**: the kg sent stands; null on a bird = birds x the last receipt's kg a bird. Kg a bird is checked against the item card
    only when `weighed` (WARN asks, REFUSE refuses: `meatshop.kg_per_bird_check`).
  - Items are locked, sorted, before any stock is read (`lockItems`).

Refusals: `MEAT_COUNT_*`, `PHY_RIGHT_*`, `ADJ_RIGHT_*`, `MOBILE_*`, `TXN_*`, `STOCK_*`.
