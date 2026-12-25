import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { CouponErrorCode } from './coupon-error-codes';

interface MessageRow {
  code: string;
  lang: string;
  title: string;
  line: string;
  todo: string;
}

describe('Coupon refusals in prisma/seed/Error_Messages.json', () => {
  const { rows: catalogue } = JSON.parse(
    readFileSync(resolve(__dirname, '../../../../../prisma/seed/Error_Messages.json'), 'utf8'),
  ) as { rows: MessageRow[] };
  // The rights codes are built by assertMenuRight from the prefix COUPON.
  const rights = ['VIEW', 'CREATE', 'EDIT', 'DELETE'].map((r) => `COUPON_RIGHT_${r}`);

  it.each([...Object.values(CouponErrorCode), ...rights])('%s has one English wording', (code) => {
    const rows = catalogue.filter((m) => m.code === code && m.lang === 'en');

    expect(rows).toHaveLength(1);
    expect(rows[0].title.trim()).not.toBe('');
    expect(rows[0].line.trim()).not.toBe('');
    expect(rows[0].todo.trim()).not.toBe('');
  });

  it('keeps every code in the COUPON_ family', () => {
    for (const code of Object.values(CouponErrorCode)) expect(code).toMatch(/^COUPON_[A-Z_]+$/);
  });
});
