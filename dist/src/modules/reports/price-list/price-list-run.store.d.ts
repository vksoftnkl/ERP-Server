import type { AheadEntry, ChangedSinceFrom, PriceLevel, PriceListRow, RunChoices, RunHead, RunTiles, RunWarning, SchemeEntry } from './types/price-list.types';
export declare const RUN_IDLE_MS: number;
export declare const RUN_CAP_PER_USER = 4;
export declare const RUN_CAP_TOTAL = 40;
export declare const RUN_ROW_CAP_TOTAL = 100000;
export interface RunRowExtra {
    ahead: Record<string, AheadEntry[]>;
    isService: boolean;
    offers: {
        kind: 'QTY' | 'OWN';
        text: string;
    }[];
    baseUnitName: string | null;
    bigUnit: {
        name: string;
        factor: string;
    } | null;
}
export interface RunData {
    choices: RunChoices;
    head: RunHead;
    levels: PriceLevel[];
    tiles: RunTiles;
    changedSinceFrom: ChangedSinceFrom;
    groups: {
        key: string;
        name: string;
        count: number;
    }[];
    schemes: SchemeEntry[];
    warnings: RunWarning[];
    rows: PriceListRow[];
    extra: Map<string, RunRowExtra>;
    stockRead: boolean;
    at: string;
    fyText: string | null;
    company: {
        addr1: string | null;
        addr2: string | null;
        addr3: string | null;
        gstin: string | null;
        phone: string | null;
    };
}
export type StoredRun = RunData & {
    readonly runId: string;
    readonly userId: string;
    readonly companyId: string;
    readonly createdAt: number;
    lastUsed: number;
};
export declare class PriceListRunStore {
    private readonly runs;
    now: () => number;
    idleMs: number;
    put(userId: string, companyId: string, data: RunData): StoredRun;
    get(runId: string, userId: string, opts?: {
        companyId?: string | null;
    }): StoredRun | null;
    expiresAt(run: StoredRun): number;
    size(): {
        runs: number;
        rows: number;
    };
    private sweep;
    private enforceCaps;
}
