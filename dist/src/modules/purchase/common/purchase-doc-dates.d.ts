import type { Prisma } from '@prisma/client';
import { type TxnDateService } from "../../txn-date/txn-date.service";
import type { TxnDateKind, TxnDateMode, TxnDateRefusal } from "../../txn-date/txn-date.types";
type Db = Pick<Prisma.TransactionClient, '$queryRaw'>;
export type DocDateGuard = Pick<TxnDateService, 'checkDocDate' | 'checkPartyDate' | 'partyDateDays'>;
export declare const dayOf: (v: string | Date | null | undefined) => string | null;
export interface PartyDateFact {
    date: string | Date | null | undefined;
    field: string;
    label: string;
    mayFollowDoc?: boolean;
}
export interface SourceDateFact {
    date: string | Date | null | undefined;
    label: string;
    ref: string;
}
export interface DocDateFacts {
    companyId: string;
    branchId: string | null;
    accYear: string;
    userId: string;
    docDate: string;
    docField: string;
    kind?: TxnDateKind;
    mode: TxnDateMode;
    storedDate?: string | null;
    party?: PartyDateFact[];
    sources?: SourceDateFact[];
}
export declare function docDateRefusals(guard: DocDateGuard, db: Db, f: DocDateFacts): Promise<TxnDateRefusal[]>;
export declare function latestSource(sources: SourceDateFact[]): {
    date: string;
    label: string;
    ref: string;
} | null;
export declare function mfgPartyDates<L extends {
    allocs?: {
        mfgDate?: string | null;
    }[] | null;
}>(lines: L[], skip?: (line: L) => boolean): PartyDateFact[];
export declare const lineIndexOf: (field: string) => number | null;
export declare function businessDayOf(at: Date, cutoff: string): string;
export declare function receivedAtOnDocDate(docDate: string, at: Date, cutoff: string, now: Date): Date;
export declare function receivedAtClock(db: Db, scope: {
    companyId: string;
    branchId: string;
}): Promise<{
    cutoff: string;
    now: Date;
}>;
export declare function storedLrDate(db: Db, docType: string, docId: string, accYear: string): Promise<string | null>;
export declare function storedMfgDates(db: Db, docType: string, docId: string, accYear: string, lineTable: 'INVOICE' | 'SHORTAGE_RECEIPT'): Promise<PartyDateFact[]>;
export {};
