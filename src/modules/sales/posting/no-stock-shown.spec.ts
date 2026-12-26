import { Prisma } from '@prisma/client';
import { readNoStockShown } from './no-stock-shown';

const D = (v: string | number) => new Prisma.Decimal(v);
const row = (item: string, line: number, choice: number, input: string | null, qty: string) => ({
  item_id: item,
  item_name: item,
  line_no: input ? line : null,
  choice_no: choice,
  input_id: input,
  input_name: input,
  unit_name: 'KG',
  base_iuc_id: input ? `iuc-${input}` : null,
  qty: D(qty),
});
const client = (recipe: unknown[], stock: Record<string, [number, boolean]> = {}) => ({
  $queryRaw: jest.fn(async (s: TemplateStringsArray) =>
    s.join('').includes('item_recipe_input')
      ? recipe
      : Object.entries(stock).map(([item_id, [qty, allow_neg]]) => ({
          item_id,
          qty: D(qty),
          allow_neg,
        })),
  ),
});
const scope = { companyId: null, branchId: null, godownId: null, withStock: true };
const read = async (c: ReturnType<typeof client>, o = {}) =>
  (await readNoStockShown(c as never, ['CUT'], { ...scope, ...o })).get('CUT');

describe('readNoStockShown (meat shop step 5, plan §4.4)', () => {
  it('42 kg of meat at 1.400 per 1 is 30 kg of the cut, with the meat’s own negative answer', async () => {
    const c = client([row('CUT', 1, 1, 'MEAT', '1.4')], { MEAT: [42, false] });
    expect(await read(c)).toEqual({
      stock: 30,
      allowNegStock: false,
      madeFrom: [
        {
          input_item_id: 'MEAT',
          input_name: 'MEAT',
          unit_name: 'KG',
          qty_per_1: 1.4,
          input_stock: 42,
        },
      ],
    });
  });

  it('several inputs: the scarcest decides, one "no" is a no, and of an "or" the one that gives most', async () => {
    const recipe = [
      row('CUT', 1, 1, 'MEAT', '1'),
      row('CUT', 1, 2, 'LEG', '1'),
      row('CUT', 2, 1, 'SPICE', '0.1'),
    ];
    const got = await read(
      client(recipe, { MEAT: [3, false], LEG: [9, true], SPICE: [0.5, false] }),
    );
    expect(got).toMatchObject({ stock: 5, allowNegStock: false });
    expect(got!.madeFrom.map((m) => m.input_item_id)).toEqual(['LEG', 'SPICE']);
  });

  it('rounds down, gives 0 with no Made from row, and no figure when none was asked for', async () => {
    const c = () => client([row('CUT', 1, 1, 'MEAT', '3')], { MEAT: [2, true] });
    expect((await read(c()))!.stock).toBe(0.6666);
    expect((await read(client([row('CUT', 1, 1, null, '1')])))!.stock).toBe(0);
    expect(await read(c(), { withStock: false })).toMatchObject({
      stock: null,
      madeFrom: [{ input_stock: null }],
    });
  });

  it('shows nothing to sell when one Made from line has no usable input: the post refuses it', async () => {
    const recipe = [
      row('CUT', 1, 1, 'MEAT', '1'),
      { ...row('CUT', 2, 1, 'SPICE', '0.1'), input_id: null, base_iuc_id: null },
    ];
    expect(await read(client(recipe, { MEAT: [30, true] }))).toEqual({
      stock: 0,
      allowNegStock: false,
      madeFrom: [],
    });
  });

  it('an item with stock of its own is absent and costs one read', async () => {
    const c = client([]);
    expect(await read(c)).toBeUndefined();
    expect(c.$queryRaw).toHaveBeenCalledTimes(1);
  });
});
