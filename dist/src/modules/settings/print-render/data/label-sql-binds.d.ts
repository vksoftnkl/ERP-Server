export declare const LABEL_BIND_NAMES: readonly ["item_id", "unit_id", "lot_id", "batch_no", "labels"];
export type LabelBindName = (typeof LABEL_BIND_NAMES)[number];
export declare const LABEL_LINE_PROMPTS: readonly ["code", "copies", "price_level"];
export interface LabelRunBinds {
    readonly itemId: string | null;
    readonly unitId: string | null;
    readonly lotId: string | null;
    readonly batchNo: string | null;
    readonly priceLevel: number | null;
}
export declare function labelBindValues(binds: LabelRunBinds | null | undefined, labels: number | null): Record<LabelBindName, unknown>;
export declare function labelLineAnswers(declared: ReadonlySet<string>, row: Readonly<Record<string, unknown>>, binds: LabelRunBinds | null | undefined): Record<string, unknown>;
export declare function labelLineCode(row: Readonly<Record<string, unknown>>): string | null;
