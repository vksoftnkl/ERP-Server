# Mobile · Shop inward

Meat shop step 8b. Birds go from the store item (LIVE BROILER) to the cutting item (BROILER CUTTING): another name for the same
birds, so the owner sees how many went to the cutting area. A Shop inward **is** a Stock Conversion (Make, menu 43) that makes one
live item from another, 1 kg for 1 kg.

- `POST /api/v1/mobile/shop-inward/save` saves and posts one. `clientUuid` is the entry's id: sent again it answers the posted one,
  before every other check. Scope, rights and date rules are the cleaning's (`../cleaning/mobile-make-scope.ts`). What the page
  shows (`inwards`, `inwardsToday`) comes with `GET /mobile/cleaning/open`.
- Both items must be ticked "Count with weight", the second with the first in its Made from (422 `SHOP_INWARD_NOT_LIVE_ITEMS`).
- Birds and the kg on the scale are always typed. `averageKg` = birds x the kg a bird of the last receipt; the difference is shown,
  never posted.
- The rules of such a Make are the worker's (`StockConversionWorker.inward`), so the desktop keeps them too: birds, kg and value are
  the same on both sides, no packing charge, no stickers.
- Its birds then arrive in the cutting item: a cleaning takes its kg a bird from the last inward (`birdArrivalsSql`).
- `type: "OUTWARD"` = birds back to the store: the same Make the other way round. The request keeps the pair (`fromItemId` store,
  `toItemId` cutting). It needs nothing on the item cards: the paper's use is stored under recipe line `SHOP_OUTWARD_LINE` (9999),
  which is also how every statement tells it from an inward (`IS_OUTWARD`). It is no arrival: no kg a bird is taken from it.
- An inward is cancelled only when no later cleaning, outward or dead entry of its cutting item stands in that godown
  (409 `SCV_CANCEL_OUTPUT_USED`, rule `LATER`). A test's cleaning of its own birds does not count.
