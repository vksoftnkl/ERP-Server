# clock — PC / server / internet clock checks (txn date rule P0)

Plan: `Shared/Prathap/admin/txn-date-rule/plan-txn-date-rule-2026-12-03.md` rev 2.1 §4.2 / §4.3
(TD-06 … TD-11, decisions 13, 18, 40, 41, 53, 58, 59, 62).

## Files

| File | What |
|---|---|
| `clock.service.ts` | `judgePcTime`, `readServerClock`, `judgeServerClockAtLogin`, `raiseMark`, `checkInternetTime`, `reset`, `settings`. |
| `clock-skew.interceptor.ts` | Global (`APP_INTERCEPTOR` in AppModule): every POST / PUT / PATCH / DELETE except `/auth/*` and `/clock/*`. |
| `clock.controller.ts`, `dto/clock.dto.ts` | `GET /api/v1/clock/time` (public), `POST /api/v1/clock/reset`. |
| `server-role.ts` | `SERVER_ROLE` → SITE / LIVE (missing = SITE + one boot warning). |
| `clock.errors.ts` | `AUTH_CLOCK_SKEW`, `TXN_CLOCK_BEHIND_LAST_ENTRY`, `CLOCK_RESET_NOT_SUPER_ADMIN`, `CLOCK_RESET_REASON_REQUIRED`. |

## Settings (GLOBAL, cached 60 s)

`system.clock_check` OFF / WARN / BLOCK (default WARN), `system.clock_limit_minutes` (10),
`system.clock_internet_check` (true).

## PC time

Only the `X-Client-Time` header (UTC `Z`). Absent or unreadable = not judged. Off by more than
the limit: BLOCK → 403 at login / 422 on a write, `AUTH_CLOCK_SKEW` source=pc (params pcTime,
serverTime, minutes); WARN → a WARNED `clock_event` row (on writes at most once per user per hour).

## The server clock mark (`public.server_clock_mark`, one row 'SITE')

Read inside a document's transaction (TxnDateService rule 1) and at login. Raised only after the
request ended — after the login answer is built and in the interceptor's `finalize()` (also on a
refused request) — in its own statement, at most once a minute per process, never lowered
(`WHERE scm_last_seen_at < now() - 1 minute`). Behind = mark > now() + limit. At login in BLOCK a
SUPER ADMIN gets `clockStop`, anyone else 403. `POST /clock/reset` (SUPER ADMIN read from
user_master, a reason of 10+ letters) lowers it to now() and logs MARK_RESET.

## Internet time

At login, SITE + `CLOCK_INTERNET_URL` + the setting on + not OFF: one GET (3 s), the body's
`data.epochMs` (else the Date header), cached 10 minutes. A certificate-date error is retried once
without the certificate check. Off by more than the limit: BLOCK → 403 `AUTH_CLOCK_SKEW`
source=internet (a SUPER ADMIN is let in, ALLOWED row); WARN → WARNED. No answer = skipped.

## LIVE

No mark read or raised, no `clock_event` row (the app log keeps the line), reset answers nulls.

## Env

`SERVER_ROLE` (SITE | LIVE; P0 runs as SITE when missing), `CLOCK_INTERNET_URL` (the live API's
`/api/v1/clock/time`; empty = no internet check).
