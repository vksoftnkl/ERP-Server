import type { PrismaService } from '../../database/prisma/prisma.service';
import { MasterLookupService } from './master-lookup.service';
import { selectLoadingSlab } from './utils/loading-charge.utils';

describe('freight and loading charge lookups beside the Sales Bill R3 bands', () => {
  it('the order’s freight lookup answers the old per-bag rows only (A2-19)', async () => {
    const findMany = jest.fn().mockResolvedValue([]);
    const service = Object.create(MasterLookupService.prototype) as MasterLookupService;
    Object.assign(service, {
      prisma: { saleFreightCharge: { findMany } } as unknown as PrismaService,
    });

    await service.getFreightChargesForDistance(46);

    expect(findMany.mock.calls[0][0].where).toMatchObject({
      frRatePerKg: null,
      frFromKm: { lte: 46 },
      frToKm: { gte: 46 },
    });
  });

  it('selectLoadingSlab still ranks company + branch > company > branch > all, first row on a tie', () => {
    const slab = (id: string, ilcCompId: string | null, ilcBranchId: string | null) =>
      ({ id, ilcCompId, ilcBranchId }) as never;
    const all = slab('all', null, null);
    const branch = slab('branch', null, 'br');
    const company = slab('company', 'co', null);
    const both = slab('both', 'co', 'br');

    expect(selectLoadingSlab([all, branch, company, both], 'co', 'br')).toBe(both);
    expect(selectLoadingSlab([all, branch, company], 'co', 'br')).toBe(company);
    expect(selectLoadingSlab([all, branch], 'co', 'br')).toBe(branch);
    expect(selectLoadingSlab([all, slab('all2', null, null)], 'co', 'br')).toBe(all);
    expect(selectLoadingSlab([], 'co', 'br')).toBeNull();
  });
});
