import { ForbiddenException, Type } from '@nestjs/common';
import { PATH_METADATA } from '@nestjs/common/constants';
import { readFileSync } from 'fs';
import { join } from 'path';
import { RequestContextService } from '../../common/request-context/request-context.service';
import { createHouseValidationPipe } from '../../common/validation/house-validation';
import { PrismaService } from '../../database/prisma/prisma.service';
import { SaveDropdownDetailDto } from '../dropdown-details/dto/save-dropdown-detail.dto';
import { SavePrintTemplateDto } from '../settings/print-template/dto/save-print-template.dto';
import {
  DROPDOWN_DESIGNER_MENU_ID,
  DropdownDetailsController,
} from '../dropdown-details/dropdown-details.controller';
import {
  PRINT_TEMPLATE_MENU_ID,
  PrintTemplateController,
} from '../settings/print-template/print-template.controller';
import { SaveGridDetailDto } from './dto/save-grid-detail.dto';
import { GRID_DESIGNER_MENU_ID, GridDetailsController } from './grid-details.controller';

/**
 * What the three designers save is SQL the server runs later (grid_sql, dropdown_sql, ptd_sql), so
 * their 8 write routes ask the right on their own menu. Plan grid-security-2026-12-31, F1 to F4.
 */
const USER = '01963d86-caf0-7b26-89f0-58ac380a2d60';
const ID = '01963d86-caf0-7b26-89f0-58ac380a2d5e';
const VERBS = ['view', 'create', 'edit', 'delete', 'print', 'export', 'post', 'cancel', 'amend', 'override', 'retender'];

type Handlers = Record<string, (arg?: unknown) => Promise<unknown>>;
type Controller = new (service: never, prisma: PrismaService, ctx: RequestContextService) => object;

/** Every service call is recorded in `service`; user_menus answers exactly `granted`. */
function build(Controller: Controller, granted: string[], userId: string | null = USER) {
  const service = jest.fn().mockResolvedValue({ items: [] });
  const $queryRaw = jest
    .fn()
    .mockResolvedValue([Object.fromEntries(VERBS.map((v) => [`um_can_${v}`, granted.includes(v)]))]);
  const controller = new Controller(
    new Proxy({}, { get: (_t, name) => (arg: unknown) => service(name, arg) }) as never,
    { $queryRaw } as unknown as PrismaService,
    { getUserId: () => userId } as unknown as RequestContextService,
  ) as unknown as Handlers;
  return { controller, service, $queryRaw };
}

const ROUTES: [string, Controller, string, unknown, number, string][] = [
  ['POST grid create, new', GridDetailsController, 'save', { grid_name: 'x' }, 73, 'create'],
  ['POST grid create, blank id', GridDetailsController, 'save', { grid_id: '', grid_name: 'x' }, 73, 'create'],
  ['POST grid create, with an id', GridDetailsController, 'save', { grid_id: '7', grid_name: 'x' }, 73, 'edit'],
  ['DELETE grid column-delete', GridDetailsController, 'removeColumn', ID, 73, 'edit'],
  ['DELETE grid delete', GridDetailsController, 'remove', '7', 73, 'delete'],
  ['POST dropdown create, new', DropdownDetailsController, 'save', { dropdown_name: 'x' }, 77, 'create'],
  ['POST dropdown create, blank id', DropdownDetailsController, 'save', { dropdown_id: '', dropdown_name: 'x' }, 77, 'create'],
  ['POST dropdown create, with an id', DropdownDetailsController, 'save', { dropdown_id: '7', dropdown_name: 'x' }, 77, 'edit'],
  ['DELETE dropdown column-delete', DropdownDetailsController, 'removeColumn', ID, 77, 'edit'],
  ['DELETE dropdown delete', DropdownDetailsController, 'remove', '7', 77, 'delete'],
  ['POST template create, new', PrintTemplateController, 'saveTemplate', { ptlCode: 'X' }, 62, 'create'],
  ['POST template create, blank id', PrintTemplateController, 'saveTemplate', { ptlId: '', ptlCode: 'X' }, 62, 'create'],
  ['POST template create, with an id', PrintTemplateController, 'saveTemplate', { ptlId: ID }, 62, 'edit'],
  ['DELETE template delete', PrintTemplateController, 'deleteTemplate', { ptlId: ID }, 62, 'delete'],
];

describe('designer write routes ask the menu right', () => {
  it.each(ROUTES)('%s', async (_name, Controller, method, arg, menuId, right) => {
    // every other right: refused before the service is touched
    const refused = build(Controller, VERBS.filter((verb) => verb !== right));
    const error: unknown = await refused.controller[method](arg).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ForbiddenException);
    expect((error as ForbiddenException).getResponse()).toMatchObject({
      success: false,
      errors: [{ field: 'userId', code: `MENU_RIGHT_${right.toUpperCase()}` }],
    });
    expect(refused.service).not.toHaveBeenCalled();
    expect(refused.$queryRaw.mock.calls[0].slice(1)).toEqual([USER, menuId]);

    // that right alone: through
    const allowed = build(Controller, [right]);
    await expect(allowed.controller[method](arg)).resolves.toMatchObject({ success: true });
    expect(allowed.service).toHaveBeenCalledTimes(1);

    // a request without a user has no rights
    const nobody = build(Controller, VERBS, null);
    await expect(nobody.controller[method](arg)).rejects.toBeInstanceOf(ForbiddenException);
    expect(nobody.service).not.toHaveBeenCalled();
  });

  it.each([
    ['grids', GridDetailsController, ['save', 'removeColumn', 'remove']],
    ['dropdowns', DropdownDetailsController, ['save', 'removeColumn', 'remove']],
    ['print templates', PrintTemplateController, ['saveTemplate', 'deleteTemplate']],
  ] as [string, Controller, string[]][])('every other %s route stays open', async (_name, Controller, guarded) => {
    const proto = Controller.prototype as Record<string, object>;
    const open = Object.getOwnPropertyNames(proto).filter(
      (name) =>
        name !== 'constructor' &&
        Reflect.hasMetadata(PATH_METADATA, proto[name]) &&
        !guarded.includes(name),
    );
    expect(open.length).toBeGreaterThan(0);
    for (const name of open) {
      const { controller, service, $queryRaw } = build(Controller, []);
      await expect(controller[name]({})).resolves.toMatchObject({ success: true });
      expect(service).toHaveBeenCalledTimes(1);
      expect($queryRaw).not.toHaveBeenCalled();
    }
  });

  // What the routes really get: the body after the house ValidationPipe.
  it.each([
    ['grid', GridDetailsController, 'save', SaveGridDetailDto, 'grid_id', { grid_name: 'x', grid_device_type: 'desktop' }],
    ['dropdown', DropdownDetailsController, 'save', SaveDropdownDetailDto, 'dropdown_id', { dropdown_name: 'x', dropdown_sql: 'SELECT 1' }],
    ['template', PrintTemplateController, 'saveTemplate', SavePrintTemplateDto, 'ptlId', { ptlCode: 'X' }],
  ] as [string, Controller, string, Type, string, object][])(
    'a blank %s id is a create after validation',
    async (_name, Controller, method, metatype, idKey, body) => {
      for (const blank of ['', '   ', null]) {
        const dto: unknown = await createHouseValidationPipe().transform({ ...body, [idKey]: blank }, { type: 'body', metatype });
        expect((dto as Record<string, unknown>)[idKey]).toBeUndefined();
        const editOnly = build(Controller, ['view', 'edit']);
        const error: unknown = await editOnly.controller[method](dto).catch((e: unknown) => e);
        expect((error as ForbiddenException).getResponse()).toMatchObject({ errors: [{ code: 'MENU_RIGHT_CREATE' }] });
        expect(editOnly.service).not.toHaveBeenCalled();
      }
    },
  );

  it('names menus 73, 77 and 62', () => {
    expect([GRID_DESIGNER_MENU_ID, DROPDOWN_DESIGNER_MENU_ID, PRINT_TEMPLATE_MENU_ID]).toEqual([73, 77, 62]);
  });

  it('has a worded message for each code', () => {
    const seed = JSON.parse(
      readFileSync(join(__dirname, '../../../prisma/seed/Error_Messages.json'), 'utf8'),
    ) as { rows: { code: string; title: string; line: string; todo: string }[] };
    expect(
      seed.rows
        .filter((m) => m.code.startsWith('MENU_RIGHT_'))
        .map((m) => [m.code, m.title, `${m.line} ${m.todo}`]),
    ).toEqual([
      ['MENU_RIGHT_CREATE', 'Not allowed', 'You have no right to make new ones. Call manager.'],
      ['MENU_RIGHT_EDIT', 'Not allowed', 'You have no right to change this. Call manager.'],
      ['MENU_RIGHT_DELETE', 'Not allowed', 'You have no right to delete this. Call manager.'],
    ]);
  });
});
