import { HttpException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { PrismaService } from 'src/database/prisma/prisma.service';
import type { RequestContextService } from 'src/common/request-context/request-context.service';
import type { AuditLogService } from 'src/modules/audit-log/audit-log.service';
import { supplierCompanyProblem } from '../common/purchase-doc.helpers';
import { PurchaseOrderService, type SavePurchaseOrderDto } from './purchase-order';

// PO / GRN batch 2026-12-02, D5 (GRN test PN-J02): another company's supplier is refused on a GRN and a PO; shared ones pass
const D = (v: number) => new Prisma.Decimal(v);
const HAP = '019a0000-0000-7000-8000-00000000000a';
const AMAZON = '019a0000-0000-7000-8000-00000000000b';

describe('supplierCompanyProblem (D5)', () => {
  it('another company\'s supplier → PUR_SUPPLIER_OTHER_COMPANY on header.supplierId', () => {
    expect(supplierCompanyProblem({ sup_name: 'GOOGLE INDIA PRIVATE LIMITED', sup_company_id: HAP }, AMAZON)).toEqual({
      field: 'header.supplierId', code: 'PUR_SUPPLIER_OTHER_COMPANY',
      message: 'GOOGLE INDIA PRIVATE LIMITED is a supplier of another company — pick one of this company\'s suppliers, or a shared one.',
    });
  });
  it('this company\'s (any case), a shared one (no company) or none: fine', () => {
    expect(supplierCompanyProblem({ sup_name: 'ZT-PUR Supplier', sup_company_id: AMAZON.toUpperCase() }, AMAZON)).toBeNull();
    expect(supplierCompanyProblem({ sup_name: 'Balathevan Agency', sup_company_id: null }, AMAZON)).toBeNull();
    expect(supplierCompanyProblem({ sup_name: 'Old row' }, AMAZON)).toBeNull();
    expect(supplierCompanyProblem(null, AMAZON)).toBeNull();
  });
});

describe('PO save — another company\'s supplier (D5)', () => {
  const header = (h: Partial<SavePurchaseOrderDto['header']> = {}): SavePurchaseOrderDto['header'] => ({
    companyId: AMAZON, branchId: 'b', accYear: '2026-2027', deviceId: 'd', supplierId: 's', docDate: '2026-11-25', ...h,
  });
  const dto = (post = false): SavePurchaseOrderDto => ({ header: header({ post }), lines: [{ lineNo: 1, itemId: 'i', uomId: 'u', qty: 6, rate: 50 }] });

  function setup(supCompany: string | null) {
    const queryRaw = jest.fn((strings: TemplateStringsArray) => {
      const t = strings.join('?');
      if (t.includes('FROM purchase.suppliers')) return Promise.resolve([{ sup_id: 's', sup_name: 'GOOGLE INDIA PRIVATE LIMITED', sup_state_code: '29', sup_gst_type: 'REGULAR', sup_gst_no: '29AACCG0527D1Z0', sup_credit_days: 0, sup_company_id: supCompany }]);
      if (t.includes('FROM public.branch_master')) return Promise.resolve([{ state: '33' }]);
      if (t.includes('FROM inventory.item_unit_conversion iuc')) return Promise.resolve([{ iuc_id: 'u', iuc_item_id: 'i', iuc_to_base_factor: D(1), base_iuc_id: 'u', item_default_tax_id: null, item_hsn_code: null, item_name: 'x' }]);
      return Promise.resolve([]);
    });
    const tx = { $queryRaw: queryRaw, $executeRaw: jest.fn(), purOrder: { findFirst: jest.fn(), create: jest.fn(), update: jest.fn() } };
    const prisma = { $queryRaw: queryRaw, $transaction: jest.fn((fn: (t: typeof tx) => unknown) => fn(tx)) };
    const service = new PurchaseOrderService(prisma as unknown as PrismaService, { getUserId: () => 'u1' } as unknown as RequestContextService, {} as AuditLogService, { checkDocDate: async () => [], checkPartyDate: () => [], partyDateDays: async () => ({ today: '2026-12-12', calendarToday: '2026-12-12' }), businessToday: async () => '2026-12-12', yearHolding: async () => null } as never);
    return { tx, service };
  }

  it.each([false, true])('save (post = %s): 422 PUR_SUPPLIER_OTHER_COMPANY before any write', async (post) => {
    const { tx, service } = setup(HAP);
    const e = await service.save(dto(post)).catch((x: unknown) => x) as HttpException;
    expect(e).toBeInstanceOf(HttpException);
    expect(e.getStatus()).toBe(422);
    expect((e.getResponse() as { errors: { field: string; code: string }[] }).errors).toEqual([expect.objectContaining({ field: 'header.supplierId', code: 'PUR_SUPPLIER_OTHER_COMPANY' })]);
    expect(tx.purOrder.findFirst).not.toHaveBeenCalled();
    expect(tx.purOrder.create).not.toHaveBeenCalled();
  });

  it('validate still answers the figures (it refuses none of the save\'s checks)', async () => {
    const { service } = setup(HAP);
    await expect(service.preview(dto())).resolves.toHaveProperty('totals');
  });
});

describe('PO save — an item with no stock of its own (meat shop step 5)', () => {
  it('422 STOCK_ITEM_NO_STOCK on its line, before any write', async () => {
    const queryRaw = jest.fn((strings: TemplateStringsArray) => {
      const t = strings.join('?');
      if (t.includes('string_agg')) return Promise.resolve([{ item_id: 'cut', item_name: 'BONELESS', input_name: 'CLEANED MEAT' }]);
      return Promise.resolve([]);
    });
    const tx = { $queryRaw: queryRaw, $executeRaw: jest.fn(), purOrder: { findFirst: jest.fn(), create: jest.fn() } };
    const service = new PurchaseOrderService({} as unknown as PrismaService, {} as unknown as RequestContextService, {} as AuditLogService, {} as never);
    jest.spyOn(service as never, 'compute').mockResolvedValue({ sup: { sup_id: 's', sup_company_id: AMAZON } } as never);
    const body = {
      header: { companyId: AMAZON, supplierId: 's' },
      lines: [{ lineNo: 1, itemId: 'i' }, { lineNo: 2, itemId: 'cut' }],
    } as unknown as SavePurchaseOrderDto;
    const e = await service.saveIn(tx as never, body, 'u').catch((x: unknown) => x) as HttpException;
    expect(e.getStatus()).toBe(422);
    expect((e.getResponse() as { errors: unknown[] }).errors).toEqual([
      expect.objectContaining({ field: 'lines.1.itemId', code: 'STOCK_ITEM_NO_STOCK', params: { item: 'BONELESS', input: 'CLEANED MEAT' } }),
    ]);
    expect(tx.purOrder.findFirst).not.toHaveBeenCalled();
  });
});

describe('PO approve — another company\'s supplier (review NIT 7)', () => {
  function setup(supCompany: string | null) {
    const queryRaw = jest.fn((strings: TemplateStringsArray) => {
      const t = strings.join('?');
      if (t.includes('FROM purchase.suppliers')) return Promise.resolve([{ sup_name: 'GOOGLE INDIA PRIVATE LIMITED', sup_company_id: supCompany }]);
      return Promise.resolve([]);
    });
    const cur = { poId: 'p1', poAccYear: '2026-2027', poRefno: 'PO/1', poStatus: 'POSTED', poApprovalStatus: 'AWAITING', poSupplierId: 's', poCompanyId: AMAZON, poBranchId: 'b', poNetAmt: D(100) };
    const tx = { $queryRaw: queryRaw, purOrder: { findFirst: jest.fn().mockResolvedValue(cur), update: jest.fn().mockRejectedValue(new Error('WRITE_REACHED')) } };
    const prisma = { $queryRaw: queryRaw, $transaction: jest.fn((fn: (t: typeof tx) => unknown) => fn(tx)) };
    const service = new PurchaseOrderService(prisma as unknown as PrismaService, { getUserId: () => 'u1' } as unknown as RequestContextService, {} as AuditLogService, { checkDocDate: async () => [], checkPartyDate: () => [], partyDateDays: async () => ({ today: '2026-12-12', calendarToday: '2026-12-12' }), businessToday: async () => '2026-12-12', yearHolding: async () => null } as never);
    return { tx, service };
  }
  it('approve: 422 PUR_SUPPLIER_OTHER_COMPANY before any write', async () => {
    const { tx, service } = setup(HAP);
    const e = await service.approve({ poId: 'p1', accYear: '2026-2027' }).catch((x: unknown) => x) as HttpException;
    expect(e).toBeInstanceOf(HttpException);
    expect(e.getStatus()).toBe(422);
    expect((e.getResponse() as { errors: { code: string }[] }).errors[0].code).toBe('PUR_SUPPLIER_OTHER_COMPANY');
    expect(tx.purOrder.update).not.toHaveBeenCalled();
  });
  it('a reject is not stopped (it closes the PO off); this company\'s supplier is approved', async () => {
    for (const [supCompany, approve] of [[HAP, false], [AMAZON, true], [null, true]] as const) {
      const { service } = setup(supCompany);
      const e = await service.approve({ poId: 'p1', accYear: '2026-2027', approve, reason: 'x' }).catch((x: unknown) => x) as Error;
      expect(e.message).toBe('WRITE_REACHED');
    }
  });
});
