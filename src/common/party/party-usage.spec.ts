import { Prisma } from '@prisma/client';
import { describeUses, partyUses, PARTY_USE_KINDS, useGroupsOf } from './party-usage';

/** A client whose one $queryRaw answers `rows`; the SQL text and values are kept. */
const clientOf = (rows: { kind: string; n: number }[]) => {
  const calls: { sql: string; values: unknown[] }[] = [];
  const client = {
    // A tagged-template call: rebuild the one statement Prisma would send.
    $queryRaw: jest.fn((strings: TemplateStringsArray, ...values: unknown[]) => {
      const query = Prisma.sql(strings, ...values);
      calls.push({ sql: query.sql, values: query.values });
      return Promise.resolve(rows);
    }),
  };
  return { client: client as typeof client & Parameters<typeof partyUses>[0], calls };
};

describe('party-usage (masters batch 12-01, delete guard)', () => {
  it('a role scope counts its own documents only; LEDGER counts both roles and the ledger', () => {
    expect(useGroupsOf('SUPPLIER', true)).toEqual(['SUPPLIER']);
    expect(useGroupsOf('CUSTOMER', false)).toEqual(['CUSTOMER']);
    expect(useGroupsOf('LEDGER', false)).toEqual(['SUPPLIER', 'CUSTOMER', 'LEDGER']);
    expect(useGroupsOf('LEDGER', true)).toEqual(['SUPPLIER', 'CUSTOMER', 'LEDGER', 'OWNER']);
  });

  it('covers the supplier documents the user named: PO, GRN, bill, return, payment, cheque', () => {
    const supplier = PARTY_USE_KINDS.filter((k) => k.group === 'SUPPLIER').map((k) => k.kind);
    expect(supplier).toEqual(
      expect.arrayContaining(['PURCHASE_ORDER', 'GRN', 'PURCHASE_BILL', 'PURCHASE_RETURN', 'PAYMENT', 'CHEQUE_ISSUED']),
    );
  });

  it('covers the ledger uses the user named: vouchers, the posting map, the owning masters', () => {
    const kinds = PARTY_USE_KINDS.map((k) => k.kind);
    expect(kinds).toEqual(
      expect.arrayContaining(['VOUCHER', 'LEDGER_MAP', 'PURCHASE_AGENT', 'TRANSPORTER', 'EMPLOYEE', 'SALE_AGENT']),
    );
  });

  it('never counts a cancelled document, and no deleted row', () => {
    for (const k of PARTY_USE_KINDS.filter((x) => x.group === 'SUPPLIER' || x.group === 'CUSTOMER')) {
      const sql = k.sql.sql;
      expect(sql).toMatch(/<> 'CANCELLED'/);
      expect(sql).toMatch(/(is_deleted|_deleted) = false/);
    }
  });

  it('asks one query for the scope, the id bound once, and answers the non-zero kinds in order', async () => {
    const { client, calls } = clientOf([
      { kind: 'PURCHASE_BILL', n: 1 },
      { kind: 'PURCHASE_ORDER', n: 12 },
      { kind: 'GRN', n: 0 },
    ]);

    const uses = await partyUses(client, 'led-1', 'SUPPLIER');

    expect(client.$queryRaw).toHaveBeenCalledTimes(1);
    expect(calls[0].values[0]).toBe('led-1');
    expect(calls[0].sql).toContain('purchase.pur_order');
    expect(calls[0].sql).not.toContain('sales.sale_bill');
    expect(uses).toEqual([
      { kind: 'PURCHASE_ORDER', label: 'purchase orders', count: 12 },
      { kind: 'PURCHASE_BILL', label: 'purchase bill', count: 1 },
    ]);
  });

  it('the LEDGER scope asks the sales side, the vouchers and the map too', async () => {
    const { client, calls } = clientOf([]);

    await expect(partyUses(client, 'led-1', 'LEDGER')).resolves.toEqual([]);

    expect(calls[0].sql).toContain('sales.sale_bill');
    expect(calls[0].sql).toContain('accounts.acc_ledger_map');
    expect(calls[0].sql).toContain('avh_reversal_voucher_id');
    expect(calls[0].sql).not.toContain('purchase.pur_agent');
  });

  it('words the uses: "12 purchase orders, 1 purchase bill"', () => {
    expect(
      describeUses([
        { kind: 'PURCHASE_ORDER', label: 'purchase orders', count: 12 },
        { kind: 'PURCHASE_BILL', label: 'purchase bill', count: 1 },
      ]),
    ).toBe('12 purchase orders, 1 purchase bill');
  });
});
