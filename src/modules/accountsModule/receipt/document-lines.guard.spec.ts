import { BadRequestException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PaymentPostingService } from '../payment/payment-posting.service';
import { assertDocumentHasLines, documentMovesMoney } from './document-lines.guard';
import { ReceiptPostingService } from './receipt-posting.service';
import { ACC } from './types/acc-error-codes';

const D = (v: string | number) => new Prisma.Decimal(v);
const ZERO = D(0);

function codeOf(fn: () => unknown): string | undefined {
  try {
    fn();
  } catch (error) {
    expect(error).toBeInstanceOf(BadRequestException);
    const body = (error as BadRequestException).getResponse() as { errors: { code: string; field: string; message: string }[] };
    return body.errors[0]?.code;
  }
  return undefined;
}

describe('assertDocumentHasLines (bug capture P0, ACC_NO_LINES)', () => {
  it('refuses a document none of whose vouchers carries a leg (the 0.00 receipt)', () => {
    expect(documentMovesMoney([{ voucherRefno: 'rct1', totalDebit: ZERO, totalCredit: ZERO }])).toBe(false);
    expect(codeOf(() => assertDocumentHasLines('receipt', 'rct1', [{ voucherRefno: 'rct1', totalDebit: ZERO, totalCredit: ZERO }]))).toBe(
      ACC.NO_LINES,
    );
    expect(codeOf(() => assertDocumentHasLines('payment', null, []))).toBe('ACC_NO_LINES');
  });

  it('lets an all post-dated receipt through: its own voucher is empty, the cheque voucher carries the money', () => {
    const vouchers = [
      { voucherRefno: 'rct00146', totalDebit: ZERO, totalCredit: ZERO },
      { voucherRefno: 'rct00147', totalDebit: D('500.00'), totalCredit: D('500.00') },
    ];
    expect(documentMovesMoney(vouchers)).toBe(true);
    expect(() => assertDocumentHasLines('receipt', 'rct00146', vouchers)).not.toThrow();
  });

  it('names the document and the field the client marks', () => {
    try {
      assertDocumentHasLines('receipt', 'rct00148', [{ voucherRefno: 'rct00148', totalDebit: ZERO, totalCredit: ZERO }]);
      fail('expected a refusal');
    } catch (error) {
      const body = (error as BadRequestException).getResponse() as {
        success: boolean;
        errors: { code: string; field: string; message: string }[];
      };
      expect(body.success).toBe(false);
      expect(body.errors[0]).toMatchObject({ field: 'avhVoucherId', code: 'ACC_NO_LINES' });
      expect(body.errors[0].message).toContain('rct00148');
    }
  });
});

/**
 * postHeaders on a fake transaction: accVoucher.findMany answers the legs; every other table
 * throws PAST_GUARD, so a test sees whether the refusal came BEFORE any header was written.
 */
function fakeTx(legsByVoucher: Record<string, { avDrCr: 'DR' | 'CR'; avAmount: Prisma.Decimal }[]>) {
  const writes: string[] = [];
  const tx = new Proxy(
    {},
    {
      get(_target, table: string) {
        if (table === 'accVoucher') {
          return {
            findMany: async (args: { where: { avVoucherId: string } }) => legsByVoucher[args.where.avVoucherId] ?? [],
          };
        }
        return new Proxy(
          {},
          {
            get(_t, method: string) {
              return () => {
                writes.push(`${table}.${method}`);
                throw new Error('PAST_GUARD');
              };
            },
          },
        );
      },
    },
  );
  return { tx, writes };
}

const voucher = (key: string, id: string, refno: string) => ({ key, voucherId: id, accYear: '2026-2027', voucherRefno: refno });

describe.each([
  ['receipt', ReceiptPostingService],
  ['payment', PaymentPostingService],
] as const)('%s postHeaders — ACC_NO_LINES before any header is posted', (_name, Service) => {
  // postHeaders is private: called off the prototype with a bare `this` (it uses none before the guard).
  const postHeaders = (Service.prototype as unknown as Record<string, (...args: unknown[]) => Promise<void>>).postHeaders;
  const params = (vouchers: ReturnType<typeof voucher>[]) => ({
    header: { avhVoucherRefno: vouchers[0]?.voucherRefno ?? null },
    vouchers,
    plan: { adjustAmountByVoucher: new Map() },
    tenders: [],
    otherLines: [],
    actor: '019e441b-6e48-7918-b246-b857ffb35db1',
  });

  it('refuses a document with no legs in any voucher, and writes nothing', async () => {
    const { tx, writes } = fakeTx({});
    await expect(postHeaders.call({}, tx, params([voucher('MAIN', 'v1', 'x00001')]))).rejects.toMatchObject({
      response: { errors: [expect.objectContaining({ code: 'ACC_NO_LINES' })] },
    });
    expect(writes).toEqual([]);
  });

  it('passes the guard when a post-dated cheque voucher carries the money (header empty by design)', async () => {
    const { tx, writes } = fakeTx({
      v2: [
        { avDrCr: 'DR', avAmount: D('500') },
        { avDrCr: 'CR', avAmount: D('500') },
      ],
    });
    await expect(
      postHeaders.call({}, tx, params([voucher('MAIN', 'v1', 'x00001'), voucher('PDC:1', 'v2', 'x00002')])),
    ).rejects.toThrow('PAST_GUARD');
    expect(writes.length).toBeGreaterThan(0);
  });

  it('still names an unbalanced voucher first-hand (the old check is unchanged)', async () => {
    const { tx } = fakeTx({ v1: [{ avDrCr: 'DR', avAmount: D('10') }] });
    await expect(postHeaders.call({}, tx, params([voucher('MAIN', 'v1', 'x00001')]))).rejects.toBeInstanceOf(BadRequestException);
  });
});
