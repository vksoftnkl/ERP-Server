# User Administration

CRUD API for **application users** — their login credentials, profile, login/edit
capabilities and user **type**, together with each user's per-menu **permission**
assignments (view / create / edit / delete / print / export).

- **Base route:** `user-administration` (API-versioned via `API_VERSION`)
- **Swagger tag:** `User Administration`
- **Auth:** Bearer `access-token` (required — the controller was `@Public` until notes 125 §3, so
  an anonymous caller could create users; both clients send the login token on these routes)
- **Primary table:** `user_master` (`public` schema) — PK `usrId`
- **Nested table:** `user_menus` (`public` schema) — PK `umId`, FK `umUserId → usrId`, unique `(umUserId, umMenuId)` (`uq_user_menus_user_menu`)

## Files

| File | Purpose |
| --- | --- |
| [user-administration.module.ts](user-administration.module.ts) | Module wiring — imports `AuditLogModule`; registers the controller, service, and exception filter (service is **not** exported) |
| [user-administration.controller.ts](user-administration.controller.ts) | HTTP routes + Swagger docs |
| [user-administration.service.ts](user-administration.service.ts) | Business logic, persistence, password hashing, menu replacement, audit logging |
| [user-administration-exception.filter.ts](user-administration-exception.filter.ts) | Maps DB/domain errors to the module's error shape (matches `usr*` / `um*` field names) |
| [dto/save-user-administration.dto.ts](dto/save-user-administration.dto.ts) | Create/update payload (`SaveUserAdministrationDto` + nested `SaveUserMenuDto`) |
| [dto/user-administration-response.dto.ts](dto/user-administration-response.dto.ts) | Swagger response models |
| [types/user-administration-api.types.ts](types/user-administration-api.types.ts) | Payload / response TypeScript contracts |
| [types/user-administration.enum.ts](types/user-administration.enum.ts) | App-layer enum (see below) |

## Endpoints

| Method | Path | Description |
| --- | --- | --- |
| `POST` | `/create` | Create **or** update a user (by `usrId` presence) with menu permissions. |
| `GET` | `/get` | Fetch one user by `usrId`, including all active menu permissions and resolved company/branch names. |
| `DELETE` | `/delete` | Soft-delete a user and all their menu assignments by `usrId`. |

`usrId` on `/get` and `/delete` is validated as a **UUID v7** query parameter
(`ParseUUIDPipe({ version: '7' })`). The controller carries `@CacheTTL(1)`.

### Create / update semantics

- **Omit `usrId` → create; include `usrId` → update** the existing user
  ([`save`](user-administration.service.ts) branches to `createUser` / `updateUser`).
- Each write runs in a single `$transaction` (user row + menu replacement + audit entry).
- Optional profile fields are applied only when **present** in the payload
  (`applyOptionalUserFields`); an omitted key leaves the stored value unchanged.
- `usrDisplayName` is nullable in the DTO but the column is `NOT NULL`, so an empty/null
  value collapses to `''`.
- Update requires the target to be an **active** user (`usrIsDeleted = false`); otherwise a
  not-found error is raised.
- **Back date days (txn date rule P0)** — `usrBackDateDays` goes with `usrEditDate` ("Change
  date"): with the tick, documents may be dated at most this many days before today; null or
  `""` = no day limit; a whole number 0–999 as a number or digits, else 400
  `USER_BACK_DATE_DAYS_INVALID`. An omitted key keeps the stored value; the tick off (sent, or
  stored when not sent) saves NULL. The answer always carries the key (null without the tick).
  Audit labels: "Change date", "Back date days".

### Password handling

- `usrPassword` is **plain text** in the payload, **required on create** (a blank value
  raises a validation error) and **optional on update** (omit to keep the existing hash).
- Hashing uses Node's **scrypt** with a random 16-byte salt and a 64-byte derived key, stored
  as `scrypt$<salt-hex>$<derived-hex>` in `usrPasswordHash` (`hashPassword`).
- On update, supplying a new password also sets `usrPasswordChangedOn = now` and clears
  `usrMustChangePassword`.
- The password hash is **never** returned — response payloads omit `usrPasswordHash`.

### Menu permissions (roles)

Menu-level access is managed through the `menus[]` array on the create/update payload
(`replaceUserMenus`):

- The array is a **full replacement set**: all of the user's currently active menus are
  soft-deleted first, then each supplied menu is upserted (on `uq_user_menus_user_menu`,
  reviving any previously soft-deleted row).
- **Omitting `menus` on update leaves existing assignments unchanged**; sending an **empty
  array clears all** of them. On create, an absent array defaults to none.
- Each entry carries eleven permission flags: the six CRUD/print/export ones plus the five
  **transaction rights** — `umCanPost`, `umCanCancel`, `umCanAmend`, `umCanOverride`,
  `umCanRetender`. The five are meaningful only where `fixed.menu_master.menu_verbs` says the
  screen can do it: a grid should render a cell only for a verb the menu holds, and a `true`
  flag on a menu without that verb is a stale grant rather than a capability.
- Because the array is a full replacement set, **omitting a transaction flag revokes it**.
  A client that sends only the six CRUD flags silently takes Post / Cancel / Amend / Override /
  Re-tender away. Send all eleven.
- Each entry carries CRUD/print/export permission flags (`umCanView` defaults `true`, the rest
  default `false`) plus user preferences (`umVisibility`, `umIsFavourite`, `umIsPinned`,
  `umSortOrder`).
- Every referenced `umMenuId` must exist and be **active** in `menu` (`menuIsActive = true`);
  unknown or inactive ids raise a bad-request error listing them.

### Uniqueness & validation

- **Login name is unique**, case-insensitive, across non-deleted users (`ensureLoginNameUnique`,
  excluding the user itself on update) — it is **not** scoped by company.
- A DB unique-constraint violation is mapped to a conflict on `usrLoginName`
  (`handleWriteError` → `throwOnUniqueConstraintError`).
- `usrType` is validated against the `UserType` enum; empty string coerces to `undefined`,
  explicit `null` is allowed.

### Get semantics

- Returns the active user with active menus ordered by `umMenuId`, and resolves related
  `usrCompanyName` / `usrBranchName` (`resolveRelatedNames`) — these related names are populated
  **only** on the get endpoint, not on create/update responses.

### Soft delete

- **Soft delete only** — rows are never hard-deleted. Deleting flags `usrIsDeleted = true` /
  `usrIsActive = false` on the user and `umIsDeleted = true` on every one of their active menu
  rows, within one transaction.

### Audit logging

- Every mutation is audited via `AuditLogService.logEntityChange` (`New` / `update` / `cancel`)
  against table `user_master`, screen `User Administration` (type `master`), capturing original
  vs. modified records. The acting user comes from `RequestContextService.getUserId()`, falling
  back to `DEFAULT_ACTOR`.

## Enums (app-layer)

Defined in [types/user-administration.enum.ts](types/user-administration.enum.ts):

- `UserType` — `SUPER ADMIN` · `ADMIN` · `HO FINANCE` · `AREA MANAGER` · `STORE MANAGER` ·
  `CASH OFFICE` · `SUPERVISOR` · `USER` · `CASHIER` · `VIEWER` · `SYSTEM`. Notes 125: the names of
  the till approval levels in the space spelling (STORE MANAGER ↔ STORE_MANAGER), so the Approval
  Authority (285) popup starts a grant at the user's role. Still a label only (notes 96): what a
  user may approve is their 285 grant. `MANAGER` was renamed `STORE MANAGER` (migration
  `20261016110000`) and is refused now (400).

## Menu-58 rights on every route (review list 11-19 S2)

Until 11-19 the login token alone was enough, so any signed-in user (a cashier) could set another
user's password, raise a role or grant themselves menus. Now `assertMenuRight` (common/posting/rights.ts)
judges the caller's `user_menus` row for **Users & Rights (menu 58)** first, before any other
check answers: **403**, field `userId`, code `USER_RIGHT_<RIGHT>`.

| Route | Right |
| --- | --- |
| `POST /create` without `usrId` | Create (`USER_RIGHT_CREATE`) |
| `POST /create` with `usrId` (the caller's own row included) | Edit (`USER_RIGHT_EDIT`) |
| `DELETE /delete` | Delete (`USER_RIGHT_DELETE`) |
| `GET /get` of another user | View (`USER_RIGHT_VIEW`) |
| `GET /get` of the caller's own row | none: the Qt main window loads its grants from it, My Profile shows it |

No SUPER ADMIN bypass: the SUPER ADMIN rules below apply on top. A user changes their own
password through `POST /auth/change-password` (current password checked), not here. e2e suites
that call these routes grant their stubbed caller menu 58 (`USERS_RIGHTS_MENU`,
test/helpers/menu-rights.ts) and run `--runInBand`.

## SUPER ADMIN is VK Softwares' own (notes 125 §3)

Never a client's role. Judged on the caller's own `user_master.usr_type` (active, not deleted),
never on the token's `user_type` claim (`super-admin.ts` → `callerIsSuperAdmin`):

- create / update with `usrType = SUPER ADMIN` by anyone else → **403 `USER_ROLE_RESERVED`** on
  `usrType`;
- any update of an existing SUPER ADMIN user (edit, password reset, deactivate, role change) or
  its delete by anyone else → **403 `USER_ROLE_RESERVED`** on `usrId`;
- `/users` (the bare user rows: list, create, set a password, delete — `@Public` until then, used
  by no client) now wants a login token and a SUPER ADMIN caller, else 403 `USER_ROLE_RESERVED`.

Reading a SUPER ADMIN user (`/get`) stays open to the screen, which shows it view-only. The user
list (grid 62) still lists SUPER ADMIN users: the grid runner has no trusted caller parameter to
filter on, and the list grants nothing. The implicit HO_FINANCE till grant of a SUPER ADMIN stays
(`TillApprovalService.grantsOf`). `test/user-role-reserved-notes-125.e2e-spec.ts` covers it.
