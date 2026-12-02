import { Prisma } from '@prisma/client';
export type PartyUseScope = 'SUPPLIER' | 'CUSTOMER' | 'LEDGER';
export interface PartyUse {
    kind: string;
    label: string;
    count: number;
}
type UsageClient = Pick<Prisma.TransactionClient, '$queryRaw'>;
type UseGroup = 'SUPPLIER' | 'CUSTOMER' | 'LEDGER' | 'OWNER';
interface UseKind {
    kind: string;
    one: string;
    many: string;
    group: UseGroup;
    sql: Prisma.Sql;
}
export declare const PARTY_USE_KINDS: readonly UseKind[];
export declare function useGroupsOf(scope: PartyUseScope, withOwners: boolean): UseGroup[];
export declare function partyUses(client: UsageClient, ledId: string, scope: PartyUseScope, withOwners?: boolean): Promise<PartyUse[]>;
export declare function describeUses(uses: readonly PartyUse[]): string;
export {};
