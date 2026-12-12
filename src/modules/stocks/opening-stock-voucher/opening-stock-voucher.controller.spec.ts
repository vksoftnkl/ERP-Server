import { HttpException } from '@nestjs/common';
import { TxnStatusDocType } from 'src/common/txn-status-log/txn-status-log.helper';
import type { StockVoucherService } from '../stock-voucher/stock-voucher.service';
import type {
  StockVoucherCancelResult,
  StockVoucherImportResult,
  StockVoucherLineProblem,
  StockVoucherPostResult,
  StockVoucherSaveResult,
  StockVoucherTypeRules,
} from '../stock-voucher/types/stock-voucher.types';
import { StockErrorCode } from '../types/stock-error-codes';
import type { SaveOpeningStockVoucherDto } from './dto/save-opening-stock-voucher.dto';
import type { OpeningStockLookupService } from './opening-stock-lookup.service';
import { OpeningStockVoucherController } from './opening-stock-voucher.controller';
import type { OpeningStockItemLookup } from './types/opening-stock-lookup.types';

const SVH_ID = '019c6f6c-be87-7a11-8905-36092c46fe10';
const COMPANY_ID = '019c6f6c-be87-7a11-8905-36092c46fe01';
const BRANCH_ID = '019c6f6c-be87-7a11-8905-36092c46fe02';
const ITEM_ID = '019c6f6c-be87-7a11-8905-36092c46fe05';
const USER_ID = '019c6f6c-be87-7a11-8905-36092c46fe09';
const ACC_YEAR = '2026-2027';

const REF = { svhId: SVH_ID, accYear: ACC_YEAR, companyId: COMPANY_ID, branchId: BRANCH_ID };

const problem = (lineNo: number, text: string | null): StockVoucherLineProblem =>
  ({ lineNo, problem: text }) as unknown as StockVoucherLineProblem;

/** The status and body of the HttpException a call was refused with. */
async function refusalOf(promise: Promise<unknown>): Promise<{ status: number; body: unknown }> {
  const error = await promise.then(
    () => {
      throw new Error('expected the call to be refused');
    },
    (caught: unknown) => caught,
  );
  if (!(error instanceof HttpException)) throw error;
  return { status: error.getStatus(), body: error.getResponse() };
}

describe('OpeningStockVoucherController', () => {
  let service: {
    save: jest.Mock;
    getById: jest.Mock;
    validate: jest.Mock;
    post: jest.Mock;
    cancel: jest.Mock;
    importLines: jest.Mock;
    reconcile: jest.Mock;
    validateDates: jest.Mock;
  };
  let lookup: { lookupItem: jest.Mock };
  let controller: OpeningStockVoucherController;
  /** menu 44 rights of the caller (P2-2 Q5): all granted unless a test takes one away. */
  let rights: Record<string, boolean>;
  const prisma = {
    $queryRaw: jest.fn(async () => [{
      um_can_view: rights.view, um_can_create: rights.create, um_can_edit: rights.edit, um_can_delete: false, um_can_print: false, um_can_export: false,
      um_can_post: rights.post, um_can_cancel: rights.cancel, um_can_amend: false, um_can_override: false, um_can_retender: false,
    }]),
  };

  beforeEach(() => {
    service = {
      save: jest.fn(),
      getById: jest.fn().mockResolvedValue({ header: { svhId: SVH_ID }, lines: [] }),
      validate: jest.fn(),
      post: jest.fn(),
      cancel: jest.fn(),
      importLines: jest.fn(),
      reconcile: jest.fn().mockResolvedValue({ items: [], meta: { limit: 200, offset: 0 } }),
      validateDates: jest.fn().mockResolvedValue([]),
    };
    lookup = { lookupItem: jest.fn() };
    rights = { view: true, create: true, edit: true, post: true, cancel: true };
    controller = new OpeningStockVoucherController(
      service as unknown as StockVoucherService,
      lookup as unknown as OpeningStockLookupService,
      prisma as never,
      { getUserId: () => USER_ID } as never,
    );
  });

  // ── menu 44 rights (txn date rule P2-2, owner Q5) ───────────────────────────
  describe('rights on menu 44', () => {
    it('a save of a new opening needs Create; with status POSTED also Post (403 OPS_RIGHT_POST)', async () => {
      service.save.mockResolvedValue({ header: {}, lines: [], rowsPosted: null });
      rights.post = false;
      await controller.save({ header: {}, lines: [] } as unknown as SaveOpeningStockVoucherDto);
      const refusal = await refusalOf(controller.save({ header: { status: 'POSTED' }, lines: [] } as unknown as SaveOpeningStockVoucherDto));
      expect(refusal.status).toBe(403);
      expect((refusal.body as { errors: { code: string }[] }).errors[0].code).toBe('OPS_RIGHT_POST');
    });
    it('an edit (svhId sent) needs Edit; cancel needs Cancel; the reads need View', async () => {
      rights.edit = false;
      expect((await refusalOf(controller.save({ header: { svhId: SVH_ID }, lines: [] } as unknown as SaveOpeningStockVoucherDto))).status).toBe(403);
      rights.cancel = false;
      expect(((await refusalOf(controller.cancel({ ...REF, reason: 'x' } as never))).body as { errors: { code: string }[] }).errors[0].code).toBe('OPS_RIGHT_CANCEL');
      rights.view = false;
      expect(((await refusalOf(controller.load(REF as never))).body as { errors: { code: string }[] }).errors[0].code).toBe('OPS_RIGHT_VIEW');
      expect(service.save).not.toHaveBeenCalled();
    });
  });

  /** The rule record handed to the service on its first call of `method`. */
  const rulesOf = (method: jest.Mock): StockVoucherTypeRules =>
    (method.mock.calls[0] as [StockVoucherTypeRules])[0];

  // ── the rule record ───────────────────────────────────────────────────────
  describe('the route pins OPENING', () => {
    it('hands the service the opening record, whatever the payload says', async () => {
      service.save.mockResolvedValue({ header: {}, lines: [], rowsPosted: null });

      await controller.save({
        header: { voucherType: 'OPENING' },
        lines: [],
      } as unknown as SaveOpeningStockVoucherDto);

      const rules = rulesOf(service.save);
      expect(rules).toMatchObject({
        voucherType: 'OPENING',
        typeCode: 'OPN',
        refnoVchrTypeId: 1,
        isInward: true,
        requiresToGodown: true,
        requiresFromGodown: false,
        ledgerTxnTypes: ['OPENING'],
        quantityMode: 'QTY',
        allowsCount: false,
        allowsToBranch: false,
        statusDocType: TxnStatusDocType.OPENING_STOCK,
        postShape: 'SIMPLE',
      });
    });

    it('names the transfer and repack families it refuses, rather than merely omitting them', async () => {
      service.post.mockResolvedValue({ rowsPosted: 1 });

      await controller.post(REF);

      expect(rulesOf(service.post).refuseTypes).toEqual([
        'TRANSFER_IN',
        'TRANSFER_OUT',
        'REPACK_IN',
        'REPACK_OUT',
      ]);
    });
  });

  // ── item-lookup ───────────────────────────────────────────────────────────
  describe('lookupItem', () => {
    const query = {
      companyId: COMPANY_ID,
      branchId: BRANCH_ID,
      itemId: ITEM_ID,
      onDate: '2026-04-01',
    };

    it('fills the line and says so', async () => {
      const item = { itemId: ITEM_ID, itemName: 'Milk 500ml', alreadyOpened: false };
      lookup.lookupItem.mockResolvedValue(item as unknown as OpeningStockItemLookup);

      await expect(controller.lookupItem(query)).resolves.toEqual({
        success: true,
        message: 'Item fetched successfully',
        data: item,
      });
      expect(lookup.lookupItem).toHaveBeenCalledWith(query);
    });

    it('answers without any menu-44 right: the picker is shared by the purchase / stock screens (review 12-12 B1)', async () => {
      rights.view = false;
      rights.create = false;
      rights.edit = false;
      lookup.lookupItem.mockResolvedValue({ itemId: ITEM_ID, itemName: 'Milk 500ml', alreadyOpened: false } as unknown as OpeningStockItemLookup);
      await expect(controller.lookupItem(query)).resolves.toMatchObject({ success: true });
      expect(lookup.lookupItem).toHaveBeenCalledWith(query);
    });

    it('puts the already-opened warning in the message as well as the flag', async () => {
      lookup.lookupItem.mockResolvedValue({
        itemId: ITEM_ID,
        itemName: 'Milk 500ml',
        alreadyOpened: true,
      } as unknown as OpeningStockItemLookup);

      const response = await controller.lookupItem(query);

      expect(response.message).toBe('Milk 500ml already has an opening in this branch this year');
      expect(response.data.alreadyOpened).toBe(true);
    });
  });

  // ── create ────────────────────────────────────────────────────────────────
  describe('save', () => {
    it.each([
      ['a new draft', undefined, null, 'Opening stock created successfully'],
      ['an edited draft', SVH_ID, null, 'Opening stock updated successfully'],
      [
        'a new document saved and posted',
        undefined,
        4,
        'Opening stock created and posted successfully — 4 ledger rows',
      ],
      [
        'an edited document saved and posted',
        SVH_ID,
        0,
        'Opening stock updated and posted successfully — 0 ledger rows',
      ],
    ])('words %s', async (_label, svhId, rowsPosted, message) => {
      const result = { header: { svhId: SVH_ID }, lines: [], rowsPosted };
      service.save.mockResolvedValue(result as unknown as StockVoucherSaveResult);
      const dto = { header: { svhId }, lines: [] } as unknown as SaveOpeningStockVoucherDto;

      await expect(controller.save(dto)).resolves.toEqual({ success: true, message, data: result });
      expect(service.save).toHaveBeenCalledWith(expect.anything(), dto);
    });
  });

  // ── get / validate ────────────────────────────────────────────────────────
  it('loads one document by its scope and id', async () => {
    await expect(controller.load(REF)).resolves.toEqual({
      success: true,
      message: 'Opening stock fetched successfully',
      data: { header: { svhId: SVH_ID }, lines: [] },
    });
    expect(service.getById).toHaveBeenCalledWith(
      expect.objectContaining({ voucherType: 'OPENING' }),
      SVH_ID,
      ACC_YEAR,
      COMPANY_ID,
      BRANCH_ID,
    );
  });

  describe('validate', () => {
    it('counts the lines that have problems', async () => {
      const rows = [problem(1, null), problem(2, 'lot is held'), problem(3, 'no cost')];
      service.validate.mockResolvedValue(rows);

      await expect(controller.validate(REF, {})).resolves.toEqual({
        success: true,
        message: '2 of 3 lines have problems',
        data: rows,
        dateRefusals: [],
      });
      expect(service.validate).toHaveBeenCalledWith(
        expect.objectContaining({ voucherType: 'OPENING' }),
        SVH_ID,
        ACC_YEAR,
        COMPANY_ID,
        BRANCH_ID,
      );
    });

    it('says every line is clean when none has a problem', async () => {
      service.validate.mockResolvedValue([problem(1, null), problem(2, null)]);

      await expect(controller.validate(REF, {})).resolves.toMatchObject({
        message: 'All 2 lines are clean',
      });
    });

    it('P2-2: lists the date refusals beside the lines, and says so first in the message', async () => {
      service.validate.mockResolvedValue([problem(1, null)]);
      const refusal = { field: 'docDate', code: 'TXN_DATE_BOOKS_LOCKED', message: 'locked', params: { date: '01/04/2026', lockDate: '01/04/2026', firstDate: '02/04/2026' } };
      service.validateDates.mockResolvedValue([refusal]);
      const out = await controller.validate(REF, {});
      expect(out.message).toBe('1 date problem(s); All 1 lines are clean');
      expect(out.dateRefusals).toEqual([expect.objectContaining(refusal)]);
    });
  });

  // ── post / cancel ─────────────────────────────────────────────────────────
  it('posts as the user the body names and reports the ledger rows', async () => {
    const result = { header: { svhId: SVH_ID }, lines: [], rowsPosted: 7 };
    service.post.mockResolvedValue(result as unknown as StockVoucherPostResult);

    await expect(controller.post({ ...REF, userId: USER_ID })).resolves.toEqual({
      success: true,
      message: 'Opening stock posted successfully — 7 ledger rows',
      data: result,
    });
    expect(service.post).toHaveBeenCalledWith(
      expect.objectContaining({ voucherType: 'OPENING' }),
      SVH_ID,
      ACC_YEAR,
      COMPANY_ID,
      BRANCH_ID,
      USER_ID,
    );
  });

  describe('cancel', () => {
    it('counts the reversal rows of a POSTED opening, and passes the reason through', async () => {
      service.cancel.mockResolvedValue({ rowsReversed: 3 } as unknown as StockVoucherCancelResult);

      const response = await controller.cancel({ ...REF, reason: 'wrong godown' });

      expect(response.message).toBe('Opening stock cancelled successfully — 3 reversal rows');
      expect(service.cancel).toHaveBeenCalledWith(
        expect.objectContaining({ voucherType: 'OPENING' }),
        SVH_ID,
        ACC_YEAR,
        'wrong godown',
        COMPANY_ID,
        BRANCH_ID,
        undefined,
      );
    });

    it('does not report a cancelled DRAFT as 0 reversal rows', async () => {
      service.cancel.mockResolvedValue({ rowsReversed: 0 } as unknown as StockVoucherCancelResult);

      await expect(controller.cancel({ ...REF, reason: 'abandoned' })).resolves.toMatchObject({
        message:
          'Opening stock cancelled successfully — no stock had moved, so nothing was reversed',
      });
    });
  });

  // ── import ────────────────────────────────────────────────────────────────
  describe('import', () => {
    const importResult = (problems: StockVoucherLineProblem[], linesImported: number) =>
      ({ linesImported, problems }) as unknown as StockVoucherImportResult;

    it('hands the decoded CSV to the ordinary save path, scoped to the existing draft', async () => {
      service.importLines.mockResolvedValue(importResult([problem(1, null)], 1));
      const csv = 'item_code,unit_name,qty,cost_rate\nMILK,PCS,10,28\n';

      const response = await controller.import(
        { ...REF, userId: USER_ID },
        { buffer: Buffer.from(csv, 'utf8'), originalname: 'opening.csv' },
      );

      expect(response.message).toBe('1 lines imported, all clean');
      expect(service.importLines).toHaveBeenCalledWith(
        expect.objectContaining({ voucherType: 'OPENING' }),
        SVH_ID,
        ACC_YEAR,
        COMPANY_ID,
        BRANCH_ID,
        csv,
        USER_ID,
      );
    });

    it('counts the imported lines that have problems', async () => {
      service.importLines.mockResolvedValue(
        importResult([problem(1, null), problem(2, 'unknown unit'), problem(3, 'no cost')], 3),
      );

      const response = await controller.import(REF, { buffer: Buffer.from('x') });

      expect(response.message).toBe('3 lines imported; 2 have problems');
    });

    it.each([
      ['no file part at all', undefined],
      ['an empty file', { buffer: Buffer.alloc(0) }],
    ])('refuses %s before reading anything', async (_label, file) => {
      const refusal = await refusalOf(controller.import(REF, file));

      expect(refusal).toEqual({
        status: 400,
        body: {
          success: false,
          message: 'No file uploaded',
          errors: [
            {
              field: 'file',
              code: StockErrorCode.IMPORT_FILE_MISSING,
              message: 'Attach the CSV as the "file" part of the form.',
            },
          ],
        },
      });
      expect(service.importLines).not.toHaveBeenCalled();
    });

    it('refuses a file over 5MB and says how big it was', async () => {
      const refusal = await refusalOf(
        controller.import(REF, { buffer: Buffer.alloc(5 * 1024 * 1024 + 1) }),
      );

      expect(refusal).toEqual({
        status: 400,
        body: {
          success: false,
          message: 'File too large',
          errors: [
            {
              field: 'file',
              code: StockErrorCode.IMPORT_FILE_TOO_LARGE,
              message: 'The file is 5120KB; the limit is 5MB.',
            },
          ],
        },
      });
      expect(service.importLines).not.toHaveBeenCalled();
    });

    it('accepts a file of exactly 5MB', async () => {
      service.importLines.mockResolvedValue(importResult([], 0));

      await expect(
        controller.import(REF, { buffer: Buffer.alloc(5 * 1024 * 1024, 'a') }),
      ).resolves.toMatchObject({ success: true });
    });
  });

  // ── reconcile ─────────────────────────────────────────────────────────────
  it('pages the reconciliation with the limit and offset sent', async () => {
    await expect(
      controller.reconcile({
        companyId: COMPANY_ID,
        branchId: BRANCH_ID,
        accYear: ACC_YEAR,
        limit: 50,
        offset: 100,
      }),
    ).resolves.toMatchObject({
      success: true,
      message: 'Opening reconciliation fetched successfully',
    });
    expect(service.reconcile).toHaveBeenCalledWith(
      expect.objectContaining({ voucherType: 'OPENING' }),
      COMPANY_ID,
      BRANCH_ID,
      ACC_YEAR,
      50,
      100,
    );
  });
});
