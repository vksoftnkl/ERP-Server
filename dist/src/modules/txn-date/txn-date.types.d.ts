export type TxnDateKind = 'OTHER' | 'TILL' | 'SETUP' | 'MOBILE';
export type TxnDateMode = 'NEW' | 'AMEND' | 'CANCEL';
export interface DocDateCheck {
    companyId: string;
    branchId: string | null;
    accYear: string;
    docDate: string;
    field: string;
    userId: string;
    kind?: TxnDateKind;
    mode?: TxnDateMode;
    storedDate?: string | null;
    docTime?: string | null;
    noTill?: boolean;
    einv?: {
        b2b: boolean;
        applicable: boolean;
    };
}
export interface TxnDateRefusal {
    code: string;
    field: string;
    message: string;
    params: Record<string, string>;
    rule?: string;
    source?: string;
    warning?: boolean;
}
export type TxnDateMinReason = 'BOOKS_BEGIN' | 'BOOKS_LOCK' | 'USER_DAYS' | 'TODAY_ONLY';
export type TxnDateMaxReason = 'TODAY' | 'YEAR_END';
export interface TxnDateWindow {
    serverTime: string;
    businessToday: string;
    dayCutoff: string;
    accYear: string;
    yearBegin: string;
    yearEnd: string;
    booksBegin: string;
    yearStatus: 'OPEN' | 'CLOSED' | 'LOCKED';
    booksLockDate: string | null;
    canChangeDate: boolean;
    backDateDays: number | null;
    minDate: string | null;
    maxDate: string | null;
    minReason: TxnDateMinReason | null;
    maxReason: TxnDateMaxReason | null;
    clock: {
        check: 'OFF' | 'WARN' | 'BLOCK';
        limitMinutes: number;
    };
}
