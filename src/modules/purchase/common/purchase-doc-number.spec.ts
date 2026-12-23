import { HttpException, HttpStatus } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { allocateDocNumber, isDocNumberClash, refuseDocNumberClash, type NumberKind } from './purchase-doc.helpers';
import { PUR } from './purchase.errors';
import { PurchaseInvoiceService } from '../invoice/purchase-invoice.service';
import { PurchaseOrderService } from '../order/purchase-order';
import { PurchaseGrnService } from '../grn/purchase-grn';
import { PurchaseReturnService } from '../return/purchase-return';
import { PurchaseShortageService } from '../shortage/purchase-shortage';

// Purchase document numbers (bug 15-12: POST /purchase/invoices/save 500 on ux_pi_refno). A draft numbered on D14 was re-saved
// and posted from D8; the row took D8's device id and kept PUR/2026-2027/D14/02490, so MAX(pi_slno) by D14's id came back one
// short and every next D14 save drew 02490 again. The allocator now also reads the device's refno series, the saves keep the
// device that numbered the row, and a unique clash on a number index is 409 SEQUENCE_NUMBER_TAKEN, never a 500.

const CO = '019c8ea6-19e9-78a8-b15f-749e1cde7292';
const BR = '019c8ea7-b0f5-72d5-96a5-1abfc80cc8ab';
const DEV = '01a14a14-a211-7f53-a5f4-668222f3dc44';
const YR = '2026-2027';

type RawSql = { sql: string; values: unknown[] };
const textOf = (a: unknown) => ((a as RawSql).sql ?? (a as string[]).join('?'));

function fakeTx(next: bigint, devCode = 'D14') {
  const calls: { text: string; values: unknown[] }[] = [];
  const $queryRaw = jest.fn(async (a: unknown, ...rest: unknown[]) => {
    const text = textOf(a);
    calls.push({ text, values: Array.isArray(a) ? rest : (a as RawSql).values });   // a tagged template passes its values as arguments
    if (text.includes('pg_advisory_xact_lock')) return [{ locked: 1 }];
    if (text.includes('GREATEST')) return [{ n: next }];
    throw new Error(`unexpected SQL: ${text}`);
  });
  const deviceMaster = { findFirst: jest.fn(async () => ({ devCode, devIsActive: true, devIsBlocked: false, devBlockReason: null })) };
  return { tx: { $queryRaw, deviceMaster } as never, calls };
}

/** A unique violation as Prisma 6.19 raises it: an ORM write (P2002, meta.target = the index columns, as seen in the
 *  :3011 log 2026-12-16) or a raw write (P2010, meta.code 23505 + Postgres' "Key (...)" detail). */
const p2002 = (target: string[]) =>
  new Prisma.PrismaClientKnownRequestError(`Unique constraint failed on the fields: (${target.map((c) => `\`${c}\``).join(',')})`,
    { code: 'P2002', clientVersion: '6.19.2', meta: { modelName: 'PurInvoice', target } });
const p2010 = (cols: string[]) =>
  new Prisma.PrismaClientKnownRequestError('Raw query failed. Code: `23505`.',
    { code: 'P2010', clientVersion: '6.19.2', meta: { code: '23505', message: `Key (${cols.join(', ')})=(x) already exists.` } });

const PI_REFNO = ['pi_company_id', 'pi_branch_id', 'pi_acc_year', 'pi_refno'];

describe('allocateDocNumber', () => {
  it('locks the device series first, then numbers above both the device rows and the device refno series', async () => {
    const { tx, calls } = fakeTx(2491n);
    const out = await allocateDocNumber(tx, 'PUR', CO, BR, YR, DEV);
    expect(out).toEqual({ slno: 2491n, refno: 'PUR/2026-2027/D14/02491' });
    expect(calls).toHaveLength(2);
    expect(calls[0].text).toContain('pg_advisory_xact_lock');
    expect(calls[0].values).toContain(['PUR', CO, BR, YR, DEV].join('|'));
    const q = calls[1];
    expect(q.text).toContain('GREATEST');
    expect(q.text).toContain('FROM purchase.pur_invoice');
    expect(q.text).toMatch(/MAX\(pi_slno\).*pi_device_id = /s);
    expect(q.text).toMatch(/MAX\(substring\(pi_refno FROM '\[0-9\]\+\$'\)::bigint\).*left\(pi_refno, /s);
    // the device's own rows (its id) AND the rows in its refno series (its code), in one company / branch / year
    expect(q.values).toEqual(expect.arrayContaining([CO, BR, YR, DEV, 'PUR/2026-2027/D14/', 'PUR/2026-2027/D14/'.length]));
  });

  it.each<[NumberKind, string, string]>([
    ['PUR', 'purchase.pur_invoice', 'pi'],
    ['PO', 'purchase.pur_order', 'po'],
    ['GRN', 'purchase.pur_grn', 'grn'],
    ['PRN', 'purchase.pur_return', 'pr'],
    ['SHR', 'purchase.pur_shortage_receipt', 'psr'],
  ])('%s numbers in %s by %s_slno and %s_refno', async (kind, table, p) => {
    const { tx, calls } = fakeTx(7n, 'D56');
    const out = await allocateDocNumber(tx, kind, CO, BR, `${YR} `, DEV);   // bpchar may come padded: the refno is trimmed
    expect(out.refno).toBe(`${kind}/${YR}/D56/00007`);
    expect(calls[1].text).toContain(`FROM ${table}`);
    expect(calls[1].text).toContain(`MAX(${p}_slno)`);
    expect(calls[1].text).toContain(`left(${p}_refno, `);
    expect(calls[1].values).toContain(`${kind}/${YR}/D56/`);
  });
});

describe('isDocNumberClash', () => {
  it.each([
    ['P2002 ux_pi_refno (the 15-12 500)', p2002(PI_REFNO)],
    ['P2002 ux_pi_device_slno', p2002(['pi_company_id', 'pi_branch_id', 'pi_acc_year', 'pi_device_id', 'pi_slno'])],
    ['P2002 ux_po_refno', p2002(['po_company_id', 'po_branch_id', 'po_acc_year', 'po_refno'])],
    ['P2002 ux_grn_device_slno', p2002(['grn_company_id', 'grn_branch_id', 'grn_acc_year', 'grn_device_id', 'grn_slno'])],
    ['P2010 ux_pr_refno (raw write)', p2010(['pr_company_id', 'pr_branch_id', 'pr_acc_year', 'pr_refno'])],
    ['P2010 ux_psr_device_slno (raw write)', p2010(['psr_company_id', 'psr_branch_id', 'psr_acc_year', 'psr_device_id', 'psr_slno'])],
  ])('%s is a number clash', (_label, error) => {
    expect(isDocNumberClash(error)).toBe(true);
  });

  it.each([
    ['another unique index (voucher no)', p2002(['avh_company_id', 'avh_branch_id', 'avh_vchr_type_id', 'avh_acc_year', 'avh_voucher_no'])],
    ['a stock voucher serial', p2010(['svh_company_id', 'svh_branch_id', 'svh_acc_year', 'svh_device_id', 'svh_slno'])],
    ['a foreign key error', new Prisma.PrismaClientKnownRequestError('fk', { code: 'P2003', clientVersion: '6.19.2', meta: { field_name: 'pi_refno' } })],
    ['a plain error', new Error('pi_refno')],
    ['nothing', null],
  ])('%s is not', (_label, error) => {
    expect(isDocNumberClash(error)).toBe(false);
  });
});

describe('refuseDocNumberClash', () => {
  it('answers a number clash with 409 SEQUENCE_NUMBER_TAKEN in the house shape', () => {
    let thrown: unknown;
    try { refuseDocNumberClash(p2002(PI_REFNO)); } catch (e) { thrown = e; }
    expect(thrown).toBeInstanceOf(HttpException);
    const ex = thrown as HttpException;
    expect(ex.getStatus()).toBe(HttpStatus.CONFLICT);
    expect(ex.getResponse()).toMatchObject({ success: false, errors: [{ field: 'request', code: 'SEQUENCE_NUMBER_TAKEN' }] });
    expect(PUR.NUMBER_TAKEN).toBe('SEQUENCE_NUMBER_TAKEN');
  });

  it('passes any other error through untouched', () => {
    const other = p2002(['avh_voucher_no']);
    expect(() => refuseDocNumberClash(other)).toThrow(other);
    const plain = new Error('boom');
    expect(() => refuseDocNumberClash(plain)).toThrow(plain);
  });
});

// The race path through each save: the transaction fails on the number index (two saves drew one number, or the number was made
// somewhere the allocator cannot see). The whole transaction rolled back; the route answers 409, not 500.
describe('purchase saves: a number clash is a 409', () => {
  const ctx = { getUserId: () => 'u1' } as never;
  const failingPrisma = (error: unknown) => ({ $transaction: jest.fn(() => Promise.reject(error)) });
  const header = { companyId: CO, branchId: BR, accYear: YR, deviceId: DEV, docDate: '2026-12-16', post: false };

  const saves: [string, (prisma: unknown) => Promise<unknown>][] = [
    ['Purchase Invoice save', (prisma) => new PurchaseInvoiceService(prisma as never, ctx, {} as never, {} as never, {} as never, {} as never, {} as never, {} as never, {} as never)
      .save({ header, lines: [], charges: [] } as never)],
    ['Purchase Invoice post (its debit note draws a PRN number)', (prisma) =>
      new PurchaseInvoiceService(prisma as never, ctx, {} as never, {} as never, {} as never, {} as never, {} as never, {} as never, {} as never).post('pi', YR)],
    ['Purchase Order save', (prisma) => new PurchaseOrderService(prisma as never, ctx, {} as never, {} as never)
      .save({ header, lines: [] } as never)],
    ['GRN save', (prisma) => new PurchaseGrnService(prisma as never, ctx, {} as never, {} as never, {} as never, {} as never, {} as never)
      .save({ header, lines: [] } as never)],
    ['Purchase Return save', (prisma) => new PurchaseReturnService(prisma as never, ctx, {} as never, {} as never, {} as never, {} as never, {} as never)
      .save({ header, lines: [] } as never)],
    ['Shortage Receipt save', (prisma) => new PurchaseShortageService(prisma as never, ctx, {} as never, {} as never, {} as never)
      .save({ header, lines: [] } as never)],
  ];

  it.each(saves)('%s: ux_*_refno clash → 409 SEQUENCE_NUMBER_TAKEN', async (_label, run) => {
    const prisma = failingPrisma(p2002(PI_REFNO));
    await expect(run(prisma)).rejects.toMatchObject({ status: HttpStatus.CONFLICT, response: { errors: [{ code: 'SEQUENCE_NUMBER_TAKEN' }] } });
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
  });

  it.each(saves)('%s: any other unique clash still surfaces unchanged', async (_label, run) => {
    const other = p2002(['avh_company_id', 'avh_branch_id', 'avh_vchr_type_id', 'avh_acc_year', 'avh_voucher_no']);
    await expect(run(failingPrisma(other))).rejects.toBe(other);
  });
});
