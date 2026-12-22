import type { Prisma } from '@prisma/client';
import type { SalesRefusal } from '../posting/types/posting.types';
export interface BillGodownLine {
    lineNo: number;
    godownId: string | null | undefined;
}
export interface BillGodownFact {
    gdlId: string;
    gdlName: string;
    gdlBranchId: string;
}
export declare function godownNotInBranchRefusals(branchId: string, branchName: string, lines: readonly BillGodownLine[], godowns: ReadonlyMap<string, BillGodownFact>): SalesRefusal[];
export type BillGodownReader = Pick<Prisma.TransactionClient, 'godownLocation' | 'branchMaster'>;
export declare function billLineGodownRefusals(client: BillGodownReader, branchId: string, lines: readonly BillGodownLine[]): Promise<SalesRefusal[]>;
