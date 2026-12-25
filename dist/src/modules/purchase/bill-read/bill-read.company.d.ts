import type { RequestContextService } from "../../../common/request-context/request-context.service";
export declare function assertWorkCompany(ctx: Pick<RequestContextService, 'getCompanyId'>, companyId: string, field?: string): void;
