// usr_type, shown as "User Role" (notes 96). A label only: what a user may open is user_menus,
// what they may approve at a till is till_approval_authority. No DB constraint, enum-only.
// Notes 125: the role names follow the till approval levels (TILL_APPROVER_ROLES) in the
// space spelling — STORE MANAGER ↔ STORE_MANAGER — so a 285 grant can start at the user's role;
// MANAGER was renamed STORE MANAGER (migration 20261016110000). SUPER ADMIN is VK Softwares'
// own account, never a client's: only a SUPER ADMIN gives it or touches a user holding it.
export enum UserType {
  SUPER_ADMIN = 'SUPER ADMIN',
  ADMIN = 'ADMIN',
  HO_FINANCE = 'HO FINANCE',
  AREA_MANAGER = 'AREA MANAGER',
  STORE_MANAGER = 'STORE MANAGER',
  CASH_OFFICE = 'CASH OFFICE',
  SUPERVISOR = 'SUPERVISOR',
  USER = 'USER',
  CASHIER = 'CASHIER',
  VIEWER = 'VIEWER',
  SYSTEM = 'SYSTEM',
  /**
   * Part B Step 4 (decision E5): the CI user (`ci-release`). It may register
   * client releases and read the release list (/app-version/releases), nothing
   * else: give it no menus, so it has no billing or master access.
   */
  RELEASE_MANAGER = 'RELEASE MANAGER',
}

/**
 * Notes 119 / 127 §5 — every User Administration refusal carries one of these in
 * `errors[].code`; the client words its box by the code alone. A code keeps its
 * meaning forever: a new refusal gets a new member.
 */
export enum UserAdminErrorCode {
  /** Notes 125 §3 (403): only a SUPER ADMIN gives, changes, deactivates, deletes or resets one. */
  ROLE_RESERVED = 'USER_ROLE_RESERVED',
  /** No live user with that id — get, update, delete. */
  NOT_FOUND = 'USER_NOT_FOUND',
  /** Creating a user without usrPassword. */
  PASSWORD_REQUIRED = 'USER_PASSWORD_REQUIRED',
  /** menus[] names a menu id that does not exist or is inactive. */
  MENU_INVALID = 'USER_MENU_INVALID',
  /** usrLoginName is another user's already (400 from the check, 409 from the unique index). */
  LOGIN_NAME_TAKEN = 'USER_LOGIN_NAME_TAKEN',
  /** usrEmployeeId names no live employee. */
  EMPLOYEE_NOT_FOUND = 'USER_EMPLOYEE_NOT_FOUND',
  /** usrEmployeeId is an employee of another company than the user's. */
  EMPLOYEE_OTHER_COMPANY = 'USER_EMPLOYEE_OTHER_COMPANY',
  /** usrEmployeeId is not active (a new link, or a user made active again). */
  EMPLOYEE_INACTIVE = 'USER_EMPLOYEE_INACTIVE',
  /** usrEmployeeId is already linked to another active user. */
  EMPLOYEE_LINKED = 'USER_EMPLOYEE_LINKED',
  /**
   * Review list 11-19 S2 (403, field `userId`): the caller lacks the right on Users & Rights
   * (menu 58). Raised by assertMenuRight with prefix USER, so the strings are built there;
   * listed here so the catalogue is complete. GET of the caller's own row needs no right.
   */
  RIGHT_VIEW = 'USER_RIGHT_VIEW',
  RIGHT_CREATE = 'USER_RIGHT_CREATE',
  RIGHT_EDIT = 'USER_RIGHT_EDIT',
  RIGHT_DELETE = 'USER_RIGHT_DELETE',
  /** Review step 6 (U10, 409 on usrId): POST /restore on a user that is not deleted. */
  NOT_DELETED = 'USER_NOT_DELETED',
  /**
   * Review step 6 (U10, 409 on usrLoginName, detail `loginName`): POST /restore while a live
   * user now holds the deleted user's login name (any case).
   */
  RESTORE_LOGIN_TAKEN = 'USER_RESTORE_LOGIN_TAKEN',
  /**
   * Review step 6 (U8, 400): a password an administrator sets (create, edit, reset-password)
   * has under 4 characters, spaces at either end not counted. Field usrPassword / newPassword.
   */
  PASSWORD_TOO_SHORT = 'USER_PASSWORD_TOO_SHORT',
  /** Review step 6 (400, field usrMaxDiscPerc): not a number from 0 to 100 (null / "" = no limit). */
  MAX_DISC_INVALID = 'USER_MAX_DISC_INVALID',
  /**
   * Coupons step 4 (400, field usrMaxCouponAmt): not a number of 0 or more
   * (null / "" = not set: the user cannot give a Quick Coupon).
   */
  MAX_COUPON_INVALID = 'USER_MAX_COUPON_INVALID',
  /**
   * Txn date rule P0 (400, field usrBackDateDays): not a whole number from 0 to 999
   * (null / "" = no day limit).
   */
  BACK_DATE_DAYS_INVALID = 'USER_BACK_DATE_DAYS_INVALID',
  /**
   * Review step 6 (U8, 400 on newPassword): POST /reset-password sent a password AND
   * generate: true. Type one, or ask for one; not both.
   */
  RESET_PASSWORD_CHOICE = 'USER_RESET_PASSWORD_CHOICE',
  /** Owner decision 15-12 (USR-F07, 422 on usrId): DELETE of the caller's own user. */
  DELETE_SELF = 'USER_DELETE_SELF',
  /**
   * Owner decision 15-12 (USR-F07, 422 on usrId): DELETE of the last active ADMIN / SUPER ADMIN
   * of the user's company; nobody would be left to run Users & Rights.
   */
  DELETE_LAST_ADMIN = 'USER_DELETE_LAST_ADMIN',
}
