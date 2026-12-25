export type ReadyPeriod = {
    kind: 'today' | 'yesterday' | 'this_week' | 'last_week' | 'this_month' | 'last_month';
} | {
    kind: 'fy';
    startYear: number;
    current: boolean;
} | {
    kind: 'month';
    year: number;
    month: number;
} | {
    kind: 'last_days';
    days: number;
};
export interface QuestionParts {
    periods: ReadyPeriod[];
    branches: string[];
    top: number | null;
    olderThanDays: number | null;
    payType: 'CASH' | 'CREDIT' | null;
    payModes: boolean;
    rank: 'qty' | 'bills' | null;
    chart: 'bar' | 'line' | null;
    compare: boolean;
    dues: boolean;
    area: boolean;
    state: boolean;
    stopped: boolean;
    group: boolean;
    byDay: boolean;
    bills: boolean;
    purchase: boolean;
    item: boolean;
    customer: boolean;
    supplier: boolean;
    hasSubject: boolean;
    unknown: string[];
}
export declare function fyStartYear(todayIso: string): number;
export declare function readQuestion(question: string, todayIso: string, branchNames: readonly string[]): QuestionParts;
