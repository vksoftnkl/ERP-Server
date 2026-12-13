import type { Prisma } from '@prisma/client';
import { throwAccountsBadRequest } from 'src/common/utils/module-service.utils';
import type { ModuleErrorDetail } from 'src/common/utils/module-shared.utils';
import { ACC } from './types/acc-error-codes';

/**
 * Bug capture P0 (Shared/Prathap/admin/bug-capture/plan-bug-capture-2026-12-03.md, Q6): a receipt
 * or a payment that moves no money is refused before its headers become POSTED (receipt step 15,
 * payment step 11) — 400 ACC_NO_LINES.
 *
 * The rule is per DOCUMENT, never per voucher. A receipt (payment) paid only by post-dated cheques
 * posts its own header with NO legs on purpose: each cheque's voucher, dated the cheque, carries
 * the money (receipt-posting.service.ts planVouchers / writeLegs; dev rct00146 → its PDC voucher
 * rct00147). A per-voucher "no lines" refusal would stop every such receipt. What is never right
 * is a document none of whose vouchers carries a leg.
 *
 * `ck_avh_balanced` cannot see this: 0 = 0 is balanced.
 */
export interface VoucherLegTotals {
  voucherRefno: string;
  totalDebit: Prisma.Decimal;
  totalCredit: Prisma.Decimal;
}

/** True when at least one voucher of the document carries a leg. */
export function documentMovesMoney(vouchers: readonly VoucherLegTotals[]): boolean {
  return vouchers.some((voucher) => !voucher.totalDebit.isZero() || !voucher.totalCredit.isZero());
}

/** 400 ACC_NO_LINES (field avhVoucherId) when no voucher of the document carries a leg. */
export function assertDocumentHasLines(
  document: 'receipt' | 'payment',
  refno: string | null,
  vouchers: readonly VoucherLegTotals[],
): void {
  if (documentMovesMoney(vouchers)) {
    return;
  }
  const name = refno ?? `this ${document}`;
  throwAccountsBadRequest<ModuleErrorDetail>(`The ${document} has no ledger lines`, [
    {
      field: 'avhVoucherId',
      code: ACC.NO_LINES,
      message:
        `${name} moves no money: none of its ${vouchers.length} voucher(s) has a ledger line ` +
        `(debit 0.00, credit 0.00). A ${document} with nothing to post is refused.`,
    },
  ]);
}
