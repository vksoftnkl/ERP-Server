import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { SalesmanCommSchemeErrorCode } from './salesman-comm-scheme-error-codes';

describe('Salesman Commission Scheme refusals in prisma/seed/Error_Messages.json', () => {
  const { rows } = JSON.parse(
    readFileSync(resolve(__dirname, '../../../../../prisma/seed/Error_Messages.json'), 'utf8'),
  ) as { rows: Record<'code' | 'variant' | 'lang' | 'title' | 'line' | 'todo', string>[] };
  const rights = ['VIEW', 'CREATE', 'EDIT', 'DELETE'].map((r) => `SMC_RIGHT_${r}`);

  it.each([...Object.values(SalesmanCommSchemeErrorCode), ...rights])(
    '%s has one English wording',
    (code) => {
      const found = rows.filter((m) => m.code === code && m.lang === 'en' && !m.variant);

      expect(found).toHaveLength(1);
      expect(found[0].title && found[0].line && found[0].todo).toBeTruthy();
    },
  );
});
