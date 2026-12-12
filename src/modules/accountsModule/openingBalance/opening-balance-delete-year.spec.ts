import { UnprocessableEntityException } from '@nestjs/common';
import { assertYearOpenForDelete, type OpeningWriteClient } from './opening-balance.guards';

/**
 * Owner 12-12 (follow-up to txn date rule P2-2 Q10): an Opening Balance delete gets no date check, but an opening row of a
 * year that is not OPEN still may not be deleted. No ZT company has a CLOSED year to prove it live, hence this spec.
 */
describe('assertYearOpenForDelete (owner 12-12)', () => {
  const clientWith = (year: { fyStatus: string; fyYearName: string } | null) => {
    const findFirst = jest.fn().mockResolvedValue(year);
    return { client: { fiscalYear: { findFirst } } as unknown as OpeningWriteClient, findFirst };
  };

  it('passes in an OPEN year', async () => {
    const { client, findFirst } = clientWith({ fyStatus: 'OPEN', fyYearName: '2026-2027' });
    await expect(assertYearOpenForDelete(client, 'co-1', '2026-2027')).resolves.toBeUndefined();
    expect(findFirst).toHaveBeenCalledWith({
      where: { compId: 'co-1', fyYearName: '2026-2027', isDeleted: false },
      select: { fyStatus: true, fyYearName: true },
    });
  });

  it('passes when the year has no fiscal_years row (as the delete always did)', async () => {
    const { client } = clientWith(null);
    await expect(assertYearOpenForDelete(client, 'co-1', '2026-2027')).resolves.toBeUndefined();
  });

  it.each(['CLOSED', 'LOCKED'])('refuses 422 VCH_YEAR_CLOSED in a %s year', async (status) => {
    const { client } = clientWith({ fyStatus: status, fyYearName: '2025-2026' });
    const err = await assertYearOpenForDelete(client, 'co-1', '2025-2026').then(
      () => null,
      (e: unknown) => e,
    );
    expect(err).toBeInstanceOf(UnprocessableEntityException);
    const body = (err as UnprocessableEntityException).getResponse() as {
      success: boolean;
      errors: Array<{ field: string; code: string; params: Record<string, string> }>;
    };
    expect(body.success).toBe(false);
    expect(body.errors).toEqual([
      expect.objectContaining({ field: 'accYear', code: 'VCH_YEAR_CLOSED', params: { accYear: '2025-2026' } }),
    ]);
  });
});
