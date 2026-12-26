import { Prisma } from '@prisma/client';
import { ItemRecipeService, bulkGodownId } from './item-recipe.service';
import type { ItemRecipeGateway, RecipeItemRecord, RecipeRowRecord } from './item-recipe.gateway';

/**
 * Kit phase 1 A — ItemRecipeService without a database: the deterministic bulk godown id, the
 * Scrap fields, the recipe cost of a hamper over a pack (one level), menu 30's line keys, and
 * the card save's refusals (plan §6.3). The same refusals run over HTTP on the dev data in
 * test/kit-p1-made-from-http.e2e-spec.ts.
 */
const D = (v: Prisma.Decimal.Value) => new Prisma.Decimal(v);
const ITEM = '01a22000-0000-7000-8000-000000000001';
const SUGAR = '01a22000-0000-7000-8000-000000000002';
const PACK1KG = '01a22000-0000-7000-8000-000000000003';
const KAJU = '01a22000-0000-7000-8000-000000000004';
const BRANCH = '019c8ea7-b0f5-72d5-96a5-1abfc80cc8ab';

const info = (itemId: string, over: Partial<RecipeItemRecord> = {}): RecipeItemRecord => ({
  itemId,
  itemName:
    itemId === ITEM
      ? 'Hamper'
      : itemId === SUGAR
        ? 'SUGAR'
        : itemId === PACK1KG
          ? 'Sugar 1 kg Pkt'
          : 'KAJU',
  itemCompanyId: 'co',
  isService: false,
  isActive: true,
  isDeleted: false,
  stockPolicy: 'NORMAL',
  isPackOfInput: false,
  packingCharge: D(0),
  baseUnitId: 'u',
  baseUnitName: 'Box',
  baseUnitUqc: 'BOX',
  recipeLineCount: 0,
  recipeRowCount: 0,
  ...over,
});
const row = (
  itemId: string,
  lineNo: number,
  inputItemId: string,
  qty: string,
  loss = '0',
  choiceNo = 1,
): RecipeRowRecord => ({
  iriId: `${itemId}-${lineNo}-${choiceNo}`,
  itemId,
  lineNo,
  choiceNo,
  inputItemId,
  qty: D(qty),
  lossPct: D(loss),
  inputName: inputItemId === SUGAR ? 'SUGAR' : inputItemId === PACK1KG ? 'Sugar 1 kg Pkt' : 'KAJU',
  inputBaseUnitId: 'u',
  inputBaseUnitName: inputItemId === SUGAR ? 'kg' : 'Box',
  inputBaseUnitUqc: null,
});

function build(gateway: Partial<Record<keyof ItemRecipeGateway, jest.Mock>>) {
  const priceWriter = { updatePrice: jest.fn() };
  const service = new ItemRecipeService(
    {} as never,
    gateway as unknown as ItemRecipeGateway,
    { getUserId: () => '019e441b-6e48-7918-b246-b857ffb35db1' } as never,
    { resolveEffective: jest.fn().mockResolvedValue([]) } as never,
    priceWriter as never,
  );
  return { service, priceWriter };
}

describe('bulkGodownId', () => {
  it('is a uuid v5 of item + branch: the same pair always gives the same id, any case', () => {
    const a = bulkGodownId(ITEM, BRANCH);
    expect(a).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(bulkGodownId(ITEM.toUpperCase(), BRANCH.toUpperCase())).toBe(a);
    expect(bulkGodownId(SUGAR, BRANCH)).not.toBe(a);
  });
});

describe('assertScrapFields', () => {
  const { service } = build({});
  const code = (fn: () => void): string | null => {
    try {
      fn();
      return null;
    } catch (e) {
      return (e as { response: { errors: Array<{ code: string }> } }).response.errors[0].code;
    }
  };
  it('NIT 7: Scrap of = itself is ITEM_SCRAP_OF_SELF with the item name, any case of the id', () => {
    let error: unknown;
    try {
      service.assertScrapFields({
        itemId: ITEM,
        itemName: 'ZT Paper scrap',
        isScrap: true,
        scrapRate: 4,
        scrapOfItemId: ITEM.toUpperCase(),
      });
    } catch (e) {
      error = e;
    }
    expect(error).toMatchObject({
      status: 422,
      response: {
        errors: [
          {
            field: 'item_scrap_of_item_id',
            code: 'ITEM_SCRAP_OF_SELF',
            params: { item: 'ZT Paper scrap' },
          },
        ],
      },
    });
  });
  it('refuses a Scrap rate or Scrap of without the tick, and Scrap of = itself', () => {
    expect(
      code(() =>
        service.assertScrapFields({
          itemId: null,
          isScrap: false,
          scrapRate: 10,
          scrapOfItemId: null,
        }),
      ),
    ).toBe('ITEM_SCRAP_FIELDS_WITHOUT_TICK');
    expect(
      code(() =>
        service.assertScrapFields({
          itemId: ITEM,
          isScrap: false,
          scrapRate: null,
          scrapOfItemId: SUGAR,
        }),
      ),
    ).toBe('ITEM_SCRAP_FIELDS_WITHOUT_TICK');
    expect(
      code(() =>
        service.assertScrapFields({
          itemId: ITEM,
          isScrap: true,
          scrapRate: 40,
          scrapOfItemId: ITEM,
        }),
      ),
    ).toBe('ITEM_SCRAP_OF_SELF');
    expect(
      code(() =>
        service.assertScrapFields({
          itemId: ITEM,
          isScrap: true,
          scrapRate: 40,
          scrapOfItemId: SUGAR,
        }),
      ),
    ).toBeNull();
    expect(
      code(() =>
        service.assertScrapFields({
          itemId: ITEM,
          isScrap: false,
          scrapRate: null,
          scrapOfItemId: null,
        }),
      ),
    ).toBeNull();
  });
});

describe('recipeCosts / lineKeys (one level: a pack input costs its own recipe)', () => {
  // Hamper = Sugar 1 kg Pkt (its recipe: SUGAR 1 kg + 1 %, packing 0.80) + KAJU 200.00, packing 25.
  const gateway = {
    recipeRows: jest.fn(async (_c: unknown, ids: string[]) => [
      ...(ids.includes(ITEM) ? [row(ITEM, 1, PACK1KG, '1'), row(ITEM, 2, KAJU, '1')] : []),
      ...(ids.includes(PACK1KG) ? [row(PACK1KG, 1, SUGAR, '1', '1')] : []),
    ]),
    items: jest.fn(
      async (_c: unknown, ids: string[]) =>
        new Map(
          ids.map((id) => [
            id,
            id === ITEM
              ? info(ITEM, { packingCharge: D(25), recipeRowCount: 2, recipeLineCount: 2 })
              : id === PACK1KG
                ? info(PACK1KG, {
                    packingCharge: D('0.80'),
                    recipeRowCount: 1,
                    recipeLineCount: 1,
                    isPackOfInput: true,
                  })
                : info(id),
          ]),
        ),
    ),
    baseLineCosts: jest.fn(
      async (_c: unknown, _s: unknown, ids: string[]) =>
        new Map(
          ids.map((id) => [
            id,
            {
              itemId: id,
              ipmId: `p-${id}`,
              costWot: id === SUGAR ? D('40.40') : id === KAJU ? D(200) : null,
              mrp: null,
              branchId: null,
            },
          ]),
        ),
    ),
  };

  it("works the hamper from the pack's recipe cost (41.604) and KAJU's line cost", async () => {
    const { service } = build(gateway);
    const costs = await service.recipeCosts({} as never, { companyId: 'co', branchId: BRANCH }, [
      ITEM,
    ]);
    expect(costs.get(ITEM)?.costWot?.toFixed()).toBe('266.604');
    expect(gateway.baseLineCosts.mock.calls[0][2].sort()).toEqual([KAJU, SUGAR].sort());
  });

  it('meat shop step 5: a Normal made input costs its own stock, else its line cost, never its birds', async () => {
    const meat = (stock: Map<string, Prisma.Decimal>) => ({
      ...gateway,
      recipeRows: jest.fn(async (_c: unknown, ids: string[]) => [
        ...(ids.includes(ITEM) ? [row(ITEM, 1, KAJU, '1.3')] : []),
        ...(ids.includes(KAJU) ? [row(KAJU, 1, SUGAR, '1.4')] : []),
      ]),
      items: jest.fn(
        async (_c: unknown, ids: string[]) =>
          new Map(ids.map((id) => [id, info(id, { recipeRowCount: id === SUGAR ? 0 : 1 })])),
      ),
      stockCosts: jest.fn().mockResolvedValue(stock),
    });
    const cost = async (g: ReturnType<typeof meat>, branchId: string | null) =>
      (await build(g).service.recipeCosts({} as never, { companyId: 'co', branchId }, [ITEM]))
        .get(ITEM)
        ?.costWot?.toFixed();
    expect(await cost(meat(new Map([[KAJU, D(210)]])), BRANCH)).toBe('273');
    expect(await cost(meat(new Map()), BRANCH)).toBe('260');
    // An All branches line has no one branch's stock to read: the line cost.
    const all = meat(new Map([[KAJU, D(210)]]));
    expect(await cost(all, null)).toBe('260');
    expect(all.stockCosts).not.toHaveBeenCalled();
  });

  it('menu 30 keys: × the line unit factor, with GST by stockCostWithGst, in words', async () => {
    const { service } = build(gateway);
    const [line] = await service.lineKeys({} as never, { companyId: 'co', branchId: BRANCH }, [
      { itemId: ITEM, unitFactor: 2, unitName: 'Twin', taxPerc: 18 },
    ]);
    expect(line.recipeCostWot).toBe(533.208);
    expect(line.recipeCost).toBe(629.18544);
    expect(line.recipeText).toBe(
      'Sugar 1 kg Pkt 1.000 Box × 41.604 + KAJU 1.000 Box × 200.00 + packing 25.00 (× 2 per Twin)',
    );
    expect(line.recipeMissing).toBeNull();
  });

  it('an item without a recipe answers four nulls', async () => {
    const { service } = build({ ...gateway, recipeRows: jest.fn().mockResolvedValue([]) });
    const [line] = await service.lineKeys({} as never, { companyId: 'co', branchId: BRANCH }, [
      { itemId: KAJU, unitFactor: 1, unitName: 'Box', taxPerc: 5 },
    ]);
    expect(line).toMatchObject({
      recipeCostWot: null,
      recipeCost: null,
      recipeText: null,
      recipeMissing: null,
    });
  });
});

describe('syncCardRecipe — the refusals (plan §6.3), before anything is written', () => {
  const tx = () => ({
    itemRecipeInput: {
      findMany: jest.fn().mockResolvedValue([]),
      updateMany: jest.fn(),
      update: jest.fn(),
      create: jest.fn(),
    },
    itemBulkGodown: {
      findMany: jest.fn().mockResolvedValue([]),
      update: jest.fn(),
      upsert: jest.fn(),
      updateMany: jest.fn(),
    },
    itemMaster: {
      findMany: jest.fn(async ({ where }: { where: { itemId: { in: string[] } } }) =>
        where.itemId.in.map((id) => ({
          itemId: id,
          itemDefaultTaxId: id === ITEM ? 't5' : 't18',
          itemInclTax: false,
        })),
      ),
    },
    itemTaxHistory: { findMany: jest.fn().mockResolvedValue([]) },
    taxRateMaster: {
      findMany: jest.fn().mockResolvedValue([
        { taxId: 't5', taxRatePerc: D(5), taxCessBasis: 'NONE' },
        { taxId: 't18', taxRatePerc: D(18), taxCessBasis: 'NONE' },
      ]),
    },
  });
  const gatewayFor = (
    item: Partial<RecipeItemRecord>,
    inputs: Record<string, Partial<RecipeItemRecord>> = {},
    users: unknown[] = [],
  ) => ({
    items: jest.fn(
      async (_c: unknown, ids: string[]) =>
        new Map(ids.map((id) => [id, id === ITEM ? info(ITEM, item) : info(id, inputs[id] ?? {})])),
    ),
    usersOf: jest.fn().mockResolvedValue(users),
    stockAnywhere: jest
      .fn()
      .mockResolvedValue({ branchId: BRANCH, branchName: 'Acme CBE', qty: D(12) }),
    godowns: jest.fn().mockResolvedValue(
      new Map([
        [
          'g-other',
          {
            godownId: 'g-other',
            godownName: 'Salem - HO',
            branchId: 'other',
            branchName: 'HO',
            isLive: true,
          },
        ],
        [
          'g-cbe',
          {
            godownId: 'g-cbe',
            godownName: 'Warehouse',
            branchId: BRANCH,
            branchName: 'Acme CBE',
            isLive: true,
          },
        ],
      ]),
    ),
    branches: jest
      .fn()
      .mockResolvedValue(new Map([[BRANCH, { branchId: BRANCH, branchName: 'Acme CBE' }]])),
    recipeRows: jest.fn().mockResolvedValue([]),
    bulkGodowns: jest.fn().mockResolvedValue([]),
  });
  const run = async (
    gateway: ReturnType<typeof gatewayFor>,
    args: { recipe?: unknown[]; bulk?: unknown[]; before?: string | null; confirmed?: boolean },
  ): Promise<{ status: number; code: string; params?: unknown; confirmable?: boolean } | 'ok'> => {
    const { service } = build(gateway as never);
    const t = tx();
    try {
      await service.syncCardRecipe(t as never, {
        itemId: ITEM,
        before:
          args.before === undefined
            ? { itemStockPolicy: 'NORMAL' }
            : args.before === null
              ? null
              : { itemStockPolicy: args.before },
        recipeInputs: args.recipe as never,
        bulkGodowns: args.bulk as never,
        gstConfirmed: args.confirmed === true,
      });
      return 'ok';
    } catch (e) {
      const err = e as {
        getStatus(): number;
        response: { errors: Array<{ code: string; params?: unknown; confirmable?: boolean }> };
      };
      const first = err.response.errors[0];
      // A refusal writes nothing.
      expect(t.itemRecipeInput.create).not.toHaveBeenCalled();
      expect(t.itemRecipeInput.updateMany).not.toHaveBeenCalled();
      expect(t.itemBulkGodown.upsert).not.toHaveBeenCalled();
      return {
        status: err.getStatus(),
        code: first.code,
        params: first.params,
        confirmable: first.confirmable,
      };
    }
  };
  const line = (inputId: string, qty: number, extra: Record<string, unknown> = {}) => ({
    iri_line_no: 1,
    iri_input_item_id: inputId,
    iri_qty: qty,
    ...extra,
  });

  it('INPUT_SELF, QTY_INVALID (with the unit), LOSS_INVALID', async () => {
    expect(await run(gatewayFor({}), { recipe: [line(ITEM, 1)] })).toMatchObject({
      status: 422,
      code: 'ITEM_RECIPE_INPUT_SELF',
    });
    expect(await run(gatewayFor({}), { recipe: [line(KAJU, 0)] })).toMatchObject({
      status: 422,
      code: 'ITEM_RECIPE_QTY_INVALID',
      params: { unit: 'Box' },
    });
    expect(
      await run(gatewayFor({}), { recipe: [line(KAJU, 1, { iri_loss_pct: 100 })] }),
    ).toMatchObject({ code: 'ITEM_RECIPE_LOSS_INVALID' });
    expect(
      await run(gatewayFor({}), { recipe: [line(KAJU, 1, { iri_loss_pct: -0.5 })] }),
    ).toMatchObject({ code: 'ITEM_RECIPE_LOSS_INVALID' });
  });

  it('INPUT_TWICE across lines and "or" rows; ITEM_DUPLICATE_CHILD_ROWS for one line + choice twice', async () => {
    expect(
      await run(gatewayFor({}), {
        recipe: [line(KAJU, 1), { ...line(KAJU, 2), iri_line_no: 1, iri_choice_no: 2 }],
      }),
    ).toMatchObject({ code: 'ITEM_RECIPE_INPUT_TWICE', params: { input: 'KAJU' } });
    expect(await run(gatewayFor({}), { recipe: [line(KAJU, 1), line(SUGAR, 1)] })).toMatchObject({
      status: 400,
      code: 'ITEM_DUPLICATE_CHILD_ROWS',
    });
  });

  it("INPUT_NOT_STOCK for a new pick that is a service, inactive or another company's", async () => {
    for (const bad of [
      { isService: true },
      { isActive: false },
      { itemCompanyId: 'other' },
      { isDeleted: true },
    ]) {
      expect(await run(gatewayFor({}, { [KAJU]: bad }), { recipe: [line(KAJU, 1)] })).toMatchObject(
        {
          code: 'ITEM_RECIPE_INPUT_NOT_STOCK',
        },
      );
    }
  });

  it('PACK_NEEDS_ONE_INPUT, POLICY_NEEDS_RECIPE, PACK_INPUT_HAS_RECIPE, INPUT_IS_HAMPER', async () => {
    expect(
      await run(gatewayFor({ isPackOfInput: true }), {
        recipe: [line(SUGAR, 1), { ...line(KAJU, 1), iri_line_no: 2 }],
      }),
    ).toMatchObject({ code: 'ITEM_RECIPE_PACK_NEEDS_ONE_INPUT' });
    expect(await run(gatewayFor({ stockPolicy: 'MAKE_WHEN_SHORT' }), { recipe: [] })).toMatchObject(
      {
        code: 'ITEM_RECIPE_POLICY_NEEDS_RECIPE',
        params: { policy: 'Make when short at the bill' },
      },
    );
    expect(
      await run(
        gatewayFor(
          { isPackOfInput: true },
          { [PACK1KG]: { recipeRowCount: 1, isPackOfInput: true } },
        ),
        {
          recipe: [line(PACK1KG, 1)],
        },
      ),
    ).toMatchObject({ code: 'ITEM_RECIPE_PACK_INPUT_HAS_RECIPE' });
    expect(
      await run(gatewayFor({}, { [KAJU]: { recipeRowCount: 3, isPackOfInput: false, stockPolicy: 'MAKE_WHEN_SHORT' } }), {
        recipe: [line(KAJU, 1)],
      }),
    ).toMatchObject({ code: 'ITEM_RECIPE_INPUT_IS_HAMPER' });
  });

  it('meat shop step 5: a Normal input that is itself made ends the chain; No stock / Make when short do not', async () => {
    // BONELESS (No stock of its own) from CLEANED MEAT (Normal, made from LIVE BROILER).
    const cut = (stockPolicy: string) =>
      run(gatewayFor({ stockPolicy: 'NO_STOCK' }, { [KAJU]: { recipeRowCount: 1, stockPolicy } }), {
        recipe: [line(KAJU, 1.3)],
        before: 'NO_STOCK',
        confirmed: true,
      });
    expect(await cut('NORMAL')).toBe('ok');
    expect(await cut('MAKE_WHEN_SHORT')).toMatchObject({ code: 'ITEM_RECIPE_INPUT_IS_HAMPER' });
    expect(await cut('NO_STOCK')).toMatchObject({ code: 'ITEM_RECIPE_INPUT_NO_STOCK' });
    // The other side: CLEANED MEAT, used by BONELESS, is given its live bird.
    const user = { inputItemId: ITEM, itemId: PACK1KG, itemName: 'BONELESS', isPackOfInput: false };
    expect(await run(gatewayFor({}, {}, [user]), { recipe: [line(KAJU, 1.4)], confirmed: true })).toBe('ok');
  });

  it("USED_AS_PACK_INPUT: a bulk given a recipe; a hamper's input given several inputs is a hamper in a hamper", async () => {
    const packUser = {
      inputItemId: ITEM,
      itemId: PACK1KG,
      itemName: 'Sugar 1 kg Pkt',
      isPackOfInput: true,
    };
    expect(await run(gatewayFor({}, {}, [packUser]), { recipe: [line(KAJU, 1)] })).toMatchObject({
      code: 'ITEM_RECIPE_USED_AS_PACK_INPUT',
      params: { item: 'Hamper', pack: 'Sugar 1 kg Pkt' },
    });
    const hamperUser = { ...packUser, itemName: 'Big Hamper', isPackOfInput: false };
    // NIT 7: its own code, with the item and the hamper it goes into.
    const whenShort = gatewayFor({ stockPolicy: 'MAKE_WHEN_SHORT' }, {}, [hamperUser]);
    expect(await run(whenShort, { recipe: [line(KAJU, 1)] })).toMatchObject({
      status: 422,
      code: 'ITEM_RECIPE_IS_HAMPER_INPUT',
      params: { item: 'Hamper', hamper: 'Big Hamper' },
    });
    // A PACK used inside a hamper is fine (Q10: an input may be a pack).
    expect(
      await run(gatewayFor({ isPackOfInput: true }, {}, [hamperUser]), {
        recipe: [line(SUGAR, 1)],
        confirmed: true,
      }),
    ).toBe('ok');
  });

  it('NO_STOCK_HAS_STOCK only when the policy turns to No stock of its own', async () => {
    expect(
      await run(gatewayFor({ stockPolicy: 'NO_STOCK' }), { recipe: [line(KAJU, 1)] }),
    ).toMatchObject({
      code: 'ITEM_RECIPE_NO_STOCK_HAS_STOCK',
      params: { item: 'Hamper', qty: '12 Box', branch: 'Acme CBE' },
    });
    expect(
      await run(gatewayFor({ stockPolicy: 'NO_STOCK' }), {
        recipe: [line(KAJU, 1)],
        before: 'NO_STOCK',
        confirmed: true,
      }),
    ).toBe('ok');
  });

  it('bulk godown rows: NOT_IN_BRANCH, TWICE', async () => {
    expect(
      await run(gatewayFor({}), { bulk: [{ ibg_branch_id: BRANCH, ibg_godown_id: 'g-other' }] }),
    ).toMatchObject({
      code: 'ITEM_BULK_GODOWN_NOT_IN_BRANCH',
      params: { godown: 'Salem - HO', branch: 'Acme CBE' },
    });
    expect(
      await run(gatewayFor({}), {
        bulk: [
          { ibg_branch_id: BRANCH, ibg_godown_id: 'g-cbe' },
          { ibg_branch_id: BRANCH, ibg_godown_id: 'g-cbe' },
        ],
      }),
    ).toMatchObject({ code: 'ITEM_BULK_GODOWN_TWICE', params: { branch: 'Acme CBE' } });
  });

  it('GST_BELOW_INPUT is a 409, confirmable, and a confirmed save goes through', async () => {
    const refused = await run(gatewayFor({}), { recipe: [line(KAJU, 1)] });
    expect(refused).toMatchObject({
      status: 409,
      code: 'ITEM_RECIPE_GST_BELOW_INPUT',
      confirmable: true,
      params: { item: 'Hamper', rate: 5, input: 'KAJU', inputRate: 18 },
    });
    expect(await run(gatewayFor({}), { recipe: [line(KAJU, 1)], confirmed: true })).toBe('ok');
  });

  it('GST_BELOW_INPUT is not asked again when the save keeps the tax and the first choices', async () => {
    const gateway = gatewayFor({});
    const { service } = build(gateway as never);
    const t = tx();
    t.itemRecipeInput.findMany.mockResolvedValue([
      {
        iriId: 'r1',
        iriLineNo: 1,
        iriChoiceNo: 1,
        iriInputItemId: KAJU,
        iriQty: D(1),
        iriLossPct: D(0),
        iriIsActive: true,
      },
    ]);
    await expect(
      service.syncCardRecipe(t as never, {
        itemId: ITEM,
        before: { itemStockPolicy: 'NORMAL', itemDefaultTaxId: 't5' },
        taxId: 't5',
        recipeInputs: [{ iri_id: 'r1', iri_line_no: 1, iri_input_item_id: KAJU, iri_qty: 1 }],
        bulkGodowns: undefined,
        gstConfirmed: false,
      }),
    ).resolves.toBeDefined();
    // ... but a changed tax asks again.
    await expect(
      service.syncCardRecipe(t as never, {
        itemId: ITEM,
        before: { itemStockPolicy: 'NORMAL', itemDefaultTaxId: 't18' },
        taxId: 't5',
        recipeInputs: [{ iri_id: 'r1', iri_line_no: 1, iri_input_item_id: KAJU, iri_qty: 1 }],
        bulkGodowns: undefined,
        gstConfirmed: false,
      }),
    ).rejects.toMatchObject({ response: { errors: [{ code: 'ITEM_RECIPE_GST_BELOW_INPUT' }] } });
  });

  it('NIT 10: qty and loss rounded to the column scale, then judged — QTY_INVALID / LOSS_INVALID, never a CHECK 500', async () => {
    // 0.0000004 is above 0 but rounds to 0 at 6 dp.
    expect(await run(gatewayFor({}), { recipe: [line(KAJU, 0.0000004)] })).toMatchObject({
      status: 422,
      code: 'ITEM_RECIPE_QTY_INVALID',
      params: { unit: 'Box' },
    });
    // 99.99995 is below 100 but rounds to 100 at 4 dp.
    expect(
      await run(gatewayFor({}), { recipe: [line(KAJU, 1, { iri_loss_pct: 99.99995 })] }),
    ).toMatchObject({ status: 422, code: 'ITEM_RECIPE_LOSS_INVALID' });
    // Out of range as sent: the same codes.
    expect(await run(gatewayFor({}), { recipe: [line(KAJU, -0.0000001)] })).toMatchObject({
      code: 'ITEM_RECIPE_QTY_INVALID',
    });
    expect(
      await run(gatewayFor({}), { recipe: [line(KAJU, 1, { iri_loss_pct: 100.00001 })] }),
    ).toMatchObject({ code: 'ITEM_RECIPE_LOSS_INVALID' });
    // 0.0000005 rounds UP to 0.000001 and 99.99994 down to 99.9999: both pass.
    expect(
      await run(gatewayFor({}), {
        recipe: [line(KAJU, 0.0000005, { iri_loss_pct: 99.99994 })],
        confirmed: true,
      }),
    ).toBe('ok');
  });

  it('NIT 10: the rows are written at the column scale (6 dp qty, 4 dp loss; a loss rounding to 0 is 0)', async () => {
    const { service } = build(gatewayFor({}) as never);
    const t = tx();
    await service.syncCardRecipe(t as never, {
      itemId: ITEM,
      before: { itemStockPolicy: 'NORMAL' },
      recipeInputs: [
        { iri_line_no: 1, iri_input_item_id: KAJU, iri_qty: 0.0000005, iri_loss_pct: 1.23456 },
        { iri_line_no: 2, iri_input_item_id: SUGAR, iri_qty: 2.1234565, iri_loss_pct: -0.00001 },
      ],
      bulkGodowns: undefined,
      gstConfirmed: true,
    });
    const written = t.itemRecipeInput.create.mock.calls.map(
      ([arg]: [{ data: { iriQty: Prisma.Decimal; iriLossPct: Prisma.Decimal } }]) => [
        arg.data.iriQty.toFixed(),
        arg.data.iriLossPct.toFixed(),
      ],
    );
    expect(written).toEqual([
      ['0.000001', '1.2346'],
      ['2.123457', '0'],
    ]);
  });

  it('NIT 6: a NEW pick whose Stock policy is No stock is ITEM_RECIPE_INPUT_NO_STOCK; a kept row is not judged', async () => {
    expect(
      await run(gatewayFor({}, { [KAJU]: { stockPolicy: 'NO_STOCK' } }), {
        recipe: [line(KAJU, 1)],
        confirmed: true,
      }),
    ).toMatchObject({ status: 422, code: 'ITEM_RECIPE_INPUT_NO_STOCK', params: { input: 'KAJU' } });
    // The stored row keeps its input (not a new pick): the save goes through.
    const { service } = build(gatewayFor({}, { [KAJU]: { stockPolicy: 'NO_STOCK' } }) as never);
    const t = tx();
    t.itemRecipeInput.findMany.mockResolvedValue([
      {
        iriId: 'r1',
        iriLineNo: 1,
        iriChoiceNo: 1,
        iriInputItemId: KAJU,
        iriQty: D(1),
        iriLossPct: D(0),
        iriIsActive: true,
      },
    ]);
    await expect(
      service.syncCardRecipe(t as never, {
        itemId: ITEM,
        before: { itemStockPolicy: 'NORMAL', itemDefaultTaxId: 't5' },
        taxId: 't5',
        recipeInputs: [{ iri_id: 'r1', iri_line_no: 1, iri_input_item_id: KAJU, iri_qty: 2 }],
        bulkGodowns: undefined,
        gstConfirmed: false,
      }),
    ).resolves.toBeDefined();
  });

  it('NIT 6: turning a live input into No stock is ITEM_IN_USE (409, what / count); a new item is not judged', async () => {
    const users = [
      { inputItemId: ITEM, itemId: PACK1KG, itemName: 'Diwali Combo', isPackOfInput: false },
      { inputItemId: ITEM, itemId: KAJU, itemName: 'Gift box', isPackOfInput: false },
    ];
    // ITEM (a pack of SUGAR) sits inside two other items; it may not lose its stock.
    expect(
      await run(gatewayFor({ stockPolicy: 'NO_STOCK', isPackOfInput: true }, {}, users), {
        recipe: [line(SUGAR, 1)],
        confirmed: true,
      }),
    ).toMatchObject({
      status: 409,
      code: 'ITEM_IN_USE',
      params: { what: 'Made from recipes of other items', count: 2 },
    });
    // Already No stock before this save: not asked again (the stock check is skipped as well).
    expect(
      await run(gatewayFor({ stockPolicy: 'NO_STOCK', isPackOfInput: true }, {}, []), {
        recipe: [line(SUGAR, 1)],
        before: 'NO_STOCK',
        confirmed: true,
      }),
    ).toBe('ok');
  });

  it('NIT 4: a stored bulk godown row the save keeps is not judged; a new or changed one is', async () => {
    const stale = {
      'g-gone': {
        godownId: 'g-gone',
        godownName: 'Old store',
        branchId: BRANCH,
        branchName: 'Acme CBE',
        isLive: false,
      },
    };
    const gateway = gatewayFor({});
    gateway.godowns.mockResolvedValue(new Map(Object.entries(stale)));
    const storedRow = {
      ibgId: bulkGodownId(ITEM, BRANCH),
      ibgItemId: ITEM,
      ibgBranchId: BRANCH,
      ibgGodownId: 'g-gone',
      ibgIsActive: true,
      ibgIsDeleted: false,
    };
    const { service } = build(gateway as never);
    // Kept as stored: the save goes through and the row is not rewritten.
    const kept = tx();
    kept.itemBulkGodown.findMany.mockResolvedValue([storedRow]);
    await expect(
      service.syncCardRecipe(kept as never, {
        itemId: ITEM,
        before: { itemStockPolicy: 'NORMAL' },
        recipeInputs: undefined,
        bulkGodowns: [{ ibg_branch_id: BRANCH, ibg_godown_id: 'g-gone' }],
        gstConfirmed: false,
      }),
    ).resolves.toBeDefined();
    expect(kept.itemBulkGodown.update).not.toHaveBeenCalled();
    expect(kept.itemBulkGodown.upsert).not.toHaveBeenCalled();
    // Brought back to active, or a new row on that godown: judged.
    const revived = tx();
    revived.itemBulkGodown.findMany.mockResolvedValue([{ ...storedRow, ibgIsActive: false }]);
    await expect(
      service.syncCardRecipe(revived as never, {
        itemId: ITEM,
        before: { itemStockPolicy: 'NORMAL' },
        recipeInputs: undefined,
        bulkGodowns: [{ ibg_branch_id: BRANCH, ibg_godown_id: 'g-gone' }],
        gstConfirmed: false,
      }),
    ).rejects.toMatchObject({
      response: { errors: [{ code: 'ITEM_BULK_GODOWN_NOT_IN_BRANCH' }] },
    });
    expect(
      await run(gateway, { bulk: [{ ibg_branch_id: BRANCH, ibg_godown_id: 'g-gone' }] }),
    ).toMatchObject({ code: 'ITEM_BULK_GODOWN_NOT_IN_BRANCH', params: { godown: 'Old store' } });
  });
});

describe('facts — the gates (View on menu 29, then NIT 8: the branch)', () => {
  const OTHER_BRANCH = '019d611f-1df8-7dd9-903d-777f955e2b65';
  const ACME = '019c8ea6-19e9-78a8-b15f-749e1cde7292';
  const factsService = (opts: {
    view: boolean;
    userType?: string | null;
    loginBranch?: string | null;
    userBranch?: string | null;
    branchCompany?: string;
    gateway?: Record<string, jest.Mock>;
  }) => {
    const prisma = {
      $queryRaw: jest.fn().mockResolvedValue(opts.view ? [{ um_can_view: true }] : []),
      // resolveItemTaxRates (the inputs' GST %): no tax known here.
      itemMaster: { findMany: jest.fn().mockResolvedValue([]) },
      itemTaxHistory: { findMany: jest.fn().mockResolvedValue([]) },
      taxRateMaster: { findMany: jest.fn().mockResolvedValue([]) },
    };
    const gateway = {
      userBranchId: jest.fn().mockResolvedValue(opts.userBranch ?? null),
      branches: jest.fn(
        async (_c: unknown, ids: string[]) =>
          new Map(
            ids.map((id) => [
              id,
              {
                branchId: id,
                branchName: 'Acme CBE',
                companyId: opts.branchCompany ?? ACME,
                defaultGodownId: null,
                defaultGodownName: null,
              },
            ]),
          ),
      ),
      // Past the gates: an empty card.
      recipeRows: jest.fn().mockResolvedValue([]),
      items: jest.fn().mockResolvedValue(new Map()),
      baseLineCosts: jest.fn().mockResolvedValue(new Map()),
      usersOf: jest.fn().mockResolvedValue([]),
      bulkGodowns: jest.fn().mockResolvedValue([]),
      saleableStock: jest.fn().mockResolvedValue({ at: () => D(0), total: () => D(0) }),
      shelfLevels: jest.fn().mockResolvedValue(new Map()),
      companyBranches: jest.fn().mockResolvedValue([]),
      godowns: jest.fn().mockResolvedValue(new Map()),
      ...opts.gateway,
    };
    const service = new ItemRecipeService(
      prisma as never,
      gateway as unknown as ItemRecipeGateway,
      {
        getUserId: () => '019e441b-6e48-7918-b246-b857ffb35db1',
        getUserType: () => opts.userType ?? 'USER',
        getBranchId: () => opts.loginBranch ?? null,
      } as never,
      { resolveEffective: jest.fn().mockResolvedValue([]) } as never,
      { updatePrice: jest.fn() } as never,
    );
    return { service, gateway };
  };
  const query = (branchId = BRANCH) => ({ companyId: ACME, branchId });

  it('403 ITEM_RECIPE_RIGHT_VIEW without View on menu 29, before anything is read', async () => {
    const { service, gateway } = factsService({ view: false, loginBranch: BRANCH });
    await expect(service.facts(query())).rejects.toMatchObject({
      status: 403,
      response: {
        errors: [{ field: 'userId', code: 'ITEM_RECIPE_RIGHT_VIEW' }],
      },
    });
    expect(gateway.branches).not.toHaveBeenCalled();
    expect(gateway.recipeRows).not.toHaveBeenCalled();
  });

  it("403 STOCK_PRICE_BRANCH_HQ_ONLY for another branch's facts (menu 30's rule); own branch passes", async () => {
    const { service } = factsService({ view: true, loginBranch: BRANCH });
    await expect(service.facts(query(OTHER_BRANCH))).rejects.toMatchObject({
      status: 403,
      response: { errors: [{ field: 'branchId', code: 'STOCK_PRICE_BRANCH_HQ_ONLY' }] },
    });
    await expect(service.facts(query(BRANCH.toUpperCase()))).resolves.toMatchObject({
      inputs: [],
      usedIn: [],
      family: null,
    });
  });

  it("a login with no device branch falls back to the user's branch; with neither it is refused", async () => {
    const own = factsService({ view: true, loginBranch: null, userBranch: BRANCH });
    await expect(own.service.facts(query())).resolves.toBeDefined();
    const none = factsService({ view: true, loginBranch: null, userBranch: null });
    await expect(none.service.facts(query())).rejects.toMatchObject({
      status: 403,
      response: { errors: [{ code: 'STOCK_PRICE_BRANCH_HQ_ONLY' }] },
    });
  });

  it('S2 scopes: a store login may name ALL and its own branch only (403 on field scopes)', async () => {
    const { service } = factsService({ view: true, loginBranch: BRANCH });
    await expect(service.facts({ ...query(), scopes: ['ALL', BRANCH] })).resolves.toBeDefined();
    await expect(
      service.facts({ ...query(), scopes: ['ALL', OTHER_BRANCH] }),
    ).rejects.toMatchObject({
      status: 403,
      response: { errors: [{ field: 'scopes', code: 'STOCK_PRICE_BRANCH_HQ_ONLY' }] },
    });
    const hq = factsService({ view: true, userType: 'HQ', loginBranch: BRANCH });
    await expect(
      hq.service.facts({ ...query(), scopes: ['ALL', BRANCH, OTHER_BRANCH] }),
    ).resolves.toBeDefined();
    const wrong = factsService({
      view: true,
      userType: 'HQ',
      gateway: {
        branches: jest.fn(
          async (_c: unknown, ids: string[]) =>
            new Map(
              ids.map((id) => [
                id,
                {
                  branchId: id,
                  branchName: id === OTHER_BRANCH ? 'Elsewhere' : 'Acme CBE',
                  companyId: id === OTHER_BRANCH ? 'another-company' : ACME,
                  defaultGodownId: null,
                  defaultGodownName: null,
                },
              ]),
            ),
        ),
      },
    });
    await expect(wrong.service.facts({ ...query(), scopes: [OTHER_BRANCH] })).rejects.toMatchObject(
      {
        status: 400,
        response: { errors: [{ field: 'scopes', code: 'ITEM_BRANCH_OTHER_COMPANY' }] },
      },
    );
  });

  it('S2 scopes: lineCostWotByScope reads each scope as RP7 does (ALL = All branches lines; a pack by its recipe there)', async () => {
    const SALT = '01a22000-0000-7000-8000-000000000009';
    const lineCost = (scope: { branchId: string | null }, id: string) =>
      scope.branchId === null
        ? id === SALT
          ? D(10)
          : null
        : id === SALT
          ? D(12)
          : id === SUGAR
            ? D('40.40')
            : null;
    const baseLineCosts = jest.fn(
      async (_c: unknown, scope: { branchId: string | null }, ids: string[]) =>
        new Map(
          ids.map((id) => [
            id,
            {
              itemId: id,
              ipmId: `p-${id}`,
              costWot: lineCost(scope, id),
              mrp: null,
              branchId: null,
            },
          ]),
        ),
    );
    const { service } = factsService({
      view: true,
      loginBranch: BRANCH,
      gateway: {
        items: jest.fn(
          async (_c: unknown, ids: string[]) =>
            new Map(
              ids.map((id) => [
                id,
                id === PACK1KG
                  ? info(PACK1KG, {
                      packingCharge: D('0.80'),
                      recipeRowCount: 1,
                      recipeLineCount: 1,
                      isPackOfInput: true,
                    })
                  : info(id, { itemName: 'SALT' }),
              ]),
            ),
        ),
        recipeRows: jest.fn(async (_c: unknown, ids: string[]) =>
          ids.includes(PACK1KG) ? [row(PACK1KG, 1, SUGAR, '1', '1')] : [],
        ),
        baseLineCosts,
      },
    });
    const facts = await service.facts({
      ...query(),
      inputIds: [SALT, PACK1KG],
      scopes: ['ALL', BRANCH],
    });
    const by = new Map(facts.inputs.map((i) => [i.itemId, i]));
    expect(by.get(SALT)).toMatchObject({
      lineCostWot: 12,
      lineCostWotByScope: { ALL: 10, [BRANCH]: 12 },
    });
    // 40.40 × 1 × 1.01 + 0.80 = 41.604 at the branch; SUGAR has no All branches line → null.
    expect(by.get(PACK1KG)).toMatchObject({
      lineCostWot: 41.604,
      lineCostSource: 'RECIPE',
      lineCostWotByScope: { ALL: null, [BRANCH]: 41.604 },
    });
    // ALL was read with branchId null; the session branch was not read twice.
    const scopesRead = baseLineCosts.mock.calls.map(([, scope]) => scope.branchId);
    expect(scopesRead).toEqual([BRANCH, null]);
    // No scopes asked: an empty map.
    const plain = await service.facts({ ...query(), inputIds: [SALT] });
    expect(plain.inputs[0].lineCostWotByScope).toEqual({});
  });

  it("head office reads any branch, but it must be one of companyId's (ITEM_BRANCH_OTHER_COMPANY)", async () => {
    const hq = factsService({ view: true, userType: 'SUPER ADMIN', loginBranch: BRANCH });
    await expect(hq.service.facts(query(OTHER_BRANCH))).resolves.toBeDefined();
    const wrong = factsService({
      view: true,
      userType: 'SUPER ADMIN',
      branchCompany: '019c8ea6-0000-7000-8000-000000000000',
    });
    await expect(wrong.service.facts(query(OTHER_BRANCH))).rejects.toMatchObject({
      status: 400,
      response: { errors: [{ field: 'branchId', code: 'ITEM_BRANCH_OTHER_COMPANY' }] },
    });
  });
});

describe('retireForItem (item delete, user 2026-11-28)', () => {
  it("soft-deletes the made item's own live recipe and bulk godown rows, stamped by the login", async () => {
    const { service } = build({});
    const tx = {
      itemRecipeInput: { updateMany: jest.fn().mockResolvedValue({ count: 2 }) },
      itemBulkGodown: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
    };
    const before = Date.now();
    await expect(service.retireForItem(tx as never, ITEM)).resolves.toEqual({
      recipeRows: 2,
      bulkRows: 1,
    });
    const recipe = tx.itemRecipeInput.updateMany.mock.calls[0][0];
    expect(recipe.where).toEqual({ iriItemId: ITEM, iriIsDeleted: false });
    expect(recipe.data).toMatchObject({
      iriIsDeleted: true,
      iriModifiedBy: '019e441b-6e48-7918-b246-b857ffb35db1',
    });
    expect((recipe.data.iriModifiedOn as Date).getTime()).toBeGreaterThanOrEqual(before);
    const bulk = tx.itemBulkGodown.updateMany.mock.calls[0][0];
    expect(bulk.where).toEqual({ ibgItemId: ITEM, ibgIsDeleted: false });
    expect(bulk.data).toMatchObject({
      ibgIsDeleted: true,
      ibgModifiedBy: '019e441b-6e48-7918-b246-b857ffb35db1',
    });
  });
});

describe('reviveForItem (item restore, fix batch 2 Q1, user 2026-11-28)', () => {
  const VKPOS = '019e441b-6e48-7918-b246-b857ffb35db1';
  const deletedOn = new Date('2026-11-28T10:00:00.000Z');
  const iri = (id: string, input: string, over: Record<string, unknown> = {}) => ({
    iriId: id,
    iriItemId: ITEM,
    iriLineNo: 1,
    iriChoiceNo: 1,
    iriInputItemId: input,
    iriIsDeleted: true,
    iriModifiedOn: deletedOn,
    ...over,
  });
  const ibg = (id: string, branch: string, over: Record<string, unknown> = {}) => ({
    ibgId: id,
    ibgItemId: ITEM,
    ibgBranchId: branch,
    ibgGodownId: 'g-cbe',
    ibgIsDeleted: true,
    ibgModifiedOn: deletedOn,
    ...over,
  });
  const tx = (recipe: unknown[], bulk: unknown[]) => ({
    itemRecipeInput: {
      findMany: jest.fn().mockResolvedValue(recipe),
      updateMany: jest.fn(
        async ({
          where,
        }: {
          where: { iriId: { in: string[] } };
          data: Record<string, unknown>;
        }) => ({
          count: where.iriId.in.length,
        }),
      ),
    },
    itemBulkGodown: {
      findMany: jest.fn().mockResolvedValue(bulk),
      updateMany: jest.fn(
        async ({
          where,
        }: {
          where: { ibgId: { in: string[] } };
          data: Record<string, unknown>;
        }) => ({
          count: where.ibgId.in.length,
        }),
      ),
    },
  });
  const gatewayFor = (
    item: Partial<RecipeItemRecord>,
    inputs: Record<string, Partial<RecipeItemRecord>> = {},
    users: unknown[] = [],
  ) => ({
    items: jest.fn(
      async (_c: unknown, ids: string[]) =>
        new Map(ids.map((id) => [id, id === ITEM ? info(ITEM, item) : info(id, inputs[id] ?? {})])),
    ),
    usersOf: jest.fn().mockResolvedValue(users),
  });

  it('brings back the rows deleted with the item, stamped by the login; reads only those and the live ones', async () => {
    const gateway = gatewayFor({ isPackOfInput: true, itemName: 'Sugar 1 kg Pkt' });
    const { service } = build(gateway);
    const t = tx([iri('r1', SUGAR)], [ibg('b1', BRANCH)]);
    const before = Date.now();

    await expect(service.reviveForItem(t as never, ITEM, deletedOn)).resolves.toEqual({
      recipeRows: 1,
      bulkRows: 1,
    });

    // The rows a card edit removed BEFORE the delete are not even read (stamped before deletedOn).
    expect(t.itemRecipeInput.findMany.mock.calls[0][0].where).toEqual({
      iriItemId: ITEM,
      OR: [{ iriIsDeleted: false }, { iriIsDeleted: true, iriModifiedOn: { gte: deletedOn } }],
    });
    expect(t.itemBulkGodown.findMany.mock.calls[0][0].where).toEqual({
      ibgItemId: ITEM,
      OR: [{ ibgIsDeleted: false }, { ibgIsDeleted: true, ibgModifiedOn: { gte: deletedOn } }],
    });
    const recipe = t.itemRecipeInput.updateMany.mock.calls[0][0];
    expect(recipe.where).toEqual({ iriId: { in: ['r1'] }, iriIsDeleted: true });
    expect(recipe.data).toMatchObject({ iriIsDeleted: false, iriModifiedBy: VKPOS });
    expect((recipe.data.iriModifiedOn as Date).getTime()).toBeGreaterThanOrEqual(before);
    const bulk = t.itemBulkGodown.updateMany.mock.calls[0][0];
    expect(bulk.where).toEqual({ ibgId: { in: ['b1'] }, ibgIsDeleted: true });
    expect(bulk.data).toMatchObject({ ibgIsDeleted: false, ibgModifiedBy: VKPOS });
  });

  it('nothing deleted with the item: no read of the inputs, nothing written', async () => {
    const gateway = gatewayFor({});
    const { service } = build(gateway);
    const t = tx([], []);

    await expect(service.reviveForItem(t as never, ITEM, deletedOn)).resolves.toEqual({
      recipeRows: 0,
      bulkRows: 0,
    });
    expect(gateway.items).not.toHaveBeenCalled();
    expect(t.itemRecipeInput.updateMany).not.toHaveBeenCalled();
    expect(t.itemBulkGodown.updateMany).not.toHaveBeenCalled();
  });

  it('an input deleted, inactive or No stock since is revived as it was (as the other children are)', async () => {
    const gateway = gatewayFor(
      {},
      {
        [SUGAR]: { isDeleted: true },
        [KAJU]: { isActive: false },
        [PACK1KG]: { stockPolicy: 'NO_STOCK' },
      },
    );
    const { service } = build(gateway);
    const t = tx(
      [iri('r1', SUGAR), iri('r2', KAJU, { iriLineNo: 2 }), iri('r3', PACK1KG, { iriLineNo: 3 })],
      [],
    );

    await expect(service.reviveForItem(t as never, ITEM, deletedOn)).resolves.toEqual({
      recipeRows: 3,
      bulkRows: 0,
    });
    expect(t.itemRecipeInput.updateMany.mock.calls[0][0].where.iriId.in).toEqual([
      'r1',
      'r2',
      'r3',
    ]);
  });

  it('a pack whose input was given a recipe since: 409 PACK_INPUT_HAS_RECIPE, rule RESTORE, nothing written', async () => {
    const gateway = gatewayFor(
      { isPackOfInput: true, itemName: 'Sugar 1 kg Pkt' },
      { [SUGAR]: { recipeRowCount: 1, recipeLineCount: 1 } },
    );
    const { service } = build(gateway);
    const t = tx([iri('r1', SUGAR)], [ibg('b1', BRANCH)]);

    await expect(service.reviveForItem(t as never, ITEM, deletedOn)).rejects.toMatchObject({
      status: 409,
      response: {
        errors: [
          {
            field: 'recipe_inputs',
            code: 'ITEM_RECIPE_PACK_INPUT_HAS_RECIPE',
            params: { input: 'SUGAR' },
            rule: 'RESTORE',
          },
        ],
      },
    });
    expect(t.itemRecipeInput.updateMany).not.toHaveBeenCalled();
    expect(t.itemBulkGodown.updateMany).not.toHaveBeenCalled();
  });

  it('a hamper whose input became a hamper since: 409 INPUT_IS_HAMPER; an input made a pack since is fine', async () => {
    const hamperInput = gatewayFor({}, { [KAJU]: { recipeRowCount: 2, recipeLineCount: 2, stockPolicy: 'MAKE_WHEN_SHORT' } });
    await expect(
      build(hamperInput).service.reviveForItem(tx([iri('r1', KAJU)], []) as never, ITEM, deletedOn),
    ).rejects.toMatchObject({
      status: 409,
      response: { errors: [{ code: 'ITEM_RECIPE_INPUT_IS_HAMPER', params: { input: 'KAJU' } }] },
    });

    const packInput = gatewayFor(
      {},
      { [PACK1KG]: { recipeRowCount: 1, recipeLineCount: 1, isPackOfInput: true } },
    );
    await expect(
      build(packInput).service.reviveForItem(
        tx([iri('r1', PACK1KG)], []) as never,
        ITEM,
        deletedOn,
      ),
    ).resolves.toEqual({ recipeRows: 1, bulkRows: 0 });
  });

  it('this item taken since by a live pack (USED_AS_PACK_INPUT) or, not a pack, by a hamper (IS_HAMPER_INPUT)', async () => {
    const byPack = gatewayFor({ itemName: 'Hamper' }, {}, [
      { itemId: 'p', itemName: 'Gift Pack', isPackOfInput: true },
    ]);
    await expect(
      build(byPack).service.reviveForItem(tx([iri('r1', SUGAR)], []) as never, ITEM, deletedOn),
    ).rejects.toMatchObject({
      status: 409,
      response: {
        errors: [
          {
            code: 'ITEM_RECIPE_USED_AS_PACK_INPUT',
            params: { item: 'Hamper', pack: 'Gift Pack' },
            rule: 'RESTORE',
          },
        ],
      },
    });

    const byHamper = gatewayFor({ itemName: 'Hamper', stockPolicy: 'MAKE_WHEN_SHORT' }, {}, [
      { itemId: 'h', itemName: 'Big Hamper', isPackOfInput: false },
    ]);
    await expect(
      build(byHamper).service.reviveForItem(tx([iri('r1', SUGAR)], []) as never, ITEM, deletedOn),
    ).rejects.toMatchObject({
      response: {
        errors: [
          { code: 'ITEM_RECIPE_IS_HAMPER_INPUT', params: { item: 'Hamper', hamper: 'Big Hamper' } },
        ],
      },
    });

    // A pack may go into a hamper: revived.
    const packInHamper = gatewayFor({ isPackOfInput: true }, {}, [
      { itemId: 'h', itemName: 'Big Hamper', isPackOfInput: false },
    ]);
    await expect(
      build(packInHamper).service.reviveForItem(
        tx([iri('r1', SUGAR)], []) as never,
        ITEM,
        deletedOn,
      ),
    ).resolves.toEqual({ recipeRows: 1, bulkRows: 0 });
  });

  it('one input once, one bulk row per branch: a row already live (an offline write) stands, the deleted twin stays deleted', async () => {
    const gateway = gatewayFor({});
    const { service } = build(gateway);
    const t = tx(
      [
        iri('live-sugar', SUGAR, { iriIsDeleted: false, iriModifiedOn: new Date() }),
        iri('r-sugar', SUGAR, { iriChoiceNo: 2 }),
        iri('r-kaju', KAJU, { iriLineNo: 2 }),
      ],
      [
        ibg('live-cbe', BRANCH, { ibgIsDeleted: false, ibgModifiedOn: new Date() }),
        ibg('b-cbe', BRANCH),
        ibg('b-other', 'other-branch'),
      ],
    );

    await expect(service.reviveForItem(t as never, ITEM, deletedOn)).resolves.toEqual({
      recipeRows: 1,
      bulkRows: 1,
    });
    expect(t.itemRecipeInput.updateMany.mock.calls[0][0].where.iriId.in).toEqual(['r-kaju']);
    expect(t.itemBulkGodown.updateMany.mock.calls[0][0].where.ibgId.in).toEqual(['b-other']);
  });
});
