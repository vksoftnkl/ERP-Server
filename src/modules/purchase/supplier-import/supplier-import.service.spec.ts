import { ConflictException } from '@nestjs/common';
import * as ExcelJS from 'exceljs';
import { setErrorWording } from 'src/common/error-wording/error-wording';
import { fileHashOf } from 'src/common/master-import/import-file.reader';
import { problemsOfRefusal, SupplierImportService } from './supplier-import.service';
import { supplierColumns } from './supplier-import.columns';

const COMPANY = '019c8ea6-19e9-78a8-b15f-749e1cde7292';
const BRANCH = '019c8ea7-b0f5-72d5-96a5-1abfc80cc8ab';
const LOCAL = '019f081c-0000-7000-8000-0000000000a1';
const USER = '019c0000-0000-7000-8000-000000000001';

const TEMPLATE = JSON.stringify({ supGroupId: LOCAL, supStateCode: '33', supBranchId: BRANCH, supCity: 'Erode' });

interface Setup {
  rights?: { view: boolean; create: boolean };
  workCompany?: string | null;
  branchOk?: boolean;
  nameHolders?: Record<string, unknown>[];
  formFields?: Record<string, unknown>[];
  templateScope?: 'COMPANY' | 'BRANCH';
}

function build(setup: Setup = {}) {
  const rights = setup.rights ?? { view: true, create: true };
  const queryRaw = jest.fn((strings: TemplateStringsArray) => {
    const sql = strings.join('?');
    if (sql.includes('um_can_view')) {
      return Promise.resolve([{ um_can_view: rights.view, um_can_create: rights.create }]);
    }
    if (sql.includes('btrim(br_name)')) {
      return Promise.resolve([{ name: 'Coimbatore' }]);
    }
    if (sql.includes('public.branch_master')) {
      return Promise.resolve([{ ok: setup.branchOk ?? true }]);
    }
    if (sql.includes('purchase.supplier_groups')) {
      return Promise.resolve([{ id: LOCAL, name: 'Local Suppliers', short: 'LOC', alias: null }]);
    }
    if (sql.includes('fixed.state_codes')) {
      return Promise.resolve([
        { code: '33', name: 'Tamil Nadu', active: true },
        { code: '96', name: 'Other Country', active: true },
      ]);
    }
    if (sql.includes('regexp_replace(l.led_name')) {
      return Promise.resolve(setup.nameHolders ?? []);
    }
    return Promise.resolve([]);
  });
  const prisma = {
    $queryRaw: queryRaw,
    formSection: { findMany: jest.fn().mockResolvedValue(setup.formFields ?? []) },
  };
  const requestContext = {
    getUserId: () => USER,
    getDeviceId: () => null,
    getCompanyId: () => (setup.workCompany === undefined ? COMPANY : setup.workCompany),
  };
  const appSettings = {
    resolveEffective: jest.fn().mockResolvedValue([
      { asdKey: 'masters.supplier_form_defaults', value: TEMPLATE, override: { asvScope: setup.templateScope ?? 'COMPANY' } },
    ]),
  };
  const suppliersService = {
    save: jest
      .fn()
      .mockImplementation(async (dto: { supName: string }) => ({ supId: `new-${dto.supName}`, supName: dto.supName })),
  };
  const service = new SupplierImportService(
    prisma as never,
    requestContext as never,
    appSettings as never,
    suppliersService as never,
  );
  return { service, prisma, suppliersService, appSettings };
}

function csv(lines: string[]): { buffer: Buffer; originalname: string } {
  return { buffer: Buffer.from(lines.join('\n'), 'utf8'), originalname: 'suppliers.csv' };
}

const FILE = csv([
  'Supplier name,Phone,Favourite colour,Bank name,Account no',
  'ZT Velan Agencies,9842261145,red,SBI,00123',
  'ZT Kumar Oils,9842261145,blue,,',
  ',,,,',
  'ZT Bad,98x,,IOB,',
]);
const SCOPE = { companyId: COMPANY, branchId: BRANCH };

async function refusal(promise: Promise<unknown>) {
  try {
    await promise;
  } catch (error) {
    const e = error as { getStatus: () => number; getResponse: () => Record<string, unknown> };
    return { status: e.getStatus(), body: e.getResponse() as { message: string; errors: Record<string, unknown>[] } };
  }
  throw new Error('no refusal');
}

describe('SupplierImportService (plan rev 1 §4)', () => {
  afterEach(() => setErrorWording([], null));

  it('a refused save becomes the row\'s problems; the name clash in its "offer=no" words', () => {
    setErrorWording(
      [
        { code: 'PURCHASE_SUPPLIER_NAME_EXISTS', lang: 'en', variant: 'offer=yes', title: 'Name already used', line: 'yes', todo: 'Pick one' },
        { code: 'PURCHASE_SUPPLIER_NAME_EXISTS', lang: 'en', variant: 'offer=no', title: 'Name already used', line: 'no', todo: 'Type another' },
      ] as never,
      null,
    );
    const specs = supplierColumns([]);
    const problems = problemsOfRefusal(
      new ConflictException({
        success: false,
        message: 'Supplier name already exists for this company',
        errors: [{ field: 'supName', code: 'PURCHASE_SUPPLIER_NAME_EXISTS', message: 'm', offer: 'yes', params: { holderWord: 'supplier', holder: 'X' } }],
      }),
      specs,
    );
    expect(problems).toEqual([
      expect.objectContaining({ code: 'PURCHASE_SUPPLIER_NAME_EXISTS', column: 'Supplier name', line: 'no', todo: 'Type another' }),
    ]);
  });

  describe('rights and scope (before anything is read)', () => {
    it('check needs View on menu 314', async () => {
      const { service, appSettings } = build({ rights: { view: false, create: true } });
      const { status, body } = await refusal(service.check({ ...SCOPE }, FILE));
      expect(status).toBe(403);
      expect(body.errors[0]).toMatchObject({ code: 'SUPPLIER_IMPORT_RIGHT_VIEW' });
      expect(appSettings.resolveEffective).not.toHaveBeenCalled();
    });

    it('import needs Create on menu 314', async () => {
      const { service } = build({ rights: { view: true, create: false } });
      const { body } = await refusal(service.run({ ...SCOPE, fileHash: 'a'.repeat(64), rows: '2' }, FILE));
      expect(body.errors[0]).toMatchObject({ code: 'SUPPLIER_IMPORT_RIGHT_CREATE' });
    });

    it('another company / a branch not of it', async () => {
      const other = await refusal(build({ workCompany: 'another' }).service.template({ ...SCOPE }));
      expect(other.body.errors[0]).toMatchObject({ code: 'AUTH_COMPANY_NOT_ALLOWED', field: 'companyId' });
      const branch = await refusal(build({ branchOk: false }).service.template({ ...SCOPE }));
      expect(branch.body.errors[0]).toMatchObject({ code: 'AUTH_BRANCH_NOT_ALLOWED', field: 'branchId' });
    });
  });

  it('check: rows in file order, blank rows skipped, notes, counts, defaults, the grid lead', async () => {
    const { service, suppliersService } = build();
    const data = await service.check({ ...SCOPE }, FILE);
    expect(Object.keys(data)).toEqual([
      'fileName',
      'fileHash',
      'sheet',
      'sheets',
      'nameTaken',
      'columns',
      'notes',
      'defaults',
      'counts',
      'rows',
    ]);
    expect(data.nameTaken).toBe('SKIP');
    expect(data.fileHash).toBe(fileHashOf(FILE.buffer));
    expect(data.rows.map((row) => [row.rowNo, row.status])).toEqual([
      [2, 'READY'],
      [3, 'WARNING'],
      [5, 'ERROR'],
    ]);
    expect(Object.keys(data.rows[0])).toEqual(['rowNo', 'status', 'ticked', 'values', 'filled', 'marks', 'problems']);
    expect(data.rows[0].values).toMatchObject({ supGroupId: 'Local Suppliers', supCity: 'Erode', lbaAccountHolder: 'ZT Velan Agencies' });
    expect(data.rows[1].problems.map((p) => p.code)).toEqual(['SUPPLIER_IMPORT_PHONE_TWICE_IN_FILE']);
    expect(data.rows[2].problems.map((p) => p.code).sort()).toEqual(['SUPPLIER_IMPORT_BANK_INCOMPLETE', 'SUPPLIER_IMPORT_PHONE_INVALID']);
    expect(data.counts).toEqual({ all: 3, ready: 1, warning: 1, duplicate: 0, error: 1, renamed: 0, looksSame: 0 });
    expect(data.notes.map((n) => [n.code, n.column])).toEqual([['SUPPLIER_IMPORT_COLUMN_UNKNOWN', 'Favourite colour']]);
    expect(data.columns.slice(0, 7).map((c) => c.key)).toEqual([
      'supName',
      'supPhone',
      'supGstNo',
      'supGstType',
      'supStateCode',
      'supGroupId',
      'supCity',
    ]);
    expect(data.columns[0]).toEqual({ key: 'supName', header: 'Supplier name', required: true, inFile: true, frozen: true, kind: 'TEXT' });
    const defaults = new Map(data.defaults.map((d) => [d.key, d]));
    expect(defaults.get('supGroupId')).toEqual({ key: 'supGroupId', header: 'Supplier group', value: LOCAL, display: 'Local Suppliers', source: 'COMPANY' });
    expect(defaults.get('supPurchaseType')).toMatchObject({ value: 'LOCAL', display: 'Local', source: 'CARD' });
    expect(defaults.get('supBranchId')).toEqual({ key: 'supBranchId', header: 'Branch', value: BRANCH, display: 'Coimbatore', source: 'COMPANY' });
    expect(defaults.has('supName')).toBe(false);
    expect(suppliersService.save).not.toHaveBeenCalled();
  });

  it('check refuses a sheet with no rows, no name column, a header twice', async () => {
    const { service } = build();
    expect((await refusal(service.check({ ...SCOPE }, csv(['Supplier name'])))).body.errors[0]).toMatchObject({
      code: 'SUPPLIER_IMPORT_NO_ROWS',
    });
    expect((await refusal(service.check({ ...SCOPE }, csv(['Phone', '9842261145'])))).body.errors[0]).toMatchObject({
      code: 'SUPPLIER_IMPORT_NO_NAME_COLUMN',
      message: 'Row 1 has no Supplier name column',
    });
    expect((await refusal(service.check({ ...SCOPE }, csv(['Supplier name,City,city', 'A,B,C'])))).body.errors[0]).toMatchObject({
      code: 'SUPPLIER_IMPORT_HEADER_TWICE',
    });
  });

  describe('import', () => {
    const hash = fileHashOf(FILE.buffer);

    it('refuses no rows, more than 200, another file, a row that is not a data row', async () => {
      const { service } = build();
      expect((await refusal(service.run({ ...SCOPE, fileHash: hash, rows: '' }, FILE))).body.errors[0]).toMatchObject({
        code: 'SUPPLIER_IMPORT_ROWS_MISSING',
      });
      const many = Array.from({ length: 201 }, (_, i) => i + 2).join(',');
      expect((await refusal(service.run({ ...SCOPE, fileHash: hash, rows: many }, FILE))).body.errors[0]).toMatchObject({
        code: 'SUPPLIER_IMPORT_BATCH_TOO_BIG',
      });
      const changed = await refusal(service.run({ ...SCOPE, fileHash: 'b'.repeat(64), rows: '2' }, FILE));
      expect(changed.status).toBe(409);
      expect(changed.body.errors[0]).toMatchObject({ code: 'SUPPLIER_IMPORT_FILE_CHANGED', field: 'fileHash' });
      expect((await refusal(service.run({ ...SCOPE, fileHash: hash, rows: '4' }, FILE))).body.errors[0]).toMatchObject({
        code: 'SUPPLIER_IMPORT_FILE_CHANGED',
        field: 'rows',
      });
    });

    it('saves READY rows with the History note, a WARNING row only after Yes, never an ERROR row', async () => {
      const { service, suppliersService } = build();
      const first = await service.run({ ...SCOPE, fileHash: hash, rows: '2,3,5', yesRows: '' }, FILE);
      expect(first.counts).toEqual({ sent: 3, added: 1, notAdded: 2 });
      expect(first.results.map((r) => [r.rowNo, r.status, r.problems?.map((p) => p.code)])).toEqual([
        [2, 'ADDED', undefined],
        [3, 'NOT_ADDED', ['SUPPLIER_IMPORT_NOT_CONFIRMED']],
        [5, 'NOT_ADDED', ['SUPPLIER_IMPORT_PHONE_INVALID', 'SUPPLIER_IMPORT_BANK_INCOMPLETE']],
      ]);
      expect(first.results[0]).toEqual({ rowNo: 2, status: 'ADDED', supId: 'new-ZT Velan Agencies', supName: 'ZT Velan Agencies' });
      const [dto, options] = suppliersService.save.mock.calls[0];
      expect(options).toEqual({ auditNote: 'Imported from suppliers.csv, row 2' });
      expect(dto).toMatchObject({
        supName: 'ZT Velan Agencies',
        supCompanyId: COMPANY,
        supBranchId: BRANCH,
        supGroupId: LOCAL,
        ledgerBankAccount: [{ lbaBankName: 'SBI', lbaAccountNo: '00123', lbaAccountHolder: 'ZT Velan Agencies', lbaIsDefault: true }],
      });
      expect(dto.supId).toBeUndefined();
      expect(dto.supLinkLedId).toBeUndefined();

      suppliersService.save.mockClear();
      const second = await service.run({ ...SCOPE, fileHash: hash, rows: '3', yesRows: '3' }, FILE);
      expect(second.results[0]).toMatchObject({ rowNo: 3, status: 'ADDED' });
    });

    it('a renamed row notes the name in the file; a refused save is that row\'s problem; anything else ROW_FAILED', async () => {
      const holders = [
        {
          id: 'h1',
          name: 'ZT Velan Agencies',
          company_id: COMPANY,
          ledger_type: 'PARTY',
          is_customer: false,
          is_supplier: true,
          area_id: null,
          area_name: null,
          phone: null,
          created_on: null,
          sup_city: 'Salem',
          sup_phone: null,
          sup_created_on: null,
        },
      ];
      const { service, suppliersService } = build({ nameHolders: holders });
      const file = csv(['Supplier name,City', 'ZT Velan Agencies,Erode', 'ZT Kumar Oils,Erode', 'ZT Ganesh Mills,']);
      const fileHash = fileHashOf(file.buffer);
      suppliersService.save
        .mockImplementationOnce(async (dto: { supName: string }) => ({ supId: 'n1', supName: dto.supName }))
        .mockRejectedValueOnce(
          new ConflictException({
            success: false,
            message: 'Supplier name already exists for this company',
            errors: [{ field: 'supName', code: 'PURCHASE_SUPPLIER_NAME_EXISTS', message: 'm' }],
          }),
        )
        .mockRejectedValueOnce(new Error('connection reset'));
      const data = await service.run({ ...SCOPE, fileHash, rows: '2,3,4', nameTaken: 'CITY' }, file);
      expect(data.results[0]).toEqual({
        rowNo: 2,
        status: 'ADDED',
        supId: 'n1',
        supName: 'ZT Velan Agencies (Erode)',
        nameInFile: 'ZT Velan Agencies',
      });
      expect(suppliersService.save.mock.calls[0][1]).toEqual({
        auditNote: 'Imported from suppliers.csv, row 2 (name in the file: "ZT Velan Agencies")',
      });
      expect(data.results[1]).toMatchObject({ status: 'NOT_ADDED', problems: [{ code: 'PURCHASE_SUPPLIER_NAME_EXISTS', column: 'Supplier name' }] });
      expect(data.results[2]).toMatchObject({
        status: 'NOT_ADDED',
        problems: [{ code: 'SUPPLIER_IMPORT_ROW_FAILED', message: 'connection reset' }],
      });
    });
  });

  it('template: three sheets, the visible columns in card order, the lists; the problem file has Problem and Row in front', async () => {
    const { service } = build({
      formFields: [
        {
          sectionVisibility: true,
          fields: [
            { fieldName: 'supGstNo', fieldGuiName: 'GST No', fieldSecondaryText: null, fieldVisibility: true },
            { fieldName: 'supWebsiteAddress', fieldGuiName: 'Website', fieldSecondaryText: null, fieldVisibility: false },
          ],
        },
        {
          sectionVisibility: false,
          fields: [{ fieldName: 'ledgerBankAccount', fieldGuiName: 'Bank Details', fieldSecondaryText: null, fieldVisibility: true }],
        },
      ],
    });
    const file = await service.template({ ...SCOPE });
    expect(file.fileName).toBe('supplier-import-template.xlsx');
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(file.bytes as unknown as Parameters<ExcelJS.Xlsx['load']>[0]);
    expect(wb.worksheets.map((ws) => ws.name)).toEqual(['Suppliers', 'How to fill', 'Lists']);
    const headers = (wb.getWorksheet('Suppliers')!.getRow(1).values as unknown[]).slice(1);
    expect(headers.slice(0, 4)).toEqual(['Supplier name', 'GSTIN', 'Short name', 'Supplier group']);
    expect(headers).not.toContain('Website');
    expect(headers).not.toContain('Bank name');
    expect(headers).toContain('Regional City');
    expect(headers).toHaveLength(49 - 7);
    const lists = (wb.getWorksheet('Lists')!.getRow(1).values as unknown[]).slice(1);
    expect(lists).toEqual(['Supplier groups', 'States', 'GST types', 'Purchase types', 'MSME categories', 'MSME activities', 'Yes / No']);

    const hash = fileHashOf(FILE.buffer);
    const bad = await refusal(service.problemFile({ ...SCOPE, fileHash: hash, problems: '[]' }, FILE));
    expect(bad.body.errors[0]).toMatchObject({ code: 'SUPPLIER_IMPORT_PROBLEMS_INVALID' });
    const problems = await service.problemFile(
      { ...SCOPE, fileHash: hash, problems: JSON.stringify([{ rowNo: 5, text: 'Phone is wrong' }]) },
      FILE,
    );
    expect(problems.fileName).toBe('suppliers-problems.xlsx');
    const pw = new ExcelJS.Workbook();
    await pw.xlsx.load(problems.bytes as unknown as Parameters<ExcelJS.Xlsx['load']>[0]);
    const sheet = pw.getWorksheet('Suppliers')!;
    expect((sheet.getRow(1).values as unknown[]).slice(1, 4)).toEqual(['Problem', 'Row', 'Supplier name']);
    expect((sheet.getRow(2).values as unknown[]).slice(1, 4)).toEqual(['Phone is wrong', 5, 'ZT Bad']);
  });
});
