import type { Prisma } from '@prisma/client';
export interface VoucherLegTotals {
    voucherRefno: string;
    totalDebit: Prisma.Decimal;
    totalCredit: Prisma.Decimal;
}
export declare function documentMovesMoney(vouchers: readonly VoucherLegTotals[]): boolean;
export declare function assertDocumentHasLines(document: 'receipt' | 'payment', refno: string | null, vouchers: readonly VoucherLegTotals[]): void;
