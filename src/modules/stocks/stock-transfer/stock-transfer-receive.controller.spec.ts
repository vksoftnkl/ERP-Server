import { ForbiddenException } from '@nestjs/common';
import type { RequestContextService } from 'src/common/request-context/request-context.service';
import { TxnStatusDocType } from 'src/common/txn-status-log/txn-status-log.helper';
import type { PrismaService } from 'src/database/prisma/prisma.service';
import type { StockVoucherService } from '../stock-voucher/stock-voucher.service';
import type { SaveStockTransferReceiveDto } from './dto/save-stock-transfer-receive.dto';
import {
  BRANCH_INWARD_MENU_ID,
  StockTransferReceiveController,
  TRANSFER_IN_RULES,
} from './stock-transfer-receive.controller';
import { BRANCH_OUTWARD_MENU_ID } from './stock-transfer.controller';
import type { StockTransferService } from './stock-transfer.service';

const IN_ID = '01000000-0000-7000-8000-0000000000f2';
const OUT_ID = '01000000-0000-7000-8000-0000000000f1';
const COMPANY_ID = '01000000-0000-7000-8000-0000000000c1';
const BRANCH_B = '01000000-0000-7000-8000-0000000000b2';
const REASON_ID = '01000000-0000-7000-8000-0000000000e9';
const USER_ID = '01000000-0000-7000-8000-0000000000a1';
const ACC_YEAR = '2026-2027';

const REF = { svhId: IN_ID, accYear: ACC_YEAR, companyId: COMPANY_ID, branchId: BRANCH_B };

const RIGHT_FLAGS = [
  'um_can_view',
  'um_can_create',
  'um_can_edit',
  'um_can_delete',
  'um_can_print',
  'um_can_export',
  'um_can_post',
  'um_can_cancel',
  'um_can_amend',
  'um_can_override',
  'um_can_retender',
] as const;
type RightFlag = (typeof RIGHT_FLAGS)[number];
/** A user_menus row with exactly `granted` set. */
const rowWith = (...granted: RightFlag[]) =>
  Object.fromEntries(RIGHT_FLAGS.map((flag) => [flag, granted.includes(flag)]));

describe('StockTransferReceiveController', () => {
  let transfers: {
    getReceipt: jest.Mock;
    inbound: jest.Mock;
    prefill: jest.Mock;
    saveReceive: jest.Mock;
    receive: jest.Mock;
    settleShort: jest.Mock;
  };
  let vouchers: { softDelete: jest.Mock };
  let controller: StockTransferReceiveController;
  /** The caller's user_menus rows by menu: every right on 192 and 193 unless a test narrows it. */
  let rowsByMenu: Record<number, Record<string, boolean>>;
  let rightsRead: jest.Mock;
  let userId: string | null;
  const menusRead = () => rightsRead.mock.calls.map((call) => (call as unknown[])[2] as number);

  beforeEach(() => {
    rowsByMenu = {
      [BRANCH_INWARD_MENU_ID]: rowWith(...RIGHT_FLAGS),
      [BRANCH_OUTWARD_MENU_ID]: rowWith(...RIGHT_FLAGS),
    };
    userId = USER_ID;
    rightsRead = jest.fn(async (_sql: unknown, _user: unknown, menuId: number) =>
      rowsByMenu[menuId] ? [rowsByMenu[menuId]] : [],
    );
    transfers = {
      getReceipt: jest.fn(),
      inbound: jest.fn(),
      prefill: jest.fn(),
      saveReceive: jest.fn(),
      receive: jest.fn(),
      settleShort: jest.fn(),
    };
    vouchers = { softDelete: jest.fn() };
    controller = new StockTransferReceiveController(
      transfers as unknown as StockTransferService,
      vouchers as unknown as StockVoucherService,
      { $queryRaw: rightsRead } as unknown as PrismaService,
      { getUserId: () => userId } as unknown as RequestContextService,
    );
  });

  // ── Branch Inward (owner 13-12): menu 193 by action; settle-short Post on 192 ──
  describe('rights', () => {
    /** The first error detail of a 403. */
    const refusal = async (promise: Promise<unknown>) => {
      const error = await promise.then(
        () => {
          throw new Error('expected a refusal');
        },
        (e: unknown) => e,
      );
      expect(error).toBeInstanceOf(ForbiddenException);
      return (error as ForbiddenException).getResponse() as {
        errors: { field: string; code: string; message: string }[];
      };
    };
    const saveBody = (header: Record<string, unknown> = {}) =>
      ({
        header: { accYear: ACC_YEAR, companyId: COMPANY_ID, branchId: BRANCH_B, ...header },
        lines: [],
      }) as unknown as SaveStockTransferReceiveDto;

    beforeEach(() => {
      transfers.inbound.mockResolvedValue({ items: [], meta: { limit: 100, offset: 0, count: 0 } });
      transfers.getReceipt.mockResolvedValue({ header: { svhId: IN_ID }, lines: [], transit: [] });
      transfers.prefill.mockResolvedValue({ outVoucher: { refno: 'TRF/1' }, rows: [] });
      transfers.saveReceive.mockResolvedValue({ header: { svhId: IN_ID }, lines: [] });
      transfers.receive.mockResolvedValue({
        inVoucher: { ledgerRows: 1 },
        outVoucher: { refno: 'TRF/1', closed: true },
      });
      transfers.settleShort.mockResolvedValue({
        outVoucher: { refno: 'TRF/1' },
        shortQty: '1',
        shortValue: '10',
      });
      vouchers.softDelete.mockResolvedValue({ svhId: IN_ID, deleted: true });
    });

    it.each([
      ['inbound', 'um_can_view', () => controller.inbound({ companyId: COMPANY_ID, branchId: BRANCH_B } as never)],
      ['load', 'um_can_view', () => controller.load(REF)],
      ['prefill', 'um_can_view', () => controller.prefill({ companyId: COMPANY_ID, branchId: BRANCH_B, outVoucherId: OUT_ID, accYear: ACC_YEAR } as never)],
      ['save (new)', 'um_can_create', () => controller.save(saveBody())],
      ['save (existing)', 'um_can_edit', () => controller.save(saveBody({ svhId: IN_ID }))],
      ['post', 'um_can_post', () => controller.post(REF)],
      ['delete', 'um_can_delete', () => controller.remove(REF)],
    ] as const)('%s needs %s on menu 193 alone', async (_route, flag, call) => {
      rowsByMenu = { [BRANCH_INWARD_MENU_ID]: rowWith(flag) };

      await expect(call()).resolves.toMatchObject({ success: true });
      expect(new Set(menusRead())).toEqual(new Set([BRANCH_INWARD_MENU_ID]));
    });

    it.each([
      ['inbound', 'TRF_RIGHT_VIEW', () => controller.inbound({ companyId: COMPANY_ID, branchId: BRANCH_B } as never)],
      ['load', 'TRF_RIGHT_VIEW', () => controller.load(REF)],
      ['prefill', 'TRF_RIGHT_VIEW', () => controller.prefill({ companyId: COMPANY_ID, branchId: BRANCH_B, outVoucherId: OUT_ID, accYear: ACC_YEAR } as never)],
      ['save (new)', 'TRF_RIGHT_CREATE', () => controller.save(saveBody())],
      ['save (existing)', 'TRF_RIGHT_EDIT', () => controller.save(saveBody({ svhId: IN_ID }))],
      ['post', 'TRF_RIGHT_POST', () => controller.post(REF)],
      ['delete', 'TRF_RIGHT_DELETE', () => controller.remove(REF)],
    ] as const)('%s without it: 403 %s naming menu 193, nothing read or written', async (_route, code, call) => {
      // every right on Godown Transfer and Branch Outward: neither stands in for Branch Inward
      rowsByMenu = { 41: rowWith(...RIGHT_FLAGS), [BRANCH_OUTWARD_MENU_ID]: rowWith(...RIGHT_FLAGS) };

      const body = await refusal(call());

      expect(body.errors[0]).toMatchObject({ field: 'userId', code });
      expect(body.errors[0].message).toContain('menu 193');
      expect(transfers.inbound).not.toHaveBeenCalled();
      expect(transfers.getReceipt).not.toHaveBeenCalled();
      expect(transfers.prefill).not.toHaveBeenCalled();
      expect(transfers.saveReceive).not.toHaveBeenCalled();
      expect(transfers.receive).not.toHaveBeenCalled();
      expect(vouchers.softDelete).not.toHaveBeenCalled();
    });

    it.each([[{ post: true }], [{ status: 'POSTED' }]])(
      'a save that also posts (%p) needs Post on 193 too',
      async (posting) => {
        rowsByMenu = { [BRANCH_INWARD_MENU_ID]: rowWith('um_can_create') };

        const body = await refusal(controller.save(saveBody(posting)));

        expect(body.errors[0]).toMatchObject({ code: 'TRF_RIGHT_POST' });
        expect(body.errors[0].message).toContain('post a branch inward');
        expect(transfers.saveReceive).not.toHaveBeenCalled();

        rowsByMenu = { [BRANCH_INWARD_MENU_ID]: rowWith('um_can_create', 'um_can_post') };
        await expect(controller.save(saveBody(posting))).resolves.toMatchObject({ success: true });
      },
    );

    it('settle-short is the sender\'s: Post on 192, as the despatch — 193 does not count', async () => {
      const dto = { svhId: OUT_ID, accYear: ACC_YEAR, companyId: COMPANY_ID, branchId: BRANCH_B, reasonId: REASON_ID } as never;
      rowsByMenu = { [BRANCH_INWARD_MENU_ID]: rowWith(...RIGHT_FLAGS), [BRANCH_OUTWARD_MENU_ID]: rowWith('um_can_view') };

      const body = await refusal(controller.settleShort(dto));

      expect(body.errors[0]).toMatchObject({ field: 'userId', code: 'TRF_RIGHT_POST' });
      expect(body.errors[0].message).toContain('menu 192');
      expect(transfers.settleShort).not.toHaveBeenCalled();

      rowsByMenu = { [BRANCH_OUTWARD_MENU_ID]: rowWith('um_can_post') };
      await expect(controller.settleShort(dto)).resolves.toMatchObject({ success: true });
      expect(transfers.settleShort).toHaveBeenCalledTimes(1);
    });

    it('no user in the request context: 403, no rights read', async () => {
      userId = null;

      const body = await refusal(controller.load(REF));

      expect(body.errors[0]).toMatchObject({ code: 'TRF_RIGHT_VIEW' });
      expect(rightsRead).not.toHaveBeenCalled();
    });
  });

  // ── the rule record ───────────────────────────────────────────────────────
  it('describes a receipt: inward, TRANSFER_IN shape, and it never leaves the branch', () => {
    expect(TRANSFER_IN_RULES).toMatchObject({
      voucherType: 'TRANSFER_IN',
      typeCode: 'TRI',
      isInward: true,
      postShape: 'TRANSFER_IN',
      ledgerTxnTypes: ['TRANSFER_IN'],
      allowsToBranch: false,
      allowsCount: false,
      statusDocType: TxnStatusDocType.STOCK_TRANSFER,
      refuseTypes: ['OPENING', 'PHYSICAL', 'TRANSFER_OUT', 'REPACK_IN', 'REPACK_OUT'],
    });
  });

  // ── inbound ───────────────────────────────────────────────────────────────
  describe('inbound', () => {
    it('pages 100 from the start unless told otherwise', async () => {
      transfers.inbound.mockResolvedValue({ items: [], meta: { limit: 100, offset: 0, count: 4 } });

      await expect(
        controller.inbound({ companyId: COMPANY_ID, branchId: BRANCH_B } as never),
      ).resolves.toMatchObject({
        success: true,
        message: '4 consignments in transit to this branch',
      });
      expect(transfers.inbound).toHaveBeenCalledWith(COMPANY_ID, BRANCH_B, 100, 0);
    });

    it('passes the paging it was sent', async () => {
      transfers.inbound.mockResolvedValue({ items: [], meta: { limit: 10, offset: 20, count: 0 } });

      await controller.inbound({
        companyId: COMPANY_ID,
        branchId: BRANCH_B,
        limit: 10,
        offset: 20,
      } as never);

      expect(transfers.inbound).toHaveBeenCalledWith(COMPANY_ID, BRANCH_B, 10, 20);
    });
  });

  // ── prefill ───────────────────────────────────────────────────────────────
  it('prefills from what is still owed and names the despatch', async () => {
    const prefill = { outVoucher: { refno: 'TRF/2026-2027/TILL-01/2' }, rows: [{}, {}] };
    transfers.prefill.mockResolvedValue(prefill);

    await expect(
      controller.prefill({
        companyId: COMPANY_ID,
        branchId: BRANCH_B,
        outVoucherId: OUT_ID,
        accYear: ACC_YEAR,
      } as never),
    ).resolves.toEqual({
      success: true,
      message: '2 lines still to receive against TRF/2026-2027/TILL-01/2',
      data: prefill,
    });
    expect(transfers.prefill).toHaveBeenCalledWith(COMPANY_ID, BRANCH_B, OUT_ID, ACC_YEAR);
  });

  // ── save ──────────────────────────────────────────────────────────────────
  it.each([
    ['a new receipt', undefined, 'Transfer receipt created successfully'],
    ['an edited receipt', IN_ID, 'Transfer receipt updated successfully'],
  ])('saves %s through the receipt checks', async (_label, svhId, message) => {
    const doc = { header: { svhId: IN_ID }, lines: [] };
    transfers.saveReceive.mockResolvedValue(doc);
    const dto = { header: { svhId }, lines: [] } as unknown as SaveStockTransferReceiveDto;

    await expect(controller.save(dto)).resolves.toEqual({ success: true, message, data: doc });
    expect(transfers.saveReceive).toHaveBeenCalledWith(TRANSFER_IN_RULES, dto);
  });

  // ── post ──────────────────────────────────────────────────────────────────
  describe('post', () => {
    const received = (closed: boolean) => ({
      inVoucher: { ledgerRows: 2 },
      outVoucher: { refno: 'TRF/x', closed },
    });

    it('says the transfer closed when nothing is left in transit', async () => {
      transfers.receive.mockResolvedValue(received(true));

      await expect(controller.post({ ...REF, userId: USER_ID })).resolves.toMatchObject({
        success: true,
        message: 'Receipt posted — 2 ledger rows, transfer TRF/x closed',
      });
      expect(transfers.receive).toHaveBeenCalledWith(
        TRANSFER_IN_RULES,
        IN_ID,
        ACC_YEAR,
        COMPANY_ID,
        BRANCH_B,
        USER_ID,
      );
    });

    it('says the transfer is still open when a short remains', async () => {
      transfers.receive.mockResolvedValue(received(false));

      await expect(controller.post(REF)).resolves.toMatchObject({
        message: 'Receipt posted — 2 ledger rows, transfer TRF/x still open with stock outstanding',
      });
    });
  });

  // ── settle-short ──────────────────────────────────────────────────────────
  it('reports what a short settlement wrote off', async () => {
    transfers.settleShort.mockResolvedValue({
      outVoucher: { refno: 'TRF/x' },
      shortQty: 2,
      shortValue: 56,
    });
    const dto = {
      outVoucherId: OUT_ID,
      accYear: ACC_YEAR,
      companyId: COMPANY_ID,
      branchId: BRANCH_B,
      reasonId: REASON_ID,
    };

    await expect(controller.settleShort(dto)).resolves.toMatchObject({
      success: true,
      message: 'TRF/x closed — 2 short, 56 written off',
    });
    expect(transfers.settleShort).toHaveBeenCalledWith(dto);
  });

  // ── delete ────────────────────────────────────────────────────────────────
  it('notes 154 #1 — loads a receipt under the TRANSFER_IN rules, not the despatch\'s', async () => {
    const doc = { header: { svhId: IN_ID, linkSrcRefno: 'TRF/2026-2027/TILL-01/2' }, lines: [], transit: [] };
    transfers.getReceipt.mockResolvedValue(doc);

    await expect(controller.load(REF)).resolves.toEqual({
      success: true,
      message: 'Transfer receipt fetched successfully',
      data: doc,
    });
    expect(transfers.getReceipt).toHaveBeenCalledWith(TRANSFER_IN_RULES, IN_ID, ACC_YEAR, COMPANY_ID, BRANCH_B);
  });

  it('deletes a receipt draft — never cancels it', async () => {
    vouchers.softDelete.mockResolvedValue({ svhId: IN_ID, deleted: true });

    await expect(controller.remove(REF)).resolves.toEqual({
      success: true,
      message: 'Transfer receipt deleted successfully',
      data: { svhId: IN_ID, deleted: true },
    });
    expect(vouchers.softDelete).toHaveBeenCalledWith(
      TRANSFER_IN_RULES,
      IN_ID,
      ACC_YEAR,
      COMPANY_ID,
      BRANCH_B,
    );
  });
});
