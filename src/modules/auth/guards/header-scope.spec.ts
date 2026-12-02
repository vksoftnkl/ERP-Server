import { ForbiddenException } from '@nestjs/common';
import { mayPickCompany, resolveHeaderScope, type HeaderScopeClient } from './header-scope';

const AMAZON = '019c8ea6-19e9-78a8-b15f-749e1cde7292';
const ACME = '019c8ea7-b0f5-72d5-96a5-1abfc80cc8ab';
const SCM = '019cc7fc-3547-74a6-b65b-179b9db989a6';
const SCM_BRANCH = '019d8f8a-d076-74eb-a8cf-5fc369372236';
const DEAD = '01a1f253-8579-7014-be11-d6f742c5842e';
const COUNTER = '019d9b39-3dbd-702a-8c7a-90aa1bee679a';

/** A SUPER ADMIN with no home company (as VKPOS was): the role that may pick. */
const NO_COMPANY = { company_id: null, branch_id: null, user_type: 'SUPER ADMIN' };

/** Live companies and branches as the pickers list them: active, not deleted. */
const LIVE_COMPANIES = new Set([AMAZON, SCM]);
const LIVE_BRANCHES = new Map([
  [ACME, AMAZON],
  [SCM_BRANCH, SCM],
]);
/** Every branch and its company, live or not (the counter's branch is checked for ownership only). */
const BRANCH_OWNER = new Map([...LIVE_BRANCHES, [COUNTER, AMAZON]]);

function clientDouble() {
  const companyFind = jest.fn(
    ({ where }: { where: { compId: string; compIsActive: boolean; compIsDeleted: boolean } }) => {
      expect(where.compIsActive).toBe(true);
      expect(where.compIsDeleted).toBe(false);
      return Promise.resolve(
        LIVE_COMPANIES.has(where.compId.toLowerCase()) ? { compId: where.compId.toLowerCase() } : null,
      );
    },
  );
  const branchFind = jest.fn(
    ({
      where,
    }: {
      where: { brId: string; brCompId: string; brIsActive?: boolean; brIsDeleted?: boolean };
    }) => {
      if (where.brIsActive === undefined) {
        // the counter's ownership check: no live filter
        const owner = BRANCH_OWNER.get(where.brId.toLowerCase());
        return Promise.resolve(owner === where.brCompId.toLowerCase() ? { brId: where.brId } : null);
      }
      expect(where.brIsActive).toBe(true);
      expect(where.brIsDeleted).toBe(false);
      const owner = LIVE_BRANCHES.get(where.brId.toLowerCase());
      return Promise.resolve(
        owner && owner === where.brCompId.toLowerCase() ? { brId: where.brId.toLowerCase() } : null,
      );
    },
  );
  const client = {
    company: { findFirst: companyFind },
    branchMaster: { findFirst: branchFind },
  } as unknown as HeaderScopeClient;
  return { client, companyFind, branchFind };
}

async function refusal(p: Promise<unknown>): Promise<{ status: number; code: string; field: string }> {
  try {
    await p;
  } catch (e) {
    expect(e).toBeInstanceOf(ForbiddenException);
    const ex = e as ForbiddenException;
    const body = ex.getResponse() as { errors: { code: string; field: string }[] };
    return { status: ex.getStatus(), code: body.errors[0].code, field: body.errors[0].field };
  }
  throw new Error('expected a refusal');
}

describe('resolveHeaderScope (X-Company-Id / X-Branch-Id, owner option 1 2026-12-02)', () => {
  it('a token with no company takes the picked company and branch', async () => {
    const { client } = clientDouble();
    await expect(
      resolveHeaderScope(client, NO_COMPANY, { 'x-company-id': AMAZON, 'x-branch-id': ACME }),
    ).resolves.toEqual({ companyId: AMAZON, branchId: ACME });
  });

  it('a company alone is enough (no branch picked)', async () => {
    const { client, branchFind } = clientDouble();
    await expect(resolveHeaderScope(client, NO_COMPANY, { 'x-company-id': AMAZON })).resolves.toEqual({
      companyId: AMAZON,
      branchId: null,
    });
    expect(branchFind).not.toHaveBeenCalled();
  });

  it('upper-case ids and spaces around them are read as the stored id', async () => {
    const { client } = clientDouble();
    await expect(
      resolveHeaderScope(client, NO_COMPANY, {
        'x-company-id': ` ${AMAZON.toUpperCase()} `,
        'x-branch-id': ACME.toUpperCase(),
      }),
    ).resolves.toEqual({ companyId: AMAZON, branchId: ACME });
  });

  it('no header, or blank ones: null, and the database is not read (unchanged request)', async () => {
    const { client, companyFind, branchFind } = clientDouble();
    await expect(resolveHeaderScope(client, NO_COMPANY, {})).resolves.toBeNull();
    await expect(
      resolveHeaderScope(client, NO_COMPANY, { 'x-company-id': '  ', 'x-branch-id': '' }),
    ).resolves.toBeNull();
    expect(companyFind).not.toHaveBeenCalled();
    expect(branchFind).not.toHaveBeenCalled();
  });

  it('a token WITH a company: the headers are ignored, even naming another or a bad company', async () => {
    const { client, companyFind } = clientDouble();
    const token = { company_id: AMAZON, branch_id: null, user_type: 'SUPER ADMIN' };
    await expect(
      resolveHeaderScope(client, token, { 'x-company-id': SCM, 'x-branch-id': SCM_BRANCH }),
    ).resolves.toBeNull();
    await expect(
      resolveHeaderScope(client, token, { 'x-company-id': 'not-a-uuid', 'x-branch-id': DEAD }),
    ).resolves.toBeNull();
    expect(companyFind).not.toHaveBeenCalled();
  });

  it("a counter token (own branch) keeps it: X-Branch-Id is not read; the counter's company is accepted", async () => {
    const { client, branchFind } = clientDouble();
    const token = { company_id: null, branch_id: COUNTER, user_type: 'ADMIN' };
    await expect(
      resolveHeaderScope(client, token, { 'x-company-id': AMAZON, 'x-branch-id': 'junk' }),
    ).resolves.toEqual({ companyId: AMAZON, branchId: null });
    // only the ownership check of the counter's branch, never the header branch
    expect(branchFind).toHaveBeenCalledTimes(1);
    expect(branchFind).toHaveBeenCalledWith({
      where: { brId: COUNTER, brCompId: AMAZON },
      select: { brId: true },
    });
  });

  it("SF1: a counter token picking ANOTHER company than its branch's: 403 AUTH_COMPANY_NOT_ALLOWED", async () => {
    const { client } = clientDouble();
    const token = { company_id: null, branch_id: COUNTER, user_type: 'ADMIN' };
    expect(
      await refusal(resolveHeaderScope(client, token, { 'x-company-id': SCM, 'x-branch-id': SCM_BRANCH })),
    ).toEqual({ status: 403, code: 'AUTH_COMPANY_NOT_ALLOWED', field: 'x-company-id' });
    expect(
      (await refusal(resolveHeaderScope(client, token, { 'x-company-id': SCM }))).code,
    ).toBe('AUTH_COMPANY_NOT_ALLOWED');
  });

  it('NIT 2: a counter token sending only X-Branch-Id: ignored (null, no read, no 403)', async () => {
    const { client, companyFind, branchFind } = clientDouble();
    const token = { company_id: null, branch_id: COUNTER, user_type: 'ADMIN' };
    for (const branch of [SCM_BRANCH, 'junk']) {
      await expect(resolveHeaderScope(client, token, { 'x-branch-id': branch })).resolves.toBeNull();
    }
    expect(companyFind).not.toHaveBeenCalled();
    expect(branchFind).not.toHaveBeenCalled();
  });

  it('refuses a company id that is not a uuid: 403 AUTH_COMPANY_NOT_ALLOWED', async () => {
    const { client, companyFind } = clientDouble();
    expect(
      await refusal(resolveHeaderScope(client, NO_COMPANY, { 'x-company-id': 'amazon' })),
    ).toEqual({ status: 403, code: 'AUTH_COMPANY_NOT_ALLOWED', field: 'x-company-id' });
    expect(companyFind).not.toHaveBeenCalled();
  });

  it('refuses a repeated X-Company-Id (two values joined are not a uuid)', async () => {
    const { client } = clientDouble();
    expect(
      (await refusal(resolveHeaderScope(client, NO_COMPANY, { 'x-company-id': [AMAZON, SCM] })))
        .code,
    ).toBe('AUTH_COMPANY_NOT_ALLOWED');
  });

  it('refuses an unknown, inactive or deleted company: 403 AUTH_COMPANY_NOT_ALLOWED', async () => {
    const { client } = clientDouble();
    for (const id of [DEAD, '00000000-0000-0000-0000-000000000000']) {
      expect(
        await refusal(resolveHeaderScope(client, NO_COMPANY, { 'x-company-id': id })),
      ).toEqual({ status: 403, code: 'AUTH_COMPANY_NOT_ALLOWED', field: 'x-company-id' });
    }
  });

  it('a dead company with a live branch of it is still a company refusal', async () => {
    const { client } = clientDouble();
    expect(
      (await refusal(resolveHeaderScope(client, NO_COMPANY, { 'x-company-id': DEAD, 'x-branch-id': ACME })))
        .code,
    ).toBe('AUTH_COMPANY_NOT_ALLOWED');
  });

  it("refuses a branch of another company: 403 AUTH_BRANCH_NOT_ALLOWED", async () => {
    const { client } = clientDouble();
    expect(
      await refusal(
        resolveHeaderScope(client, NO_COMPANY, { 'x-company-id': AMAZON, 'x-branch-id': SCM_BRANCH }),
      ),
    ).toEqual({ status: 403, code: 'AUTH_BRANCH_NOT_ALLOWED', field: 'x-branch-id' });
  });

  it('refuses an unknown / dead branch and a branch id that is not a uuid', async () => {
    const { client } = clientDouble();
    for (const branch of [DEAD, 'acme-foods']) {
      expect(
        (await refusal(
          resolveHeaderScope(client, NO_COMPANY, { 'x-company-id': AMAZON, 'x-branch-id': branch }),
        )).code,
      ).toBe('AUTH_BRANCH_NOT_ALLOWED');
    }
  });

  describe('owner 02-12 (review Q1): only ADMIN / SUPER ADMIN may pick a company', () => {
    it('mayPickCompany: ADMIN and SUPER ADMIN in any spelling; nothing else, nothing missing', () => {
      for (const role of ['ADMIN', 'SUPER ADMIN', ' super  admin ', 'SUPER_ADMIN', 'admin']) {
        expect(mayPickCompany(role)).toBe(true);
      }
      for (const role of ['CASHIER', 'USER', 'STORE MANAGER', 'HO FINANCE', 'SUPERADMIN', '', null, undefined]) {
        expect(mayPickCompany(role)).toBe(false);
      }
    });

    it('an ADMIN with no home company: the headers are used', async () => {
      const { client } = clientDouble();
      await expect(
        resolveHeaderScope(
          client,
          { ...NO_COMPANY, user_type: 'ADMIN' },
          { 'x-company-id': AMAZON, 'x-branch-id': ACME },
        ),
      ).resolves.toEqual({ companyId: AMAZON, branchId: ACME });
    });

    it('a SUPER ADMIN with no home company: the headers are used', async () => {
      const { client } = clientDouble();
      await expect(
        resolveHeaderScope(client, NO_COMPANY, { 'x-company-id': SCM, 'x-branch-id': SCM_BRANCH }),
      ).resolves.toEqual({ companyId: SCM, branchId: SCM_BRANCH });
    });

    it('a CASHIER (or USER, or no role) with no home company: ignored, never a 403, no read', async () => {
      const { client, companyFind, branchFind } = clientDouble();
      for (const user_type of ['CASHIER', 'USER', null]) {
        const token = { company_id: null, branch_id: null, user_type };
        // a good pick, a dead company, junk, a branch alone: all ignored alike
        for (const headers of [
          { 'x-company-id': AMAZON, 'x-branch-id': ACME },
          { 'x-company-id': DEAD },
          { 'x-company-id': 'junk', 'x-branch-id': 'junk' },
          { 'x-branch-id': ACME },
        ]) {
          await expect(resolveHeaderScope(client, token, headers)).resolves.toBeNull();
        }
      }
      expect(companyFind).not.toHaveBeenCalled();
      expect(branchFind).not.toHaveBeenCalled();
    });

    it('a CASHIER on a counter (SF1 case) is ignored too: the role rule comes first', async () => {
      const { client, companyFind, branchFind } = clientDouble();
      const token = { company_id: null, branch_id: COUNTER, user_type: 'CASHIER' };
      await expect(resolveHeaderScope(client, token, { 'x-company-id': SCM })).resolves.toBeNull();
      expect(companyFind).not.toHaveBeenCalled();
      expect(branchFind).not.toHaveBeenCalled();
    });
  });

  it('refuses X-Branch-Id without X-Company-Id (never a silent "no company")', async () => {
    const { client, companyFind } = clientDouble();
    expect(
      await refusal(resolveHeaderScope(client, NO_COMPANY, { 'x-branch-id': ACME })),
    ).toEqual({ status: 403, code: 'AUTH_BRANCH_NOT_ALLOWED', field: 'x-branch-id' });
    expect(companyFind).not.toHaveBeenCalled();
  });
});
