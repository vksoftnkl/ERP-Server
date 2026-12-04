import { HttpException } from '@nestjs/common';

jest.mock('../common/purchase-doc.helpers', () => ({ ...jest.requireActual('../common/purchase-doc.helpers'), statusLog: jest.fn().mockResolvedValue(undefined) }));
import { statusLog } from '../common/purchase-doc.helpers';
import { PurchaseGrnService } from './purchase-grn';

// PO / GRN batch 2026-12-02, D8 (PN-F05): a DRAFT GRN is deleted (soft); posted / cancelled ones are refused
const grn = (o: Record<string, unknown> = {}) => ({
  grnId: 'g1', grnAccYear: '2026-2027', grnRefno: 'GRN/2026-2027/D14/00700', grnStatus: 'DRAFT', grnCompanyId: 'c1', grnBranchId: 'b1', grnDeviceId: 'd1', ...o,
});

function setup(header: Record<string, unknown> | null) {
  const tx = {
    $executeRaw: jest.fn().mockResolvedValue(1),
    $queryRaw: jest.fn().mockResolvedValue([{ poId: 'p1', accYear: '2026-2027', refno: 'PO/2026-2027/D14/00009' }]),
    purGrn: { findFirst: jest.fn().mockResolvedValue(header), update: jest.fn().mockResolvedValue({}) },
    purGrnItem: { findMany: jest.fn().mockResolvedValue([{ griSrcDocId: 'p1' }, { griSrcDocId: null }]), updateMany: jest.fn().mockResolvedValue({ count: 2 }) },
    purItemAlloc: { updateMany: jest.fn().mockResolvedValue({ count: 2 }) },
  };
  const prisma = { $transaction: jest.fn((fn: (t: typeof tx) => unknown) => fn(tx)) };
  const band = { remove: jest.fn().mockResolvedValue(undefined) };
  const service = new PurchaseGrnService(prisma as never, { getUserId: () => 'u1' } as never, {} as never, {} as never, {} as never, band as never, { checkDocDate: async () => [], checkPartyDate: () => [], partyDateDays: async () => ({ today: '2026-12-04', calendarToday: '2026-12-04' }) } as never);
  return { tx, band, service };
}

describe('GRN draft delete (D8)', () => {
  beforeEach(() => (statusLog as jest.Mock).mockClear());

  it('a draft: header, lines, batch rows, charges, transport and attachments marked deleted; trail DELETED; the POs it held are named', async () => {
    const { tx, band, service } = setup(grn());
    const out = await service.deleteDraft({ grnId: 'g1', accYear: '2026-2027', reason: ' typed twice ' });
    expect(out).toEqual({ grnId: 'g1', grnAccYear: '2026-2027', grnRefno: 'GRN/2026-2027/D14/00700', deleted: true,
                          poRefs: [{ poId: 'p1', accYear: '2026-2027', refno: 'PO/2026-2027/D14/00009' }] });
    expect(tx.purItemAlloc.updateMany).toHaveBeenCalledWith(expect.objectContaining({ where: { piaDocType: 'GRN', piaDocId: 'g1', piaAccYear: '2026-2027', piaIsDeleted: false },
                                                                                       data: expect.objectContaining({ piaIsDeleted: true, piaModifiedBy: 'u1' }) }));
    expect(tx.purGrnItem.updateMany).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ griIsDeleted: true }) }));
    expect(tx.purGrn.update).toHaveBeenCalledWith({ where: { grnId_grnAccYear: { grnId: 'g1', grnAccYear: '2026-2027' } },
                                                    data: expect.objectContaining({ grnIsDeleted: true, grnModifiedBy: 'u1' }) });
    // the row lock, the charges, the attached files (txn_attachment, soft)
    expect(tx.$executeRaw).toHaveBeenCalledTimes(3);
    expect((tx.$executeRaw.mock.calls[1][0] as string[]).join('?')).toContain('UPDATE public.txn_charge_detail SET cd_is_deleted = true');
    const att = tx.$executeRaw.mock.calls[2] as unknown[];
    expect((att[0] as string[]).join('?')).toContain('UPDATE public.txn_attachment SET tat_is_deleted = true');
    expect(att.slice(1)).toEqual(['u1', expect.any(Date), 'GRN', 'g1']);
    expect(band.remove).toHaveBeenCalledWith(tx, { docType: 'GRN', docId: 'g1', accYear: '2026-2027' }, 'u1');
    expect(statusLog).toHaveBeenCalledWith(tx, expect.objectContaining({ event: 'DELETED', from: 'DRAFT', to: 'DRAFT', docId: 'g1', remarks: 'typed twice' }));
  });

  it.each([['POSTED', 'GRN/2026-2027/D14/00700 is POSTED — only a draft is deleted; a posted GRN is cancelled (Cancel).'],
           ['CANCELLED', 'GRN/2026-2027/D14/00700 is CANCELLED — only a draft is deleted.']])('%s: 409 PUR_GRN_DELETE_NOT_DRAFT with the status, nothing written', async (status, message) => {
    const { tx, service } = setup(grn({ grnStatus: status }));
    const e = await service.deleteDraft({ grnId: 'g1', accYear: '2026-2027' }).catch((x: unknown) => x) as HttpException;
    expect(e.getStatus()).toBe(409);
    expect(e.getResponse()).toEqual({ success: false, message, errors: [{ field: 'grnId', code: 'PUR_GRN_DELETE_NOT_DRAFT', message, status }] });
    expect(tx.purGrn.update).not.toHaveBeenCalled();
    expect(tx.purGrnItem.updateMany).not.toHaveBeenCalled();
    expect(statusLog).not.toHaveBeenCalled();
  });

  it('gone (or deleted already): 404 PUR_NOT_FOUND', async () => {
    const { service } = setup(null);
    const e = await service.deleteDraft({ grnId: 'g1', accYear: '2026-2027' }).catch((x: unknown) => x) as HttpException;
    expect(e.getStatus()).toBe(404);
    expect((e.getResponse() as { errors: { code: string }[] }).errors[0].code).toBe('PUR_NOT_FOUND');
  });

  it('no signed-in user: 401 before any read', async () => {
    const { tx } = setup(grn());
    const service = new PurchaseGrnService({ $transaction: jest.fn() } as never, { getUserId: () => null } as never, {} as never, {} as never, {} as never, {} as never, { checkDocDate: async () => [], checkPartyDate: () => [], partyDateDays: async () => ({ today: '2026-12-04', calendarToday: '2026-12-04' }) } as never);
    await expect(service.deleteDraft({ grnId: 'g1', accYear: '2026-2027' })).rejects.toBeInstanceOf(HttpException);
    expect(tx.purGrn.findFirst).not.toHaveBeenCalled();
  });
});
