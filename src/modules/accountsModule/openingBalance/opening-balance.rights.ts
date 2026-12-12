import { Prisma } from '@prisma/client';
import { loadRights, NO_RIGHTS, RIGHT_COLUMN, type MenuRight, type MenuRights } from 'src/common/posting/rights';
import { normalizeNullableString, throwForbidden } from 'src/common/utils/module-service.utils';
import { isBillFrozen, money, toDateString } from './opening-balance.utils';
import type { SaveOpeningBalanceRowDto } from './dto/save-opening-balance.dto';
import type { SaveOpeningBillRowDto } from './dto/save-opening-bill.dto';
import type { OpeningBalanceErrorDetail } from './types/opening-balance-api.types';

/** Opening Balances — fixed.menu_master 55 (the rights, txn date rule P2-2 Addendum 12-12 Q5). */
export const OPENING_BALANCE_MENU_ID = 55;

/**
 * What one sent row does to the stored set (owner 12-12: the save rights follow what a save actually does).
 * - ADD: no saved match and it writes a row — needs Create.
 * - CHANGE: a saved row whose stored values this save rewrites — needs Edit.
 * - SAME: a saved row echoed back unchanged — written nowhere, needs nothing.
 * - REMOVE: a saved row this save deletes (an opening sent with amount 0) — needs Delete.
 * - NONE: writes nothing (an amount of 0 with no saved row; an ablId that is not a stored bill — 400 BILL_NOT_FOUND later).
 * Removal by ABSENCE under replace:true is counted by the services (they know which rows survive), not here.
 */
export type OpeningRowEffect = 'ADD' | 'CHANGE' | 'SAME' | 'REMOVE' | 'NONE';

/** How many rows / bills a save adds, changes and removes — what decides its rights. */
export interface OpeningSaveEffect {
  adds: number;
  changes: number;
  removes: number;
}

export type OpeningSaveWhat = 'opening balances' | 'opening bills';

/** The stored opening fields the save upserts (OPENING_ROW_SELECT). */
export interface StoredOpeningForEffect {
  opAmount: Prisma.Decimal;
  opDrCr: string;
  opRemarks: string | null;
  opTenantId: string | null;
}

/** The stored bill fields the bills save upserts (BILL_SELECT). */
export interface StoredBillForEffect {
  ablDocRefno: string;
  ablDocDate: Date;
  ablDueDate: Date | null;
  ablCreditDays: number;
  ablGraceDays: number;
  ablDrCr: string;
  ablBillAmount: Prisma.Decimal;
  ablNarration: string | null;
  ablAllocAmount: Prisma.Decimal;
  ablDiscAmount: Prisma.Decimal;
  ablWriteoffAmount: Prisma.Decimal;
}

/** An omitted key leaves the stored text alone; null / blank clears it (normalizeNullableString, as the upsert writes it). */
function textChanged(sent: string | null | undefined, stored: string | null): boolean {
  return sent !== undefined && (normalizeNullableString(sent) ?? null) !== (stored ?? null);
}

/**
 * One row of POST /opening-balances/create against the stored row of its LEDGER (the save matches on opLedgerId, not on
 * opId). The fields the update writes: opAmount, opDrCr, opRemarks (an omitted key is left alone) and opTenantId (only
 * when sent non-null). opSource is the server's (resolveSource) and moves only with the figure.
 */
export function openingRowEffect(
  row: Pick<SaveOpeningBalanceRowDto, 'opAmount' | 'opDrCr' | 'opRemarks'>,
  existing: StoredOpeningForEffect | null,
  tenantId: string | null | undefined,
): OpeningRowEffect {
  const amount = money(row.opAmount);
  if (!existing) {
    return amount.isZero() ? 'NONE' : 'ADD';
  }
  if (amount.isZero()) {
    // Absence is the zero: a saved row sent with 0 is soft deleted.
    return 'REMOVE';
  }
  const changed =
    !money(existing.opAmount).equals(amount) ||
    existing.opDrCr !== String(row.opDrCr) ||
    textChanged(row.opRemarks, existing.opRemarks) ||
    (tenantId !== undefined && tenantId !== null && tenantId !== existing.opTenantId);
  return changed ? 'CHANGE' : 'SAME';
}

/**
 * One bill of POST /opening-balances/bills against its stored bill (matched on ablId). What counts as a change is what
 * the upsert writes:
 * - an open bill: ref, date, due date (an omitted due date CLEARS it), credit days and grace days (omitted = 0), side,
 *   amount, narration (an omitted key is left alone);
 * - a frozen (receipted) bill: due date, credit / grace days and narration, each only when sent; a sent change to its
 *   amount / side / ref / date also counts (400 BILL_SETTLED_EDIT refuses it later).
 */
export function openingBillEffect(
  row: SaveOpeningBillRowDto,
  existing: StoredBillForEffect | null | undefined,
): OpeningRowEffect {
  if (!row.ablId) {
    return 'ADD';
  }
  if (!existing) {
    return 'NONE';
  }
  const sentDue = row.ablDueDate ? row.ablDueDate : null;
  const storedDue = toDateString(existing.ablDueDate);
  const fixedPartChanged =
    row.ablDocRefno.trim() !== existing.ablDocRefno ||
    row.ablDocDate !== toDateString(existing.ablDocDate) ||
    String(row.ablDrCr) !== existing.ablDrCr ||
    !money(row.ablBillAmount).equals(money(existing.ablBillAmount));

  if (isBillFrozen(existing)) {
    const changed =
      fixedPartChanged ||
      (row.ablDueDate !== undefined && sentDue !== storedDue) ||
      (row.ablCreditDays !== undefined && row.ablCreditDays !== null && row.ablCreditDays !== existing.ablCreditDays) ||
      (row.ablGraceDays !== undefined && row.ablGraceDays !== null && row.ablGraceDays !== existing.ablGraceDays) ||
      textChanged(row.ablNarration, existing.ablNarration);
    return changed ? 'CHANGE' : 'SAME';
  }

  const changed =
    fixedPartChanged ||
    sentDue !== storedDue ||
    (row.ablCreditDays ?? 0) !== existing.ablCreditDays ||
    (row.ablGraceDays ?? 0) !== existing.ablGraceDays ||
    textChanged(row.ablNarration, existing.ablNarration);
  return changed ? 'CHANGE' : 'SAME';
}

/** Tally the per-row effects, plus the rows removed by absence under replace:true. */
export function tallyEffect(effects: readonly OpeningRowEffect[], removedByAbsence: number): OpeningSaveEffect {
  let adds = 0;
  let changes = 0;
  let removes = removedByAbsence;
  for (const effect of effects) {
    if (effect === 'ADD') adds += 1;
    else if (effect === 'CHANGE') changes += 1;
    else if (effect === 'REMOVE') removes += 1;
  }
  return { adds, changes, removes };
}

/**
 * The rights a save's effect needs that the user lacks, in the order Create, Edit, Delete (owner 12-12):
 * - Create when it adds a row / bill, Edit when it changes a saved one, Delete when it removes one (absent under
 *   replace:true, or an opening sent with 0) — each on its own, never implied by another;
 * - a save that does nothing at all needs Create OR Edit (so a view-only user cannot call it); without either it is
 *   refused as Edit — "you may not change this".
 */
export function missingSaveRights(
  rights: Pick<MenuRights, 'create' | 'edit' | 'delete'>,
  effect: OpeningSaveEffect,
): MenuRight[] {
  const needed: MenuRight[] = [];
  if (effect.adds > 0) needed.push('create');
  if (effect.changes > 0) needed.push('edit');
  if (effect.removes > 0) needed.push('delete');
  if (needed.length === 0) {
    return rights.create || rights.edit ? [] : ['edit'];
  }
  return needed.filter((right) => !rights[right as 'create' | 'edit' | 'delete']);
}

const ACTION_VERB: Partial<Record<MenuRight, string>> = { create: 'add', edit: 'change', delete: 'delete' };

/**
 * 403 unless the user holds every right the save's effect needs on menu 55 — ALL missing rights listed in errors[], in
 * the order Create, Edit, Delete (Qt words errors[0]). Codes OPB_RIGHT_CREATE / _EDIT / _DELETE, field userId, the same
 * sentence as assertMenuRight ("This user may not add opening balances (menu 55: um_can_create is not granted)").
 * Call it inside the save's transaction, after the stored rows are loaded and before any write.
 */
export async function assertOpeningSaveRights(
  client: Pick<Prisma.TransactionClient, '$queryRaw'>,
  userId: string | null | undefined,
  effect: OpeningSaveEffect,
  what: OpeningSaveWhat,
): Promise<void> {
  const rights = userId ? await loadRights(client, userId, OPENING_BALANCE_MENU_ID) : { ...NO_RIGHTS };
  const missing = missingSaveRights(rights, effect);
  if (missing.length === 0) {
    return;
  }
  const noOp = effect.adds === 0 && effect.changes === 0 && effect.removes === 0;
  const errors: OpeningBalanceErrorDetail[] = missing.map((right) => {
    const message = noOp
      ? `This user may not save ${what} (menu ${OPENING_BALANCE_MENU_ID}: neither um_can_create nor um_can_edit is granted)`
      : `This user may not ${ACTION_VERB[right]} ${what} (menu ${OPENING_BALANCE_MENU_ID}: ${RIGHT_COLUMN[right]} is not granted)`;
    return { field: 'userId', message, code: `OPB_RIGHT_${right.toUpperCase()}` };
  });
  throwForbidden<OpeningBalanceErrorDetail>(errors[0].message, errors);
}
