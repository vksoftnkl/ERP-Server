import type { Prisma } from '@prisma/client';
import { businessDateAt, businessDateNow } from '../till/till-dates';
type SqlClient = Pick<Prisma.TransactionClient, '$queryRaw'>;
export declare const DAY_CUTOFF_KEY = "till.day_cutoff";
export declare const DEFAULT_DAY_CUTOFF = "04:00";
export declare function normalizeCutoff(value: string | null | undefined): string;
export declare const businessDateNowFromCutoff: typeof businessDateNow;
export declare const businessDateAtFromCutoff: typeof businessDateAt;
export declare function readDayCutoff(client: SqlClient, scope: {
    companyId: string | null;
    branchId?: string | null;
}): Promise<string>;
export declare function businessTodayFor(client: SqlClient, scope: {
    companyId: string | null;
    branchId?: string | null;
}): Promise<string>;
export declare function istCalendarToday(client: SqlClient): Promise<string>;
export declare function businessDayAtFor(client: SqlClient, at: Date, scope: {
    companyId: string | null;
    branchId?: string | null;
}): Promise<string>;
export declare function readBooksLockDate(client: SqlClient, companyId: string): Promise<string | null>;
export interface FiscalYearFacts {
    fyId: string;
    fyYearName: string;
    fyBeginDate: string;
    fyEndDate: string;
    fyBooksBeginDate: string | null;
    fyStatus: string;
    fyIsCurrent: boolean;
}
export declare function loadFiscalYear(client: SqlClient, companyId: string, accYear: string): Promise<FiscalYearFacts | null>;
export declare function booksBeginOfYear(year: Pick<FiscalYearFacts, 'fyBeginDate' | 'fyBooksBeginDate'>): string;
export declare function booksBeginOf(client: SqlClient, companyId: string, accYear: string): Promise<string | null>;
export declare function yearHoldingDate(client: SqlClient, companyId: string, onDate: string): Promise<FiscalYearFacts | null>;
export declare function yearHoldingToday(client: SqlClient, scope: {
    companyId: string;
    branchId?: string | null;
}): Promise<FiscalYearFacts | null>;
export declare function addDaysIso(iso: string, days: number): string;
export declare function ddmmyyyy(iso: string | null | undefined): string;
export declare function istClockSlash(instant: Date | string | number): string;
export declare function istIso(instant: Date | string | number): string;
export {};
