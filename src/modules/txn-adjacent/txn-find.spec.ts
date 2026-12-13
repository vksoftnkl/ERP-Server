import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { PrismaService } from '../../database/prisma/prisma.service';
import { RequestContextService } from '../../common/request-context/request-context.service';
import { TxnFindQueryDto } from './dto/txn-find.dto';
import { TxnAdjacentController } from './txn-adjacent.controller';
import { TxnAdjacentService, type TxnFindPayload } from './txn-adjacent.service';

// PO rework C17 — GET /txn/find: the /txn/adjacent registry, an exact number first, else the trailing serial.
const COMPANY_ID = '019c6f6c-be87-7a11-8905-36092c46d001';
const BRANCH_ID = '019c6f6c-be87-7a11-8905-36092c46d002';
const USER_ID = '019c6f6c-be87-7a11-8905-36092c46d004';
const DOC_ID = '019c6f6c-be87-7a11-8905-36092c46d005';
const ACC_YEAR = '2026-2027';
const VIEW_ROW = { um_can_view: true };

const queryOf = (mock: jest.Mock, call: number): Prisma.Sql => {
  const [strings, ...values] = mock.mock.calls[call] as [TemplateStringsArray, ...unknown[]];
  return Prisma.sql(strings, ...values);
};
const squash = (sql: Prisma.Sql) => sql.text.replace(/\s+/g, ' ');
const q = (overrides: Partial<TxnFindQueryDto> = {}): TxnFindQueryDto =>
  ({ docType: 'PURCHASE_ORDER', companyId: COMPANY_ID, branchId: BRANCH_ID, accYear: ACC_YEAR, number: '711', ...overrides }) as TxnFindQueryDto;
const row = (refno: string, extra: Record<string, unknown> = {}) =>
  ({ doc_id: DOC_ID, acc_year: `${ACC_YEAR} `, refno, doc_date: '2026-11-30', status: 'POSTED', ...extra });

async function refusal(promise: Promise<unknown>) {
  try {
    await promise;
  } catch (e) {
    return { error: e, detail: (e as { getResponse(): { errors: { code: string; field: string }[] } }).getResponse().errors[0] };
  }
  throw new Error('expected a refusal');
}

describe('TxnAdjacentService.find (GET /txn/find)', () => {
  let service: TxnAdjacentService;
  let queryRaw: jest.Mock;

  beforeEach(() => {
    queryRaw = jest.fn().mockResolvedValue([]);
    service = new TxnAdjacentService(
      { $queryRaw: queryRaw } as unknown as PrismaService,
      { getUserId: () => USER_ID } as unknown as RequestContextService,
    );
  });

  it('VIEW on the docType\'s menu first, then the exact number (any case) on this company / branch / year, newest first, ≤ 10', async () => {
    queryRaw.mockResolvedValueOnce([VIEW_ROW]).mockResolvedValueOnce([row('PO/2026-2027/D14/00711')]);

    const out = await service.find(q({ number: ' po/2026-2027/d14/00711 ' }));

    expect(queryOf(queryRaw, 0).values).toEqual([USER_ID, 23]);
    const sql = queryOf(queryRaw, 1);
    expect(squash(sql)).toContain('FROM purchase.pur_order h');
    expect(squash(sql)).toContain('AND h.po_is_deleted = false');
    expect(squash(sql)).toContain('AND upper(h.po_refno) = upper($4)');
    expect(squash(sql)).toContain('ORDER BY h.po_doc_date DESC,h.po_created_on DESC,h.po_id DESC LIMIT 10');
    expect(sql.values).toEqual([COMPANY_ID, BRANCH_ID, ACC_YEAR, 'po/2026-2027/d14/00711']);
    expect(queryRaw).toHaveBeenCalledTimes(2);   // an exact hit: no tail search
    expect(out).toEqual({ matches: [{ docId: DOC_ID, accYear: ACC_YEAR, refno: 'PO/2026-2027/D14/00711', docDate: '2026-11-30', status: 'POSTED' }] });
  });

  it('digits with no exact hit: every number whose trailing serial is them, leading zeros ignored', async () => {
    queryRaw
      .mockResolvedValueOnce([VIEW_ROW])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([row('PO/2026-2027/D14/00711'), row('PO/2026-2027/D8/00711', { doc_id: 'x', status: 'CANCELLED' })]);

    const out = await service.find(q({ number: '00711' }));

    const tail = queryOf(queryRaw, 2);
    expect(squash(tail)).toContain("AND ltrim(substring(h.po_refno from '([0-9]+)$'), '0') = ltrim($4, '0')");
    expect(tail.values).toEqual([COMPANY_ID, BRANCH_ID, ACC_YEAR, '00711']);
    expect(out.matches.map((m) => [m.refno, m.status])).toEqual([['PO/2026-2027/D14/00711', 'POSTED'], ['PO/2026-2027/D8/00711', 'CANCELLED']]);
  });

  it('an all-zero number ("0", "000") is looked up exactly only, never by trailing serial → 404; "1" and "0001" still find serial 1', async () => {
    for (const n of ['0', '000']) {
      queryRaw.mockReset().mockResolvedValueOnce([VIEW_ROW]).mockResolvedValueOnce([]);
      const { error, detail } = await refusal(service.find(q({ number: n })));
      expect(error).toBeInstanceOf(NotFoundException);
      expect(detail).toMatchObject({ code: 'TXN_FIND_NOT_FOUND', field: 'number' });
      expect(queryRaw).toHaveBeenCalledTimes(2);
    }
    for (const n of ['1', '0001']) {
      queryRaw.mockReset().mockResolvedValueOnce([VIEW_ROW]).mockResolvedValueOnce([]).mockResolvedValueOnce([row('PO/2026-2027/D14/00001')]);
      const out = await service.find(q({ number: n }));
      expect(queryRaw).toHaveBeenCalledTimes(3);
      expect(out.matches).toHaveLength(1);
    }
  });

  it('nothing matches → 404 TXN_FIND_NOT_FOUND on `number`; text that is not all digits gets no tail search', async () => {
    queryRaw.mockResolvedValueOnce([VIEW_ROW]).mockResolvedValueOnce([]);

    const { error, detail } = await refusal(service.find(q({ number: 'D14/00711' })));

    expect(error).toBeInstanceOf(NotFoundException);
    expect(detail).toMatchObject({ code: 'TXN_FIND_NOT_FOUND', field: 'number' });
    expect(queryRaw).toHaveBeenCalledTimes(2);
  });

  it('no VIEW on the menu → 403 TXN_RIGHT_VIEW, nothing searched', async () => {
    queryRaw.mockResolvedValueOnce([]);

    const { error, detail } = await refusal(service.find(q({ docType: 'GRN' })));

    expect(error).toBeInstanceOf(ForbiddenException);
    expect(detail).toMatchObject({ code: 'TXN_RIGHT_VIEW' });
    expect(queryOf(queryRaw, 0).values).toEqual([USER_ID, 196]);
    expect(queryRaw).toHaveBeenCalledTimes(1);
  });

  it('the registry\'s own rows of a shared table (STOCK_ADJUSTMENT) and a voucher filtered by each type\'s menu', async () => {
    queryRaw.mockResolvedValueOnce([VIEW_ROW]).mockResolvedValueOnce([row('ADJ0007')]);
    await service.find(q({ docType: 'STOCK_ADJUSTMENT', number: 'ADJ0007' }));
    expect(squash(queryOf(queryRaw, 1))).toContain('AND h.svh_voucher_type IN (');

    queryRaw.mockReset().mockResolvedValueOnce([row('JRL/00003')]);
    await service.find(q({ docType: 'VOUCHER', number: 'JRL/00003' }));
    // no fixed menu: no rights read up front; the rows join the caller's VIEW on their type's menu
    expect(squash(queryOf(queryRaw, 0))).toContain('JOIN public.user_menus um ON um.um_menu_id = vt.vchr_menu_id');
    expect(queryOf(queryRaw, 0).values[0]).toBe(USER_ID);
  });

  it('BO-I07: BRANCH_OUTWARD finds on 192 among branch outwards only; STOCK_TRANSFER on 41 among godown transfers only', async () => {
    const branchRow = '(h.svh_to_branch_id IS NOT NULL AND h.svh_to_branch_id <> h.svh_branch_id)';

    queryRaw.mockResolvedValueOnce([VIEW_ROW]).mockResolvedValueOnce([row('TRF/2026-2027/D14/00104')]);
    await service.find(q({ docType: 'BRANCH_OUTWARD', number: 'TRF/2026-2027/D14/00104' }));
    expect(queryOf(queryRaw, 0).values).toEqual([USER_ID, 192]);
    expect(squash(queryOf(queryRaw, 1))).toContain(`AND h.svh_voucher_type IN ($4) AND ${branchRow} AND upper(h.svh_refno)`);

    queryRaw.mockReset().mockResolvedValueOnce([VIEW_ROW]).mockResolvedValueOnce([row('TRF/2026-2027/D14/00102')]);
    await service.find(q({ docType: 'STOCK_TRANSFER', number: 'TRF/2026-2027/D14/00102' }));
    expect(queryOf(queryRaw, 0).values).toEqual([USER_ID, 41]);
    expect(squash(queryOf(queryRaw, 1))).toContain(`AND h.svh_voucher_type IN ($4) AND (NOT ${branchRow}) AND upper(h.svh_refno)`);

    queryRaw.mockReset().mockResolvedValueOnce([VIEW_ROW]).mockResolvedValueOnce([row('TRI/2026-2027/D14/00001')]);
    await service.find(q({ docType: 'STOCK_TRANSFER_RECEIPT', number: 'TRI/2026-2027/D14/00001' }));
    expect(queryOf(queryRaw, 0).values).toEqual([USER_ID, 193]);
  });
});

describe('TxnFindQueryDto', () => {
  const errorsOf = (plain: Record<string, unknown>) =>
    validateSync(plainToInstance(TxnFindQueryDto, plain)).map((e) => e.property);
  const ok = { docType: 'PURCHASE_ORDER', companyId: COMPANY_ID, branchId: BRANCH_ID, accYear: ACC_YEAR, number: '711' };

  it('takes the five keys; a bad docType, a blank or over-long number, a bad year are refused', () => {
    expect(errorsOf(ok)).toEqual([]);
    expect(errorsOf({ ...ok, docType: 'NOPE' })).toEqual(['docType']);
    expect(errorsOf({ ...ok, number: '   ' })).toEqual(['number']);
    expect(errorsOf({ ...ok, number: 'x'.repeat(61) })).toEqual(['number']);
    expect(errorsOf({ ...ok, accYear: '2026' })).toEqual(['accYear']);
  });
});

describe('TxnAdjacentController.find', () => {
  const payload = (refnos: string[]): TxnFindPayload => ({
    matches: refnos.map((refno) => ({ docId: DOC_ID, accYear: ACC_YEAR, refno, docDate: '2026-11-30', status: 'POSTED' })),
  });

  it('one match names it; several say how many', async () => {
    const find = jest.fn().mockResolvedValueOnce(payload(['PO/2026-2027/D14/00711'])).mockResolvedValueOnce(payload(['A', 'B']));
    const controller = new TxnAdjacentController({ find } as unknown as TxnAdjacentService);

    expect(await controller.find(q())).toEqual({ success: true, message: 'PO/2026-2027/D14/00711 found', data: payload(['PO/2026-2027/D14/00711']) });
    expect((await controller.find(q())).message).toBe('2 purchase orders have the number 711');
  });
});
