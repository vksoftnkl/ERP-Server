import { ArgumentsHost, HttpException, Logger } from '@nestjs/common';
import { TxnStatusDocType } from 'src/common/txn-status-log/txn-status-log.helper';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../database/prisma/prisma.service';
import { AuditLogService } from '../../audit-log/audit-log.service';
import { RequestContextService } from '../../../common/request-context/request-context.service';
import { StockVoucherService } from './stock-voucher.service';
import { StockPostingService } from '../posting/stock-posting.service';
import { TxnDateService } from 'src/modules/txn-date/txn-date.service';
import { StockVoucherExceptionFilter } from './stock-voucher-exception.filter';
import { SaveStockVoucherDto } from './dto/save-stock-voucher.dto';
import type { StockVoucherTypeRules } from './types/stock-voucher.types';
import { buildStockVoucherRefno } from './stock-voucher-numbering.helper';
import { allocateVoucherNumber } from 'src/common/Sequence/voucher-sequence.helper';
import { StockErrorCode } from '../types/stock-error-codes';
import * as importHelper from './stock-voucher-import.helper';
import * as batchNumbering from './stock-voucher-batch-numbering.helper';
import * as batchDetail from '../batch-detail/batch-detail.helper';

// The accounts counter is a real table walk (voucher type, sequence row,
// company, branch) that a unit test has no business standing up. What is under
// test is WHICH allocator a type's rules route the refno to, and with what scope.
jest.mock('src/common/Sequence/voucher-sequence.helper', () => ({
  allocateVoucherNumber: jest.fn().mockResolvedValue({
    lastNo: BigInt(1),
    refno: 'OPN0001',
    periodKey: '2026-2027',
  }),
}));

const COMPANY_ID = '01000000-0000-7000-8000-0000000000c1';
const BRANCH_ID = '01000000-0000-7000-8000-0000000000b1';
const DEVICE_ID = '01000000-0000-7000-8000-0000000000d1';
const USER_ID = '01000000-0000-7000-8000-0000000000a1';
const GODOWN_ID = '01000000-0000-7000-8000-0000000000e1';
const ITEM_ID = '01000000-0000-7000-8000-000000000001';
const UOM_ID = '01000000-0000-7000-8000-000000000011';
const BASE_UOM_ID = '01000000-0000-7000-8000-000000000012';
const SVH_ID = '01000000-0000-7000-8000-0000000000f1';
const ACC_YEAR = '2026-2027';
const LOT_ID = '01000000-0000-7000-8000-000000000021';
const OTHER_ITEM_ID = '01000000-0000-7000-8000-000000000002';
const OTHER_GODOWN_ID = '01000000-0000-7000-8000-0000000000e2';

const OPENING_RULES: StockVoucherTypeRules = {
  voucherType: 'OPENING',
  typeCode: 'OPN',
  displayName: 'Opening stock',
  requiresToGodown: true,
  requiresFromGodown: false,
  isInward: true,
  ledgerTxnTypes: ['OPENING'],
  quantityMode: 'QTY',
  allowsCount: false,
  allowsToBranch: false,
  auditScreenName: 'Opening Stock',
  statusDocType: TxnStatusDocType.OPENING_STOCK,
  postShape: 'SIMPLE',
  refuseTypes: ['TRANSFER_IN', 'TRANSFER_OUT', 'REPACK_IN', 'REPACK_OUT'],
};

/**
 * The count's rules record, as physical-stock-voucher.controller.ts pins it.
 * Kept in the shared spec because what it is really testing is that the six
 * §3 changes are GATED — the opening record beside it must keep behaving.
 */
const PHYSICAL_RULES: StockVoucherTypeRules = {
  voucherType: 'PHYSICAL',
  typeCode: 'PHY',
  displayName: 'Physical stock count',
  requiresToGodown: true,
  requiresFromGodown: false,
  isInward: false,
  ledgerTxnTypes: ['PHYSICAL_PLUS', 'PHYSICAL_MINUS'],
  quantityMode: 'COUNT',
  defaultRateSource: 'AVG_COST',
  allowsRepeatHolding: true,
  allowsCount: true,
  allowsToBranch: false,
  auditScreenName: 'Physical Stock Count',
  statusDocType: TxnStatusDocType.PHYSICAL_STOCK,
  postShape: 'COUNT',
  refuseTypes: ['TRANSFER_IN', 'TRANSFER_OUT', 'REPACK_IN', 'REPACK_OUT'],
};

/**
 * SALT: 10 BOX @ 12 per box, 20.00 a base unit — line 1 of the worked example
 * in 19_opening_stock_flow.md, whose captured figures this module is measured
 * against.
 */
const payload = (overrides: Partial<SaveStockVoucherDto> = {}): SaveStockVoucherDto => ({
  header: {
    accYear: ACC_YEAR,
    companyId: COMPANY_ID,
    branchId: BRANCH_ID,
    deviceId: DEVICE_ID,
    docDate: '2026-04-01',
    toGodownId: GODOWN_ID,
    rateSource: 'MANUAL',
    userId: USER_ID,
    ...(overrides.header ?? {}),
  },
  lines: overrides.lines ?? [
    {
      lineNo: 1,
      itemId: ITEM_ID,
      uomId: UOM_ID,
      baseUomId: BASE_UOM_ID,
      toBaseFactor: 12,
      baseQty: 120,
      godownId: GODOWN_ID,
      qty: 10,
      costRate: 20,
      taxPerc: 5,
    },
  ],
});

/**
 * Notes 143 #1 — the row StockVoucherService.loadForWrite reads under FOR
 * UPDATE: a live OPENING draft of this company and branch, dated in ACC_YEAR.
 */
const lockedHeader = (overrides: Record<string, unknown> = {}) => ({
  svh_refno: 'OPN/x',
  svh_status: 'DRAFT',
  svh_is_deleted: false,
  svh_voucher_type: 'OPENING',
  svh_company_id: COMPANY_ID,
  svh_branch_id: BRANCH_ID,
  doc_date: '2026-04-01',
  ...overrides,
});

/** What Prisma hands back when a PL/pgSQL function RAISEs inside a raw query. */
const engineError = (sqlState: string, message: string) =>
  Object.assign(new Error('Raw query failed'), {
    code: 'P2010',
    meta: { code: sqlState, message },
  });

describe('StockVoucherService', () => {
  let service: StockVoucherService;
  let client: {
    deviceMaster: { findFirst: jest.Mock };
    itemUnitConversion: { findMany: jest.Mock };
    stockVoucher: { create: jest.Mock; update: jest.Mock; findUnique: jest.Mock };
    stockVoucherItem: {
      deleteMany: jest.Mock;
      createMany: jest.Mock;
      updateMany: jest.Mock;
      findMany: jest.Mock;
      update: jest.Mock;
    };
    stockReasonMaster: { findMany: jest.Mock };
    txnStatusLog: { findFirst: jest.Mock; create: jest.Mock };
    $transaction: jest.Mock;
    $queryRaw: jest.Mock;
    $executeRaw: jest.Mock;
  };
  let auditLogService: { logEntityChange: jest.Mock; logDocumentRevision: jest.Mock };
  /** What loadForWrite's FOR UPDATE read answers with, over lockedHeader()'s draft. */
  let lockedOverrides: Record<string, unknown>;

  const conversionRow = (overrides: Record<string, unknown> = {}) => ({
    iucId: UOM_ID,
    iucItemId: ITEM_ID,
    // 1 BOX = 12 base units.
    iucToBaseFactor: new Prisma.Decimal(12),
    iucBaseUnitId: BASE_UOM_ID,
    item: { unitConversions: [{ iucId: BASE_UOM_ID }] },
    ...overrides,
  });

  beforeEach(() => {
    lockedOverrides = {};
    client = {
      deviceMaster: {
        findFirst: jest.fn().mockResolvedValue({
          // Notes 160 C — the device's short code is what the refno carries.
          devCode: 'TILL-01',
          devIsActive: true,
          devIsBlocked: false,
          devBlockReason: null,
        }),
      },
      itemUnitConversion: { findMany: jest.fn().mockResolvedValue([conversionRow()]) },
      stockVoucher: {
        create: jest.fn().mockResolvedValue({
          svhId: SVH_ID,
          svhAccYear: ACC_YEAR,
          svhRefno: 'OPN/2026-2027/TILL-01/1',
        }),
        update: jest.fn().mockResolvedValue({}),
        findUnique: jest.fn().mockResolvedValue(null),
      },
      stockVoucherItem: {
        deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
        createMany: jest.fn().mockResolvedValue({ count: 1 }),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        // Notes 89 — the stored lines an update matches by id; none by default.
        findMany: jest.fn().mockResolvedValue([]),
        update: jest.fn().mockResolvedValue({}),
      },
      stockReasonMaster: { findMany: jest.fn().mockResolvedValue([]) },
      // public.txn_status_log — every status STEP appends one row. findFirst is
      // the helper reading the last tsl_seq_no for this document.
      txnStatusLog: {
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockResolvedValue({}),
      },
      $transaction: jest.fn(async (fn: (tx: unknown) => unknown) => fn(client)),
      // Keyed on what each raw read is FOR: the engine's header lock must see a
      // DRAFT, its zero-cost and negative-stock checks must find nothing, and
      // the numbering helper's advisory lock / MAX(slno) + 1 read as before.
      $queryRaw: jest.fn((strings: TemplateStringsArray) => {
        const sql = Array.isArray(strings) ? strings.join('?') : '';
        // Meat shop step 5: no item here has "No stock of its own".
        if (sql.includes("item_stock_policy = 'NO_STOCK'")) return Promise.resolve([]);
        if (sql.includes('FOR UPDATE')) {
          return Promise.resolve([
            {
              status: 'DRAFT',
              refno: 'OPN/x',
              voucher_type: 'OPENING',
              branch_id: BRANCH_ID,
              to_branch_id: null,
              to_godown_id: null,
              link_src_doc_id: null,
              link_src_acc_year: null,
              locked: 1,
              // Notes 143 #1 — the service's own locked read (loadForWrite).
              ...lockedHeader(lockedOverrides),
            },
          ]);
        }
        if (
          sql.includes('line_cost_rate = 0') ||
          sql.includes('sbl_on_hand_qty < 0') ||
          sql.includes('lotless') ||
          sql.includes('keyed.line_direction < 0') ||
          // Notes 150 #2 / #8 — no other freeze on the godown, no later count.
          sql.includes('svh_freeze_stock = true') ||
          sql.includes('later.svh_refno') ||
          // Notes 160 A — no holding the document took free from is short.
          sql.includes('sbl_free_out_qty > sbl.sbl_free_in_qty')
        ) {
          return Promise.resolve([]);
        }
        return Promise.resolve([{ locked: 1, next_slno: BigInt(1) }]);
      }),
      // The in-process posting engine's seven set-based statements.
      $executeRaw: jest.fn().mockResolvedValue(2),
    };
    auditLogService = {
      logEntityChange: jest.fn().mockResolvedValue(undefined),
      logDocumentRevision: jest.fn().mockResolvedValue({ revNo: 1 }),
    };
    service = new StockVoucherService(
      client as unknown as PrismaService,
      auditLogService as unknown as AuditLogService,
      { getUserId: () => USER_ID } as unknown as RequestContextService,
      // §3.1 — the one stock engine, injected. Handed the same client, so a
      // posting call still runs inside whatever transaction the test opened.
      new StockPostingService(
        client as unknown as PrismaService,
        {
          postForVoucher: jest.fn().mockResolvedValue(null),
          reverseForVoucher: jest.fn().mockResolvedValue(null),
        } as never,
      ),
      // The txn date rule: these rules name no txnDateKind, so it is never asked.
      { assertDocDate: jest.fn().mockResolvedValue([]) } as never,
    );
    // Every save reloads the document at the end; the reload itself is raw SQL
    // against tables a unit test has no business standing up.
    jest
      .spyOn(service, 'getById')
      .mockResolvedValue({ header: { svhId: SVH_ID } as never, lines: [] });
  });

  const createdLine = () => client.stockVoucherItem.createMany.mock.calls[0][0].data[0];

  describe('numbering — where the printed number comes from', () => {
    beforeEach(() => {
      (allocateVoucherNumber as jest.Mock).mockClear();
    });

    it('builds the self-contained device refno when the rules name no accounts voucher type', async () => {
      await service.save(OPENING_RULES, payload());

      expect(allocateVoucherNumber).not.toHaveBeenCalled();
      expect(client.stockVoucher.create.mock.calls[0][0].data.svhRefno).toBe(
        buildStockVoucherRefno('OPN', ACC_YEAR, 'TILL-01', BigInt(1)),
      );
    });

    it('draws the refno from accounts.acc_voucher_seq under the named acc_voucher_types row', async () => {
      // The opening screen pins row 1, "Opening Stock": prefix opn, suffix st,
      // width 12 — the format the mocked allocator answers with.
      await service.save({ ...OPENING_RULES, refnoVchrTypeId: 1 }, payload());

      expect(allocateVoucherNumber).toHaveBeenCalledTimes(1);
      const scope = (allocateVoucherNumber as jest.Mock).mock.calls[0][1];
      expect(scope).toEqual({
        vchrTypeId: 1,
        companyId: COMPANY_ID,
        branchId: BRANCH_ID,
        accYear: ACC_YEAR,
      });
      // No deviceCode: ux_svh_refno is per (company, branch, acc_year), so a
      // per-device accounts counter would let two tills print the same number.
      expect(scope).not.toHaveProperty('deviceCode');
      const data = client.stockVoucher.create.mock.calls[0][0].data;
      expect(data.svhRefno).toBe('OPN0001');
      // The serial is untouched by the switch: still MAX(slno) + 1 per device.
      expect(data.svhSlno).toBe(BigInt(1));
    });

    it('honours a client-supplied refno without consuming an accounts number', async () => {
      await service.save(
        { ...OPENING_RULES, refnoVchrTypeId: 1 },
        payload({ header: { refno: 'OPN0040' } as never }),
      );

      expect(allocateVoucherNumber).not.toHaveBeenCalled();
      expect(client.stockVoucher.create.mock.calls[0][0].data.svhRefno).toBe('OPN0040');
    });
  });

  describe('save — what the service computes and must not trust', () => {
    it('writes to_base_factor and base_qty from the PAYLOAD, unread and unrecomputed', async () => {
      await service.save(OPENING_RULES, payload());

      const line = createdLine();
      // 10 BOX × 12 = 120 base units — the flow doc's line 1, now sent by the
      // screen rather than derived here.
      expect(Number(line.sviToBaseFactor)).toBe(12);
      expect(Number(line.sviBaseQty)).toBe(120);
      // The lookup is gone outright: nothing on the save path opens
      // item_unit_conversion any more.
      expect(client.itemUnitConversion.findMany).not.toHaveBeenCalled();
    });

    it('refuses a base_qty that is not qty × factor rather than storing it (notes 143 #3)', async () => {
      const refusal = await refusalOf(
        service.save(
          OPENING_RULES,
          payload({
            lines: [
              {
                lineNo: 1,
                itemId: ITEM_ID,
                uomId: UOM_ID,
                baseUomId: BASE_UOM_ID,
                toBaseFactor: 12,
                // 10 × 12 is 120. Stored as sent, 97 is what the ledger would
                // have moved; it is refused, and never quietly corrected.
                baseQty: 97,
                godownId: GODOWN_ID,
                qty: 10,
                costRate: 20,
              },
            ],
          }),
        ),
      );

      expect(refusal).toMatchObject({
        status: 422,
        errors: [{ field: 'lines.0.baseQty', code: StockErrorCode.LINE_BASE_QTY_MISMATCH }],
      });
      expect(client.stockVoucher.create).not.toHaveBeenCalled();
    });

    it('takes free_base_qty from the payload rather than multiplying free qty', async () => {
      await service.save(
        OPENING_RULES,
        payload({
          lines: [
            {
              lineNo: 1,
              itemId: ITEM_ID,
              uomId: UOM_ID,
              baseUomId: BASE_UOM_ID,
              toBaseFactor: 12,
              baseQty: 120,
              godownId: GODOWN_ID,
              qty: 10,
              freeQty: 5,
              freeBaseQty: 60,
              costRate: 20,
            },
          ],
        }),
      );

      expect(Number(createdLine().sviFreeBaseQty)).toBe(60);
    });

    it('omits free_base_qty entirely when the payload does not send it, leaving the column default', async () => {
      await service.save(OPENING_RULES, payload());

      // Not `?? 0` — absent, so NOT NULL DEFAULT 0 applies. A server-side
      // fallback here would mask a grid that forgot to fill it.
      expect(createdLine()).not.toHaveProperty('sviFreeBaseQty');
    });

    it('writes base_uom_id from the payload, never resolved from the item', async () => {
      await service.save(OPENING_RULES, payload());

      expect(createdLine().sviBaseUomId).toBe(BASE_UOM_ID);
      expect(client.itemUnitConversion.findMany).not.toHaveBeenCalled();
    });

    // Notes 150 #5 — the LOGIN is the author. "ZT-SPOOFED-AUTHOR" was stored
    // as sent until 2026-10-24; the payload's text now stands only for a caller
    // with no user in the request context.
    it('files the LOGIN as createdBy on the header and every line, whatever the payload names', async () => {
      await service.save(
        OPENING_RULES,
        payload({
          header: { createdBy: 'TILL-01 operator' } as never,
          lines: [{ ...payload().lines[0], createdBy: 'row author' }] as never,
        }),
      );

      expect(client.stockVoucher.create.mock.calls[0][0].data.svhCreatedBy).toBe(USER_ID);
      expect(createdLine().sviCreatedBy).toBe(USER_ID);
    });

    it('takes the payload\'s author only when nobody is logged in', async () => {
      (service as unknown as { requestContextService: RequestContextService }).requestContextService =
        { getUserId: () => null } as unknown as RequestContextService;

      // No login AND no userId in the body: resolveActor falls to DEFAULT_ACTOR.
      await service.save(
        OPENING_RULES,
        payload({ header: { createdBy: 'import job', userId: undefined } as never }),
      );
      expect(client.stockVoucher.create.mock.calls[0][0].data.svhCreatedBy).toBe('import job');
      expect(createdLine().sviCreatedBy).toBe('import job');

      client.stockVoucher.create.mockClear();
      client.stockVoucherItem.createMany.mockClear();
      await service.save(OPENING_RULES, payload({ header: { userId: undefined } as never }));
      // Nobody logged in and nothing named: NULL, never the nil uuid.
      expect(client.stockVoucher.create.mock.calls[0][0].data.svhCreatedBy).toBeNull();
      expect(createdLine().sviCreatedBy).toBeNull();
    });

    it('does not stamp the original author on lines an UPDATE rewrites', async () => {
      client.stockVoucher.findUnique.mockResolvedValue({
        svhId: SVH_ID,
        svhAccYear: ACC_YEAR,
        svhRefno: 'OPN/x',
        svhStatus: 'DRAFT',
        svhIsDeleted: false,
        svhVoucherType: 'OPENING',
        svhCompanyId: COMPANY_ID,
        svhBranchId: BRANCH_ID,
      });

      await service.save(
        OPENING_RULES,
        payload({
          header: {
            svhId: SVH_ID,
            createdBy: 'the original author',
            modifiedBy: 'the editor',
          } as never,
        }),
      );

      // A save REPLACES the lines, so this row was inserted by the EDITOR — the
      // login, not the name the payload gives either party (notes 150 #5). The
      // header keeps its own created_by; the lines must not quietly re-credit
      // the original author for an edit somebody else made.
      expect(createdLine().sviCreatedBy).toBe(USER_ID);
    });

    it('never writes modified_by on a line the save is inserting fresh', async () => {
      await service.save(OPENING_RULES, payload({ header: { createdBy: 'x' } as never }));

      // Absent, not null: a line created by this save has not been modified,
      // and a modified_by on it would claim an edit that never happened.
      expect(createdLine()).not.toHaveProperty('sviModifiedBy');
    });

    it('writes modifiedBy on an update and leaves created_by alone', async () => {
      client.stockVoucher.findUnique.mockResolvedValue({
        svhId: SVH_ID,
        svhAccYear: ACC_YEAR,
        svhRefno: 'OPN/x',
        svhStatus: 'DRAFT',
        svhIsDeleted: false,
        svhVoucherType: 'OPENING',
        svhCompanyId: COMPANY_ID,
        svhBranchId: BRANCH_ID,
      });

      await service.save(
        OPENING_RULES,
        payload({
          header: { svhId: SVH_ID, createdBy: 'ignored', modifiedBy: 'the editor' } as never,
        }),
      );

      const data = client.stockVoucher.update.mock.calls[0][0].data;
      // The login, not 'the editor' the payload names (notes 150 #5).
      expect(data.svhModifiedBy).toBe(USER_ID);
      // Who raised the document is not something a later edit gets to change.
      expect(data).not.toHaveProperty('svhCreatedBy');
    });

    it('saves a DRAFT and posts nothing when the payload names no status', async () => {
      await service.save(OPENING_RULES, payload());

      expect(client.stockVoucher.create.mock.calls[0][0].data.svhStatus).toBe('DRAFT');
      // The posting statements never ran.
      expect(client.$executeRaw).not.toHaveBeenCalled();
    });

    it('saves and posts in ONE transaction when the payload says status POSTED', async () => {
      jest.spyOn(service, 'validate').mockResolvedValue([]);

      const result = await service.save(
        OPENING_RULES,
        payload({ header: { status: 'POSTED' } as never }),
      );

      // The row is still WRITTEN as a draft — post is a step that follows, not
      // a value the insert takes. Nothing may create a POSTED document.
      expect(client.stockVoucher.create.mock.calls[0][0].data.svhStatus).toBe('DRAFT');
      // ...and then the same transaction posts it: lots, lines, ledger,
      // balances, the lot costs (notes 92), the item average and its stamp,
      // lot totals.
      expect(client.$executeRaw).toHaveBeenCalledTimes(9);
      expect(client.stockVoucher.update).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ svhStatus: 'POSTED' }) }),
      );
      // One transaction, not a save followed by a separate post.
      expect(client.$transaction).toHaveBeenCalledTimes(1);
      expect(result.rowsPosted).not.toBeNull();
    });

    it('writes both trail steps when one request saves and posts', async () => {
      jest.spyOn(service, 'validate').mockResolvedValue([]);

      await service.save(OPENING_RULES, payload({ header: { status: 'POSTED' } as never }));

      const events = client.txnStatusLog.create.mock.calls.map(
        (call: [{ data: { tslEvent: string; tslToStatus: string } }]) => [
          call[0].data.tslEvent,
          call[0].data.tslToStatus,
        ],
      );
      // The document was created and then posted, and the trail says both —
      // collapsing them into one POSTED row would lose who created it.
      expect(events).toEqual([
        ['CREATED', 'DRAFT'],
        ['POSTED', 'POSTED'],
      ]);
    });

    it('refuses the whole save when status is POSTED and a line fails the preflight', async () => {
      jest.spyOn(service, 'validate').mockResolvedValue([
        {
          sviId: 'x',
          lineNo: 1,
          splitNo: 1,
          itemId: ITEM_ID,
          itemCode: 'X',
          itemName: 'Widget',
          problem: 'this holding already has an opening in this year',
        },
      ]);

      await expect(
        service.save(OPENING_RULES, payload({ header: { status: 'POSTED' } as never })),
      ).rejects.toMatchObject({
        response: {
          errors: expect.arrayContaining([
            expect.objectContaining({
              message: expect.stringContaining('already has an opening'),
            }),
          ]),
        },
      });

      // The refusal happens INSIDE the transaction, so the draft rolls back
      // with it: a save asked to post either does both or does neither.
      expect(client.$executeRaw).not.toHaveBeenCalled();
    });

    it("opens the voucher's status trail with a CREATED step", async () => {
      await service.save(OPENING_RULES, payload());

      // First row of the trail: fromStatus NULL says the document did not exist
      // before this step, and tslToStatus says what it was born as.
      expect(client.txnStatusLog.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            tslSrcModule: 'INVENTORY',
            tslEvent: 'CREATED',
            tslFromStatus: null,
            tslToStatus: 'DRAFT',
            tslSeqNo: 1,
          }),
        }),
      );
    });

    it('adds no status row to an ordinary save that leaves the voucher DRAFT', async () => {
      client.stockVoucher.findUnique.mockResolvedValue({
        svhId: SVH_ID,
        svhAccYear: ACC_YEAR,
        svhRefno: 'OPN/x',
        svhStatus: 'DRAFT',
        svhIsDeleted: false,
        svhVoucherType: 'OPENING',
        svhCompanyId: COMPANY_ID,
        svhBranchId: BRANCH_ID,
      });
      client.txnStatusLog.create.mockClear();

      await service.save(OPENING_RULES, payload({ header: { svhId: SVH_ID } as never }));

      // txn_status_log holds one row per status STEP. An edit that leaves the
      // voucher DRAFT is not a step — what changed field by field is
      // audit.audit_log's job. Same rule the bill and order screens follow.
      expect(client.txnStatusLog.create).not.toHaveBeenCalled();
    });

    it('never logs a line write as an update with no originalRecord', async () => {
      await service.save(OPENING_RULES, payload());

      // AuditLogService rejects an 'update' whose originalRecord is null, and
      // it does so INSIDE the save transaction — a create whose lines were
      // logged that way 400s with "originalRecord and modifiedRecord are
      // required for update audit log" before the header is ever logged.
      // The audit service is mocked here, so only this assertion catches it.
      for (const [entry] of auditLogService.logEntityChange.mock.calls as Array<
        [{ action: string; originalRecord: unknown; modifiedRecord: unknown }]
      >) {
        if (entry.action.trim().toLowerCase() === 'update') {
          expect(entry.originalRecord).not.toBeNull();
          expect(entry.modifiedRecord).not.toBeNull();
        }
      }
    });

    it('never sends a generated column in the line payload', async () => {
      await service.save(OPENING_RULES, payload());

      const line = createdLine();
      // GENERATED ALWAYS ... STORED — Postgres rejects any write, including a
      // write of the value it would itself compute.
      expect(line).not.toHaveProperty('sviValue');
      expect(line).not.toHaveProperty('sviValueWot');
      expect(line).not.toHaveProperty('sviDiffQty');
    });

    // Notes 150 #5 — the totals are the server's: summed from the lines just
    // written, the way svi_value is GENERATED, and the payload's four ignored.
    it('sums the four header totals from the lines it writes and ignores the payload\'s', async () => {
      await service.save(
        OPENING_RULES,
        payload({
          header: {
            lineCount: 77,
            totalQty: 999999,
            totalValue: 2400.5,
            totalValueWot: 2286.19,
          } as SaveStockVoucherDto['header'],
        }),
      );

      // They are not on the CREATE — they go on their own UPDATE after the
      // lines, so that tr_svi_refresh_header cannot clobber them where the
      // engine DDL is installed.
      const created = client.stockVoucher.create.mock.calls[0][0].data;
      expect(created).not.toHaveProperty('svhLineCount');

      // One line: baseQty 120 at costRate 20, costRateWot not sent (0).
      const totals = client.stockVoucher.update.mock.calls.at(-1)[0].data;
      expect(totals.svhLineCount).toBe(1);
      expect(Number(totals.svhTotalQty)).toBe(120);
      expect(Number(totals.svhTotalValue)).toBe(2400);
      expect(Number(totals.svhTotalValueWot)).toBe(0);
    });

    it('writes all four totals even when the payload sends none', async () => {
      await service.save(OPENING_RULES, payload());

      expect(client.stockVoucher.update).toHaveBeenCalledTimes(1);
      const [[totals]] = client.stockVoucher.update.mock.calls;
      expect(totals.data.svhLineCount).toBe(1);
      expect(Number(totals.data.svhTotalQty)).toBe(120);
      expect(Number(totals.data.svhTotalValue)).toBe(2400);
      expect(Number(totals.data.svhTotalValueWot)).toBe(0);
    });

    it('always saves DRAFT and never a lot id', async () => {
      await service.save(OPENING_RULES, payload());

      expect(client.stockVoucher.create.mock.calls[0][0].data.svhStatus).toBe('DRAFT');
      // fn_slt_resolve owns lot identity, and only at post time.
      expect(createdLine().sviLotId).toBeNull();
    });

    it('copies company, branch and year onto the line from the HEADER', async () => {
      await service.save(OPENING_RULES, payload());

      const line = createdLine();
      expect(line.sviCompanyId).toBe(COMPANY_ID);
      expect(line.sviBranchId).toBe(BRANCH_ID);
      expect(line.sviAccYear).toBe(ACC_YEAR);
    });

    it('matches lines by id on update instead of replacing them (notes 89)', async () => {
      client.stockVoucher.findUnique.mockResolvedValue({
        svhId: SVH_ID,
        svhRefno: 'OPN/2026-2027/TILL-01/1',
        svhStatus: 'DRAFT',
        svhIsDeleted: false,
        svhVoucherType: 'OPENING',
      });

      await service.save(OPENING_RULES, payload({ header: { svhId: SVH_ID } as never }));

      // Nothing stored, nothing named: no blanket delete, the one line inserted.
      expect(client.stockVoucherItem.findMany).toHaveBeenCalledWith({
        where: { sviVoucherId: SVH_ID, sviAccYear: ACC_YEAR, sviIsDeleted: false },
      });
      expect(client.stockVoucherItem.deleteMany).not.toHaveBeenCalled();
      expect(client.stockVoucherItem.createMany.mock.calls[0][0].data).toHaveLength(1);
    });
  });

  /** Textile plan D3 — the save hands its lines to the batch numbering first. */
  describe('textile plan D3 — batch numbers given at save', () => {
    afterEach(() => jest.restoreAllMocks());

    it('writes the lines the numbering returns, then their size / colour / model rows', async () => {
      const assign = jest
        .spyOn(batchNumbering, 'assignAutoBatchNumbers')
        .mockImplementation((_tx, _scope, lines) =>
          Promise.resolve({
            lines: lines.map((l) => ({ ...l, batchNo: 'CBE26-00001' })),
            numbered: new Set([0]),
          }),
        );
      const sync = jest.spyOn(batchDetail, 'syncBatchDetails').mockResolvedValue(undefined);

      await service.save({ ...OPENING_RULES, autoBatchNo: true }, payload());

      expect(assign).toHaveBeenCalledWith(
        client,
        {
          companyId: COMPANY_ID,
          branchId: BRANCH_ID,
          accYear: ACC_YEAR,
          docDate: '2026-04-01',
          svhId: undefined,
        },
        payload().lines,
      );
      expect(createdLine().sviBatchNo).toBe('CBE26-00001');
      // Addendum 2 E2 — after the lines are written, with the numbered indexes.
      expect(sync).toHaveBeenCalledWith(
        client,
        {
          companyId: COMPANY_ID,
          accYear: ACC_YEAR,
          srcDocType: 'OPENING',
          srcDocId: SVH_ID,
          actor: USER_ID,
        },
        [expect.objectContaining({ batchNo: 'CBE26-00001' })],
        new Set([0]),
      );
    });

    it('numbers nothing on a type whose rules do not ask', async () => {
      const assign = jest.spyOn(batchNumbering, 'assignAutoBatchNumbers');
      const sync = jest.spyOn(batchDetail, 'syncBatchDetails');

      await service.save(OPENING_RULES, payload());

      expect(assign).not.toHaveBeenCalled();
      expect(sync).not.toHaveBeenCalled();
      expect(createdLine().sviBatchNo).toBeNull();
    });
  });

  /**
   * Notes 89 — one audit row per save holding the whole document before and
   * after it, and lines that keep their id across saves.
   */
  describe('notes 89 — one revision per save, stable line ids', () => {
    const LINE_A = '019f0000-0000-7000-8000-00000000000a';
    const LINE_B = '019f0000-0000-7000-8000-00000000000b';
    const draft = () =>
      client.stockVoucher.findUnique.mockResolvedValue({
        svhId: SVH_ID,
        svhRefno: 'OPN/2026-2027/TILL-01/1',
        svhStatus: 'DRAFT',
        svhIsDeleted: false,
        svhVoucherType: 'OPENING',
      });
    /** A stored row exactly as payload().lines[0] writes it, at the given position. */
    const storedRow = (sviId: string, lineNo: number, over: Record<string, unknown> = {}) => ({
      sviId,
      sviVoucherId: SVH_ID,
      sviCompanyId: COMPANY_ID,
      sviBranchId: BRANCH_ID,
      sviTenantId: null,
      sviAccYear: ACC_YEAR,
      sviLineNo: lineNo,
      sviSplitNo: 1,
      sviItemId: ITEM_ID,
      sviUomId: UOM_ID,
      sviBaseUomId: BASE_UOM_ID,
      sviToBaseFactor: new Prisma.Decimal(12),
      sviGodownId: GODOWN_ID,
      sviLotId: null,
      sviBucket: 'SALEABLE',
      sviToBucket: null,
      sviBarcode: null,
      sviBatchNo: null,
      sviMfgDate: null,
      sviExpiryDate: null,
      sviMrp: null,
      sviSalePrice: null,
      sviSerialNo: null,
      sviSupplierId: null,
      sviQty: new Prisma.Decimal('10.000'),
      sviBaseQty: new Prisma.Decimal(120),
      sviFreeQty: new Prisma.Decimal(0),
      sviFreeBaseQty: new Prisma.Decimal(0),
      sviWeightQty: new Prisma.Decimal(0),
      sviBookQty: null,
      sviCountedQty: null,
      sviCostRate: new Prisma.Decimal(20),
      sviCostRateWot: new Prisma.Decimal(0),
      sviLandedRate: new Prisma.Decimal(0),
      sviTaxPerc: new Prisma.Decimal(5),
      sviReasonId: null,
      sviDirection: null,
      sviSyncDate: null,
      sviRemarks: null,
      sviCreatedBy: USER_ID,
      sviModifiedBy: null,
      // Notes 153 — NOT NULL DEFAULT 0, so a stored row always carries them.
      sviLoadRate: new Prisma.Decimal(0),
      sviUnloadRate: new Prisma.Decimal(0),
      ...over,
    });
    const line = (over: Record<string, unknown> = {}) => ({
      ...payload().lines[0],
      ...over,
    });

    it('a create writes ONE revision: no before, the reloaded document after, no line rows', async () => {
      const after = { header: { svhId: SVH_ID, refno: 'OPN/1' } as never, lines: [] };
      (service.getById as jest.Mock).mockResolvedValue(after);

      await service.save(OPENING_RULES, payload());

      expect(auditLogService.logDocumentRevision).toHaveBeenCalledTimes(1);
      const [[entry, tx]] = auditLogService.logDocumentRevision.mock.calls;
      expect(entry).toMatchObject({
        screenName: 'Opening Stock',
        tableName: 'stock_voucher',
        docId: SVH_ID,
        displayName: 'OPN/1',
        before: null,
        after,
        branchId: BRANCH_ID,
        deviceId: DEVICE_ID,
        notes: 'Opening stock created',
      });
      expect(tx).toBe(client);
      // The AFTER read goes through the save's transaction.
      expect((service.getById as jest.Mock).mock.calls[0][5]).toBe(client);
      // No header 'insert' row, no "lines replaced" row any more.
      expect(auditLogService.logEntityChange).not.toHaveBeenCalled();
    });

    it('an update reads BEFORE first, then writes one revision with both', async () => {
      draft();
      const before = { header: { svhId: SVH_ID, remarks: 'old' } as never, lines: [] };
      const after = { header: { svhId: SVH_ID, remarks: 'new' } as never, lines: [] };
      const reads: string[] = [];
      (service.getById as jest.Mock).mockImplementation(() => {
        reads.push(client.stockVoucher.update.mock.calls.length ? 'after' : 'before');
        return Promise.resolve(reads.length === 1 ? before : after);
      });

      await service.save(OPENING_RULES, payload({ header: { svhId: SVH_ID } as never }));

      expect(reads.slice(0, 2)).toEqual(['before', 'after']);
      expect(auditLogService.logDocumentRevision.mock.calls[0][0]).toMatchObject({
        before,
        after,
        notes: 'Opening stock updated',
      });
      expect(auditLogService.logEntityChange).not.toHaveBeenCalled();
    });

    it('keeps a named line, updates it only where it changed, deletes the unnamed and inserts the new', async () => {
      draft();
      client.stockVoucherItem.findMany.mockResolvedValue([
        storedRow(LINE_A, 1),
        storedRow(LINE_B, 2),
      ]);

      await service.save(
        OPENING_RULES,
        payload({
          header: { svhId: SVH_ID } as never,
          lines: [
            line({ sviId: LINE_A, qty: 8, baseQty: 96 }),
            line({ lineNo: 2, itemId: ITEM_ID, qty: 3, baseQty: 36 }),
          ] as never,
        }),
      );

      // B is gone; A is updated in place; the new line is inserted.
      expect(client.stockVoucherItem.deleteMany).toHaveBeenCalledWith({
        where: { sviVoucherId: SVH_ID, sviAccYear: ACC_YEAR, sviId: { in: [LINE_B] } },
      });
      expect(client.stockVoucherItem.update).toHaveBeenCalledTimes(1);
      const [[updated]] = client.stockVoucherItem.update.mock.calls;
      expect(updated.where).toEqual({ sviId_sviAccYear: { sviId: LINE_A, sviAccYear: ACC_YEAR } });
      expect(Number(updated.data.sviQty)).toBe(8);
      expect(updated.data).not.toHaveProperty('sviCreatedBy');
      expect(updated.data.sviModifiedOn).toBeInstanceOf(Date);
      expect(updated.data.sviModifiedBy).toBe(USER_ID);
      const inserted = client.stockVoucherItem.createMany.mock.calls[0][0].data;
      expect(inserted).toHaveLength(1);
      expect(Number(inserted[0].sviQty)).toBe(3);
    });

    it('leaves an untouched line alone — no update, no new modified stamp', async () => {
      draft();
      client.stockVoucherItem.findMany.mockResolvedValue([storedRow(LINE_A, 1)]);

      await service.save(
        OPENING_RULES,
        payload({ header: { svhId: SVH_ID } as never, lines: [line({ sviId: LINE_A })] as never }),
      );

      expect(client.stockVoucherItem.update).not.toHaveBeenCalled();
      expect(client.stockVoucherItem.deleteMany).not.toHaveBeenCalled();
      expect(client.stockVoucherItem.createMany).not.toHaveBeenCalled();
    });

    it('compares stored dates by instant, so an unchanged batch date is not an edit', async () => {
      draft();
      client.stockVoucherItem.findMany.mockResolvedValue([
        storedRow(LINE_A, 1, {
          sviBatchNo: 'B-1',
          sviMfgDate: new Date('2026-03-01T00:00:00.000Z'),
          sviExpiryDate: new Date('2027-03-01T00:00:00.000Z'),
        }),
      ]);
      const batchLine = (expiryDate: string) =>
        line({ sviId: LINE_A, batchNo: 'B-1', mfgDate: '2026-03-01', expiryDate });

      await service.save(
        OPENING_RULES,
        payload({ header: { svhId: SVH_ID } as never, lines: [batchLine('2027-03-01')] as never }),
      );
      expect(client.stockVoucherItem.update).not.toHaveBeenCalled();

      await service.save(
        OPENING_RULES,
        payload({ header: { svhId: SVH_ID } as never, lines: [batchLine('2027-06-01')] as never }),
      );
      expect(client.stockVoucherItem.update).toHaveBeenCalledTimes(1);
      expect(client.stockVoucherItem.update.mock.calls[0][0].data.sviExpiryDate).toEqual(
        new Date('2027-06-01T00:00:00.000Z'),
      );
    });

    it('parks renumbered lines first, so swapping two never collides on ux_svi_line', async () => {
      draft();
      client.stockVoucherItem.findMany.mockResolvedValue([
        storedRow(LINE_A, 1),
        storedRow(LINE_B, 2),
      ]);

      await service.save(
        OPENING_RULES,
        payload({
          header: { svhId: SVH_ID } as never,
          lines: [line({ sviId: LINE_B, lineNo: 1 }), line({ sviId: LINE_A, lineNo: 2 })] as never,
        }),
      );

      const steps = client.stockVoucherItem.update.mock.calls.map(
        ([arg]: [
          { where: { sviId_sviAccYear: { sviId: string } }; data: { sviLineNo: number } },
        ]) => [arg.where.sviId_sviAccYear.sviId, arg.data.sviLineNo],
      );
      expect(steps).toEqual([
        [LINE_B, 1_000_000],
        [LINE_A, 1_000_001],
        [LINE_B, 1],
        [LINE_A, 2],
      ]);
    });

    it('refuses a line id on a create, a repeated id, and one this document does not hold', async () => {
      const refusal = async (promise: Promise<unknown>) => {
        try {
          await promise;
        } catch (error) {
          return JSON.stringify((error as { response?: unknown }).response);
        }
        throw new Error('expected a refusal');
      };
      expect(
        await refusal(
          service.save(OPENING_RULES, payload({ lines: [line({ sviId: LINE_A })] as never })),
        ),
      ).toContain('has no lines yet');

      draft();
      client.stockVoucherItem.findMany.mockResolvedValue([storedRow(LINE_A, 1)]);
      const twice = await refusal(
        service.save(
          OPENING_RULES,
          payload({
            header: { svhId: SVH_ID } as never,
            lines: [line({ sviId: LINE_A }), line({ sviId: LINE_A, lineNo: 2 })] as never,
          }),
        ),
      );
      expect(twice).toContain('repeats line id');
      const foreign = await refusal(
        service.save(
          OPENING_RULES,
          payload({
            header: { svhId: SVH_ID } as never,
            lines: [line({ sviId: LINE_B })] as never,
          }),
        ),
      );
      expect(foreign).toContain('not a line of this document');
      expect(foreign).toContain('lines.0.sviId');
      expect(client.stockVoucherItem.deleteMany).not.toHaveBeenCalled();
      expect(auditLogService.logDocumentRevision).not.toHaveBeenCalled();
    });

    it('a save-and-post writes its revision after the post', async () => {
      jest.spyOn(service, 'validate').mockResolvedValue([]);
      await service.save(OPENING_RULES, payload({ header: { status: 'POSTED' } as never }));

      expect(auditLogService.logDocumentRevision).toHaveBeenCalledTimes(1);
      expect(auditLogService.logDocumentRevision.mock.calls[0][0].notes).toBe(
        'Opening stock created and posted',
      );
      const revisionOrder = auditLogService.logDocumentRevision.mock.invocationCallOrder[0];
      const postedStep = client.txnStatusLog.create.mock.invocationCallOrder.at(-1)!;
      expect(revisionOrder).toBeGreaterThan(postedStep);
    });
  });

  /**
   * The three §1 changes the transfer screens needed from the SHARED service.
   * Tested here rather than in the transfer spec because what they really
   * guarantee is that the OPENING and PHYSICAL records beside them keep
   * behaving — each one is a rule that used to be a constant.
   */
  describe('the per-type rules the transfer screens added', () => {
    const TRANSFER_OUT_RULES: StockVoucherTypeRules = {
      voucherType: 'TRANSFER_OUT',
      typeCode: 'TRF',
      displayName: 'Stock transfer',
      requiresToGodown: true,
      requiresFromGodown: true,
      isInward: false,
      ledgerTxnTypes: ['TRANSFER_OUT'],
      quantityMode: 'QTY',
      requiresLot: true,
      zeroesLineCost: true,
      allowsCount: false,
      allowsToBranch: true,
      postShape: 'TRANSFER_OUT',
      auditScreenName: 'Stock Transfer',
      statusDocType: TxnStatusDocType.STOCK_TRANSFER,
      refuseTypes: ['OPENING', 'PHYSICAL', 'TRANSFER_IN', 'REPACK_IN', 'REPACK_OUT'],
    };

    const transferPayload = (overrides: Record<string, unknown> = {}) =>
      payload({
        header: {
          fromGodownId: GODOWN_ID,
          toGodownId: OTHER_GODOWN_ID,
          ...((overrides.header as object) ?? {}),
        } as never,
        lines: (overrides.lines as never) ?? [
          {
            lineNo: 1,
            itemId: ITEM_ID,
            uomId: UOM_ID,
            baseUomId: BASE_UOM_ID,
            toBaseFactor: 12,
            baseQty: 120,
            godownId: GODOWN_ID,
            lotId: LOT_ID,
            qty: 10,
          },
        ],
      });

    it('REQUIRES a lot where the opening REFUSES one — the same column, inverted', async () => {
      // fn_slt_resolve owns lot identity on an opening; a transfer moves stock
      // that already has one, and the destination must keep the same slt_id or
      // ageing resets.
      await expect(
        service.save(
          TRANSFER_OUT_RULES,
          transferPayload({
            lines: [
              {
                lineNo: 1,
                itemId: ITEM_ID,
                uomId: UOM_ID,
                baseUomId: BASE_UOM_ID,
                toBaseFactor: 12,
                baseQty: 120,
                godownId: GODOWN_ID,
                qty: 10,
              },
            ],
          }),
        ),
      ).rejects.toMatchObject({
        response: {
          errors: expect.arrayContaining([
            expect.objectContaining({ message: expect.stringContaining('names no lot') }),
          ]),
        },
      });
    });

    it('still refuses a lot on an OPENING', async () => {
      await expect(
        service.save(
          OPENING_RULES,
          payload({
            lines: [
              {
                lineNo: 1,
                itemId: ITEM_ID,
                uomId: UOM_ID,
                baseUomId: BASE_UOM_ID,
                toBaseFactor: 12,
                baseQty: 120,
                godownId: GODOWN_ID,
                qty: 10,
                costRate: 20,
                lotId: LOT_ID,
              },
            ] as never,
          }),
        ),
      ).rejects.toMatchObject({
        response: {
          errors: expect.arrayContaining([
            expect.objectContaining({
              message: expect.stringContaining('does not choose its own lot'),
            }),
          ]),
        },
      });
    });

    it('writes the supplied lot through to the line on a transfer', async () => {
      await service.save(TRANSFER_OUT_RULES, transferPayload());
      expect(createdLine().sviLotId).toBe(LOT_ID);
    });

    it('refuses a typed cost on a transfer line — MUST-FIX 5, and it is not silently zeroed', async () => {
      // Silently zeroing would leave the screen showing a cost the document
      // does not have. There is nothing to type: the engine stamps the policy
      // cost and it travels to the IN row and the transit row.
      await expect(
        service.save(
          TRANSFER_OUT_RULES,
          transferPayload({
            lines: [
              {
                lineNo: 1,
                itemId: ITEM_ID,
                uomId: UOM_ID,
                baseUomId: BASE_UOM_ID,
                toBaseFactor: 12,
                baseQty: 120,
                godownId: GODOWN_ID,
                lotId: LOT_ID,
                qty: 10,
                costRate: 555,
              },
            ],
          }),
        ),
      ).rejects.toMatchObject({
        response: {
          errors: expect.arrayContaining([
            expect.objectContaining({ message: expect.stringContaining('carries no cost rate') }),
          ]),
        },
      });
    });

    it('stores a transfer line at cost 0 so fn_sml_cost_default can stamp it', async () => {
      await service.save(TRANSFER_OUT_RULES, transferPayload());
      const line = createdLine();
      expect(Number(line.sviCostRate)).toBe(0);
      expect(Number(line.sviCostRateWot)).toBe(0);
    });

    it('does NOT demand a cost on an inward whose rate the engine supplies', async () => {
      // A TRANSFER_IN is inward — it is why isInward is true on it — but its
      // rate comes from stt_cost_rate. Left ungated the "inward at cost 0"
      // check refuses every receipt line.
      const TRANSFER_IN_RULES: StockVoucherTypeRules = {
        ...TRANSFER_OUT_RULES,
        voucherType: 'TRANSFER_IN',
        typeCode: 'TRI',
        displayName: 'Transfer receipt',
        isInward: true,
        allowsToBranch: false,
        ledgerTxnTypes: ['TRANSFER_IN'],
        postShape: 'TRANSFER_IN',
        refuseTypes: ['OPENING', 'PHYSICAL', 'TRANSFER_OUT', 'REPACK_IN', 'REPACK_OUT'],
      };
      await service.save(TRANSFER_IN_RULES, transferPayload({ header: { rateSource: null } }));
      expect(client.stockVoucher.create).toHaveBeenCalled();
    });

    it('still demands a cost on an OPENING, which derives nothing from MANUAL', async () => {
      await expect(
        service.save(
          OPENING_RULES,
          payload({
            lines: [
              {
                lineNo: 1,
                itemId: ITEM_ID,
                uomId: UOM_ID,
                baseUomId: BASE_UOM_ID,
                toBaseFactor: 12,
                baseQty: 120,
                godownId: GODOWN_ID,
                qty: 10,
                costRate: 0,
              },
            ] as never,
          }),
        ),
      ).rejects.toMatchObject({
        response: {
          errors: expect.arrayContaining([
            expect.objectContaining({
              message: expect.stringContaining('brings stock in at cost 0'),
            }),
          ]),
        },
      });
    });

    it('posts an OPENING in process, without ever naming a stock engine function', async () => {
      jest.spyOn(service, 'validate').mockResolvedValue([]);
      jest.spyOn(service, 'getById').mockResolvedValue({
        header: { svhId: SVH_ID, refno: 'OPN/x', status: 'POSTED', postedOn: null } as never,
        lines: [],
      });
      client.stockVoucher.findUnique.mockResolvedValue({
        svhId: SVH_ID,
        svhRefno: 'OPN/x',
        svhStatus: 'DRAFT',
        svhIsDeleted: false,
        svhVoucherType: 'OPENING',
        svhCompanyId: COMPANY_ID,
        svhBranchId: BRANCH_ID,
        svhTenantId: null,
        svhDeviceId: DEVICE_ID,
        svhSessionId: null,
      });
      client.$queryRaw.mockClear();

      await service.post(OPENING_RULES, SVH_ID, ACC_YEAR, COMPANY_ID, BRANCH_ID, USER_ID);

      // stock.fn_svh_post does not exist on this deployment. The whole point of
      // stock-voucher-posting.helper is that the generic path no longer calls
      // it, so a $queryRaw carrying a function name is the regression.
      const named = client.$queryRaw.mock.calls.some((call: unknown[]) =>
        JSON.stringify(call).includes('fn_svh_post'),
      );
      expect(named).toBe(false);
      // Lots, lines, ledger, balances, the lot costs (notes 92), the item
      // average and its stamp, lot totals, header totals — nine set-based
      // statements.
      expect(client.$executeRaw).toHaveBeenCalledTimes(9);
      expect(client.stockVoucher.update).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ svhStatus: 'POSTED' }) }),
      );
    });

    it('appends the POSTED step to txn_status_log inside the post transaction', async () => {
      jest.spyOn(service, 'validate').mockResolvedValue([]);
      jest.spyOn(service, 'getById').mockResolvedValue({
        header: { svhId: SVH_ID, refno: 'OPN/x', status: 'POSTED', postedOn: null } as never,
        lines: [],
      });
      client.stockVoucher.findUnique.mockResolvedValue({
        svhId: SVH_ID,
        svhRefno: 'OPN/x',
        svhStatus: 'DRAFT',
        svhIsDeleted: false,
        svhVoucherType: 'OPENING',
        svhCompanyId: COMPANY_ID,
        svhBranchId: BRANCH_ID,
        svhTenantId: null,
        svhDeviceId: DEVICE_ID,
        svhSessionId: null,
      });

      await service.post(OPENING_RULES, SVH_ID, ACC_YEAR, COMPANY_ID, BRANCH_ID, USER_ID);

      expect(client.txnStatusLog.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            // INVENTORY, never the ledger's 'STOCK' — the two tables allow
            // different module vocabularies and ck_tsl_src_module has no STOCK.
            tslSrcModule: 'INVENTORY',
            tslSrcDocType: 'OPENING_STOCK',
            tslEvent: 'POSTED',
            tslFromStatus: 'DRAFT',
            tslToStatus: 'POSTED',
            tslSrcDocId: SVH_ID,
          }),
        }),
      );
    });

    it('runs the afterPost hook inside the post transaction', async () => {
      jest.spyOn(service, 'validate').mockResolvedValue([]);
      jest.spyOn(service, 'getById').mockResolvedValue({
        header: { svhId: SVH_ID, refno: 'OPN/x', status: 'POSTED', postedOn: null } as never,
        lines: [],
      });
      client.stockVoucher.findUnique.mockResolvedValue({
        svhId: SVH_ID,
        svhRefno: 'OPN/x',
        svhStatus: 'DRAFT',
        svhIsDeleted: false,
        svhVoucherType: 'OPENING',
        svhCompanyId: COMPANY_ID,
        svhBranchId: BRANCH_ID,
      });

      const hook = jest.fn().mockResolvedValue(undefined);
      await service.post(OPENING_RULES, SVH_ID, ACC_YEAR, COMPANY_ID, BRANCH_ID, USER_ID, hook);
      // The transaction client, the row count the engine returned — the
      // ledger INSERT's mocked count — and (notes 151 #5) the document id.
      expect(hook).toHaveBeenCalledWith(client, 2, SVH_ID);
    });

    it('notes 151 #5 — a hooks object: beforePost under the locks before the preflight, afterPost after the engine', async () => {
      const validate = jest.spyOn(service, 'validate').mockResolvedValue([]);
      jest.spyOn(service, 'getById').mockResolvedValue({
        header: { svhId: SVH_ID, refno: 'OPN/x', status: 'POSTED', postedOn: null } as never,
        lines: [],
      });
      client.stockVoucher.findUnique.mockResolvedValue({
        svhId: SVH_ID,
        svhRefno: 'OPN/x',
        svhStatus: 'DRAFT',
        svhIsDeleted: false,
        svhVoucherType: 'OPENING',
        svhCompanyId: COMPANY_ID,
        svhBranchId: BRANCH_ID,
      });
      const beforePost = jest.fn().mockResolvedValue(undefined);
      const afterPost = jest.fn().mockResolvedValue(undefined);

      await service.post(OPENING_RULES, SVH_ID, ACC_YEAR, COMPANY_ID, BRANCH_ID, USER_ID, { beforePost, afterPost });

      expect(beforePost).toHaveBeenCalledWith(client, SVH_ID);
      expect(afterPost).toHaveBeenCalledWith(client, 2, SVH_ID);
      // The type's rules run over the locked rows BEFORE the shared preflight,
      // and the after-hook only once the engine has posted.
      expect(beforePost.mock.invocationCallOrder[0]).toBeLessThan(validate.mock.invocationCallOrder[0]);
      expect(validate.mock.invocationCallOrder[0]).toBeLessThan(afterPost.mock.invocationCallOrder[0]);
    });

    it('notes 151 #5 — a beforePost refusal stops the post before the preflight and the engine', async () => {
      const validate = jest.spyOn(service, 'validate').mockResolvedValue([]);
      client.stockVoucher.findUnique.mockResolvedValue({
        svhId: SVH_ID,
        svhRefno: 'OPN/x',
        svhStatus: 'DRAFT',
        svhIsDeleted: false,
        svhVoucherType: 'OPENING',
        svhCompanyId: COMPANY_ID,
        svhBranchId: BRANCH_ID,
      });

      await expect(
        service.post(OPENING_RULES, SVH_ID, ACC_YEAR, COMPANY_ID, BRANCH_ID, USER_ID, {
          beforePost: async () => {
            throw new Error('line 2 breaks a rule');
          },
        }),
      ).rejects.toThrow('line 2 breaks a rule');
      expect(validate).not.toHaveBeenCalled();
    });

    it('rolls the post back when the afterPost hook throws', async () => {
      // The reason the hook exists at all: a despatch must not commit with the
      // lorry missing.
      jest.spyOn(service, 'validate').mockResolvedValue([]);
      client.stockVoucher.findUnique.mockResolvedValue({
        svhId: SVH_ID,
        svhRefno: 'OPN/x',
        svhStatus: 'DRAFT',
        svhIsDeleted: false,
        svhVoucherType: 'OPENING',
        svhCompanyId: COMPANY_ID,
        svhBranchId: BRANCH_ID,
      });
      await expect(
        service.post(OPENING_RULES, SVH_ID, ACC_YEAR, COMPANY_ID, BRANCH_ID, USER_ID, () => {
          throw new Error('transit update failed');
        }),
      ).rejects.toThrow('transit update failed');
    });
  });

  // ── notes 153 — the Loading / Unloading boxes ─────────────────────────────
  describe('notes 153 — loading and unloading on a transfer', () => {
    const LOADING_RULES: StockVoucherTypeRules = {
      voucherType: 'TRANSFER_OUT',
      typeCode: 'TRF',
      displayName: 'Stock transfer',
      requiresToGodown: true,
      requiresFromGodown: true,
      isInward: false,
      ledgerTxnTypes: ['TRANSFER_OUT'],
      quantityMode: 'QTY',
      requiresLot: true,
      zeroesLineCost: true,
      allowsCount: false,
      allowsToBranch: true,
      allowsLoading: true,
      postShape: 'TRANSFER_OUT',
      auditScreenName: 'Stock Transfer',
      statusDocType: TxnStatusDocType.STOCK_TRANSFER,
    };
    const LOADMAN_A = '01000000-0000-7000-8000-0000000001a1';
    const LOADMAN_B = '01000000-0000-7000-8000-0000000001a2';
    const STRANGER = '01000000-0000-7000-8000-0000000001ff';
    const VEHICLE_ID = '01000000-0000-7000-8000-0000000001b1';
    /** The employees and vehicles of COMPANY_ID, as the crew check reads them. */
    let liveEmployees: string[];
    let liveVehicles: string[];

    const transferLine = (over: Record<string, unknown> = {}) => ({
      lineNo: 1,
      itemId: ITEM_ID,
      uomId: UOM_ID,
      baseUomId: BASE_UOM_ID,
      toBaseFactor: 12,
      baseQty: 120,
      godownId: GODOWN_ID,
      lotId: LOT_ID,
      qty: 10,
      ...over,
    });
    const loadingPayload = (header: Record<string, unknown> = {}, lines?: unknown[]) =>
      payload({
        header: { fromGodownId: GODOWN_ID, toGodownId: OTHER_GODOWN_ID, ...header } as never,
        lines: (lines ?? [transferLine()]) as never,
      });
    const codesOf = async (promise: Promise<unknown>) => {
      const error = await promise.then(
        () => {
          throw new Error('expected the save to be refused');
        },
        (caught: unknown) => caught,
      );
      if (!(error instanceof HttpException)) throw error;
      expect(error.getStatus()).toBe(422);
      return (error.getResponse() as { errors: Array<{ field: string; code: string; message: string }> })
        .errors;
    };

    beforeEach(() => {
      liveEmployees = [LOADMAN_A, LOADMAN_B];
      liveVehicles = [VEHICLE_ID];
      const base = client.$queryRaw.getMockImplementation() as (...args: unknown[]) => unknown;
      client.$queryRaw.mockImplementation((strings: TemplateStringsArray, ...values: unknown[]) => {
        const sql = Array.isArray(strings) ? strings.join('?') : '';
        if (sql.includes('FROM public.employee_master')) {
          const [ids, companyId] = values as [string[], string];
          return Promise.resolve(
            companyId === COMPANY_ID
              ? ids.filter((id) => liveEmployees.includes(id)).map((emp_id) => ({ emp_id }))
              : [],
          );
        }
        if (sql.includes('FROM public.vehicle_master')) {
          const [id] = values as [string];
          return Promise.resolve(liveVehicles.includes(id) ? [{ veh_id: id }] : []);
        }
        return base(strings, ...values);
      });
    });

    it('refuses every loading field on another voucher type — header and line alike', async () => {
      for (const header of [{ loadEnabled: true }, { vehicleNo: 'TN 28 AB 1234' }, { unloadmanIds: [LOADMAN_A] }]) {
        const errors = await codesOf(service.save(OPENING_RULES, payload({ header: header as never })));
        expect(errors).toEqual([
          expect.objectContaining({ field: Object.keys(header)[0], code: StockErrorCode.LOADING_NOT_ALLOWED }),
        ]);
      }
      const errors = await codesOf(
        service.save(
          OPENING_RULES,
          payload({ lines: [{ ...payload().lines[0], loadRate: 2 }] }),
        ),
      );
      expect(errors).toEqual([
        expect.objectContaining({ field: 'lines.0.loadRate', code: StockErrorCode.LOADING_NOT_ALLOWED }),
      ]);
    });

    it('lets "nothing" through on another type: false ticks, null ids and empty crews', async () => {
      await service.save(
        OPENING_RULES,
        payload({ header: { loadEnabled: false, loadmanIds: [], driverId: null, vehicleNo: null } as never }),
      );
      const created = client.stockVoucher.create.mock.calls[0][0].data;
      expect(created).not.toHaveProperty('svhLoadEnabled');
      expect(createdLine()).toMatchObject({ sviLoadRate: new Prisma.Decimal(0), sviUnloadRate: new Prisma.Decimal(0) });
    });

    it('refuses a negative rate per field, a 422 naming the line', async () => {
      const errors = await codesOf(
        service.save(LOADING_RULES, loadingPayload({}, [transferLine({ loadRate: -1, unloadRate: -0.5 })])),
      );
      expect(errors).toEqual([
        expect.objectContaining({ field: 'lines.0.loadRate', code: StockErrorCode.LOADING_RATE_NEGATIVE }),
        expect.objectContaining({ field: 'lines.0.unloadRate', code: StockErrorCode.LOADING_RATE_NEGATIVE }),
      ]);
    });

    it('refuses a load or unload time before the document date, on the shop clock', async () => {
      const errors = await codesOf(
        service.save(
          LOADING_RULES,
          loadingPayload({
            loadDatetime: '2026-03-31T23:59:00+05:30',
            unloadDatetime: '2026-03-31T18:00:00Z', // 23:30 IST on the 31st
          }),
        ),
      );
      expect(errors.map((error) => [error.field, error.code])).toEqual([
        ['loadDatetime', StockErrorCode.LOADING_BEFORE_DOC_DATE],
        ['unloadDatetime', StockErrorCode.LOADING_BEFORE_DOC_DATE],
      ]);

      // 00:30 IST on the doc date is 19:00 UTC the day before — still the doc date.
      await expect(
        service.save(LOADING_RULES, loadingPayload({ loadDatetime: '2026-03-31T19:00:00Z' })),
      ).resolves.toBeDefined();
    });

    it("refuses an employee of another company, or one named twice, per field; and another company's vehicle", async () => {
      const errors = await codesOf(
        service.save(
          LOADING_RULES,
          loadingPayload({
            loadmanIds: [LOADMAN_A, LOADMAN_A],
            driverId: STRANGER,
            unloadSupervisorId: LOADMAN_B,
            vehicleId: '01000000-0000-7000-8000-0000000001b9',
          }),
        ),
      );
      expect(errors).toEqual([
        expect.objectContaining({ field: 'loadmanIds', code: StockErrorCode.LOADING_EMPLOYEE_INVALID, message: expect.stringContaining('twice') }),
        expect.objectContaining({ field: 'driverId', code: StockErrorCode.LOADING_EMPLOYEE_INVALID, message: expect.stringContaining(STRANGER) }),
        expect.objectContaining({ field: 'vehicleId', code: StockErrorCode.LOADING_VEHICLE_INVALID }),
      ]);
      expect(client.stockVoucher.create).not.toHaveBeenCalled();
    });

    it('writes the boxes on the document and sums each charge from the lines, never from the body', async () => {
      await service.save(
        LOADING_RULES,
        loadingPayload(
          {
            loadEnabled: true,
            loadDatetime: '2026-04-01T10:00:00+05:30',
            loadmanIds: [LOADMAN_A, LOADMAN_B],
            driverId: LOADMAN_A,
            vehicleId: VEHICLE_ID,
            vehicleNo: 'TN 28 AB 1234',
            // Unticked: its rates are kept on the lines and charge nothing.
            unloadEnabled: false,
            // A body total is not a column the API reads.
            loadingCharge: 999,
          },
          [
            // 10 × 2.12345 → the rate is held at numeric(18,4) = 2.1235 → 21.235
            transferLine({ loadRate: 2.12345, unloadRate: 3 }),
            // (4 + 1 free) × 1.25 = 6.25 — what was carried, free goods too —
            // rounded ONCE, on the sum: 27.485 → 27.49
            transferLine({ lineNo: 2, qty: 4, baseQty: 48, freeQty: 1, freeBaseQty: 12, loadRate: 1.25 }),
          ],
        ),
      );

      expect(client.stockVoucher.create.mock.calls[0][0].data).toMatchObject({
        svhLoadEnabled: true,
        svhLoadDatetime: new Date('2026-04-01T04:30:00.000Z'),
        svhLoadmanId: [LOADMAN_A, LOADMAN_B],
        svhDriverId: LOADMAN_A,
        svhSupervisorId: null,
        svhVehicleId: VEHICLE_ID,
        svhVehicleNo: 'TN 28 AB 1234',
        svhUnloadEnabled: false,
        svhUnloadmanId: [],
        svhUnloadSupervisorId: null,
      });
      expect(createdLine()).toMatchObject({
        sviLoadRate: new Prisma.Decimal('2.1235'),
        sviUnloadRate: new Prisma.Decimal(3),
      });
      const totals = client.stockVoucher.update.mock.calls.at(-1)[0].data;
      expect(totals.svhLoadingCharge).toEqual(new Prisma.Decimal('27.49'));
      expect(totals.svhUnloadingCharge).toEqual(new Prisma.Decimal(0));
    });
  });

  describe('save — what the service refuses before the engine does', () => {
    const expectRefusal = async (dto: SaveStockVoucherDto, fragment: string) => {
      await expect(service.save(OPENING_RULES, dto)).rejects.toMatchObject({
        response: {
          success: false,
          errors: expect.arrayContaining([
            expect.objectContaining({ message: expect.stringContaining(fragment) }),
          ]),
        },
      });
      expect(client.stockVoucher.create).not.toHaveBeenCalled();
    };

    it('refuses an OPENING with no to-godown — ck_svh_godowns will not', async () => {
      await expectRefusal(
        payload({ header: { toGodownId: null } as never }),
        'godown the stock arrives in',
      );
    });

    it('refuses a document with no lines', async () => {
      await expectRefusal(payload({ lines: [] }), 'at least one line');
    });

    it('refuses a line with neither quantity nor free quantity', async () => {
      await expectRefusal(
        payload({
          lines: [
            {
              lineNo: 1,
              itemId: ITEM_ID,
              uomId: UOM_ID,
              baseUomId: BASE_UOM_ID,
              toBaseFactor: 12,
              baseQty: 120,
              godownId: GODOWN_ID,
              qty: 0,
              costRate: 20,
            },
          ],
        }),
        'has no quantity',
      );
    });

    it('refuses a negative quantity — a negative opening is an ADJUSTMENT', async () => {
      await expectRefusal(
        payload({
          lines: [
            {
              lineNo: 1,
              itemId: ITEM_ID,
              uomId: UOM_ID,
              baseUomId: BASE_UOM_ID,
              toBaseFactor: 12,
              baseQty: 120,
              godownId: GODOWN_ID,
              qty: -5,
              costRate: 20,
            },
          ],
        }),
        'ADJUSTMENT',
      );
    });

    it('refuses a split above 1 with no batch number — ck_svi_batch_split', async () => {
      await expectRefusal(
        payload({
          lines: [
            {
              lineNo: 1,
              splitNo: 2,
              itemId: ITEM_ID,
              uomId: UOM_ID,
              baseUomId: BASE_UOM_ID,
              toBaseFactor: 12,
              baseQty: 12,
              godownId: GODOWN_ID,
              qty: 1,
              costRate: 20,
            },
          ],
        }),
        'needs a batch number',
      );
    });

    it('refuses an expiry before its manufacture date — ck_svi_expiry_order', async () => {
      await expectRefusal(
        payload({
          lines: [
            {
              lineNo: 1,
              itemId: ITEM_ID,
              uomId: UOM_ID,
              baseUomId: BASE_UOM_ID,
              toBaseFactor: 12,
              baseQty: 12,
              godownId: GODOWN_ID,
              qty: 1,
              costRate: 20,
              mfgDate: '2026-06-30',
              expiryDate: '2026-01-01',
            },
          ],
        }),
        'is before manufacture',
      );
    });

    it('refuses a duplicate (lineNo, splitNo) — a cleaner message than ux_svi_line', async () => {
      await expectRefusal(
        payload({
          lines: [
            {
              lineNo: 1,
              itemId: ITEM_ID,
              uomId: UOM_ID,
              baseUomId: BASE_UOM_ID,
              toBaseFactor: 12,
              baseQty: 12,
              godownId: GODOWN_ID,
              qty: 1,
              costRate: 20,
            },
            {
              lineNo: 1,
              itemId: ITEM_ID,
              uomId: UOM_ID,
              baseUomId: BASE_UOM_ID,
              toBaseFactor: 12,
              baseQty: 120,
              godownId: GODOWN_ID,
              qty: 2,
              costRate: 20,
            },
          ],
        }),
        'already used by row 1',
      );
    });

    it('refuses an inward at cost 0 with no rate source', async () => {
      await expectRefusal(
        payload({
          header: { rateSource: null } as never,
          lines: [
            {
              lineNo: 1,
              itemId: ITEM_ID,
              uomId: UOM_ID,
              baseUomId: BASE_UOM_ID,
              toBaseFactor: 12,
              baseQty: 12,
              godownId: GODOWN_ID,
              qty: 1,
              costRate: 0,
            },
          ],
        }),
        'names no rate source',
      );
    });

    // MANUAL means the storekeeper types the rate. There is nothing behind it
    // for the engine to read, so it must not excuse a zero the way the four
    // derivable sources do — otherwise a whole branch opens at zero value with
    // the check reporting itself satisfied.
    it('refuses an inward at cost 0 when the rate source is MANUAL', async () => {
      await expectRefusal(
        payload({
          header: { rateSource: 'MANUAL' } as never,
          lines: [
            {
              lineNo: 1,
              itemId: ITEM_ID,
              uomId: UOM_ID,
              baseUomId: BASE_UOM_ID,
              toBaseFactor: 12,
              baseQty: 12,
              godownId: GODOWN_ID,
              qty: 1,
              costRate: 0,
            },
          ],
        }),
        'which derives nothing',
      );
    });

    it.each(['AVG_COST', 'LAST_PURCHASE', 'LOT_COST', 'MRP'])(
      'allows an inward at cost 0 when the rate source is %s',
      async (rateSource) => {
        await service.save(
          OPENING_RULES,
          payload({
            header: { rateSource } as never,
            lines: [
              {
                lineNo: 1,
                itemId: ITEM_ID,
                uomId: UOM_ID,
                baseUomId: BASE_UOM_ID,
                toBaseFactor: 12,
                baseQty: 12,
                godownId: GODOWN_ID,
                qty: 1,
                costRate: 0,
              },
            ],
          }),
        );

        expect(client.stockVoucher.create).toHaveBeenCalled();
      },
    );

    // THE UNIT CROSS-CHECKS ARE GONE, deliberately and with a cost. The API
    // used to read item_unit_conversion on every save and refuse a unit
    // belonging to another item, or a uomId that was really a unit_id, as a
    // per-line 422. Both lived on the lookup that resolved the factor, and the
    // factor now comes from the payload, so the lookup went with it.
    //
    // What still refuses these: fk_svi_uom and fk_svi_base_uom reject an
    // iuc_id that does not exist — as a 23503 the filter maps to a 422, which
    // the engine-error table below still covers. NOTHING refuses a unit that
    // exists but belongs to a DIFFERENT item; that is the client's to get
    // right now.
    it('no longer opens item_unit_conversion on the save path', async () => {
      await service.save(OPENING_RULES, payload());

      expect(client.itemUnitConversion.findMany).not.toHaveBeenCalled();
    });
  });

  describe('the rest of the writable payload', () => {
    it('persists the header fields the first cut of this DTO left out', async () => {
      await service.save(
        OPENING_RULES,
        payload({
          header: {
            docDatetime: '2026-04-01T09:15:00+05:30',
            partyRef: 'DOCKET-77',
            usrRefno: 'OPEN-A',
            syncDate: '2026-04-02T04:00:00Z',
            linkSrcModule: 'STOCK',
            linkSrcDocType: 'MIGRATION',
            linkSrcDocId: SVH_ID,
            linkSrcAccYear: '2025-2026',
          } as never,
        }),
      );

      const header = client.stockVoucher.create.mock.calls[0][0].data;
      // A device syncing a week of offline documents must say when each was
      // keyed, or they all land at the same instant and their order is gone.
      expect(header.svhDocDatetime).toEqual(new Date('2026-04-01T09:15:00+05:30'));
      expect(header.svhPartyRef).toBe('DOCKET-77');
      expect(header.svhSyncDate).toEqual(new Date('2026-04-02T04:00:00Z'));
      expect(header).toMatchObject({
        svhLinkSrcModule: 'STOCK',
        svhLinkSrcDocType: 'MIGRATION',
        svhLinkSrcDocId: SVH_ID,
        svhLinkSrcAccYear: '2025-2026',
      });
    });

    it('omits docDatetime entirely when the caller names none, leaving the DB default', async () => {
      await service.save(OPENING_RULES, payload());

      expect(client.stockVoucher.create.mock.calls[0][0].data).not.toHaveProperty('svhDocDatetime');
    });

    it('persists the line fields the first cut left out', async () => {
      await service.save(
        OPENING_RULES,
        payload({
          lines: [
            {
              lineNo: 1,
              itemId: ITEM_ID,
              uomId: UOM_ID,
              baseUomId: BASE_UOM_ID,
              toBaseFactor: 12,
              baseQty: 120,
              godownId: GODOWN_ID,
              qty: 10,
              costRate: 20,
              weightQty: 9.7,
              landedRate: 22.5,
              syncDate: '2026-04-02T04:00:00Z',
            },
          ],
        }),
      );

      const line = createdLine();
      // Weight is carried, never derived: a 10kg bag that weighs 9.7kg opens at
      // what the scale said, and no conversion factor knows that.
      expect(Number(line.sviWeightQty)).toBe(9.7);
      expect(Number(line.sviLandedRate)).toBe(22.5);
      expect(line.sviSyncDate).toEqual(new Date('2026-04-02T04:00:00Z'));
    });

    it('refuses a negative weight — it is a magnitude like every other quantity', async () => {
      await expect(
        service.save(
          OPENING_RULES,
          payload({
            lines: [
              {
                lineNo: 1,
                itemId: ITEM_ID,
                uomId: UOM_ID,
                baseUomId: BASE_UOM_ID,
                toBaseFactor: 12,
                baseQty: 12,
                godownId: GODOWN_ID,
                qty: 1,
                costRate: 20,
                weightQty: -1,
              },
            ],
          }),
        ),
      ).rejects.toMatchObject({ status: 422 });
    });

    it('refuses a partial link-source triple — ck_svh_link is all four or none', async () => {
      await expect(
        service.save(
          OPENING_RULES,
          payload({ header: { linkSrcModule: 'STOCK', linkSrcDocType: 'MIGRATION' } as never }),
        ),
      ).rejects.toMatchObject({ status: 422 });
    });
  });

  describe('fields that belong to another voucher type', () => {
    // The DTO is shared by all eleven types, so these are gated by the rules
    // record rather than being absent from it.
    it('refuses toBranchId on a document that never leaves the branch', async () => {
      await expect(
        service.save(OPENING_RULES, payload({ header: { toBranchId: BRANCH_ID } as never })),
      ).rejects.toMatchObject({ status: 422 });
    });

    it('refuses a freeze window on a document that counts nothing', async () => {
      await expect(
        service.save(OPENING_RULES, payload({ header: { freezeStock: true } as never })),
      ).rejects.toMatchObject({ status: 422 });
    });

    it.each(['bookQty', 'countedQty'])(
      'refuses %s on a document that reconciles nothing',
      async (field) => {
        await expect(
          service.save(
            OPENING_RULES,
            payload({
              lines: [
                {
                  lineNo: 1,
                  itemId: ITEM_ID,
                  uomId: UOM_ID,
                  baseUomId: BASE_UOM_ID,
                  toBaseFactor: 12,
                  baseQty: 12,
                  godownId: GODOWN_ID,
                  qty: 1,
                  costRate: 20,
                  [field]: 5,
                },
              ],
            }),
          ),
        ).rejects.toMatchObject({ status: 422 });
      },
    );

    // svi_lot_id is resolved by fn_slt_resolve at post. A client-chosen lot on
    // an opening would let two documents open the same holding under two lots.
    it('refuses a client-chosen lotId on a QTY document, and never writes one', async () => {
      await expect(
        service.save(
          OPENING_RULES,
          payload({
            lines: [
              {
                lineNo: 1,
                itemId: ITEM_ID,
                uomId: UOM_ID,
                baseUomId: BASE_UOM_ID,
                toBaseFactor: 12,
                baseQty: 12,
                godownId: GODOWN_ID,
                qty: 1,
                costRate: 20,
                lotId: SVH_ID,
              },
            ],
          }),
        ),
      ).rejects.toMatchObject({ status: 422 });
      expect(client.stockVoucherItem.createMany).not.toHaveBeenCalled();
    });
  });

  describe('editing and deleting a posted document', () => {
    const posted = {
      svhId: SVH_ID,
      svhRefno: 'OPN/2026-2027/TILL-01/1',
      svhStatus: 'POSTED',
      svhIsDeleted: false,
      svhVoucherType: 'OPENING',
      svhCompanyId: COMPANY_ID,
      svhBranchId: BRANCH_ID,
    };

    it('answers 409 on an update of a POSTED voucher instead of a trigger 500', async () => {
      lockedOverrides = { svh_status: 'POSTED' };

      await expect(
        service.save(OPENING_RULES, payload({ header: { svhId: SVH_ID } as never })),
      ).rejects.toMatchObject({ status: 409 });
      expect(client.stockVoucher.update).not.toHaveBeenCalled();
    });

    it('answers 409 on a DELETE of a POSTED voucher and points at cancel', async () => {
      client.stockVoucher.findUnique.mockResolvedValue(posted);

      await expect(
        service.softDelete(OPENING_RULES, SVH_ID, ACC_YEAR, COMPANY_ID, BRANCH_ID),
      ).rejects.toMatchObject({
        status: 409,
        response: {
          errors: expect.arrayContaining([
            expect.objectContaining({ message: expect.stringContaining('Cancel it') }),
          ]),
        },
      });
      expect(client.stockVoucher.update).not.toHaveBeenCalled();
    });

    it('soft deletes the LINES too — the FK cascade is not a soft delete', async () => {
      client.stockVoucher.findUnique.mockResolvedValue({ ...posted, svhStatus: 'DRAFT' });

      await service.softDelete(OPENING_RULES, SVH_ID, ACC_YEAR, COMPANY_ID, BRANCH_ID);

      expect(client.stockVoucherItem.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { sviVoucherId: SVH_ID, sviAccYear: ACC_YEAR },
          data: expect.objectContaining({ sviIsDeleted: true }),
        }),
      );
    });

    it('reverses an OPENING in process, without ever naming fn_svh_cancel', async () => {
      client.stockVoucher.findUnique.mockResolvedValue(posted);
      // The header lock re-reads the status under FOR UPDATE; the moving-
      // average phase's advisory lock and the policy check share the mock.
      client.$queryRaw.mockResolvedValue([{ status: 'POSTED', refno: posted.svhRefno, locked: 1 }]);
      jest.spyOn(service, 'getById').mockResolvedValue({
        header: { svhId: SVH_ID, refno: posted.svhRefno, status: 'CANCELLED' } as never,
        lines: [],
      });

      const result = await service.cancel(
        OPENING_RULES,
        SVH_ID,
        ACC_YEAR,
        'wrong figures',
        COMPANY_ID,
        BRANCH_ID,
        USER_ID,
      );

      // stock.fn_svh_cancel does not exist on this deployment any more than
      // fn_svh_post does; a $queryRaw naming it is the 500 this path used to be.
      const named = client.$queryRaw.mock.calls.some((call: unknown[]) =>
        JSON.stringify(call).includes('fn_svh_cancel'),
      );
      expect(named).toBe(false);
      // Reversal rows, balances, the lot costs (notes 92), the item average and
      // its stamp, lot totals, header totals — seven set-based statements.
      expect(client.$executeRaw).toHaveBeenCalledTimes(7);
      // The header moves to CANCELLED and carries NOTHING else about the
      // cancellation: who did it, when, and why are the trail's, and writing
      // them twice is what this asserts against.
      const [[headerUpdate]] = client.stockVoucher.update.mock.calls;
      expect(headerUpdate.data).toEqual(
        expect.objectContaining({ svhStatus: 'CANCELLED', svhVersionNo: { increment: 1 } }),
      );
      expect(Object.keys(headerUpdate.data)).toEqual(
        expect.not.arrayContaining(['svhCancelledOn', 'svhCancelledBy', 'svhCancelReason']),
      );
      expect(result.rowsReversed).toBe(2);
      expect(client.txnStatusLog.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            tslToStatus: 'CANCELLED',
            tslRemarks: 'wrong figures',
            tslChangedBy: USER_ID,
          }),
        }),
      );
    });

    it('refuses under the header lock when a concurrent cancel got there first', async () => {
      client.stockVoucher.findUnique.mockResolvedValue(posted);
      client.$queryRaw.mockResolvedValue([{ status: 'CANCELLED', refno: posted.svhRefno }]);

      await expect(
        service.cancel(OPENING_RULES, SVH_ID, ACC_YEAR, 'wrong figures', COMPANY_ID, BRANCH_ID),
      ).rejects.toMatchObject({ status: 409 });
      expect(client.$executeRaw).not.toHaveBeenCalled();
      expect(client.stockVoucher.update).not.toHaveBeenCalled();
    });

    it('refuses to cancel a despatch that is IN_TRANSIT — goods on a lorry cannot be un-sent', async () => {
      const transferRules: StockVoucherTypeRules = {
        ...OPENING_RULES,
        voucherType: 'TRANSFER_OUT',
        displayName: 'Stock transfer',
        postShape: 'TRANSFER_OUT',
      };
      client.stockVoucher.findUnique.mockResolvedValue({
        ...posted,
        svhStatus: 'IN_TRANSIT',
        svhVoucherType: 'TRANSFER_OUT',
        svhRefno: 'TRF/x',
      });
      // The engine's transfer guard reads the status first, under its own query.
      client.$queryRaw.mockResolvedValue([{ status: 'IN_TRANSIT', refno: 'TRF/x' }]);

      await expect(
        service.cancel(transferRules, SVH_ID, ACC_YEAR, 'sent by mistake', COMPANY_ID, BRANCH_ID),
      ).rejects.toMatchObject({
        status: 409,
        response: expect.objectContaining({
          errors: expect.arrayContaining([
            expect.objectContaining({
              message: expect.stringContaining('cannot be cancelled on paper'),
            }),
          ]),
        }),
      });
      expect(client.$executeRaw).not.toHaveBeenCalled();
      expect(client.stockVoucher.update).not.toHaveBeenCalled();
    });

    it('cancels a DRAFT by moving the header alone — no ledger, no engine', async () => {
      client.stockVoucher.findUnique.mockResolvedValue({ ...posted, svhStatus: 'DRAFT' });
      // The draft path's only read is the header lock, which must see DRAFT.
      client.$queryRaw.mockResolvedValue([{ status: 'DRAFT', refno: posted.svhRefno }]);
      jest.spyOn(service, 'getById').mockResolvedValue({
        header: { svhId: SVH_ID, refno: posted.svhRefno, status: 'CANCELLED' } as never,
        lines: [],
      });

      const result = await service.cancel(
        OPENING_RULES,
        SVH_ID,
        ACC_YEAR,
        'raised by mistake',
        COMPANY_ID,
        BRANCH_ID,
        USER_ID,
      );

      // Nothing was written to stock_ledger, so nothing may be reversed: the
      // five set-based statements of a posted cancellation must not run. The
      // ONE raw statement a draft cancel runs retires the draft's size /
      // colour / model rows (notes 149 #3): for a draft, cancel is the delete.
      const rawSql = (client.$executeRaw as jest.Mock).mock.calls.map((call: unknown[]) =>
        (call[0] as TemplateStringsArray).join('?'),
      );
      expect(rawSql).toEqual([expect.stringContaining('UPDATE stock.stock_batch_detail')]);
      expect(rawSql[0]).not.toContain('stock_ledger');
      expect(result.rowsReversed).toBe(0);
      const [[headerUpdate]] = client.stockVoucher.update.mock.calls;
      expect(headerUpdate.data).toEqual(
        expect.objectContaining({ svhStatus: 'CANCELLED', svhVersionNo: { increment: 1 } }),
      );
      // The reason is the whole difference between this and a soft delete, so
      // the trail row carries it and says CANCELLED, not DELETED.
      expect(client.txnStatusLog.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            tslFromStatus: 'DRAFT',
            tslToStatus: 'CANCELLED',
            tslRemarks: 'raised by mistake',
          }),
        }),
      );
    });

    it('refuses under the header lock when a DRAFT was posted mid-flight', async () => {
      client.stockVoucher.findUnique.mockResolvedValue({ ...posted, svhStatus: 'DRAFT' });
      client.$queryRaw.mockResolvedValue([{ status: 'POSTED', refno: posted.svhRefno }]);

      await expect(
        service.cancel(OPENING_RULES, SVH_ID, ACC_YEAR, 'raised by mistake', COMPANY_ID, BRANCH_ID),
      ).rejects.toMatchObject({ status: 409 });
      expect(client.stockVoucher.update).not.toHaveBeenCalled();
    });

    it('still refuses a DRAFT TRANSFER — cancelling it would strand the despatch', async () => {
      const transferRules: StockVoucherTypeRules = {
        ...OPENING_RULES,
        voucherType: 'TRANSFER_IN',
        displayName: 'Stock transfer receipt',
        postShape: 'TRANSFER_IN',
      };
      client.stockVoucher.findUnique.mockResolvedValue({
        ...posted,
        svhStatus: 'DRAFT',
        svhVoucherType: 'TRANSFER_IN',
      });

      await expect(
        service.cancel(transferRules, SVH_ID, ACC_YEAR, 'sent by mistake', COMPANY_ID, BRANCH_ID),
      ).rejects.toMatchObject({ status: 409 });
      expect(client.stockVoucher.update).not.toHaveBeenCalled();
      expect(client.$queryRaw).not.toHaveBeenCalled();
    });

    it('refuses to cancel with no reason', async () => {
      await expect(
        service.cancel(OPENING_RULES, SVH_ID, ACC_YEAR, '   ', COMPANY_ID, BRANCH_ID),
      ).rejects.toMatchObject({ status: 422 });
    });
  });

  // ── notes 160 B — recall an untouched branch despatch ───────────────────
  describe('recall', () => {
    const despatchRules: StockVoucherTypeRules = {
      ...OPENING_RULES,
      voucherType: 'TRANSFER_OUT',
      displayName: 'Stock transfer',
      postShape: 'TRANSFER_OUT',
      allowsLoading: true,
    };
    const despatch = (overrides: Record<string, unknown> = {}) => ({
      svhId: SVH_ID,
      svhRefno: 'TRF/2026-2027/D1/00017',
      svhStatus: 'IN_TRANSIT',
      svhIsDeleted: false,
      svhVoucherType: 'TRANSFER_OUT',
      svhCompanyId: COMPANY_ID,
      svhBranchId: BRANCH_ID,
      svhToBranchId: '01000000-0000-7000-8000-0000000000b2',
      svhTenantId: null,
      svhDeviceId: DEVICE_ID,
      svhSessionId: null,
      ...overrides,
    });
    const recall = (reason = 'Lorry never left') =>
      service.recall(despatchRules, SVH_ID, ACC_YEAR, reason, COMPANY_ID, BRANCH_ID, USER_ID);

    afterEach(() => jest.restoreAllMocks());

    it('recalls through the engine, then writes the CANCELLED step and the audit', async () => {
      client.stockVoucher.findUnique.mockResolvedValue(despatch());
      const engine = jest
        .spyOn(StockPostingService.prototype, 'recall')
        .mockResolvedValue({ rowsReversed: 2, transitRowsClosed: 2 });
      jest.spyOn(service, 'getById').mockResolvedValue({
        header: { svhId: SVH_ID, refno: 'TRF/2026-2027/D1/00017', status: 'CANCELLED', cancelledOn: null } as never,
        lines: [],
      });

      const result = await recall();

      expect(engine).toHaveBeenCalledWith(
        client,
        expect.objectContaining({ svhId: SVH_ID, accYear: ACC_YEAR, companyId: COMPANY_ID }),
        expect.objectContaining({ actor: USER_ID, reason: 'Lorry never left' }),
      );
      expect(client.txnStatusLog.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          tslFromStatus: 'IN_TRANSIT',
          tslToStatus: 'CANCELLED',
          tslRemarks: 'Recalled: Lorry never left',
        }),
      });
      expect(auditLogService.logEntityChange).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'cancel', notes: 'Stock transfer recalled: Lorry never left' }),
      );
      expect(result).toMatchObject({ rowsReversed: 2, transitRowsClosed: 2, status: 'CANCELLED' });
    });

    it.each([
      ['DRAFT', {}, 'STOCK_TRANSFER_NOT_IN_TRANSIT', 'Delete it instead'],
      ['RECEIVED', {}, 'STOCK_TRANSFER_NOT_IN_TRANSIT', 'Transfer it back instead'],
      ['POSTED', { svhToBranchId: null }, 'STOCK_TRANSFER_NOT_IN_TRANSIT', 'Cancel it instead'],
      ['CANCELLED', {}, 'STOCK_VOUCHER_ALREADY_CANCELLED', 'already cancelled'],
    ])('refuses a %s document before any transaction opens', async (status, extra, code, words) => {
      client.stockVoucher.findUnique.mockResolvedValue(despatch({ svhStatus: status, ...extra }));

      await expect(recall()).rejects.toMatchObject({
        status: 409,
        response: expect.objectContaining({
          errors: [expect.objectContaining({ code, message: expect.stringContaining(words) })],
        }),
      });
      expect(client.$transaction).not.toHaveBeenCalled();
    });

    it('refuses a recall with no reason', async () => {
      await expect(recall('   ')).rejects.toMatchObject({ status: 422 });
      expect(client.stockVoucher.findUnique).not.toHaveBeenCalled();
    });
  });

  describe('post', () => {
    it('refuses without running the engine when the preflight found a problem', async () => {
      client.stockVoucher.findUnique.mockResolvedValue({
        svhId: SVH_ID,
        svhRefno: 'OPN/2026-2027/TILL-01/1',
        svhStatus: 'DRAFT',
        svhIsDeleted: false,
        svhVoucherType: 'OPENING',
        svhCompanyId: COMPANY_ID,
        svhBranchId: BRANCH_ID,
      });
      jest.spyOn(service, 'validate').mockResolvedValue([
        {
          sviId: 'svi1',
          lineNo: 3,
          splitNo: 1,
          itemId: ITEM_ID,
          itemCode: 'SALT',
          itemName: 'Salt',
          problem: 'this holding already has an opening in this year',
        },
      ]);

      await expect(
        service.post(OPENING_RULES, SVH_ID, ACC_YEAR, COMPANY_ID, BRANCH_ID),
      ).rejects.toMatchObject({ status: 422 });
      // Notes 143 #2 — refused INSIDE the post's transaction now, so it rolls
      // back; what matters is that the engine never wrote a ledger row.
      expect(client.$executeRaw).not.toHaveBeenCalled();
      expect(client.txnStatusLog.create).not.toHaveBeenCalled();
    });

    it('runs the preflight under the row lock and the item locks, in that order (notes 143 #2)', async () => {
      client.stockVoucher.findUnique.mockResolvedValue(storedHeader());
      const order: string[] = [];
      const queryRaw = client.$queryRaw.getMockImplementation()!;
      client.$queryRaw.mockImplementation((strings: TemplateStringsArray, ...values: unknown[]) => {
        const sql = Array.isArray(strings) ? strings.join('?') : '';
        if (sql.includes('svh_company_id, svh_branch_id') && sql.includes('FOR UPDATE')) {
          order.push('row lock');
        } else if (sql.includes('pg_advisory_xact_lock(hashtextextended')) {
          order.push('item locks');
        }
        return queryRaw(strings, ...values);
      });
      const validate = jest.spyOn(service, 'validate').mockImplementation(async () => {
        order.push('preflight');
        return [
          {
            sviId: 'svi1',
            lineNo: 1,
            splitNo: 1,
            itemId: ITEM_ID,
            itemCode: 'SALT',
            itemName: 'Salt',
            problem: 'this holding already has an opening in this year',
          },
        ];
      });

      await expect(
        service.post(OPENING_RULES, SVH_ID, ACC_YEAR, COMPANY_ID, BRANCH_ID),
      ).rejects.toMatchObject({ status: 422 });

      expect(order).toEqual(['row lock', 'item locks', 'preflight']);
      // Handed the transaction, so it reads what the locks now hold.
      expect(validate.mock.calls[0][5]).toBe(client);
    });

    it('refuses a draft re-filed under the wrong year at post (notes 143 #6)', async () => {
      client.stockVoucher.findUnique.mockResolvedValue(storedHeader());
      lockedOverrides = { doc_date: '2027-04-02' };

      const refusal = await refusalOf(
        service.post(OPENING_RULES, SVH_ID, ACC_YEAR, COMPANY_ID, BRANCH_ID),
      );

      expect(refusal).toMatchObject({
        status: 422,
        errors: [{ field: 'docDate', code: StockErrorCode.DOC_DATE_OUTSIDE_YEAR }],
      });
      expect(client.$executeRaw).not.toHaveBeenCalled();
    });
  });

  // ══════════════════════════════════════════════════════════════════════════
  //  §15 — PHYSICAL: a count is not an opening
  //
  //  Every assertion below is a rule the OPENING satisfied by accident, so
  //  each one is paired with the opening suite above rather than replacing it:
  //  the FIRST test of this module is that opening-stock-voucher still behaves.
  // ══════════════════════════════════════════════════════════════════════════
  describe('PHYSICAL — the six shared-service changes', () => {
    /**
     * The three holdings of 19_physical_stock_flow.md, as stock_balance holds
     * them: MILK 55 batch B-2604, SALT 120, SUGAR 60.
     */
    const balanceRow = (overrides: Record<string, unknown> = {}) => ({
      sbl_lot_id: LOT_ID,
      sbl_item_id: ITEM_ID,
      sbl_godown_id: GODOWN_ID,
      sbl_bucket: 'SALEABLE',
      sbl_base_uom_id: BASE_UOM_ID,
      sbl_on_hand_qty: new Prisma.Decimal(120),
      sbl_batch_no: 'B-2604',
      sbl_expiry_date: new Date('2027-04-01T00:00:00Z'),
      sbl_mrp: new Prisma.Decimal(25),
      sbl_sale_price: new Prisma.Decimal(24),
      sbl_supplier_id: null,
      slt_mfg_date: new Date('2026-04-01T00:00:00Z'),
      slt_serial_no: null,
      ...overrides,
    });

    /**
     * A COUNT save makes TWO raw calls inside the transaction — the numbering
     * helper's advisory lock, then the balance read — so the mock has to
     * dispatch on the statement rather than answer both the same way.
     */
    const stubBalance = (rows: Array<Record<string, unknown>> = [balanceRow()]) => {
      client.$queryRaw.mockImplementation((strings: TemplateStringsArray) =>
        Promise.resolve(
          strings.join(' ').includes('stock_balance')
            ? rows
            : strings.join(' ').includes('svh_freeze_stock = true')
              ? [] // notes 150 #2 — no other freeze holds the godown
              : [{ locked: 1, next_slno: BigInt(1) }],
        ),
      );
    };

    const countPayload = (overrides: Partial<SaveStockVoucherDto> = {}): SaveStockVoucherDto =>
      ({
        header: {
          accYear: ACC_YEAR,
          companyId: COMPANY_ID,
          branchId: BRANCH_ID,
          deviceId: DEVICE_ID,
          docDate: '2026-06-30',
          toGodownId: GODOWN_ID,
          userId: USER_ID,
          ...(overrides.header ?? {}),
        },
        lines: overrides.lines ?? [
          { lineNo: 1, itemId: ITEM_ID, godownId: GODOWN_ID, lotId: LOT_ID, countedQty: 118 },
        ],
      }) as SaveStockVoucherDto;

    const expectCountRefusal = async (dto: SaveStockVoucherDto, fragment: string) => {
      await expect(service.save(PHYSICAL_RULES, dto)).rejects.toMatchObject({
        response: {
          success: false,
          errors: expect.arrayContaining([
            expect.objectContaining({ message: expect.stringContaining(fragment) }),
          ]),
        },
      });
    };

    beforeEach(() => stubBalance());

    it('leaves the OPENING zero-quantity refusal alone — §3.2 gates, it does not relax', async () => {
      // The rule INVERTS under COUNT, so the proof that it was gated rather
      // than deleted is that an opening still trips it.
      await expect(
        service.save(
          OPENING_RULES,
          payload({
            lines: [
              {
                lineNo: 1,
                itemId: ITEM_ID,
                uomId: UOM_ID,
                baseUomId: BASE_UOM_ID,
                toBaseFactor: 12,
                baseQty: 120,
                godownId: GODOWN_ID,
                qty: 0,
                costRate: 20,
              },
            ],
          }),
        ),
      ).rejects.toMatchObject({
        response: {
          errors: expect.arrayContaining([
            expect.objectContaining({ message: 'Line 1 has no quantity.' }),
          ]),
        },
      });
    });

    it('accepts a count line with no quantity at all — every one of them has none', async () => {
      await service.save(PHYSICAL_RULES, countPayload());

      const line = createdLine();
      expect(Number(line.sviQty)).toBe(0);
      expect(Number(line.sviBaseQty)).toBe(0);
      expect(Number(line.sviFreeQty)).toBe(0);
      expect(Number(line.sviFreeBaseQty)).toBe(0);
      // §3.3 — 0 in BOTH directions, on purpose: the overage is valued from
      // the rate source, the shortage by fn_sml_cost_default.
      expect(Number(line.sviCostRate)).toBe(0);
    });

    it('refuses a count line that states a quantity to move — that is an ADJUSTMENT', async () => {
      await expectCountRefusal(
        countPayload({
          lines: [
            {
              lineNo: 1,
              itemId: ITEM_ID,
              godownId: GODOWN_ID,
              lotId: LOT_ID,
              countedQty: 118,
              qty: 5,
            },
          ] as never,
        }),
        'a count line states what was FOUND',
      );
    });

    it('refuses a client-supplied book quantity — a book figure the client chose is a wish', async () => {
      await expectCountRefusal(
        countPayload({
          lines: [
            {
              lineNo: 1,
              itemId: ITEM_ID,
              godownId: GODOWN_ID,
              lotId: LOT_ID,
              countedQty: 118,
              bookQty: 118,
            },
          ] as never,
        }),
        'bookQty is read from stock_balance',
      );
    });

    it('refuses an absent countedQty — absent is NOT COUNTED YET, not "0 found"', async () => {
      await expectCountRefusal(
        countPayload({
          lines: [{ lineNo: 7, itemId: ITEM_ID, godownId: GODOWN_ID, lotId: LOT_ID }] as never,
        }),
        'Line 7 has not been counted yet',
      );
    });

    it('accepts countedQty 0 — nothing found is a full shortage, and a real answer', async () => {
      await service.save(
        PHYSICAL_RULES,
        countPayload({
          lines: [
            { lineNo: 1, itemId: ITEM_ID, godownId: GODOWN_ID, lotId: LOT_ID, countedQty: 0 },
          ] as never,
        }),
      );

      const line = createdLine();
      expect(Number(line.sviCountedQty)).toBe(0);
      // svi_diff_qty is GENERATED as counted − book, so the shortage of 120 is
      // the DATABASE's arithmetic, never ours.
      expect(Number(line.sviBookQty)).toBe(120);
    });

    it('refuses a negative count — only the derived difference is signed', async () => {
      await expectCountRefusal(
        countPayload({
          lines: [
            { lineNo: 1, itemId: ITEM_ID, godownId: GODOWN_ID, lotId: LOT_ID, countedQty: -2 },
          ] as never,
        }),
        'countedQty is a count and cannot be negative',
      );
    });

    it('stores the book quantity stock_balance answered, not the one that was sent', async () => {
      // The line says 118 was counted; the shelf record says 120 was expected.
      // Nothing in the payload could have told the server 120.
      await service.save(PHYSICAL_RULES, countPayload());

      const line = createdLine();
      expect(Number(line.sviBookQty)).toBe(120);
      expect(Number(line.sviCountedQty)).toBe(118);
    });

    it('copies the holding onto the line, so the printed sheet and the document agree', async () => {
      await service.save(PHYSICAL_RULES, countPayload());

      const line = createdLine();
      expect(line.sviBatchNo).toBe('B-2604');
      expect(Number(line.sviMrp)).toBe(25);
      expect(Number(line.sviSalePrice)).toBe(24);
      expect(line.sviExpiryDate).toEqual(new Date('2027-04-01T00:00:00Z'));
      expect(line.sviMfgDate).toEqual(new Date('2026-04-01T00:00:00Z'));
    });

    it('writes the lot the sheet named, and counts in the base unit with factor 1', async () => {
      await service.save(PHYSICAL_RULES, countPayload());

      const line = createdLine();
      // The one place a count breaks the opening's iron rule: the lot is WHERE
      // THE BOOK FIGURE CAME FROM, and re-resolving would find a different one.
      expect(line.sviLotId).toBe(LOT_ID);
      expect(line.sviUomId).toBe(BASE_UOM_ID);
      expect(line.sviBaseUomId).toBe(BASE_UOM_ID);
      expect(Number(line.sviToBaseFactor)).toBe(1);
    });

    it('never sends the generated difference, on a document that is entirely about it', async () => {
      await service.save(PHYSICAL_RULES, countPayload());

      expect(createdLine()).not.toHaveProperty('sviDiffQty');
    });

    it('refuses a lot with no live balance row — the sheet is out of date', async () => {
      stubBalance([]);

      await expectCountRefusal(countPayload(), 'regenerate the count sheet');
    });

    it('refuses a lot that belongs to another item', async () => {
      stubBalance([balanceRow({ sbl_item_id: OTHER_ITEM_ID })]);

      await expectCountRefusal(countPayload(), 'belongs to another item');
    });

    it('refuses a line in a godown the count does not name — a count is per godown', async () => {
      await expectCountRefusal(
        countPayload({
          lines: [
            {
              lineNo: 1,
              itemId: ITEM_ID,
              godownId: OTHER_GODOWN_ID,
              lotId: LOT_ID,
              countedQty: 118,
            },
          ] as never,
        }),
        'is in a different godown',
      );
    });

    it('stores AVG_COST when the payload names no rate source — §3.3', async () => {
      await service.save(PHYSICAL_RULES, countPayload());

      // MANUAL, the honest default for an opening, makes the engine refuse an
      // overage line: there is nothing behind "the storekeeper types it" on a
      // count sheet.
      expect(client.stockVoucher.create.mock.calls[0][0].data.svhRateSource).toBe('AVG_COST');
    });

    it('honours an explicit rate source over the type default', async () => {
      await service.save(
        PHYSICAL_RULES,
        countPayload({ header: { rateSource: 'LAST_PURCHASE' } as never }),
      );

      expect(client.stockVoucher.create.mock.calls[0][0].data.svhRateSource).toBe('LAST_PURCHASE');
    });

    it('leaves the OPENING default alone — no defaultRateSource, no substitution', async () => {
      await service.save(OPENING_RULES, payload({ header: { rateSource: undefined } as never }));

      expect(client.stockVoucher.create.mock.calls[0][0].data.svhRateSource).toBeNull();
    });

    it('refuses a freeze with no window, before ck_svh_freeze fires', async () => {
      await expectCountRefusal(
        countPayload({ header: { freezeStock: true } as never }),
        'A freeze needs both freezeFrom and freezeTo',
      );
    });

    it('accepts a freeze with a window, and stores both instants', async () => {
      await service.save(
        PHYSICAL_RULES,
        countPayload({
          header: {
            freezeStock: true,
            freezeFrom: '2026-06-30T20:00:00+05:30',
            freezeTo: '2026-06-30T23:00:00+05:30',
          } as never,
        }),
      );

      const header = client.stockVoucher.create.mock.calls[0][0].data;
      expect(header.svhFreezeStock).toBe(true);
      expect(header.svhFreezeFrom).toEqual(new Date('2026-06-30T20:00:00+05:30'));
    });

    it('refuses a freeze window that ends before it starts, comparing INSTANTS', async () => {
      await expectCountRefusal(
        countPayload({
          header: {
            freezeStock: true,
            // Lexically '…20:00+05:30' sorts AFTER '…23:00Z'; in fact it is
            // 14:30Z and comes three and a half hours earlier.
            freezeFrom: '2026-06-30T23:00:00Z',
            freezeTo: '2026-06-30T20:00:00+05:30',
          } as never,
        }),
        'freezeTo must be after freezeFrom',
      );
    });

    // ── notes 150 — the physical stock review ───────────────────────────────
    it('#1 refuses two lines that count the same holding (lot × godown × bucket)', async () => {
      await expect(
        service.save(
          PHYSICAL_RULES,
          countPayload({
            lines: [
              { lineNo: 1, itemId: ITEM_ID, godownId: GODOWN_ID, lotId: LOT_ID, countedQty: 3 },
              { lineNo: 2, itemId: ITEM_ID, godownId: GODOWN_ID, lotId: LOT_ID, countedQty: 3 },
            ] as never,
          }),
        ),
      ).rejects.toMatchObject({
        status: 422,
        response: {
          errors: expect.arrayContaining([
            expect.objectContaining({
              field: 'lines.1',
              code: StockErrorCode.COUNT_HOLDING_DUPLICATE,
              message: expect.stringContaining('as row 1'),
            }),
          ]),
        },
      });
      expect(client.stockVoucher.create).not.toHaveBeenCalled();
    });

    it('#1 still allows the same lot in two buckets — those are two holdings', async () => {
      stubBalance([balanceRow(), balanceRow({ sbl_bucket: 'DAMAGED' })]);
      await service.save(
        PHYSICAL_RULES,
        countPayload({
          lines: [
            { lineNo: 1, itemId: ITEM_ID, godownId: GODOWN_ID, lotId: LOT_ID, countedQty: 3 },
            {
              lineNo: 2,
              itemId: ITEM_ID,
              godownId: GODOWN_ID,
              lotId: LOT_ID,
              bucket: 'DAMAGED',
              countedQty: 1,
            },
          ] as never,
        }),
      );
      expect(client.stockVoucherItem.createMany.mock.calls[0][0].data).toHaveLength(2);
    });

    it('#2 refuses a freeze on a godown another DRAFT count holds frozen over the window (409)', async () => {
      client.$queryRaw.mockImplementation((strings: TemplateStringsArray) => {
        const sql = strings.join(' ');
        if (sql.includes('svh_freeze_stock = true')) {
          return Promise.resolve([
            {
              svh_refno: 'PHY0004',
              svh_freeze_from: new Date('2026-06-30T13:00:00+05:30'),
              svh_freeze_to: new Date('2026-06-30T16:30:00+05:30'),
            },
          ]);
        }
        return Promise.resolve(
          sql.includes('stock_balance') ? [balanceRow()] : [{ locked: 1, next_slno: BigInt(1) }],
        );
      });

      await expect(
        service.save(
          PHYSICAL_RULES,
          countPayload({
            header: {
              freezeStock: true,
              freezeFrom: '2026-06-30T15:00:00+05:30',
              freezeTo: '2026-06-30T18:00:00+05:30',
            } as never,
          }),
        ),
      ).rejects.toMatchObject({
        status: 409,
        response: {
          errors: [
            expect.objectContaining({
              field: 'freezeStock',
              code: StockErrorCode.FREEZE_GODOWN_HELD,
              // The other count, and its window on the shop's clock, 12-hour.
              message: expect.stringContaining('PHY0004 from 30-06-2026 01:00 PM to 30-06-2026 04:30 PM'),
            }),
          ],
        },
      });
      expect(client.stockVoucher.create).not.toHaveBeenCalled();
    });

    it('#3 refuses a docDatetime more than 15 minutes from the server clock with no syncDate', async () => {
      const threeHoursAgo = new Date(Date.now() - 3 * 3_600_000).toISOString();
      await expect(
        service.save(PHYSICAL_RULES, countPayload({ header: { docDatetime: threeHoursAgo } as never })),
      ).rejects.toMatchObject({
        status: 422,
        response: {
          errors: expect.arrayContaining([
            expect.objectContaining({
              field: 'docDatetime',
              code: StockErrorCode.DOC_DATETIME_OUT_OF_RANGE,
            }),
          ]),
        },
      });
    });

    it('#3 accepts a backdated docDatetime that declares its offline sync, within a week', async () => {
      const threeHoursAgo = new Date(Date.now() - 3 * 3_600_000).toISOString();
      await service.save(
        PHYSICAL_RULES,
        countPayload({
          header: { docDatetime: threeHoursAgo, syncDate: new Date().toISOString() } as never,
        }),
      );
      expect(client.stockVoucher.create.mock.calls[0][0].data.svhDocDatetime).toEqual(
        new Date(threeHoursAgo),
      );

      // ...but not one that claims to have been keyed AFTER it synced, nor one
      // that trails by more than seven days.
      await expectCountRefusal(
        countPayload({
          header: {
            docDatetime: new Date().toISOString(),
            syncDate: threeHoursAgo,
          } as never,
        }),
        'keyed before it syncs',
      );
      await expectCountRefusal(
        countPayload({
          header: {
            docDatetime: new Date(Date.now() - 8 * 24 * 3_600_000).toISOString(),
            syncDate: new Date().toISOString(),
          } as never,
        }),
        'at most 7 days',
      );
    });

    it('#4 reports the lines whose BOOK figure a re-save re-based, with the old figure', async () => {
      const LINE_ID = '01000000-0000-7000-8000-0000000000e1';
      // An UPDATE: the row lock must find a live PHYSICAL draft of this scope.
      client.$queryRaw.mockImplementation((strings: TemplateStringsArray) => {
        const sql = strings.join(' ');
        if (sql.includes('FOR UPDATE')) {
          return Promise.resolve([
            {
              status: 'DRAFT',
              refno: 'PHY0001',
              locked: 1,
              ...lockedHeader({ svh_refno: 'PHY0001', svh_voucher_type: 'PHYSICAL', doc_date: '2026-06-30' }),
            },
          ]);
        }
        if (sql.includes('stock_balance')) return Promise.resolve([balanceRow()]);
        if (sql.includes('svh_freeze_stock = true')) return Promise.resolve([]);
        return Promise.resolve([{ locked: 1, next_slno: BigInt(1) }]);
      });
      client.stockVoucherItem.findMany.mockResolvedValue([
        {
          sviId: LINE_ID,
          sviLineNo: 1,
          sviSplitNo: 1,
          sviItemId: ITEM_ID,
          sviGodownId: GODOWN_ID,
          sviLotId: LOT_ID,
          sviBucket: 'SALEABLE',
          // Drawn when the shelf held 100; stock_balance now says 120.
          sviBookQty: new Prisma.Decimal(100),
          sviCountedQty: new Prisma.Decimal(118),
        },
      ]);

      const result = await service.save(
        PHYSICAL_RULES,
        countPayload({
          header: { svhId: SVH_ID } as never,
          lines: [
            {
              sviId: LINE_ID,
              lineNo: 1,
              itemId: ITEM_ID,
              godownId: GODOWN_ID,
              lotId: LOT_ID,
              countedQty: 118,
            },
          ] as never,
        }),
      );

      expect(result.bookChanges).toEqual([
        { sviId: LINE_ID, lineNo: 1, previousBookQty: 100, bookQty: 120 },
      ]);
      // The header totals follow the NEW book: net variance 118 − 120 = −2.
      const totals = client.stockVoucher.update.mock.calls.at(-1)[0].data;
      expect(Number(totals.svhTotalQty)).toBe(-2);
    });

    it('#5 values a draft count\'s header as the net variance at the holding\'s average', async () => {
      stubBalance([
        balanceRow({
          sbl_avg_cost_rate: new Prisma.Decimal(20),
          sbl_avg_cost_rate_wot: new Prisma.Decimal(19.047619),
        }),
      ]);
      await service.save(
        PHYSICAL_RULES,
        countPayload({ header: { totalQty: 999999, lineCount: 77 } as never }),
      );

      // counted 118 against book 120: −2 × 20.00 = −40.00; −2 × 19.047619 → −38.10.
      const totals = client.stockVoucher.update.mock.calls.at(-1)[0].data;
      expect(totals.svhLineCount).toBe(1);
      expect(Number(totals.svhTotalQty)).toBe(-2);
      expect(Number(totals.svhTotalValue)).toBe(-40);
      expect(Number(totals.svhTotalValueWot)).toBe(-38.1);
    });

    it('#8 refuses to cancel a POSTED count once a later count has posted on one of its holdings', async () => {
      client.stockVoucher.findUnique.mockResolvedValue({
        svhId: SVH_ID,
        svhRefno: 'PHY0005',
        svhStatus: 'POSTED',
        svhIsDeleted: false,
        svhVoucherType: 'PHYSICAL',
        svhCompanyId: COMPANY_ID,
        svhBranchId: BRANCH_ID,
      });
      client.$queryRaw.mockImplementation((strings: TemplateStringsArray) => {
        const sql = strings.join(' ');
        if (sql.includes('later.svh_refno')) {
          return Promise.resolve([
            {
              later_refno: 'PHY0006',
              line_no: 2,
              later_posted_on: new Date('2026-10-24T11:05:00+05:30'),
            },
          ]);
        }
        return Promise.resolve([{ status: 'POSTED', refno: 'PHY0005', locked: 1 }]);
      });
      const engineCancel = jest.spyOn(
        (service as unknown as { stockPosting: StockPostingService }).stockPosting,
        'cancel',
      );

      await expect(
        service.cancel(PHYSICAL_RULES, SVH_ID, ACC_YEAR, 'miscounted', COMPANY_ID, BRANCH_ID),
      ).rejects.toMatchObject({
        status: 409,
        response: {
          errors: [
            expect.objectContaining({
              code: StockErrorCode.COUNT_SUPERSEDED,
              message: expect.stringContaining(
                'Line 2 of PHY0005 was counted again by PHY0006, posted 24-10-2026 11:05 AM',
              ),
            }),
          ],
        },
      });
      expect(engineCancel).not.toHaveBeenCalled();
      expect(client.stockVoucher.update).not.toHaveBeenCalled();
    });

    // ── §5.3 — the reason, and the ledger's vocabulary ────────────────────
    //
    // srm_allowed_txn_types holds sml_txn_type values. Compared against the
    // DOCUMENT type, every reason the seed ships for counts would be refused —
    // a bug that stayed invisible because OPENING, the one type whose document
    // and ledger names coincide, cites no reasons at all.
    describe('the header reason', () => {
      const REASON_ID = '01000000-0000-7000-8000-000000000031';

      const stubReason = (overrides: Record<string, unknown> = {}) =>
        client.stockReasonMaster.findMany.mockResolvedValue([
          {
            srmId: REASON_ID,
            srmCode: 'SHRINK',
            srmName: 'Shrinkage',
            srmIsActive: true,
            srmAllowedTxnTypes: ['PHYSICAL_PLUS', 'PHYSICAL_MINUS'],
            srmRequireRemarks: false,
            ...overrides,
          },
        ]);

      it('accepts a reason scoped to the LEDGER types this document posts', async () => {
        stubReason();

        await service.save(
          PHYSICAL_RULES,
          countPayload({ header: { reasonId: REASON_ID } as never }),
        );

        expect(client.stockVoucher.create.mock.calls[0][0].data.svhReasonId).toBe(REASON_ID);
      });

      it('refuses a reason scoped to another movement entirely', async () => {
        stubReason({ srmAllowedTxnTypes: ['ADJUST_MINUS'], srmCode: 'WRITEOFF' });

        await expectCountRefusal(
          countPayload({ header: { reasonId: REASON_ID } as never }),
          'it is restricted to ADJUST_MINUS',
        );
      });

      it('treats an empty allowed-types array as permissive — it is the column default', async () => {
        stubReason({ srmAllowedTxnTypes: [] });

        await expect(
          service.save(PHYSICAL_RULES, countPayload({ header: { reasonId: REASON_ID } as never })),
        ).resolves.toBeDefined();
      });

      it('honours srm_require_remarks rather than inventing a second rule here', async () => {
        stubReason({ srmRequireRemarks: true, srmCode: 'DAMAGE', srmName: 'Damage' });

        await expectCountRefusal(
          countPayload({ header: { reasonId: REASON_ID } as never }),
          'requires a remark saying what happened',
        );
      });

      it('lets a line inherit the document remark for a reason that needs one', async () => {
        stubReason({ srmRequireRemarks: true });

        await expect(
          service.save(
            PHYSICAL_RULES,
            countPayload({
              header: { reasonId: REASON_ID, remarks: 'Half-yearly count, aisle 3' } as never,
              lines: [
                {
                  lineNo: 1,
                  itemId: ITEM_ID,
                  godownId: GODOWN_ID,
                  lotId: LOT_ID,
                  countedQty: 118,
                  reasonId: REASON_ID,
                },
              ] as never,
            }),
          ),
        ).resolves.toBeDefined();
      });

      it('refuses an inactive reason — retiring one was a decision', async () => {
        stubReason({ srmIsActive: false });

        await expectCountRefusal(
          countPayload({ header: { reasonId: REASON_ID } as never }),
          'is inactive',
        );
      });
    });

    // ── delivery tracking (addendum §5.3, decision 68): the SHELF count ─────
    describe('shelfQty — the shelf compared with Physical = book + Billed not delivered', () => {
      /** BND rows of the holding, as readHoldingUndelivered reads them (base unit). */
      const bndRow = (pending: number) => ({
        bill_id: '01a20000-0000-7000-8000-000000000001',
        bill_acc_year: '2026-2027',
        bill_refno: 'WS/0016',
        cust_name: 'ZT-A',
        godown_id: GODOWN_ID,
        item_id: ITEM_ID,
        lot_id: LOT_ID,
        bucket: 'SALEABLE',
        pending_qty: new Prisma.Decimal(pending),
        pending_base: new Prisma.Decimal(pending),
        unit_name: 'Kg',
      });
      const stubBnd = (pending: number[], extra?: (sql: string) => unknown[] | undefined) => {
        client.$queryRaw.mockImplementation((strings: TemplateStringsArray) => {
          const sql = strings.join(' ');
          const hit = extra?.(sql);
          if (hit) return Promise.resolve(hit);
          if (sql.includes('op.pending_qty, op.pending_base')) return Promise.resolve(pending.map(bndRow));
          if (sql.includes('stock_balance')) return Promise.resolve([balanceRow()]);
          if (sql.includes('svh_freeze_stock = true')) return Promise.resolve([]);
          return Promise.resolve([{ locked: 1, next_slno: BigInt(1) }]);
        });
      };
      const shelfLine = (shelf: unknown, more: Record<string, unknown> = {}) =>
        countPayload({
          lines: [{ lineNo: 1, itemId: ITEM_ID, godownId: GODOWN_ID, lotId: LOT_ID, shelfQty: shelf, ...more }] as never,
        });

      it('stores shelf, the BND snapshot, and counted = shelf − BND (variance = shelf − Physical)', async () => {
        // book 120, billed not delivered 30 + 10 → Physical 160; the shelf holds 158.
        stubBnd([30, 10]);
        await service.save(PHYSICAL_RULES, shelfLine(158));

        const line = createdLine();
        expect(Number(line.sviShelfQty)).toBe(158);
        expect(Number(line.sviUndeliveredQty)).toBe(40);
        expect(Number(line.sviCountedQty)).toBe(118);
        expect(Number(line.sviBookQty)).toBe(120);
        // svi_diff_qty (GENERATED) = 118 − 120 = −2 = 158 − 160: shelf − Physical.
      });

      describe('meat shop step 6 — what only the server hands in', () => {
        const at = new Date('2026-06-30T08:12:00Z');
        /** Every raw read as flat SQL with its values. */
        const reads = () => client.$queryRaw.mock.calls.map(([s, ...v]) => Prisma.sql(s as TemplateStringsArray, ...(v as never[])));

        it('without it: the stock now, no shift, no birds — any other sheet is written as before', async () => {
          stubBnd([]);
          await service.save(PHYSICAL_RULES, shelfLine(158));
          expect(client.stockVoucher.create.mock.calls[0][0].data).not.toHaveProperty('svhCountShift');
          expect(client.stockVoucher.create.mock.calls[0][0].data).not.toHaveProperty('svhId');
          expect(createdLine()).not.toHaveProperty('sviCount');
          expect(reads().some((q) => q.sql.includes('sml_doc_datetime') || q.values.some((v) => v instanceof Date))).toBe(false);
        });

        it('docTime: the book and the billed-not-delivered of that moment; its own id, shift and birds', async () => {
          stubBnd([]);
          await service.save(PHYSICAL_RULES, shelfLine(158), undefined, { newSvhId: SVH_ID, docTime: at, countShift: 2, birds: new Map([[1, 76]]) });
          expect(client.stockVoucher.create.mock.calls[0][0].data).toMatchObject({ svhId: SVH_ID, svhDocDatetime: at, svhCountShift: 2 });
          expect(createdLine().sviCount).toBe(76);
          const book = reads().find((q) => q.sql.includes('JOIN stock.stock_lot slt'));
          expect(book?.sql).toMatch(/sbl\.sbl_on_hand_qty, 0\) - COALESCE\(\([\s\S]*sml\.sml_doc_datetime > \?::timestamptz/);
          expect(book?.values).toContain(at);
          // an amended document counts from its first version on; both sides of the comparison say so
          for (const q of [book, reads().find((x) => x.sql.includes('op.pending_qty, op.pending_base'))]) {
            expect(q?.sql).toMatch(/svh_link_src_doc_type <> 'STOCK_VOUCHER'\s+AND old\.svh_status = 'CANCELLED'/);
          }
          const bnd = reads().find((q) => q.sql.includes('op.pending_qty, op.pending_base'));
          expect(bnd?.values.filter((v) => v === at)).not.toHaveLength(0);
        });

        it('a caller\'s transaction is used for the save and the read back; none is opened', async () => {
          stubBnd([]);
          await service.save(PHYSICAL_RULES, shelfLine(158), undefined, { tx: client as unknown as Prisma.TransactionClient });
          expect(client.$transaction).not.toHaveBeenCalled();
          expect((service.getById as jest.Mock).mock.calls.at(-1)?.[5]).toBe(client);
        });

        it('the shift is written on a count only, whatever a caller asks', async () => {
          await service.save(OPENING_RULES, payload(), undefined, { countShift: 1 });
          expect(client.stockVoucher.create.mock.calls[0][0].data).not.toHaveProperty('svhCountShift');
        });
      });

      it('counted may be NEGATIVE: billed before the stock came (decision 68)', async () => {
        // book −6 (billed ahead), billed not delivered 10, the shelf holds 4.
        stubBnd([10], (sql) =>
          sql.includes('stock_balance') ? [balanceRow({ sbl_on_hand_qty: new Prisma.Decimal(-6) })] : undefined,
        );
        await service.save(PHYSICAL_RULES, shelfLine(4));

        const line = createdLine();
        expect(Number(line.sviCountedQty)).toBe(-6);
        expect(Number(line.sviUndeliveredQty)).toBe(10);
        expect(Number(line.sviBookQty)).toBe(-6);
      });

      it('no BND: counted = shelf, snapshot 0', async () => {
        stubBnd([]);
        await service.save(PHYSICAL_RULES, shelfLine(118));
        const line = createdLine();
        expect(Number(line.sviCountedQty)).toBe(118);
        expect(Number(line.sviUndeliveredQty)).toBe(0);
      });

      it('a line counted the old way keeps countedQty, with the BND snapshot beside it', async () => {
        stubBnd([5]);
        await service.save(PHYSICAL_RULES, countPayload());
        const line = createdLine();
        expect(Number(line.sviCountedQty)).toBe(118);
        expect(line.sviShelfQty).toBeNull();
        expect(Number(line.sviUndeliveredQty)).toBe(5);
      });

      it('a shelf line is counted (no COUNT_NOT_COUNTED); shelf 0 is a real answer', async () => {
        stubBnd([]);
        await service.save(PHYSICAL_RULES, shelfLine(0));
        expect(Number(createdLine().sviCountedQty)).toBe(0);
      });

      it('refuses shelfQty with countedQty: PHY_SHELF_AND_COUNTED', async () => {
        stubBnd([]);
        await expect(service.save(PHYSICAL_RULES, shelfLine(10, { countedQty: 10 }))).rejects.toMatchObject({
          response: {
            errors: expect.arrayContaining([
              expect.objectContaining({ code: 'PHY_SHELF_AND_COUNTED', params: { n: 1 } }),
            ]),
          },
        });
      });

      it('refuses a negative shelf: STOCK_COUNT_QTY_NEGATIVE, shelf wording', async () => {
        stubBnd([]);
        await expect(service.save(PHYSICAL_RULES, shelfLine(-1))).rejects.toMatchObject({
          response: {
            errors: expect.arrayContaining([
              expect.objectContaining({
                code: 'STOCK_COUNT_QTY_NEGATIVE',
                message: expect.stringContaining('shelfQty is a count and cannot be negative'),
              }),
            ]),
          },
        });
      });

      it('a re-save whose BND moved: undeliveredChanged, previousUndeliveredQty, WARN PHY_UNDELIVERED_CHANGED', async () => {
        const LINE_ID = '01000000-0000-7000-8000-0000000000e2';
        stubBnd([25], (sql) =>
          sql.includes('FOR UPDATE')
            ? [
                {
                  status: 'DRAFT',
                  refno: 'PHY0001',
                  locked: 1,
                  ...lockedHeader({ svh_refno: 'PHY0001', svh_voucher_type: 'PHYSICAL', doc_date: '2026-06-30' }),
                },
              ]
            : undefined,
        );
        client.stockVoucherItem.findMany.mockResolvedValue([
          {
            sviId: LINE_ID,
            sviLineNo: 1,
            sviSplitNo: 1,
            sviItemId: ITEM_ID,
            sviGodownId: GODOWN_ID,
            sviLotId: LOT_ID,
            sviBucket: 'SALEABLE',
            sviBookQty: new Prisma.Decimal(120),
            sviCountedQty: new Prisma.Decimal(118),
            sviShelfQty: new Prisma.Decimal(158),
            // Drawn when 40 were billed not delivered; a note gave 15 since.
            sviUndeliveredQty: new Prisma.Decimal(40),
          },
        ]);

        const result = await service.save(
          PHYSICAL_RULES,
          countPayload({
            header: { svhId: SVH_ID } as never,
            lines: [
              { sviId: LINE_ID, lineNo: 1, itemId: ITEM_ID, godownId: GODOWN_ID, lotId: LOT_ID, shelfQty: 158 },
            ] as never,
          }),
        );

        expect(result.undeliveredChanges).toEqual([
          { sviId: LINE_ID, lineNo: 1, itemId: ITEM_ID, previousUndeliveredQty: 40, undeliveredQty: 25 },
        ]);
        expect(result.warnings).toEqual([
          expect.objectContaining({
            code: 'PHY_UNDELIVERED_CHANGED',
            level: 'WARN',
            params: expect.objectContaining({ n: 1, old: 40, new: 25 }),
          }),
        ]);
        // counted re-based too: 158 − 25 = 133.
        const update = client.stockVoucherItem.update.mock.calls.find(
          (c: [{ data: Record<string, unknown> }]) => c[0].data.sviCountedQty !== undefined,
        );
        expect(Number(update[0].data.sviCountedQty)).toBe(133);
      });
    });

    it('refuses a count sheet for a document type that states its own lines', async () => {
      await expect(
        service.countSheet(OPENING_RULES, {
          companyId: COMPANY_ID,
          branchId: BRANCH_ID,
          accYear: ACC_YEAR,
          godownId: GODOWN_ID,
        }),
      ).rejects.toMatchObject({ status: 422 });
    });
  });

  // ══════════════════════════════════════════════════════════════════════════
  // Below: the paths the first cut of this spec never reached.
  // ══════════════════════════════════════════════════════════════════════════

  /** Status, message and coded errors of the HttpException a call was refused with. */
  const refusalOf = async (promise: Promise<unknown>) => {
    const error = await promise.then(
      () => {
        throw new Error('expected the call to be refused');
      },
      (caught: unknown) => caught,
    );
    if (!(error instanceof HttpException)) throw error;
    const body = error.getResponse() as {
      message: string;
      errors: Array<{ field: string; code: string; message: string }>;
    };
    return { status: error.getStatus(), message: body.message, errors: body.errors };
  };
  const codesOf = async (promise: Promise<unknown>) =>
    (await refusalOf(promise)).errors.map((error) => error.code);

  const withRules = (over: Partial<StockVoucherTypeRules>): StockVoucherTypeRules => ({
    ...OPENING_RULES,
    ...over,
  });
  const openingLine = (over: Record<string, unknown> = {}) => ({ ...payload().lines[0], ...over });

  /** The header loadHeaderOrThrow reads — a DRAFT OPENING of this company and branch. */
  const storedHeader = (over: Record<string, unknown> = {}) => ({
    svhId: SVH_ID,
    svhRefno: 'OPN/2026-2027/TILL-01/1',
    svhStatus: 'DRAFT',
    svhIsDeleted: false,
    svhVoucherType: 'OPENING',
    svhCompanyId: COMPANY_ID,
    svhBranchId: BRANCH_ID,
    svhTenantId: null,
    svhDeviceId: DEVICE_ID,
    svhSessionId: null,
    ...over,
  });

  // ── Txn date rule P2-2 (Addendum 12-12) — a type with a txnDateKind (Opening Stock) ──
  describe('txn date rule P2-2 — a type with a txnDateKind', () => {
    const SETUP_RULES: StockVoucherTypeRules = { ...OPENING_RULES, txnDateKind: 'SETUP' };
    let guard: { checkDocDate: jest.Mock; checkPartyDate: TxnDateService['checkPartyDate'] };
    let dated: StockVoucherService;
    beforeEach(() => {
      const real = new TxnDateService({} as never);
      guard = { checkDocDate: jest.fn().mockResolvedValue([]), checkPartyDate: (p) => real.checkPartyDate(p) };
      dated = new StockVoucherService(
        client as unknown as PrismaService,
        auditLogService as unknown as AuditLogService,
        { getUserId: () => USER_ID } as unknown as RequestContextService,
        new StockPostingService(client as unknown as PrismaService, { postForVoucher: jest.fn().mockResolvedValue(null), reverseForVoucher: jest.fn().mockResolvedValue(null) } as never),
        guard as never,
      );
      jest.spyOn(dated, 'getById').mockResolvedValue({ header: { svhId: SVH_ID } as never, lines: [] });
    });

    it('the April–March year check is retired for it: a date of another year reaches the guard (no STOCK_DOC_DATE_OUTSIDE_YEAR)', async () => {
      await dated.save(SETUP_RULES, payload({ header: { ...payload().header, docDate: '2027-04-02' } }));
      expect(guard.checkDocDate).toHaveBeenCalledWith(client, expect.objectContaining({ docDate: '2027-04-02', kind: 'SETUP', mode: 'NEW', field: 'docDate' }));
    });

    it('Q9: a line mfg date after the document date → 422 lines.0.mfgDate TXN_PARTY_DATE_AFTER_DOC before any write', async () => {
      const refusal = await refusalOf(dated.save(SETUP_RULES, payload({ lines: [{ ...payload().lines[0], mfgDate: '2026-04-02' }] })));
      expect(refusal).toMatchObject({ status: 422, errors: [{ field: 'lines.0.mfgDate', code: 'TXN_PARTY_DATE_AFTER_DOC' }] });
      expect(client.stockVoucher.create).not.toHaveBeenCalled();
    });

    it('a DRAFT cancel takes no date check (it moved no stock)', async () => {
      client.stockVoucher.findUnique.mockResolvedValue(storedHeader({ svhDocDate: new Date('2026-04-01T00:00:00Z') }));
      client.$queryRaw.mockResolvedValue([{ status: 'DRAFT', refno: 'OPN/x' }]);
      jest.spyOn(dated, 'getById').mockResolvedValue({ header: { svhId: SVH_ID, status: 'CANCELLED' } as never, lines: [] });
      await dated.cancel(SETUP_RULES, SVH_ID, ACC_YEAR, 'raised by mistake', COMPANY_ID, BRANCH_ID, USER_ID);
      expect(guard.checkDocDate).not.toHaveBeenCalled();
    });

    it('a POSTED cancel is judged CANCEL on its stored date', async () => {
      client.stockVoucher.findUnique.mockResolvedValue(storedHeader({ svhStatus: 'POSTED', svhDocDate: new Date('2026-04-01T00:00:00Z') }));
      guard.checkDocDate.mockResolvedValue([{ code: 'TXN_DATE_BOOKS_LOCKED', field: 'docDate', message: 'locked', params: {}, rule: 'CHANGE' }]);
      const refusal = await refusalOf(dated.cancel(SETUP_RULES, SVH_ID, ACC_YEAR, 'wrong', COMPANY_ID, BRANCH_ID, USER_ID));
      expect(refusal).toMatchObject({ status: 422, errors: [{ field: 'docDate', code: 'TXN_DATE_BOOKS_LOCKED' }] });
      expect(guard.checkDocDate).toHaveBeenCalledWith(client, expect.objectContaining({ docDate: '2026-04-01', mode: 'CANCEL', storedDate: '2026-04-01' }));
    });
  });

  describe('save — the payload rules the first cut did not pin', () => {
    it('refuses a voucher type its own rules record lists as refused', async () => {
      const refusal = await refusalOf(
        service.save(withRules({ refuseTypes: ['OPENING'] }), payload()),
      );

      expect(refusal.status).toBe(422);
      expect(refusal.errors).toEqual([
        {
          field: 'voucherType',
          code: StockErrorCode.VOUCHER_TYPE_NOT_ALLOWED,
          message: 'OPENING cannot be saved through this route.',
        },
      ]);
      expect(client.$transaction).not.toHaveBeenCalled();
    });

    it('refuses a document that must leave a godown and names none', async () => {
      await expect(
        codesOf(service.save(withRules({ requiresFromGodown: true }), payload())),
      ).resolves.toEqual([StockErrorCode.FROM_GODOWN_REQUIRED]);
    });

    it('refuses a per-line direction on a document that moves every line the same way', async () => {
      const refusal = await refusalOf(
        service.save(OPENING_RULES, payload({ lines: [openingLine({ direction: -1 })] as never })),
      );

      expect(refusal.errors).toEqual([
        expect.objectContaining({
          field: 'lines.0',
          code: StockErrorCode.LINE_DIRECTION_NOT_ALLOWED,
        }),
      ]);
    });

    it('writes the per-line direction on a REASON-direction document', async () => {
      await service.save(
        withRules({ lineDirection: 'REASON' }),
        payload({ lines: [openingLine({ direction: -1 })] as never }),
      );

      expect(createdLine().sviDirection).toBe(-1);
    });

    it('never writes a direction a document-direction type was not sent', async () => {
      await service.save(OPENING_RULES, payload());

      expect(createdLine().sviDirection).toBeNull();
    });

    it('refuses a move line with no destination, or one moving into its own bucket', async () => {
      const refusal = await refusalOf(
        service.save(
          withRules({ postShape: 'BUCKET_MOVE' }),
          payload({
            lines: [
              openingLine(),
              openingLine({ lineNo: 2, toBucket: 'SALEABLE' }),
              openingLine({ lineNo: 3, bucket: 'DAMAGED', toBucket: 'DAMAGED' }),
            ] as never,
          }),
        ),
      );

      expect(refusal.errors).toEqual([
        expect.objectContaining({
          field: 'lines.0.toBucket',
          code: StockErrorCode.MOVE_TO_BUCKET_REQUIRED,
        }),
        expect.objectContaining({
          field: 'lines.1.toBucket',
          code: StockErrorCode.MOVE_SAME_BUCKET,
          message: 'Line 2: moves stock from SALEABLE into SALEABLE. Pick a different bucket.',
        }),
        expect.objectContaining({
          field: 'lines.2.toBucket',
          code: StockErrorCode.MOVE_SAME_BUCKET,
        }),
      ]);
    });

    it('refuses a destination bucket on anything but a move', async () => {
      const refusal = await refusalOf(
        service.save(
          OPENING_RULES,
          payload({
            lines: [openingLine(), openingLine({ lineNo: 2, toBucket: 'DAMAGED' })] as never,
          }),
        ),
      );

      expect(refusal.errors).toEqual([
        expect.objectContaining({
          field: 'lines.1.toBucket',
          code: StockErrorCode.TO_BUCKET_NOT_ALLOWED,
        }),
      ]);
    });

    it('refuses a unit and a cost rate on a count line, both in the same 422', async () => {
      client.$queryRaw.mockResolvedValue([]);

      await expect(
        codesOf(
          service.save(PHYSICAL_RULES, {
            header: payload().header,
            lines: [
              {
                lineNo: 1,
                itemId: ITEM_ID,
                godownId: GODOWN_ID,
                lotId: LOT_ID,
                countedQty: 5,
                uomId: UOM_ID,
                costRate: 7,
              },
            ],
          } as unknown as SaveStockVoucherDto),
        ),
      ).resolves.toEqual([
        StockErrorCode.COUNT_UNIT_NOT_ALLOWED,
        StockErrorCode.COUNT_COST_NOT_ALLOWED,
      ]);
    });

    it('reports every header and line problem in one 422, header first', async () => {
      const refusal = await refusalOf(
        service.save(
          OPENING_RULES,
          payload({
            header: { toGodownId: null, toBranchId: OTHER_GODOWN_ID } as never,
            lines: [
              openingLine({ weightQty: -1 }),
              openingLine({ splitNo: 1 }),
              openingLine({ lineNo: 2, uomId: undefined }),
            ] as never,
          }),
        ),
      );

      expect(refusal.message).toBe('This opening stock cannot be saved');
      expect(refusal.errors.map((error) => [error.field, error.code])).toEqual([
        ['toGodownId', StockErrorCode.TO_GODOWN_REQUIRED],
        ['toBranchId', StockErrorCode.TO_BRANCH_NOT_ALLOWED],
        ['lines.0', StockErrorCode.LINE_WEIGHT_NEGATIVE],
        ['lines.1', StockErrorCode.LINE_DUPLICATE],
        ['lines.2', StockErrorCode.LINE_UNIT_REQUIRED],
      ]);
    });

    it('lets a supplied cost through on a derivable rate source without demanding one', async () => {
      await expect(
        service.save(
          OPENING_RULES,
          payload({
            header: { rateSource: 'LAST_PURCHASE' } as never,
            lines: [openingLine({ costRate: 0 })] as never,
          }),
        ),
      ).resolves.toBeDefined();
    });
  });

  describe('save — reasons the master does not hold', () => {
    const REASON_ID = '01000000-0000-7000-8000-000000000091';
    const OTHER_REASON_ID = '01000000-0000-7000-8000-000000000092';

    it('refuses a reason this company cannot see, on the field that cited it', async () => {
      const refusal = await refusalOf(
        service.save(OPENING_RULES, payload({ header: { reasonId: REASON_ID } as never })),
      );

      expect(refusal).toMatchObject({
        status: 422,
        message: 'This document cites a stock reason it may not use',
        errors: [
          {
            field: 'reasonId',
            code: StockErrorCode.REASON_NOT_FOUND,
            message: `No stock reason ${REASON_ID} visible to this company. A reason is either the company's own or one shared with every company.`,
          },
        ],
      });
      expect(client.$transaction).not.toHaveBeenCalled();
    });

    it("reads every cited reason once, from the company's own rows and the shared ones", async () => {
      await refusalOf(
        service.save(
          OPENING_RULES,
          payload({
            header: { reasonId: REASON_ID } as never,
            lines: [
              openingLine({ reasonId: REASON_ID }),
              openingLine({ lineNo: 2, reasonId: OTHER_REASON_ID }),
            ] as never,
          }),
        ),
      );

      expect(client.stockReasonMaster.findMany).toHaveBeenCalledTimes(1);
      expect(client.stockReasonMaster.findMany.mock.calls[0][0].where).toEqual({
        srmId: { in: [REASON_ID, OTHER_REASON_ID] },
        srmIsDeleted: false,
        OR: [{ srmCompanyId: COMPANY_ID }, { srmCompanyId: null }],
      });
    });
  });

  describe('save — header totals into numeric columns', () => {
    const totalsWrite = () =>
      client.stockVoucher.update.mock.calls.find(([args]) => 'svhLineCount' in args.data)![0].data;

    it('sums a quantity past float64 exactly, in Decimal (notes 150 #5)', async () => {
      await service.save(
        OPENING_RULES,
        payload({
          lines: [
            {
              ...payload().lines[0],
              // 18 significant digits — numeric(18,6) holds them; float64 cannot.
              qty: '123456789012.123456',
              toBaseFactor: 1,
              baseQty: '123456789012.123456',
              costRate: 1,
            },
          ] as never,
        }),
      );

      const data = totalsWrite();
      expect(data.svhTotalQty.toFixed(6)).toBe('123456789012.123456');
      // round((base + free) × rate, 2), as svi_value is GENERATED.
      expect(data.svhTotalValue.toFixed(2)).toBe('123456789012.12');
      expect(data.svhTotalValueWot).toEqual(new Prisma.Decimal(0));
    });

    it('counts the rows it writes, whatever lineCount the payload states (notes 150 #5)', async () => {
      await service.save(OPENING_RULES, payload({ header: { lineCount: 7 } as never }));

      expect(totalsWrite().svhLineCount).toBe(1);
    });
  });

  describe('updates that cannot proceed', () => {
    it('refuses an update of a voucher saved under another type', async () => {
      lockedOverrides = { svh_voucher_type: 'PHYSICAL' };

      const refusal = await refusalOf(
        service.save(OPENING_RULES, payload({ header: { svhId: SVH_ID } as never })),
      );

      expect(refusal).toMatchObject({
        status: 404,
        errors: [{ field: 'svhId', code: StockErrorCode.VOUCHER_NOT_FOUND }],
      });
      expect(client.stockVoucher.update).not.toHaveBeenCalled();
    });

    it('refuses an update of a deleted draft as 409 STOCK_VOUCHER_DELETED', async () => {
      lockedOverrides = { svh_is_deleted: true, svh_refno: 'OPN/2026-2027/TILL-01/1' };

      const refusal = await refusalOf(
        service.save(OPENING_RULES, payload({ header: { svhId: SVH_ID } as never })),
      );

      expect(refusal).toMatchObject({
        status: 409,
        message: 'Opening stock is deleted',
        errors: [
          {
            code: StockErrorCode.VOUCHER_DELETED,
            message: 'OPN/2026-2027/TILL-01/1 has been deleted.',
          },
        ],
      });
    });

    it('refuses an update of another company’s draft as 404, before writing (notes 143 #1)', async () => {
      lockedOverrides = { svh_company_id: '01000000-0000-7000-8000-0000000000c9' };

      const refusal = await refusalOf(
        service.save(OPENING_RULES, payload({ header: { svhId: SVH_ID } as never })),
      );

      expect(refusal).toMatchObject({
        status: 404,
        errors: [{ field: 'svhId', code: StockErrorCode.VOUCHER_NOT_FOUND }],
      });
      expect(client.stockVoucher.update).not.toHaveBeenCalled();
      expect(client.stockVoucherItem.createMany).not.toHaveBeenCalled();
    });

    it('takes the row lock before it reads the document it is about to change (notes 143 #1)', async () => {
      let lockedFirst = false;
      // Already spied in the outer beforeEach; spyOn hands back that spy.
      jest.spyOn(service, 'getById').mockImplementation(async () => {
        lockedFirst = client.$queryRaw.mock.calls.some((call: unknown[]) =>
          (call[0] as string[]).join('?').includes('FOR UPDATE'),
        );
        return { header: { svhId: SVH_ID } as never, lines: [] };
      });

      await service.save(OPENING_RULES, payload({ header: { svhId: SVH_ID } as never }));

      expect(lockedFirst).toBe(true);
    });
  });

  // ── notes 143 — payload rules, the actor, and the cancel ──────────────────
  describe('notes 143', () => {
    const line = (overrides: Record<string, unknown> = {}) => ({
      lineNo: 1,
      itemId: ITEM_ID,
      uomId: UOM_ID,
      baseUomId: BASE_UOM_ID,
      toBaseFactor: 12,
      baseQty: 120,
      godownId: GODOWN_ID,
      qty: 10,
      costRate: 20,
      ...overrides,
    });

    it('#3 refuses free goods with no free base quantity — they posted nothing', async () => {
      const refusal = await refusalOf(
        service.save(OPENING_RULES, payload({ lines: [line({ freeQty: 2 })] as never })),
      );

      expect(refusal).toMatchObject({
        status: 422,
        errors: [
          { field: 'lines.0.freeBaseQty', code: StockErrorCode.LINE_FREE_BASE_QTY_MISMATCH },
        ],
      });
    });

    it('#3 compares at numeric(18,6), so a float-rounded base quantity still passes', async () => {
      // 0.1 × 3 is 0.30000000000000004 in float64; the column holds 0.300000.
      await service.save(
        OPENING_RULES,
        payload({ lines: [line({ qty: 0.1, toBaseFactor: 3, baseQty: 0.1 * 3 })] as never }),
      );

      expect(client.stockVoucher.create).toHaveBeenCalled();
    });

    it('#6 refuses a date outside the year the document is filed under', async () => {
      const refusal = await refusalOf(
        service.save(OPENING_RULES, payload({ header: { docDate: '2027-04-01' } as never })),
      );

      expect(refusal).toMatchObject({
        status: 422,
        errors: [
          {
            field: 'docDate',
            code: StockErrorCode.DOC_DATE_OUTSIDE_YEAR,
            message:
              '2027-04-01 falls in 2027-2028, not in 2026-2027, the year this document is filed under.',
          },
        ],
      });
    });

    it('#6 takes 31 March as the last day of the year, not the first of the next', async () => {
      await service.save(OPENING_RULES, payload({ header: { docDate: '2027-03-31' } as never }));

      expect(client.stockVoucher.create).toHaveBeenCalled();
    });

    it('#9 files the LOGIN as the actor, not the userId the body names', async () => {
      await service.save(
        OPENING_RULES,
        payload({ header: { userId: '01000000-0000-7000-8000-0000000000aa' } as never }),
      );

      expect(client.stockVoucher.create.mock.calls[0][0].data.svhCreatedBy).toBe(USER_ID);
    });

    it('#4 asks the engine to refuse a cancel that would go negative', async () => {
      client.stockVoucher.findUnique.mockResolvedValue(storedHeader({ svhStatus: 'POSTED' }));
      const engineCancel = jest
        .spyOn((service as unknown as { stockPosting: StockPostingService }).stockPosting, 'cancel')
        .mockResolvedValue(2);

      await service.cancel(OPENING_RULES, SVH_ID, ACC_YEAR, 'wrong godown', COMPANY_ID, BRANCH_ID);

      expect(engineCancel.mock.calls[0][2]).toMatchObject({ refuseNegative: true, actor: USER_ID });
    });
  });

  // ── post / cancel branches ────────────────────────────────────────────────
  describe('post — what the engine reports back', () => {
    const OUT_ID = '01000000-0000-7000-8000-0000000000f9';
    let enginePost: jest.SpyInstance;

    beforeEach(() => {
      client.stockVoucher.findUnique.mockResolvedValue(storedHeader());
      jest.spyOn(service, 'validate').mockResolvedValue([]);
      enginePost = jest.spyOn(
        (service as unknown as { stockPosting: StockPostingService }).stockPosting,
        'post',
      );
    });

    const trailRows = () =>
      client.txnStatusLog.create.mock.calls.map(([args]) => args.data as Record<string, unknown>);

    it('closes the despatch a receipt took the last of, with a RECEIVED step on the OUT', async () => {
      enginePost.mockResolvedValue({
        status: 'POSTED',
        rowsPosted: 3,
        transitRows: 0,
        closedOut: { svhId: OUT_ID, accYear: '2025-2026', refno: 'TRO/2025-2026/TILL-01/4' },
      });

      await service.post(OPENING_RULES, SVH_ID, ACC_YEAR, COMPANY_ID, BRANCH_ID);

      const [own, closed] = trailRows();
      expect(own).toMatchObject({ tslSrcDocId: SVH_ID, tslToStatus: 'POSTED' });
      expect(closed).toMatchObject({
        tslSrcDocId: OUT_ID,
        tslAccYear: '2025-2026',
        tslSrcDocRefno: 'TRO/2025-2026/TILL-01/4',
        tslFromStatus: 'IN_TRANSIT',
        tslToStatus: 'RECEIVED',
        tslEvent: 'STATUS_CHANGED',
        tslRemarks: 'Closed by receipt OPN/2026-2027/TILL-01/1',
      });
    });

    it('words a despatch that went IN_TRANSIT as one, and files it as a status change', async () => {
      enginePost.mockResolvedValue({
        status: 'IN_TRANSIT',
        rowsPosted: 4,
        transitRows: 2,
        closedOut: null,
      });

      await service.post(OPENING_RULES, SVH_ID, ACC_YEAR, COMPANY_ID, BRANCH_ID);

      expect(trailRows()).toEqual([
        expect.objectContaining({
          tslFromStatus: 'DRAFT',
          tslToStatus: 'IN_TRANSIT',
          tslEvent: 'STATUS_CHANGED',
          tslRemarks: 'Opening stock despatched — 4 ledger rows, 2 lines in transit',
        }),
      ]);
    });

    it('refuses a voucher of another branch before the engine is called', async () => {
      client.stockVoucher.findUnique.mockResolvedValue(
        storedHeader({ svhBranchId: OTHER_GODOWN_ID }),
      );

      const refusal = await refusalOf(
        service.post(OPENING_RULES, SVH_ID, ACC_YEAR, COMPANY_ID, BRANCH_ID),
      );

      expect(refusal).toMatchObject({
        status: 404,
        errors: [
          {
            code: StockErrorCode.VOUCHER_NOT_FOUND,
            message: `No OPENING voucher ${SVH_ID} in ${ACC_YEAR} for this company and branch.`,
          },
        ],
      });
      expect(enginePost).not.toHaveBeenCalled();
    });
  });

  describe('cancel — a document already cancelled', () => {
    it('says WHEN it was cancelled, read back from the trail', async () => {
      client.stockVoucher.findUnique.mockResolvedValue(storedHeader({ svhStatus: 'CANCELLED' }));
      client.txnStatusLog.findFirst.mockResolvedValue({
        tslChangedOn: new Date('2026-05-02T10:15:00.000Z'),
        tslChangedBy: USER_ID,
        tslRemarks: 'typed twice',
      });

      const refusal = await refusalOf(
        service.cancel(OPENING_RULES, SVH_ID, ACC_YEAR, 'again', COMPANY_ID, BRANCH_ID),
      );

      expect(refusal).toEqual({
        status: 409,
        message: 'Opening stock already cancelled',
        errors: [
          {
            field: 'svhId',
            code: StockErrorCode.VOUCHER_ALREADY_CANCELLED,
            message: 'OPN/2026-2027/TILL-01/1 was cancelled on 2026-05-02T10:15:00.000Z.',
          },
        ],
      });
      expect(client.txnStatusLog.findFirst).toHaveBeenCalledWith({
        where: {
          tslSrcDocType: OPENING_RULES.statusDocType,
          tslSrcDocId: SVH_ID,
          tslAccYear: ACC_YEAR,
          tslToStatus: 'CANCELLED',
          tslIsDeleted: false,
        },
        orderBy: { tslSeqNo: 'desc' },
        select: { tslChangedOn: true, tslChangedBy: true, tslRemarks: true },
      });
      expect(client.$transaction).not.toHaveBeenCalled();
    });

    it('still refuses, with "an earlier date", when the trail has no CANCELLED step', async () => {
      client.stockVoucher.findUnique.mockResolvedValue(storedHeader({ svhStatus: 'CANCELLED' }));

      const refusal = await refusalOf(
        service.cancel(OPENING_RULES, SVH_ID, ACC_YEAR, 'again', COMPANY_ID, BRANCH_ID),
      );

      expect(refusal.errors[0].message).toBe(
        'OPN/2026-2027/TILL-01/1 was cancelled on an earlier date.',
      );
    });
  });

  // ── the reads ─────────────────────────────────────────────────────────────
  describe('reads', () => {
    beforeEach(() => {
      // The outer beforeEach stubs getById for the save paths; here it is the
      // subject.
      (service.getById as jest.Mock).mockRestore();
    });

    /** Bound values of the n-th $queryRaw call (tagged template: strings, ...values). */
    const valuesOf = (call = 0) => client.$queryRaw.mock.calls[call].slice(1) as unknown[];
    const sqlOf = (call = 0) => (client.$queryRaw.mock.calls[call][0] as string[]).join('?');

    describe('list', () => {
      const listRow = (over: Record<string, unknown> = {}) => ({
        svh_id: SVH_ID,
        svh_acc_year: '2026-2027 ',
        svh_refno: 'OPN/2026-2027/TILL-01/1',
        svh_usr_refno: 'MY-1',
        svh_doc_date: new Date('2026-04-01T00:00:00.000Z'),
        svh_to_godown_id: GODOWN_ID,
        to_godown_name: 'MAIN',
        svh_status: 'POSTED',
        svh_line_count: 2,
        svh_total_qty: new Prisma.Decimal('130.5'),
        svh_total_value: new Prisma.Decimal('2610.25'),
        svh_total_value_wot: new Prisma.Decimal('2485.95'),
        posted_on: new Date('2026-04-01T09:30:00.000Z'),
        svh_rate_source: 'MANUAL',
        svh_remarks: null,
        ...over,
      });
      const query = { companyId: COMPANY_ID, branchId: BRANCH_ID, accYear: ACC_YEAR };

      it('maps each header row, trimming the bpchar year and turning Decimals into numbers', async () => {
        client.$queryRaw.mockResolvedValue([listRow(), listRow({ posted_on: null })]);

        const result = await service.list(OPENING_RULES, query);

        expect(result.items[0]).toEqual({
          svhId: SVH_ID,
          accYear: '2026-2027',
          refno: 'OPN/2026-2027/TILL-01/1',
          usrRefno: 'MY-1',
          docDate: '2026-04-01',
          godownId: GODOWN_ID,
          godownName: 'MAIN',
          status: 'POSTED',
          lineCount: 2,
          totalQty: 130.5,
          totalValue: 2610.25,
          totalValueWot: 2485.95,
          postedOn: '2026-04-01T09:30:00.000Z',
          rateSource: 'MANUAL',
          remarks: null,
        });
        expect(result.items[1].postedOn).toBeNull();
        expect(result.meta).toEqual({ limit: 50, offset: 0, count: 2 });
      });

      it('scopes to company, branch, year and the type, live rows only, newest first', async () => {
        client.$queryRaw.mockResolvedValue([]);

        await service.list(OPENING_RULES, query);

        const sql = sqlOf();
        expect(sql).toContain('svh.svh_is_deleted   = false');
        expect(sql).toContain('ORDER BY svh.svh_doc_date DESC, svh.svh_slno DESC');
        expect(valuesOf().slice(0, 5)).toEqual([
          OPENING_RULES.statusDocType,
          COMPANY_ID,
          BRANCH_ID,
          ACC_YEAR,
          'OPENING',
        ]);
        // No scope from the caller: an empty fragment (review NIT 3).
        expect(valuesOf()[5]).toBe(Prisma.empty);
        // No status / date filter sent: each binds as NULL, which the SQL reads as "any".
        expect(valuesOf().slice(6, 12)).toEqual([null, null, null, null, null, null]);
      });

      it('adds the caller\'s fixed scope after the type, before the filters', async () => {
        client.$queryRaw.mockResolvedValue([]);
        const scope = Prisma.sql`AND NOT (svh.svh_to_branch_id IS NOT NULL)`;

        await service.list(OPENING_RULES, query, scope);

        expect(valuesOf()[5]).toBe(scope);
        expect(valuesOf().slice(0, 5)).toEqual([
          OPENING_RULES.statusDocType,
          COMPANY_ID,
          BRANCH_ID,
          ACC_YEAR,
          'OPENING',
        ]);
      });

      it('binds the filters it was sent', async () => {
        client.$queryRaw.mockResolvedValue([]);

        await service.list(OPENING_RULES, {
          ...query,
          status: 'DRAFT',
          fromDate: '2026-04-01',
          toDate: '2026-04-30',
        });

        expect(valuesOf().slice(6, 12)).toEqual([
          'DRAFT',
          'DRAFT',
          '2026-04-01',
          '2026-04-01',
          '2026-04-30',
          '2026-04-30',
        ]);
      });

      it.each([
        ['no limit', undefined, 50],
        ['a zero limit', 0, 50],
        ['a negative limit', -5, 50],
        ['a NaN limit', Number.NaN, 50],
        ['a fractional limit', 12.9, 12],
        ['a limit past the cap', 9999, 500],
      ])('clamps %s to %i', async (_label, limit, expected) => {
        client.$queryRaw.mockResolvedValue([]);

        const result = await service.list(OPENING_RULES, { ...query, limit, offset: -3 });

        expect(valuesOf().slice(-2)).toEqual([expected, 0]);
        expect(result.meta).toEqual({ limit: expected, offset: 0, count: 0 });
      });
    });

    describe('getById', () => {
      const headerRow = (over: Record<string, unknown> = {}) => ({
        svh_id: SVH_ID,
        svh_acc_year: '2026-2027',
        svh_company_id: COMPANY_ID,
        svh_branch_id: BRANCH_ID,
        svh_tenant_id: null,
        svh_device_id: DEVICE_ID,
        svh_session_id: null,
        svh_voucher_type: 'OPENING',
        svh_slno: BigInt(41),
        svh_refno: 'OPN/2026-2027/TILL-01/41',
        svh_usr_refno: null,
        svh_doc_date: new Date('2026-04-01T00:00:00.000Z'),
        svh_doc_datetime: new Date('2026-04-01T04:30:00.000Z'),
        svh_from_godown_id: null,
        from_godown_name: null,
        svh_to_godown_id: GODOWN_ID,
        to_godown_name: 'MAIN',
        svh_supplier_id: null,
        supplier_name: null,
        svh_to_branch_id: null,
        svh_party_ref: null,
        svh_reason_id: null,
        reason_name: null,
        svh_link_src_module: null,
        svh_link_src_doc_type: null,
        svh_link_src_doc_id: null,
        svh_link_src_acc_year: null,
        svh_freeze_stock: false,
        svh_freeze_from: null,
        svh_freeze_to: null,
        svh_sync_date: null,
        svh_status: 'POSTED',
        svh_line_count: 1,
        svh_total_qty: new Prisma.Decimal(120),
        svh_total_value: new Prisma.Decimal('2400.00'),
        svh_total_value_wot: new Prisma.Decimal('2285.71'),
        posted_on: new Date('2026-04-01T05:00:00.000Z'),
        posted_by: USER_ID,
        posted_by_name: 'Store Keeper',
        cancelled_on: null,
        cancel_reason: null,
        svh_created_on: new Date('2026-04-01T04:45:00.000Z'),
        svh_created_by: USER_ID,
        created_by_name: 'Store Keeper',
        svh_modified_on: null,
        svh_rate_source: 'MANUAL',
        svh_remarks: 'go-live',
        svh_is_deleted: false,
        ...over,
      });
      const lineRow = (over: Record<string, unknown> = {}) => ({
        svi_id: '01000000-0000-7000-8000-0000000000aa',
        svi_line_no: 1,
        svi_split_no: 1,
        svi_item_id: ITEM_ID,
        item_code: 'SALT',
        item_name: 'Salt 1kg',
        unit_name: 'BOX',
        svi_uom_id: UOM_ID,
        svi_base_uom_id: BASE_UOM_ID,
        svi_to_base_factor: new Prisma.Decimal(12),
        svi_godown_id: GODOWN_ID,
        godown_name: 'MAIN',
        svi_bucket: 'SALEABLE',
        svi_to_bucket: null,
        svi_barcode: null,
        svi_batch_no: 'B-1',
        svi_mfg_date: new Date('2026-03-01T00:00:00.000Z'),
        svi_expiry_date: null,
        svi_mrp: new Prisma.Decimal('25.50'),
        svi_sale_price: null,
        svi_serial_no: null,
        svi_supplier_id: null,
        line_supplier_name: null,
        svi_qty: new Prisma.Decimal(10),
        svi_base_qty: new Prisma.Decimal(120),
        svi_free_qty: new Prisma.Decimal(0),
        svi_free_base_qty: new Prisma.Decimal(0),
        svi_weight_qty: new Prisma.Decimal(0),
        svi_book_qty: null,
        svi_counted_qty: null,
        svi_diff_qty: null,
        svi_cost_rate: new Prisma.Decimal(20),
        svi_cost_rate_wot: new Prisma.Decimal('19.05'),
        svi_landed_rate: new Prisma.Decimal(0),
        svi_tax_perc: new Prisma.Decimal(5),
        svi_reason_id: null,
        line_reason_name: null,
        svi_direction: null,
        svi_sync_date: null,
        svi_value: new Prisma.Decimal(2400),
        svi_value_wot: null,
        svi_lot_id: LOT_ID,
        svi_remarks: null,
        track_signature: 'B',
        ...over,
      });

      const stubDocument = (header: unknown[], lines: unknown[] = []) =>
        client.$queryRaw.mockResolvedValueOnce(header).mockResolvedValueOnce(lines);

      it("notes 153 — a transfer line reads its batch / dates / MRP / serial from its lot; other types the line's own", async () => {
        const TRANSFER = {
          ...OPENING_RULES,
          voucherType: 'TRANSFER_OUT',
          requiresLot: true,
          allowsLoading: true,
        } as StockVoucherTypeRules;
        const loading = {
          svh_load_enabled: true,
          svh_load_datetime: null,
          svh_loadman_id: null,
          loadman_names: [],
          svh_driver_id: null,
          driver_name: null,
          svh_supervisor_id: null,
          supervisor_name: null,
          svh_vehicle_id: null,
          svh_vehicle_no: null,
          svh_loading_charge: new Prisma.Decimal('7.00'),
          svh_unload_enabled: false,
          svh_unload_datetime: null,
          svh_unloadman_id: null,
          unloadman_names: [],
          svh_unload_supervisor_id: null,
          unload_supervisor_name: null,
          svh_unloading_charge: new Prisma.Decimal(0),
        };
        const fromLot = (call: number) => {
          const [strings, ...values] = client.$queryRaw.mock.calls[call] as [TemplateStringsArray, ...unknown[]];
          return { sql: strings.join('?'), flags: values.filter((value) => typeof value === 'boolean') };
        };
        stubDocument(
          [headerRow({ svh_voucher_type: 'TRANSFER_OUT', ...loading })],
          [lineRow({ svi_load_rate: new Prisma.Decimal('3.5'), svi_unload_rate: new Prisma.Decimal(0) })],
        );
        const transfer = await service.getById(TRANSFER, SVH_ID, ACC_YEAR, COMPANY_ID, BRANCH_ID);
        expect(fromLot(1).sql).toContain('COALESCE(lot.slt_batch_no, svi.svi_batch_no)       AS svi_batch_no');
        expect(fromLot(1).sql).toContain('COALESCE(lot.slt_serial_no, svi.svi_serial_no)     AS svi_serial_no');
        expect(fromLot(1).sql).toContain('LEFT JOIN stock.stock_lot lot             ON ?::boolean');
        expect(fromLot(1).flags).toEqual([true]);
        expect(transfer.header).toMatchObject({ loadEnabled: true, loadingCharge: 7, unloadingCharge: 0 });
        expect(transfer.lines[0]).toMatchObject({ loadRate: 3.5, unloadRate: 0 });

        stubDocument([headerRow()], [lineRow()]);
        const opening = await service.getById(OPENING_RULES, SVH_ID, ACC_YEAR, COMPANY_ID, BRANCH_ID);
        expect(fromLot(3).flags).toEqual([false]);
        expect(opening.header).not.toHaveProperty('loadEnabled');
        expect(opening.lines[0]).not.toHaveProperty('loadRate');
      });

      it('answers 404 for a voucher not in this company, branch, year and type — and reads no lines', async () => {
        stubDocument([]);

        const refusal = await refusalOf(
          service.getById(OPENING_RULES, SVH_ID, ACC_YEAR, COMPANY_ID, BRANCH_ID),
        );

        expect(refusal).toEqual({
          status: 404,
          message: 'Opening stock not found',
          errors: [
            {
              field: 'svhId',
              code: StockErrorCode.VOUCHER_NOT_FOUND,
              message: `No OPENING voucher ${SVH_ID} in ${ACC_YEAR} for this company and branch.`,
            },
          ],
        });
        expect(client.$queryRaw).toHaveBeenCalledTimes(1);
        expect(valuesOf().slice(-5)).toEqual([SVH_ID, ACC_YEAR, COMPANY_ID, BRANCH_ID, 'OPENING']);
      });

      it('maps the header: the serial as text, instants as ISO, the trail fields beside it', async () => {
        stubDocument([
          headerRow({
            svh_link_src_module: 'SALES',
            svh_link_src_doc_type: 'SALE_BILL',
            svh_link_src_doc_id: OTHER_ITEM_ID,
            svh_link_src_acc_year: '2026-2027 ',
            svh_freeze_stock: true,
            svh_freeze_from: new Date('2026-06-30T12:00:00.000Z'),
            svh_freeze_to: new Date('2026-06-30T18:00:00.000Z'),
            svh_sync_date: new Date('2026-04-02T00:00:00.000Z'),
            cancelled_on: new Date('2026-04-03T00:00:00.000Z'),
            cancel_reason: 'wrong godown',
            svh_modified_on: new Date('2026-04-01T05:00:00.000Z'),
          }),
        ]);

        const { header } = await service.getById(
          OPENING_RULES,
          SVH_ID,
          ACC_YEAR,
          COMPANY_ID,
          BRANCH_ID,
        );

        expect(header).toEqual({
          svhId: SVH_ID,
          accYear: '2026-2027',
          companyId: COMPANY_ID,
          branchId: BRANCH_ID,
          tenantId: null,
          deviceId: DEVICE_ID,
          sessionId: null,
          voucherType: 'OPENING',
          slno: '41',
          refno: 'OPN/2026-2027/TILL-01/41',
          usrRefno: null,
          docDate: '2026-04-01',
          docDatetime: '2026-04-01T04:30:00.000Z',
          fromGodownId: null,
          fromGodownName: null,
          godownId: GODOWN_ID,
          godownName: 'MAIN',
          supplierId: null,
          supplierName: null,
          toBranchId: null,
          // Notes 154 #4 — named beside the id; null when there is no to-branch.
          toBranchName: null,
          partyRef: null,
          reasonId: null,
          reasonName: null,
          linkSrcModule: 'SALES',
          linkSrcDocType: 'SALE_BILL',
          linkSrcDocId: OTHER_ITEM_ID,
          linkSrcAccYear: '2026-2027',
          freezeStock: true,
          freezeFrom: '2026-06-30T12:00:00.000Z',
          freezeTo: '2026-06-30T18:00:00.000Z',
          syncDate: '2026-04-02T00:00:00.000Z',
          status: 'POSTED',
          lineCount: 1,
          totalQty: 120,
          totalValue: 2400,
          totalValueWot: 2285.71,
          postedOn: '2026-04-01T05:00:00.000Z',
          postedBy: USER_ID,
          postedByName: 'Store Keeper',
          cancelledOn: '2026-04-03T00:00:00.000Z',
          cancelReason: 'wrong godown',
          createdOn: '2026-04-01T04:45:00.000Z',
          createdBy: USER_ID,
          createdByName: 'Store Keeper',
          modifiedOn: '2026-04-01T05:00:00.000Z',
          rateSource: 'MANUAL',
          remarks: 'go-live',
          isDeleted: false,
        });
      });

      it('answers null for every trail field a draft has none of', async () => {
        stubDocument([headerRow({ posted_on: null, posted_by: null, posted_by_name: null })]);

        const { header } = await service.getById(
          OPENING_RULES,
          SVH_ID,
          ACC_YEAR,
          COMPANY_ID,
          BRANCH_ID,
        );

        expect(header).toMatchObject({
          postedOn: null,
          cancelledOn: null,
          freezeFrom: null,
          freezeTo: null,
          syncDate: null,
          linkSrcAccYear: null,
          modifiedOn: null,
        });
      });

      it('passes a created-by that names no user through as text, with no name', async () => {
        stubDocument([headerRow({ svh_created_by: 'IMPORT-JOB', created_by_name: null })]);

        const { header } = await service.getById(
          OPENING_RULES,
          SVH_ID,
          ACC_YEAR,
          COMPANY_ID,
          BRANCH_ID,
        );

        expect(header).toMatchObject({ createdBy: 'IMPORT-JOB', createdByName: null });
      });

      it('maps each line, a missing value as 0 and a stored direction as a number', async () => {
        stubDocument(
          [headerRow()],
          [
            lineRow(),
            lineRow({
              svi_line_no: 2,
              svi_direction: -1,
              svi_value: null,
              svi_to_bucket: 'DAMAGED',
              svi_sync_date: new Date('2026-04-02T00:00:00.000Z'),
            }),
          ],
        );

        const { lines } = await service.getById(
          OPENING_RULES,
          SVH_ID,
          ACC_YEAR,
          COMPANY_ID,
          BRANCH_ID,
        );

        expect(lines[0]).toEqual({
          sviId: '01000000-0000-7000-8000-0000000000aa',
          lineNo: 1,
          splitNo: 1,
          itemId: ITEM_ID,
          itemCode: 'SALT',
          itemName: 'Salt 1kg',
          unitName: 'BOX',
          unitDecimalCount: null,
          uomId: UOM_ID,
          baseUomId: BASE_UOM_ID,
          toBaseFactor: 12,
          godownId: GODOWN_ID,
          godownName: 'MAIN',
          bucket: 'SALEABLE',
          barcode: null,
          batchNo: 'B-1',
          mfgDate: '2026-03-01',
          expiryDate: null,
          mrp: 25.5,
          salePrice: null,
          serialNo: null,
          supplierId: null,
          supplierName: null,
          toBucket: null,
          qty: 10,
          baseQty: 120,
          freeQty: 0,
          freeBaseQty: 0,
          weightQty: 0,
          bookQty: null,
          countedQty: null,
          diffQty: null,
          costRate: 20,
          costRateWot: 19.05,
          landedRate: 0,
          taxPerc: 5,
          reasonId: null,
          reasonName: null,
          direction: null,
          syncDate: null,
          value: 2400,
          valueWot: 0,
          lotId: LOT_ID,
          remarks: null,
          trackSignature: 'B',
        });
        expect(lines[1]).toMatchObject({
          direction: -1,
          value: 0,
          toBucket: 'DAMAGED',
          syncDate: '2026-04-02T00:00:00.000Z',
        });
        // The lines are read live-only, for this voucher and year.
        expect(sqlOf(1)).toContain('svi.svi_is_deleted = false');
        expect(valuesOf(1).slice(-2)).toEqual([SVH_ID, ACC_YEAR]);
      });

      it("reads through the caller's transaction when it is handed one", async () => {
        const tx = {
          $queryRaw: jest.fn().mockResolvedValueOnce([headerRow()]).mockResolvedValueOnce([]),
        };

        await service.getById(
          OPENING_RULES,
          SVH_ID,
          ACC_YEAR,
          COMPANY_ID,
          BRANCH_ID,
          tx as unknown as Prisma.TransactionClient,
        );

        expect(tx.$queryRaw).toHaveBeenCalledTimes(2);
        expect(client.$queryRaw).not.toHaveBeenCalled();
      });
    });

    describe('the go-live reports', () => {
      it('lists the items with no opening yet, scoped and paged', async () => {
        const item = {
          itemId: ITEM_ID,
          itemCode: 'SALT',
          itemName: 'Salt 1kg',
          baseUomId: BASE_UOM_ID,
          unitName: 'PIECE',
          trackSignature: null,
        };
        client.$queryRaw.mockResolvedValue([item]);

        await expect(
          service.pendingItems(OPENING_RULES, COMPANY_ID, BRANCH_ID, ACC_YEAR, 25, 50),
        ).resolves.toEqual({ items: [item], meta: { limit: 25, offset: 50, count: 1 } });

        expect(sqlOf()).toContain('NOT EXISTS');
        expect(valuesOf()).toEqual(
          expect.arrayContaining([COMPANY_ID, BRANCH_ID, ACC_YEAR, ['OPENING'], 25, 50]),
        );
      });

      it('defaults the report page to 200 and caps it at 1000', async () => {
        client.$queryRaw.mockResolvedValue([]);

        const defaulted = await service.pendingItems(
          OPENING_RULES,
          COMPANY_ID,
          BRANCH_ID,
          ACC_YEAR,
        );
        const capped = await service.reconcile(
          OPENING_RULES,
          COMPANY_ID,
          BRANCH_ID,
          ACC_YEAR,
          50_000,
          -1,
        );

        expect(defaulted.meta).toEqual({ limit: 200, offset: 0, count: 0 });
        expect(capped.meta).toEqual({ limit: 1000, offset: 0, count: 0 });
      });

      it('reconciles what the branch opened with against what it holds, as numbers', async () => {
        client.$queryRaw.mockResolvedValue([
          {
            itemId: ITEM_ID,
            itemCode: 'SALT',
            itemName: 'Salt 1kg',
            unitName: 'PIECE',
            openingQty: new Prisma.Decimal(120),
            openingValue: new Prisma.Decimal('2400.00'),
            currentQty: new Prisma.Decimal('95.5'),
            currentValue: new Prisma.Decimal('1910.00'),
            diffQty: new Prisma.Decimal('-24.5'),
            diffValue: new Prisma.Decimal('-490.00'),
          },
        ]);

        const result = await service.reconcile(OPENING_RULES, COMPANY_ID, BRANCH_ID, ACC_YEAR);

        expect(result.items).toEqual([
          {
            itemId: ITEM_ID,
            itemCode: 'SALT',
            itemName: 'Salt 1kg',
            unitName: 'PIECE',
            openingQty: 120,
            openingValue: 2400,
            currentQty: 95.5,
            currentValue: 1910,
            diffQty: -24.5,
            diffValue: -490,
          },
        ]);
        // The opening side reads the LEDGER — a cancelled opening nets to zero there.
        expect(sqlOf()).toContain('FROM stock.stock_ledger sml');
        expect(valuesOf()).toEqual(expect.arrayContaining([['OPENING']]));
      });
    });

    describe('countSheet', () => {
      const sheetRow = (over: Record<string, unknown> = {}) => ({
        sbl_item_id: ITEM_ID,
        item_code: 'MILK',
        item_name: 'Milk 500ml',
        sbl_lot_id: LOT_ID,
        sbl_godown_id: GODOWN_ID,
        godown_name: 'MAIN',
        sbl_bucket: 'SALEABLE',
        sbl_base_uom_id: BASE_UOM_ID,
        unit_name: 'PIECE',
        sbl_batch_no: 'B-2604',
        slt_mfg_date: new Date('2026-04-01T00:00:00.000Z'),
        sbl_expiry_date: new Date('2026-04-10T00:00:00.000Z'),
        sbl_mrp: new Prisma.Decimal(25),
        sbl_sale_price: null,
        slt_serial_no: null,
        sbl_supplier_id: null,
        sbl_on_hand_qty: new Prisma.Decimal(55),
        sbl_avg_cost_rate: new Prisma.Decimal('21.40'),
        sbl_stock_value: new Prisma.Decimal('1177.00'),
        ...over,
      });
      const sheetQuery = {
        companyId: COMPANY_ID,
        branchId: BRANCH_ID,
        accYear: ACC_YEAR,
        godownId: GODOWN_ID,
      };

      it('refuses with STOCK_COUNT_SHEET_WRONG_TYPE on a document that states its own lines', async () => {
        const refusal = await refusalOf(service.countSheet(OPENING_RULES, sheetQuery));

        expect(refusal.errors).toEqual([
          {
            field: 'voucherType',
            code: StockErrorCode.COUNT_SHEET_WRONG_TYPE,
            message:
              'A opening stock states its own lines; only a count generates them from the book.',
          },
        ]);
        expect(client.$queryRaw).not.toHaveBeenCalled();
      });

      it('generates one line per holding, counted blank, numbered on from the page it starts', async () => {
        client.$queryRaw.mockResolvedValue([sheetRow(), sheetRow({ sbl_on_hand_qty: null })]);

        const result = await service.countSheet(PHYSICAL_RULES, { ...sheetQuery, offset: 200 });

        expect(result.items[0]).toEqual({
          lineNo: 201,
          splitNo: 1,
          itemId: ITEM_ID,
          itemCode: 'MILK',
          itemName: 'Milk 500ml',
          lotId: LOT_ID,
          godownId: GODOWN_ID,
          godownName: 'MAIN',
          bucket: 'SALEABLE',
          baseUomId: BASE_UOM_ID,
          unitName: 'PIECE',
          batchNo: 'B-2604',
          mfgDate: '2026-04-01',
          expiryDate: '2026-04-10',
          mrp: 25,
          salePrice: null,
          serialNo: null,
          supplierId: null,
          bookQty: 55,
          avgCostRate: 21.4,
          stockValue: 1177,
          countedQty: null,
        });
        // A balance row with no on-hand figure is an empty holding, not a missing one.
        expect(result.items[1]).toMatchObject({ lineNo: 202, bookQty: 0 });
        expect(result.meta).toEqual({ limit: 200, offset: 200, count: 2 });
      });

      it('includes empty holdings unless told not to, and binds the optional filters as NULL', async () => {
        client.$queryRaw.mockResolvedValue([]);

        await service.countSheet(PHYSICAL_RULES, sheetQuery);
        await service.countSheet(PHYSICAL_RULES, {
          ...sheetQuery,
          includeZero: false,
          bucket: 'DAMAGED',
          itemGroupId: OTHER_ITEM_ID,
        });

        // bucket ×2, group ×2, brand ×2, category ×2, section ×2, includeZero, negativeOnly
        expect(valuesOf(0).slice(3, 15)).toEqual([null, null, null, null, null, null, null, null, null, null, true, false]);
        expect(valuesOf(1).slice(3, 15)).toEqual([
          'DAMAGED',
          'DAMAGED',
          OTHER_ITEM_ID,
          OTHER_ITEM_ID,
          null,
          null,
          null,
          null,
          null,
          null,
          false,
          false,
        ]);
      });

      it('notes 157 — narrows by brand, category and section, each only when sent, and to negative stock', async () => {
        const BRAND = '01000000-0000-7000-8000-0000000003b1';
        const CATEGORY = '01000000-0000-7000-8000-0000000003c1';
        const SECTION = '01000000-0000-7000-8000-0000000003d1';
        client.$queryRaw.mockResolvedValue([]);

        await service.countSheet(PHYSICAL_RULES, {
          ...sheetQuery,
          itemBrandId: BRAND,
          itemCategoryId: CATEGORY,
          itemSectionId: SECTION,
          negativeOnly: true,
        });
        await service.countSheet(PHYSICAL_RULES, { ...sheetQuery, itemCategoryId: CATEGORY });

        expect(valuesOf(0).slice(7, 15)).toEqual([BRAND, BRAND, CATEGORY, CATEGORY, SECTION, SECTION, true, true]);
        // One filter alone leaves the others off.
        expect(valuesOf(1).slice(7, 13)).toEqual([null, null, CATEGORY, CATEGORY, null, null]);
        const [strings] = client.$queryRaw.mock.calls[0] as [TemplateStringsArray];
        const sql = strings.join('?');
        expect(sql).toContain('OR itm.item_brand_id = ?::uuid');
        expect(sql).toContain('OR itm.item_category_id = ?::uuid');
        expect(sql).toContain('OR itm.item_section_id = ?::uuid');
        expect(sql).toContain('AND (NOT ?::boolean OR sbl.sbl_on_hand_qty < 0)');
      });
    });

    describe('variance', () => {
      it('refuses a document of another company before it reads the ledger', async () => {
        client.stockVoucher.findUnique.mockResolvedValue(
          storedHeader({ svhCompanyId: OTHER_ITEM_ID }),
        );

        const refusal = await refusalOf(
          service.variance(PHYSICAL_RULES, SVH_ID, ACC_YEAR, COMPANY_ID, BRANCH_ID),
        );

        expect(refusal.status).toBe(404);
        expect(client.$queryRaw).not.toHaveBeenCalled();
      });

      it('reads the ledger rows the count wrote, a magnitude with its sign beside it', async () => {
        client.stockVoucher.findUnique.mockResolvedValue(
          storedHeader({ svhVoucherType: 'PHYSICAL' }),
        );
        client.$queryRaw.mockResolvedValue([
          {
            sml_line_no: 2,
            sml_split_no: 1,
            sml_item_id: ITEM_ID,
            item_code: 'SALT',
            item_name: 'Salt 1kg',
            sml_batch_no: null,
            sml_txn_type: 'PHYSICAL_MINUS',
            sml_direction: -1,
            sml_qty: new Prisma.Decimal(2),
            sml_signed_base_qty: new Prisma.Decimal(-2),
            sml_cost_rate: new Prisma.Decimal(20),
            sml_cost_value: new Prisma.Decimal(40),
            sml_reason_id: null,
            reason_name: null,
          },
          {
            sml_line_no: 3,
            sml_split_no: 1,
            sml_item_id: OTHER_ITEM_ID,
            item_code: null,
            item_name: 'Sugar',
            sml_batch_no: null,
            sml_txn_type: 'PHYSICAL_PLUS',
            sml_direction: 1,
            sml_qty: new Prisma.Decimal(5),
            sml_signed_base_qty: null,
            sml_cost_rate: new Prisma.Decimal(40),
            sml_cost_value: new Prisma.Decimal(200),
            sml_reason_id: null,
            reason_name: null,
          },
        ]);

        const result = await service.variance(
          PHYSICAL_RULES,
          SVH_ID,
          ACC_YEAR,
          COMPANY_ID,
          BRANCH_ID,
          10,
          0,
        );

        expect(result.items[0]).toEqual({
          lineNo: 2,
          splitNo: 1,
          itemId: ITEM_ID,
          itemCode: 'SALT',
          itemName: 'Salt 1kg',
          batchNo: null,
          txnType: 'PHYSICAL_MINUS',
          direction: -1,
          qty: 2,
          signedBaseQty: -2,
          costRate: 20,
          costValue: 40,
          reasonId: null,
          reasonName: null,
        });
        expect(result.items[1]).toMatchObject({ signedBaseQty: 0, direction: 1 });
        expect(result.meta).toEqual({ limit: 10, offset: 0, count: 2 });
        expect(valuesOf()).toEqual([SVH_ID, ACC_YEAR, 10, 0]);
      });
    });
  });

  // ── the preflight read ────────────────────────────────────────────────────
  describe('validate', () => {
    const PROBLEM_ROW = { lineNo: 1, splitNo: 1, itemName: 'Salt 1kg', problem: null };
    /** The gating flags the query binds, in statement order. */
    const flagsOf = (mock: jest.Mock) =>
      (mock.mock.calls[0].slice(1) as unknown[]).filter((value) => typeof value === 'boolean');

    it('refuses a voucher it cannot find before running the preflight', async () => {
      const refusal = await refusalOf(
        service.validate(OPENING_RULES, SVH_ID, ACC_YEAR, COMPANY_ID, BRANCH_ID),
      );

      expect(refusal.errors).toEqual([
        expect.objectContaining({ code: StockErrorCode.VOUCHER_NOT_FOUND }),
      ]);
      expect(client.$queryRaw).not.toHaveBeenCalled();
    });

    it('answers every line, problem or not, for the document and year it names', async () => {
      client.stockVoucher.findUnique.mockResolvedValue(storedHeader());
      client.$queryRaw.mockResolvedValue([PROBLEM_ROW]);

      await expect(
        service.validate(OPENING_RULES, SVH_ID, ACC_YEAR, COMPANY_ID, BRANCH_ID),
      ).resolves.toEqual([PROBLEM_ROW]);
      expect(client.$queryRaw.mock.calls[0].slice(1, 3)).toEqual([SVH_ID, ACC_YEAR]);
    });

    it.each([
      [undefined, false],
      [true, true],
    ])('book at the time of the document (%s): the drift check reads the ledger for it: %s', async (atDocTime, reads) => {
      client.stockVoucher.findUnique.mockResolvedValue(storedHeader());
      client.$queryRaw.mockResolvedValue([]);
      await service.validate(OPENING_RULES, SVH_ID, ACC_YEAR, COMPANY_ID, BRANCH_ID, undefined, atDocTime);
      const [s, ...v] = client.$queryRaw.mock.calls[0];
      expect(Prisma.sql(s as TemplateStringsArray, ...(v as never[])).sql.includes('sml.sml_doc_datetime > keyed.svh_doc_datetime')).toBe(reads);
    });

    it('reads the header and the lines through the transaction it is handed', async () => {
      const tx = {
        stockVoucher: { findUnique: jest.fn().mockResolvedValue(storedHeader()) },
        $queryRaw: jest.fn().mockResolvedValue([]),
      };

      await service.validate(
        OPENING_RULES,
        SVH_ID,
        ACC_YEAR,
        COMPANY_ID,
        BRANCH_ID,
        tx as unknown as Prisma.TransactionClient,
      );

      expect(tx.stockVoucher.findUnique).toHaveBeenCalled();
      expect(tx.$queryRaw).toHaveBeenCalledTimes(1);
      expect(client.stockVoucher.findUnique).not.toHaveBeenCalled();
      expect(client.$queryRaw).not.toHaveBeenCalled();
    });

    it('lets only a SIMPLE quantity document pick a lot, and switches the count checks by type', async () => {
      client.stockVoucher.findUnique.mockResolvedValueOnce(storedHeader());
      client.$queryRaw.mockResolvedValue([]);
      await service.validate(OPENING_RULES, SVH_ID, ACC_YEAR, COMPANY_ID, BRANCH_ID);
      const opening = flagsOf(client.$queryRaw);

      client.$queryRaw.mockClear();
      client.stockVoucher.findUnique.mockResolvedValueOnce(
        storedHeader({ svhVoucherType: 'PHYSICAL' }),
      );
      await service.validate(PHYSICAL_RULES, SVH_ID, ACC_YEAR, COMPANY_ID, BRANCH_ID);
      const count = flagsOf(client.$queryRaw);

      // [canPick, refuse a repeat holding, SIMPLE (other-branch item), SIMPLE
      //  (inactive item), SIMPLE (inactive godown), QTY, count ×4, QTY (base
      //  qty, notes 143 #3), not a receipt, not a count]
      expect(opening).toEqual([
        true,
        true,
        true,
        true,
        true,
        true,
        false,
        false,
        false,
        false,
        true,
        true,
        true,
      ]);
      expect(count).toEqual([
        false,
        false,
        false,
        false,
        false,
        false,
        true,
        true,
        true,
        true,
        false,
        true,
        false,
      ]);
    });
  });

  it('refuses a count line that names no holding — it can only come from the sheet', async () => {
    const refusal = await refusalOf(
      service.save(PHYSICAL_RULES, {
        header: payload().header,
        lines: [{ lineNo: 1, itemId: ITEM_ID, godownId: GODOWN_ID, countedQty: 4 }],
      } as unknown as SaveStockVoucherDto),
    );

    expect(refusal.errors).toEqual([
      expect.objectContaining({
        field: 'lines.0',
        code: StockErrorCode.COUNT_HOLDING_REQUIRED,
      }),
    ]);
  });

  // ── import from file ──────────────────────────────────────────────────────
  describe('importLines', () => {
    const CSV = 'item_code,unit_name,qty,cost_rate\nSALT,BOX,10,20';
    const importedLine = openingLine();
    let resolveSpy: jest.SpyInstance;
    let saveSpy: jest.SpyInstance;
    let validateSpy: jest.SpyInstance;

    /** What importLines reads back to rebuild the header it passes to save(). */
    const storedDocument = (over: Record<string, unknown> = {}) => ({
      svhDeviceId: DEVICE_ID,
      svhSessionId: null,
      svhTenantId: null,
      svhDocDate: new Date('2026-04-01T00:00:00.000Z'),
      svhFromGodownId: null,
      svhToGodownId: GODOWN_ID,
      svhSupplierId: null,
      svhUsrRefno: 'MY-1',
      svhRateSource: 'MANUAL',
      svhRemarks: 'go-live',
      svhSlno: BigInt(41),
      svhRefno: 'OPN/2026-2027/TILL-01/41',
      ...over,
    });

    const run = (rules = OPENING_RULES) =>
      service.importLines(rules, SVH_ID, ACC_YEAR, COMPANY_ID, BRANCH_ID, CSV, USER_ID);

    beforeEach(() => {
      client.stockVoucher.findUnique
        .mockResolvedValueOnce(storedHeader())
        .mockResolvedValueOnce(storedDocument());
      resolveSpy = jest
        .spyOn(importHelper, 'resolveImportedLines')
        .mockResolvedValue({ lines: [importedLine] as never, errors: [], rowsRead: 1 });
      saveSpy = jest.spyOn(service, 'save').mockResolvedValue({} as never);
      validateSpy = jest.spyOn(service, 'validate').mockResolvedValue([]);
    });
    afterEach(() => resolveSpy.mockRestore());

    it('replaces the draft’s lines through save(), keeping its number, then reports the preflight', async () => {
      (service.getById as jest.Mock).mockResolvedValue({ header: { svhId: SVH_ID }, lines: [] });
      validateSpy.mockResolvedValue([{ lineNo: 1, problem: 'opened already' }] as never);

      const result = await run();

      expect(resolveSpy).toHaveBeenCalledWith(client, CSV, {
        companyId: COMPANY_ID,
        branchId: BRANCH_ID,
        defaultGodownId: GODOWN_ID,
      });
      expect(saveSpy).toHaveBeenCalledWith(OPENING_RULES, {
        header: {
          svhId: SVH_ID,
          accYear: ACC_YEAR,
          companyId: COMPANY_ID,
          branchId: BRANCH_ID,
          tenantId: null,
          deviceId: DEVICE_ID,
          sessionId: null,
          // Passed straight back so the update does not renumber a printed document.
          slno: '41',
          refno: 'OPN/2026-2027/TILL-01/41',
          usrRefno: 'MY-1',
          docDate: '2026-04-01',
          fromGodownId: null,
          toGodownId: GODOWN_ID,
          supplierId: null,
          rateSource: 'MANUAL',
          remarks: 'go-live',
          userId: USER_ID,
        },
        lines: [importedLine],
      });
      expect(result).toEqual({
        header: { svhId: SVH_ID },
        lines: [],
        rowsRead: 1,
        linesImported: 1,
        problems: [{ lineNo: 1, problem: 'opened already' }],
      });
    });

    it('defaults an outward document’s rows to its FROM godown', async () => {
      client.stockVoucher.findUnique.mockReset();
      client.stockVoucher.findUnique
        .mockResolvedValueOnce(storedHeader())
        .mockResolvedValueOnce(storedDocument({ svhFromGodownId: OTHER_GODOWN_ID }));

      await run(withRules({ requiresToGodown: false }));

      expect(resolveSpy.mock.calls[0][2]).toMatchObject({ defaultGodownId: OTHER_GODOWN_ID });
    });

    it('refuses a document with no godown to import into, before reading the file', async () => {
      client.stockVoucher.findUnique.mockReset();
      client.stockVoucher.findUnique
        .mockResolvedValueOnce(storedHeader())
        .mockResolvedValueOnce(storedDocument({ svhToGodownId: null }));

      const refusal = await refusalOf(run(withRules({ requiresToGodown: false })));

      expect(refusal).toMatchObject({
        status: 422,
        errors: [
          {
            field: 'svhId',
            code: StockErrorCode.IMPORT_NO_GODOWN,
            message:
              'OPN/2026-2027/TILL-01/41 names no godown, so a row without one has nowhere to go. Save the header with a godown first.',
          },
        ],
      });
      expect(resolveSpy).not.toHaveBeenCalled();
    });

    it('refuses the whole file with every unreadable row, and saves nothing', async () => {
      const rowErrors = [
        { field: 'file.row.2', code: StockErrorCode.IMPORT_ITEM_NOT_FOUND, message: 'Row 2: x' },
        { field: 'file.row.4', code: StockErrorCode.IMPORT_QTY_INVALID, message: 'Row 4: y' },
      ];
      resolveSpy.mockResolvedValue({ lines: [], errors: rowErrors, rowsRead: 5 });

      const refusal = await refusalOf(run());

      expect(refusal).toEqual({
        status: 422,
        message: '2 of 5 rows could not be read',
        errors: rowErrors,
      });
      expect(saveSpy).not.toHaveBeenCalled();
    });

    it('refuses a posted document — an import only ever replaces a draft', async () => {
      client.stockVoucher.findUnique.mockReset();
      client.stockVoucher.findUnique.mockResolvedValue(storedHeader({ svhStatus: 'POSTED' }));

      await expect(codesOf(run())).resolves.toEqual([StockErrorCode.VOUCHER_NOT_DRAFT]);
      expect(resolveSpy).not.toHaveBeenCalled();
    });

    it('answers 404 when the draft vanished between the two reads', async () => {
      client.stockVoucher.findUnique.mockReset();
      client.stockVoucher.findUnique
        .mockResolvedValueOnce(storedHeader())
        .mockResolvedValueOnce(null);

      await expect(codesOf(run())).resolves.toEqual([StockErrorCode.VOUCHER_NOT_FOUND]);
    });
  });
});

describe('buildStockVoucherRefno', () => {
  it('builds the observed format, the serial padded to five digits (notes 160 C)', () => {
    expect(buildStockVoucherRefno('TRF', ACC_YEAR, 'D1', BigInt(16))).toBe(
      'TRF/2026-2027/D1/00016',
    );
  });
});

describe('StockVoucherExceptionFilter — the SQLSTATE map', () => {
  let filter: StockVoucherExceptionFilter;
  let status: jest.Mock;
  let json: jest.Mock;
  let host: ArgumentsHost;

  beforeEach(() => {
    filter = new StockVoucherExceptionFilter();
    json = jest.fn();
    status = jest.fn().mockReturnValue({ json });
    host = {
      switchToHttp: () => ({
        getResponse: () => ({ status }),
        getRequest: () => ({ method: 'POST', url: '/api/v1/stock/opening/post' }),
      }),
    } as unknown as ArgumentsHost;
  });

  afterEach(() => jest.restoreAllMocks());

  // One case per row of §12 of the plan. Every one of these arrives from Prisma
  // as code P2010 — a filter switching on error.code would answer 500 to all of
  // them with the same useless message.
  it.each([
    ['P0002', 'voucher OPN/2026-2027/TILL-01/9 not found in 2026-2027', 404],
    ['23001', 'voucher OPN/2026-2027/TILL-01/1 is POSTED; only a DRAFT voucher can be posted', 409],
    ['23505', 'this holding already has an OPENING in this year', 409],
    ['23514', 'line 3 has no quantity', 422],
    ['23502', 'an OPENING voucher must name svh_to_godown_id', 422],
    ['23503', 'no item_unit_conversion row for svi_uom_id', 422],
    ['0A000', 'TRANSFER_OUT cannot be posted through fn_svh_post', 409],
  ])('maps meta.code %s to HTTP %i', (sqlState, message, expected) => {
    filter.catch(engineError(sqlState, message), host);

    expect(status).toHaveBeenCalledWith(expected);
    // The engine's own wording is passed through: it already names the refno
    // and the line number, and paraphrasing it in TypeScript is how the message
    // the user reads and the message in the log drift apart.
    expect(json).toHaveBeenCalledWith(expect.objectContaining({ success: false, message }));
  });

  it('answers 409, not 422, when fn_sml_apply refuses to go negative on a cancel', () => {
    filter.catch(
      engineError('23514', 'stock for item SALT in godown MAIN would go negative'),
      host,
    );

    expect(status).toHaveBeenCalledWith(409);
  });

  it('lets an unrecognised failure fall through to 500 rather than dressing it up', () => {
    const logged = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);

    filter.catch(engineError('42P01', 'relation "stock.stock_voucher" does not exist'), host);

    expect(status).toHaveBeenCalledWith(500);
    // The stack goes to the server log, never to the client.
    expect(logged).toHaveBeenCalledWith(
      'POST /api/v1/stock/opening/post',
      expect.stringContaining('Raw query failed'),
    );
  });

  it('passes an HttpException the service already built through untouched', () => {
    filter.catch(new HttpException({ success: false, message: 'nope', errors: [] }, 409), host);

    expect(status).toHaveBeenCalledWith(409);
    expect(json).toHaveBeenCalledWith({ success: false, message: 'nope', errors: [] });
  });
});
