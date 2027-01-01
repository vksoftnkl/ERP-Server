import { readGstDocLocks } from './gst-doc-locks';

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
