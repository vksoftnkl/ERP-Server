import { HttpException, HttpStatus } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { isOtherBranchResave, refuseOtherBranchResave } from './purchase-doc.helpers';
import { PUR } from './purchase.errors';
import { PurchaseInvoiceService } from '../invoice/purchase-invoice.service';
import { PurchaseOrderService } from '../order/purchase-order';
import { PurchaseGrnService } from '../grn/purchase-grn';
import { PurchaseReturnService } from '../return/purchase-return';
import { PurchaseShortageService } from '../shortage/purchase-shortage';

// Owner 16-12 (option A): a purchase document saved again stays in its OWN company and branch. A re-save (draft edit, amend,
// save + post) whose request names another company or branch is refused 409 PUR_DOC_OTHER_BRANCH, params {doc, branch}, before
// anything is written; until then the save wrote the request's ids and moved the row. New documents are not judged.

const CO = '019c8ea6-19e9-78a8-b15f-749e1cde7292';
const CO2 = '019c8ea6-19e9-78a8-b15f-749e1cde7299';
const BR = '019c8ea7-b0f5-72d5-96a5-1abfc80cc8ab';
const BR2 = '019c8ea7-b0f5-72d5-96a5-1abfc80cc8ff';
const DEV = '01a14a14-a211-7f53-a5f4-668222f3dc44';
const DOC = '019c8ea8-0000-7000-8000-000000000001';
const SH = '019c8ea8-0000-7000-8000-000000000002';
const YR = '2026-2027';
const BRANCH_NAME = 'Coimbatore';
/** Thrown by the first read after the guard: the save went past it (and wrote nothing). */
const PAST = new Error('PAST_THE_BRANCH_GUARD');

type RawSql = { sql: string; values: unknown[] };
const textOf = (a: unknown) => ((a as RawSql).sql ?? (a as string[]).join('?'));

describe('isOtherBranchResave', () => {
  const stored = { companyId: CO, branchId: BR, refno: 'PO/2026-2027/D14/00001' };
  it('the stored company and branch (any case) → not another branch', () => {
    expect(isOtherBranchResave(stored, { companyId: CO, branchId: BR })).toBe(false);
    expect(isOtherBranchResave(stored, { companyId: CO.toUpperCase(), branchId: ` ${BR.toUpperCase()} ` })).toBe(false);
  });
  it('another branch, another company, or both → another branch', () => {
    expect(isOtherBranchResave(stored, { companyId: CO, branchId: BR2 })).toBe(true);
    expect(isOtherBranchResave(stored, { companyId: CO2, branchId: BR })).toBe(true);
    expect(isOtherBranchResave(stored, { companyId: CO2, branchId: BR2 })).toBe(true);
  });
});

describe('refuseOtherBranchResave', () => {
  const branchDb = (name: string | null) => {
    const $queryRaw = jest.fn(async (a: unknown, ..._values: unknown[]) => {
      if (textOf(a).includes('br_name AS name')) return name === null ? [] : [{ name }];
      throw new Error(`unexpected SQL: ${textOf(a)}`);
    });
    return { $queryRaw };
  };
  const stored = { companyId: CO, branchId: BR, refno: 'GRN/2026-2027/D14/00042 ' };

  it('the same company and branch: passes, reads nothing', async () => {
    const db = branchDb(BRANCH_NAME);
    await expect(refuseOtherBranchResave(db as never, stored, { companyId: CO, branchId: BR })).resolves.toBeUndefined();
    expect(db.$queryRaw).not.toHaveBeenCalled();
  });

  it.each([
    ['another branch', { companyId: CO, branchId: BR2 }],
    ['another company', { companyId: CO2, branchId: BR }],
  ])('%s: 409 PUR_DOC_OTHER_BRANCH in the house shape, params {doc, branch} = the number and the STORED branch\'s name', async (_l, request) => {
    const db = branchDb(` ${BRANCH_NAME} `);
    const e = await refuseOtherBranchResave(db as never, stored, request).catch((x: unknown) => x) as HttpException;
    expect(e).toBeInstanceOf(HttpException);
    expect(e.getStatus()).toBe(HttpStatus.CONFLICT);
    const message = 'GRN/2026-2027/D14/00042 belongs to Coimbatore. Nothing was saved: open it in that branch to change it.';
    expect(e.getResponse()).toEqual({ success: false, message,
      errors: [{ field: 'request', code: 'PUR_DOC_OTHER_BRANCH', message, params: { doc: 'GRN/2026-2027/D14/00042', branch: 'Coimbatore' } }] });
    expect(db.$queryRaw).toHaveBeenCalledTimes(1);
    expect(db.$queryRaw.mock.calls[0]).toContain(BR);   // the stored branch is named, never the request's
    expect(PUR.DOC_OTHER_BRANCH).toBe('PUR_DOC_OTHER_BRANCH');
  });

  it('a branch row that is not there still refuses, as "another branch"', async () => {
    const e = await refuseOtherBranchResave(branchDb(null) as never, stored, { companyId: CO, branchId: BR2 }).catch((x: unknown) => x) as HttpException;
    expect((e.getResponse() as { errors: { params: unknown }[] }).errors[0].params).toEqual({ doc: 'GRN/2026-2027/D14/00042', branch: 'another branch' });
  });
});

// ── through each save ──────────────────────────────────────────────────────
// The fake database answers the save's row lock, its locked read (the stored row in BR of CO), the guard's branch name and
// (GRN only) storedGrnDates; any other read throws PAST — the first read after the guard. Every write is a spy.

interface Harness { run: (request: { companyId: string; branchId: string }) => Promise<unknown>; writes: jest.Mock[]; branchReads: () => number; transactions: jest.Mock }

function fakeDb(rowModel: string, stored: Record<string, unknown>, opts: { pastOn?: (text: string) => boolean } = {}) {
  let branchReads = 0;
  const $queryRaw: jest.Mock = jest.fn(async (a: unknown) => {
    const text = textOf(a);
    if (text.includes('br_name AS name')) { branchReads++; return [{ name: BRANCH_NAME }]; }
    if (text.includes('FOR UPDATE')) return [];
    if (text.includes('FROM purchase.pur_grn WHERE grn_id')) {   // storedGrnDates (GRN's pre-question read)
      return [{ status: 'DRAFT', company_id: CO, branch_id: BR, acc_year: YR, refno: stored.grnRefno, doc_date: '2026-12-16', challan_date: null, ewb_date: null }];
    }
    if (!opts.pastOn || opts.pastOn(text)) throw PAST;
    return [];
  });
  const create = jest.fn().mockRejectedValue(new Error('WRITE_REACHED'));
  const update = jest.fn().mockRejectedValue(new Error('WRITE_REACHED'));
  const deleteMany = jest.fn().mockRejectedValue(new Error('WRITE_REACHED'));
  const row = { findFirst: jest.fn().mockResolvedValue(stored), create, update };
  const tx = {
    $queryRaw, $executeRaw: jest.fn().mockResolvedValue(1),
    [rowModel]: row,
    purItemAlloc: { deleteMany }, purInvoiceItem: { deleteMany }, purGrnItem: { deleteMany }, purReturnItem: { deleteMany },
  };
  const transactions = jest.fn((fn: (t: unknown) => unknown) => fn(tx));
  const prisma = { $queryRaw, $transaction: transactions };
  return { prisma, row, writes: [create, update, deleteMany], branchReads: () => branchReads, transactions };
}

const ctx = { getUserId: () => 'u1' } as never;
const noDates = { checkDocDate: async () => [], checkPartyDate: () => [], partyDateDays: async () => ({ today: '2026-12-16', calendarToday: '2026-12-16' }),
                  businessToday: async () => '2026-12-16', yearHolding: async () => null } as never;
const head = (r: { companyId: string; branchId: string }) => ({ companyId: r.companyId, branchId: r.branchId, accYear: YR, deviceId: DEV, docDate: '2026-12-16' });

const kinds: [string, string, () => Harness][] = [
  ['Purchase Invoice (draft re-save)', 'PUR/2026-2027/D14/00001', () => {
    const db = fakeDb('purInvoice', { piId: DOC, piAccYear: YR, piStatus: 'DRAFT', piCompanyId: CO, piBranchId: BR, piRefno: 'PUR/2026-2027/D14/00001', piSlno: 1n, piDeviceId: DEV });
    const svc = new PurchaseInvoiceService(db.prisma as never, ctx, {} as never, {} as never, {} as never, {} as never, {} as never, noDates);
    return { ...db, run: (r) => svc.save({ header: { ...head(r), piId: DOC, supplierId: 's', supplierInvNo: 'INV-1', supplierInvDate: '2026-12-16' }, lines: [], charges: [] } as never) };
  }],
  ['Purchase Order (draft re-save / confirm / amend)', 'PO/2026-2027/D14/00001', () => {
    // compute() runs first (supplier, branch state, units); the guard comes right after the locked read; getDoc is the next step
    const db = fakeDb('purOrder', { poId: DOC, poAccYear: YR, poStatus: 'POSTED', poCompanyId: CO, poBranchId: BR, poRefno: 'PO/2026-2027/D14/00001', poSlno: 1n, poDeviceId: DEV },
      { pastOn: () => false });
    db.prisma.$queryRaw.mockImplementation(async (a: unknown) => {
      const text = textOf(a);
      if (text.includes('br_name AS name')) return [{ name: BRANCH_NAME }];
      if (text.includes('FROM purchase.suppliers')) return [{ sup_id: 's', sup_name: 'ZT-PUR Supplier', sup_state_code: '33', sup_gst_type: 'REGULAR', sup_gst_no: null, sup_credit_days: 0, sup_company_id: null }];
      if (text.includes('FROM public.branch_master')) return [{ state: '33' }];
      if (text.includes('FROM inventory.item_unit_conversion iuc')) return [{ iuc_id: 'u', iuc_item_id: 'i', iuc_to_base_factor: new Prisma.Decimal(1), base_iuc_id: 'u', item_default_tax_id: null, item_hsn_code: null, item_name: 'x' }];
      return [];
    });
    const svc = new PurchaseOrderService(db.prisma as never, ctx, {} as never, noDates);
    jest.spyOn(svc as unknown as { getDoc: () => Promise<unknown> }, 'getDoc').mockRejectedValue(PAST);
    const branchReads = () => db.prisma.$queryRaw.mock.calls.filter(([a]) => textOf(a).includes('br_name AS name')).length;
    return { ...db, branchReads, run: (r) => svc.save({ header: { ...head(r), poId: DOC, supplierId: 's', post: true }, lines: [{ lineNo: 1, itemId: 'i', uomId: 'u', qty: 6, rate: 50 }] } as never) };
  }],
  ['GRN (draft re-save)', 'GRN/2026-2027/D14/00001', () => {
    const db = fakeDb('purGrn', { grnId: DOC, grnAccYear: YR, grnStatus: 'DRAFT', grnCompanyId: CO, grnBranchId: BR, grnRefno: 'GRN/2026-2027/D14/00001', grnSlno: 1n, grnDeviceId: DEV });
    const svc = new PurchaseGrnService(db.prisma as never, ctx, {} as never, {} as never, {} as never, {} as never, noDates);
    return { ...db, run: (r) => svc.save({ header: { ...head(r), grnId: DOC, godownId: 'g', supplierId: 's' }, lines: [{ lineNo: 1, itemId: 'i', uomId: 'u', receivedQty: 1, rate: 10 }] } as never) };
  }],
  ['GRN (amend of a posted GRN: save with post = true)', 'GRN/2026-2027/D14/00002', () => {
    const db = fakeDb('purGrn', { grnId: DOC, grnAccYear: YR, grnStatus: 'POSTED', grnCompanyId: CO, grnBranchId: BR, grnRefno: 'GRN/2026-2027/D14/00002', grnSlno: 2n, grnDeviceId: DEV,
                                  grnDocDate: new Date('2026-12-16T00:00:00Z') });
    const svc = new PurchaseGrnService(db.prisma as never, ctx, {} as never, {} as never, {} as never, {} as never, noDates);
    return { ...db, run: (r) => svc.save({ header: { ...head(r), grnId: DOC, godownId: 'g', supplierId: 's', post: true }, lines: [{ lineNo: 1, itemId: 'i', uomId: 'u', receivedQty: 1, rate: 10 }] } as never) };
  }],
  ['GRN (post with no supplier: refused before the SUPPLIER NOT KNOWN question, N6)', 'GRN/2026-2027/D14/00003', () => {
    const db = fakeDb('purGrn', { grnId: DOC, grnAccYear: YR, grnStatus: 'DRAFT', grnCompanyId: CO, grnBranchId: BR, grnRefno: 'GRN/2026-2027/D14/00003', grnSlno: 3n, grnDeviceId: DEV });
    const svc = new PurchaseGrnService(db.prisma as never, ctx, {} as never, {} as never, {} as never, {} as never, noDates);
    return { ...db, run: (r) => svc.save({ header: { ...head(r), grnId: DOC, godownId: 'g', post: true }, lines: [{ lineNo: 1, itemId: 'i', uomId: 'u', receivedQty: 1, rate: 10 }] } as never) };
  }],
  ['Purchase Return (draft re-save)', 'PRN/2026-2027/D14/00001', () => {
    const db = fakeDb('purReturn', { prId: DOC, prAccYear: YR, prStatus: 'DRAFT', prCompanyId: CO, prBranchId: BR, prRefno: 'PRN/2026-2027/D14/00001', prSlno: 1n, prDeviceId: DEV });
    const svc = new PurchaseReturnService(db.prisma as never, ctx, {} as never, {} as never, {} as never, {} as never, noDates);
    return { ...db, run: (r) => svc.save({ header: { ...head(r), prId: DOC, kind: 'AGAINST_INVOICE', srcDocId: SH, srcAccYear: YR }, lines: [] } as never) };
  }],
  ['Shortage Receipt (draft re-save)', 'SHR/2026-2027/D14/00001', () => {
    const db = fakeDb('purShortageReceipt', { psrId: DOC, psrAccYear: YR, psrStatus: 'DRAFT', psrCompanyId: CO, psrBranchId: BR, psrRefno: 'SHR/2026-2027/D14/00001', psrSlno: 1n, psrDeviceId: DEV });
    const svc = new PurchaseShortageService(db.prisma as never, ctx, {} as never, {} as never, noDates);
    return { ...db, run: (r) => svc.save({ header: { ...head(r), psrId: DOC, supplierId: 's', godownId: 'g' }, lines: [{ lineNo: 1, shortageId: SH, qty: 1 }] } as never) };
  }],
];

describe.each(kinds)('%s', (_label, refno, make) => {
  it('saved again in its own company and branch: passes the guard (no branch read), nothing refused', async () => {
    const h = make();
    await expect(h.run({ companyId: CO, branchId: BR })).rejects.toBe(PAST);
    expect(h.branchReads()).toBe(0);
  });

  it('the same ids in upper case: still its own branch', async () => {
    const h = make();
    await expect(h.run({ companyId: CO.toUpperCase(), branchId: BR.toUpperCase() })).rejects.toBe(PAST);
  });

  it.each([
    ['another branch', { companyId: CO, branchId: BR2 }],
    ['another company', { companyId: CO2, branchId: BR }],
  ])('saved again from %s: 409 PUR_DOC_OTHER_BRANCH {doc, branch}, nothing written', async (_l, request) => {
    const h = make();
    const e = await h.run(request).catch((x: unknown) => x) as HttpException;
    expect(e).toBeInstanceOf(HttpException);
    expect(e.getStatus()).toBe(HttpStatus.CONFLICT);
    expect((e.getResponse() as { errors: unknown[] }).errors).toEqual([
      { field: 'request', code: 'PUR_DOC_OTHER_BRANCH', message: `${refno} belongs to ${BRANCH_NAME}. Nothing was saved: open it in that branch to change it.`,
        params: { doc: refno, branch: BRANCH_NAME } },
    ]);
    for (const w of h.writes) expect(w).not.toHaveBeenCalled();
  });
});

describe('a NEW document is not judged (no stored row)', () => {
  it('a new GRN from any branch goes on to number itself', async () => {
    const db = fakeDb('purGrn', {});
    const svc = new PurchaseGrnService(db.prisma as never, ctx, {} as never, {} as never, {} as never, {} as never, noDates);
    await expect(svc.save({ header: { ...head({ companyId: CO, branchId: BR2 }), godownId: 'g', supplierId: 's' }, lines: [] } as never)).rejects.toBe(PAST);
    expect(db.row.findFirst).not.toHaveBeenCalled();
    expect(db.branchReads()).toBe(0);
  });
});

describe('GRN post with no supplier from another branch', () => {
  it('is refused before the transaction (the question is never asked)', async () => {
    const db = fakeDb('purGrn', { grnId: DOC, grnAccYear: YR, grnStatus: 'DRAFT', grnCompanyId: CO, grnBranchId: BR, grnRefno: 'GRN/2026-2027/D14/00003', grnSlno: 3n, grnDeviceId: DEV });
    const svc = new PurchaseGrnService(db.prisma as never, ctx, {} as never, {} as never, {} as never, {} as never, noDates);
    const e = await svc.save({ header: { ...head({ companyId: CO, branchId: BR2 }), grnId: DOC, godownId: 'g', post: true },
                               lines: [{ lineNo: 1, itemId: 'i', uomId: 'u', receivedQty: 1, rate: 10 }] } as never).catch((x: unknown) => x) as HttpException;
    expect((e.getResponse() as { errors: { code: string }[] }).errors[0].code).toBe('PUR_DOC_OTHER_BRANCH');
    expect(db.transactions).not.toHaveBeenCalled();
  });
});
