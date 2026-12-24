import { HttpStatus } from '@nestjs/common';
import type { RequestContextService } from 'src/common/request-context/request-context.service';
import { AuthErrorCode } from 'src/modules/auth/types/auth-error-codes';
import { purRefuse } from '../common/purchase.errors';

/**
 * The company named in a Read bill request must be the one this login works in (the token's company, else the
 * X-Company-Id picked at login): 403 AUTH_COMPANY_NOT_ALLOWED, the house check of Change Selling Price, Fiscal Years and
 * the imports (SellingPriceBulkService.assertCompanyAllowed). A login that works in no company is refused too.
 */
export function assertWorkCompany(ctx: Pick<RequestContextService, 'getCompanyId'>, companyId: string, field = 'companyId'): void {
  const work = ctx.getCompanyId();
  if (work && work.toLowerCase() === companyId.toLowerCase()) return;
  purRefuse(work ? `Company ${companyId} is not the company this login works in (${work}).`
                 : 'This login works in no company (no home company, and none picked at login).',
            AuthErrorCode.COMPANY_NOT_ALLOWED, work ? field : 'usrCompanyId', HttpStatus.FORBIDDEN);
}
