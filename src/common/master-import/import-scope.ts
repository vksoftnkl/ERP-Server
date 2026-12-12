import type { Prisma } from '@prisma/client';
import { assertMenuRight, type MenuRight } from '../posting/rights';
import { throwForbidden } from '../utils/module-shared.utils';
import { AuthErrorCode } from '../../modules/auth/types/auth-error-codes';

/**
 * Supplier Import plan rev 1 §5.0 (P1-E) — who may call a master import, moved out of
 * CustomerImportService.assertAllowed unchanged: the import menu's own right (no SUPER ADMIN
 * bypass; the card's menu is not read), then the company (the login's working company) and the
 * branch (a live branch of it). Before anything else is read.
 */

type RawClient = Pick<Prisma.TransactionClient, '$queryRaw'>;

/** A live branch of the company (Customer Import decision 25). */
export async function isLiveBranchOf(client: RawClient, companyId: string, branchId: string): Promise<boolean> {
  const [row] = await client.$queryRaw<{ ok: boolean }[]>`
    SELECT EXISTS (
             SELECT 1 FROM public.branch_master
              WHERE br_id = ${branchId}::uuid AND br_comp_id = ${companyId}::uuid
                AND br_is_deleted = false
           ) AS "ok"`;
  return row?.ok === true;
}

/**
 * 403 `<codePrefix>_RIGHT_<RIGHT>` without the menu right, 403 AUTH_COMPANY_NOT_ALLOWED when
 * `companyId` is not the login's working company, 403 AUTH_BRANCH_NOT_ALLOWED when `branchId`
 * is not a live branch of it.
 */
export async function assertImportAllowed(
  client: RawClient,
  input: {
    userId: string | null;
    /** The login's working company (RequestContextService.getCompanyId()). */
    workCompanyId: string | null;
    menuId: number;
    codePrefix: string;
    right: MenuRight;
    /** "open Supplier Import" — the words the rights refusal uses. */
    action: string;
    companyId: string;
    branchId: string;
  },
): Promise<void> {
  await assertMenuRight(client, {
    userId: input.userId,
    menuId: input.menuId,
    right: input.right,
    codePrefix: input.codePrefix,
    action: input.action,
  });
  const work = input.workCompanyId;
  if (!work || work.toLowerCase() !== input.companyId.toLowerCase()) {
    throwForbidden('Another company', [
      {
        field: 'companyId',
        code: AuthErrorCode.COMPANY_NOT_ALLOWED,
        message: work
          ? `Company ${input.companyId} is not the company this login works in (${work})`
          : 'This login works in no company (no home company, and none picked at login)',
      },
    ]);
  }
  if (!(await isLiveBranchOf(client, input.companyId, input.branchId))) {
    throwForbidden("Another company's branch", [
      {
        field: 'branchId',
        code: AuthErrorCode.BRANCH_NOT_ALLOWED,
        message: `Branch ${input.branchId} is not a live branch of company ${input.companyId}`,
      },
    ]);
  }
}
