import { HttpException } from '@nestjs/common';
import { VoucherPostingService } from './voucher-posting.service';
import { loadPayee } from '../../modules/accountsModule/payment/payment.guards';

// Pending GRNs plan v3 §4.3 S-F — no leg on the placeholder supplier ("SUPPLIER NOT KNOWN"), whoever posts it
const PH = '01a2aaaa-0000-7000-8000-000000000001';
const X = '01a2aaaa-0000-7000-8000-000000000002';
const sqlText = (a: unknown) => ((a as { sql?: string }).sql ?? (a as string[]).join('?'));
const settings = (hit: boolean) => jest.fn((a: unknown) => Promise.resolve(sqlText(a).includes('FROM public.app_setting_value') && hit ? [{ id: PH }] : []));
const header = { companyId: 'c', branchId: 'b', accYear: '2026-2027', voucherTypeId: 1, voucherDate: '2026-12-02', srcModule: 'PURCHASE', srcDocType: 'SHORTAGE_CLOSE',
                 srcDocId: 'd', docLabel: 'Shortage close', docRefno: 'GRN/1/X1', docAmount: 10, userId: 'u', createdBy: 'u' };

describe('VoucherPostingService.postLegs — the placeholder backstop', () => {
  it('a leg on the placeholder ledger → 422 PUR_UNKNOWN_SUPPLIER_NOT_HERE (legs.{i}); nothing is written', async () => {
    const tx = { $queryRaw: settings(true), $executeRaw: jest.fn() };
    const e = await new VoucherPostingService({} as never).postLegs(tx as never, { header, legs: [
      { ledgerId: X, drCr: 'DR', amount: 10 }, { ledgerId: PH.toUpperCase(), drCr: 'CR', amount: 10 },
    ] } as never).catch((x: unknown) => x) as HttpException;
    expect(e.getStatus()).toBe(422);
    expect((e.getResponse() as { errors: { code: string; field: string }[] }).errors).toEqual([expect.objectContaining({ code: 'PUR_UNKNOWN_SUPPLIER_NOT_HERE', field: 'legs.1' })]);
    expect(tx.$executeRaw).not.toHaveBeenCalled();
    expect(tx.$queryRaw.mock.calls.some((c) => sqlText(c[0]).includes('INSERT INTO accounts.acc_voucher_header'))).toBe(false);
  });
  it('no placeholder leg: the post goes on (the next step is the balance check)', async () => {
    const tx = { $queryRaw: settings(false), $executeRaw: jest.fn() };
    const e = await new VoucherPostingService({} as never).postLegs(tx as never, { header, legs: [
      { ledgerId: X, drCr: 'DR', amount: 10 }, { ledgerId: PH, drCr: 'CR', amount: 9 },
    ] } as never).catch((x: unknown) => x) as Error;
    expect(e.message).toMatch(/does not balance/);
  });
});

describe('payments: loadPayee', () => {
  it('the placeholder as the payee → 422 PUR_UNKNOWN_SUPPLIER_NOT_HERE on the caller\'s field, before the ledger is read', async () => {
    const q = settings(true);
    const e = await loadPayee({ $queryRaw: q } as never, 'c', PH, 'avhPartyId').catch((x: unknown) => x) as HttpException;
    expect(e.getStatus()).toBe(422);
    expect((e.getResponse() as { errors: { code: string; field: string }[] }).errors[0]).toMatchObject({ code: 'PUR_UNKNOWN_SUPPLIER_NOT_HERE', field: 'avhPartyId' });
    expect(q).toHaveBeenCalledTimes(1);
  });
});
