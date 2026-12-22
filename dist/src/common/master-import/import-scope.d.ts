import type { Prisma } from '@prisma/client';
import { type MenuRight } from '../posting/rights';
type RawClient = Pick<Prisma.TransactionClient, '$queryRaw'>;
export declare function isLiveBranchOf(client: RawClient, companyId: string, branchId: string): Promise<boolean>;
export declare function assertImportAllowed(client: RawClient, input: {
    userId: string | null;
    workCompanyId: string | null;
    menuId: number;
    codePrefix: string;
    right: MenuRight;
    action: string;
    companyId: string;
    branchId: string;
}): Promise<void>;
export {};
