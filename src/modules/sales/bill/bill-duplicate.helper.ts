import { isUniqueConstraintError, violatedConstraintOf } from 'src/common/utils/module-shared.utils';

/**
 * Sales Bill rework R2, C1 (addendum §5.2 S6): which unique clash a failed bill
 * save is, so a clash on the bill number answers 409 SALE_BILL_BILL_NO_TAKEN
 * instead of the generic SALE_BILL_DUPLICATE.
 *
 * sale_bill is partitioned by sb_acc_year, so Postgres names the PARTITION's
 * index (`sale_bill_2026_2027_sb_company_id_sb_branch_id_sb_acc_year__idx`, 63
 * characters, cut short), and Prisma 6.19 reports a P2002 on it as the COLUMNS
 * (logs/error.log shows `pi_company_id, pi_branch_id, pi_acc_year, pi_refno` for
 * the purchase twin). The target is read in every shape violatedConstraintOf
 * gives:
 * - the columns, holding sb_bill_refno;
 * - the parent name ux_sb_bill_refno;
 * - a child index name, mapped to its parent through pg_inherits (as the
 *   quotation's resolveDuplicateIndex does).
 * When the target cannot be read, sale_bill is re-read after the rollback for a
 * live row with the same (company, branch, year, refno).
 */
export const BILL_REFNO_INDEX = 'ux_sb_bill_refno';

/** A child of ux_sb_bill_refno as Postgres names it; read only when pg_inherits gives no answer. */
const BILL_REFNO_CHILD_INDEX = /^sale_bill_\d{4}_\d{4}_sb_company_id_sb_branch_id_sb_acc_year_/;

/** The number a create tried to write, kept against the error object until the rollback is over. */
export interface BillNoAttempt {
  companyId: string;
  branchId: string;
  accYear: string;
  refno: string;
}

const ATTEMPTS = new WeakMap<object, BillNoAttempt>();

/** Remembers the number a failed `saleBill.create` tried (a unique clash only). */
export function recordBillNoAttempt(error: unknown, attempt: BillNoAttempt): void {
  if (typeof error === 'object' && error !== null && isUniqueConstraintError(error)) {
    ATTEMPTS.set(error, attempt);
  }
}

/** The number a failed create tried, when this error came from one. */
export function billNoAttemptOf(error: unknown): BillNoAttempt | null {
  return typeof error === 'object' && error !== null ? (ATTEMPTS.get(error) ?? null) : null;
}

/**
 * What the clash's target says on its own:
 * - BILL_NO: the refno index, or columns holding sb_bill_refno;
 * - OTHER: another index's columns (the primary key, ux_sb_client_uuid);
 * - INDEX: one name, to map through pg_inherits;
 * - UNKNOWN: nothing to read.
 */
export type BillDuplicateTargetKind = 'BILL_NO' | 'OTHER' | 'INDEX' | 'UNKNOWN';

export function billDuplicateTargetKind(target: string | null): BillDuplicateTargetKind {
  const text = (target ?? '').trim();
  if (!text) {
    return 'UNKNOWN';
  }
  const lower = text.toLowerCase();
  if (lower === BILL_REFNO_INDEX || lower.includes('sb_bill_refno') || lower.includes('sbbillrefno')) {
    return 'BILL_NO';
  }
  return text.includes(',') ? 'OTHER' : 'INDEX';
}

export interface BillDuplicateLookups {
  /** pg_inherits: the parent index of `name`; null when it has none or the read failed. */
  parentIndexOf(name: string): Promise<string | null>;
  /** A live bill holds this (company, branch, year, refno). */
  billNoIsLive(attempt: BillNoAttempt): Promise<boolean>;
}

/**
 * True when a unique clash is on the bill number. Run AFTER the transaction
 * rolled back: the lookups read outside it.
 */
export async function isBillNoClash(error: unknown, lookups: BillDuplicateLookups): Promise<boolean> {
  if (!isUniqueConstraintError(error)) {
    return false;
  }
  const target = violatedConstraintOf(error);
  const kind = billDuplicateTargetKind(target);
  if (kind === 'BILL_NO') {
    return true;
  }
  if (kind === 'OTHER') {
    return false;
  }
  if (kind === 'INDEX' && target) {
    const name = target.trim();
    const parent = await lookups.parentIndexOf(name);
    if (parent !== null) {
      return parent === BILL_REFNO_INDEX;
    }
    if (BILL_REFNO_CHILD_INDEX.test(name)) {
      return true;
    }
  }
  // The target cannot be read: is the number this create tried held by a live bill?
  const attempt = billNoAttemptOf(error);
  return attempt !== null && (await lookups.billNoIsLive(attempt));
}
