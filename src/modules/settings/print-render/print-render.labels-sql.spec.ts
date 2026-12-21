import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { HttpException } from '@nestjs/common';
import { Prisma, PrintTemplateDataset, PrintTemplateVersion } from '@prisma/client';
import { PrismaService } from 'src/database/prisma/prisma.service';
import { PrintTemplateAssignmentService } from '../print-template-assignment/print-template-assignment.service';
import { testLabelBands } from '../../Inventory/stickers/sticker-jobs.service';
import { DatasetRunRequest, DatasetRunnerService } from './data/dataset-runner.service';
import { stickerSampleRows } from './data/providers/sticker-label.provider';
import { FontRegistry } from './engine/fonts/font.registry';
import { LayoutEngine } from './engine/layout/layout.engine';
import { TextMeasurer } from './engine/layout/text-measure';
import { BarcodeFactory } from './engine/renderers/barcode.factory';
import { EscPRenderer } from './engine/renderers/grid/escp.renderer';
import { EscPosRenderer } from './engine/renderers/grid/escpos.renderer';
import { ImageCache } from './engine/renderers/image.cache';
import { PdfKitRenderer } from './engine/renderers/pdfkit.renderer';
import { PrintLogService } from './print-log.service';
import { LabelRenderOutcome, LabelRunRow, PrintRenderService } from './print-render.service';
import { RenderOutcome, ResolvedDataset } from './types/print-render-api.types';

/**
 * Owner 19-12 ("need to accept this too"): a label design whose fields come
 * from its own SQL dataset prints through Sticker Printing. The bodies are the
 * owner's: ITEM_STICKER_35X22_QR_SQL (one DETAIL band over the SQL dataset
 * `label`, elements read row.*) and the provider design ITEM_STICKER_35X22_QR
 * (one REPORT_HEADER over stickers.label), both copied from
 * docs/print-templates/item-sticker-35x22 into __fixtures__.
 */

const decimal = (value: number): Prisma.Decimal => new Prisma.Decimal(value);
const fixture = (name: string): unknown =>
  JSON.parse(readFileSync(join(__dirname, '__fixtures__', name), 'utf8'));

const SQL_BODY = fixture('sticker-item-35x22-qr-sql.json');
const PROVIDER_BODY = fixture('sticker-item-35x22-qr.json');

/** The owner's prompts on ITEM_STICKER_35X22_QR_SQL rev 1. */
const OWNER_PARAMS = [
  { name: 'code', type: 'TEXT', label: 'Item code, EAN, item barcode or batch no', required: true },
  { name: 'copies', type: 'NUMBER', label: 'Stickers (1-500)', default: 1, required: false },
  { name: 'price_level', type: 'NUMBER', label: 'Price level 1-4 (1 = A)', default: 1, required: false },
];

function version35x22(body: unknown, overrides: Partial<PrintTemplateVersion> = {}): PrintTemplateVersion {
  return {
    ptvId: 'ptv-35x22',
    ptvTemplateId: 'ptl-35x22',
    ptvRevNo: 1,
    ptvStatus: 'PUBLISHED',
    ptvEngine: 'JSON_BANDS',
    ptvBody: JSON.stringify(body),
    ptvSchemaVer: 1,
    ptvPaperCode: 'LABEL',
    ptvOrientation: 'PORTRAIT',
    ptvWidthMm: decimal(35),
    ptvHeightMm: decimal(22),
    ptvMarginTopMm: decimal(0),
    ptvMarginBottomMm: decimal(0),
    ptvMarginLeftMm: decimal(0),
    ptvMarginRightMm: decimal(0),
    ptvColumns: null,
    ptvLabelWidthMm: decimal(35),
    ptvLabelHeightMm: decimal(22),
    ptvLabelAcross: 1,
    ptvLabelDown: 1,
    ptvLabelGapXMm: decimal(0),
    ptvLabelGapYMm: decimal(0),
    ptvLabelRotate: 0,
    ptvLabelDpi: 203,
    ptvLang: 'en-IN',
    ptvFontFamily: null,
    ptvParams: OWNER_PARAMS,
    ptvNote: null,
    ptvApprovedOn: new Date('2026-12-19T00:00:00Z'),
    ptvApprovedBy: null,
    ptvIsDeleted: false,
    ptvSyncDate: null,
    ptvCreatedOn: new Date('2026-12-19T00:00:00Z'),
    ptvCreatedBy: null,
    ptvModifiedOn: null,
    ptvModifiedBy: null,
    ...overrides,
  } as PrintTemplateVersion;
}

function datasetRow(overrides: Partial<PrintTemplateDataset>): PrintTemplateDataset {
  return {
    ptdId: `ptd-${overrides.ptdName ?? 'x'}`,
    ptdVersionId: 'ptv-35x22',
    ptdRole: 'DETAIL',
    ptdDatasetNo: 1,
    ptdSortOrder: 1,
    ptdName: 'label',
    ptdLabel: null,
    ptdSourceKind: 'SQL',
    ptdProviderCode: null,
    ptdSql: 'SELECT 1',
    ptdSqlNorm: null,
    ptdParentNo: null,
    ptdLinkFields: null,
    ptdRowLimit: 500,
    ptdTimeoutMs: 15000,
    ptdRemarks: null,
    ptdIsDeleted: false,
    ptdSyncDate: null,
    ptdCreatedOn: new Date('2026-12-19T00:00:00Z'),
    ptdCreatedBy: null,
    ptdModifiedOn: null,
    ptdModifiedBy: null,
    ...overrides,
  } as PrintTemplateDataset;
}

const SQL_LABEL = datasetRow({ ptdName: 'label' });
const PROVIDER_LABEL = datasetRow({
  ptdName: 'label',
  ptdRole: 'MASTER',
  ptdDatasetNo: 0,
  ptdSourceKind: 'PROVIDER',
  ptdProviderCode: 'stickers.label',
  ptdSql: null,
  ptdRowLimit: 1,
});

/** One SQL row as the owner's query returns it for ZT-QR item 298, batch ZTQR-B298. */
const ROW_298 = {
  item_name: 'ZT-QR TOOR DAL',
  item_name_ta: 'துவரம் பருப்பு',
  item_code: '298',
  unit: 'KG',
  barcode: 'ZTQR-B298',
  mrp: 125,
  price: 118,
  cost_code: null,
  batch: 'ZTQR-B298',
  packed_on: '2026-12-04',
  use_by: '2027-03-04',
  branch: 'CBE',
  company: 'Acme Foods',
  copy_no: 1,
  copy_count: 1,
};

type SqlAnswer = (request: DatasetRunRequest) => Record<string, unknown>[];

function buildService(
  version: PrintTemplateVersion,
  datasets: PrintTemplateDataset[],
  answer: SqlAnswer = () => [ROW_298],
) {
  const fonts = new FontRegistry();
  fonts.load();
  const layout = new LayoutEngine(new TextMeasurer(fonts));
  const laidOut: Array<Record<string, unknown>> = [];
  const realRender = layout.render.bind(layout);
  jest.spyOn(layout, 'render').mockImplementation((input) => {
    laidOut.push(input.datasets);
    return realRender(input);
  });
  const runs: DatasetRunRequest[] = [];
  const prisma = {
    printTemplateVersion: {
      findFirst: () =>
        Promise.resolve({
          ...version,
          template: {
            ptlId: 'ptl-35x22',
            ptlCompanyId: null,
            ptlPurposeId: 'purpose-item-label',
            ptlCode: 'ZT-STICKER-35X22-SQL',
            ptlName: 'ZT sticker 35 x 22 (SQL)',
          },
          datasets,
        }),
    },
  } as unknown as PrismaService;
  const datasetRunner = {
    run: (request: DatasetRunRequest) => {
      runs.push(request);
      const data: Record<string, unknown> = {};
      const resolved: ResolvedDataset[] = [];
      for (const dataset of request.datasets) {
        const rows = dataset.ptdSourceKind === 'SQL' ? answer(request) : [{ letterhead: 'ACME' }];
        const isMaster = dataset.ptdRole === 'MASTER';
        data[dataset.ptdName] = isMaster ? (rows[0] ?? {}) : rows;
        resolved.push({
          name: dataset.ptdName,
          datasetNo: dataset.ptdDatasetNo,
          role: isMaster ? 'MASTER' : 'DETAIL',
          sourceKind: dataset.ptdSourceKind === 'SQL' ? 'SQL' : 'PROVIDER',
          value: data[dataset.ptdName],
          rowCount: isMaster ? Math.min(rows.length, 1) : rows.length,
          durationMs: 1,
          truncated: false,
        });
      }
      return Promise.resolve({ data, resolved, warnings: [] });
    },
  } as unknown as DatasetRunnerService;
  const printLog = {
    currentAccYear: () => Promise.resolve('2026-2027'),
    record: () => Promise.reject(new Error('the label path must not log')),
  } as unknown as PrintLogService;
  const pdf = new PdfKitRenderer(fonts, new BarcodeFactory(), new ImageCache());
  const drawn = jest.spyOn(pdf, 'renderLabelSheet');
  const service = new PrintRenderService(
    prisma,
    datasetRunner,
    {} as unknown as PrintTemplateAssignmentService,
    printLog,
    layout,
    pdf,
    new EscPosRenderer(),
    new EscPRenderer(),
  );
  return { service, runs, laidOut, drawn };
}

const context = {
  companyId: '019c8ea6-19e9-78a8-b15f-749e1cde7292',
  branchId: '019c8ea7-b0f5-72d5-96a5-1abfc80cc8ab',
  accYear: '2026-2027',
  docId: null,
  userId: 'user-1',
  deviceId: null,
};

/** A sticker job line as StickerJobsService.makeJob hands it over. */
const jobLine = (
  lineNo: number,
  row: Record<string, unknown>,
  labels: number,
  binds: LabelRunRow['binds'],
): LabelRunRow => ({ row: { ...stickerSampleRows()[0], ...row }, labels, lineNo, binds });

const refusalOf = async (work: Promise<unknown>) => {
  const error = await work.then(
    () => null,
    (caught: unknown) => caught,
  );
  expect(error).toBeInstanceOf(HttpException);
  const http = error as HttpException;
  return {
    status: http.getStatus(),
    errors: (http.getResponse() as { errors: Array<Record<string, unknown>> }).errors,
  };
};

/** The designer's Preview answers a RenderOutcome; a label design's is a LabelRenderOutcome. */
const labelsOf = (outcome: RenderOutcome): number => (outcome as LabelRenderOutcome).labelCount;

afterEach(() => jest.restoreAllMocks());

describe('PrintRenderService — a label design with an SQL dataset (owner 19-12)', () => {
  it('a job runs the SQL once per line: code = barcode else item code, copies = 1, price_level = the job’s, + the label binds', async () => {
    const { service, runs, laidOut, drawn } = buildService(version35x22(SQL_BODY), [SQL_LABEL]);
    const outcome = await service.renderLabels({
      versionId: 'ptv-35x22',
      context,
      rows: [
        jobLine(1, { barcode: 'ZTQR-B298', item_code: '298', item_name: 'ZT-QR TOOR DAL' }, 3, {
          itemId: 'item-298',
          unitId: 'iuc-298-kg',
          lotId: 'lot-b298',
          batchNo: 'ZTQR-B298',
          priceLevel: 2,
        }),
        jobLine(2, { barcode: null, item_code: '301', item_name: 'ZT-QR NO BATCH' }, 1, {
          itemId: 'item-301',
          unitId: 'iuc-301',
          lotId: null,
          batchNo: null,
          priceLevel: 2,
        }),
      ],
    });
    expect(runs.map((run) => run.datasets.map((dataset) => dataset.ptdName))).toEqual([['label'], ['label']]);
    expect(runs[0].params).toEqual({ code: 'ZTQR-B298', copies: 1, price_level: 2 });
    expect(runs[1].params).toEqual({ code: '301', copies: 1, price_level: 2 });
    expect(runs[0].labelBinds).toEqual({
      item_id: 'item-298',
      unit_id: 'iuc-298-kg',
      lot_id: 'lot-b298',
      batch_no: 'ZTQR-B298',
      labels: 3,
    });
    expect(runs[1].labelBinds).toEqual({
      item_id: 'item-301',
      unit_id: 'iuc-301',
      lot_id: null,
      batch_no: null,
      labels: 1,
    });
    expect(runs[0].context.docId).toBeNull();
    // Each label's Detail band reads ONE SQL row (the SQL dataset wins over the `label` alias).
    expect(laidOut).toHaveLength(2);
    expect(laidOut[0].label).toEqual([ROW_298]);
    expect(outcome.labelCount).toBe(4);
    expect(outcome.pageCount).toBe(4);
    expect(outcome.warnings).toEqual([]);
    expect(drawn).toHaveBeenCalledTimes(1);
    expect(outcome.datasets.map((dataset) => dataset.name)).toEqual(['label']);
  });

  it('a declared copies prompt is answered 1 even when its default is 5; an undeclared one is not added', async () => {
    const params = [
      { name: 'code', type: 'TEXT', required: true },
      { name: 'copies', type: 'NUMBER', default: 5 },
    ];
    const { service, runs } = buildService(version35x22(SQL_BODY, { ptvParams: params }), [SQL_LABEL]);
    await service.renderLabels({
      versionId: 'v',
      context,
      rows: [jobLine(1, { barcode: '8901', item_code: '298' }, 1, undefined)],
    });
    expect(runs[0].params).toEqual({ code: '8901', copies: 1 });
    // No binds on the row: every label bind is there, null.
    expect(runs[0].labelBinds).toEqual({ item_id: null, unit_id: null, lot_id: null, batch_no: null, labels: 1 });
  });

  it('a line whose SQL finds no row: a job is refused (422 PRINT_RENDER_LABEL_SQL_NO_ROW, line 2), nothing drawn', async () => {
    const { service, drawn } = buildService(version35x22(SQL_BODY), [SQL_LABEL], (request) =>
      request.params.code === 'NOPE' ? [] : [ROW_298],
    );
    const refusal = await refusalOf(
      service.renderLabels({
        versionId: 'v',
        context,
        rows: [
          jobLine(1, { barcode: 'ZTQR-B298', item_name: 'ZT-QR TOOR DAL' }, 1, undefined),
          jobLine(2, { barcode: 'NOPE', item_name: 'ZT-QR GONE' }, 1, undefined),
        ],
      }),
    );
    expect(refusal.status).toBe(422);
    expect(refusal.errors).toEqual([
      expect.objectContaining({
        field: 'datasets.label',
        code: 'PRINT_RENDER_LABEL_SQL_NO_ROW',
        line: 2,
        params: {
          item: 'ZT-QR GONE',
          dataset: 'label',
          design: 'ZT sticker 35 x 22 (SQL)',
          code: 'NOPE',
        },
      }),
    ]);
    expect(String(refusal.errors[0].message)).toMatch(/^Line 2 \(ZT-QR GONE\): /);
    expect(drawn).not.toHaveBeenCalled();
  });

  it('the sticker preview warns instead (the label prints blank)', async () => {
    const { service } = buildService(version35x22(SQL_BODY), [SQL_LABEL], () => []);
    const outcome = await service.renderLabels({
      versionId: 'v',
      context,
      rows: [{ row: { ...stickerSampleRows()[0], barcode: 'NOPE' }, labels: 1 }],
      singleLabel: true,
      packChecks: true,
    });
    expect(outcome.pageCount).toBe(1);
    expect(outcome.warnings).toEqual([
      expect.objectContaining({
        kind: 'label-sql',
        message: expect.stringContaining("dataset 'label' found no row for code NOPE"),
      }),
    ]);
  });

  it('more than one row: the label uses the first, with a warning (a job too)', async () => {
    const second = { ...ROW_298, copy_no: 2 };
    const { service, laidOut } = buildService(version35x22(SQL_BODY), [SQL_LABEL], () => [ROW_298, second]);
    const outcome = await service.renderLabels({
      versionId: 'v',
      context,
      rows: [jobLine(1, { barcode: 'ZTQR-B298', item_name: 'ZT-QR TOOR DAL' }, 1, undefined)],
    });
    expect(laidOut[0].label).toEqual([ROW_298]);
    expect(outcome.warnings.map((warning) => warning.message)).toEqual([
      "Line 1 (ZT-QR TOOR DAL): the design's dataset 'label' returned 2 rows; the label uses the first",
    ]);
  });

  it('a mixed design: the provider row stays `label`, the SQL MASTER `item` is its one row', async () => {
    const sqlItem = datasetRow({ ptdName: 'item', ptdRole: 'MASTER', ptdDatasetNo: 1 });
    const body = JSON.parse(JSON.stringify(PROVIDER_BODY)) as { bands: Array<{ type: string }> };
    const { service, laidOut } = buildService(version35x22(body), [PROVIDER_LABEL, sqlItem]);
    await service.renderLabels({
      versionId: 'v',
      context,
      rows: [jobLine(1, { barcode: 'ZTQR-B298', price: 118 }, 1, undefined)],
    });
    expect(laidOut[0].item).toEqual(ROW_298);
    expect(laidOut[0].label).toEqual(expect.objectContaining({ barcode: 'ZTQR-B298', price: 118, copy_no: 1 }));
  });

  it('a prompt the line cannot answer is the normal prompt refusal, naming the line', async () => {
    const params = [{ name: 'code', type: 'NUMBER', required: true }];
    const { service, runs } = buildService(version35x22(SQL_BODY, { ptvParams: params }), [SQL_LABEL]);
    const refusal = await refusalOf(
      service.renderLabels({
        versionId: 'v',
        context,
        rows: [jobLine(4, { barcode: 'ZTQR-B298' }, 1, undefined)],
      }),
    );
    expect(refusal.status).toBe(400);
    // As anywhere else, a value that is not a number also leaves the required prompt unanswered.
    expect(refusal.errors).toEqual([
      expect.objectContaining({ field: 'params.code', code: 'PRINT_RENDER_PARAM_NOT_NUMBER', line: 4 }),
      expect.objectContaining({ field: 'params.code', code: 'PRINT_RENDER_PARAM_REQUIRED', line: 4 }),
    ]);
    expect(runs).toEqual([]);
  });

  it('a non-SQL dataset other than the provider (a letterhead) is still read once for the run', async () => {
    const letterhead = datasetRow({
      ptdName: 'shop',
      ptdRole: 'MASTER',
      ptdDatasetNo: 0,
      ptdSourceKind: 'PROVIDER',
      ptdProviderCode: 'company.letterhead',
      ptdSql: null,
    });
    const { service, runs, laidOut } = buildService(version35x22(SQL_BODY), [letterhead, SQL_LABEL]);
    await service.renderLabels({
      versionId: 'v',
      context,
      rows: [
        jobLine(1, { barcode: 'A1' }, 1, undefined),
        jobLine(2, { barcode: 'A2' }, 1, undefined),
      ],
    });
    expect(runs.map((run) => run.datasets.map((dataset) => dataset.ptdName))).toEqual([
      ['label'],
      ['label'],
      ['shop'],
    ]);
    expect(runs[2].params).toEqual({ code: 'A1', copies: 1, price_level: 1 });
    expect(runs[2].labelBinds).toBeUndefined();
    expect(laidOut[1].shop).toEqual({ letterhead: 'ACME' });
  });

  describe('the designer’s Preview (D4)', () => {
    it('answered: the SQL runs once with the answers (label binds null), each row is one label, 2 each', async () => {
      const rows = [1, 2, 3].map((n) => ({ ...ROW_298, copy_no: n, copy_count: 3 }));
      const { service, runs, laidOut } = buildService(version35x22(SQL_BODY), [SQL_LABEL], () => rows);
      const outcome = await service.preview({
        versionId: 'ptv-35x22',
        context,
        params: { code: '298', copies: 3 },
      });
      expect(runs).toHaveLength(1);
      expect(runs[0].params).toEqual({ code: '298', copies: 3, price_level: 1 });
      expect(runs[0].labelBinds).toEqual({ item_id: null, unit_id: null, lot_id: null, batch_no: null, labels: null });
      expect(labelsOf(outcome)).toBe(6);
      expect(laidOut.map((datasets) => (datasets.label as Array<{ copy_no: number }>)[0].copy_no)).toEqual([1, 2, 3]);
    });

    it('unanswered with a required prompt: the normal 400 PRINT_RENDER_PARAM_REQUIRED, not a 500', async () => {
      const { service, runs } = buildService(version35x22(SQL_BODY), [SQL_LABEL]);
      const refusal = await refusalOf(service.preview({ versionId: 'ptv-35x22', context, params: {} }));
      expect(refusal.status).toBe(400);
      expect(refusal.errors).toEqual([
        expect.objectContaining({ field: 'params.code', code: 'PRINT_RENDER_PARAM_REQUIRED' }),
      ]);
      expect(runs).toEqual([]);
    });

    it('unanswered, the prompts have defaults: the SAMPLE rows print over the SQL run at the defaults', async () => {
      const params = [{ name: 'code', type: 'TEXT', default: '298' }];
      const { service, runs, laidOut } = buildService(version35x22(SQL_BODY, { ptvParams: params }), [SQL_LABEL]);
      const outcome = await service.preview({ versionId: 'ptv-35x22', context, params: {} });
      expect(runs).toHaveLength(1);
      expect(runs[0].params).toEqual({ code: '298' });
      expect(labelsOf(outcome)).toBe(stickerSampleRows().length * 2);
      expect(laidOut.every((datasets) => (datasets.label as unknown[])[0] === ROW_298)).toBe(true);
    });

    it('answered but no row: a warning, the SAMPLE labels print the SQL fields blank', async () => {
      const { service } = buildService(version35x22(SQL_BODY), [SQL_LABEL], () => []);
      const outcome = await service.preview({ versionId: 'ptv-35x22', context, params: { code: 'NOPE' } });
      expect(labelsOf(outcome)).toBe(stickerSampleRows().length * 2);
      expect(outcome.warnings).toEqual([
        expect.objectContaining({
          kind: 'label-sql',
          message: "The design's dataset 'label' found no row for these answers, so its fields print blank",
        }),
      ]);
    });
  });

  it('Test print (bands built in code) on an SQL design reads no data and asks no prompt', async () => {
    // 50 x 25: the code-built test label does not fit a 35 mm label (element 19 ends at 36.8 mm),
    // which refuses Test print on ANY 35 mm design today — not an SQL matter.
    const sheet = { ptvLabelWidthMm: decimal(50), ptvLabelHeightMm: decimal(25) };
    const { service, runs } = buildService(version35x22(SQL_BODY, sheet), [SQL_LABEL]);
    const outcome = await service.renderLabels({
      versionId: 'v',
      context,
      rows: [{ row: {}, labels: 1 }],
      printDpi: 203,
      bands: testLabelBands({ widthMm: 50, heightMm: 25, across: 1, dpi: 203, counter: 'D8', printer: 'TT065-50' }),
    });
    expect(outcome.labelCount).toBe(1);
    expect(runs).toEqual([]);
  });
});

describe('PrintRenderService — a provider-only label design is unchanged (owner 19-12)', () => {
  it('ITEM_STICKER_35X22_QR: no dataset run, `label` = the line’s provider row, no prompts read', async () => {
    const { service, runs, laidOut } = buildService(
      version35x22(PROVIDER_BODY, { ptvParams: null }),
      [PROVIDER_LABEL],
    );
    const row = { ...stickerSampleRows()[0], barcode: 'ZTQR-B298', company: 'Acme Foods' };
    const outcome = await service.renderLabels({
      versionId: 'v',
      context,
      rows: [
        {
          row,
          labels: 2,
          lineNo: 1,
          binds: { itemId: 'item-298', unitId: 'iuc', lotId: 'lot', batchNo: 'ZTQR-B298', priceLevel: 2 },
        },
      ],
    });
    expect(runs).toEqual([]);
    expect(Object.keys(laidOut[0]).sort()).toEqual(['label']);
    expect(laidOut[0].label).toEqual({ ...row, copy_no: 1, copy_count: 2 });
    expect(outcome.labelCount).toBe(2);
  });

  it('its designer Preview still prints the SAMPLE rows and ignores prompts it never asked for', async () => {
    const { service, runs } = buildService(version35x22(PROVIDER_BODY, { ptvParams: null }), [PROVIDER_LABEL]);
    const outcome = await service.preview({ versionId: 'v', context, params: {} });
    expect(runs).toEqual([]);
    expect(labelsOf(outcome)).toBe(stickerSampleRows().length * 2);
  });
});
