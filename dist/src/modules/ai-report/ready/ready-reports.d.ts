import type { AskAnswer } from '../ai-answer.schema';
import { type ReadyPeriod } from './question-reader';
export declare const READY_REPORT_IDS: readonly ["sales_total", "sales_by_month", "sales_by_area", "top_items", "top_customers", "sales_returns", "stopped_customers", "purchase_total", "top_suppliers", "stock_value", "negative_stock", "below_reorder", "customer_dues", "supplier_dues", "receipts_total", "payments_total", "money_by_mode", "customer_count", "supplier_count"];
export type ReadyReportId = (typeof READY_REPORT_IDS)[number];
export interface ReadyOptions {
    period: ReadyPeriod | null;
    branches: readonly string[];
    top: number | null;
    olderThanDays: number | null;
    payType: 'CASH' | 'CREDIT' | null;
    rank: 'qty' | 'bills' | null;
    chart: 'bar' | 'line' | null;
    todayIso: string;
}
export interface ReadyReport {
    about: string;
    name: string;
    time: 'period' | 'now' | 'months';
    branch: boolean;
    top: boolean;
    olderThan?: boolean;
    payType?: boolean;
    build(o: ReadyOptions): AskAnswer;
}
export declare function periodSql(col: string, p: ReadyPeriod): string;
export declare function periodText(p: ReadyPeriod, todayIso: string): string;
export declare const READY_REPORTS: Readonly<Record<ReadyReportId, ReadyReport>>;
