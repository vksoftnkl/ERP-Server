# whatsapp — WhatsApp option B, the ERP side

Plan: `Shared/Prathap/whatsapp/whatsapp-plan-v1-2026-11-17.md` §5. Keys: `Shared/Prathap/whatsapp/whatsapp-keys-2026-11-17.md`.
Relay API: `Shared/Prathap/whatsapp/wa-relay-keys-2026-11-17.md`. DB: migration `20261119100000_whatsapp`.

Two documents: the Sales Order confirmation (17/11/2026) and the **Sales Bill** (01/01/2027, plan
`Shared/Prathap/whatsapp/sales-bill-sending-2027-01-01/`), plus the plumbing. Receipts, payment reminders (menu 308, gap / hours, the party statement PDF) and the customer
Message-language / opt-out edits come later. The DB already has everything for them (P1).

Every message goes through VK's **wa-relay** (`WA_RELAY_URL`). This server never holds a Meta token: only
the relay's install key, AES-256-GCM encrypted with `WA_CRED_KEY` (`wa_connection.wac_key_enc`,
`gcm:v<n>:`), never returned (only `keyPrefix`).

## Routes (`/api/v1/whatsapp/*`)

| Route | Right |
|---|---|
| GET connection/get · POST connection/refresh · POST connection/test | 307 View |
| POST connection/activate · connect-start · disconnect · rotate-key | 307 Edit |
| GET settings/get / POST settings/save (on-post ticks: Sales Bill 3 and Sales Order 4, per company: `whatsapp.on_post_types`) | 307 View / Edit |
| POST messages/send (Sales Order, Sales Bill) | Print on 11 / 12; the login's own company |
| GET messages/for-document (may it go, to which number, the last message; writes nothing) | View on 11 / 12; the login's own company |
| POST messages/retry (Sales Order, Sales Bill, test, coupon) | 309 Post; a coupon also its own right |
| POST `/quick-coupons/send` (module sales/quick-coupon) | Print on 328; a birthday or wedding coupon also Create on 329 |
| POST `/occasion-coupons/send` (module sales/occasion-coupon) | Create on 329 |
| GET parties/stopped `?companyId=&partyId=&phone=` | any login, any live company and any ledger of it (a report can show another company); of another than the login's only whether and since when, no numbers, no button |
| POST parties/allow-again | the login's own company; Edit on 10 (customer) or 22 (supplier); one is enough for a party that is both |
| GET log `?companyId=&from=&to=&branchId=&kind=&status=&search=&page=&limit=` (rows of grid 222, totals, cost) | 309 View |
| GET log/export (the same filters, at most 20,000 rows) | 309 View + Export |

## Files

| File | What |
|---|---|
| `wa-store.service.ts` | the wa_connection row, its key, the template mirror, rights (`WA_RIGHT_*`), the caller, IST dates |
| `wa-relay.client.ts` | `/v1/*` over fetch + FormData, 30 s timeout (60 s for `/v1/messages`); every failure → `WaRelayError` with the ERP code |
| `wa-crypto.service.ts` | `WA_CRED_KEY` envelope (GstCryptoService untouched) |
| `wa-connection.service.ts` | activate (409 `WA_ALREADY_ACTIVATED` unless `replace: true` — VK's re-key code), Connect, refresh, disconnect, rotate, test |
| `wa-send.service.ts` | the one send path: connection → order → number → consent → language → log row → PDF → relay → status step |
| `wa-after-post.service.ts` + `hook/wa-post-hook.ts` | WhatsApp on Post: a global hook the SO post calls AFTER its commit; never throws |
| `wa-events.service.ts` | pull + apply relay events (STATUS by rank, TAP, typed STOP), cursor in the same tx, lease |
| `wa-poller.service.ts` | 10 s tick: pulls when due (60 s / 10 s fast window / 5 min back-off), SENDING sweeper, daily retention |
| `wa-log.service.ts` | the WhatsApp Log: grid 222's own SQL, bound, read-only pool; totals and cost over every matching row |
| `wa-messages.service.ts` | hand send + retry (one transaction: document locked, every message to that number judged) |
| `wa-document.service.ts` | GET messages/for-document: what the send box and the bill's status line show |
| `wa-offer.service.ts` + `wa-offer.rule.ts` | coupons: every check, the log row, the last look before the relay, the list in the background |
| `wa-stop.service.ts` | typed STOP by number (`wa_stopped_number`): kept, shown, Allow again |
| `wa-consent.ts` | the readers `isStopped` / `stoppedNumbers`, for other modules too; takes `cus_wa_offers` off (typed STOP, Meta 131050), only customers of the company or shared, with history |
| `wa-settings.service.ts` | whatsapp.* company settings, the "WhatsApp on Post" list `whatsapp.on_post_types` among them |
| `wa-phone.ts`, `wa-language.ts`, `wa-status.ts`, `wa-doc-facts.ts` | pure helpers (jest) |

## Rules worth knowing

- **Right, then company, then the rest** (31/12): every 307 route, the log and `messages/send`, `for-document`, `retry` refuse a `companyId` that is not the
  login's (403 `AUTH_COMPANY_NOT_ALLOWED`, no detail).
- **Test text** `nex_test_v1` (UTILITY, no blanks) in the company's language, else English. Not approved: 200, a FAILED row, `WA_TEMPLATE_NOT_APPROVED`.
- **Grid 222** is closed on `/configured-grid-sql/run` (404). Cost = each Delivered or Read row's own rate and GST; only the sums are rounded.

- **Offline = fail at once** (Q12): no queue, no HELD. A relay that cannot be reached → row FAILED
  `WA_RELAY_UNREACHABLE`; the operator resends from the log (`/messages/retry`).
- **Send on Post never blocks or rolls back the post**: `SaleOrderLifecycleService.post / saveAndPost` call
  `WaPostHook.fire` after `$transaction` returned, only when THIS call confirmed the order (`confirmedNow`).
  Steps 1–6 run before the answer (`whatsapp: {wmlId, accYear, status: SENDING|SKIPPED|FAILED|NOT_CONNECTED}`);
  the PDF and the relay call run after it. `waOnPost` in the post body: absent = the company's
  `whatsapp.on_post_types` (a JSON list of voucher type ids, e.g. `[4]`; COMPANY, else GLOBAL, else `[]`; review S7),
  false = not this one, true = send.
- **Sales Bill (01/01/2027)**
  - By hand nothing is written for a refusal: no number 409 `WA_NO_NUMBER`, not a mobile number 400 `WA_BAD_NUMBER`, both field `phone`.
    By itself: no number = no row at all; a bad number, STOP or an e-invoice not made = one SKIPPED row.
  - E-invoice not made (`einvoicePending` in `wa-doc-facts.ts`): 409 `WA_EINVOICE_PENDING` unless `confirmWithoutIrn`; never by itself.
    With `sales.print_before_einvoice` = STOP: 409 `WA_EINVOICE_STOP`, no way round (`sales/posting/print-before-einvoice.ts`, the rule of the print).
  - Repeat: 409 `WA_ALREADY_DELIVERED`; field `changed` when the bill was edited since. The bill's revision is kept in `wml_params`
    (`$docRevision`, never sent).
  - A yes (`confirmResend`) counts for what had gone when the request came in: of several at one moment one goes, the rest are asked again.
  - Right before the relay the bill is read again: cancelled → FAILED `WA_DOC_CANCELLED`; edited since its PDF was made →
    FAILED `WA_DOC_CHANGED`, may go again.
  - The history step locks the bill row first, as post / cancel / amend do, so two steps never take one `tsl_seq_no`. A writer
    without that lock (e-invoice steps, any step of an order) can still clash: the step is tried once more, then only logged.
  - A child voucher type follows the tick of Sales Bill (3). The walk-in is judged with the bill's own PC.
  - The hook is ready (`docType: 'SALE_BILL'`); `BillLifecycleService` and the phone's upload do not call it yet (`hook-later.md`).
- **Mobile number (01/01/2027)**, `wa-phone.ts`; the rule with examples is in `server-keys.md` of the Sales Bill plan, and NexERP has the same.
  - `readPhone`: what a person typed or a card holds, before every send. 10 digits [6-9], also after 0, 91, +91, 0091; foreign only with + and a real country code.
  - `phoneFromDigits`: Meta's number (a typed STOP), as it is. `typedForm`: a number of our log, for Send again.
  - `normalisedOrNull`: to match a STOP with cards. Wider on purpose: a foreign number without + gets no message but keeps its STOP.
  - `stopKey` / `stopNumber`: `wa_stopped_number` takes 11 digits at least (`ck_wsn_phone`); a shorter foreign number is kept with zeros in front.
  - `normalisePhone`: the wide reading Price List still uses for its chat button.
- **PDF**: `PrintRenderService.renderForWhatsApp` — purpose SALE_ORDER / the bill voucher type's own, assignment WHATSAPP → PDF → PRINT,
  one copy, PDF, **no print_log row**. Design: `docs/print-templates/sale-order-a5/` (deploy needs the user's OK).
- **Statuses** apply by rank (SENDING < SENT < FAILED < DELIVERED < READ), each time set once: any order, idempotent.
- **Poller** runs only on a main server (not `CLOUD_SYNC_ENABLED`), only with `WA_CRED_KEY` + `WA_RELAY_URL` set,
  off under `NODE_ENV=test` unless `WA_POLL_IN_TEST=1`; a DB lease on wa_connection keeps the two dev APIs apart.
- **May have gone (31/12)**: no clear answer from the relay (cut connection, time-out, an answer that cannot be read, its own
  failure) or a row the sweeper found: an order or a test is FAILED with `WA_MAYBE_SENT` in `wml_error_code`, a coupon as above.
  A later SENT / DELIVERED / READ / FAILED event replaces it (`isUnsure`); a clear failure is lifted by DELIVERED / READ only.
- **Coupons (27/12)**: kind COUPON, `wml_src_doc_type` COUPON + `lcp_id`, no PDF, no status step, rate `whatsapp.rate_per_offer`.
  - One coupon goes once. `prepareCoupon` locks the coupon, looks at its log rows and writes SENDING; a refusal writes nothing.
  - `wml_sending_on` of a coupon = given to the relay. Set by `claim()` right before the call, after consent and coupon are
    read again. Never set: the sweeper gives `WA_SEND_INTERRUPTED` and it may go again. Set and no clear answer: the row stays
    SENDING until an event settles it, or the relay is asked. An order or a test: `WA_MAYBE_SENT` at once.
  - **Asking the relay** (`settle`, `GET /v1/messages/by-ref/:wmlId`): rows given to it over 2 minutes ago, by the sweeper every
    minute and by a press. Never started there: FAILED `WA_RELAY_ERROR`, may go again. ACCEPTED: SENT. REFUSED: Meta's reason.
    UNCONFIRMED, no answer or an older relay: after 10 minutes `WA_OFFER_NOT_SURE`, not sent again unless the relay can still
    tell (7 days; it forgets after 35). A row older than the install key is not asked: it may have been another shop.
  - Meta 131049 / 131066: no offer to that customer for 24 hours. 131050 counts for the NUMBER (`offersOffNumbers`, from the
    log): it takes the yes off every customer with it and blocks until a later yes (`cus_wa_offers_on`). It is about offers only.
  - The same requestId again: a coupon whose row was left waiting by a stopped server (SENDING, `wml_sending_on` empty, in
    nobody's line here) gets a new row; the old one is given up first, so `claim()` of whoever still has it finds nothing.
  - Right: Create on 329 for a birthday / wedding coupon, else Print on 328, whatever screen or log it is sent from.
  - `prepareCoupon` runs under a lock per company: it reads through `tx` only. What it needs besides comes from `ready()`.
  - The words of 131049 / 131050 are for coupons (`waOfferMetaCode`); an order shows `WA_META_OTHER`, as before.
  - Never a coupon number or a phone number in the server's log.
  - The Copy code button gets the number without its hyphen; the text keeps it.
  - Nothing is sent by itself: `coupon.occasion_send_mode` = AUTO is not built.
- **STOP (28/12)**, plan `Shared/Prathap/sales/coupons/step7-whatsapp/allow-again/plan.md`. Stopped = the number has an open row in
  `wa_stopped_number` (per company, whoever has the number, known to us or not) OR the party's ledger has `led_wa_all_off_on`.
  - `WaSendService.deliver` looks it up as the last thing before `relay.send`, for every message; nothing else calls `relay.send`.
    `prepareDocument` / `prepareTest` / the coupon checks look before that, for a clear refusal. A failed look-up = not sent.
  - A stopped number is refused, never replaced by another phone of the customer. The walk-in's ledger date does not count.
  - Other modules: `isStopped(client, companyId, phone, partyId)`, numbers by `normalisedOrNull`. The desktop's chat buttons ask
    `parties/stopped` first.
  - `wml_reply` STOP_ALL on the last message is for the WhatsApp Log only. Never decide by it.
  - Allow again closes the rows of the party's numbers and clears his date, and the date of others with a number it closed unless
    another number of theirs is still stopped. Only his date there: his numbers get a closed row. A STOP that arrives late is
    ignored when it is not newer than one taken back, or typed 5 minutes (`WA_STOP_CLOCK_MS`) before `wsn_allowed_on`; else he
    stays stopped, for the relay's clock is not ours. Not touched: the offers tick, Stop reminders, 131050, other companies' rows.
- Relay states map onto `ck_wac_state`: NEW / ACTIVE → ACTIVATED, CLOSED → SUSPENDED; a revoked key → SUSPENDED.
- **Review fixes (18/11):**
  - S3: `/v1/messages` waits 60 s. A relay 504 `RELAY_SEND_UNCONFIRMED` leaves the row **SENDING** (no "No internet",
    no retry while SENDING); the event poll settles it and files its status step, or the sweeper fails it after 10 min.
    A status that wins over a FAILED clears the error fields.
  - S4: `/messages/retry` in one transaction, under a lock per document (`lockDocument`, `/messages/send` too; a test: the chain's
    first row). It looks at every try of the chain and every message of that document to the same number: SENDING is refused;
    SENT, DELIVERED, READ (`WA_ALREADY_DELIVERED`) and may-have-gone (`WA_MAYBE_SENT`) need `confirmResend`. `/messages/send`
    judges the same way (01/01/2027; before, it refused only while one was SENDING).
  - S5: a number typed in the send popup is marked in `wml_params` (`$typedInPopup: true`, never sent) and a retry
    passes it as the popup number again.
  - N5: the poll lease is not re-entrant, 300 s, and a pull starts no page after 120 s.
  - N6: the SENDING sweeper files WHATSAPP_FAILED on the document. Every send files at most one step per `wml_id`.
