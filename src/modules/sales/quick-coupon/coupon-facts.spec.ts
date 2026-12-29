import { Prisma } from '@prisma/client';
import { templateParams } from '../../whatsapp/wa-doc-facts';
import { WA_COUPON_CODE } from '../../whatsapp/wa.constants';
import { codeCandidates } from '../coupon/coupon-use.rule';
import { COUPON_MESSAGES, MESSAGE_KEYS, fillMessage } from './coupon-message';
import {
  type CouponRow,
  copyCodeOf,
  messageKeyOf,
  messageOf,
  readCoupon,
  sentValuesOf,
} from './coupon-facts';

const row = (over: Partial<CouponRow> = {}): CouponRow => ({
  coupon_id: 'c',
  acc_year: '2026-2027',
  branch_id: null,
  lcb_id: 'b',
  serial_no: 1031,
  code: 'QC1031-4TWM7K',
  status: 'ISSUED',
  valid_from: '2026-12-27',
  valid_upto: '2027-01-11',
  remarks: 'Thanks',
  give_by: 'QUICK',
  amount: new Prisma.Decimal(100),
  min_bill: new Prisma.Decimal(1500),
  cust_id: 'k',
  cust_name: 'LAKSHMI',
  mobile: '9843033445',
  company_name: 'Amazon Retail',
  branch_name: 'Coimbatore Branch',
  ...over,
});
const PARAMS = ['customer_name', 'amount', 'min_bill', 'code', 'last_date', 'used_at'];

describe('what is sent is what the screen shows', () => {
  it.each(
    MESSAGE_KEYS.flatMap((key) =>
      [
        row(),
        row({ branch_name: null, cust_name: '  ' }),
        row({
          cust_name: 'A.\n  LAKSHMI',
          branch_name: 'North  Gate Shop',
          min_bill: new Prisma.Decimal(100000.5),
        }),
      ].map((r) => ({ key, r })),
    ),
  )('$key, customer "$r.cust_name"', ({ key, r }) => {
    const shown = messageOf(r, key);
    for (const lang of ['en', 'ta'] as const) {
      const params = templateParams(PARAMS, sentValuesOf(r, lang));
      const wording = COUPON_MESSAGES[key][lang].replaceAll('{{shop}}', r.company_name);
      expect(fillMessage(wording, params)).toBe(shown[lang]);
    }
  });
});

it('the code of the Copy button finds the same coupon at the bill', () => {
  for (const [code, prefix] of [
    ['QC1031-4TWM7K', 'QC'],
    ['BD1002-7K4X', 'BD'],
    ['WD99999999-ABCD', 'WD'],
  ]) {
    const copied = copyCodeOf({ code });
    expect(copied).toMatch(WA_COUPON_CODE);
    expect(codeCandidates(copied, ['BD', 'PG', 'QC', 'WD', prefix])).toContain(code);
  }
});

it('the wording: the one asked for, else by the reason, else by the kind of coupon', () => {
  expect(messageKeyOf(row({ remarks: 'Birthday' }), 'WEDDING')).toBe('WEDDING');
  expect(messageKeyOf(row({ remarks: 'Birthday' }))).toBe('BIRTHDAY');
  expect(messageKeyOf(row({ remarks: null, give_by: 'WEDDING' }))).toBe('WEDDING');
  expect(messageKeyOf(row())).toBe('GENERAL');
});

it('reads a coupon of the company only', async () => {
  const $queryRaw = jest.fn().mockResolvedValue([]);
  expect(await readCoupon({ $queryRaw } as never, 'company', 'coupon')).toBeNull();
  expect($queryRaw.mock.calls[0].slice(1, 3)).toEqual(['coupon', 'company']);
});
