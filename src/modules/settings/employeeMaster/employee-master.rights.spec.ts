import { ForbiddenException } from '@nestjs/common';
import { loadRights } from '../../../common/posting/rights';
import { EmployeeMasterService } from './employee-master.service';

jest.mock('../../../common/posting/rights', () => ({ loadRights: jest.fn() }));

const NONE = { view: false, create: false, edit: false, delete: false };
const ID = '019c6f6c-be87-7a11-8905-36092c46e401';

describe('EmployeeMasterService menu-57 rights', () => {
  const rights = loadRights as jest.Mock;
  let userId: string | null;
  let service: EmployeeMasterService;

  const grant = (byMenu: Record<number, Partial<typeof NONE>>) =>
    rights.mockImplementation(async (_c: unknown, _u: string, menu: number) => ({
      ...NONE,
      ...(byMenu[menu] ?? {}),
    }));
  const refusal = async (p: Promise<unknown>) => {
    const e = await p.then(
      () => null,
      (x: unknown) => x,
    );
    expect(e).toBeInstanceOf(ForbiddenException);
    expect(JSON.stringify((e as ForbiddenException).getResponse())).toContain('NO_MENU_RIGHT');
  };

  beforeEach(() => {
    userId = 'u1';
    rights.mockReset();
    service = new EmployeeMasterService(
      {} as never,
      {} as never,
      { getUserId: () => userId } as never,
      {} as never,
    );
  });

  it('refuses every verb with no menu-57 row', async () => {
    grant({});
    await refusal(service.getById(ID));
    await refusal(service.save({ empName: 'x' } as never));
    await refusal(service.save({ empId: ID, empName: 'x' } as never));
    await refusal(service.softDelete(ID));
    await refusal(service.backfillStaffAdvanceLedgers());
  });

  it('refuses a call with no user', async () => {
    userId = null;
    grant({ 57: { view: true } });
    await refusal(service.getById(ID));
  });

  it('View alone does not allow create / edit / delete (no implied rights)', async () => {
    grant({ 57: { view: true } });
    await refusal(service.save({ empName: 'x' } as never));
    await refusal(service.save({ empId: ID, empName: 'x' } as never));
    await refusal(service.softDelete(ID));
  });

  it('get also accepts View on the Payment / Receipt menus, but write verbs do not', async () => {
    grant({ 100: { view: true, create: true, edit: true, delete: true } });
    // passes the guard, then fails on the empty prisma stub, not with 403
    await expect(service.getById(ID)).rejects.not.toBeInstanceOf(ForbiddenException);
    await refusal(service.save({ empName: 'x' } as never));
    await refusal(service.softDelete(ID));
  });
});
