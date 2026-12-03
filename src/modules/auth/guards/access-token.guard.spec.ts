import { ExecutionContext, ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { IS_PUBLIC_KEY } from '../../../common/decorators/public.decorator';
import { IS_OPTIONAL_AUTH_KEY } from '../../../common/decorators/optional-auth.decorator';
import { PASSWORD_CHANGE_ALLOWED_KEY } from '../../../common/decorators/password-change-allowed.decorator';
import type { PrismaService } from '../../../database/prisma/prisma.service';
import type { RequestContextService } from '../../../common/request-context/request-context.service';
import type { AuthEpochService } from '../../app-version/services/auth-epoch.service';
import type { AuthSessionService } from '../auth-session.service';
import type { AccessTokenPayload, TokenService } from '../token.service';
import { AccessTokenGuard } from './access-token.guard';

const CLAIMS = {
  sub: '019e441b-6e48-7918-b246-b857ffb35db1',
  user_type: 'SUPER ADMIN',
  company_id: '019c8ea6-19e9-78a8-b15f-749e1cde7292',
  branch_id: null,
  device_id: null,
} as unknown as AccessTokenPayload;

/** The request the last contextFor built, to read what the guard put on it. */
let lastRequest: Record<string, unknown> = {};

function contextFor(
  meta: { public?: boolean; optional?: boolean; passwordChange?: boolean },
  authorization?: string,
  extraHeaders: Record<string, string> = {},
): ExecutionContext {
  const handler = (): void => undefined;
  if (meta.public) Reflect.defineMetadata(IS_PUBLIC_KEY, true, handler);
  if (meta.optional) Reflect.defineMetadata(IS_OPTIONAL_AUTH_KEY, true, handler);
  if (meta.passwordChange) Reflect.defineMetadata(PASSWORD_CHANGE_ALLOWED_KEY, true, handler);
  const request = {
    method: 'GET',
    headers: { ...(authorization ? { authorization } : {}), ...extraHeaders },
  };
  lastRequest = request;
  return {
    getHandler: () => handler,
    getClass: () => class {},
    switchToHttp: () => ({
      getRequest: () => request,
    }),
  } as unknown as ExecutionContext;
}

describe('AccessTokenGuard', () => {
  let verifyAccessToken: jest.Mock;
  let assertActive: jest.Mock;
  let setUserId: jest.Mock;
  let setCompanyId: jest.Mock;
  let setBranchId: jest.Mock;
  let setHeaderBranchId: jest.Mock;
  let setHomeCompanyId: jest.Mock;
  let findUnique: jest.Mock;
  let companyFind: jest.Mock;
  let branchFind: jest.Mock;
  let guard: AccessTokenGuard;

  beforeEach(() => {
    verifyAccessToken = jest.fn().mockReturnValue(CLAIMS);
    assertActive = jest.fn().mockResolvedValue(undefined);
    setUserId = jest.fn();
    setCompanyId = jest.fn();
    setBranchId = jest.fn();
    setHeaderBranchId = jest.fn();
    setHomeCompanyId = jest.fn();
    findUnique = jest.fn().mockResolvedValue({ usrMustChangePassword: true });
    companyFind = jest.fn().mockResolvedValue(null);
    branchFind = jest.fn().mockResolvedValue(null);
    guard = new AccessTokenGuard(
      new Reflector(),
      { verifyAccessToken } as unknown as TokenService,
      { assertAccessTokenIsActive: assertActive } as unknown as AuthSessionService,
      {
        setUserId,
        setUserType: jest.fn(),
        setCompanyId,
        setBranchId,
        setHeaderBranchId,
        setHomeCompanyId,
        setDeviceId: jest.fn(),
      } as unknown as RequestContextService,
      { assertTokenEpoch: jest.fn() } as unknown as AuthEpochService,
      {
        userMaster: { findUnique },
        company: { findFirst: companyFind },
        branchMaster: { findFirst: branchFind },
      } as unknown as PrismaService,
    );
  });

  it('refuses a normal route without a token', async () => {
    await expect(guard.canActivate(contextFor({}))).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('lets a @Public route through without reading the token', async () => {
    await expect(guard.canActivate(contextFor({ public: true }, 'Bearer abc'))).resolves.toBe(true);
    expect(verifyAccessToken).not.toHaveBeenCalled();
  });

  it('@OptionalAuth with no Authorization header: anonymous, no user or company set', async () => {
    await expect(guard.canActivate(contextFor({ optional: true }))).resolves.toBe(true);
    expect(verifyAccessToken).not.toHaveBeenCalled();
    expect(setUserId).not.toHaveBeenCalled();
    expect(setCompanyId).not.toHaveBeenCalled();
  });

  it('@OptionalAuth with a token: checked and read like any route', async () => {
    await expect(guard.canActivate(contextFor({ optional: true }, 'Bearer abc'))).resolves.toBe(
      true,
    );
    expect(verifyAccessToken).toHaveBeenCalledWith('abc');
    expect(assertActive).toHaveBeenCalled();
    expect(setUserId).toHaveBeenCalledWith(CLAIMS.sub);
    expect(setCompanyId).toHaveBeenCalledWith(CLAIMS.company_id);
    expect(setHomeCompanyId).toHaveBeenCalledWith(CLAIMS.company_id);
  });

  it('@OptionalAuth still refuses a malformed or bad token', async () => {
    await expect(
      guard.canActivate(contextFor({ optional: true }, 'Basic abc')),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    verifyAccessToken.mockImplementation(() => {
      throw new UnauthorizedException('expired');
    });
    await expect(
      guard.canActivate(contextFor({ optional: true }, 'Bearer old')),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  describe('review step 6 (U8): a session whose password must change', () => {
    const errorCodeOf = async (p: Promise<unknown>): Promise<unknown> =>
      p.then(
        () => null,
        (e: ForbiddenException) =>
          (e.getResponse() as { errors: { code: string }[] }).errors[0].code,
      );

    it('a normal token never reads the user row', async () => {
      await expect(guard.canActivate(contextFor({}, 'Bearer abc'))).resolves.toBe(true);
      expect(findUnique).not.toHaveBeenCalled();
    });

    it('refuses every other route with 403 AUTH_PASSWORD_CHANGE_REQUIRED while the flag stands', async () => {
      verifyAccessToken.mockReturnValue({ ...CLAIMS, pwc: true });
      const attempt = guard.canActivate(contextFor({}, 'Bearer abc'));
      await expect(attempt).rejects.toBeInstanceOf(ForbiddenException);
      expect(await errorCodeOf(guard.canActivate(contextFor({}, 'Bearer abc')))).toBe(
        'AUTH_PASSWORD_CHANGE_REQUIRED',
      );
      expect(findUnique).toHaveBeenCalledWith({
        where: { usrId: CLAIMS.sub },
        select: { usrMustChangePassword: true },
      });
    });

    it('lets POST /auth/change-password (@AllowWhilePasswordChangeRequired) through without a read', async () => {
      verifyAccessToken.mockReturnValue({ ...CLAIMS, pwc: true });
      await expect(
        guard.canActivate(contextFor({ passwordChange: true }, 'Bearer abc')),
      ).resolves.toBe(true);
      expect(findUnique).not.toHaveBeenCalled();
    });

    it('once the user has changed it, the same session goes on (no new login)', async () => {
      verifyAccessToken.mockReturnValue({ ...CLAIMS, pwc: true });
      findUnique.mockResolvedValue({ usrMustChangePassword: false });
      await expect(guard.canActivate(contextFor({}, 'Bearer abc'))).resolves.toBe(true);
    });

    it('a user row that is gone is refused too', async () => {
      verifyAccessToken.mockReturnValue({ ...CLAIMS, pwc: true });
      findUnique.mockResolvedValue(null);
      await expect(guard.canActivate(contextFor({}, 'Bearer abc'))).rejects.toBeInstanceOf(
        ForbiddenException,
      );
    });

    it('a @Public route is never gated', async () => {
      verifyAccessToken.mockReturnValue({ ...CLAIMS, pwc: true });
      await expect(guard.canActivate(contextFor({ public: true }, 'Bearer abc'))).resolves.toBe(
        true,
      );
    });
  });

  describe('owner option 1 (2026-12-02): X-Company-Id / X-Branch-Id for a token with no company', () => {
    const AMAZON = '019c8ea6-19e9-78a8-b15f-749e1cde7292';
    const ACME = '019c8ea7-b0f5-72d5-96a5-1abfc80cc8ab';
    const SCM = '019cc7fc-3547-74a6-b65b-179b9db989a6';
    const NO_COMPANY = { ...CLAIMS, company_id: null, branch_id: null };
    const PICKED = { 'x-company-id': AMAZON, 'x-branch-id': ACME };
    const errorOf = async (p: Promise<unknown>) =>
      p.then(
        () => null,
        (e: ForbiddenException) => ({
          status: e.getStatus(),
          code: (e.getResponse() as { errors: { code: string }[] }).errors[0].code,
        }),
      );

    it('uses the checked headers as the request company and work branch', async () => {
      verifyAccessToken.mockReturnValue(NO_COMPANY);
      companyFind.mockResolvedValue({ compId: AMAZON });
      branchFind.mockResolvedValue({ brId: ACME });
      await expect(guard.canActivate(contextFor({}, 'Bearer abc', PICKED))).resolves.toBe(true);
      expect(setCompanyId).toHaveBeenLastCalledWith(AMAZON);
      // CSP review R1: the picked company is the request's, never the login's home company
      expect(setHomeCompanyId).toHaveBeenCalledWith(null);
      expect(setHomeCompanyId).toHaveBeenCalledTimes(1);
      expect(setHeaderBranchId).toHaveBeenCalledWith(ACME);
      // the counter branch (own-branch rights) stays the token's: none
      expect(setBranchId).toHaveBeenCalledWith(null);
      expect(setBranchId).toHaveBeenCalledTimes(1);
      expect(lastRequest.contextScope).toEqual({ company_id: AMAZON, branch_id: ACME });
      expect(companyFind).toHaveBeenCalledWith({
        where: { compId: AMAZON, compIsActive: true, compIsDeleted: false },
        select: { compId: true },
      });
      expect(branchFind).toHaveBeenCalledWith({
        where: { brId: ACME, brCompId: AMAZON, brIsActive: true, brIsDeleted: false },
        select: { brId: true },
      });
    });

    it('refuses a company that is not live: 403 AUTH_COMPANY_NOT_ALLOWED', async () => {
      verifyAccessToken.mockReturnValue(NO_COMPANY);
      companyFind.mockResolvedValue(null);
      expect(await errorOf(guard.canActivate(contextFor({}, 'Bearer abc', PICKED)))).toEqual({
        status: 403,
        code: 'AUTH_COMPANY_NOT_ALLOWED',
      });
      expect(setCompanyId).not.toHaveBeenCalledWith(AMAZON);
    });

    it('refuses a branch of another company: 403 AUTH_BRANCH_NOT_ALLOWED', async () => {
      verifyAccessToken.mockReturnValue(NO_COMPANY);
      companyFind.mockResolvedValue({ compId: SCM });
      branchFind.mockResolvedValue(null);
      expect(
        await errorOf(
          guard.canActivate(contextFor({}, 'Bearer abc', { 'x-company-id': SCM, 'x-branch-id': ACME })),
        ),
      ).toEqual({ status: 403, code: 'AUTH_BRANCH_NOT_ALLOWED' });
    });

    it('refuses a non-uuid without reading the database', async () => {
      verifyAccessToken.mockReturnValue(NO_COMPANY);
      expect(
        await errorOf(guard.canActivate(contextFor({}, 'Bearer abc', { 'x-company-id': '1 OR 1=1' }))),
      ).toEqual({ status: 403, code: 'AUTH_COMPANY_NOT_ALLOWED' });
      expect(companyFind).not.toHaveBeenCalled();
    });

    it('a token WITH a company ignores the headers (no read, no refusal, token scope)', async () => {
      verifyAccessToken.mockReturnValue({ ...CLAIMS, branch_id: null });
      await expect(
        guard.canActivate(
          contextFor({}, 'Bearer abc', { 'x-company-id': SCM, 'x-branch-id': 'not-a-uuid' }),
        ),
      ).resolves.toBe(true);
      expect(setCompanyId).toHaveBeenCalledTimes(1);
      expect(setCompanyId).toHaveBeenCalledWith(CLAIMS.company_id);
      expect(setHeaderBranchId).not.toHaveBeenCalled();
      expect(companyFind).not.toHaveBeenCalled();
      expect(lastRequest.contextScope).toEqual({ company_id: CLAIMS.company_id, branch_id: null });
    });

    it('no header: exactly as before (token scope, no read)', async () => {
      verifyAccessToken.mockReturnValue(NO_COMPANY);
      await expect(guard.canActivate(contextFor({}, 'Bearer abc'))).resolves.toBe(true);
      expect(setCompanyId).toHaveBeenCalledTimes(1);
      expect(setCompanyId).toHaveBeenCalledWith(null);
      expect(setHeaderBranchId).not.toHaveBeenCalled();
      expect(companyFind).not.toHaveBeenCalled();
      expect(lastRequest.contextScope).toEqual({ company_id: null, branch_id: null });
    });

    it('@Public and anonymous @OptionalAuth calls never read the headers', async () => {
      await expect(guard.canActivate(contextFor({ public: true }, undefined, PICKED))).resolves.toBe(
        true,
      );
      await expect(
        guard.canActivate(contextFor({ optional: true }, undefined, PICKED)),
      ).resolves.toBe(true);
      expect(companyFind).not.toHaveBeenCalled();
      expect(setCompanyId).not.toHaveBeenCalled();
      expect(lastRequest.contextScope).toBeUndefined();
    });

    it("SF1: a counter token (branch, no company) may pick only its branch's company", async () => {
      const COUNTER = '019d9b39-3dbd-702a-8c7a-90aa1bee679a';
      const counterToken = { ...NO_COMPANY, branch_id: COUNTER };
      verifyAccessToken.mockReturnValue(counterToken);
      companyFind.mockResolvedValue({ compId: SCM });
      branchFind.mockResolvedValue(null); // the counter's branch is not of SCM
      expect(
        await errorOf(guard.canActivate(contextFor({}, 'Bearer abc', { 'x-company-id': SCM }))),
      ).toEqual({ status: 403, code: 'AUTH_COMPANY_NOT_ALLOWED' });
      // the counter's own company: accepted, the counter branch stays the work branch
      companyFind.mockResolvedValue({ compId: AMAZON });
      branchFind.mockResolvedValue({ brId: COUNTER });
      await expect(guard.canActivate(contextFor({}, 'Bearer abc', PICKED))).resolves.toBe(true);
      expect(setCompanyId).toHaveBeenLastCalledWith(AMAZON);
      expect(setHeaderBranchId).toHaveBeenLastCalledWith(null);
      expect(lastRequest.contextScope).toEqual({ company_id: AMAZON, branch_id: COUNTER });
      expect(branchFind).toHaveBeenLastCalledWith({
        where: { brId: COUNTER, brCompId: AMAZON },
        select: { brId: true },
      });
    });

    it('NIT 2: a counter token sending only X-Branch-Id goes through unchanged', async () => {
      verifyAccessToken.mockReturnValue({ ...NO_COMPANY, branch_id: '019d9b39-3dbd-702a-8c7a-90aa1bee679a' });
      await expect(
        guard.canActivate(contextFor({}, 'Bearer abc', { 'x-branch-id': ACME })),
      ).resolves.toBe(true);
      expect(companyFind).not.toHaveBeenCalled();
      expect(setHeaderBranchId).not.toHaveBeenCalled();
      expect(lastRequest.contextScope).toEqual({
        company_id: null,
        branch_id: '019d9b39-3dbd-702a-8c7a-90aa1bee679a',
      });
    });

    it('owner 02-12: a CASHIER with no home company: headers ignored, no 403, no read', async () => {
      verifyAccessToken.mockReturnValue({ ...NO_COMPANY, user_type: 'CASHIER' });
      await expect(
        guard.canActivate(contextFor({}, 'Bearer abc', { 'x-company-id': 'junk', 'x-branch-id': ACME })),
      ).resolves.toBe(true);
      await expect(guard.canActivate(contextFor({}, 'Bearer abc', PICKED))).resolves.toBe(true);
      expect(companyFind).not.toHaveBeenCalled();
      expect(setCompanyId).not.toHaveBeenCalledWith(AMAZON);
      expect(setHeaderBranchId).not.toHaveBeenCalled();
      expect(lastRequest.contextScope).toEqual({ company_id: null, branch_id: null });
    });

    it('owner 02-12: an ADMIN with no home company: headers used; no role: ignored', async () => {
      verifyAccessToken.mockReturnValue({ ...NO_COMPANY, user_type: 'ADMIN' });
      companyFind.mockResolvedValue({ compId: AMAZON });
      branchFind.mockResolvedValue({ brId: ACME });
      await expect(guard.canActivate(contextFor({}, 'Bearer abc', PICKED))).resolves.toBe(true);
      expect(setCompanyId).toHaveBeenLastCalledWith(AMAZON);
      expect(lastRequest.contextScope).toEqual({ company_id: AMAZON, branch_id: ACME });
      companyFind.mockClear();
      verifyAccessToken.mockReturnValue({ ...NO_COMPANY, user_type: null });
      await expect(guard.canActivate(contextFor({}, 'Bearer abc', PICKED))).resolves.toBe(true);
      expect(companyFind).not.toHaveBeenCalled();
      expect(lastRequest.contextScope).toEqual({ company_id: null, branch_id: null });
    });

    it('a password-change session is refused for that first, before the headers', async () => {
      verifyAccessToken.mockReturnValue({ ...NO_COMPANY, pwc: true });
      expect(
        await errorOf(guard.canActivate(contextFor({}, 'Bearer abc', { 'x-company-id': 'bad' }))),
      ).toEqual({ status: 403, code: 'AUTH_PASSWORD_CHANGE_REQUIRED' });
    });
  });
});
