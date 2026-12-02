import { HttpException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { ConfiguredGridSqlService } from 'src/common/configured-grid-sql/configured-grid-sql.service';
import { books232Params, grniAgreement, PurchaseGrnPendingController, PurchaseGrnPendingService, sumGrid232 } from './purchase-grn-pending';

// Pending GRNs plan v3 §4.3 S-G — GET /purchase/grn-pending/books
const resolveRoleLedger = jest.fn();
jest.mock('src/modules/accountsModule/ledgerRole/ledger-map.helper', () => ({ resolveRoleLedger: (...a: unknown[]) => resolveRoleLedger(...a) }));
const D = (v: number | string) => new Prisma.Decimal(v);
const CO = '01A2AAAA-0000-7000-8000-0000000000C0';
const BR = '01a2aaaa-0000-7000-8000-0000000000b0';
const sqlText = (a: unknown) => ((a as { sql?: string }).sql ?? (a as string[]).join('?'));

describe('grniAgreement', () => {
  it('a CR balance equal to the list agrees', () => {
    expect(grniAgreement(D('-63952.60'), D('63952.6'))).toEqual({ booksAmount: '63952.60', booksSide: 'CR', listAmount: '63952.60', difference: '0.00', agrees: true });
  });
  it('the difference is books CR − list', () => {
    expect(grniAgreement(D('-63952.60'), D('66952.60'))).toMatchObject({ difference: '-3000.00', agrees: false });
    expect(grniAgreement(D('120'), D('0'))).toMatchObject({ booksAmount: '120.00', booksSide: 'DR', difference: '-120.00', agrees: false });
    expect(grniAgreement(D(0), D(0))).toMatchObject({ booksAmount: '0.00', booksSide: 'DR', agrees: true });
  });
});

describe('the list = grid 232 itself', () => {
  it('tokens: this branch, every godown, no From, To = asOn, the placeholder (lower case, blank = none)', () => {
    expect(books232Params({ companyId: CO, branchId: BR, asOn: '2026-12-02T10:00:00Z', placeholderId: null })).toEqual({
      icompany_id: CO.toLowerCase(), ibranch_id: BR, igodown_id: '', ifrom_date: '', ito_date: '2026-12-02', iunknown_supplier_id: '' });
  });
  it('sums grid 232\'s rows (GRNs distinct, lines, open value) over its own SQL, through the read-only runner (pg answers strings)', async () => {
    const run = jest.fn().mockResolvedValue([{ grns: '18', lines: '19', value: '63952.60' }]);
    expect(await sumGrid232(run, 'SELECT 1 AS grn_id', ['a'])).toEqual({ grnCount: 18, lineCount: 19, openValue: D('63952.60') });
    expect(run.mock.calls[0][0]).toBe('SELECT count(DISTINCT g232.grn_id)::bigint AS grns, count(*)::bigint AS lines, COALESCE(sum(g232.open_value), 0) AS value FROM (SELECT 1 AS grn_id) AS g232');
    expect(run.mock.calls[0][1]).toEqual(['a']);
  });
  it('binds the stored SQL\'s quoted tokens with the real grid binder (ito_date = asOn)', () => {
    const grids = new ConfiguredGridSqlService({} as never, {} as never);
    const sql = "SELECT 1 FROM x WHERE c::text = 'icompany_id' AND (NULLIF('ito_date', '') IS NULL OR d::text <= 'ito_date') AND (NULLIF('ifrom_date', '') IS NULL OR d::text >= 'ifrom_date')";
    const b = grids.bindGridParams(sql, books232Params({ companyId: CO, branchId: BR, asOn: '2026-12-02', placeholderId: null }));
    // bound in the token order of books232Params: icompany_id $1, ifrom_date $2, ito_date $3 (ibranch_id / igodown_id are not in this SQL)
    expect(b.sql).toBe("SELECT 1 FROM x WHERE c::text = $1 AND (NULLIF($3, '') IS NULL OR d::text <= $3) AND (NULLIF($2, '') IS NULL OR d::text >= $2)");
    expect(b.params).toEqual([CO.toLowerCase(), '', '2026-12-02']);
  });
});

describe('PurchaseGrnPendingService.books', () => {
  it('422 PUR_GRNI_LEDGER_MISSING when nothing maps GRNI (before the grid is read)', async () => {
    resolveRoleLedger.mockResolvedValueOnce(null);
    const grids = { loadCandidates: jest.fn() };
    const e = await new PurchaseGrnPendingService({} as never, grids as never, {} as never).books({ companyId: CO, branchId: BR }).catch((x: unknown) => x) as HttpException;
    expect(grids.loadCandidates).not.toHaveBeenCalled();
    expect(e).toBeInstanceOf(HttpException);
    expect((e.getResponse() as { errors: { code: string }[] }).errors[0].code).toBe('PUR_GRNI_LEDGER_MISSING');
  });
});

describe('PurchaseGrnPendingService.books — today only (review S4)', () => {
  it('asOn other than the server\'s today → 422 PUR_GRNI_BOOKS_TODAY_ONLY (asOn, params.today) before the grid is read', async () => {
    resolveRoleLedger.mockResolvedValueOnce({ ledgerId: 'l', ledgerName: 'Goods Received Not Invoiced' });
    const prisma = { $queryRaw: jest.fn().mockResolvedValue([{ d: '2026-12-02' }]) };
    const grids = { loadCandidates: jest.fn() };
    const e = await new PurchaseGrnPendingService(prisma as never, grids as never, {} as never).books({ companyId: CO, branchId: BR, asOn: '2026-11-30' }).catch((x: unknown) => x) as HttpException;
    expect(e.getStatus()).toBe(422);
    expect((e.getResponse() as { errors: unknown[] }).errors[0]).toMatchObject({ code: 'PUR_GRNI_BOOKS_TODAY_ONLY', field: 'asOn', params: { today: '2026-12-02' } });
    expect(grids.loadCandidates).not.toHaveBeenCalled();
  });
  it('today: grid 232 bound with To = today runs on the read-only pool; the books in a transaction', async () => {
    resolveRoleLedger.mockResolvedValueOnce({ ledgerId: 'l', ledgerName: 'Goods Received Not Invoiced' });
    const q = jest.fn((a: unknown) => Promise.resolve(sqlText(a).includes('current_date') ? [{ d: '2026-12-02' }] : sqlText(a).includes('fn_app_settings_effective') ? [] : [{ signed: D('-100') }]));
    const prisma = { $queryRaw: q, $transaction: jest.fn((fn: (t: unknown) => unknown) => fn({ $queryRaw: q, $executeRaw: jest.fn() })) };
    const grids = new ConfiguredGridSqlService({} as never, {} as never);
    jest.spyOn(grids, 'loadCandidates').mockResolvedValue([{ gridId: BigInt(232), gridSql: "SELECT g.grn_id, 100::numeric AS open_value FROM purchase.pur_grn g WHERE g.grn_doc_date::text <= 'ito_date'" }] as never);
    const pg = { queryReadOnly: jest.fn().mockResolvedValue({ rows: [{ grns: '1', lines: '1', value: '100.00' }] }) };
    const out = await new PurchaseGrnPendingService(prisma as never, grids, pg as never).books({ companyId: CO, branchId: BR, asOn: '2026-12-02' });
    expect(out).toMatchObject({ asOn: '2026-12-02', booksAmount: '100.00', booksSide: 'CR', listAmount: '100.00', agrees: true, grnCount: 1, lineCount: 1 });
    expect(pg.queryReadOnly.mock.calls[0][1]).toContain('2026-12-02');
  });
});

describe('PurchaseGrnPendingController.books — View on menu 310', () => {
  it('no View right → 403 PUR_RIGHT_VIEW before anything is read', async () => {
    const books = jest.fn();
    const prisma = { $queryRaw: jest.fn((a: unknown) => Promise.resolve(sqlText(a).includes('user_menus') ? [] : [])) };
    const c = new PurchaseGrnPendingController({ books } as never, prisma as never, { getUserId: () => '01a2aaaa-0000-7000-8000-0000000000aa' } as never);
    const e = await c.books({ companyId: CO, branchId: BR }).catch((x: unknown) => x) as HttpException;
    expect(e.getStatus()).toBe(403);
    expect((e.getResponse() as { errors: { code: string }[] }).errors[0].code).toBe('PUR_RIGHT_VIEW');
    expect(books).not.toHaveBeenCalled();
  });
});
