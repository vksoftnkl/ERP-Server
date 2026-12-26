import { Prisma } from '@prisma/client';
import { MeatSheetService } from './meat-sheet.service';

/** Meat shop step 6 on the desktop's Physical Stock: what a sheet with birds or meat gets, and that every other gets nothing. */
const HEADER = { companyId: 'co', branchId: 'br', docDatetime: '2026-12-24T22:10:00+05:30' };

function make() {
  const prisma = {
    $queryRaw: jest.fn(async (s: TemplateStringsArray, ...args: unknown[]) => {
      const q = Prisma.sql(s, ...(args as never[]));
      if (q.sql.includes(`'BIRD' AS "kind"`)) {
        const only = q.values.find(Array.isArray) as string[];
        return [['bird', 'BIRD'], ['meat', 'MEAT']].filter(([i]) => only.includes(i)).map(([i, kind]) => ({ itemId: i, itemName: i, kind, minKg: null, maxKg: null }));
      }
      if (q.sql.includes('FROM inventory.item_master WHERE item_id')) return [{ id: 'rice', name: 'Rice' }, { id: 'meat', name: 'Chicken' }];
      if (q.sql.includes('fn_app_settings_effective')) return [{ v: q.sql.includes('shift2_start') ? '13:30' : '04:00' }];
      return [{ d: '2026-12-24' }];
    }),
  };
  const gateway = { lastArrivals: jest.fn(async () => new Map([['bird', { perCount: new Prisma.Decimal('2.066') }]])) };
  return { service: new MeatSheetService(prisma as never, gateway as never), gateway };
}

describe('MeatSheetService', () => {
  const save = (lines: object[], header: object = {}) => make().service.internalsOf({ header: { ...HEADER, ...header }, lines } as never);

  it('a grocery sheet adds nothing to the save, and its rows say so', async () => {
    await expect(save([{ lineNo: 1, itemId: 'rice' }])).resolves.toEqual({});
    const { service, gateway } = make();
    const page = await service.onSheet(HEADER, { items: [{ itemId: 'rice', bookQty: 5 }], total: 1 } as never);
    expect(page).toEqual({ items: [{ itemId: 'rice', bookQty: 5, countWithWeight: false, perCount: null, blindFixed: false }], total: 1 });
    expect(gateway.lastArrivals).not.toHaveBeenCalled();
  });

  it('birds and meat: Birds on the bird, blind on both, and the count of the day by its time', async () => {
    const { service } = make();
    const page = await service.onSheet(HEADER, { items: [{ itemId: 'bird' }, { itemId: 'meat' }] } as never);
    expect(page.items).toEqual([
      { itemId: 'bird', countWithWeight: true, perCount: 2.066, blindFixed: true },
      { itemId: 'meat', countWithWeight: false, perCount: null, blindFixed: true },
    ]);
    await expect(save([{ lineNo: 1, itemId: 'bird', count: 450 }, { lineNo: 2, itemId: 'meat', count: null }])).resolves.toEqual({ countShift: 2, birds: new Map([[1, 450]]) });
  });

  it('a stored sheet that lost its meat loses its shift, and a cleared count is cleared', async () => {
    await expect(save([{ lineNo: 1, itemId: 'rice', sviId: 'x', count: null }], { svhId: 'h' })).resolves.toEqual({ countShift: null, birds: new Map([[1, null]]) });
  });

  it('birds typed on anything but a live bird are refused, each on its line', async () => {
    const e = await save([{ lineNo: 1, itemId: 'bird', count: 2 }, { lineNo: 2, itemId: 'meat', count: 3 }, { lineNo: 3, itemId: 'rice', count: 1 }]).catch((x: { getStatus(): number; getResponse(): unknown }) => x);
    const refused = e as { getStatus(): number; getResponse(): { errors: Array<{ field: string; code: string; params: object }> } };
    expect(refused.getStatus()).toBe(422);
    expect(refused.getResponse().errors.map((x) => [x.field, x.code, x.params])).toEqual([
      ['lines.1.count', 'MEAT_COUNT_NOT_MEAT', { item: 'Chicken' }],
      ['lines.2.count', 'MEAT_COUNT_NOT_MEAT', { item: 'Rice' }],
    ]);
  });
});
