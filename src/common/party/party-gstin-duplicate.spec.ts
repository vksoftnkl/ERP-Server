import { ConflictException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  assertGstinFree,
  findGstinHolders,
  gstinCheckNeeded,
  PARTY_GSTIN_IN_USE,
} from './party-gstin-duplicate';

type GstinClient = Parameters<typeof findGstinHolders>[0];
const clientOf = (rows: unknown[]) => {
  const mock = { $queryRaw: jest.fn((_q: Prisma.Sql | TemplateStringsArray, ..._v: unknown[]) => Promise.resolve(rows)) };
  return mock as typeof mock & GstinClient;
};

describe('party-gstin-duplicate (masters batch 12-01, decision 3)', () => {
  it('names a supplier or customer once, not again as its ledger', async () => {
    const client = clientOf([
      { id: 'a', name: 'VK COMPUTERS', kind: 'SUPPLIER', company_id: null },
      { id: 'a', name: 'VK COMPUTERS', kind: 'LEDGER', company_id: null },
      { id: 'b', name: 'Bank Charges', kind: 'LEDGER', company_id: 'c1' },
    ]);

    await expect(findGstinHolders(client, { gstin: ' 33abcde1234f1z5 ', companyId: 'c1' })).resolves.toEqual([
      { id: 'a', name: 'VK COMPUTERS', kind: 'SUPPLIER', companyId: null },
      { id: 'b', name: 'Bank Charges', kind: 'LEDGER', companyId: 'c1' },
    ]);
    // Compared trimmed and upper-cased.
    expect(client.$queryRaw.mock.calls[0]).toContain('33ABCDE1234F1Z5');
  });

  it('asks nothing for a blank GSTIN or a confirmed save', async () => {
    const client = clientOf([{ id: 'a', name: 'X', kind: 'SUPPLIER', company_id: null }]);
    await assertGstinFree(client, { gstin: '  ', companyId: null, field: 'supGstNo' });
    await assertGstinFree(client, { gstin: '33ABCDE1234F1Z5', companyId: null, field: 'supGstNo', confirmed: true });
    expect(client.$queryRaw).not.toHaveBeenCalled();
  });

  it('refuses with 409 PARTY_GSTIN_IN_USE, confirmable, naming the parties', async () => {
    const client = clientOf([
      { id: 'a', name: 'VK COMPUTERS', kind: 'SUPPLIER', company_id: null },
      { id: 'b', name: 'GOOGLE INDIA', kind: 'CUSTOMER', company_id: 'c1' },
    ]);

    const error = await assertGstinFree(client, {
      gstin: '33ABCDE1234F1Z5',
      companyId: 'c1',
      excludeId: 'me',
      field: 'cusGstNo',
    }).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ConflictException);
    const body = (error as ConflictException).getResponse() as { errors: Record<string, unknown>[] };
    expect(body.errors[0]).toMatchObject({
      field: 'cusGstNo',
      code: PARTY_GSTIN_IN_USE,
      confirmable: true,
      holders: [
        { id: 'a', kind: 'SUPPLIER' },
        { id: 'b', kind: 'CUSTOMER' },
      ],
    });
    expect(body.errors[0].message).toContain('supplier "VK COMPUTERS", customer "GOOGLE INDIA"');
    // The party itself is left out by id (its own other role shares the id).
    expect(client.$queryRaw.mock.calls[0]).toContain('me');
  });

  it('asks on a create, and on an update only when the GSTIN or the company changes', () => {
    const stored = { gstin: '33ABCDE1234F1Z5', companyId: 'c1' };
    expect(gstinCheckNeeded(true, { gstin: '33ABCDE1234F1Z5', companyId: null }, null)).toBe(true);
    expect(gstinCheckNeeded(false, { gstin: '33abcde1234f1z5', companyId: 'c1' }, stored)).toBe(false);
    expect(gstinCheckNeeded(false, { gstin: '29ABCDE1234F1Z5', companyId: 'c1' }, stored)).toBe(true);
    expect(gstinCheckNeeded(false, { gstin: '33ABCDE1234F1Z5', companyId: null }, stored)).toBe(true);
    expect(gstinCheckNeeded(false, { gstin: null, companyId: 'c1' }, stored)).toBe(false);
  });
});
