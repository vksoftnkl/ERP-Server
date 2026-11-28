import '../src/env.preload';

import { writeFileSync } from 'node:fs';
import { INestApplication, VersioningType } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { PrismaClient } from '@prisma/client';
import * as request from 'supertest';

import { AppModule } from '../src/app.module';
import { createHouseValidationPipe } from '../src/common/validation/house-validation';
import { AuthSessionService } from '../src/modules/auth/auth-session.service';
import { bulkGodownId } from '../src/modules/Inventory/item-recipe/item-recipe.service';
import { TokenService, type AccessTokenPayload } from '../src/modules/auth/token.service';

/**
 * Kit phase 1 A (plan inventory/kit-repack/plan-kit-phase-1-2026-11-27.md §6) over HTTP, in
 * process, on the live dev data, as VKPOS on Acme Foods / Coimbatore:
 *   - POST /items/create with recipe_inputs[] / bulk_godowns[] and the new item keys; RP7;
 *   - GET /items/get (the card's answer);
 *   - GET /items/recipe/facts (View on menu 29);
 *   - GET /stock/price-bulk?madeFromItemId (menu 30, the recipe keys);
 *   - dropdown 84; the refusals of §6.3; APP_SETTING_BULK_GODOWN_INVALID (no setting written).
 * Every item it makes is ZT-KP1-<run>; the teardown empties their recipes and deletes them (by
 * the ids it created, nothing else). Set KIT_P1_DUMP=<file> to write the answers as JSON.
 *
 *     npm run test:e2e -- kit-p1-made-from-http
 */

const ACME = '019c8ea6-19e9-78a8-b15f-749e1cde7292';
const CBE = '019c8ea7-b0f5-72d5-96a5-1abfc80cc8ab';
const VKPOS = '019e441b-6e48-7918-b246-b857ffb35db1';
const PRATHAP = '019e43d9-ac09-7676-aaeb-7fac92edb6a5'; // no user_menus row on menu 29
const GROUP = '019c6f6d-46ea-7a23-ba01-eb69a549e3a8'; // Oil Items (only referenced)
const GST5 = '01a090cd-4a59-7160-9ed7-0fdb34b747a2';
const GST18 = '01a090cd-4a59-71c8-b844-cc2fb2741293';
const KG = '019c702e-bc3a-7aea-bac5-83e9e9557207';
const PACKET = '019e8384-0609-7db4-a198-0b3b9e1756b5';
const BOX = '019e8384-060c-7163-8e9f-17e3d4c78a0b';
const WAREHOUSE = '01a1f3f7-641c-7595-bd7d-b84f9cbe7aba'; // a godown of CBE
const HO_GODOWN = '019daae6-3d92-723b-8e61-e1454f23434e'; // Salem - HO: a godown of Head Office
const COUNTER2 = '019d611f-1df8-7dd9-903d-777f955e2b65'; // another branch of Acme Foods
const NOT_ACME = '019c8ea6-0000-7000-8000-00000000abcd'; // not a company: no branch is its
/**
 * Codes whose wording migration is not applied yet (their answers carry no `user` block). Empty:
 * the review fix batch's codes are worded since 20261129100100 (applied 2026-11-28 16:09).
 */
const UNWORDED_YET = new Set<string>();

const RUN = Date.now().toString(36).toUpperCase().slice(-5);
const prisma = new PrismaClient();
const dump: Record<string, unknown> = {};

describe('Kit phase 1 A — Made from (HTTP, in process)', () => {
  let app: INestApplication;
  let http: ReturnType<typeof request>;
  const made: Record<string, string> = {};

  // vkpos = VKPOS as a store login (user type USER); hq = VKPOS as head office (SUPER ADMIN).
  type Who = 'vkpos' | 'prathap' | 'hq';
  const as = (who: Who) => `Bearer ${who}`;
  const post = (path: string, body: object) =>
    http.post(`/api/v1${path}`).set('Authorization', as('vkpos')).send(body);
  const get = (path: string, query: Record<string, string>, who: Who = 'vkpos') =>
    http.get(`/api/v1${path}`).set('Authorization', as(who)).query(query);

  const unitRow = (unit: string) => ({
    iuc_unit_id: unit,
    iuc_to_base_factor: 1,
    iuc_unit_factor: 1,
    iuc_unit_slno: 1,
    iuc_is_base_unit: true,
    iuc_is_default_unit: true,
  });
  const priceRow = (unit: string, costWot: number, gst: number, priceA: number) => ({
    ipm_company_id: ACME,
    ipm_branch_id: CBE,
    ipm_uc_unit_id: unit,
    ipm_cost_wot: costWot,
    ipm_cost_price: Math.round(costWot * (100 + gst)) / 100,
    ipm_sales_price_a: priceA,
    ipm_profit_type: 'By User',
  });
  const save = async (key: string, body: Record<string, unknown>) => {
    const res = await post('/items/create', {
      item_company_id: ACME,
      item_group_id: GROUP,
      ...body,
    });
    if (res.status !== 201) {
      throw new Error(`${key}: ${res.status} ${JSON.stringify(res.body)}`);
    }
    made[key] = res.body.data.item.item_id;
    return res;
  };

  beforeAll(async () => {
    const claims = (sub: string, name: string, userType = 'USER'): AccessTokenPayload => ({
      sub,
      user_name: name,
      sid: `e2e-kit-p1-${name}`,
      user_type: userType,
      company_id: ACME,
      branch_id: CBE,
      device_id: null,
      iat: Math.floor(Date.now() / 1000),
      exp: Math.floor(Date.now() / 1000) + 3600,
      typ: 'access',
    });
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(TokenService)
      .useValue({
        verifyAccessToken: (token: string): AccessTokenPayload =>
          token === 'prathap'
            ? claims(PRATHAP, 'prathap')
            : token === 'hq'
              ? claims(VKPOS, 'VKPOS', 'SUPER ADMIN')
              : claims(VKPOS, 'VKPOS'),
      })
      .overrideProvider(AuthSessionService)
      .useValue({ assertAccessTokenIsActive: async (): Promise<void> => undefined })
      .compile();
    app = moduleRef.createNestApplication();
    app.useGlobalPipes(createHouseValidationPipe());
    app.enableVersioning({
      type: VersioningType.URI,
      defaultVersion: process.env.API_VERSION ?? '1',
    });
    app.setGlobalPrefix((process.env.API_PREFIX ?? 'api').replace(/^\/+|\/+$/g, ''));
    await app.init();
    http = request(app.getHttpServer());

    // The bulks and the bought inputs, with a CBE base-unit line cost w/o GST.
    await save('sugar', {
      item_name_en: `ZT-KP1-${RUN} SUGAR`,
      item_default_tax_id: GST5,
      unit_conversions: [unitRow(KG)],
      prices: [priceRow(KG, 40.4, 5, 50)],
    });
    await save('toor', {
      item_name_en: `ZT-KP1-${RUN} TOOR DAL`,
      item_default_tax_id: GST5,
      unit_conversions: [unitRow(KG)],
      prices: [priceRow(KG, 125, 5, 150)],
    });
    await save('kajuA', {
      item_name_en: `ZT-KP1-${RUN} KAJU KATLI A`,
      item_default_tax_id: GST5,
      unit_conversions: [unitRow(BOX)],
      prices: [priceRow(BOX, 200, 5, 260)],
    });
    await save('kajuB', {
      item_name_en: `ZT-KP1-${RUN} KAJU KATLI B`,
      item_default_tax_id: GST5,
      unit_conversions: [unitRow(BOX)],
      prices: [priceRow(BOX, 190, 5, 250)],
    });
  }, 120_000);

  afterAll(async () => {
    const order = [
      // Fix batch 2 Q1 (restore): the packs before their inputs.
      'rPack',
      'rPack2',
      'rBulk',
      'rAlt',
      'rGone',
      'saltPkt',
      'salt',
      'hamper',
      'sugar1kg',
      'toor500',
      'sugar500',
      'kajuBGift',
      'kajuB',
      'kajuA',
      'toor',
      'sugar',
    ];
    for (const key of order) {
      const id = made[key];
      if (!id) continue;
      await post('/items/create', {
        item_id: id,
        item_name_en: (await prisma.itemMaster.findUnique({ where: { itemId: id } }))?.itemNameEn,
        item_group_id: GROUP,
        item_stock_policy: 'NORMAL',
        item_is_pack_of_input: false,
        recipe_inputs: [],
        bulk_godowns: [],
      });
      await http
        .delete('/api/v1/items/delete')
        .set('Authorization', as('vkpos'))
        .query({ item_id: id });
    }
    if (process.env.KIT_P1_DUMP) {
      writeFileSync(process.env.KIT_P1_DUMP, JSON.stringify(dump, null, 2));
    }
    await app?.close();
    await prisma.$disconnect();
  }, 120_000);

  it('saves a pack (one input, loss, packing, policy, label fields) and RP7 fills its empty line cost', async () => {
    const res = await save('sugar500', {
      item_name_en: `ZT-KP1-${RUN} Sugar 500 g Pkt`,
      item_default_tax_id: GST5,
      unit_conversions: [unitRow(PACKET)],
      prices: [priceRow(PACKET, 0, 5, 24)],
      item_is_pack_of_input: true,
      item_packing_charge: 0.6,
      item_stock_policy: 'MAKE_WHEN_SHORT',
      item_food_type: 'VEG',
      item_label_note: 'Store in a cool, dry place. Packed from SUGAR.',
      recipe_inputs: [
        {
          iri_line_no: 1,
          iri_choice_no: 1,
          iri_input_item_id: made.sugar,
          iri_qty: 0.5,
          iri_loss_pct: 1,
        },
      ],
      // The old card still sends the retired ticks: accepted, ignored.
      item_is_kit: true,
      item_auto_make: true,
    });
    dump.cardSaveOk = res.body;
    const data = res.body.data;
    expect(data.item.item_stock_policy).toBe('MAKE_WHEN_SHORT');
    expect(data.item.item_stock_policy_at_bill).toBe(false);
    expect(data.item.item_is_pack_of_input).toBe(true);
    expect(data.item.item_packing_charge).toBe(0.6);
    expect(data.item).not.toHaveProperty('item_is_kit');
    expect(data.recipe_inputs).toHaveLength(1);
    expect(data.recipe_inputs[0]).toMatchObject({
      iri_qty: 0.5,
      iri_loss_pct: 1,
      input_base_unit_name: 'Kilogram',
    });
    // RP7: 40.40 × 0.500 × 1.01 + 0.60 = 21.002 w/o GST; with GST 5 % 22.0521.
    expect(data.prices[0].ipm_cost_wot).toBe(21.002);
    expect(data.prices[0].ipm_cost_price).toBe(22.0521);
    const row = await prisma.itemMaster.findUnique({ where: { itemId: made.sugar500 } });
    expect(row?.itemIsKit).toBe(false);
    expect(row?.itemAutoMake).toBe(false);
  });

  it('saves the other packs, a hamper with an "or" row, and SUGAR\'s bulk godown row (deterministic id)', async () => {
    await save('sugar1kg', {
      item_name_en: `ZT-KP1-${RUN} Sugar 1 kg Pkt`,
      item_default_tax_id: GST5,
      unit_conversions: [unitRow(PACKET)],
      item_is_pack_of_input: true,
      item_packing_charge: 0.8,
      recipe_inputs: [
        { iri_line_no: 1, iri_input_item_id: made.sugar, iri_qty: 1, iri_loss_pct: 1 },
      ],
    });
    await save('toor500', {
      item_name_en: `ZT-KP1-${RUN} Toor Dal 500 g Pkt`,
      item_default_tax_id: GST5,
      unit_conversions: [unitRow(PACKET)],
      item_is_pack_of_input: true,
      item_packing_charge: 0.6,
      recipe_inputs: [
        { iri_line_no: 1, iri_input_item_id: made.toor, iri_qty: 0.5, iri_loss_pct: 2 },
      ],
    });
    await save('hamper', {
      item_name_en: `ZT-KP1-${RUN} Diwali Combo`,
      item_default_tax_id: GST18,
      unit_conversions: [unitRow(BOX)],
      item_packing_charge: 25,
      recipe_inputs: [
        { iri_line_no: 1, iri_input_item_id: made.sugar1kg, iri_qty: 1 },
        { iri_line_no: 2, iri_input_item_id: made.toor500, iri_qty: 1 },
        { iri_line_no: 3, iri_choice_no: 1, iri_input_item_id: made.kajuA, iri_qty: 1 },
        { iri_line_no: 3, iri_choice_no: 2, iri_input_item_id: made.kajuB, iri_qty: 1 },
      ],
    });
    const twice = {
      item_id: made.sugar,
      item_name_en: `ZT-KP1-${RUN} SUGAR`,
      item_group_id: GROUP,
    };
    const first = await post('/items/create', {
      ...twice,
      bulk_godowns: [{ ibg_branch_id: CBE, ibg_godown_id: WAREHOUSE }],
    });
    const again = await post('/items/create', {
      ...twice,
      bulk_godowns: [{ ibg_branch_id: CBE, ibg_godown_id: WAREHOUSE }],
    });
    expect(first.status).toBe(201);
    expect(again.status).toBe(201);
    expect(again.body.data.bulk_godowns).toHaveLength(1);
    expect(again.body.data.bulk_godowns[0].ibg_id).toBe(first.body.data.bulk_godowns[0].ibg_id);
    const rows = await prisma.itemBulkGodown.count({ where: { ibgItemId: made.sugar } });
    expect(rows).toBe(1);
  });

  it('GET /items/get answers the new keys and the two arrays', async () => {
    const res = await get('/items/get', { item_id: made.hamper });
    dump.cardGetHamper = res.body;
    expect(res.status).toBe(200);
    expect(
      res.body.data.recipe_inputs.map((r: { iri_choice_no: number }) => r.iri_choice_no),
    ).toEqual([1, 1, 1, 2]);
    const sugar = await get('/items/get', { item_id: made.sugar });
    dump.cardGetSugar = sugar.body;
    expect(sugar.body.data.bulk_godowns[0]).toMatchObject({
      ibg_branch_id: CBE,
      ibg_godown_id: WAREHOUSE,
      godown_name: 'Warehouse',
    });
  });

  it('GET /items/recipe/facts: line costs, recipe costs, Taken from, Used in, family', async () => {
    const pack = await get('/items/recipe/facts', {
      companyId: ACME,
      branchId: CBE,
      itemId: made.sugar500,
    });
    dump.factsPack = pack.body;
    expect(pack.status).toBe(200);
    const input = pack.body.data.inputs[0];
    expect(input).toMatchObject({
      itemId: made.sugar,
      lineCostWot: 40.4,
      lineCostSource: 'LINE',
      isBulk: true,
      takenFromRule: 'OWN_ROW',
      takenFromGodownId: WAREHOUSE,
      taxPerc: 5,
      baseUnitUqc: 'KGS',
    });
    expect(pack.body.data.family.inputItemId).toBe(made.sugar);
    expect(pack.body.data.family.parts.map((p: { itemId: string }) => p.itemId).sort()).toEqual(
      [made.sugar1kg, made.sugar500].sort(),
    );

    const hamper = await get('/items/recipe/facts', {
      companyId: ACME,
      branchId: CBE,
      itemId: made.hamper,
    });
    dump.factsHamper = hamper.body;
    const byId = new Map(hamper.body.data.inputs.map((i: { itemId: string }) => [i.itemId, i]));
    expect(byId.get(made.sugar1kg)).toMatchObject({
      lineCostWot: 41.604,
      lineCostSource: 'RECIPE',
      hasRecipe: true,
    });
    expect(byId.get(made.toor500)).toMatchObject({ lineCostWot: 64.35, lineCostSource: 'RECIPE' });
    expect(byId.get(made.kajuB)).toMatchObject({ lineCostWot: 190, takenFromRule: 'SHOP' });

    const bulk = await get('/items/recipe/facts', {
      companyId: ACME,
      branchId: CBE,
      itemId: made.sugar,
    });
    dump.factsBulk = bulk.body;
    expect(bulk.body.data.usedIn.map((u: { itemId: string }) => u.itemId).sort()).toEqual(
      [made.sugar1kg, made.sugar500].sort(),
    );
    expect(bulk.body.data.family.inputItemId).toBe(made.sugar);

    const typed = await get('/items/recipe/facts', {
      companyId: ACME,
      branchId: CBE,
      inputIds: `${made.toor},${made.kajuA}`,
    });
    dump.factsNewItem = typed.body;
    expect(typed.body.data.inputs.map((i: { itemId: string }) => i.itemId)).toEqual([
      made.toor,
      made.kajuA,
    ]);
  });

  it('GET /items/recipe/facts without View on menu 29: 403 ITEM_RECIPE_RIGHT_VIEW', async () => {
    const res = await get('/items/recipe/facts', { companyId: ACME, branchId: CBE }, 'prathap');
    dump.factsNoRight = res.body;
    expect(res.status).toBe(403);
    expect(res.body.errors[0].code).toBe('ITEM_RECIPE_RIGHT_VIEW');
    expect(res.body.errors[0].user?.title).toBe('Not allowed');
  });

  it("NIT 8: another branch's facts need head office; the branch must be the company's", async () => {
    const other = await get('/items/recipe/facts', {
      companyId: ACME,
      branchId: COUNTER2,
      itemId: made.sugar,
    });
    dump.factsOtherBranch = other.body;
    expect(other.status).toBe(403);
    expect(other.body.errors[0]).toMatchObject({
      field: 'branchId',
      code: 'STOCK_PRICE_BRANCH_HQ_ONLY',
    });
    expect(other.body.errors[0].user?.title).toBe('Head office only');
    const company = await get('/items/recipe/facts', { companyId: NOT_ACME, branchId: CBE });
    dump.factsOtherCompany = company.body;
    expect(company.status).toBe(400);
    expect(company.body.errors[0]).toMatchObject({
      field: 'branchId',
      code: 'ITEM_BRANCH_OTHER_COMPANY',
    });
    // The login's own branch, any case of the id: 200.
    const own = await get('/items/recipe/facts', { companyId: ACME, branchId: CBE.toUpperCase() });
    expect(own.status).toBe(200);
  });

  it("S2: facts answer each input's line cost per price-line scope, exactly as RP7 fills them", async () => {
    // SALT: an All branches line 10.00 and a CBE line 12.00 (w/o GST).
    await save('salt', {
      item_name_en: `ZT-KP1-${RUN} SALT`,
      item_default_tax_id: GST5,
      unit_conversions: [unitRow(KG)],
      prices: [{ ...priceRow(KG, 10, 5, 15), ipm_branch_id: null }, priceRow(KG, 12, 5, 16)],
    });
    const cbe = CBE.toLowerCase();
    const store = await get('/items/recipe/facts', {
      companyId: ACME,
      branchId: CBE,
      itemId: made.hamper,
      inputIds: made.salt,
      scopes: `ALL,${CBE}`,
    });
    dump.factsByScopeStore = store.body;
    expect(store.status).toBe(200);
    const by = new Map(
      (store.body.data.inputs as Array<{ itemId: string }>).map((i) => [i.itemId, i]),
    );
    // An input with an ALL line and its own CBE line: each scope its own figure.
    expect(by.get(made.salt)).toMatchObject({
      lineCostWot: 12,
      lineCostWotByScope: { ALL: 10, [cbe]: 12 },
    });
    // No ALL line → null at ALL; a pack input by its own recipe at the scope.
    expect(by.get(made.kajuA)).toMatchObject({ lineCostWotByScope: { ALL: null, [cbe]: 200 } });
    expect(by.get(made.sugar1kg)).toMatchObject({
      lineCostWotByScope: { ALL: null, [cbe]: 41.604 },
    });
    // A store login may not name another branch (NIT 8 rule on each scope).
    const refused = await get('/items/recipe/facts', {
      companyId: ACME,
      branchId: CBE,
      scopes: `ALL,${COUNTER2}`,
    });
    dump.factsByScopeRefused = refused.body;
    expect(refused.status).toBe(403);
    expect(refused.body.errors[0]).toMatchObject({
      field: 'scopes',
      code: 'STOCK_PRICE_BRANCH_HQ_ONLY',
    });
    // Head office: another branch with no line of its own falls back to the ALL line.
    const hq = await get(
      '/items/recipe/facts',
      {
        companyId: ACME,
        branchId: CBE,
        inputIds: `${made.salt},${made.kajuA}`,
        scopes: `ALL,${CBE},${COUNTER2}`,
      },
      'hq',
    );
    dump.factsByScopeHq = hq.body;
    expect(hq.status).toBe(200);
    const hqBy = new Map(
      (hq.body.data.inputs as Array<{ itemId: string }>).map((i) => [i.itemId, i]),
    );
    expect(hqBy.get(made.salt)).toMatchObject({
      lineCostWotByScope: { ALL: 10, [cbe]: 12, [COUNTER2]: 10 },
    });
    expect(hqBy.get(made.kajuA)).toMatchObject({
      lineCostWotByScope: { ALL: null, [cbe]: 200, [COUNTER2]: null },
    });
    // RP7 cross-check: a pack of SALT (0.5 kg + 2 % + 0.50 packing) with an empty ALL line and an
    // empty CBE line. RP7 fills each from its own scope: 10 × 0.5 × 1.02 + 0.5 = 5.6 and
    // 12 × 0.5 × 1.02 + 0.5 = 6.62 — the card's port over lineCostWotByScope gives the same.
    const pkt = await save('saltPkt', {
      item_name_en: `ZT-KP1-${RUN} Salt 500 g Pkt`,
      item_default_tax_id: GST5,
      unit_conversions: [unitRow(PACKET)],
      prices: [{ ...priceRow(PACKET, 0, 5, 8), ipm_branch_id: null }, priceRow(PACKET, 0, 5, 9)],
      item_is_pack_of_input: true,
      item_packing_charge: 0.5,
      recipe_inputs: [
        { iri_line_no: 1, iri_input_item_id: made.salt, iri_qty: 0.5, iri_loss_pct: 2 },
      ],
    });
    const fills = new Map(
      (
        pkt.body.data.prices as Array<{
          ipm_branch_id: string | null;
          ipm_cost_wot: number;
          ipm_cost_price: number;
        }>
      ).map((p) => [p.ipm_branch_id ?? 'ALL', [p.ipm_cost_wot, p.ipm_cost_price]]),
    );
    dump.rp7ByScope = Object.fromEntries(fills);
    expect(fills.get('ALL')).toEqual([5.6, 5.88]);
    expect(fills.get(cbe)).toEqual([6.62, 6.951]);
  });

  it('menu 30: madeFromItemId loads the packs with the recipe keys (golden 21.002 / 41.604)', async () => {
    const res = await get('/stock/price-bulk', {
      companyId: ACME,
      branchId: CBE,
      madeFromItemId: made.sugar,
    });
    dump.priceBulkMadeFrom = res.body;
    expect(res.status).toBe(200);
    const lines = res.body.data.items as Array<{
      itemId: string;
      recipeCostWot: number;
      recipeCost: number;
      recipeText: string;
    }>;
    expect(new Set(lines.map((l) => l.itemId))).toEqual(new Set([made.sugar500, made.sugar1kg]));
    const p500 = lines.find((l) => l.itemId === made.sugar500)!;
    expect(p500.recipeCostWot).toBe(21.002);
    expect(p500.recipeCost).toBe(22.0521);
    expect(p500.recipeText).toContain('0.500 Kilogram × 40.40 + 1 % + packing 0.60');
    const p1kg = lines.find((l) => l.itemId === made.sugar1kg)!;
    expect(p1kg.recipeCostWot).toBe(41.604);
    const hamper = await get('/stock/price-bulk', {
      companyId: ACME,
      branchId: CBE,
      itemId: made.hamper,
    });
    dump.priceBulkHamper = hamper.body;
    // 41.604 + 64.35 + 200.00 (A first) + 25.00 packing = 330.954; with GST 18 % 390.52572.
    expect(hamper.body.data.items[0].recipeCostWot).toBe(330.954);
    expect(hamper.body.data.items[0].recipeCost).toBe(390.52572);
  });

  it('dropdown 84 leaves the hamper out and keeps the packs', async () => {
    const res = await get('/dropdown-details/run', {
      dropdown_id: '84',
      search: `ZT-KP1-${RUN}`,
      limit: '50',
      dropdown_param: JSON.stringify({ icompany_id: ACME, ibranch_id: CBE }),
    });
    dump.dropdown84 = res.body;
    expect(res.status).toBe(200);
    const text = JSON.stringify(res.body);
    expect(text).toContain(made.sugar500);
    expect(text).not.toContain(made.hamper);
  });

  it('the refusals of §6.3 (coded, worded, nothing written)', async () => {
    // NIT 6: an item with no stock of its own (a pack of KAJU B, made at the bill).
    await save('kajuBGift', {
      item_name_en: `ZT-KP1-${RUN} Kaju B Gift Pkt`,
      item_default_tax_id: GST5,
      unit_conversions: [unitRow(BOX)],
      item_is_pack_of_input: true,
      item_stock_policy: 'NO_STOCK',
      recipe_inputs: [{ iri_line_no: 1, iri_input_item_id: made.kajuB, iri_qty: 1 }],
    });
    const base = { item_company_id: ACME, item_group_id: GROUP };
    const cases: Array<[string, Record<string, unknown>, number, string]> = [
      [
        'self',
        {
          ...base,
          item_id: made.sugar500,
          item_name_en: `ZT-KP1-${RUN} Sugar 500 g Pkt`,
          recipe_inputs: [{ iri_line_no: 1, iri_input_item_id: made.sugar500, iri_qty: 1 }],
        },
        422,
        'ITEM_RECIPE_INPUT_SELF',
      ],
      [
        'twice',
        {
          ...base,
          item_id: made.hamper,
          item_name_en: `ZT-KP1-${RUN} Diwali Combo`,
          recipe_inputs: [
            { iri_line_no: 1, iri_input_item_id: made.kajuA, iri_qty: 1 },
            { iri_line_no: 2, iri_input_item_id: made.kajuA, iri_qty: 2 },
          ],
        },
        422,
        'ITEM_RECIPE_INPUT_TWICE',
      ],
      [
        'qty',
        {
          ...base,
          item_id: made.hamper,
          item_name_en: `ZT-KP1-${RUN} Diwali Combo`,
          recipe_inputs: [{ iri_line_no: 1, iri_input_item_id: made.kajuA, iri_qty: 0 }],
        },
        422,
        'ITEM_RECIPE_QTY_INVALID',
      ],
      [
        'loss',
        {
          ...base,
          item_id: made.hamper,
          item_name_en: `ZT-KP1-${RUN} Diwali Combo`,
          recipe_inputs: [
            { iri_line_no: 1, iri_input_item_id: made.kajuA, iri_qty: 1, iri_loss_pct: 100 },
          ],
        },
        422,
        'ITEM_RECIPE_LOSS_INVALID',
      ],
      [
        'packOne',
        {
          ...base,
          item_id: made.sugar500,
          item_name_en: `ZT-KP1-${RUN} Sugar 500 g Pkt`,
          recipe_inputs: [
            { iri_line_no: 1, iri_input_item_id: made.sugar, iri_qty: 0.5 },
            { iri_line_no: 2, iri_input_item_id: made.toor, iri_qty: 0.1 },
          ],
        },
        422,
        'ITEM_RECIPE_PACK_NEEDS_ONE_INPUT',
      ],
      [
        'packInputMade',
        {
          ...base,
          item_id: made.sugar500,
          item_name_en: `ZT-KP1-${RUN} Sugar 500 g Pkt`,
          recipe_inputs: [{ iri_line_no: 1, iri_input_item_id: made.sugar1kg, iri_qty: 0.5 }],
        },
        422,
        'ITEM_RECIPE_PACK_INPUT_HAS_RECIPE',
      ],
      [
        'inputHamper',
        {
          ...base,
          item_name_en: `ZT-KP1-${RUN} Big Hamper`,
          item_default_tax_id: GST18,
          unit_conversions: [unitRow(BOX)],
          recipe_inputs: [{ iri_line_no: 1, iri_input_item_id: made.hamper, iri_qty: 1 }],
        },
        422,
        'ITEM_RECIPE_INPUT_IS_HAMPER',
      ],
      [
        'bulkMade',
        {
          ...base,
          item_id: made.sugar,
          item_name_en: `ZT-KP1-${RUN} SUGAR`,
          recipe_inputs: [{ iri_line_no: 1, iri_input_item_id: made.toor, iri_qty: 1 }],
        },
        422,
        'ITEM_RECIPE_USED_AS_PACK_INPUT',
      ],
      [
        'policy',
        {
          ...base,
          item_id: made.kajuA,
          item_name_en: `ZT-KP1-${RUN} KAJU KATLI A`,
          item_stock_policy: 'NO_STOCK',
        },
        422,
        'ITEM_RECIPE_POLICY_NEEDS_RECIPE',
      ],
      [
        'scrap',
        {
          ...base,
          item_id: made.kajuA,
          item_name_en: `ZT-KP1-${RUN} KAJU KATLI A`,
          item_scrap_rate: 10,
        },
        422,
        'ITEM_SCRAP_FIELDS_WITHOUT_TICK',
      ],
      [
        'bulkBranch',
        {
          ...base,
          item_id: made.toor,
          item_name_en: `ZT-KP1-${RUN} TOOR DAL`,
          bulk_godowns: [{ ibg_branch_id: CBE, ibg_godown_id: HO_GODOWN }],
        },
        422,
        'ITEM_BULK_GODOWN_NOT_IN_BRANCH',
      ],
      [
        'bulkTwice',
        {
          ...base,
          item_id: made.toor,
          item_name_en: `ZT-KP1-${RUN} TOOR DAL`,
          bulk_godowns: [
            { ibg_branch_id: CBE, ibg_godown_id: WAREHOUSE },
            { ibg_branch_id: CBE, ibg_godown_id: WAREHOUSE },
          ],
        },
        422,
        'ITEM_BULK_GODOWN_TWICE',
      ],
      // NIT 10: rounded to the column scale first, then judged with the same codes.
      [
        'qtyRounds',
        {
          ...base,
          item_id: made.hamper,
          item_name_en: `ZT-KP1-${RUN} Diwali Combo`,
          recipe_inputs: [{ iri_line_no: 1, iri_input_item_id: made.kajuA, iri_qty: 0.0000004 }],
        },
        422,
        'ITEM_RECIPE_QTY_INVALID',
      ],
      [
        'lossRounds',
        {
          ...base,
          item_id: made.hamper,
          item_name_en: `ZT-KP1-${RUN} Diwali Combo`,
          recipe_inputs: [
            { iri_line_no: 1, iri_input_item_id: made.kajuA, iri_qty: 1, iri_loss_pct: 99.99995 },
          ],
        },
        422,
        'ITEM_RECIPE_LOSS_INVALID',
      ],
      // NIT 7: own codes.
      [
        'scrapSelf',
        {
          ...base,
          item_id: made.kajuA,
          item_name_en: `ZT-KP1-${RUN} KAJU KATLI A`,
          item_is_scrap: true,
          item_scrap_of_item_id: made.kajuA,
        },
        422,
        'ITEM_SCRAP_OF_SELF',
      ],
      [
        'isHamperInput',
        {
          ...base,
          item_id: made.kajuA,
          item_name_en: `ZT-KP1-${RUN} KAJU KATLI A`,
          recipe_inputs: [{ iri_line_no: 1, iri_input_item_id: made.toor, iri_qty: 1 }],
        },
        422,
        'ITEM_RECIPE_IS_HAMPER_INPUT',
      ],
      // NIT 6: a new pick with no stock of its own; a live input turned to No stock.
      [
        'inputNoStock',
        {
          ...base,
          item_name_en: `ZT-KP1-${RUN} Big Box`,
          item_default_tax_id: GST5,
          unit_conversions: [unitRow(BOX)],
          recipe_inputs: [{ iri_line_no: 1, iri_input_item_id: made.kajuBGift, iri_qty: 1 }],
        },
        422,
        'ITEM_RECIPE_INPUT_NO_STOCK',
      ],
      [
        'inputTurnsNoStock',
        {
          ...base,
          item_id: made.sugar1kg,
          item_name_en: `ZT-KP1-${RUN} Sugar 1 kg Pkt`,
          item_stock_policy: 'NO_STOCK',
        },
        409,
        'ITEM_IN_USE',
      ],
      [
        'gst',
        {
          ...base,
          item_id: made.hamper,
          item_name_en: `ZT-KP1-${RUN} Diwali Combo`,
          item_default_tax_id: GST5,
          recipe_inputs: [{ iri_line_no: 1, iri_input_item_id: made.kajuA, iri_qty: 1 }],
        },
        409,
        'ITEM_RECIPE_GST_BELOW_INPUT',
      ],
    ];
    // The GST case needs an input above the hamper's 5 %: make KAJU A 18 % for that one call.
    await post('/items/create', {
      ...base,
      item_id: made.kajuA,
      item_name_en: `ZT-KP1-${RUN} KAJU KATLI A`,
      item_default_tax_id: GST18,
    });
    const refusals: Record<string, unknown> = {};
    for (const [name, body, status, code] of cases) {
      const res = await post('/items/create', body);
      refusals[name] = { status: res.status, body: res.body };
      expect({ name, status: res.status, code: res.body.errors?.[0]?.code }).toEqual({
        name,
        status,
        code,
      });
      // Every code is worded (the fix batch's since migration 20261129100100).
      if (!UNWORDED_YET.has(code)) {
        expect(res.body.errors[0].user).toBeDefined();
      }
    }
    const params = (name: string) =>
      (refusals[name] as { body: { errors: Array<{ field: string; params?: unknown }> } }).body
        .errors[0];
    expect(params('qtyRounds')).toMatchObject({
      field: 'recipe_inputs.0.iri_qty',
      params: { unit: 'Box' },
    });
    expect(params('lossRounds')).toMatchObject({ field: 'recipe_inputs.0.iri_loss_pct' });
    expect(params('scrapSelf')).toMatchObject({
      field: 'item_scrap_of_item_id',
      params: { item: `ZT-KP1-${RUN} KAJU KATLI A` },
    });
    expect(params('isHamperInput')).toMatchObject({
      field: 'recipe_inputs',
      params: { item: `ZT-KP1-${RUN} KAJU KATLI A`, hamper: `ZT-KP1-${RUN} Diwali Combo` },
    });
    expect(params('inputNoStock')).toMatchObject({
      field: 'recipe_inputs.0.iri_input_item_id',
      params: { input: `ZT-KP1-${RUN} Kaju B Gift Pkt` },
    });
    expect(params('inputTurnsNoStock')).toMatchObject({
      field: 'item_stock_policy',
      params: { what: 'Made from recipes of other items', count: 1 },
    });
    // The refused No stock left Sugar 1 kg Pkt as it was; KAJU A got no scrap fields.
    expect(
      (await prisma.itemMaster.findUnique({ where: { itemId: made.sugar1kg } }))?.itemStockPolicy,
    ).toBe('NORMAL');
    expect(
      (await prisma.itemMaster.findUnique({ where: { itemId: made.kajuA } }))?.itemIsScrap,
    ).toBe(false);
    expect(await prisma.itemMaster.count({ where: { itemNameEn: `ZT-KP1-${RUN} Big Box` } })).toBe(
      0,
    );
    // Q24 confirmed: the same save goes through.
    const confirmed = await post('/items/create', {
      ...(cases[cases.length - 1][1] as object),
      item_recipe_gst_confirmed: true,
    });
    dump.cardSaveGstConfirmed = {
      status: confirmed.status,
      recipe_inputs: confirmed.body.data?.recipe_inputs,
    };
    expect(confirmed.status).toBe(201);
    await post('/items/create', {
      ...base,
      item_id: made.kajuA,
      item_name_en: `ZT-KP1-${RUN} KAJU KATLI A`,
      item_default_tax_id: GST5,
    });
    dump.cardSaveRefusals = refusals;
    // Nothing of the refused saves stayed: the hamper's recipe is the confirmed one.
    const live = await prisma.itemRecipeInput.count({
      where: { iriItemId: made.hamper, iriIsDeleted: false },
    });
    expect(live).toBe(1);
    expect(
      await prisma.itemMaster.count({ where: { itemNameEn: `ZT-KP1-${RUN} Big Hamper` } }),
    ).toBe(0);
  });

  it('Swagger (what /api/docs-json serves) lists the route and the new keys', () => {
    const doc = SwaggerModule.createDocument(app, new DocumentBuilder().build());
    const paths = Object.keys(doc.paths);
    const facts = paths.find((p) => p.endsWith('/items/recipe/facts'));
    expect(facts).toBeDefined();
    const params = (doc.paths[facts!].get?.parameters ?? []).map((p) =>
      'name' in p ? p.name : '',
    );
    expect(params).toEqual(expect.arrayContaining(['companyId', 'branchId', 'itemId', 'inputIds']));
    const bulk = paths.find((p) => p.endsWith('/stock/price-bulk'))!;
    expect(
      (doc.paths[bulk].get?.parameters ?? []).map((p) => ('name' in p ? p.name : '')),
    ).toContain('madeFromItemId');
    const schemas = doc.components?.schemas ?? {};
    expect(Object.keys(schemas)).toEqual(
      expect.arrayContaining([
        'RecipeFactsDto',
        'ItemRecipeInputPayloadDto',
        'ItemBulkGodownPayloadDto',
        'SellingPriceGridLineRowDto',
      ]),
    );
    dump.swagger = { factsPath: facts, factsParams: params, priceBulkPath: bulk };
  });

  it('NIT 4: a stored bulk godown row gone bad does not block the card; a new or changed one is judged', async () => {
    // TOOR DAL's row at CBE names Salem - HO (a godown of Head Office): as if the godown had
    // moved branch after the row was saved. Written here, on the test's own item.
    const ibgId = bulkGodownId(made.toor, CBE);
    await prisma.itemBulkGodown.create({
      data: {
        ibgId,
        ibgItemId: made.toor,
        ibgBranchId: CBE,
        ibgGodownId: HO_GODOWN,
        ibgCreatedOn: new Date(),
        ibgCreatedBy: VKPOS,
        ibgModifiedOn: new Date(),
        ibgModifiedBy: VKPOS,
      },
    });
    const card = {
      item_company_id: ACME,
      item_group_id: GROUP,
      item_id: made.toor,
      item_name_en: `ZT-KP1-${RUN} TOOR DAL`,
    };
    // The card sends the row back unchanged with another edit: saved, the row untouched.
    const kept = await post('/items/create', {
      ...card,
      item_label_note: 'NIT 4 kept row',
      bulk_godowns: [{ ibg_id: ibgId, ibg_branch_id: CBE, ibg_godown_id: HO_GODOWN }],
    });
    dump.bulkKeptRow = { status: kept.status, bulk_godowns: kept.body.data?.bulk_godowns };
    expect(kept.status).toBe(201);
    expect(kept.body.data.bulk_godowns).toEqual([
      expect.objectContaining({ ibg_id: ibgId, ibg_godown_id: HO_GODOWN }),
    ]);
    // Changed to a good godown: judged and saved; changed back to the bad one: refused.
    const fixed = await post('/items/create', {
      ...card,
      bulk_godowns: [{ ibg_branch_id: CBE, ibg_godown_id: WAREHOUSE }],
    });
    expect(fixed.status).toBe(201);
    const back = await post('/items/create', {
      ...card,
      bulk_godowns: [{ ibg_branch_id: CBE, ibg_godown_id: HO_GODOWN }],
    });
    expect(back.status).toBe(422);
    expect(back.body.errors[0].code).toBe('ITEM_BULK_GODOWN_NOT_IN_BRANCH');
    const rows = await prisma.itemBulkGodown.findMany({
      where: { ibgItemId: made.toor, ibgIsDeleted: false },
    });
    expect(rows.map((r) => [r.ibgId, r.ibgGodownId])).toEqual([[ibgId, WAREHOUSE]]);
  });

  it('item delete: an input of a live Made from is refused (ITEM_IN_USE); a made item takes its own rows along', async () => {
    const del = (id: string) =>
      http.delete('/api/v1/items/delete').set('Authorization', as('vkpos')).query({ item_id: id });
    // SUGAR goes into the two sugar packs: refused, nothing changed.
    const refused = await del(made.sugar);
    dump.deleteRefusalInput = { status: refused.status, body: refused.body };
    expect(refused.status).toBe(409);
    expect(refused.body.errors[0].code).toBe('ITEM_IN_USE');
    expect(refused.body.errors[0].message).toContain('2 Made from recipes of other items');
    // Worded since migration 20261129100100 (the plain row: field item_id).
    expect(refused.body.errors[0].user).toEqual({
      title: 'Item still in use',
      line: 'This item is still in Made from recipes of other items (2).',
      todo: 'Take it out of those first (stock: sell or adjust it to 0), then try again.',
    });
    // Fix batch 11-28: params on every reason (here the one that holds).
    expect(refused.body.errors).toEqual([
      expect.objectContaining({
        field: 'item_id',
        params: { what: 'Made from recipes of other items', count: 2 },
      }),
    ]);
    expect(
      (await prisma.itemMaster.findUnique({ where: { itemId: made.sugar } }))?.itemIsDeleted,
    ).toBe(false);
    expect(
      await prisma.itemBulkGodown.count({ where: { ibgItemId: made.sugar, ibgIsDeleted: false } }),
    ).toBe(1);

    // A made item of its own (not used anywhere) with a recipe row and a bulk godown row.
    const tmp = await post('/items/create', {
      item_company_id: ACME,
      item_group_id: GROUP,
      item_name_en: `ZT-KP1-${RUN} Toor Dal 250 g Pkt`,
      item_default_tax_id: GST5,
      unit_conversions: [unitRow(PACKET)],
      item_is_pack_of_input: true,
      recipe_inputs: [
        { iri_line_no: 1, iri_input_item_id: made.toor, iri_qty: 0.25, iri_loss_pct: 2 },
      ],
      bulk_godowns: [{ ibg_branch_id: CBE, ibg_godown_id: WAREHOUSE }],
    });
    expect(tmp.status).toBe(201);
    const tmpId = tmp.body.data.item.item_id as string;
    const gone = await del(tmpId);
    dump.deleteMadeItem = { status: gone.status, body: gone.body };
    expect(gone.status).toBe(200);
    const item = await prisma.itemMaster.findUnique({ where: { itemId: tmpId } });
    const recipeRows = await prisma.itemRecipeInput.findMany({ where: { iriItemId: tmpId } });
    const bulkRows = await prisma.itemBulkGodown.findMany({ where: { ibgItemId: tmpId } });
    expect(item?.itemIsDeleted).toBe(true);
    expect(recipeRows.length).toBe(1);
    expect(bulkRows.length).toBe(1);
    for (const row of [
      ...recipeRows.map((r) => ({ del: r.iriIsDeleted, on: r.iriModifiedOn, by: r.iriModifiedBy })),
      ...bulkRows.map((r) => ({ del: r.ibgIsDeleted, on: r.ibgModifiedOn, by: r.ibgModifiedBy })),
    ]) {
      expect(row.del).toBe(true);
      expect(row.on.getTime()).toBeGreaterThanOrEqual(item!.itemModifiedOn.getTime());
      expect(row.by).toBe(VKPOS);
    }
    // TOOR DAL is no longer taken by a live made item's recipe for the deleted pack.
    const usedBy = await prisma.itemRecipeInput.count({
      where: { iriInputItemId: made.toor, iriIsDeleted: false, madeItem: { itemIsDeleted: false } },
    });
    expect(usedBy).toBe(1); // the Toor Dal 500 g pack only
  });

  it('item restore (fix batch 2 Q1): a made pack gets its recipe and bulk rows back; an older card-edit removal stays removed', async () => {
    const del = (id: string) =>
      http.delete('/api/v1/items/delete').set('Authorization', as('vkpos')).query({ item_id: id });
    const restore = (id: string) =>
      http.post('/api/v1/items/restore').set('Authorization', as('vkpos')).query({ item_id: id });
    await save('rBulk', {
      item_name_en: `ZT-KP1-${RUN} R BULK DAL`,
      item_default_tax_id: GST5,
      unit_conversions: [unitRow(KG)],
      prices: [priceRow(KG, 100, 5, 130)],
    });
    await save('rAlt', {
      item_name_en: `ZT-KP1-${RUN} R ALT DAL`,
      item_default_tax_id: GST5,
      unit_conversions: [unitRow(KG)],
      prices: [priceRow(KG, 90, 5, 120)],
    });
    const packCard = {
      item_name_en: `ZT-KP1-${RUN} R Dal 500 g Pkt`,
      item_default_tax_id: GST5,
      item_is_pack_of_input: true,
      item_stock_policy: 'MAKE_WHEN_SHORT',
    };
    const first = {
      iri_line_no: 1,
      iri_choice_no: 1,
      iri_input_item_id: made.rBulk,
      iri_qty: 0.5,
      iri_loss_pct: 1,
    };
    await save('rPack', {
      ...packCard,
      unit_conversions: [unitRow(PACKET)],
      recipe_inputs: [
        first,
        { iri_line_no: 1, iri_choice_no: 2, iri_input_item_id: made.rAlt, iri_qty: 0.5 },
      ],
      bulk_godowns: [{ ibg_branch_id: CBE, ibg_godown_id: WAREHOUSE }],
    });
    const pack = made.rPack;
    const card = { item_company_id: ACME, item_group_id: GROUP, item_id: pack, ...packCard };
    // An ordinary card edit removes the "or" row BEFORE the delete.
    const edit = await post('/items/create', { ...card, recipe_inputs: [first] });
    expect(edit.status).toBe(201);
    const orRow = await prisma.itemRecipeInput.findFirstOrThrow({
      where: { iriItemId: pack, iriChoiceNo: 2 },
    });
    expect(orRow.iriIsDeleted).toBe(true);

    expect((await del(pack)).status).toBe(200);
    const deletedOn = (await prisma.itemMaster.findUniqueOrThrow({ where: { itemId: pack } }))
      .itemModifiedOn;
    const back = await restore(pack);
    dump.restoreMadeItem = { status: back.status, body: back.body };
    expect(back.status).toBe(201);
    expect(Object.keys(back.body.data).sort()).toEqual(
      ['ean_codes', 'item', 'prices', 'reorders', 'unit_conversions'].sort(),
    );

    const got = await get('/items/get', { item_id: pack });
    dump.getAfterRestore = {
      recipe_inputs: got.body.data.recipe_inputs,
      bulk_godowns: got.body.data.bulk_godowns,
    };
    expect(got.status).toBe(200);
    expect(got.body.data.recipe_inputs).toEqual([
      expect.objectContaining({
        iri_line_no: 1,
        iri_choice_no: 1,
        iri_input_item_id: made.rBulk,
        iri_qty: 0.5,
        iri_loss_pct: 1,
      }),
    ]);
    expect(got.body.data.bulk_godowns).toEqual([
      expect.objectContaining({
        ibg_id: bulkGodownId(pack, CBE),
        ibg_branch_id: CBE,
        ibg_godown_id: WAREHOUSE,
      }),
    ]);
    // The "or" row a card edit removed earlier stays removed, its stamp untouched.
    const orAfter = await prisma.itemRecipeInput.findUniqueOrThrow({
      where: { iriId: orRow.iriId },
    });
    expect(orAfter.iriIsDeleted).toBe(true);
    expect(orAfter.iriModifiedOn.getTime()).toBe(orRow.iriModifiedOn.getTime());
    expect(orAfter.iriModifiedOn.getTime()).toBeLessThan(deletedOn.getTime());
    // The revived rows are stamped by the restore (after the deletion instant), by the login.
    const revived = [
      ...(
        await prisma.itemRecipeInput.findMany({
          where: { iriItemId: pack, iriIsDeleted: false },
        })
      ).map((r) => ({ on: r.iriModifiedOn, by: r.iriModifiedBy })),
      ...(
        await prisma.itemBulkGodown.findMany({
          where: { ibgItemId: pack, ibgIsDeleted: false },
        })
      ).map((r) => ({ on: r.ibgModifiedOn, by: r.ibgModifiedBy })),
    ];
    expect(revived).toHaveLength(2);
    for (const row of revived) {
      expect(row.on.getTime()).toBeGreaterThan(deletedOn.getTime());
      expect(row.by).toBe(VKPOS);
    }

    // Plain re-saves pass: rows omitted (the stored ones judged), and sent back as GET gave them.
    const plain = await post('/items/create', card);
    expect(plain.status).toBe(201);
    const resent = await post('/items/create', {
      ...card,
      recipe_inputs: got.body.data.recipe_inputs.map((r: Record<string, unknown>) => ({
        iri_id: r.iri_id,
        iri_line_no: r.iri_line_no,
        iri_choice_no: r.iri_choice_no,
        iri_input_item_id: r.iri_input_item_id,
        iri_qty: r.iri_qty,
        iri_loss_pct: r.iri_loss_pct,
      })),
      bulk_godowns: got.body.data.bulk_godowns.map((b: Record<string, unknown>) => ({
        ibg_id: b.ibg_id,
        ibg_branch_id: b.ibg_branch_id,
        ibg_godown_id: b.ibg_godown_id,
      })),
    });
    expect(resent.status).toBe(201);
    expect(resent.body.data.recipe_inputs).toHaveLength(1);
    expect(resent.body.data.bulk_godowns).toHaveLength(1);

    // One level: the input given a recipe while the pack is deleted → 409, nothing restored.
    expect((await del(pack)).status).toBe(200);
    const bulkCard = {
      item_company_id: ACME,
      item_group_id: GROUP,
      item_id: made.rBulk,
      item_name_en: `ZT-KP1-${RUN} R BULK DAL`,
    };
    const madeOf = await post('/items/create', {
      ...bulkCard,
      item_is_pack_of_input: true,
      recipe_inputs: [{ iri_line_no: 1, iri_input_item_id: made.rAlt, iri_qty: 1 }],
    });
    expect(madeOf.status).toBe(201);
    const refused = await restore(pack);
    dump.restoreOneLevel = { status: refused.status, body: refused.body };
    expect(refused.status).toBe(409);
    expect(refused.body.errors).toEqual([
      expect.objectContaining({
        field: 'recipe_inputs',
        code: 'ITEM_RECIPE_PACK_INPUT_HAS_RECIPE',
        params: { input: `ZT-KP1-${RUN} R BULK DAL` },
        rule: 'RESTORE',
      }),
    ]);
    expect(
      (await prisma.itemMaster.findUniqueOrThrow({ where: { itemId: pack } })).itemIsDeleted,
    ).toBe(true);
    expect(
      await prisma.itemRecipeInput.count({ where: { iriItemId: pack, iriIsDeleted: false } }),
    ).toBe(0);
    expect(
      await prisma.itemBulkGodown.count({ where: { ibgItemId: pack, ibgIsDeleted: false } }),
    ).toBe(0);
    // The input put right: the restore goes through.
    const unmade = await post('/items/create', {
      ...bulkCard,
      item_is_pack_of_input: false,
      recipe_inputs: [],
    });
    expect(unmade.status).toBe(201);
    expect((await restore(pack)).status).toBe(201);
    expect(
      await prisma.itemRecipeInput.count({ where: { iriItemId: pack, iriIsDeleted: false } }),
    ).toBe(1);
  });

  it('item restore (fix batch 2 Q1): an input deleted while the pack was deleted comes back as it was; the pack still re-saves', async () => {
    const del = (id: string) =>
      http.delete('/api/v1/items/delete').set('Authorization', as('vkpos')).query({ item_id: id });
    await save('rGone', {
      item_name_en: `ZT-KP1-${RUN} R GONE DAL`,
      item_default_tax_id: GST5,
      unit_conversions: [unitRow(KG)],
      prices: [priceRow(KG, 80, 5, 110)],
    });
    const packCard = {
      item_name_en: `ZT-KP1-${RUN} R Gone Dal Pkt`,
      item_default_tax_id: GST5,
      item_is_pack_of_input: true,
    };
    await save('rPack2', {
      ...packCard,
      unit_conversions: [unitRow(PACKET)],
      recipe_inputs: [{ iri_line_no: 1, iri_input_item_id: made.rGone, iri_qty: 1 }],
    });
    expect((await del(made.rPack2)).status).toBe(200);
    // No live made item takes it now (the pack is deleted): the input may go.
    expect((await del(made.rGone)).status).toBe(200);
    const back = await http
      .post('/api/v1/items/restore')
      .set('Authorization', as('vkpos'))
      .query({ item_id: made.rPack2 });
    expect(back.status).toBe(201);
    const got = await get('/items/get', { item_id: made.rPack2 });
    expect(got.body.data.recipe_inputs).toEqual([
      expect.objectContaining({ iri_input_item_id: made.rGone }),
    ]);
    const plain = await post('/items/create', {
      item_company_id: ACME,
      item_group_id: GROUP,
      item_id: made.rPack2,
      ...packCard,
    });
    expect(plain.status).toBe(201);
  });

  it('APP_SETTING_BULK_GODOWN_INVALID: a godown of another branch (nothing written)', async () => {
    const res = await post('/app-setting-values/create', {
      data: [
        {
          asvSettingKey: 'inventory.bulk_godown',
          asvScope: 'BRANCH',
          asvBranchId: CBE,
          asvValue: HO_GODOWN,
        },
      ],
    });
    dump.settingRefusal = res.body;
    expect(res.status).toBe(422);
    expect(res.body.errors[0].code).toBe('APP_SETTING_BULK_GODOWN_INVALID');
    const company = await post('/app-setting-values/create', {
      data: [
        {
          asvSettingKey: 'inventory.bulk_godown',
          asvScope: 'COMPANY',
          asvCompanyId: ACME,
          asvValue: WAREHOUSE,
        },
      ],
    });
    dump.settingRefusalCompanyScope = company.body;
    expect(company.status).toBe(422);
    expect(
      await prisma.appSettingValue.count({
        where: { asvSettingKey: 'inventory.bulk_godown', asvIsDeleted: false },
      }),
    ).toBe(0);
  });
});
