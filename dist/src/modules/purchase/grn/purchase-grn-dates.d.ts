import { Prisma } from '@prisma/client';
import type { TxnDateService } from "../../txn-date/txn-date.service";
import type { TxnDateMode, TxnDateRefusal } from "../../txn-date/txn-date.types";
type Db = Pick<Prisma.TransactionClient, '$queryRaw'>;
export { businessDayOf, dayOf, receivedAtClock, receivedAtOnDocDate } from '../common/purchase-doc-dates';
export type GrnDateGuard = Pick<TxnDateService, 'checkDocDate' | 'checkPartyDate' | 'partyDateDays'>;
export declare const GRN_DATE_FIELD: {
    readonly DOC: "docDate";
    readonly CHALLAN: "challanDate";
    readonly EWB: "ewbDate";
    readonly LR: "transport.lrDate";
};
export declare const grnMfgField: (line: number, row: number) => string;
export interface GrnMfgDate {
    line: number;
    row: number;
    date: string;
}
export interface GrnDateFacts {
    companyId: string;
    branchId: string;
    accYear: string;
    userId: string;
    docDate: string;
    mode: TxnDateMode;
    storedDate?: string | null;
    challanDate?: string | null;
    ewbDate?: string | null;
    lrDate?: string | null;
    mfg?: GrnMfgDate[];
}
export declare function grnDateRefusals(guard: GrnDateGuard, db: Db, f: GrnDateFacts): Promise<TxnDateRefusal[]>;
export declare function mfgDatesOf(lines: {
    allocs?: {
        mfgDate?: string | null;
    }[] | null;
}[]): GrnMfgDate[];
export interface StoredGrnDates {
    status: string;
    companyId: string;
    branchId: string;
    accYear: string;
    refno: string;
    docDate: string;
    challanDate: string | null;
    ewbDate: string | null;
}
export declare function storedGrnDates(db: Db, grnId: string, accYear: string, forUpdate?: boolean): Promise<StoredGrnDates | null>;
export declare function storedGrnLrDate(db: Db, grnId: string, accYear: string): Promise<string | null>;
export declare function storedGrnPartyDates(db: Db, grnId: string, accYear: string): Promise<{
    lrDate: string | null;
    mfg: GrnMfgDate[];
}>;
