import type { AskAnswer } from '../ai-answer.schema';
import { type ReadyReportId } from './ready-reports';
export type ReadyChoice = ReadyReportId | 'none';
export type ChooseReport = (question: string, previous: ReadyReportId | null) => Promise<ReadyChoice>;
export declare const CHOICE_FORMAT: {
    readonly type: "object";
    readonly properties: {
        readonly report: {
            readonly type: "string";
            readonly enum: readonly ["sales_total", "sales_by_month", "sales_by_area", "top_items", "top_customers", "sales_returns", "stopped_customers", "purchase_total", "top_suppliers", "stock_value", "negative_stock", "below_reorder", "customer_dues", "supplier_dues", "receipts_total", "payments_total", "money_by_mode", "customer_count", "supplier_count", "none"];
        };
    };
    readonly required: readonly ["report"];
    readonly additionalProperties: false;
};
export declare const CHOICE_PROMPT: string;
export declare function choiceTurn(question: string, previous: ReadyReportId | null): string;
export declare function askReady(input: {
    question: string;
    earlier: readonly string[];
    todayIso: string;
    branchNames: readonly string[];
}, choose: ChooseReport): Promise<AskAnswer>;
