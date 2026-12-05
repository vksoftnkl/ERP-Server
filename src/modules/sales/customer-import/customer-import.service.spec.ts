import { ConflictException } from '@nestjs/common';
import * as ExcelJS from 'exceljs';
import { fileHashOf } from 'src/common/master-import/import-file.reader';
import {
  CustomerImportService,
  parseProblemRows,
  problemsOfRefusal,
  rowList,
} from './customer-import.service';
import { customerColumns } from './customer-import.columns';

const COMPANY = '019c8ea6-19e9-78a8-b15f-749e1cde7292';
const BRANCH = '019c8ea7-b0f5-72d5-96a5-1abfc80cc8ab';
const MUSIRI = '019f1710-505d-78f8-9f58-12d242859217';
const VIP = '019f213b-aa13-745a-aee9-93c7445b407b';
const USER = '019c0000-0000-7000-8000-000000000001';

const TEMPLATE = JSON.stringify({
  cusAreaId: MUSIRI,
  cusGroupId: VIP,
  cusPriceLevelId: '1',
  cusStateCode: '33',
  cusBranchId: BRANCH,
});

interface Setup {
  rights?: { view: boolean; create: boolean };
  workCompany?: string | null;
  branchOk?: boolean;
  nameHolders?: Record<string, unknown>[];
  /** Addendum L: live programs of the company, and the card holders. */
  programs?: Record<string, unknown>[];
  cardHolders?: Record<string, unknown>[];
  /** Whose template is effective (default COMPANY). */
  templateScope?: 'COMPANY' | 'BRANCH';
}

const DAY = '2026-12-05';
const SCHEME = '01a1d852-0000-7000-8000-00000000c0de';
const PROGRAM = {
  id: SCHEME,
  name: 'ZT Gold',
  basis: 'EARN_DATE',
  days: 365,
  end_date: null,
  cust_scope: 'LIST',
  types_in: ['VIP Parties'],
  types_out: [],
};
const LOYALTY_SCHEME = {
  lscId: SCHEME,
  name: 'ZT Gold',
  expiryBasis: 'EARN_DATE',
  pointsValidDays: 365,
  endDate: null,
};

function build(setup: Setup = {}) {
  const rights = setup.rights ?? { view: true, create: true };
  const queryRaw = jest.fn((strings: TemplateStringsArray) => {
    const sql = strings.join('?');
    if (sql.includes('um_can_view')) {
      return Promise.resolve([{ um_can_view: rights.view, um_can_create: rights.create }]);
    }
    if (sql.includes('public.branch_master')) {
      return Promise.resolve([{ ok: setup.branchOk ?? true }]);
    }
    if (sql.includes('sales.area_master') && sql.includes('arm_is_active')) {
      return Promise.resolve([{ id: MUSIRI, name: 'MUSIRI' }]);
    }
    // Before cust_groups: the programs query joins it for the Customer types a program lists.
    if (sql.includes('lsc_expiry_basis AS basis')) {
      return Promise.resolve(setup.programs ?? []);
    }
    if (sql.includes('sales.cust_groups')) {
      return Promise.resolve([{ id: VIP, name: 'VIP Parties' }]);
    }
    if (sql.includes('inventory.item_price_levels')) {
      return Promise.resolve([{ id: 1, name: 'WS Price', short: 'WS' }]);
    }
    if (sql.includes('fixed.state_codes')) {
      return Promise.resolve([{ code: '33', name: 'Tamil Nadu', active: true }]);
    }
    if (sql.includes('regexp_replace(l.led_name')) {
      return Promise.resolve(setup.nameHolders ?? []);
    }
    if (sql.includes("AT TIME ZONE 'Asia/Kolkata'")) {
      return Promise.resolve([{ d: DAY }]);
    }
    if (sql.includes('public.fiscal_years')) {
      return Promise.resolve([
        {
          fy_id: 'fy',
          fy_year_name: '2026-2027',
          fy_begin_date: '2026-04-01',
          fy_end_date: '2027-03-31',
          fy_books_begin_date: null,
          fy_status: 'OPEN',
          fy_is_current: true,
        },
      ]);
    }
    if (sql.includes('upper(m.lmb_card_no) AS card')) {
      return Promise.resolve(setup.cardHolders ?? []);
    }
    if (sql.includes('usr_login_name')) {
      return Promise.resolve([{ usr_login_name: 'VKPOS' }]);
    }
    return Promise.resolve([]);
  });
  const prisma = {
    $queryRaw: queryRaw,
    formSection: { findMany: jest.fn().mockResolvedValue([]) },
  };
  const requestContext = {
    getUserId: () => USER,
    getDeviceId: () => null,
    getCompanyId: () => (setup.workCompany === undefined ? COMPANY : setup.workCompany),
  };
  const appSettings = {
    resolveEffective: jest.fn().mockResolvedValue([
      { asdKey: 'masters.customer_form_defaults', value: TEMPLATE, override: { asvScope: setup.templateScope ?? 'COMPANY' } },
    ]),
  };
  // The save runs the import's afterCreate hook with a fake transaction, like the real one.
  const tx = { $queryRaw: queryRaw, $executeRaw: jest.fn().mockResolvedValue(1) };
  const customerService = {
    save: jest
      .fn()
      .mockImplementation(
        async (
          dto: { cusName: string },
          options: { afterCreate?: (t: unknown, c: { cusId: string }) => Promise<void> } = {},
        ) => {
          const created = { cusId: `new-${dto.cusName}`, cusName: dto.cusName };
          await options.afterCreate?.(tx, created);
          return created;
        },
      ),
  };
  const loyaltyLedger = {
    resolveScheme: jest
      .fn()
      .mockImplementation((_c: unknown, bill: { custGroupId: string | null }) =>
        Promise.resolve(bill.custGroupId === VIP ? LOYALTY_SCHEME : null),
      ),
    enrol: jest.fn().mockResolvedValue('member-1'),
    opening: jest.fn().mockResolvedValue({ rowsWritten: 1 }),
  };
  const service = new CustomerImportService(
    prisma as never,
    requestContext as never,
    appSettings as never,
    customerService as never,
    loyaltyLedger as never,
  );
  return { service, prisma, customerService, appSettings, loyaltyLedger, tx };
}

function csv(lines: string[]): { buffer: Buffer; originalname: string } {
  return { buffer: Buffer.from(lines.join('\n'), 'utf8'), originalname: 'customers.csv' };
}

const FILE = csv([
  'Customer name,Mobile,Favourite colour',
  'ZT Ravi,9843011223,red',
  'ZT Kumar,9843011223,blue',
  ',,',
  'ZT Bad,98x,',
]);
const SCOPE = { companyId: COMPANY, branchId: BRANCH };

async function refusal(promise: Promise<unknown>) {
  try {
    await promise;
  } catch (error) {
    const e = error as { getStatus(): number; getResponse(): { errors: { code: string; field?: string }[] } };
    return { status: e.getStatus(), code: e.getResponse().errors[0].code, field: e.getResponse().errors[0].field };
  }
  throw new Error('expected a refusal');
}

describe('CustomerImportService (plan rev 3 §4)', () => {
  it('rowList / parseProblemRows', () => {
    expect(rowList(' 2, 3,3 ,x, 10')).toEqual([2, 3, 10]);
    expect(rowList('')).toEqual([]);
    expect(parseProblemRows('[{"rowNo":5,"text":"bad"}]')).toEqual([{ rowNo: 5, text: 'bad' }]);
    expect(parseProblemRows('[]')).toBeNull();
    expect(parseProblemRows('{"rowNo":5}')).toBeNull();
    expect(parseProblemRows('[{"rowNo":"5","text":"x"}]')).toBeNull();
    expect(parseProblemRows('nope')).toBeNull();
  });

  it('a refused save becomes the row\'s problems in the card\'s codes', () => {
    const error = new ConflictException({
      success: false,
      message: 'x',
      errors: [{ field: 'cusName', code: 'CUSTOMER_NAME_EXISTS', message: 'm', offer: 'yes', params: { holderWord: 'customer', holder: 'Ravi' } }],
    });
    expect(problemsOfRefusal(error, customerColumns([]))).toEqual([
      expect.objectContaining({ severity: 'ERROR', code: 'CUSTOMER_NAME_EXISTS', field: 'cusName', column: 'Customer name', params: { holderWord: 'customer', holder: 'Ravi' } }),
    ]);
  });

  describe('rights and scope (before anything is read)', () => {
    it('check needs View on menu 313', async () => {
      const { service } = build({ rights: { view: false, create: true } });
      expect(await refusal(service.check(SCOPE, FILE))).toEqual({ status: 403, code: 'CUSTOMER_IMPORT_RIGHT_VIEW', field: 'userId' });
    });
    it('import needs Create on menu 313', async () => {
      const { service } = build({ rights: { view: true, create: false } });
      expect(
        await refusal(service.run({ ...SCOPE, fileHash: 'a'.repeat(64), rows: '2' }, FILE)),
      ).toEqual({ status: 403, code: 'CUSTOMER_IMPORT_RIGHT_CREATE', field: 'userId' });
    });
    it('another company / a branch not of it', async () => {
      expect(await refusal(build({ workCompany: BRANCH }).service.template(SCOPE))).toEqual({
        status: 403,
        code: 'AUTH_COMPANY_NOT_ALLOWED',
        field: 'companyId',
      });
      expect(await refusal(build({ branchOk: false }).service.template(SCOPE))).toEqual({
        status: 403,
        code: 'AUTH_BRANCH_NOT_ALLOWED',
        field: 'branchId',
      });
    });
  });

  it('check: rows in file order, blank rows skipped, notes, counts, defaults', async () => {
    const { service } = build();
    const data = await service.check(SCOPE, FILE);
    expect(data.fileName).toBe('customers.csv');
    expect(data.fileHash).toBe(fileHashOf(FILE.buffer));
    expect(data.nameTaken).toBe('SKIP');
    expect(data.rows.map((r) => [r.rowNo, r.status, r.ticked])).toEqual([
      [2, 'READY', true],
      [3, 'WARNING', true],
      [5, 'ERROR', false],
    ]);
    expect(data.rows[1].problems.map((p) => p.code)).toEqual(['CUSTOMER_IMPORT_MOBILE_TWICE_IN_FILE']);
    expect(data.counts).toEqual({ all: 3, ready: 1, warning: 1, duplicate: 0, error: 1, renamed: 0, looksSame: 0 });
    expect(data.notes).toEqual([expect.objectContaining({ severity: 'NOTE', code: 'CUSTOMER_IMPORT_COLUMN_UNKNOWN', column: 'Favourite colour' })]);
    expect(data.columns.slice(0, 3)).toEqual([
      { key: 'cusName', header: 'Customer name', required: true, inFile: true, frozen: true, kind: 'TEXT' },
      { key: 'cusPhone1', header: 'Mobile', required: false, inFile: true, frozen: false, kind: 'DIGITS' },
      { key: 'cusGstNo', header: 'GSTIN', required: false, inFile: false, frozen: false, kind: 'UPPER' },
    ]);
    expect(data.defaults.find((d) => d.key === 'cusAreaId')).toEqual({ key: 'cusAreaId', header: 'Area', value: MUSIRI, display: 'MUSIRI', source: 'COMPANY' });
    expect(data.defaults.find((d) => d.key === 'cusBranchId')).toMatchObject({ value: BRANCH, source: 'COMPANY' });
    expect(data.rows[0]).not.toHaveProperty('dto');
  });

  it('review N9: the branch default says BRANCH when the branch\'s own template gave it', async () => {
    const data = await build({ templateScope: 'BRANCH' }).service.check(SCOPE, FILE);
    expect(data.defaults.find((d) => d.key === 'cusBranchId')).toMatchObject({ value: BRANCH, source: 'BRANCH' });
    expect(data.defaults.find((d) => d.key === 'cusAreaId')).toMatchObject({ source: 'BRANCH' });
  });

  it('check refuses a sheet with no rows, no name column, a header twice', async () => {
    const { service } = build();
    expect((await refusal(service.check(SCOPE, csv(['Customer name'])))).code).toBe('CUSTOMER_IMPORT_NO_ROWS');
    expect((await refusal(service.check(SCOPE, csv(['Mobile', '1'])))).code).toBe('CUSTOMER_IMPORT_NO_NAME_COLUMN');
    expect((await refusal(service.check(SCOPE, csv(['Customer name,customer NAME *', 'a,b'])))).code).toBe('CUSTOMER_IMPORT_HEADER_TWICE');
  });

  describe('import', () => {
    const hash = fileHashOf(FILE.buffer);

    it('refuses no rows, more than 200, another file, a row that is not a data row', async () => {
      const { service } = build();
      expect(await refusal(service.run({ ...SCOPE, fileHash: hash, rows: '' }, FILE))).toMatchObject({ status: 400, code: 'CUSTOMER_IMPORT_ROWS_MISSING' });
      const many = Array.from({ length: 201 }, (_, i) => i + 2).join(',');
      expect(await refusal(service.run({ ...SCOPE, fileHash: hash, rows: many }, FILE))).toMatchObject({ status: 400, code: 'CUSTOMER_IMPORT_BATCH_TOO_BIG' });
      expect(await refusal(service.run({ ...SCOPE, fileHash: 'b'.repeat(64), rows: '2' }, FILE))).toEqual({ status: 409, code: 'CUSTOMER_IMPORT_FILE_CHANGED', field: 'fileHash' });
      expect(await refusal(service.run({ ...SCOPE, fileHash: hash, rows: '4' }, FILE))).toEqual({ status: 409, code: 'CUSTOMER_IMPORT_FILE_CHANGED', field: 'rows' });
    });

    it('saves READY rows with the audit note, WARNING rows only after Yes, never an ERROR row', async () => {
      const { service, customerService } = build();
      const data = await service.run({ ...SCOPE, fileHash: hash, rows: '2,3,5', yesRows: '' }, FILE);
      expect(data.counts).toEqual({ sent: 3, added: 1, notAdded: 2 });
      expect(data.results).toEqual([
        { rowNo: 2, status: 'ADDED', cusId: 'new-ZT Ravi', cusName: 'ZT Ravi' },
        { rowNo: 3, status: 'NOT_ADDED', problems: [expect.objectContaining({ code: 'CUSTOMER_IMPORT_NOT_CONFIRMED' })] },
        { rowNo: 5, status: 'NOT_ADDED', problems: [expect.objectContaining({ code: 'CUSTOMER_IMPORT_PHONE_INVALID' })] },
      ]);
      expect(customerService.save).toHaveBeenCalledTimes(1);
      const [dto, options] = customerService.save.mock.calls[0];
      expect(options).toEqual({ auditNote: 'Imported from customers.csv, row 2' });
      expect(dto).toMatchObject({ cusName: 'ZT Ravi', cusAreaId: MUSIRI, cusCompanyId: COMPANY, cusBranchId: BRANCH });
      expect(dto.cusId).toBeUndefined();
      expect(dto.cusLinkLedId).toBeUndefined();

      customerService.save.mockClear();
      const yes = await service.run({ ...SCOPE, fileHash: hash, rows: '3', yesRows: '3' }, FILE);
      expect(yes.results).toEqual([{ rowNo: 3, status: 'ADDED', cusId: 'new-ZT Kumar', cusName: 'ZT Kumar' }]);
    });

    it('a renamed row notes the name in the file; a refused save is that row\'s problem', async () => {
      const { service, customerService } = build({
        nameHolders: [{ id: 'h1', name: 'ZT Ravi', company_id: COMPANY, ledger_type: 'PARTY', is_customer: false, is_supplier: true, area_id: null, area_name: null, phone: null, created_on: null }],
      });
      customerService.save.mockImplementationOnce((dto: { cusName: string }) =>
        Promise.resolve({ cusId: 'r1', cusName: dto.cusName }),
      );
      customerService.save.mockImplementationOnce(() =>
        Promise.reject(new ConflictException({ success: false, message: 'x', errors: [{ field: 'cusName', code: 'CUSTOMER_NAME_EXISTS', message: 'taken' }] })),
      );
      const data = await service.run({ ...SCOPE, fileHash: hash, rows: '2,3', yesRows: '3', nameTaken: 'AREA' }, FILE);
      expect(data.results[0]).toEqual({ rowNo: 2, status: 'ADDED', cusId: 'r1', cusName: 'ZT Ravi (MUSIRI)', nameInFile: 'ZT Ravi' });
      expect(customerService.save.mock.calls[0][1]).toEqual({
        auditNote: 'Imported from customers.csv, row 2 (name in the file: "ZT Ravi")',
      });
      expect(data.results[1]).toEqual({ rowNo: 3, status: 'NOT_ADDED', problems: [expect.objectContaining({ code: 'CUSTOMER_NAME_EXISTS' })] });
    });

    it('anything else is ROW_FAILED with the server message', async () => {
      const { service, customerService } = build();
      customerService.save.mockRejectedValueOnce(new Error('connection reset'));
      const data = await service.run({ ...SCOPE, fileHash: hash, rows: '2' }, FILE);
      expect(data.results[0].problems).toEqual([expect.objectContaining({ code: 'CUSTOMER_IMPORT_ROW_FAILED', message: 'connection reset' })]);
    });
  });

  it('template: three sheets; problem file: Problem and Row in front, refused for bad problems', async () => {
    const { service } = build();
    const template = await service.template(SCOPE);
    expect(template.fileName).toBe('customer-import-template.xlsx');
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(template.bytes as unknown as Parameters<ExcelJS.Xlsx['load']>[0]);
    expect(wb.worksheets.map((ws) => ws.name)).toEqual(['Customers', 'How to fill', 'Lists']);
    expect((wb.getWorksheet('Customers')!.getRow(1).values as unknown[]).slice(1, 4)).toEqual(['Customer name', 'GSTIN', 'Short name']);

    const hash = fileHashOf(FILE.buffer);
    expect(
      (await refusal(service.problemFile({ ...SCOPE, fileHash: hash, problems: '[]' }, FILE))).code,
    ).toBe('CUSTOMER_IMPORT_PROBLEMS_INVALID');
    const file = await service.problemFile(
      { ...SCOPE, fileHash: hash, problems: JSON.stringify([{ rowNo: 5, text: 'Mobile "98x" is not a phone number.' }]) },
      FILE,
    );
    expect(file.fileName).toBe('customers-problems.xlsx');
    const pf = new ExcelJS.Workbook();
    await pf.xlsx.load(file.bytes as unknown as Parameters<ExcelJS.Xlsx['load']>[0]);
    const sheet = pf.getWorksheet('Customers')!;
    expect((sheet.getRow(1).values as unknown[]).slice(1, 4)).toEqual(['Problem', 'Row', 'Customer name']);
    expect((sheet.getRow(2).values as unknown[]).slice(1, 3)).toEqual(['Mobile "98x" is not a phone number.', 5]);
    expect(sheet.getRow(2).getCell(3).value).toBe('ZT Bad');
  });

  it('user 05-12: check columns[] end Regional then Loyalty, with no program and a file without them', async () => {
    const data = await build().service.check(SCOPE, FILE);
    expect(data.columns.slice(-11).map((c) => [c.key, c.header, c.inFile])).toEqual([
      ['cusRegionName', 'Regional Name', false],
      ['cusRegionAddr1', 'Regional Address 1', false],
      ['cusRegionAddr2', 'Regional Address 2', false],
      ['cusRegionAddr3', 'Regional Address 3', false],
      ['cusRegionCity', 'Regional City', false],
      ['cusRegionDistrict', 'Regional District', false],
      ['cusRegionStateName', 'Regional State', false],
      ['cusRegionCountry', 'Regional Country', false],
      ['loyaltyPoints', 'Opening points', false],
      ['loyaltyExpiresOn', 'Points expire on', false],
      ['loyaltyCardNo', 'Loyalty card no', false],
    ]);
  });

  it('user 05-12: Tamil regional text survives the check, the save DTO and the problem file', async () => {
    const TFILE = csv([
      'Customer name,Regional Name,Regional City,Mobile',
      'ZT Tamil,முருகன் ஸ்டோர்ஸ்,கோயம்புத்தூர்,9843000011',
      'ZT Tamil Bad,சரவணா,திருச்சி,98x',
    ]);
    const { service } = build();
    const data = await service.check(SCOPE, TFILE);
    expect(data.rows[0]).toMatchObject({
      status: 'READY',
      values: expect.objectContaining({ cusRegionName: 'முருகன் ஸ்டோர்ஸ்', cusRegionCity: 'கோயம்புத்தூர்' }),
    });
    const file = await service.problemFile(
      { ...SCOPE, fileHash: data.fileHash, problems: JSON.stringify([{ rowNo: 3, text: 'Mobile "98x" is not a phone number.' }]) },
      TFILE,
    );
    const pf = new ExcelJS.Workbook();
    await pf.xlsx.load(file.bytes as unknown as Parameters<ExcelJS.Xlsx['load']>[0]);
    const sheet = pf.getWorksheet('Customers')!;
    const headers = (sheet.getRow(1).values as unknown[]).slice(1) as string[];
    const cell = (header: string) => sheet.getRow(2).getCell(headers.indexOf(header) + 1).value;
    expect(cell('Regional Name')).toBe('சரவணா');
    expect(cell('Regional City')).toBe('திருச்சி');
    expect(headers.slice(-3)).toEqual(['Opening points', 'Points expire on', 'Loyalty card no']);
  });

  // Addendum L (05-12): opening loyalty points and the card.
  describe('Addendum L: opening loyalty points', () => {
    const LFILE = csv([
      'Customer name,Mobile,Opening points,Points expire on,Loyalty card no',
      'ZT L1,9843000001,250,,LC-1',
      'ZT L2,9843000002,100.5,31/03/2027,',
      'ZT L3,9843000003,,,LC-2',
      'ZT L4,9843000004,10.123,,lc-2',
      'ZT L5,9843000005,5,01/12/2026,LC-9',
    ]);
    const live = { programs: [PROGRAM], cardHolders: [{ card: 'LC-9', name: 'Old Customer' }] };

    it('the template ALWAYS has the Loyalty block last (user 05-12), Regional before it, with How to fill lines', async () => {
      const headersOf = async (bytes: Buffer) => {
        const wb = new ExcelJS.Workbook();
        await wb.xlsx.load(bytes as unknown as Parameters<ExcelJS.Xlsx['load']>[0]);
        const howTo = wb.getWorksheet('How to fill')!;
        const lines: string[] = [];
        howTo.eachRow((row) => lines.push((row.values as unknown[]).slice(1).join('|')));
        return { headers: (wb.getWorksheet('Customers')!.getRow(1).values as unknown[]).slice(1), lines };
      };
      const withProgram = await headersOf((await build(live).service.template(SCOPE)).bytes);
      expect(withProgram.headers.slice(-3)).toEqual(['Opening points', 'Points expire on', 'Loyalty card no']);
      expect(withProgram.lines.join('\n')).toContain(
        'ZT Gold: for Customer type VIP Parties; points expire 365 days after the import day.',
      );
      expect(withProgram.lines.find((l) => l.startsWith('Points expire on|'))).toContain('dd/mm/yyyy');

      // Review N3: the programs are read with resolveScheme's filters — the importing branch, the
      // business day's weekday, bill type ALL, and a customer scope a new customer can meet.
      const { service: s2, prisma: p2 } = build(live);
      await s2.template(SCOPE);
      const sqlOf = (c: readonly unknown[]) => [...(c[0] as readonly string[])].join('?');
      const call = (p2.$queryRaw.mock.calls as unknown[][]).find((c) => sqlOf(c).includes('lsc_expiry_basis AS basis'))!;
      const sql = sqlOf(call);
      expect(sql).toContain('loyalty_scheme_branch');
      expect(sql).toContain('lsc_valid_weekdays');
      expect(sql).toContain("s.lsc_bill_type = 'ALL'");
      expect(sql).toContain("p.lsp_kind = 'CUSTOMER_GROUP'");
      expect(call.slice(1)).toEqual(expect.arrayContaining([COMPANY, BRANCH, DAY, 'SAT']));

      // User 05-12: no program live at this branch — the block is still there, and How to fill says so.
      const without = await headersOf((await build().service.template(SCOPE)).bytes);
      expect(without.headers.slice(-11)).toEqual([
        'Regional Name', 'Regional Address 1', 'Regional Address 2', 'Regional Address 3', 'Regional City',
        'Regional District', 'Regional State', 'Regional Country',
        'Opening points', 'Points expire on', 'Loyalty card no',
      ]);
      const text = without.lines.join('\n');
      expect(text).toContain(
        'Loyalty||No loyalty program is running at this branch: leave these 3 columns blank, or set one up in Loyalty Programs first.|',
      );
      expect(text).toContain("Regional||The name and address in the regional language, as on the card's Regional tab.|");
      expect(without.lines.find((l) => l.startsWith('Regional City|'))).toBe(
        'Regional City|No|Text in any language, e.g. Tamil. Up to 100 letters.|Left empty.',
      );
    });

    it('check: loyalty per row, the six problems, the points total over the ticked OK rows', async () => {
      const { service, loyaltyLedger } = build(live);
      const data = await service.check(SCOPE, LFILE);

      // L1: the program a new customer of each Customer type would earn under, on the day.
      expect(loyaltyLedger.resolveScheme).toHaveBeenCalledWith(expect.anything(), {
        companyId: COMPANY,
        branchId: BRANCH,
        custId: '00000000-0000-0000-0000-000000000000',
        docDate: DAY,
        billType: 'ALL',
        custGroupId: VIP,
      });
      expect(data.columns.slice(-3).map((c) => c.key)).toEqual(['loyaltyPoints', 'loyaltyExpiresOn', 'loyaltyCardNo']);
      const byRow = new Map(data.rows.map((r) => [r.rowNo, r]));
      expect(byRow.get(2)).toMatchObject({
        status: 'READY',
        loyalty: { points: '250.00', expiresOn: '2027-12-05', cardNo: 'LC-1', schemeId: SCHEME, schemeName: 'ZT Gold' },
        values: { loyaltyPoints: '250.00', loyaltyExpiresOn: '05/12/2027', loyaltyCardNo: 'LC-1' },
        filled: { loyaltyExpiresOn: 'RULE', cusAllowLoyalty: 'LOYALTY' },
      });
      expect(byRow.get(3)).toMatchObject({
        status: 'READY',
        loyalty: { points: '100.50', expiresOn: '2027-03-31', cardNo: null, schemeId: SCHEME },
      });
      const codes = (rowNo: number) => byRow.get(rowNo)!.problems.map((p) => [p.code, p.params]);
      expect(codes(4)).toEqual([['CUSTOMER_IMPORT_CARD_TWICE_IN_FILE', { column: 'Loyalty card no', row: '5' }]]);
      expect(codes(5)).toEqual([
        ['CUSTOMER_IMPORT_POINTS_INVALID', { column: 'Opening points', value: '10.123' }],
        ['CUSTOMER_IMPORT_CARD_TWICE_IN_FILE', { column: 'Loyalty card no', row: '4' }],
      ]);
      expect(codes(6)).toEqual([
        ['CUSTOMER_IMPORT_CARD_IN_USE', { column: 'Loyalty card no', card: 'LC-9', holder: 'Old Customer' }],
        ['CUSTOMER_IMPORT_EXPIRY_INVALID', { column: 'Points expire on', value: '01/12/2026', date: '05/12/2026' }],
      ]);
      expect(byRow.get(6)!.marks).toMatchObject({ loyaltyCardNo: 'ERROR', loyaltyExpiresOn: 'ERROR' });
      expect(data.loyaltyPoints).toBe('350.50');
    });

    it('check: points or a card with no program covering the customer is an Error (L6)', async () => {
      const { service, loyaltyLedger } = build({ programs: [] });
      const data = await service.check(SCOPE, LFILE);

      expect(loyaltyLedger.resolveScheme).not.toHaveBeenCalled();
      // The block is always in the grid (user 05-12), program or not.
      expect(data.columns.slice(-3).map((c) => c.key)).toEqual(['loyaltyPoints', 'loyaltyExpiresOn', 'loyaltyCardNo']);
      expect(data.rows.find((r) => r.rowNo === 2)).toMatchObject({
        status: 'ERROR',
        loyalty: { points: '250.00', expiresOn: null, cardNo: 'LC-1', schemeId: null, schemeName: null },
        problems: [expect.objectContaining({ code: 'CUSTOMER_IMPORT_NO_LOYALTY_SCHEME', field: 'loyaltyPoints' })],
      });
      expect(data.rows.find((r) => r.rowNo === 4)!.problems.map((p) => p.code)).toEqual([
        'CUSTOMER_IMPORT_CARD_TWICE_IN_FILE',
        'CUSTOMER_IMPORT_NO_LOYALTY_SCHEME',
      ]);
      expect(data.loyaltyPoints).toBe('0.00');
    });

    it('import: the wallet and ONE opening inside the row\'s save, keyed on file + row (the same-wallet guard), the History note', async () => {
      const { service, customerService, loyaltyLedger, tx } = build(live);
      const hash = fileHashOf(LFILE.buffer);
      const data = await service.run({ ...SCOPE, fileHash: hash, rows: '2,3,4' }, LFILE);

      expect(data.results).toEqual([
        {
          rowNo: 2,
          status: 'ADDED',
          cusId: 'new-ZT L1',
          cusName: 'ZT L1',
          loyalty: { memberId: 'member-1', points: '250.00', expiresOn: '2027-12-05', cardNo: 'LC-1' },
        },
        {
          rowNo: 3,
          status: 'ADDED',
          cusId: 'new-ZT L2',
          cusName: 'ZT L2',
          loyalty: { memberId: 'member-1', points: '100.50', expiresOn: '2027-03-31', cardNo: null },
        },
        { rowNo: 4, status: 'NOT_ADDED', problems: [expect.objectContaining({ code: 'CUSTOMER_IMPORT_CARD_TWICE_IN_FILE' })] },
      ]);
      // User 05-12: a blank Allow loyalty on a row with points / a card saves Yes.
      expect(customerService.save.mock.calls[0][0].cusAllowLoyalty).toBe(true);
      expect(customerService.save.mock.calls[0][1].auditNote).toBe(
        'Imported from customers.csv, row 2 · Opening points 250 (expire 05/12/2027) · card LC-1',
      );
      expect(customerService.save.mock.calls[1][1].auditNote).toBe(
        'Imported from customers.csv, row 3 · Opening points 100.5 (expire 31/03/2027)',
      );
      expect(loyaltyLedger.enrol).toHaveBeenCalledWith(tx, {
        companyId: COMPANY,
        branchId: BRANCH,
        accYear: '2026-2027',
        custId: 'new-ZT L1',
        enrolledOn: DAY,
        schemeId: SCHEME,
        cardNo: 'LC-1',
        createdBy: 'VKPOS',
      });
      expect(loyaltyLedger.opening).toHaveBeenNthCalledWith(1, tx, {
        companyId: COMPANY,
        branchId: BRANCH,
        accYear: '2026-2027',
        memberId: 'member-1',
        schemeId: SCHEME,
        points: 250,
        txnDate: DAY,
        // Blank: opening() takes the program's rule (the same lotExpiry the check showed).
        expiresOn: null,
        srcKey: `CUSTOMER_IMPORT|${hash}|row 2`,
        srcRefno: 'customers.csv row 2',
        remarks: 'Opening points (Customer Import)',
        userId: USER,
        deviceId: null,
        createdBy: 'VKPOS',
      });
      expect(loyaltyLedger.opening.mock.calls[1][1]).toMatchObject({ points: 100.5, expiresOn: '2027-03-31' });
    });

    it('import: a card only opens the wallet with no opening row (L7)', async () => {
      const { service, loyaltyLedger } = build(live);
      const file = csv(['Customer name,Mobile,Opening points,Loyalty card no', 'ZT Card Only,9843000011,,LC-77']);
      const data = await service.run({ ...SCOPE, fileHash: fileHashOf(file.buffer), rows: '2' }, file);

      expect(data.results[0]).toMatchObject({ status: 'ADDED', loyalty: { points: null, cardNo: 'LC-77' } });
      expect(loyaltyLedger.enrol).toHaveBeenCalledTimes(1);
      expect(loyaltyLedger.opening).not.toHaveBeenCalled();
    });

    it('import: a failing opening fails the whole row (the customer rolls back with it)', async () => {
      const { service, loyaltyLedger } = build(live);
      loyaltyLedger.opening.mockRejectedValueOnce(new Error('partition missing'));
      const data = await service.run({ ...SCOPE, fileHash: fileHashOf(LFILE.buffer), rows: '2' }, LFILE);

      expect(data.results).toEqual([
        { rowNo: 2, status: 'NOT_ADDED', problems: [expect.objectContaining({ code: 'CUSTOMER_IMPORT_ROW_FAILED', message: 'partition missing' })] },
      ]);
    });

    it('import: a card taken since the check (ux_lmb_card_no) is CARD_IN_USE with its holder', async () => {
      const { service, loyaltyLedger } = build({ ...live, cardHolders: [] });
      loyaltyLedger.enrol.mockImplementationOnce(() => {
        const error = Object.assign(new Error('Raw query failed. Code: `23505`.'), {
          code: 'P2010',
          meta: { code: '23505', message: 'Key (lmb_comp_id, upper((lmb_card_no)::text))=(x, LC-1) already exists.' },
        });
        return Promise.reject(error);
      });
      const data = await service.run({ ...SCOPE, fileHash: fileHashOf(LFILE.buffer), rows: '2' }, LFILE);

      expect(data.results[0]).toMatchObject({
        status: 'NOT_ADDED',
        problems: [expect.objectContaining({ code: 'CUSTOMER_IMPORT_CARD_IN_USE', field: 'loyaltyCardNo', column: 'Loyalty card no' })],
      });
    });
  });
});
