import { Prisma } from '@prisma/client';
import { loadRights, NO_RIGHTS, type MenuRight } from '../../../common/posting/rights';
import { assertAccYearWritable, assertVoucherPartitionExists } from '../../accountsModule/receipt/receipt.guards';
import { type SalesGuardContext, type SalesMessageParams } from './types/posting.types';
import type { SalesSettings } from './sales.settings';
export { assertAccYearWritable, assertVoucherPartitionExists };
export type SalesWriteClient = Prisma.TransactionClient;
export declare function warn(ctx: SalesGuardContext, code: string, message: string, opts?: {
    field?: string;
    line?: number;
    overridable?: boolean;
    statutory?: SalesGuardContext['warnings'][number]['statutory'];
    params?: SalesMessageParams;
}): void;
export declare function refuse(ctx: SalesGuardContext, code: string, message: string, opts?: {
    field?: string;
    line?: number;
    statutory?: SalesGuardContext['refusals'][number]['statutory'];
    params?: SalesMessageParams;
    rule?: string;
}): void;
export declare function info(ctx: SalesGuardContext, code: string, message: string, opts?: {
    field?: string;
    line?: number;
    params?: SalesMessageParams;
}): void;
export type SalesRight = MenuRight;
export { loadRights, NO_RIGHTS };
export declare function assertRight(client: SalesWriteClient, userId: string, menuId: number, right: SalesRight): Promise<Record<SalesRight, boolean>>;
export declare function assertBackdate(ctx: SalesGuardContext, docDate: string, settings: SalesSettings, today?: string, field?: string): void;
export declare function loadDayClosed(client: SalesWriteClient, companyId: string, branchId: string, docDate: string): Promise<boolean>;
export declare function assertDayOpen(client: SalesWriteClient, companyId: string, branchId: string, docDate: string, field?: string): Promise<void>;
export declare function assertCreditLimit(client: SalesWriteClient, ctx: SalesGuardContext, party: {
    custId: string;
    partyLedgerId: string;
}, companyId: string, billAmount: number, settings: SalesSettings, docDate?: string): Promise<void>;
export interface HeldOrder {
    soId: string;
    refno: string;
    reason: string | null;
}
export interface SourceOrder {
    soId: string;
    refno: string;
    status: string;
    hold: boolean;
    holdReason: string | null;
    companyId: string | null;
    custId?: string | null;
    custName?: string | null;
}
export declare function lockSourceOrders(client: SalesWriteClient, orderIds: readonly string[], orderLineIds: readonly string[]): Promise<SourceOrder[]>;
export declare function heldAmong(orders: readonly SourceOrder[]): HeldOrder[];
export declare function loadHeldOrders(client: SalesWriteClient, orderIds: readonly string[], orderLineIds: readonly string[]): Promise<HeldOrder[]>;
export interface OrderDraw {
    soId: string | null;
    soiId: string | null;
    baseQty: Prisma.Decimal;
}
export declare function heldOrdersDrawnMore(client: SalesWriteClient, held: readonly HeldOrder[], current: readonly OrderDraw[], prior: readonly OrderDraw[]): Promise<HeldOrder[]>;
export declare function ordersDrawnMore(orderIds: ReadonlySet<string>, owner: ReadonlyMap<string, string>, current: readonly OrderDraw[], prior: readonly OrderDraw[]): Set<string>;
export declare function refuseHeldOrders(ctx: SalesGuardContext, held: readonly HeldOrder[], field?: string): void;
export declare function assertSalesmen(client: SalesWriteClient, companyId: string, ids: string[] | null | undefined, opts?: {
    field?: string;
    requirePrimary?: boolean;
}): Promise<void>;
export declare function assertBillAdds(ctx: SalesGuardContext, computed: number, declared: number, field?: string): void;
export declare function assertTenderTotal(ctx: SalesGuardContext, tendered: number, billAmount: number, settings: SalesSettings, field?: string): void;
export declare function loadDeclaredLocks(client: SalesWriteClient, gdrId: string | null): Promise<{
    irnLive: boolean;
    ewbLive: boolean;
}>;
export declare function assertAmendable(client: SalesWriteClient, gdrId: string | null): Promise<void>;
export declare function assertBandWritable(client: SalesWriteClient, gdrId: string | null): Promise<void>;
export declare function assertCancellable(client: SalesWriteClient, bill: {
    billId: string;
    accYear: string;
    companyId: string;
}): Promise<void>;
