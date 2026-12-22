import { Prisma } from '@prisma/client';
import { type AccountsWriteClient } from "../../../common/utils/module-service.utils";
import { OpeningStaleReason } from './types/opening-balance-enum';
import type { TxnDateService } from "../../txn-date/txn-date.service";
import type { TxnDateRefusal } from "../../txn-date/txn-date.types";
export type OpeningWriteClient = AccountsWriteClient;
export interface VisibleLedger {
    ledId: string;
    ledName: string;
    ledCompanyId: string | null;
    ledIsBillByBill: boolean;
    groupName: string | null;
    groupNature: string | null;
}
export declare function assertAccYearWritable(_client: OpeningWriteClient, _companyId: string, accYear: string, field: string): Promise<void>;
export declare function assertYearOpenForDelete(client: OpeningWriteClient, companyId: string, accYear: string): Promise<void>;
export declare const OPENING_BILL_SOURCE = "OPENING_BILL";
export declare function openingDateRefusals(txnDate: Pick<TxnDateService, 'checkDocDate'>, client: OpeningWriteClient, p: {
    companyId: string;
    branchId: string | null;
    accYear: string;
    field: string;
    userId: string;
}): Promise<{
    booksBegin: string;
    refusals: TxnDateRefusal[];
}>;
export declare function loadVisibleLedgers(client: OpeningWriteClient, companyId: string): Promise<Map<string, VisibleLedger>>;
export declare function isBalanceSheetNature(nature: string | null): boolean;
export declare function staleLaterYears(client: OpeningWriteClient, params: {
    companyId: string;
    branchId: string | null;
    accYear: string;
    reason: OpeningStaleReason;
    refId: string | null;
}): Promise<string[]>;
export declare function countBillsByOpening(client: OpeningWriteClient, accYear: string, opIds: readonly string[]): Promise<Map<string, number>>;
export type { Prisma };
