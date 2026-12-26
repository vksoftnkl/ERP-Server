import { ForbiddenException } from '@nestjs/common';
import { type MenuRight, NO_RIGHTS, RIGHT_COLUMN } from 'src/common/posting/rights';
import type { RequestContextService } from 'src/common/request-context/request-context.service';
import type { PrismaService } from 'src/database/prisma/prisma.service';
import type { SaveSalesmanCommSchemeDto } from './dto/save-salesman-comm-scheme.dto';
import { SalesmanCommSchemeController } from './salesman-comm-scheme.controller';
import type { SalesmanCommSchemeService } from './salesman-comm-scheme.service';

const ID = '019c6f6c-be87-7a11-8905-36092c46e501';
const USER = '019c6f6c-be87-7a11-8905-36092c46e502';
const save = (schemeId: string | null) => ({ schemeId }) as SaveSalesmanCommSchemeDto;

type Method = 'save' | 'get' | 'remove';
const ROUTES: [string, MenuRight, Method, (c: SalesmanCommSchemeController) => Promise<unknown>][] =
  [
    ['a new scheme', 'create', 'save', (c) => c.save(save(null))],
    ['an edit', 'edit', 'save', (c) => c.save(save(ID))],
    ['get', 'view', 'get', (c) => c.get(ID)],
    ['delete', 'delete', 'remove', (c) => c.remove(ID)],
  ];

describe('SalesmanCommSchemeController', () => {
  const service = { save: jest.fn(), get: jest.fn(), remove: jest.fn() };
  const queryRaw = jest.fn();
  let userId: string | null;
  const controller = new SalesmanCommSchemeController(
    service as unknown as SalesmanCommSchemeService,
    { $queryRaw: queryRaw } as unknown as PrismaService,
    { getUserId: () => userId } as unknown as RequestContextService,
  );
  const grant = (allowed: (right: MenuRight) => boolean) =>
    queryRaw.mockResolvedValue([
      Object.fromEntries(
        (Object.keys(NO_RIGHTS) as MenuRight[]).map((r) => [RIGHT_COLUMN[r], allowed(r)]),
      ),
    ]);

  beforeEach(() => {
    jest.clearAllMocks();
    userId = USER;
  });

  describe.each(ROUTES)('%s', (_name, right, method, call) => {
    const expectRefused = async () => {
      const e = await call(controller).then(
        () => undefined,
        (caught: unknown) => caught,
      );
      expect(e).toBeInstanceOf(ForbiddenException);
      expect((e as ForbiddenException).getResponse()).toMatchObject({
        errors: [{ code: `SMC_RIGHT_${right.toUpperCase()}` }],
      });
      expect(service[method]).not.toHaveBeenCalled();
    };

    it(`needs only the ${right} right on menu 332`, async () => {
      grant((r) => r === right);
      service[method].mockResolvedValue({ schemeId: ID });

      await expect(call(controller)).resolves.toMatchObject({
        success: true,
        data: { schemeId: ID },
      });
      expect(queryRaw.mock.calls[0].slice(1)).toEqual([USER, 332]);
    });

    it('is refused with every other right', async () => {
      grant((r) => r !== right);
      await expectRefused();
    });

    it('is refused without a rights row or a login', async () => {
      queryRaw.mockResolvedValue([]);
      await expectRefused();
      userId = null;
      await expectRefused();
    });
  });
});
