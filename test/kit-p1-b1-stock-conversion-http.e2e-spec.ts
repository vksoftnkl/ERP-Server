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
import { TokenService, type AccessTokenPayload } from '../src/modules/auth/token.service';
import { PrintDataProviderRegistry } from '../src/modules/settings/print-render/data/print-data-provider.registry';

/**
 * Kit phase 1 B1 — Stock Conversion, menu 43 (plan inventory/kit-repack/plan-kit-phase-1-2026-11-27.md
 * §10 / §11) over HTTP, in process, on the live dev data, as VKPOS on Acme Foods / Coimbatore, device D9:
 *   - picture 4: a Repack of ZT SUGAR → 1 kg / 500 g / 250 g packs and ZT TOOR DAL → 500 g packs,
 *     with same-material scrap (Dal Broken), the suggested empty bag (N4) and a Q4 RET;
 *     validate → save → get → post (REPACK_OUT / REPACK_IN, lots, expiry cap, SCV voucher 83.20);
 *   - a loss above the allowed % (409, then Post anyway: written off, DR Packing Loss);
 *   - a hamper Make with an "or" pick, an input short (BLOCK) → SCV_INPUT_SHORT canMake;
 *   - a Break of 12 hampers (EXPIRED bucket, a crushed box as scrap, 370.00 written off);
 *   - the refusals of §10.4, grids 225 / 227 / 228, /txn/adjacent, the print provider;
 *   - cancel of everything it posted (Q4 put back, SCV_CANCEL_OUTPUT_USED first), then the openings.
 * Every item it makes is ZT-SCV-<run>; the rights row (VKPOS, menu 43) and the empty-bag setting it
 * adds are removed at the end (by the ids it created). Set SCV_DUMP=<file> to write the answers.
 *
 *     npm run test:e2e -- kit-p1-b1-stock-conversion-http
 */

const ACME = '019c8ea6-19e9-78a8-b15f-749e1cde7292';
const CBE = '019c8ea7-b0f5-72d5-96a5-1abfc80cc8ab';
const VKPOS = '019e441b-6e48-7918-b246-b857ffb35db1';
const PRATHAP = '019e43d9-ac09-7676-aaeb-7fac92edb6a5'; // no user_menus row on menu 43
const D9 = '01a12f63-5117-7a52-9e10-b5979d464059'; // "E2E sales harness" device of CBE
const GROUP = '019c6f6d-46ea-7a23-ba01-eb69a549e3a8';
const GST5 = '01a090cd-4a59-7160-9ed7-0fdb34b747a2';
const GST18 = '01a090cd-4a59-71c8-b844-cc2fb2741293';
const KG = '019c702e-bc3a-7aea-bac5-83e9e9557207';
const BAG = '01a1ca76-e840-7f77-bf0c-8ef842f3fd77';
const PCS = '019d3d70-3fd9-795f-8d52-b5ad179c81e5';
const PACKET = '019e8384-0609-7db4-a198-0b3b9e1756b5';
const BOX = '019e8384-060c-7163-8e9f-17e3d4c78a0b';
const WAREHOUSE = '01a1f3f7-641c-7595-bd7d-b84f9cbe7aba';
const MAIN = '01a1f3f8-7986-7b59-b53f-7eda48db35f9';
const HO_GODOWN = '019daae6-3d92-723b-8e61-e1454f23434e';
const BATCH_EXPIRY = '01a07198-6903-7ead-bfdb-8393179662db';
const YEAR = '2026-2027';
const DAY = '2026-11-24';

const RUN = Date.now().toString(36).toUpperCase().slice(-5);
const prisma = new PrismaClient();
const dump: Record<string, unknown> = {};
const codes = (body: { errors?: Array<{ code: string }> }) => (body.errors ?? []).map((e) => e.code);

describe('Kit phase 1 B1 — Stock Conversion (HTTP, in process)', () => {
  let app: INestApplication;
  let http: ReturnType<typeof request>;
  const made: Record<string, string> = {};
  const units: Record<string, string> = {};
  const openings: string[] = [];
  const posted: string[] = []; // scv ids, cancelled last-first at the end
  let rightsRow: string | null = null;
  let bagSetting: string | null = null;
  let bagBorrowed: string | null = null; // a live row with no value: edited to this run's bag, blanked again at the end

  type Who = 'vkpos' | 'prathap';
  const as = (who: Who) => `Bearer ${who}`;
  const post = (path: string, body: object, who: Who = 'vkpos') =>
    http.post(`/api/v1${path}`).set('Authorization', as(who)).send(body);
  const get = (path: string, query: Record<string, string>, who: Who = 'vkpos') =>
    http.get(`/api/v1${path}`).set('Authorization', as(who)).query(query);

  const unitRow = (unit: string, base = true, factor = 1, slno = 1) => ({
    iuc_unit_id: unit,
    iuc_to_base_factor: base ? 1 : factor,
    iuc_unit_factor: base ? factor : 1,
    iuc_unit_slno: slno,
    iuc_is_base_unit: base,
    iuc_is_default_unit: base,
    ...(base ? {} : { iuc_is_big_unit: true }),
  });
  const priceRow = (unit: string, costWot: number, gst: number, ret: number, mrp?: number) => ({
    ipm_company_id: ACME,
    ipm_branch_id: CBE,
    ipm_uc_unit_id: unit,
    ipm_cost_wot: costWot,
    ipm_cost_price: Math.round(costWot * (100 + gst)) / 100,
    ipm_sales_price_b: ret,
    ...(mrp ? { ipm_max_price: mrp } : {}),
    ipm_profit_type: 'By User',
  });
  const save = async (key: string, body: Record<string, unknown>) => {
    const res = await post('/items/create', { item_company_id: ACME, item_group_id: GROUP, ...body });
    if (res.status !== 201) throw new Error(`${key}: ${res.status} ${JSON.stringify(res.body)}`);
    made[key] = res.body.data.item.item_id;
    return res;
  };
  const baseUom = async (key: string) => {
    const [row] = await prisma.$queryRaw<Array<{ id: string }>>`
      SELECT iuc_id AS id FROM inventory.item_unit_conversion
       WHERE iuc_item_id = ${made[key]}::uuid AND iuc_is_base_unit AND NOT iuc_is_deleted LIMIT 1`;
    units[key] = row.id;
    return row.id;
  };
  const open = async (godown: string, lines: Array<{ key: string; qty: number; cost: number; batch?: string; expiry?: string }>) => {
    const res = await post('/stock/opening/create', {
      header: { accYear: YEAR, companyId: ACME, branchId: CBE, deviceId: D9, docDate: '2026-11-01', toGodownId: godown, rateSource: 'MANUAL', post: true },
      lines: await Promise.all(
        lines.map(async (l, i) => ({
          lineNo: i + 1,
          itemId: made[l.key],
          uomId: await baseUom(l.key),
          baseUomId: units[l.key],
          toBaseFactor: 1,
          qty: l.qty,
          baseQty: l.qty,
          godownId: godown,
          costRate: l.cost,
          ...(l.batch ? { batchNo: l.batch } : {}),
          ...(l.expiry ? { expiryDate: l.expiry } : {}),
        })),
      ),
    });
    if (res.status !== 201) throw new Error(`opening: ${res.status} ${JSON.stringify(res.body)}`);
    openings.push(res.body.data.header.svhId);
  };
  const header = (extra: Record<string, unknown> = {}) => ({
    accYear: YEAR,
    companyId: ACME,
    branchId: CBE,
    deviceId: D9,
    mode: 'MAKE',
    docDate: DAY,
    toGodownId: MAIN,
    ...extra,
  });
  /** Picture 4: SUGAR → 30 × 1 kg, 30 × 500 g (RET 24.50 typed), 28 × 250 g; TOOR DAL → 50 × 500 g. */
  const repackBody = (extra: Record<string, unknown> = {}) => ({
    header: header(extra),
    items: [
      { lineNo: 1, itemId: made.sugar1kg, qty: 30 },
      { lineNo: 2, itemId: made.sugar500, qty: 30, newPrice: 24.5 },
      { lineNo: 3, itemId: made.sugar250, qty: 28 },
      { lineNo: 4, itemId: made.toor500, qty: 50 },
    ],
    inputs: [
      { inputItemId: made.sugar, actualUsed: 52.4 },
      { inputItemId: made.toor, actualUsed: 26 },
    ],
    scrap: [{ lineNo: 1, itemId: made.dalBroken, fromInputItemId: made.toor, qty: 0.6 }],
  });
  const sumLegs = async (voucherId: string) =>
    prisma.$queryRaw<Array<{ role: string; dr_cr: string; amount: string }>>`
      SELECT COALESCE(v.av_role, '') AS role, v.av_dr_cr AS dr_cr, v.av_amount::text AS amount
        FROM accounts.acc_vouchers v
       WHERE v.av_voucher_id = ${voucherId}::uuid AND v.av_is_deleted = false
       ORDER BY v.av_dr_cr DESC, v.av_role`;

  beforeAll(async () => {
    const claims = (sub: string, name: string): AccessTokenPayload => ({
      sub,
      user_name: name,
      sid: `e2e-kit-p1-b1-${name}`,
      user_type: 'USER',
      company_id: ACME,
      branch_id: CBE,
      device_id: D9,
      iat: Math.floor(Date.now() / 1000),
      exp: Math.floor(Date.now() / 1000) + 3600,
      typ: 'access',
    });
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(TokenService)
      .useValue({ verifyAccessToken: (token: string) => (token === 'prathap' ? claims(PRATHAP, 'prathap') : claims(VKPOS, 'VKPOS')) })
      .overrideProvider(AuthSessionService)
      .useValue({ assertAccessTokenIsActive: async (): Promise<void> => undefined })
      .compile();
    app = moduleRef.createNestApplication();
    app.useGlobalPipes(createHouseValidationPipe());
    app.enableVersioning({ type: VersioningType.URI, defaultVersion: process.env.API_VERSION ?? '1' });
    app.setGlobalPrefix((process.env.API_PREFIX ?? 'api').replace(/^\/+|\/+$/g, ''));
    await app.init();
    http = request(app.getHttpServer());

    // menu 43 rights for VKPOS (none are seeded: the admin ticks them) — this run's row only
    const [existing] = await prisma.$queryRaw<Array<{ id: string }>>`
      SELECT um_id AS id FROM public.user_menus WHERE um_user_id = ${VKPOS}::uuid AND um_menu_id = 43 AND NOT um_is_deleted`;
    if (!existing) {
      const [row] = await prisma.$queryRaw<Array<{ id: string }>>`
        INSERT INTO public.user_menus (um_user_id, um_menu_id, um_can_view, um_can_create, um_can_edit, um_can_print,
                                       um_can_export, um_can_post, um_can_cancel, um_created_by)
        VALUES (${VKPOS}::uuid, 43, true, true, true, true, true, true, true, ${VKPOS}::uuid)
        RETURNING um_id AS id`;
      rightsRow = row.id;
    }

    await save('sugar', {
      item_name_en: `ZT-SCV-${RUN} SUGAR`,
      item_default_tax_id: GST5,
      unit_conversions: [unitRow(BAG, false, 50, 1), unitRow(KG, true, 50, 2)],
      prices: [priceRow(KG, 40.4, 5, 46)],
      bulk_godowns: [{ ibg_branch_id: CBE, ibg_godown_id: WAREHOUSE }],
    });
    await save('toor', {
      item_name_en: `ZT-SCV-${RUN} TOOR DAL`,
      item_default_tax_id: GST5,
      item_track_preset_id: BATCH_EXPIRY,
      unit_conversions: [unitRow(BAG, false, 30, 1), unitRow(KG, true, 30, 2)],
      prices: [priceRow(KG, 125, 5, 150)],
      bulk_godowns: [{ ibg_branch_id: CBE, ibg_godown_id: MAIN }],
    });
    await save('dalBroken', {
      item_name_en: `ZT-SCV-${RUN} Dal Broken`,
      item_default_tax_id: GST5,
      unit_conversions: [unitRow(KG)],
      item_is_scrap: true,
      item_scrap_rate: 40,
      item_scrap_of_item_id: made.toor,
    });
    await save('gunny', {
      item_name_en: `ZT-SCV-${RUN} Gunny Bag Empty`,
      item_default_tax_id: GST5,
      unit_conversions: [unitRow(PCS)],
      item_is_scrap: true,
      item_scrap_rate: 12,
    });
    const pack = (key: string, name: string, input: string, qty: number, loss: number, packing: number, days: number, ret: number, mrp: number) =>
      save(key, {
        item_name_en: `ZT-SCV-${RUN} ${name}`,
        item_default_tax_id: GST5,
        unit_conversions: [unitRow(PACKET)],
        prices: [priceRow(PACKET, 0, 5, ret, mrp)],
        item_is_pack_of_input: true,
        item_packing_charge: packing,
        item_expiry_days: days,
        item_barcode_sticker: true,
        recipe_inputs: [{ iri_line_no: 1, iri_choice_no: 1, iri_input_item_id: made[input], iri_qty: qty, iri_loss_pct: loss }],
      });
    await pack('sugar1kg', 'Sugar 1 kg Pkt', 'sugar', 1, 1, 0.8, 180, 46, 50);
    await pack('sugar500', 'Sugar 500 g Pkt', 'sugar', 0.5, 1, 0.6, 180, 24, 26);
    await pack('sugar250', 'Sugar 250 g Pkt', 'sugar', 0.25, 1, 0.4, 180, 12.5, 13.5);
    await pack('toor500', 'Toor Dal 500 g Pkt', 'toor', 0.5, 2, 0.6, 270, 75, 80);
    const bought = (key: string, name: string, cost: number, extra: Record<string, unknown> = {}) =>
      save(key, {
        item_name_en: `ZT-SCV-${RUN} ${name}`,
        item_default_tax_id: GST5,
        item_track_preset_id: BATCH_EXPIRY,
        unit_conversions: [unitRow(BOX)],
        prices: [priceRow(BOX, cost, 5, cost * 1.3)],
        ...extra,
      });
    await bought('kajuA', 'Kaju Katli Box Brand A', 200);
    await bought('kajuB', 'Kaju Katli Box Brand B', 190);
    await bought('choc', 'Chocolate Gift Box', 80);
    await save('chocDamaged', {
      item_name_en: `ZT-SCV-${RUN} Chocolate Box Damaged`,
      item_default_tax_id: GST5,
      unit_conversions: [unitRow(BOX)],
      item_is_scrap: true,
      item_scrap_rate: 10,
      item_scrap_of_item_id: made.choc,
    });
    await save('hamper', {
      item_name_en: `ZT-SCV-${RUN} Diwali Combo`,
      item_default_tax_id: GST18,
      item_track_preset_id: BATCH_EXPIRY,
      unit_conversions: [unitRow(BOX)],
      prices: [priceRow(BOX, 0, 18, 899, 949)],
      item_packing_charge: 25,
      item_expiry_days: 60,
      recipe_inputs: [
        { iri_line_no: 1, iri_choice_no: 1, iri_input_item_id: made.sugar1kg, iri_qty: 1, iri_loss_pct: 0 },
        { iri_line_no: 2, iri_choice_no: 1, iri_input_item_id: made.kajuA, iri_qty: 1, iri_loss_pct: 0 },
        { iri_line_no: 2, iri_choice_no: 2, iri_input_item_id: made.kajuB, iri_qty: 1, iri_loss_pct: 0 },
        { iri_line_no: 3, iri_choice_no: 1, iri_input_item_id: made.choc, iri_qty: 1, iri_loss_pct: 0 },
      ],
    });
    await save('pooja', {
      item_name_en: `ZT-SCV-${RUN} Pooja Kit`,
      item_default_tax_id: GST5,
      unit_conversions: [unitRow(BOX)],
      item_stock_policy: 'NO_STOCK',
      recipe_inputs: [{ iri_line_no: 1, iri_input_item_id: made.sugar, iri_qty: 1, iri_loss_pct: 0 }],
    });
    // the chocolate does not allow negative stock (its own policy row, this run's item)
    await prisma.$executeRaw`
      UPDATE stock.stock_track_policy SET stp_allow_negative = 'BLOCK'
       WHERE stp_scope = 'ITEM' AND stp_scope_id = ${made.choc}::uuid AND NOT stp_is_deleted`;

    await open(WAREHOUSE, [{ key: 'sugar', qty: 132.4, cost: 40.4 }]);
    await open(MAIN, [
      { key: 'toor', qty: 40, cost: 125, batch: 'TDB1102', expiry: '2027-07-10' },
      { key: 'kajuA', qty: 38, cost: 200, batch: 'KA0101', expiry: '2027-03-01' },
      { key: 'kajuB', qty: 60, cost: 190, batch: 'KB1015', expiry: '2026-11-25' },
      { key: 'choc', qty: 25, cost: 80, batch: 'CG0820', expiry: '2027-08-20' },
    ]);

    // N4: the company's empty-bag item = this run's gunny bag (no row existed: removed at the end;
    // a live row with no value — "no suggestion" — is edited in place and blanked again at the end)
    const [had] = await prisma.$queryRaw<Array<{ id: string; value: string | null }>>`
      SELECT asv_id AS id, asv_value AS value FROM public.app_setting_value
       WHERE asv_setting_key = 'inventory.empty_bag_item' AND asv_company_id = ${ACME}::uuid AND NOT asv_is_deleted`;
    if (had && !(had.value ?? '').trim()) {
      const res = await post('/app-setting-values/create', { data: [{ asvId: had.id, asvValue: made.gunny }] });
      if (res.status !== 201) throw new Error(`setting: ${res.status} ${JSON.stringify(res.body)}`);
      bagBorrowed = had.id;
    }
    if (!had) {
      const res = await post('/app-setting-values/create', {
        data: [{ asvSettingKey: 'inventory.empty_bag_item', asvScope: 'COMPANY', asvCompanyId: ACME, asvValue: made.gunny }],
      });
      if (res.status !== 201) throw new Error(`setting: ${res.status} ${JSON.stringify(res.body)}`);
      bagSetting = res.body.data[0].asvId;
    }
  }, 300_000);

  afterAll(async () => {
    try {
      for (const id of [...posted].reverse()) {
        await post('/stock/conversion/cancel', { scvId: id, accYear: YEAR, companyId: ACME, branchId: CBE, reason: 'e2e teardown' });
      }
      for (const id of openings) {
        await post('/stock/opening/cancel', { svhId: id, accYear: YEAR, companyId: ACME, branchId: CBE, reason: 'e2e teardown' });
      }
      if (bagSetting) {
        await http.delete('/api/v1/app-setting-values/delete').set('Authorization', as('vkpos')).query({ asvId: bagSetting });
      }
      if (bagBorrowed) {
        await post('/app-setting-values/create', { data: [{ asvId: bagBorrowed, asvValue: null }] });
      }
      if (rightsRow) {
        await prisma.$executeRaw`DELETE FROM public.user_menus WHERE um_id = ${rightsRow}::uuid`;
      }
      for (const key of ['hamper', 'pooja', 'toor500', 'sugar250', 'sugar500', 'sugar1kg', 'chocDamaged', 'choc', 'kajuB', 'kajuA', 'gunny', 'dalBroken', 'toor', 'sugar']) {
        const id = made[key];
        if (!id) continue;
        await post('/items/create', { item_id: id, item_group_id: GROUP, item_name_en: (await prisma.itemMaster.findUnique({ where: { itemId: id } }))?.itemNameEn, item_stock_policy: 'NORMAL', item_is_pack_of_input: false, recipe_inputs: [], bulk_godowns: [] });
        await http.delete('/api/v1/items/delete').set('Authorization', as('vkpos')).query({ item_id: id });
      }
      if (process.env.SCV_DUMP) writeFileSync(process.env.SCV_DUMP, JSON.stringify(dump, null, 2));
    } finally {
      await app?.close();
      await prisma.$disconnect();
    }
  }, 300_000);

  let repackId = '';

  it('the Swagger document lists the five routes', () => {
    const doc = SwaggerModule.createDocument(app, new DocumentBuilder().build());
    const paths = Object.keys(doc.paths).filter((p) => p.includes('/stock/conversion/'));
    dump.docsPaths = paths;
    expect(paths.sort()).toEqual(
      ['cancel', 'get', 'post', 'save', 'validate'].map((r) => `/api/v1/stock/conversion/${r}`).sort(),
    );
  });

  it('validates picture 4: the costs, the loss check, the expiry cap, the suggested empty bag', async () => {
    const res = await post('/stock/conversion/validate', repackBody());
    dump.validateRepack = res.body;
    expect(res.status).toBe(200);
    const d = res.body.data;
    expect(d.header.title).toBe('REPACK');
    expect(d.problems).toEqual([]);
    expect(d.items.map((i: { costRate: number; value: number }) => [i.costRate, i.value])).toEqual([
      [41.28, 1238.4],
      [20.84, 625.2],
      [10.52, 294.56],
      [65.12, 3256],
    ]);
    expect(d.items[1].costRateWithGst).toBe(21.882);
    expect(d.items[0].expirySuggested).toBe('2027-05-23');
    expect(d.items[3].expirySuggested).toBe('2027-07-10');
    expect(d.items[3].expiryCapFrom).toMatchObject({ batchNo: 'TDB1102', expiryDate: '2027-07-10' });
    const [sugar, toor] = d.inputs;
    expect(sugar).toMatchObject({ fromGodownId: WAREHOUSE, fromRule: 'OWN_ROW', needed: 52, actualUsed: 52.4, lossQty: 0.4, lossPct: 0.77, allowedQty: 0.52, check: 'WITHIN', value: 2116.96, scrapValue: 12, intoItems: 2104.96, perUnitMade: 40.48 });
    expect(toor).toMatchObject({ fromGodownId: MAIN, needed: 25, sameMaterialScrap: 0.6, lossQty: 0.4, lossPct: 1.6, allowedQty: 0.5, value: 3250, scrapValue: 24, intoItems: 3226, perUnitMade: 129.04 });
    expect(d.scrap).toHaveLength(2);
    expect(d.scrap[1]).toMatchObject({ itemId: made.gunny, fromInputItemId: made.sugar, qty: 1, rate: 12, value: 12, suggested: true, intoGodownId: WAREHOUSE });
    expect(d.totals).toMatchObject({ madeValue: 5414.16, inputValue: 5366.96, packingValue: 83.2, scrapValue: 36, writtenOffValue: 0 });
  });

  it('refuses without the right (SCV_RIGHT_VIEW)', async () => {
    const res = await post('/stock/conversion/validate', repackBody(), 'prathap');
    dump.rightView = res.body;
    expect(res.status).toBe(403);
    expect(codes(res.body)).toEqual(['SCV_RIGHT_VIEW']);
    expect(res.body.errors[0].user?.title).toBe('Not allowed');
  });

  it('saves a draft (number per device, batch = the entry\'s number) and reads it back', async () => {
    const res = await post('/stock/conversion/save', repackBody());
    dump.saveRepack = res.body;
    expect(res.status).toBe(201);
    const d = res.body.data;
    repackId = d.header.scvId;
    expect(d.header.status).toBe('DRAFT');
    expect(d.header.refno).toMatch(/^SCV\/2026-2027\/D9\/\d{5}$/);
    expect(d.items[0].batchNo).toBe(`D9-${d.header.refno.slice(-5)}`);
    expect(d.scrap.map((s: { suggested: boolean }) => s.suggested)).toEqual([false, true]);
    const g = await get('/stock/conversion/get', { companyId: ACME, branchId: CBE, accYear: YEAR, scvId: repackId });
    dump.getDraft = g.body;
    expect(g.status).toBe(200);
    expect(g.body.data.totals.packingValue).toBe(83.2);
    const step = await prisma.$queryRaw<Array<{ ev: string }>>`
      SELECT tsl_event AS ev FROM public.txn_status_log WHERE tsl_src_doc_type = 'STOCK_CONVERSION' AND tsl_src_doc_id = ${repackId}::uuid ORDER BY tsl_seq_no`;
    expect(step.map((s) => s.ev)).toEqual(['CREATED']);
  });

  it('posts: REPACK_OUT / REPACK_IN to the paisa, lots, Q4 RET 24.50, SCV voucher DR Inventory / CR Packing Charges 83.20', async () => {
    const res = await post('/stock/conversion/post', { scvId: repackId, accYear: YEAR, companyId: ACME, branchId: CBE });
    dump.postRepack = res.body;
    expect(res.status).toBe(200);
    posted.push(repackId);
    const d = res.body.data;
    expect(d.header.status).toBe('POSTED');
    expect(d.totals).toMatchObject({ madeValue: 5414.16, inputValue: 5366.96, packingValue: 83.2, scrapValue: 36, writtenOffValue: 0 });
    expect(d.items.every((i: { lotId: string | null }) => !!i.lotId)).toBe(true);
    expect(d.items[3].expiryDate).toBe('2027-07-10');
    const ledger = await prisma.$queryRaw<Array<{ t: string; v: string }>>`
      SELECT sml_txn_type AS t, SUM(sml_cost_value_wot)::text AS v FROM stock.stock_ledger
       WHERE sml_src_doc_id IN (${d.header.outSvhId}::uuid, ${d.header.inSvhId}::uuid) AND NOT sml_is_reversal GROUP BY 1 ORDER BY 1`;
    expect(ledger).toEqual([
      { t: 'REPACK_IN', v: '5450.16' },
      { t: 'REPACK_OUT', v: '5366.96' },
    ]);
    expect(d.header.accountsVoucherId).toBeTruthy();
    const legs = await sumLegs(d.header.accountsVoucherId);
    dump.repackLegs = legs;
    expect(legs).toEqual([
      { role: 'INVENTORY', dr_cr: 'DR', amount: '83.20' },
      { role: 'PACKING_CHARGES', dr_cr: 'CR', amount: '83.20' },
    ]);
    const [price] = await prisma.$queryRaw<Array<{ b: string; src: string }>>`
      SELECT p.ipm_sales_price_b::text AS b,
             (SELECT l.ipcl_source FROM inventory.item_price_change_log l WHERE l.ipcl_row_id = p.ipm_id ORDER BY l.ipcl_changed_on DESC LIMIT 1) AS src
        FROM inventory.item_price_master p
       WHERE p.ipm_item_id = ${made.sugar500}::uuid AND p.ipm_branch_id = ${CBE}::uuid AND NOT p.ipm_is_deleted
         AND CURRENT_DATE BETWEEN p.ipm_effective_from AND p.ipm_effective_to`;
    expect(price).toMatchObject({ src: 'STOCK_CONVERSION' });
    expect(Number(price.b)).toBe(24.5);
    const revs = await prisma.$queryRaw<Array<{ n: bigint }>>`
      SELECT count(*) AS n FROM audit.audit_log WHERE log_pk = ${repackId} AND log_rev_no IS NOT NULL`;
    expect(Number(revs[0].n)).toBe(2);
  });

  it('refuses to save or post it again (SCV_NOT_DRAFT)', async () => {
    const res = await post('/stock/conversion/post', { scvId: repackId, accYear: YEAR, companyId: ACME, branchId: CBE });
    dump.notDraft = res.body;
    expect(res.status).toBe(409);
    expect(codes(res.body)).toEqual(['SCV_NOT_DRAFT']);
  });

  it('a loss above the allowed %: 409 SCV_LOSS_ABOVE_ALLOWED, then Post anyway writes it off', async () => {
    const body = {
      header: header(),
      items: [{ lineNo: 1, itemId: made.sugar500, qty: 30 }],
      inputs: [{ inputItemId: made.sugar, actualUsed: 16 }],
      scrap: [{ lineNo: 1, itemId: made.gunny, fromInputItemId: made.sugar, qty: 0 }],
    };
    const v = await post('/stock/conversion/validate', body);
    dump.validateAboveLoss = v.body;
    expect(v.body.data.problems.map((p: { code: string }) => p.code)).toEqual(['SCV_LOSS_ABOVE_ALLOWED']);
    expect(v.body.data.problems[0]).toMatchObject({ status: 409, confirmable: true });
    const saved = await post('/stock/conversion/save', body);
    expect(saved.status).toBe(201);
    const id = saved.body.data.header.scvId;
    const refused = await post('/stock/conversion/post', { scvId: id, accYear: YEAR, companyId: ACME, branchId: CBE });
    dump.lossAboveAllowed = refused.body;
    expect(refused.status).toBe(409);
    expect(codes(refused.body)).toEqual(['SCV_LOSS_ABOVE_ALLOWED']);
    const ok = await post('/stock/conversion/post', { scvId: id, accYear: YEAR, companyId: ACME, branchId: CBE, confirmAboveLoss: true });
    dump.postAboveLoss = ok.body;
    expect(ok.status).toBe(200);
    posted.push(id);
    // 16 − 15 = 1.000 lost, 0.150 allowed: 0.850 × 40.40 = 34.34 written off
    expect(ok.body.data.totals).toMatchObject({ writtenOffValue: 34.34, packingValue: 18 });
    const legs = await sumLegs(ok.body.data.header.accountsVoucherId);
    expect(legs).toEqual([
      { role: 'PACKING_LOSS', dr_cr: 'DR', amount: '34.34' },
      { role: 'INVENTORY', dr_cr: 'CR', amount: '16.34' },
      { role: 'PACKING_CHARGES', dr_cr: 'CR', amount: '18.00' },
    ]);
    const cancel = await post('/stock/conversion/cancel', { scvId: id, accYear: YEAR, companyId: ACME, branchId: CBE, reason: 'e2e: loss case done' });
    dump.cancelAboveLoss = cancel.body;
    expect(cancel.status).toBe(200);
    expect(cancel.body.data.header.status).toBe('CANCELLED');
    posted.splice(posted.indexOf(id), 1);
  });

  let hamperId = '';
  let hamperLot = '';

  it('a hamper with an "or" pick: the chocolate is short (BLOCK) → SCV_INPUT_SHORT, can make 25', async () => {
    const body = (qty: number) => ({
      header: header({ remarks: 'Diwali hampers' }),
      items: [{ lineNo: 1, itemId: made.hamper, qty, choices: [{ recipeLineNo: 2, inputItemId: made.kajuB }] }],
    });
    const v = await post('/stock/conversion/validate', body(30));
    dump.validateHamperShort = v.body;
    const d = v.body.data;
    expect(d.header.title).toBe('MAKE');
    expect(d.items[0].choices[0]).toMatchObject({ recipeLineNo: 2, inputItemId: made.kajuB });
    expect(d.checks.short).toEqual([{ inputItemId: made.choc, shortBy: 5, canMake: 25, lineNo: 1, allowsNegative: false }]);
    expect(d.problems.map((p: { code: string }) => p.code)).toEqual(['SCV_INPUT_SHORT']);
    const saved = await post('/stock/conversion/save', { ...body(30), header: { ...body(30).header, post: true } });
    dump.inputShort = saved.body;
    expect(saved.status).toBe(422);
    expect(codes(saved.body)).toEqual(['SCV_INPUT_SHORT']);
    expect(saved.body.errors[0].params).toMatchObject({ canMake: '25' });
    const ok = await post('/stock/conversion/save', { ...body(25), header: { ...body(25).header, post: true } });
    dump.postHamper = ok.body;
    expect(ok.status).toBe(201);
    hamperId = ok.body.data.header.scvId;
    posted.push(hamperId);
    const line = ok.body.data.items[0];
    // 41.28 (the 1 kg pack) + 190.00 (Brand B) + 80.00 + packing 25.00 = 336.28
    expect([line.costRate, line.value]).toEqual([336.28, 8407]);
    expect(line.expiryDate).toBe('2026-11-25');
    hamperLot = line.lotId;
    const legs = await sumLegs(ok.body.data.header.accountsVoucherId);
    expect(legs).toEqual([
      { role: 'INVENTORY', dr_cr: 'DR', amount: '625.00' },
      { role: 'PACKING_CHARGES', dr_cr: 'CR', amount: '625.00' },
    ]);
  });

  it('breaks 12 hampers: EXPIRED bucket, a crushed box as scrap, 370.00 written off', async () => {
    const body = (back: Array<Record<string, unknown>>) => ({
      header: header({ mode: 'BREAK', docDate: '2026-11-28', fromGodownId: MAIN, remarks: 'unsold after Diwali' }),
      items: [{ lineNo: 1, itemId: made.hamper, qty: 12, lotId: hamperLot }],
      back,
      scrap: [{ lineNo: 1, itemId: made.chocDamaged, fromInputItemId: made.choc, qty: 1 }],
    });
    const v = await post('/stock/conversion/validate', body([]));
    dump.validateBreak = v.body;
    const d = v.body.data;
    expect(d.header.title).toBe('BREAK');
    expect(d.items[0].srcConversion.scvId).toBe(hamperId);
    const chocRow = d.inputs.find((r: { inputItemId: string }) => r.inputItemId === made.choc);
    const kajuRow = d.inputs.find((r: { inputItemId: string }) => r.inputItemId === made.kajuB);
    expect(kajuRow).toMatchObject({ backDefault: 12, back: 12, bucket: 'EXPIRED', costRate: 190 });
    const tooMany = await post('/stock/conversion/validate', body([{ inputItemId: made.choc, lotId: chocRow.lots[0].lotId, back: 13 }]));
    dump.breakBackAbove = tooMany.body;
    expect(tooMany.body.data.problems.map((p: { code: string }) => p.code)).toEqual(['SCV_BREAK_BACK_ABOVE']);
    const ok = await post('/stock/conversion/save', {
      ...body([{ inputItemId: made.choc, lotId: chocRow.lots[0].lotId, back: 11 }]),
      header: { ...body([]).header, post: true },
    });
    dump.postBreak = ok.body;
    expect(ok.status).toBe(201);
    posted.push(ok.body.data.header.scvId);
    expect(ok.body.data.totals).toMatchObject({ outValue: 4035.36, backValue: 3655.36, scrapValue: 10, writtenOffValue: 370 });
    const legs = await sumLegs(ok.body.data.header.accountsVoucherId);
    expect(legs).toEqual([
      { role: 'PACKING_LOSS', dr_cr: 'DR', amount: '370.00' },
      { role: 'INVENTORY', dr_cr: 'CR', amount: '370.00' },
    ]);
    const [bucket] = await prisma.$queryRaw<Array<{ b: string }>>`
      SELECT sml_bucket AS b FROM stock.stock_ledger
       WHERE sml_src_doc_id = ${ok.body.data.header.inSvhId}::uuid AND sml_item_id = ${made.kajuB}::uuid AND NOT sml_is_reversal`;
    expect(bucket.b).toBe('EXPIRED');
  });

  it('answers each refusal of §10.4 with its code and words', async () => {
    const out: Record<string, unknown> = {};
    const v = async (name: string, body: Record<string, unknown>) => {
      const res = await post('/stock/conversion/validate', body);
      out[name] = res.body.data?.problems ?? res.body;
      return (res.body.data?.problems ?? []).map((p: { code: string }) => p.code);
    };
    expect(await v('noLines', { header: header(), items: [{ lineNo: 1, itemId: made.sugar1kg, qty: 0 }] })).toEqual(['SCV_NO_LINES']);
    expect(await v('itemTwice', { header: header(), items: [{ lineNo: 1, itemId: made.sugar1kg, qty: 1 }, { lineNo: 2, itemId: made.sugar1kg, qty: 2 }] })).toEqual(['SCV_ITEM_TWICE']);
    expect(await v('noRecipe', { header: header(), items: [{ lineNo: 1, itemId: made.sugar, qty: 1 }] })).toEqual(['SCV_ITEM_NO_RECIPE']);
    expect(await v('noStock', { header: header(), items: [{ lineNo: 1, itemId: made.pooja, qty: 1 }] })).toEqual(['SCV_ITEM_NO_STOCK']);
    expect(await v('isInput', { header: header(), items: [{ lineNo: 1, itemId: made.sugar1kg, qty: 1 }, { lineNo: 2, itemId: made.hamper, qty: 1 }] })).toContain('SCV_ITEM_IS_INPUT');
    expect(await v('choice', { header: header(), items: [{ lineNo: 1, itemId: made.hamper, qty: 1, choices: [{ recipeLineNo: 2, inputItemId: made.choc }] }] })).toEqual(['SCV_CHOICE_NOT_LISTED']);
    expect(await v('expiryAfter', { header: header(), items: [{ lineNo: 1, itemId: made.toor500, qty: 2, expiryDate: '2027-12-31' }] })).toEqual(['SCV_EXPIRY_AFTER_INPUT']);
    expect(await v('expiryBefore', { header: header(), items: [{ lineNo: 1, itemId: made.toor500, qty: 2, expiryDate: '2026-11-01' }] })).toEqual(['SCV_EXPIRY_BEFORE_PACKED']);
    expect(await v('scrapNotScrap', { header: header(), items: [{ lineNo: 1, itemId: made.sugar500, qty: 2 }], scrap: [{ lineNo: 1, itemId: made.sugar, qty: 1 }] })).toEqual(['SCV_SCRAP_NOT_SCRAP_ITEM']);
    expect(await v('scrapFrom', { header: header(), items: [{ lineNo: 1, itemId: made.sugar500, qty: 2 }], scrap: [{ lineNo: 1, itemId: made.dalBroken, fromInputItemId: made.toor, qty: 1 }] })).toEqual(['SCV_SCRAP_FROM_INVALID']);
    expect(await v('scrapFromMissing', { header: header(), items: [{ lineNo: 1, itemId: made.sugar500, qty: 2 }, { lineNo: 2, itemId: made.toor500, qty: 2 }], scrap: [{ lineNo: 1, itemId: made.dalBroken, qty: 0.1 }] })).toEqual(['SCV_SCRAP_FROM_INVALID']);
    expect(await v('aboveMrp', { header: header(), items: [{ lineNo: 1, itemId: made.sugar500, qty: 2, newPrice: 30 }] })).toEqual(['SCV_PRICE_ABOVE_MRP']);
    expect(await v('godown', { header: header({ toGodownId: HO_GODOWN }), items: [{ lineNo: 1, itemId: made.hamper, qty: 1 }] })).toContain('SCV_GODOWN_NOT_IN_BRANCH');
    // txn date rule (menu 43, 15-12): the guard's TXN_DATE_OUTSIDE_YEAR (+ after today) replaced SCV_DATE_OUTSIDE_YEAR
    expect(await v('date', { header: header({ docDate: '2027-04-05' }), items: [{ lineNo: 1, itemId: made.sugar500, qty: 2 }] })).toEqual(['TXN_DATE_OUTSIDE_YEAR', 'TXN_DATE_FUTURE']);
    expect(await v('actualBelow', { header: header(), items: [{ lineNo: 1, itemId: made.sugar500, qty: 30 }], inputs: [{ inputItemId: made.sugar, actualUsed: 14 }] })).toEqual(['SCV_ACTUAL_BELOW_NEEDED']);
    expect(await v('breakLot', { header: header({ mode: 'BREAK', fromGodownId: MAIN }), items: [{ lineNo: 1, itemId: made.hamper, qty: 1 }] })).toEqual(['SCV_BREAK_LOT_REQUIRED']);
    const [kajuLot] = await prisma.$queryRaw<Array<{ id: string }>>`SELECT slt_id AS id FROM stock.stock_lot WHERE slt_item_id = ${made.kajuA}::uuid LIMIT 1`;
    expect(await v('notMadeHere', { header: header({ mode: 'BREAK', fromGodownId: MAIN }), items: [{ lineNo: 1, itemId: made.kajuA, qty: 1, lotId: kajuLot.id }] })).toEqual(['SCV_BREAK_NOT_MADE_HERE']);
    expect(await v('aboveStock', { header: header({ mode: 'BREAK', fromGodownId: MAIN }), items: [{ lineNo: 1, itemId: made.hamper, qty: 1000, lotId: hamperLot }] })).toEqual(['SCV_BREAK_ABOVE_STOCK']);
    dump.refusals = out;
    // the words come with each problem
    expect((out.noRecipe as Array<{ user: { title: string } }>)[0].user.title).toBe('No recipe');

    // save-level refusals
    const draft = await post('/stock/conversion/save', { header: header(), items: [{ lineNo: 1, itemId: made.sugar1kg, qty: 1 }] });
    expect(draft.status).toBe(201);
    const id = draft.body.data.header.scvId;
    const mode = await post('/stock/conversion/save', { header: header({ scvId: id, mode: 'BREAK', fromGodownId: MAIN }), items: [{ lineNo: 1, itemId: made.hamper, qty: 1, lotId: hamperLot }] });
    dump.modeLocked = mode.body;
    expect(codes(mode.body)).toEqual(['SCV_MODE_LOCKED']);
    const missing = await get('/stock/conversion/get', { companyId: ACME, branchId: CBE, accYear: YEAR, scvId: '01a2129c-0000-7000-8000-000000000000' });
    dump.notFound = missing.body;
    expect(missing.status).toBe(404);
    expect(codes(missing.body)).toEqual(['SCV_NOT_FOUND']);
    const noReason = await post('/stock/conversion/cancel', { scvId: id, accYear: YEAR, companyId: ACME, branchId: CBE, reason: '' });
    dump.cancelReason = noReason.body;
    expect(codes(noReason.body)).toEqual(['SCV_CANCEL_REASON_REQUIRED']);
    const dropped = await post('/stock/conversion/cancel', { scvId: id, accYear: YEAR, companyId: ACME, branchId: CBE, reason: 'e2e: a draft dropped' });
    dump.cancelDraft = dropped.body;
    expect(dropped.body.data.header.status).toBe('CANCELLED');
    // the 1 kg packs went into the hampers: the Repack cannot be cancelled now
    const used = await post('/stock/conversion/cancel', { scvId: repackId, accYear: YEAR, companyId: ACME, branchId: CBE, reason: 'e2e: too early' });
    dump.cancelOutputUsed = used.body;
    expect(used.status).toBe(409);
    expect(codes(used.body)).toContain('SCV_CANCEL_OUTPUT_USED');
  });

  it('lists in grid 225, walks /txn/adjacent, fills grids 227 / 228, and prints', async () => {
    const run = (gridId: number, param: Record<string, string>) =>
      get('/configured-grid-sql/run', { grid_id: String(gridId), page: '1', limit: '20', grid_param: JSON.stringify(param) });
    const g225 = await run(225, { icompany_id: ACME, ibranch_id: CBE, iacc_year: YEAR, ifrom_date: DAY, ito_date: '2026-11-28', istatus: '', imode: '' });
    dump.grid225 = g225.body;
    expect(g225.status).toBe(200);
    const g227 = await run(227, { icompany_id: ACME, iinput_item_id: made.sugar });
    dump.grid227 = g227.body;
    const g228 = await run(228, { icompany_id: ACME, ibranch_id: CBE, igodown_id: MAIN });
    dump.grid228 = g228.body;
    const adj = await get('/txn/adjacent', { docType: 'STOCK_CONVERSION', companyId: ACME, branchId: CBE, accYear: YEAR, docId: hamperId, direction: 'prev' });
    dump.adjacentPrev = adj.body;
    expect(adj.status).toBe(200);
    // the print provider: the five datasets of the Repack
    const registry = app.get(PrintDataProviderRegistry);
    const ctx = { companyId: ACME, branchId: CBE, accYear: YEAR, docId: repackId, userId: VKPOS, deviceId: D9 };
    const print: Record<string, unknown> = {};
    for (const code of ['stock.conversion.header', 'stock.conversion.items', 'stock.conversion.inputs', 'stock.conversion.scrap', 'stock.conversion.cost']) {
      print[code] = await registry.get(code)!.resolve({ context: ctx, params: {}, lang: 'en', rowLimit: 500 });
    }
    dump.print = print;
    expect((print['stock.conversion.header'] as { title: string }).title).toBe('Repack');
    dump.providers = registry.describe().filter((p) => p.code.startsWith('stock.conversion'));
  });

  it('cancels the Break, the hampers and the Repack: stock back, accounts reversed, the RET put back', async () => {
    const results: Record<string, unknown> = {};
    for (const id of [...posted].reverse()) {
      const res = await post('/stock/conversion/cancel', { scvId: id, accYear: YEAR, companyId: ACME, branchId: CBE, reason: 'e2e: done' });
      results[id] = res.body;
      expect(res.status).toBe(200);
      expect(res.body.data.header.status).toBe('CANCELLED');
    }
    dump.cancels = results;
    const repack = results[repackId] as { data: { notes: Array<{ code: string }> } };
    expect(repack.data.notes.map((n) => n.code)).toEqual(['PUR_PRICE_RESTORED']);
    posted.splice(0, posted.length);
    const [price] = await prisma.$queryRaw<Array<{ b: string }>>`
      SELECT p.ipm_sales_price_b::text AS b FROM inventory.item_price_master p
       WHERE p.ipm_item_id = ${made.sugar500}::uuid AND p.ipm_branch_id = ${CBE}::uuid AND NOT p.ipm_is_deleted
         AND CURRENT_DATE BETWEEN p.ipm_effective_from AND p.ipm_effective_to`;
    expect(Number(price.b)).toBe(24);
    const [net] = await prisma.$queryRaw<Array<{ q: string }>>`
      SELECT COALESCE(SUM(sbl_on_hand_qty), 0)::text AS q FROM stock.stock_balance WHERE sbl_item_id = ${made.sugar}::uuid AND NOT sbl_is_deleted`;
    expect(Number(net.q)).toBe(132.4);
  });
});
