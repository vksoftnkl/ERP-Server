import type { Prisma } from '@prisma/client';
import { ClockService } from '../clock/clock.service';
import type { DocDateCheck, TxnDateRefusal, TxnDateWindow } from './txn-date.types';
type SqlClient = Pick<Prisma.TransactionClient, '$queryRaw'>;
export declare const MOBILE_DOC_MAX_DAYS_KEY = "system.mobile_doc_max_days";
export declare const MOBILE_DOC_MAX_DAYS_DEFAULT = 7;
export declare class TxnDateService {
    private readonly clock;
    constructor(clock: ClockService);
    businessToday(client: SqlClient, s: {
        companyId: string;
        branchId?: string | null;
    }): Promise<string>;
    yearHolding(client: SqlClient, companyId: string, onDate: string): Promise<string | null>;
    window(client: SqlClient, s: {
        companyId: string;
        branchId?: string | null;
        accYear: string;
        userId: string | null;
    }): Promise<TxnDateWindow>;
    checkDocDate(client: SqlClient, c: DocDateCheck): Promise<TxnDateRefusal[]>;
    assertDocDate(client: SqlClient, c: DocDateCheck): Promise<TxnDateRefusal[]>;
    partyDateDays(client: SqlClient, s: {
        companyId: string;
        branchId?: string | null;
    }): Promise<{
        today: string;
        calendarToday: string;
    }>;
    checkPartyDate(p: {
        docDate: string;
        partyDate?: string | null;
        field: string;
        label: string;
        mayFollowDoc?: boolean;
        today?: string;
        calendarToday?: string;
    }): TxnDateRefusal[];
    checkSourceDate(p: SourceDateCheck): TxnDateRefusal[];
    checkPlanDate(p: {
        docDate: string;
        planDate?: string | null;
        field: string;
        label: string;
    }): TxnDateRefusal[];
    checkBankEventDate(client: SqlClient, p: {
        companyId: string;
        accYear: string;
        eventDate: string;
        field: string;
        label: string;
        today: string;
    }): Promise<TxnDateRefusal[]>;
    private newDateRules;
    private ruleClock;
    private ruleLock;
    private ruleDayClosed;
    private ruleEinvoice;
    private frame;
    private loadLock;
    private loadUser;
    private mobileDay;
    private mobileMaxDays;
}
export interface SourceDateCheck {
    docDate: string;
    sourceDate?: string | null;
    field: string;
    sourceLabel: string;
    sourceRef: string;
}
export declare function checkSourceDate(p: SourceDateCheck): TxnDateRefusal[];
export {};
