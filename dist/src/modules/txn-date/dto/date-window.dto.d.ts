export declare class TxnDateWindowQueryDto {
    accYear: string;
}
export declare class TxnDateWindowClockDto {
    check: 'OFF' | 'WARN' | 'BLOCK';
    limitMinutes: number;
}
export declare class TxnDateWindowDto {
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
    minReason: 'BOOKS_BEGIN' | 'BOOKS_LOCK' | 'USER_DAYS' | 'TODAY_ONLY' | null;
    maxReason: 'TODAY' | 'YEAR_END' | null;
    clock: TxnDateWindowClockDto;
}
export declare class TxnDateWindowSuccessDto {
    success: true;
    message: string;
    data: TxnDateWindowDto;
}
