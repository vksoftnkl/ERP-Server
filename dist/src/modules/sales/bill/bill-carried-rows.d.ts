import { Prisma } from '@prisma/client';
import { type SalesRefusal } from '../posting/types/posting.types';
type Dec = Prisma.Decimal;
type Client = Pick<Prisma.TransactionClient, '$queryRaw'>;
export interface CarriedRow {
    srcCdId: string;
    chgId: string | null;
    name: string | null;
    amount: Dec;
    role?: string | null;
    type?: string | null;
}
export interface CarriedSource {
    docType: string;
    docId: string;
    chgId: string | null;
    live: boolean;
    type?: string | null;
}
export type HeldCarry = ReadonlyMap<string, Dec>;
export type HeldTypes = ReadonlyMap<string, 'ADD' | 'DEDUCT'>;
export declare function heldTypesOf(rows: readonly {
    srcCdId: string | null;
    amount: Dec | number | string | null;
    type: string | null | undefined;
}[]): Map<string, 'ADD' | 'DEDUCT'>;
export declare function heldCarryOf(rows: readonly {
    srcCdId: string | null;
    amount: Dec | number | string | null;
}[]): Map<string, Dec>;
export interface HeldBefore {
    amounts: HeldCarry;
    types: HeldTypes;
}
export declare const NOTHING_HELD: HeldBefore;
export declare function heldBeforeOf(rows: readonly {
    srcCdId: string | null;
    amount: Dec | number | string | null;
    type?: string | null;
}[]): HeldBefore;
export declare function carriedRowRefusals(input: {
    rows: readonly CarriedRow[];
    sources: ReadonlyMap<string, CarriedSource>;
    orderIds: ReadonlySet<string>;
    held?: HeldCarry;
    stood?: HeldCarry;
    heldTypes?: HeldTypes;
}): SalesRefusal[];
export declare function readCarriedSources(client: Client, srcCdIds: readonly string[], lock?: boolean): Promise<Map<string, CarriedSource>>;
export declare function readBillCarriedRows(client: Client, sbId: string): Promise<CarriedRow[]>;
export interface BillSources {
    srcDocType: string | null | undefined;
    srcDocId: string | null | undefined;
    lines: readonly {
        srcDocType: string | null;
        srcDocId: string | null;
        srcItemId: string | null;
    }[];
}
export declare function readBillOrderIds(client: Client, bill: BillSources): Promise<Set<string>>;
export declare function billCarriedRowRefusals(client: Client, sbId: string, sources: BillSources, opts?: {
    held?: HeldCarry;
    stood?: HeldCarry;
    heldTypes?: HeldTypes;
    lock?: boolean;
}): Promise<SalesRefusal[]>;
export {};
