import { INestApplication } from '@nestjs/common';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import * as request from 'supertest';

import { as, bootIdentityApp, IDENTITIES } from './helpers/identity-app';
import { prisma } from './helpers/payment-e2e';

/**
 * Kit phase 1 B2 — Make stickers (sticker S-P3, plan §14.2) over HTTP, in process, on the live dev
 * data, as VKPOS on Acme Foods / Coimbatore: the Makes from counter D9 (as B1 posts them), the
 * sticker jobs from the VKPOS1 desktop counter D8 (as S-P2 prints them).
 *
 * It makes, through the API, its own ZT data (ZT-KB2-<run>): a bulk SUGAR (KG), three packs of it —
 * 500 g (ticked Sticker, VEG, a label note, 180 days, shelf 40 / 120), 250 g (ticked, 60 days:
 * DD/MM/YY dates; base Packet, Def unit BOX × 10), 1 kg (NOT ticked, 180 days, shelf 2 / 10) —
 * a hamper BOX of a 500 g + a 250 g pack, and a bulk RAVA with no stock and its 500 g pack (shelf
 * 10 / 20); an opening of 60 kg sugar, then:
 *   M1  a POSTED Make: 30 × 500 g (Stickers 30, use by typed 27 days out: an input-lot cap),
 *       20 × 250 g (Stickers 5), 4 × 1 kg (Stickers 4 on an unticked item);
 *   M2  a POSTED Make of 2 hampers (Stickers 2);
 *   M3  a DRAFT Make (STICKER_DOC_NOT_POSTED); K1 a DRAFT Break of a hamper (rule=BREAK).
 * The sticker routes read them; jobs print on SAMPLE-PACK-75X50 and on the run's own design
 * ZT-KB2-PACK-100X60 (published PACK_LABEL of Acme: no FSSAI no, a 2 pt net qty — both pack
 * warnings, shown on the previews only). Review fix batch 2026-12-09: a Make's label unit is the
 * line's own unit (SHOULD-FIX 2), an unticked line's Stickers count (3), the shorter shelf life
 * picks the date format (4), exactly 1 kg prints per kg (5), no pack warnings on a job (7), and
 * grid 226's values (suggested, short, PART / NONE, the input filter).
 * At the end every document it made is CANCELLED (M3, K1, M2, M1, then the opening)
 * and the items are emptied and deleted; the design stays for the next run. Sticker jobs are
 * append-only and stay; each is marked PRINTED or FAILED, none is left SENT.
 * KB2_KEYS_OUT=<dir> writes each answer there for the keys file.
 *
 *     npm run test:e2e -- kit-p1-b2-make-stickers-http
 */

jest.setTimeout(600_000);

const ACME = '019c8ea6-19e9-78a8-b15f-749e1cde7292';
const CBE = '019c8ea7-b0f5-72d5-96a5-1abfc80cc8ab';
const VKPOS = '019e441b-6e48-7918-b246-b857ffb35db1';
const D8 = '019f27d5-9175-7064-8360-6fc07dedab17';
const D9 = '01a12f63-5117-7a52-9e10-b5979d464059';
const GROUP = '019c6f6d-46ea-7a23-ba01-eb69a549e3a8';
const GST5 = '01a090cd-4a59-7160-9ed7-0fdb34b747a2';
const KG = '019c702e-bc3a-7aea-bac5-83e9e9557207';
const PACKET = '019e8384-0609-7db4-a198-0b3b9e1756b5';
const BOX = '019e8384-060c-7163-8e9f-17e3d4c78a0b';
const WAREHOUSE = '01a1f3f7-641c-7595-bd7d-b84f9cbe7aba';
const MAIN = '01a1f3f8-7986-7b59-b53f-7eda48db35f9';
const SAMPLE_PACK = '01a212ef-0ace-75b3-a633-82c9c637f997';
const YEAR = '2026-2027';
const PRINTER = 'ZT-KB2-PRN';
const DESIGN_CODE = 'ZT-KB2-PACK-100X60';

const USERS = {
  ...IDENTITIES,
  vkpos: { sub: VKPOS, user_name: 'VKPOS', user_type: 'SUPER ADMIN' },
};
const V8 = as('vkpos', D8);
const V9 = as('vkpos', D9);
const RUN = Date.now().toString(36).toUpperCase().slice(-5);
const today = new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
/** 'YYYY-MM-DD' n days after today (IST). */
const dayPlus = (days: number) =>
  new Date(Date.parse(`${today}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
const ddmmyy = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}/${day.slice(2, 4)}`;
const mmmyyyy = (day: string) =>
  `${new Date(`${day}T00:00:00Z`).toLocaleString('en-US', { month: 'short', timeZone: 'UTC' }).toUpperCase()} ${day.slice(0, 4)}`;
/** SHOULD-FIX 4: the 500 g line's use by, typed 27 days out (as a capped input lot would make it). */
const USE_BY_500 = dayPlus(27);
/** This run's EAN-13s: 29 + 8 digits of the clock + 2 of the item. */
const EAN_STEM = `29${String(Date.now()).slice(-8)}`;
function ean13(twelve: string): string {
  const sum = twelve
    .split('')
    .reduce((total, digit, index) => total + Number(digit) * (index % 2 ? 3 : 1), 0);
  return twelve + ((10 - (sum % 10)) % 10);
}
const eanRow = (unit: string, no: number) => ({
  ean_codes: [
    {
      ean_sl_no: 1,
      ean_unit_id: unit,
      ean_code: ean13(`${EAN_STEM}${String(no).padStart(2, '0')}`),
      ean_is_default: true,
      ean_is_active: true,
    },
  ],
});

let app: INestApplication;
const made: Record<string, string> = {};
const units: Record<string, string> = {};
/** The 250 g pack's Def unit (BOX × 10), not its base Packet. */
let sugar250Def = '';
const openings: string[] = [];
const conversions: string[] = []; // cancelled last-first
const jobs: string[] = [];
let design = '';
let designVersion = '';

function keep(name: string, value: unknown): void {
  const dir = process.env.KB2_KEYS_OUT;
  if (!dir) return;
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, `${name}.json`), `${JSON.stringify(value, null, 2)}\n`);
}

const http = () => request(app.getHttpServer());
const post = (path: string, body: unknown, auth = V8) =>
  http()
    .post(`/api/v1${path}`)
    .set('Authorization', auth)
    .send(body as object);
const get = (path: string, query: Record<string, unknown>, auth = V8) =>
  http().get(`/api/v1${path}`).query(query).set('Authorization', auth);
const dataOf = <T = Record<string, any>>(res: request.Response): T =>
  (res.body as { data: T }).data;
const codeOf = (res: request.Response) =>
  `${res.status}:${((res.body as { errors?: Array<{ code?: string; rule?: string }> }).errors ?? [])
    .map((e) => (e.rule ? `${e.code}/${e.rule}` : e.code))
    .join(',')}`;
const binary = (res: request.Response, done: (err: Error | null, body: Buffer) => void) => {
  const chunks: Buffer[] = [];
  res.on('data', (chunk: Buffer) => chunks.push(chunk));
  res.on('end', () => done(null, Buffer.concat(chunks)));
};
const pdfPost = (path: string, body: unknown, auth = V8) =>
  http()
    .post(`/api/v1${path}`)
    .set('Authorization', auth)
    .buffer(true)
    .parse(binary)
    .send(body as object);
function pdfText(res: request.Response): string {
  const dir = mkdtempSync(join(tmpdir(), 'zt-kb2-'));
  try {
    const file = join(dir, 'job.pdf');
    writeFileSync(file, res.body as Buffer);
    return execFileSync('pdftotext', ['-layout', file, '-'], { encoding: 'utf8' });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
/** The PDF answer's print headers, X-Print-Warning-Texts decoded. */
function headersOf(res: request.Response): Record<string, unknown> {
  const texts = res.headers['x-print-warning-texts'] as string | undefined;
  return {
    status: res.status,
    contentType: res.headers['content-type'],
    'x-sticker-job-no': res.headers['x-sticker-job-no'],
    'x-print-warnings': res.headers['x-print-warnings'],
    'x-print-warning-texts (base64)': texts,
    'x-print-warning-texts (decoded)': texts
      ? JSON.parse(Buffer.from(texts, 'base64').toString('utf8'))
      : null,
  };
}

// ─── Fixtures ───────────────────────────────────────────────────────────────

const unitRow = (unit: string) => ({
  iuc_unit_id: unit,
  iuc_to_base_factor: 1,
  iuc_unit_factor: 1,
  iuc_unit_slno: 1,
  iuc_is_base_unit: true,
  iuc_is_default_unit: true,
});
const priceRow = (unit: string, costWot: number, ret: number, mrp?: number) => ({
  ipm_company_id: ACME,
  ipm_branch_id: CBE,
  ipm_uc_unit_id: unit,
  ipm_cost_wot: costWot,
  ipm_cost_price: Math.round(costWot * 105) / 100,
  ipm_sales_price_b: ret,
  ...(mrp ? { ipm_max_price: mrp } : {}),
  ipm_profit_type: 'By User',
});
async function saveItem(key: string, body: Record<string, unknown>): Promise<void> {
  const res = await post('/items/create', {
    item_company_id: ACME,
    item_group_id: GROUP,
    item_default_tax_id: GST5,
    ...body,
  });
  if (res.status !== 201) throw new Error(`${key}: ${res.status} ${JSON.stringify(res.body)}`);
  made[key] = res.body.data.item.item_id;
  const [row] = await prisma.$queryRaw<Array<{ id: string }>>`
    SELECT iuc_id AS id FROM inventory.item_unit_conversion
     WHERE iuc_item_id = ${made[key]}::uuid AND iuc_is_base_unit AND NOT iuc_is_deleted LIMIT 1`;
  units[key] = row.id;
}

async function ensureDesign(): Promise<void> {
  const existing = await prisma.printTemplate.findFirst({
    where: { ptlCode: DESIGN_CODE, ptlCompanyId: ACME, ptlIsDeleted: false },
  });
  if (existing?.ptlPublishedRevId) {
    design = existing.ptlId;
    designVersion = existing.ptlPublishedRevId;
    return;
  }
  const purpose = await prisma.printPurpose.findFirstOrThrow({
    where: { ppoCode: 'PACK_LABEL', ppoCompanyId: null, ppoIsDeleted: false },
  });
  const field = (id: string, y: number, value: string, size = 6) => ({
    kind: 'FIELD',
    id,
    x: 2,
    y,
    w: 96,
    h: 5,
    value,
    font: { family: 'NotoSans', size, bold: false },
    align: 'left',
  });
  const res = await post('/print-templates/create', {
    ptlCompanyId: ACME,
    ptlPurposeId: purpose.ppoId,
    ptlCode: DESIGN_CODE,
    ptlName: `${DESIGN_CODE} (kit B2 pack fields proof: no FSSAI no, 2 pt net qty)`,
    versions: [
      {
        ptvStatus: 'PUBLISHED',
        ptvBody: JSON.stringify({
          schemaVersion: 1,
          layoutMode: 'GRAPHIC',
          meta: { name: DESIGN_CODE },
          bands: [
            {
              type: 'REPORT_HEADER',
              heightMm: 58,
              elements: [
                field('name', 1, 'ITEM {{ label.item_name }}'),
                field('net', 6, 'NET {{ label.net_qty }}', 2),
                field('mrp', 10, "MRP {{ label.mrp|fmt('0.00') }} UP {{ label.unit_price }}"),
                field('pk', 15, 'PK {{ label.packed_on_text }} UB {{ label.use_by_text }}'),
                field('iso', 20, 'ISO {{ label.packed_on }} / {{ label.use_by }}'),
                field('fm', 25, 'FM {{ label.food_mark }} NOTE {{ label.label_note }}'),
                field('b', 30, 'B {{ label.batch }} DOC {{ label.doc_no }}'),
                field('pkr', 35, 'PKR {{ label.packer_name }}, {{ label.packer_address }}'),
              ],
            },
          ],
        }),
        ptvEngine: 'JSON_BANDS',
        ptvPaperCode: 'LABEL',
        ptvLabelWidthMm: 100,
        ptvLabelHeightMm: 60,
        ptvLabelAcross: 1,
        ptvLabelDown: 1,
        ptvLabelGapXMm: 0,
        ptvLabelGapYMm: 0,
        ptvLabelRotate: 0,
        ptvLabelDpi: 203,
        datasets: [
          {
            ptdRole: 'MASTER',
            ptdDatasetNo: 0,
            ptdName: 'label',
            ptdSourceKind: 'PROVIDER',
            ptdProviderCode: 'stickers.label',
            ptdRowLimit: 1,
          },
        ],
      },
    ],
  });
  expect(codeOf(res)).toBe('201:');
  design = (res.body as { data: { ptlId: string } }).data.ptlId;
  const again = await prisma.printTemplate.findFirstOrThrow({ where: { ptlId: design } });
  designVersion = again.ptlPublishedRevId as string;
}

const scvHeader = (extra: Record<string, unknown> = {}) => ({
  accYear: YEAR,
  companyId: ACME,
  branchId: CBE,
  deviceId: D9,
  mode: 'MAKE',
  docDate: today,
  toGodownId: MAIN,
  ...extra,
});
const docRef = (docId: string, docType = 'STOCK_CONVERSION') => ({
  companyId: ACME,
  branchId: CBE,
  docType,
  docId,
  accYear: YEAR,
});
const fromDoc = (docId: string, extra: Record<string, unknown> = {}) =>
  get('/stickers/lines/from-doc', {
    ...docRef(docId),
    purposeCode: 'PACK_LABEL',
    priceLevel: 2,
    ...extra,
  });
const state = (docId: string) => get('/stickers/docs/state', docRef(docId));
async function mark(jobId: string, status: 'PRINTED' | 'FAILED'): Promise<void> {
  const res = await post('/stickers/jobs/status', {
    companyId: ACME,
    branchId: CBE,
    accYear: YEAR,
    jobId,
    status,
    ...(status === 'FAILED' ? { printerMessage: 'ZT-KB2 test' } : {}),
  });
  expect(codeOf(res)).toBe('200:');
}

interface DocLine {
  key: string;
  itemId: string;
  unitId: string;
  lotId: string;
  srcLineId: string;
  labels: number;
  needed: number;
  printed: number;
  left: number;
}

let m1 = '';
let m1Refno = '';
let m2 = '';
let m3 = '';
let k1 = '';
let hamperLot = '';
let m1Lines: DocLine[] = [];
let printedJob = { jobId: '', jobNo: '' };
let failedJob = { jobId: '', jobNo: '' };

beforeAll(async () => {
  app = await bootIdentityApp(() => ({ who: 'vkpos', device: D8 }), USERS);
  await ensureDesign();
  await saveItem('sugar', {
    item_name_en: `ZT-KB2-${RUN} SUGAR`,
    unit_conversions: [unitRow(KG)],
    prices: [priceRow(KG, 40, 46)],
    bulk_godowns: [{ ibg_branch_id: CBE, ibg_godown_id: WAREHOUSE }],
  });
  const pack = (
    key: string,
    name: string,
    qty: number,
    days: number,
    ret: number,
    mrp: number,
    extra: Record<string, unknown> = {},
  ) =>
    saveItem(key, {
      item_name_en: `ZT-KB2-${RUN} ${name}`,
      unit_conversions: [unitRow(PACKET)],
      ...eanRow(PACKET, Math.round(qty * 100) % 100 || Math.round(qty)),
      prices: [priceRow(PACKET, 0, ret, mrp)],
      item_is_pack_of_input: true,
      item_packing_charge: 0.5,
      item_expiry_days: days,
      item_barcode_sticker: true,
      item_food_type: 'VEG',
      recipe_inputs: [
        {
          iri_line_no: 1,
          iri_choice_no: 1,
          iri_input_item_id: made.sugar,
          iri_qty: qty,
          iri_loss_pct: 0,
        },
      ],
      ...extra,
    });
  const shelf = (min: number, max: number) => ({
    reorders: [{ ir_branch_id: CBE, ir_unit_id: PACKET, ir_min_level: min, ir_max_level: max }],
  });
  await pack('sugar500', 'Sugar 500 g Pkt', 0.5, 180, 24, 26, {
    item_label_note: 'Store in a cool, dry place',
    ...shelf(40, 120),
  });
  // SHOULD-FIX 2: base Packet, Def unit BOX × 10 — a Make labels each Packet, never the BOX.
  await pack('sugar250', 'Sugar 250 g Pkt', 0.25, 60, 12.5, 13.5, {
    unit_conversions: [
      { ...unitRow(PACKET), iuc_is_default_unit: false },
      {
        iuc_unit_id: BOX,
        iuc_to_base_factor: 10,
        iuc_unit_factor: 10,
        iuc_unit_slno: 2,
        iuc_is_base_unit: false,
        iuc_is_default_unit: true,
      },
    ],
  });
  const [box250] = await prisma.$queryRaw<Array<{ id: string }>>`
    SELECT iuc_id AS id FROM inventory.item_unit_conversion
     WHERE iuc_item_id = ${made.sugar250}::uuid AND iuc_is_default_unit AND NOT iuc_is_deleted LIMIT 1`;
  sugar250Def = box250.id;
  expect(sugar250Def).not.toBe(units.sugar250);
  // SHOULD-FIX 3 / 5: NOT ticked Sticker, exactly 1 kg (per kg, not per g).
  await pack('sugar1k', 'Sugar 1 kg Bag', 1, 180, 46, 48, {
    item_barcode_sticker: false,
    item_food_type: null,
    ...shelf(2, 10),
  });
  // Grid 226's NONE: an input with no stock at all.
  await saveItem('rava', {
    item_name_en: `ZT-KB2-${RUN} RAVA`,
    unit_conversions: [unitRow(KG)],
    prices: [priceRow(KG, 30, 36)],
  });
  await saveItem('rava500', {
    item_name_en: `ZT-KB2-${RUN} Rava 500 g Pkt`,
    unit_conversions: [unitRow(PACKET)],
    ...eanRow(PACKET, 77),
    prices: [priceRow(PACKET, 0, 19, 20)],
    item_is_pack_of_input: true,
    item_packing_charge: 0.5,
    item_expiry_days: 90,
    recipe_inputs: [
      { iri_line_no: 1, iri_choice_no: 1, iri_input_item_id: made.rava, iri_qty: 0.5, iri_loss_pct: 0 },
    ],
    ...shelf(10, 20),
  });
  await saveItem('hamper', {
    item_name_en: `ZT-KB2-${RUN} Sugar Combo`,
    unit_conversions: [unitRow(BOX)],
    ...eanRow(BOX, 99),
    prices: [priceRow(BOX, 0, 55, 60)],
    item_packing_charge: 2,
    item_expiry_days: 60,
    item_barcode_sticker: true,
    item_food_type: 'VEG',
    recipe_inputs: [
      {
        iri_line_no: 1,
        iri_choice_no: 1,
        iri_input_item_id: made.sugar500,
        iri_qty: 1,
        iri_loss_pct: 0,
      },
      {
        iri_line_no: 2,
        iri_choice_no: 1,
        iri_input_item_id: made.sugar250,
        iri_qty: 1,
        iri_loss_pct: 0,
      },
    ],
  });
  const res = await post(
    '/stock/opening/create',
    {
      header: {
        accYear: YEAR,
        companyId: ACME,
        branchId: CBE,
        deviceId: D9,
        docDate: '2026-11-01',
        toGodownId: WAREHOUSE,
        rateSource: 'MANUAL',
        post: true,
      },
      lines: [
        {
          lineNo: 1,
          itemId: made.sugar,
          uomId: units.sugar,
          baseUomId: units.sugar,
          toBaseFactor: 1,
          qty: 60,
          baseQty: 60,
          godownId: WAREHOUSE,
          costRate: 40,
        },
      ],
    },
    V9,
  );
  if (res.status !== 201) throw new Error(`opening: ${res.status} ${JSON.stringify(res.body)}`);
  openings.push(res.body.data.header.svhId);
}, 300_000);

afterAll(async () => {
  try {
    for (const id of [...conversions].reverse()) {
      const res = await post(
        '/stock/conversion/cancel',
        { scvId: id, accYear: YEAR, companyId: ACME, branchId: CBE, reason: 'ZT-KB2 e2e teardown' },
        V9,
      );
      // eslint-disable-next-line no-console
      console.log(`cancel SCV ${id}: ${codeOf(res)}`);
    }
    for (const id of openings) {
      const res = await post(
        '/stock/opening/cancel',
        { svhId: id, accYear: YEAR, companyId: ACME, branchId: CBE, reason: 'ZT-KB2 e2e teardown' },
        V9,
      );
      // eslint-disable-next-line no-console
      console.log(`cancel opening ${id}: ${codeOf(res)}`);
    }
    for (const key of ['hamper', 'rava500', 'rava', 'sugar1k', 'sugar250', 'sugar500', 'sugar']) {
      const id = made[key];
      if (!id) continue;
      const item = await prisma.itemMaster.findUnique({ where: { itemId: id } });
      await post('/items/create', {
        item_id: id,
        item_group_id: GROUP,
        item_name_en: item?.itemNameEn,
        item_is_pack_of_input: false,
        recipe_inputs: [],
        bulk_godowns: [],
        reorders: [],
      });
      await http().delete('/api/v1/items/delete').set('Authorization', V8).query({ item_id: id });
    }
    const sent = await prisma.$queryRaw<Array<{ n: number }>>`
      SELECT count(*)::int AS n FROM inventory.label_job
       WHERE lbj_refno = ANY(${jobs}::text[]) AND lbj_device_id = ${D8}::uuid AND lbj_status = 'SENT'`;
    // eslint-disable-next-line no-console
    console.log(
      `ZT data: ${JSON.stringify(made)}\nJobs made this run: ${JSON.stringify(jobs)}; left SENT: ${sent[0]?.n}`,
    );
  } finally {
    await app?.close();
    await prisma.$disconnect();
  }
}, 300_000);

describe('Swagger', () => {
  it('the sticker routes take STOCK_CONVERSION and answer rule', () => {
    const doc = SwaggerModule.createDocument(app, new DocumentBuilder().build()) as unknown as {
      paths: Record<string, unknown>;
      components: { schemas: Record<string, { properties: Record<string, { enum?: string[] }> }> };
    };
    const schemas = doc.components.schemas;
    const out = {
      paths: Object.keys(doc.paths).filter(
        (p) => p.startsWith('/api/v1/stickers/') || p === '/api/v1/print-render/preview',
      ),
      StickerDocStateDataDto: {
        docType: schemas.StickerDocStateDataDto.properties.docType,
        rule: schemas.StickerDocStateDataDto.properties.rule,
      },
      StickerDocHeadDto: {
        docType: schemas.StickerDocHeadDto.properties.docType,
        rule: schemas.StickerDocHeadDto.properties.rule,
      },
      StickerJobSourceDto: schemas.StickerJobSourceDto.properties.docType,
    };
    keep('swagger', out);
    expect(out.paths).toEqual(
      expect.arrayContaining([
        '/api/v1/stickers/lines/from-doc',
        '/api/v1/stickers/docs/state',
        '/api/v1/stickers/jobs/print',
        '/api/v1/print-render/preview',
      ]),
    );
    expect(schemas.StickerDocStateDataDto.properties.docType.enum).toContain('STOCK_CONVERSION');
    expect(schemas.StickerDocStateDataDto.properties.rule.enum).toEqual(['MAKE']);
  });
});

describe('the Makes', () => {
  it('M1: a posted Make of three packs (Stickers 30 / 5 / 4; the 1 kg bag not ticked)', async () => {
    const res = await post(
      '/stock/conversion/save',
      {
        header: scvHeader({ post: true, remarks: 'ZT-KB2 packs' }),
        items: [
          { lineNo: 1, itemId: made.sugar500, qty: 30, expiryDate: USE_BY_500 },
          { lineNo: 2, itemId: made.sugar250, qty: 20, stickers: 5 },
          { lineNo: 3, itemId: made.sugar1k, qty: 4, stickers: 4 },
        ],
        inputs: [{ inputItemId: made.sugar, actualUsed: 24 }],
      },
      V9,
    );
    keep('scv-post-m1', res.body);
    expect(codeOf(res)).toBe('201:');
    m1 = res.body.data.header.scvId;
    m1Refno = res.body.data.header.refno;
    conversions.push(m1);
    expect(res.body.data.header.status).toBe('POSTED');
    expect(res.body.data.items.map((i: { stickers: number }) => i.stickers)).toEqual([30, 5, 4]);
    expect(res.body.data.items[0].expiryDate).toBe(USE_BY_500);
    // the made lines are in the base row (scvi_uom_id), the 250 g's Packet, not its BOX
    const uoms = await prisma.$queryRaw<Array<{ uom: string }>>`
      SELECT scvi_uom_id::text AS uom FROM stock.stock_conversion_item
       WHERE scvi_conversion_id = ${m1}::uuid AND scvi_acc_year = ${YEAR}::char(9) AND NOT scvi_is_deleted
       ORDER BY scvi_line_no`;
    expect(uoms.map((row) => row.uom)).toEqual([units.sugar500, units.sugar250, units.sugar1k]);
  });

  it('M2: a posted Make of 2 hampers; M3 a draft Make; K1 a draft Break of a hamper', async () => {
    const hamper = await post(
      '/stock/conversion/save',
      {
        header: scvHeader({ post: true, remarks: 'ZT-KB2 hampers' }),
        items: [{ lineNo: 1, itemId: made.hamper, qty: 2 }],
      },
      V9,
    );
    keep('scv-post-m2', hamper.body);
    expect(codeOf(hamper)).toBe('201:');
    m2 = hamper.body.data.header.scvId;
    conversions.push(m2);
    hamperLot = hamper.body.data.items[0].lotId;
    const draft = await post(
      '/stock/conversion/save',
      {
        header: scvHeader({ remarks: 'ZT-KB2 draft' }),
        items: [{ lineNo: 1, itemId: made.sugar500, qty: 1 }],
        inputs: [{ inputItemId: made.sugar, actualUsed: 0.5 }],
      },
      V9,
    );
    expect(codeOf(draft)).toBe('201:');
    m3 = draft.body.data.header.scvId;
    conversions.push(m3);
    const breakDraft = await post(
      '/stock/conversion/save',
      {
        header: scvHeader({ mode: 'BREAK', fromGodownId: MAIN, remarks: 'ZT-KB2 break draft' }),
        items: [{ lineNo: 1, itemId: made.hamper, qty: 1, lotId: hamperLot }],
        back: [],
      },
      V9,
    );
    keep('scv-save-k1', breakDraft.body);
    expect(codeOf(breakDraft)).toBe('201:');
    k1 = breakDraft.body.data.header.scvId;
    conversions.push(k1);
  });
});

describe('GET /stickers/lines/from-doc and /stickers/docs/state of a Make', () => {
  it('from-doc: the made lines with Stickers > 0 and a lot, in their own unit; the unticked 1 kg counts; rule MAKE', async () => {
    const res = await fromDoc(m1);
    keep('from-doc-make', res.body);
    expect(codeOf(res)).toBe('200:');
    const data = dataOf(res);
    expect(data.doc).toMatchObject({
      docType: 'STOCK_CONVERSION',
      rule: 'MAKE',
      refno: m1Refno,
      status: 'POSTED',
      sourceKind: null,
      linesAll: 3,
      // SHOULD-FIX 3: the unticked 1 kg bag with Stickers 4 counts
      linesTicked: 3,
    });
    m1Lines = data.lines as DocLine[];
    expect(m1Lines.map((l) => [l.itemId, l.needed, l.printed, l.left, l.labels])).toEqual([
      [made.sugar500, 30, 0, 30, 30],
      [made.sugar250, 5, 0, 5, 5],
      [made.sugar1k, 4, 0, 4, 4],
    ]);
    // SHOULD-FIX 2: each line's own unit (the base row), the 250 g's Packet — not its Def BOX
    expect(m1Lines.map((l) => l.unitId)).toEqual([units.sugar500, units.sugar250, units.sugar1k]);
    expect(m1Lines[0].key).toBe(`D:${m1Lines[0].srcLineId}:${m1Lines[0].lotId}`);
    expect(data.skipped.notTicked).toEqual([]);
    const all = await fromDoc(m1, { stickerOnly: false });
    keep('from-doc-make-all', all.body);
    expect(dataOf(all).lines).toHaveLength(3);
  });

  it('docs/state before any job: NOT, rule MAKE', async () => {
    const res = await state(m1);
    keep('docs-state-make-before', res.body);
    expect(codeOf(res)).toBe('200:');
    expect(dataOf(res)).toMatchObject({
      docType: 'STOCK_CONVERSION',
      rule: 'MAKE',
      needed: 39,
      printed: 0,
      left: 39,
      state: 'NOT',
      linesAll: 3,
      linesTicked: 3,
    });
  });

  it('refusals: a Break (rule=BREAK), a draft Make (NOT_POSTED), a bad type', async () => {
    const out: Record<string, unknown> = {};
    const k = await fromDoc(k1);
    out.breakFromDoc = k.body;
    expect(codeOf(k)).toBe('422:STICKER_DOC_TYPE_INVALID/BREAK');
    const ks = await state(k1);
    out.breakState = ks.body;
    expect(codeOf(ks)).toBe('422:STICKER_DOC_TYPE_INVALID/BREAK');
    const d = await fromDoc(m3);
    out.draftFromDoc = d.body;
    expect(codeOf(d)).toBe('422:STICKER_DOC_NOT_POSTED');
    const bad = await get('/stickers/lines/from-doc', {
      ...docRef(m1, 'GRN'),
      purposeCode: 'PACK_LABEL',
      priceLevel: 2,
    });
    out.badType = bad.body;
    expect(codeOf(bad)).toBe('422:STICKER_DOC_TYPE_INVALID');
    const printBreak = await post('/stickers/jobs/print', {
      companyId: ACME,
      branchId: CBE,
      purposeCode: 'PACK_LABEL',
      templateId: SAMPLE_PACK,
      printerName: PRINTER,
      priceLevel: 2,
      inspect: true,
      source: { docType: 'STOCK_CONVERSION', docId: k1, accYear: YEAR },
      lines: [
        { itemId: made.hamper, unitId: units.hamper, lotId: hamperLot, srcLineId: m2, labels: 1 },
      ],
    });
    out.breakPrint = printBreak.body;
    expect(codeOf(printBreak)).toBe('422:STICKER_DOC_TYPE_INVALID/BREAK');
    keep('refusals', out);
  });
});

describe('POST /stickers/jobs/print, reprint, resend with a Make source', () => {
  const printBody = (
    lines: Array<Record<string, unknown>>,
    extra: Record<string, unknown> = {},
  ) => ({
    companyId: ACME,
    branchId: CBE,
    purposeCode: 'PACK_LABEL',
    templateId: SAMPLE_PACK,
    printerName: PRINTER,
    priceLevel: 2,
    source: { docType: 'STOCK_CONVERSION', docId: m1, accYear: YEAR },
    lines,
    ...extra,
  });
  const lineOf = (l: DocLine, labels: number) => ({
    itemId: l.itemId,
    unitId: l.unitId,
    lotId: l.lotId,
    srcLineId: l.srcLineId,
    labels,
  });

  it('print (inspect): 10 of the 500 g packs on SAMPLE-PACK-75X50 — the job keeps the Make', async () => {
    const res = await post(
      '/stickers/jobs/print',
      printBody([lineOf(m1Lines[0], 10)], { inspect: true }),
    );
    keep('print-inspect-make', res.body);
    expect(codeOf(res)).toBe('200:');
    const data = dataOf(res);
    jobs.push(data.jobNo);
    printedJob = { jobId: data.jobId, jobNo: data.jobNo };
    expect(data.source).toEqual({
      docType: 'STOCK_CONVERSION',
      docId: m1,
      accYear: YEAR,
      refno: m1Refno,
    });
    expect(data.lines[0]).toMatchObject({ srcLineId: m1Lines[0].srcLineId, mfgDate: today });
    expect(data.warnings).toEqual([]);
    await mark(data.jobId, 'PRINTED');
    const over = await post(
      '/stickers/jobs/print',
      printBody([lineOf(m1Lines[1], 6)], { inspect: true }),
    );
    keep('print-over-left', over.body);
    expect(codeOf(over)).toBe('422:STICKER_DOC_OVER_LEFT/LEFT');
    // SHOULD-FIX 2: the 250 g's Def unit (BOX × 10) is not this Make's label unit
    const defUnit = await post(
      '/stickers/jobs/print',
      printBody([{ ...lineOf(m1Lines[1], 1), unitId: sugar250Def }], { inspect: true }),
    );
    keep('print-make-def-unit', defUnit.body);
    expect(codeOf(defUnit)).toBe('422:STICKER_DOC_LINE_NOT_ON_DOC/MAKE_UNIT');
  });

  it('print (PDF) on the run’s own design: the pack fields on the label; no pack warning on a job', async () => {
    const res = await pdfPost(
      '/stickers/jobs/print',
      printBody([lineOf(m1Lines[0], 2), lineOf(m1Lines[1], 1), lineOf(m1Lines[2], 1)], {
        templateId: design,
      }),
    );
    const head = headersOf(res);
    expect(res.status).toBe(200);
    jobs.push(res.headers['x-sticker-job-no'] as string);
    failedJob = {
      jobId: res.headers['x-sticker-job-id'] as string,
      jobNo: res.headers['x-sticker-job-no'] as string,
    };
    const text = pdfText(res);
    keep('print-pdf-make-own-design', { headers: head, text });
    // SHOULD-FIX 7: the pack-design checks are not run on a job (previews only)
    expect(head['x-print-warnings']).toBe('0');
    expect(head['x-print-warning-texts (decoded)']).toBeNull();
    expect(text).toContain('NET 500 g');
    expect(text).toContain('UP 0.05 per g');
    expect(text).toContain('FM VEG NOTE Store in a cool, dry place');
    expect(text).toContain(`B D9-${m1Refno.slice(-5)} DOC ${m1Refno}`);
    // SHOULD-FIX 2: the 250 g labels its Packet (not "2.5 kg", its BOX × 10)
    expect(text).toContain('NET 250 g');
    expect(text).not.toContain('NET 2.5 kg');
    // SHOULD-FIX 5: exactly 1 kg → per kg (48 / 1 kg), not "0.05 per g"
    expect(text).toContain('NET 1 kg');
    expect(text).toContain('UP 48.00 per kg');
    // SHOULD-FIX 4: the 500 g has 180 days on the item but a use by 27 days out → DD/MM/YY;
    // the 250 g (60 days) → DD/MM/YY; the 1 kg (180 days, use by 180 days out) → MMM YYYY
    expect(text).toContain(`PK ${ddmmyy(today)} UB ${ddmmyy(USE_BY_500)}`);
    expect(text).toContain(`PK ${ddmmyy(today)} UB ${ddmmyy(dayPlus(60))}`);
    expect(text).toContain(`PK ${mmmyyyy(today)} UB ${mmmyyyy(dayPlus(180))}`);
    expect(text).toContain(`ISO ${today} / ${USE_BY_500}`);
    await mark(failedJob.jobId, 'FAILED');
  });

  it('resend of the FAILED job (inspect) and a reprint of the PRINTED one keep the Make', async () => {
    const again = await post('/stickers/jobs/resend', {
      companyId: ACME,
      branchId: CBE,
      accYear: YEAR,
      jobId: failedJob.jobId,
      printerName: PRINTER,
      inspect: true,
    });
    keep('resend-make', again.body);
    expect(codeOf(again)).toBe('200:');
    jobs.push(dataOf(again).jobNo);
    expect(dataOf(again).source).toMatchObject({ docType: 'STOCK_CONVERSION', docId: m1 });
    // SHOULD-FIX 7: no pack warning on a resend either
    expect(dataOf(again).warnings).toEqual([]);
    expect(dataOf(again).lines.map((l: { unitId: string }) => l.unitId)).toEqual([
      units.sugar500,
      units.sugar250,
      units.sugar1k,
    ]);
    await mark(dataOf(again).jobId, 'PRINTED');
    const original = dataOf(
      await get('/stickers/jobs/get', {
        companyId: ACME,
        branchId: CBE,
        accYear: YEAR,
        id: printedJob.jobId,
      }),
    );
    keep('jobs-get-make', original);
    const reprint = await pdfPost('/stickers/jobs/reprint', {
      companyId: ACME,
      branchId: CBE,
      accYear: YEAR,
      jobId: printedJob.jobId,
      reasonCode: 'TORN',
      printerName: PRINTER,
      lines: [{ lineId: original.lines[0].lineId, labels: 1 }],
    });
    expect(reprint.status).toBe(200);
    jobs.push(reprint.headers['x-sticker-job-no'] as string);
    keep('reprint-make-headers', headersOf(reprint));
    expect(reprint.headers['x-print-warnings']).toBe('0');
    await mark(reprint.headers['x-sticker-job-id'] as string, 'PRINTED');
  });

  it('docs/state after: PART; jobs[] list them; the 250 g left 4, the 1 kg left 3', async () => {
    const res = await state(m1);
    keep('docs-state-make-part', res.body);
    expect(dataOf(res)).toMatchObject({
      rule: 'MAKE',
      needed: 39,
      printed: 14,
      left: 25,
      state: 'PART',
    });
    const lines = dataOf(await fromDoc(m1)).lines as DocLine[];
    expect(lines.map((l) => [l.printed, l.left])).toEqual([
      [12, 18],
      [1, 4],
      [1, 3],
    ]);
  });
});

describe('the pack warnings on the previews', () => {
  it('/stickers/preview of the 500 g pack on the run’s design: both warnings', async () => {
    const res = await pdfPost('/stickers/preview', {
      companyId: ACME,
      branchId: CBE,
      templateId: design,
      priceLevel: 2,
      line: { itemId: made.sugar500, unitId: m1Lines[0].unitId, lotId: m1Lines[0].lotId },
    });
    const head = headersOf(res);
    keep('sticker-preview-headers', { headers: head, text: pdfText(res) });
    expect(res.status).toBe(200);
    expect(head['x-print-warnings']).toBe('2');
  });

  it('/print-render/preview (the designer) of the run’s PACK_LABEL design: X-Print-Warning-Texts; SAMPLE-PACK none', async () => {
    const res = await pdfPost('/print-render/preview', {
      versionId: designVersion,
      companyId: ACME,
      branchId: CBE,
    });
    const head = headersOf(res);
    keep('print-render-preview-headers', head);
    expect(res.status).toBe(200);
    expect(head['x-print-warning-texts (decoded)']).toEqual([
      expect.stringContaining('This pack label does not print FSSAI no'),
      expect.stringContaining('Net qty prints 0.5 mm high'),
    ]);
    const inspect = await post('/print-render/preview', {
      versionId: designVersion,
      companyId: ACME,
      branchId: CBE,
      inspect: true,
    });
    keep('print-render-preview-inspect-warnings', dataOf(inspect).warnings);
    // SAMPLE-PACK-75X50 as published now (rev 2 since 20261209110000: packed_on_text / use_by_text),
    // read from the template — never a pinned revision id.
    const sampleTemplate = await prisma.printTemplate.findFirstOrThrow({ where: { ptlId: SAMPLE_PACK } });
    expect(sampleTemplate.ptlPublishedRevId).toBeTruthy();
    const sample = await pdfPost('/print-render/preview', {
      versionId: sampleTemplate.ptlPublishedRevId,
      companyId: ACME,
      branchId: CBE,
    });
    keep('print-render-preview-sample-headers', headersOf(sample));
    expect(sample.headers['x-print-warnings']).toBe('0');
    expect(sample.headers['x-print-warning-texts']).toBeUndefined();
  });
});

describe('grid 226 (To Pack) through the configured grid route', () => {
  type Row = Record<string, unknown>;
  const run = (param: Record<string, string>) =>
    get('/configured-grid-sql/run', {
      grid_id: '226',
      page: '1',
      limit: '100',
      grid_param: JSON.stringify({
        icompany_id: ACME,
        ibranch_id: CBE,
        ishelf_godown_id: MAIN,
        igroup_id: '',
        ishow_all: '1',
        iinput_item_id: '',
        ...param,
      }),
    });
  const rowsOf = (res: request.Response): Row[] => (res.body.data?.items ?? []) as Row[];
  const n = (value: unknown) => (value === null || value === undefined ? null : Number(value));
  /** The figures a person reads, per pack, in the grid's order. */
  const figures = (rows: Row[]) =>
    rows.map((row) => ({
      pack: row.item_id,
      onShelf: n(row.on_shelf),
      shelfMin: n(row.shelf_min),
      fillUpTo: n(row.fill_up_to),
      short: n(row.short_qty),
      suggested: n(row.suggested_qty),
      inputNeeded: n(row.input_needed),
      isShort: n(row.is_short),
      inputRowNo: n(row.input_row_no),
      note: row.note_text,
      noteCode: row.note_code,
    }));

  it('answers its keys with show all (no input)', async () => {
    const all = await run({ ishelf_godown_id: '' });
    keep('grid-226-show-all', { status: all.status, meta: all.body.data?.meta, first: rowsOf(all)[0] ?? null });
    expect(all.status).toBe(200);
    expect(Object.keys(rowsOf(all)[0] ?? {})).toEqual(
      expect.arrayContaining(['suggested_qty', 'short_qty', 'note_code', 'note_text', 'input_item_id', 'base_uom_id']),
    );
  });

  it('the sugar packs (F7 of menu 43: iinput_item_id = sugar, show all): suggested, short, PART on the first row', async () => {
    // after M1 and M2 — MAIN shelf: 1 kg 4, 500 g 30 − 2 = 28, 250 g 20 − 2 = 18;
    // sugar in its own bulk godown WAREHOUSE: 60 − 24 = 36 kg
    const res = await run({ iinput_item_id: made.sugar });
    keep('grid-226-sugar-show-all', res.body);
    expect(res.status).toBe(200);
    const rows = rowsOf(res);
    // the input filter: only this input's packs
    expect(rows.every((row) => row.input_item_id === made.sugar)).toBe(true);
    expect(figures(rows)).toEqual([
      {
        pack: made.sugar1k,
        onShelf: 4,
        shelfMin: 2,
        fillUpTo: 10,
        short: null,
        suggested: 6,
        inputNeeded: 6,
        isShort: 0,
        inputRowNo: 1,
        // 46 + 6 = 52 kg needed, 36 kg there, two packs need it → "short by"
        note: 'the input is short by 16.000 Kilogram',
        noteCode: 'PART',
      },
      {
        pack: made.sugar500,
        onShelf: 28,
        shelfMin: 40,
        fillUpTo: 120,
        short: 12,
        suggested: 92,
        inputNeeded: 46,
        isShort: 1,
        inputRowNo: 2,
        note: '',
        noteCode: 'PART',
      },
      {
        pack: made.sugar250,
        onShelf: 18,
        shelfMin: null,
        fillUpTo: null,
        short: null,
        suggested: 0,
        inputNeeded: 0,
        isShort: 0,
        inputRowNo: 3,
        note: '',
        noteCode: 'PART',
      },
    ]);
    expect(rows[0]).toMatchObject({
      input_godown_id: WAREHOUSE,
      input_godown_rule: 'OWN_ROW',
      input_available_text: '36.000 Kilogram',
      base_uom_id: units.sugar1k,
    });
    expect(n(rows[0].input_needed_total)).toBe(52);
    expect(n(rows[0].can_make)).toBe(36);
    expect(rows[1].base_uom_id).toBe(units.sugar500);
  });

  it('short packs only (show all 0): the 500 g alone → "enough for 72 packs" (PART)', async () => {
    const res = await run({ iinput_item_id: made.sugar, ishow_all: '0' });
    keep('grid-226-sugar-short', res.body);
    const rows = rowsOf(res);
    expect(figures(rows)).toEqual([
      expect.objectContaining({
        pack: made.sugar500,
        short: 12,
        suggested: 92,
        inputRowNo: 1,
        note: 'the input is enough for 72 packs',
        noteCode: 'PART',
      }),
    ]);
  });

  it('an input with no stock (RAVA): NONE, "no input: order …"; the filter keeps the sugar packs out', async () => {
    const res = await run({ iinput_item_id: made.rava });
    keep('grid-226-rava', res.body);
    const rows = rowsOf(res);
    expect(figures(rows)).toEqual([
      {
        pack: made.rava500,
        onShelf: 0,
        shelfMin: 10,
        fillUpTo: 20,
        short: 10,
        suggested: 20,
        inputNeeded: 10,
        isShort: 1,
        inputRowNo: 1,
        note: `no input: order ZT-KB2-${RUN} RAVA`,
        noteCode: 'NONE',
      },
    ]);
    expect(n(rows[0].input_available)).toBe(0);
    expect(n(rows[0].can_make)).toBe(0);
  });
});

describe('cancel of the Make: the sticker sentence still reads', () => {
  it('M3, K1, M2 then M1 cancelled; docs/state of M1 answers CANCELLED with its printed labels', async () => {
    const results: Record<string, unknown> = {};
    for (const id of [...conversions].reverse()) {
      const res = await post(
        '/stock/conversion/cancel',
        { scvId: id, accYear: YEAR, companyId: ACME, branchId: CBE, reason: 'ZT-KB2 e2e: done' },
        V9,
      );
      results[id] = {
        status: res.status,
        docStatus: res.body?.data?.header?.status,
        notes: res.body?.data?.notes,
      };
      expect(res.status).toBe(200);
    }
    conversions.splice(0, conversions.length);
    keep('scv-cancels', results);
    const res = await state(m1);
    keep('docs-state-make-cancelled', res.body);
    expect(dataOf(res)).toMatchObject({ status: 'CANCELLED', rule: 'MAKE', printed: 14 });
    const refused = await fromDoc(m1);
    keep('from-doc-make-cancelled', refused.body);
    expect(codeOf(refused)).toBe('422:STICKER_DOC_NOT_POSTED');
  });
});
