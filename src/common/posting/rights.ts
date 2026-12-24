import { Prisma } from '@prisma/client';
import { throwForbidden } from '../utils/module-shared.utils';

/**
 * The per-menu rights of `public.user_menus`, read in one round trip.
 *
 * Lifted from src/modules/sales/posting/sales.guards.ts for the Voucher
 * Register, which judges every one of its calls on the voucher TYPE's menu
 * (`acc_voucher_types.vchr_menu_id`, voucher_register.md §3). The six screen
 * verbs (view / create / edit / delete / print / export) sit beside the five
 * posting verbs (post / cancel / amend / override / retender) so one read
 * answers a `/get` and a `/post` alike.
 */
export type MenuRight =
  | 'view'
  | 'create'
  | 'edit'
  | 'delete'
  | 'print'
  | 'export'
  | 'post'
  | 'cancel'
  | 'amend'
  | 'override'
  | 'retender';

export type MenuRights = Record<MenuRight, boolean>;

/** No row, no user, no rights. Spread it rather than re-listing the keys. */
export const NO_RIGHTS: Readonly<MenuRights> = Object.freeze({
  view: false,
  create: false,
  edit: false,
  delete: false,
  print: false,
  export: false,
  post: false,
  cancel: false,
  amend: false,
  override: false,
  retender: false,
});

/** The `user_menus` column behind each right, for a refusal that names it. */
export const RIGHT_COLUMN: Record<MenuRight, string> = {
  view: 'um_can_view',
  create: 'um_can_create',
  edit: 'um_can_edit',
  delete: 'um_can_delete',
  print: 'um_can_print',
  export: 'um_can_export',
  post: 'um_can_post',
  cancel: 'um_can_cancel',
  amend: 'um_can_amend',
  override: 'um_can_override',
  retender: 'um_can_retender',
};

type RightsClient = Pick<Prisma.TransactionClient, '$queryRaw'>;

/**
 * Every flag for this user on this menu, in one read.
 *
 * No row means no rights. Defaulting a missing permission to TRUE is how a
 * permission system stops being one.
 */
export async function loadRights(
  client: RightsClient,
  userId: string,
  // `um_menu_id` is an INTEGER (fixed.menu_master.menu_id), not a uuid.
  menuId: number,
): Promise<MenuRights> {
  const rows = await client.$queryRaw<
    {
      um_can_view: boolean | null;
      um_can_create: boolean | null;
      um_can_edit: boolean | null;
      um_can_delete: boolean | null;
      um_can_print: boolean | null;
      um_can_export: boolean | null;
      um_can_post: boolean | null;
      um_can_cancel: boolean | null;
      um_can_amend: boolean | null;
      um_can_override: boolean | null;
      um_can_retender: boolean | null;
    }[]
  >`
    SELECT um_can_view, um_can_create, um_can_edit, um_can_delete, um_can_print, um_can_export,
           um_can_post, um_can_cancel, um_can_amend, um_can_override, um_can_retender
      FROM public.user_menus
     WHERE um_user_id    = ${userId}::uuid
       AND um_menu_id    = ${menuId}::int
       AND um_is_deleted = false
     LIMIT 1`;

  const row = rows[0];
  return {
    view: row?.um_can_view ?? false,
    create: row?.um_can_create ?? false,
    edit: row?.um_can_edit ?? false,
    delete: row?.um_can_delete ?? false,
    print: row?.um_can_print ?? false,
    export: row?.um_can_export ?? false,
    post: row?.um_can_post ?? false,
    cancel: row?.um_can_cancel ?? false,
    amend: row?.um_can_amend ?? false,
    override: row?.um_can_override ?? false,
    retender: row?.um_can_retender ?? false,
  };
}

/**
 * A screen route's gate: 403 unless the caller holds `right` on `menuId`.
 *
 * The refusal names the `user_menus` column, so whoever administers rights
 * reads off what to grant. Its code is `<codePrefix>_RIGHT_<RIGHT>` —
 * RCT_RIGHT_POST, PMT_RIGHT_VIEW — each module keeping its own family, as the
 * Voucher Register (VCH_) and sales (SALES_) do. A call with no user in the
 * request context has no rights, exactly as a user with no row.
 */
export async function assertMenuRight(
  client: RightsClient,
  params: {
    userId: string | null;
    menuId: number;
    right: MenuRight;
    codePrefix: string;
    /** "post receipts" — the words the refusal uses. */
    action: string;
  },
): Promise<MenuRights> {
  const rights = params.userId
    ? await loadRights(client, params.userId, params.menuId)
    : { ...NO_RIGHTS };
  if (!rights[params.right]) {
    const message =
      `This user may not ${params.action} (menu ${params.menuId}: ` +
      `${RIGHT_COLUMN[params.right]} is not granted)`;
    throwForbidden(message, [
      {
        field: 'userId',
        message,
        code: `${params.codePrefix}_RIGHT_${params.right.toUpperCase()}`,
      },
    ]);
  }
  return rights;
}

/**
 * Feature rights: a `user_menus` flag that opens ONE feature of one screen, beside the eleven verbs above.
 * Kept out of `MenuRight` on purpose: `loadRights` is returned whole in the `rights` block of the sales and voucher
 * `/get` answers, and a purchase-only flag has no place there.
 *
 *   readBill  `um_can_read_bill`, menu_verbs READ_BILL (Purchase Entry, menu 24): fill the entry from a PDF or a picture.
 *
 * Ticked by the admin, never implied by another right (rule 11-20). No row, no user: not granted.
 */
export type MenuFeatureRight = 'readBill';

/** The `user_menus` column and the menu_verbs word behind each feature right. */
export const FEATURE_RIGHT: Record<MenuFeatureRight, { column: string; verb: string }> = {
  readBill: { column: 'um_can_read_bill', verb: 'READ_BILL' },
};

export async function loadFeatureRight(
  client: RightsClient,
  userId: string | null,
  menuId: number,
  right: MenuFeatureRight,
): Promise<boolean> {
  if (!userId) {
    return false;
  }
  // one branch per right: the column name is never built from the request
  const rows =
    right === 'readBill'
      ? await client.$queryRaw<{ granted: boolean | null }[]>`
          SELECT um_can_read_bill AS granted
            FROM public.user_menus
           WHERE um_user_id    = ${userId}::uuid
             AND um_menu_id    = ${menuId}::int
             AND um_is_deleted = false
           LIMIT 1`
      : [];
  return rows[0]?.granted === true;
}

/** 403 `<codePrefix>_RIGHT_<VERB>` (PUR_RIGHT_READ_BILL) unless the caller holds the feature right on `menuId`. */
export async function assertMenuFeatureRight(
  client: RightsClient,
  params: {
    userId: string | null;
    menuId: number;
    right: MenuFeatureRight;
    codePrefix: string;
    /** "use Read bill": the words the refusal uses. */
    action: string;
  },
): Promise<void> {
  if (await loadFeatureRight(client, params.userId, params.menuId, params.right)) {
    return;
  }
  const { column, verb } = FEATURE_RIGHT[params.right];
  const message = `This user may not ${params.action} (menu ${params.menuId}: ${column} is not granted)`;
  throwForbidden(message, [
    { field: 'userId', message, code: `${params.codePrefix}_RIGHT_${verb}` },
  ]);
}
