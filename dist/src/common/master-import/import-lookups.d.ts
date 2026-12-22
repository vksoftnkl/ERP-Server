import type { Prisma } from '@prisma/client';
import type { GstinHolderKind } from '../party/party-gstin-duplicate';
type RawClient = Pick<Prisma.TransactionClient, '$queryRaw'>;
export type Match<T> = {
    kind: 'OK';
    entry: T;
} | {
    kind: 'NONE';
} | {
    kind: 'MANY';
};
export declare function matchOne<T>(value: string, entries: readonly T[], keysOf: (entry: T) => (string | null)[], idOf: (entry: T) => string): Match<T>;
export declare function matchNameFirst<T>(value: string, entries: readonly T[], nameOf: (entry: T) => string | null, otherKeysOf: (entry: T) => (string | null)[], idOf: (entry: T) => string): Match<T>;
export interface ImportStateEntry {
    code: string;
    name: string;
    active: boolean;
}
export declare function matchState<T extends ImportStateEntry>(value: string, states: readonly T[]): Match<T>;
export declare function loadStates(client: RawClient): Promise<ImportStateEntry[]>;
export interface GstinHolderEntry {
    gstin: string;
    id: string;
    name: string;
    kind: GstinHolderKind;
}
export declare function gstinHoldersText(holders: readonly GstinHolderEntry[]): string;
export declare function loadGstinHolders(client: RawClient, companyId: string, gstins: readonly string[]): Promise<Map<string, GstinHolderEntry[]>>;
export {};
