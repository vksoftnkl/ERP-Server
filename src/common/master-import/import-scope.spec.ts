import { HttpException } from '@nestjs/common';
import { assertImportAllowed, isLiveBranchOf } from './import-scope';

const COMPANY = '019c8ea6-19e9-78a8-b15f-749e1cde7292';
const BRANCH = '019c8ea7-b0f5-72d5-96a5-1abfc80cc8ab';

/** Rights row first, then the branch check. */
function clientOf(rights: Record<string, boolean> | null, branchLive: boolean) {
  const client = {
    $queryRaw: jest.fn((strings: TemplateStringsArray) =>
      Promise.resolve(
        strings.join('?').includes('branch_master') ? [{ ok: branchLive }] : rights ? [rights] : [],
      ),
    ),
  };
  return client as typeof client & Parameters<typeof isLiveBranchOf>[0];
}

async function refusal(promise: Promise<unknown>) {
  try {
    await promise;
  } catch (error) {
    if (error instanceof HttpException) {
      return { status: error.getStatus(), body: error.getResponse() as Record<string, unknown> };
    }
    throw error;
  }
  throw new Error('no refusal');
}

const input = (over: Partial<Parameters<typeof assertImportAllowed>[1]> = {}) => ({
  userId: 'u1',
  workCompanyId: COMPANY,
  menuId: 314,
  codePrefix: 'SUPPLIER_IMPORT',
  right: 'view' as const,
  action: 'open Supplier Import',
  companyId: COMPANY,
  branchId: BRANCH,
  ...over,
});

describe('master import scope (Supplier Import plan rev 1 §5.0)', () => {
  it('lets a user with the right, in the working company and a live branch', async () => {
    await expect(assertImportAllowed(clientOf({ um_can_view: true }, true), input())).resolves.toBeUndefined();
  });

  it('refuses without the menu right, with <prefix>_RIGHT_<RIGHT>', async () => {
    const { status, body } = await refusal(assertImportAllowed(clientOf({ um_can_view: false }, true), input()));
    expect(status).toBe(403);
    expect(body).toMatchObject({ errors: [{ field: 'userId', code: 'SUPPLIER_IMPORT_RIGHT_VIEW' }] });
    expect(String(body.message)).toContain('menu 314');
  });

  it('refuses another company, and a login with no company', async () => {
    const other = await refusal(
      assertImportAllowed(clientOf({ um_can_view: true }, true), input({ workCompanyId: 'another' })),
    );
    expect(other).toMatchObject({
      status: 403,
      body: {
        message: 'Another company',
        errors: [
          {
            field: 'companyId',
            code: 'AUTH_COMPANY_NOT_ALLOWED',
            message: `Company ${COMPANY} is not the company this login works in (another)`,
          },
        ],
      },
    });
    const none = await refusal(assertImportAllowed(clientOf({ um_can_view: true }, true), input({ workCompanyId: null })));
    expect(none.body).toMatchObject({
      errors: [{ message: 'This login works in no company (no home company, and none picked at login)' }],
    });
    // The company check is case-blind.
    await expect(
      assertImportAllowed(clientOf({ um_can_view: true }, true), input({ workCompanyId: COMPANY.toUpperCase() })),
    ).resolves.toBeUndefined();
  });

  it('refuses a branch that is not a live branch of the company', async () => {
    const { status, body } = await refusal(assertImportAllowed(clientOf({ um_can_view: true }, false), input()));
    expect(status).toBe(403);
    expect(body).toMatchObject({
      message: "Another company's branch",
      errors: [
        {
          field: 'branchId',
          code: 'AUTH_BRANCH_NOT_ALLOWED',
          message: `Branch ${BRANCH} is not a live branch of company ${COMPANY}`,
        },
      ],
    });
  });

  it('reads a live branch in one query', async () => {
    const client = clientOf(null, true);
    await expect(isLiveBranchOf(client, COMPANY, BRANCH)).resolves.toBe(true);
    expect(client.$queryRaw).toHaveBeenCalledTimes(1);
  });
});
