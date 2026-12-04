import { Prisma } from '@prisma/client';
import { PurchaseGrnService, type SaveGrnDto } from './purchase-grn';

// GRN-12 (user 2026-12-02): an area on the GRN header — checked like the supervisor (live + active, else 422 header.areaId), named on get
const AREA = '019f1d86-9588-7e84-9679-a4c36418abdd';
const unitRow = { iuc_id: 'u', iuc_item_id: 'i', iuc_to_base_factor: new Prisma.Decimal(1), base_iuc_id: 'u', item_default_tax_id: null, item_hsn_code: null, item_name: 'Soap' };

function service(areaRows: unknown[], extra: Record<string, unknown> = {}) {
  const queryRaw = jest.fn((strings: TemplateStringsArray) => {
    const t = strings.join('?');
    if (t.includes('FROM inventory.item_unit_conversion iuc')) return Promise.resolve([unitRow]);
    if (t.includes('FROM sales.area_master')) return Promise.resolve(areaRows);
    if (t.includes('FROM inventory.godown_locations')) return Promise.resolve([{ gdl_name: 'Coimbatore' }]);
    return Promise.resolve([]);
  });
  const prisma = { $queryRaw: queryRaw, ...extra };
  const band = { read: jest.fn().mockResolvedValue(null) };
  return { queryRaw, svc: new PurchaseGrnService(prisma as never, { getUserId: () => 'u1' } as never, {} as never, {} as never, {} as never, band as never, { checkDocDate: async () => [], checkPartyDate: () => [], partyDateDays: async () => ({ today: '2026-12-04', calendarToday: '2026-12-04' }) } as never) };
}
const dto = (areaId?: string): SaveGrnDto => ({
  header: { companyId: 'c', branchId: 'b', accYear: '2026-2027', deviceId: 'd', godownId: 'g', docDate: '2026-12-02', ...(areaId ? { areaId } : {}) },
  lines: [{ lineNo: 1, itemId: 'i', uomId: 'u', challanQty: 1, receivedQty: 1, rate: 10 }],
});
const areaSql = (q: jest.Mock) => q.mock.calls.filter((c) => (c[0] as string[]).join('?').includes('FROM sales.area_master'));

describe('GRN area (GRN-12)', () => {
  it('an unknown / deleted / inactive area: refusals[] PUR_AREA_NOT_FOUND on header.areaId (the save throws the same, 422)', async () => {
    const { svc, queryRaw } = service([{ n: BigInt(0) }]);
    const out = await svc.validate(dto(AREA)) as unknown as { refusals: { code: string; field: string; level: string }[] };
    expect(out.refusals).toEqual(expect.arrayContaining([expect.objectContaining({ code: 'PUR_AREA_NOT_FOUND', field: 'header.areaId', level: 'REFUSE' })]));
    const sql = areaSql(queryRaw)[0][0] as string[];
    expect(sql.join('?')).toContain('NOT arm_is_deleted AND arm_is_active');
  });
  it('a live, active area: no refusal; no area sent: not looked up', async () => {
    const ok = service([{ n: BigInt(1) }]);
    const out = await ok.svc.validate(dto(AREA)) as unknown as { refusals: { code: string }[] };
    expect(out.refusals.map((r) => r.code)).not.toContain('PUR_AREA_NOT_FOUND');
    const none = service([{ n: BigInt(0) }]);
    const out2 = await none.svc.validate(dto()) as unknown as { refusals: { code: string }[] };
    expect(out2.refusals.map((r) => r.code)).not.toContain('PUR_AREA_NOT_FOUND');
    expect(areaSql(none.queryRaw)).toHaveLength(0);
  });
  it('get: header.grnAreaId (the row) and header.areaName', async () => {
    const header = { grnId: 'g1', grnAccYear: '2026-2027', grnRefno: 'GRN/1', grnStatus: 'DRAFT', grnCompanyId: 'c', grnBranchId: 'b', grnSupplierId: null, grnGodownId: 'g',
      grnDocDate: new Date('2026-12-02T00:00:00Z'), grnReceivedBy: [], grnSupervisorId: null, grnCreatedBy: 'u1', grnModifiedBy: null, grnOffbillCharges: new Prisma.Decimal(0), grnAreaId: AREA };
    const extra = { purGrn: { findFirst: jest.fn().mockResolvedValue(header) }, purGrnItem: { findMany: jest.fn().mockResolvedValue([]) }, purItemAlloc: { findMany: jest.fn().mockResolvedValue([]) } };
    const { svc } = service([{ arm_name: 'Thottiyam' }], extra);
    const out = await svc.get('g1', '2026-2027') as unknown as { header: Record<string, unknown> };
    expect([out.header.grnAreaId, out.header.areaName]).toEqual([AREA, 'Thottiyam']);
    const { svc: svc2 } = service([], { ...extra, purGrn: { findFirst: jest.fn().mockResolvedValue({ ...header, grnAreaId: null }) } });
    const out2 = await svc2.get('g1', '2026-2027') as unknown as { header: Record<string, unknown> };
    expect([out2.header.grnAreaId, out2.header.areaName]).toEqual([null, null]);
  });
});
