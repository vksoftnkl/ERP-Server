import { HttpException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PurchaseShortageService } from '../shortage/purchase-shortage';
import { PurchaseOrderService, type SavePurchaseOrderDto } from '../order/purchase-order';

// Pending GRNs plan v3 §4.3 S-F — the placeholder supplier ("SUPPLIER NOT KNOWN") off the PO and the Shortage Receipt / close
const PH = '01a2aaaa-0000-7000-8000-000000000001';
const sqlText = (a: unknown) => ((a as { sql?: string }).sql ?? (a as string[]).join('?'));
const errOf = async (p: Promise<unknown>) => (await p.catch((x: unknown) => x)) as HttpException;
const codeOf = (e: HttpException) => (e.getResponse() as { errors: { code: string; field: string }[] }).errors[0];

describe('PO save (also confirm / amend / clone / merge — they save through saveIn)', () => {
  it('the placeholder as the PO supplier → 422 PUR_UNKNOWN_SUPPLIER_NOT_HERE before any write', async () => {
    const queryRaw = jest.fn((a: unknown) => {
      const t = sqlText(a);
      if (t.includes('FROM public.app_setting_value')) return Promise.resolve([{ id: PH }]);
      if (t.includes('FROM purchase.suppliers')) return Promise.resolve([{ sup_id: PH, sup_name: 'ZT SUPPLIER NOT KNOWN', sup_state_code: '33', sup_gst_type: 'UNREGISTERED', sup_gst_no: null, sup_credit_days: 0, sup_company_id: null }]);
      if (t.includes('FROM public.branch_master')) return Promise.resolve([{ state: '33' }]);
      if (t.includes('FROM inventory.item_unit_conversion iuc')) return Promise.resolve([{ iuc_id: 'u', iuc_item_id: 'i', iuc_to_base_factor: new Prisma.Decimal(1), base_iuc_id: 'u', item_default_tax_id: null, item_hsn_code: null, item_name: 'x' }]);
      return Promise.resolve([]);
    });
    const tx = { $queryRaw: queryRaw, $executeRaw: jest.fn(), purOrder: { findFirst: jest.fn(), create: jest.fn(), update: jest.fn() } };
    const prisma = { $queryRaw: queryRaw, $transaction: jest.fn((fn: (t: typeof tx) => unknown) => fn(tx)) };
    const dto: SavePurchaseOrderDto = { header: { companyId: 'c', branchId: 'b', accYear: '2026-2027', deviceId: 'd', supplierId: PH, docDate: '2026-12-02' },
                                        lines: [{ lineNo: 1, itemId: 'i', uomId: 'u', qty: 6, rate: 50 }] };
    const e = await errOf(new PurchaseOrderService(prisma as never, { getUserId: () => 'u1' } as never, {} as never, { checkDocDate: async () => [], checkPartyDate: () => [], partyDateDays: async () => ({ today: '2026-12-12', calendarToday: '2026-12-12' }), businessToday: async () => '2026-12-12', yearHolding: async () => null } as never).save(dto));
    expect(e.getStatus()).toBe(422);
    expect(codeOf(e)).toMatchObject({ code: 'PUR_UNKNOWN_SUPPLIER_NOT_HERE', field: 'header.supplierId' });
    expect(tx.purOrder.create).not.toHaveBeenCalled();
  });
});

describe('Shortage Receipt / close', () => {
  const hit = jest.fn((a: unknown) => Promise.resolve(sqlText(a).includes('FROM public.app_setting_value') ? [{ id: PH }] : []));
  function svc(tx: Record<string, unknown>) {
    const prisma = { $queryRaw: hit, $transaction: jest.fn((fn: (t: unknown) => unknown) => fn({ $queryRaw: hit, ...tx })) };
    return new PurchaseShortageService(prisma as never, { getUserId: () => 'u1' } as never, {} as never, {} as never, { checkDocDate: async () => [], checkPartyDate: () => [], partyDateDays: async () => ({ today: '2026-12-12', calendarToday: '2026-12-12' }), businessToday: async () => '2026-12-12', yearHolding: async () => null } as never);
  }
  it('receipt save for the placeholder → 422 on header.supplierId, before the shortages are read', async () => {
    const e = await errOf(svc({}).save({ header: { companyId: 'c', branchId: 'b', accYear: '2026-2027', deviceId: 'd', supplierId: PH, godownId: 'g', docDate: '2026-12-02' },
                                         lines: [{ lineNo: 1, shortageId: 's1', qty: 1 }] } as never));
    expect(e.getStatus()).toBe(422);
    expect(codeOf(e)).toMatchObject({ code: 'PUR_UNKNOWN_SUPPLIER_NOT_HERE', field: 'header.supplierId' });
  });
  it('receipt post of a draft for the placeholder → 422 before its lines are read', async () => {
    const lines = jest.fn();
    const e = await errOf(svc({ purShortageReceipt: { findFirst: jest.fn().mockResolvedValue({ psrId: 'r1', psrRefno: 'SHR/1', psrStatus: 'DRAFT', psrSupplierId: PH }) },
                                purShortageReceiptItem: { findMany: lines } }).post('r1', '2026-2027'));
    expect(e.getStatus()).toBe(422);
    expect(lines).not.toHaveBeenCalled();
  });
});
