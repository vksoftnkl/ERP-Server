import { ForbiddenException } from '@nestjs/common';
import type { IncomingHttpHeaders } from 'node:http';
import type { PrismaService } from '../../../database/prisma/prisma.service';
import { UserType } from '../../settings/userAdministration/types/user-administration.enum';
import type { AccessTokenPayload } from '../token.service';
import { AuthErrorCode, authErrorBody } from '../types/auth-error-codes';

/**
 * The company / branch the operator picked at login (owner's option 1, 2026-12-02). The desktop
 * client sends both on every request, as it sends X-Device-Id. They are read ONLY when the
 * access token carries no company: a user bound to no company (user_master.usr_company_id NULL,
 * e.g. VKPOS, a SUPER ADMIN who works in several companies) otherwise reached every
 * token-scoped route with no company at all (GSTIN search answered
 * GSTIN_LOOKUP_COMPANY_GSTIN_MISSING).
 */
export const COMPANY_HEADER = 'x-company-id';
export const BRANCH_HEADER = 'x-branch-id';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** What a header-less request, or one whose token carries a company, never gets: null. */
export interface HeaderScope {
  /** The picked company, as stored (public.companys.comp_id). */
  companyId: string;
  /**
   * The picked branch (public.branch_master.br_id), or null when none was sent or the token
   * carries a branch of its own (the counter's: the token wins).
   */
  branchId: string | null;
}

export type HeaderScopeClient = Pick<PrismaService, 'company' | 'branchMaster'>;

/**
 * Owner's decision (02-12, review Q1): only these roles may work in a picked company. The role is
 * the token's `user_type` claim (user_master.usr_type, signed at login and re-read at every
 * refresh), as the HQ-only rules read it (RequestContextService.getUserType, isHqUserType): no
 * database read per request.
 */
const PICKING_ROLES: ReadonlySet<string> = new Set(
  [UserType.SUPER_ADMIN, UserType.ADMIN].map(roleKey),
);

/** 'Super  Admin', 'SUPER_ADMIN' and 'SUPER ADMIN' are one role. */
function roleKey(role: string): string {
  return role.trim().replace(/[\s_]+/g, ' ').toUpperCase();
}

/** May this role use X-Company-Id / X-Branch-Id at all? A missing role may not. */
export function mayPickCompany(userType: string | null | undefined): boolean {
  return typeof userType === 'string' && PICKING_ROLES.has(roleKey(userType));
}

/**
 * The scope the X-Company-Id / X-Branch-Id headers ask for, checked, or null when they are not
 * to be read. Called by AccessTokenGuard after the token and its session are verified.
 *
 * - The token has a company: null. The token wins and the headers are never read, not even
 *   compared (a mismatch is not refused and not logged).
 * - The token's role is not ADMIN / SUPER ADMIN (or there is none): null, the headers are not
 *   read, never a 403 (owner 02-12: the desktop sends them on every request, so a refusal would
 *   stop that user's whole app). Such a user works with no company, exactly as before.
 * - Neither header (or only empty ones): null. Exactly what the request was before.
 * - Otherwise the user may work in the company / branch by the rule the login screen's company
 *   and branch pickers already follow, and the masters that take a body company
 *   (vehicle, transporter, voucher types: "a user bound to none may name any live company"):
 *     - X-Company-Id names a company that is active and not deleted
 *       (GET /master-lookups/name-id/all-masters?module=companies lists exactly those, to every
 *       logged-in user — a user's home company first, CSP review D1 12-03; there is no
 *       user-to-company table);
 *     - X-Branch-Id, read only while the token has no branch of its own, names a branch of THAT
 *       company that is active and not deleted (GET /master-lookups/branches/by-company/:id).
 *   Anything else is 403 AUTH_COMPANY_NOT_ALLOWED / AUTH_BRANCH_NOT_ALLOWED, never a fall-back
 *   to "no company": a non-uuid, an unknown, inactive or deleted company, a branch of another
 *   company or a dead one, and an X-Branch-Id sent without an X-Company-Id.
 * - A token with its own branch (the counter it logged in at, token.branch_id) keeps that branch,
 *   and the picked company must be THAT branch's company (review SF1, 12-02): a company and a
 *   counter of another company never make one request's scope. Another company is
 *   403 AUTH_COMPANY_NOT_ALLOWED; X-Branch-Id is not read, so one sent alone is ignored (NIT 2).
 *
 * The headers grant nothing else: menu rights stay per user, and a route's own-branch rules keep
 * reading the token's (counter's) branch (RequestContextService.getBranchId).
 */
export async function resolveHeaderScope(
  client: HeaderScopeClient,
  token: Pick<AccessTokenPayload, 'company_id' | 'branch_id' | 'user_type'>,
  headers: IncomingHttpHeaders,
): Promise<HeaderScope | null> {
  if (token.company_id || !mayPickCompany(token.user_type)) {
    return null;
  }
  const companyId = headerValue(headers[COMPANY_HEADER]);
  const branchId = headerValue(headers[BRANCH_HEADER]);
  if (companyId === null && branchId === null) {
    return null;
  }
  // The token's own branch (the counter it logged in at) wins over the header's.
  const counterBranch = token.branch_id || null;
  if (companyId === null) {
    if (counterBranch) {
      return null; // X-Branch-Id alone on a counter token: not read, so not refused (NIT 2)
    }
    refuseBranch('X-Branch-Id was sent without X-Company-Id: send the company the branch is of');
  }
  if (!UUID.test(companyId)) {
    refuseCompany('X-Company-Id is not a company id (a uuid)');
  }
  const pickBranch = branchId !== null && !counterBranch;
  if (pickBranch && !UUID.test(branchId)) {
    refuseBranch('X-Branch-Id is not a branch id (a uuid)');
  }
  const [company, branch, counter] = await Promise.all([
    client.company.findFirst({
      where: { compId: companyId, compIsActive: true, compIsDeleted: false },
      select: { compId: true },
    }),
    pickBranch
      ? client.branchMaster.findFirst({
          where: { brId: branchId, brCompId: companyId, brIsActive: true, brIsDeleted: false },
          select: { brId: true },
        })
      : Promise.resolve(null),
    // SF1: the counter's branch must be of the picked company (ownership only: the token's
    // branch is the token's, live or not).
    counterBranch
      ? client.branchMaster.findFirst({
          where: { brId: counterBranch, brCompId: companyId },
          select: { brId: true },
        })
      : Promise.resolve(null),
  ]);
  if (!company) {
    refuseCompany(`You may not work in company ${companyId}: it is not an active company`);
  }
  if (counterBranch && !counter) {
    refuseCompany(
      `You may not work in company ${companyId} at this counter: its branch ${counterBranch} is of another company`,
    );
  }
  if (pickBranch && !branch) {
    refuseBranch(
      `You may not work in branch ${branchId}: it is not an active branch of company ${companyId}`,
    );
  }
  return { companyId: company.compId, branchId: branch?.brId ?? null };
}

/** One header's value, trimmed; absent or blank is null. A repeated header is kept joined, so it fails the uuid check. */
function headerValue(value: string | string[] | undefined): string | null {
  const text = (Array.isArray(value) ? value.join(',') : (value ?? '')).trim();
  return text.length > 0 ? text : null;
}

function refuseCompany(message: string): never {
  throw new ForbiddenException(
    authErrorBody(message, COMPANY_HEADER, AuthErrorCode.COMPANY_NOT_ALLOWED),
  );
}

function refuseBranch(message: string): never {
  throw new ForbiddenException(
    authErrorBody(message, BRANCH_HEADER, AuthErrorCode.BRANCH_NOT_ALLOWED),
  );
}
