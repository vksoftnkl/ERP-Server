import type { IncomingHttpHeaders } from 'node:http';
import type { PrismaService } from '../../../database/prisma/prisma.service';
import type { AccessTokenPayload } from '../token.service';
export declare const COMPANY_HEADER = "x-company-id";
export declare const BRANCH_HEADER = "x-branch-id";
export interface HeaderScope {
    companyId: string;
    branchId: string | null;
}
export type HeaderScopeClient = Pick<PrismaService, 'company' | 'branchMaster'>;
export declare function mayPickCompany(userType: string | null | undefined): boolean;
export declare function resolveHeaderScope(client: HeaderScopeClient, token: Pick<AccessTokenPayload, 'company_id' | 'branch_id' | 'user_type'>, headers: IncomingHttpHeaders): Promise<HeaderScope | null>;
