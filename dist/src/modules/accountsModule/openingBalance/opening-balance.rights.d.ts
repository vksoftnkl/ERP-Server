import { Prisma } from '@prisma/client';
import { type MenuRight, type MenuRights } from "../../../common/posting/rights";
import type { SaveOpeningBalanceRowDto } from './dto/save-opening-balance.dto';
import type { SaveOpeningBillRowDto } from './dto/save-opening-bill.dto';
export declare const OPENING_BALANCE_MENU_ID = 55;
export type OpeningRowEffect = 'ADD' | 'CHANGE' | 'SAME' | 'REMOVE' | 'NONE';
export interface OpeningSaveEffect {
    adds: number;
    changes: number;
    removes: number;
}
export type OpeningSaveWhat = 'opening balances' | 'opening bills';
export interface StoredOpeningForEffect {
    opAmount: Prisma.Decimal;
    opDrCr: string;
    opRemarks: string | null;
    opTenantId: string | null;
}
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
export declare function openingRowEffect(row: Pick<SaveOpeningBalanceRowDto, 'opAmount' | 'opDrCr' | 'opRemarks'>, existing: StoredOpeningForEffect | null, tenantId: string | null | undefined): OpeningRowEffect;
export declare function openingBillEffect(row: SaveOpeningBillRowDto, existing: StoredBillForEffect | null | undefined): OpeningRowEffect;
export declare function tallyEffect(effects: readonly OpeningRowEffect[], removedByAbsence: number): OpeningSaveEffect;
export declare function missingSaveRights(rights: Pick<MenuRights, 'create' | 'edit' | 'delete'>, effect: OpeningSaveEffect): MenuRight[];
export declare function assertOpeningSaveRights(client: Pick<Prisma.TransactionClient, '$queryRaw'>, userId: string | null | undefined, effect: OpeningSaveEffect, what: OpeningSaveWhat): Promise<void>;
