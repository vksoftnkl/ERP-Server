# Mobile · Test average

Meat shop step 8b. A few birds are weighed alive, cleaned and weighed again, to compare the day's cleanings with. A test is real
stock: a Shop inward and a cleaning of the same birds, both marked `scv_is_test`. It shows its figure and warns about nothing.

- `POST /api/v1/mobile/yield-test/save`: both papers in **one transaction**, or neither (`StockConversionService.saveTogether`). Each is
  built by its own service, so the rules are theirs. `clientUuid` = the cleaning's id, `inwardUuid` = the inward's. Sent again it
  answers the posted test before every other check.
- A shop with one live item sends no `inwardUuid` and no `fromItemId`: only the cleaning is posted. A bird that is made from another
  one needs them (422 `SHOP_INWARD_NOT_LIVE_ITEMS`, field `fromItemId`).
- The cleaning names its inward in `scv_link_src_*`. To undo a test: cancel the cleaning, then the inward (the other way round is
  refused, `SCV_CANCEL_OUTPUT_USED` rule `TEST`).
- Tests are in stock, in the day's totals and in the Meat Day Report. They are left out of the "day %" they are compared with, and
  of the kg a bird of later cleanings (`birdArrivalsSql`).
- `GET /mobile/cleaning/open` gives the last 10 test days (`tests[]`).
