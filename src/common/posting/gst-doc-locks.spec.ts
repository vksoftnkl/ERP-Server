import { lockGstDocumentRow, readGstDocLocks } from './gst-doc-locks';

const GDR_ID = '019c6f6c-be87-7a11-8905-36092c46ad04';

describe('readGstDocLocks', () => {
  const clientWith = (row: Record<string, unknown>) => {
    const sql: string[] = [];
    const $queryRaw = jest.fn(async (strings: TemplateStringsArray) => {
      sql.push(strings.join('?'));
      return sql.length === 1 ? [{ gdr_id: GDR_ID }] : [row];
    });
    return { client: { $queryRaw } as never, sql, $queryRaw };
  };

  it('locks the register row in a statement of its own, before it reads the papers', async () => {
    const { client, sql } = clientWith({ ewb_live: true });

    await expect(readGstDocLocks(client, GDR_ID, '2026-2027')).resolves.toMatchObject({
      irnLive: false,
      ewbLive: true,
    });

    expect(sql).toHaveLength(2);
    expect(sql[0]).toContain('accounts.acc_voucher_doc_register');
    // FOR UPDATE would hold up every insert that refers to the register row.
    expect(sql[0]).toContain('FOR NO KEY UPDATE');
    expect(sql[1]).toContain('acc_voucher_doc_einvoice');
    expect(sql[1]).toContain('acc_voucher_doc_ewaybill');
  });

  it('asks the database nothing for a document without a register row', async () => {
    const { client, $queryRaw } = clientWith({});

    await expect(readGstDocLocks(client, null)).resolves.toEqual({
      irnLive: false,
      ewbLive: false,
    });
    expect($queryRaw).not.toHaveBeenCalled();
  });
});

describe('lockGstDocumentRow', () => {
  const run = async (row: Record<string, unknown> | null) => {
    const sql: string[] = [];
    const $queryRaw = jest.fn(async (strings: TemplateStringsArray, ...values: unknown[]) => {
      sql.push(
        strings.reduce((out, s, i) => {
          const v = values[i - 1] as { sql?: string } | string;
          return out + (typeof v === 'object' ? v.sql : `[${v}]`) + s;
        }),
      );
      return sql.length === 1 && row ? [{ doc_id: 'DOC', voucher_id: 'VOUCHER', ...row }] : [];
    });
    await lockGstDocumentRow({ $queryRaw } as never, GDR_ID, '2026-2027');
    return sql;
  };

  it.each([
    ['SALES', 'SALE', 'INVOICE', 'sales.sale_bill', 'sb_id = [DOC]'],
    ['SALES', 'SALES_RETURN', 'CREDIT_NOTE', 'sales.sale_return', 'sr_id = [DOC]'],
    ['SALES', 'DELIVERY_CHALLAN', 'DELIVERY_CHALLAN', 'sales.sale_dc', 'sdc_id = [DOC]'],
    ['SALES', 'DELIVERY_CHALLAN', 'CHALLAN', 'sales.sale_dc_return', 'sdr_id = [DOC]'],
    ['ACCOUNTS', 'EXPENSE', 'INVOICE', 'accounts.acc_voucher_header', 'avh_voucher_id = [VOUCHER]'],
  ])('%s %s %s locks the row in %s', async (source, nature, doc_type, table, key) => {
    const [read, lock] = await run({ source, nature, doc_type });
    // The register row is only read: its lock comes after the document's.
    expect(read).not.toMatch(/FOR (NO KEY )?UPDATE/);
    expect(lock).toContain(`FROM ${table}\n`);
    expect(lock).toContain(key);
    expect(lock).toMatch(/FOR UPDATE$/);
  });

  it('locks nothing for a register row it does not know, or none', async () => {
    expect(await run({ source: 'PURCHASE', nature: 'PURCHASE', doc_type: 'INVOICE' })).toHaveLength(
      1,
    );
    expect(await run(null)).toHaveLength(1);
  });
});
