import type { Prisma } from '@prisma/client';
import { VoucherPostingService } from './voucher-posting.service';

describe('VoucherPostingService.dropRetired', () => {
  it('marks only a DRAFT voucher deleted: a posted one is never touched', async () => {
    const executeRaw = jest.fn().mockResolvedValue(1);
    const svc = Object.create(VoucherPostingService.prototype) as VoucherPostingService;

    await svc.dropRetired(
      { $executeRaw: executeRaw } as unknown as Prisma.TransactionClient,
      'voucher',
      '2026-2027',
      'me',
    );

    const [sql, ...values] = executeRaw.mock.calls[0] as [TemplateStringsArray, ...unknown[]];
    expect(sql.join('?')).toContain("avh_voucher_status = 'DRAFT'");
    expect(sql.join('?')).toContain('avh_is_deleted = true');
    expect(values).toEqual(['me', 'voucher', '2026-2027']);
  });
});
