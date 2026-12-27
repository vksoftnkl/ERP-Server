import { assertMenuRight, type MenuRight } from '../../common/posting/rights';
import { throwUnprocessable, type ModuleErrorDetail } from '../../common/utils/module-shared.utils';
import type { PrismaService } from '../../database/prisma/prisma.service';
import { SCV_RIGHT_PREFIX, ScvErrorCode, STOCK_CONVERSION_MENU_ID } from '../../modules/stocks/stock-conversion/stock-conversion.constants';
import type { StockConversionService } from '../../modules/stocks/stock-conversion/stock-conversion.service';
import {
  assertMobileCompany,
  requireMobileAccYear,
  requireMobileBranchOfCompany,
  resolveMobileDevice,
  type MobileDevice,
} from '../common/mobile-scope';

/** What every phone save that posts a Stock Conversion sends. */
export interface MobileMakeRequest {
  deviceUid: string;
  clientUuid: string;
  companyId: string;
  branchId: string;
  docDate: string;
  empId?: string | null;
}

/**
 * The checks a cleaning and a Shop inward share, in this order: the phone, its company, branch and accounting year, the rights
 * on menu 43 (Edit when the id names a draft), and who did it.
 */
export async function mobileMakeScope(
  prisma: PrismaService,
  conversion: StockConversionService,
  userId: string,
  dto: MobileMakeRequest,
  missing: { title: string; message: string },
): Promise<{ device: MobileDevice; branchId: string; accYear: string }> {
  const device = await resolveMobileDevice(prisma, dto.deviceUid);
  await assertMobileCompany(prisma, dto.companyId);
  const branchId = await requireMobileBranchOfCompany(prisma, dto.companyId, dto.branchId, 'branchId');
  const accYear = await requireMobileAccYear(prisma, dto.companyId, dto.docDate, 'docDate');
  const edit = await conversion.changesDraft(dto.clientUuid, accYear);
  const need = (right: MenuRight, action: string) =>
    assertMenuRight(prisma, { userId, menuId: STOCK_CONVERSION_MENU_ID, right, codePrefix: SCV_RIGHT_PREFIX, action });
  await need(edit ? 'edit' : 'create', edit ? 'edit a stock conversion' : 'create a stock conversion');
  await need('post', 'post a stock conversion');
  // kept on the phone since an earlier day, the person may have left (inactive) by now; no company = works for all, as /open lists
  const [person] = dto.empId
    ? await prisma.$queryRaw<Array<{ ok: number }>>`
      SELECT 1 AS ok FROM public.employee_master
       WHERE emp_id = ${dto.empId}::uuid AND NOT emp_is_deleted
         AND (emp_company_id IS NULL OR emp_company_id = ${dto.companyId}::uuid)`
    : [];
  if (!person) {
    throwUnprocessable<ModuleErrorDetail>(missing.title, [{ field: 'empId', message: missing.message, code: ScvErrorCode.CLEANED_BY_REQUIRED }]);
  }
  return { device, branchId, accYear };
}
