# Mobile · Mortality

Dead birds at any time of the day (meat shop step 8b). An entry **is** a Damage write-off (menu 264) with the number of birds on its
line, the same one a Meat count makes of its dead birds; the shared code is `../meat-count/meat-entry.ts`.

- `GET /api/v1/mobile/mortality/open`: live birds, godowns, Damage reasons for birds (not `SPOILED`; `DEAD` first), today's entries
  (`entriesToday`, the ones typed in a Meat count too). **Never a stock figure.** Create on 264.
- `POST /api/v1/mobile/mortality/save`: saves and posts one. Create and Post on 264.
  - `clientUuid` is the voucher's id: sent again it answers the entry, before every other check; cancelled since = 409 `MEAT_COUNT_CANCELLED`.
  - The time is server now - (sentAt - entryAt), the document date the business day of that time.
  - A later count of the bird in that godown already left these birds out: 409 `MEAT_COUNT_COUNTED_LATER` (rule `MORTALITY`).
  - A kg that is not birds x the kg a bird was typed: only it is checked against the item card (`MEAT_COUNT_KG_OUTSIDE`).
- The next Meat count sees them (`items[].deadSince`) and asks before it writes dead birds of the same bird again.
