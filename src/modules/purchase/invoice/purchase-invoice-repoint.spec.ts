import { HttpException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { grnTakeable, lockGrnsOfLines, repointGrnsOf, repointPlaceholderGrns } from './purchase-invoice-repoint';
import { grnOpenFigures, PurchaseInvoiceService } from './purchase-invoice.service';

// Pending GRNs plan v3 §4.3 S-D — PH-04 the take-rule, PH-05 the re-point at the bill's post
const PH = '01a2aaaa-0000-7000-8000-000000000001';
const X = '01a2aaaa-0000-7000-8000-000000000002';
const Y = '01a2aaaa-0000-7000-8000-000000000003';
const CO = '01a2aaaa-0000-7000-8000-0000000000c0';
const HAP = '01a2aaaa-0000-7000-8000-0000000000c9';
const sqlText = (a: unknown) => ((a as { sql?: string }).sql ?? (a as string[]).join('?'));

describe('grnTakeable (PH-04)', () => {
  it('own supplier\'s GRN, and the placeholder\'s; never a third supplier\'s', () => {
    expect(grnTakeable(X, X, PH)).toBe(true);
    expect(grnTakeable(PH.toUpperCase(), X, PH)).toBe(true);
    expect(grnTakeable(Y, X, PH)).toBe(false);
    expect(grnTakeable(PH, X, null)).toBe(false);   // no placeholder set: the old rule
  });
});

describe('repointGrnsOf (/validate repointGrns[])', () => {
  const f = (grn: string, refno: string, sup: string) => ({ grn_id: grn, gri_acc_year: '2026-2027', grn_refno: refno, grn_supplier_id: sup });
  it('the placeholder GRNs once each, by number; the bill supplier\'s own are not listed', () => {
    expect(repointGrnsOf([f('g2', 'GRN/2026-2027/D14/00012', PH), f('g1', 'GRN/2026-2027/D14/00011', X), f('g2', 'GRN/2026-2027/D14/00012', PH), f('g3', 'GRN/2026-2027/D14/00010', PH)], PH, X))
      .toEqual([{ grnId: 'g3', accYear: '2026-2027', refno: 'GRN/2026-2027/D14/00010' }, { grnId: 'g2', accYear: '2026-2027', refno: 'GRN/2026-2027/D14/00012' }]);
  });
  it('none set, or a bill of the placeholder itself: nothing to re-point', () => {
    expect(repointGrnsOf([f('g2', 'GRN/1', PH)], null, X)).toEqual([]);
    expect(repointGrnsOf([f('g2', 'GRN/1', PH)], PH, PH)).toEqual([]);
  });
});

describe('repointPlaceholderGrns (PH-05)', () => {
  function tx(o: { supCompany?: string | null; grnRow?: boolean; shadows?: string[] } = {}) {
    const q = jest.fn((a: unknown) => {
      const t = sqlText(a);
      if (t.includes('FROM purchase.suppliers WHERE sup_id')) return Promise.resolve([{ sup_name: 'ZT-PUR Supplier', sup_company_id: o.supCompany ?? null }]);
      if (t.includes('UPDATE purchase.pur_grn')) return Promise.resolve(o.grnRow === false ? [] : [{ grn_company_id: CO, grn_branch_id: 'br', grn_device_id: 'dv' }]);
      if (t.includes('FROM stock.stock_voucher')) return Promise.resolve((o.shadows ?? ['sv1']).map((svh_id) => ({ svh_id })));
      return Promise.resolve([]);
    });
    const e = jest.fn().mockResolvedValue(1);
    return { $queryRaw: q, $executeRaw: e, txnStatusLog: { findFirst: jest.fn().mockResolvedValue(null), create: jest.fn() }, deviceMaster: { findFirst: jest.fn().mockResolvedValue(null) } };
  }
  const args = (t: ReturnType<typeof tx>) => ({ grns: [{ grnId: 'g1', accYear: '2026-2027', refno: 'GRN/2026-2027/D14/00012' }], companyId: CO, deviceId: 'dv',
    placeholder: { id: PH, name: 'ZT SUPPLIER NOT KNOWN' }, supplier: { id: X, name: 'ZT-PUR Supplier' }, billRefno: 'PUR/2026-2027/D14/00031', actor: 'u1', _t: t });

  it('moves the GRN, its voucher party, short rows, band name and stock party columns — each guarded on the placeholder', async () => {
    const t = tx();
    await repointPlaceholderGrns(t as never, args(t));
    const writes = [...t.$queryRaw.mock.calls, ...t.$executeRaw.mock.calls].map((c) => sqlText(c[0]));
    const has = (s: string) => writes.some((w) => w.includes(s));
    expect(has('UPDATE purchase.pur_grn SET grn_supplier_id')).toBe(true);
    expect(has('UPDATE accounts.acc_voucher_header h SET avh_party_id')).toBe(true);
    expect(writes.find((w) => w.includes('UPDATE accounts.acc_voucher_header'))).toMatch(/avh_party_id IS NULL OR h\.avh_party_id = .*NOT EXISTS/s);
    expect(has('UPDATE purchase.pur_shortage SET psh_supplier_id')).toBe(true);
    expect(has('UPDATE public.txn_transport_detail t')).toBe(true);
    expect(writes.find((w) => w.includes('txn_transport_detail'))).toMatch(/ttd_from_gstin = .*ttd_from_addr = .*ttd_from_place = .*ttd_from_stcd = /s);
    expect(has('UPDATE stock.stock_voucher SET svh_supplier_id')).toBe(true);
    expect(has('UPDATE stock.stock_voucher_item SET svi_supplier_id')).toBe(true);
    expect(has('UPDATE stock.stock_ledger SET sml_party_id')).toBe(true);
    // never a lot key, a qty or a value
    for (const w of writes.filter((x) => x.includes('UPDATE'))) {
      expect(w).not.toMatch(/stock\.stock_lot|stock\.stock_balance/);
      expect(w).not.toMatch(/SET[^W]*(_qty|_value|_cost|_lot_id|_key_)\w*\s*=/);
      expect(w).toMatch(/= \?::uuid|=\s*\?::uuid|ttd_from_name = \?/);   // each one guarded on the placeholder (or its name)
    }
    // the trail: SUPPLIER_SET, POSTED → POSTED, the names and the bill
    expect(t.txnStatusLog.create).toHaveBeenCalledWith({ data: expect.objectContaining({
      tslSrcDocType: 'GRN', tslSrcDocId: 'g1', tslEvent: 'SUPPLIER_SET', tslFromStatus: 'POSTED', tslToStatus: 'POSTED',
      tslRemarks: 'ZT SUPPLIER NOT KNOWN → ZT-PUR Supplier by bill PUR/2026-2027/D14/00031' }) });
  });

  it('S3: the supplier already has a live voucher with that doc refno → the label is skipped (no error) and the trail says so', async () => {
    const t = tx();
    const q0 = t.$queryRaw as unknown as jest.Mock;
    const base = q0.getMockImplementation() as (a: unknown) => Promise<unknown>;
    q0.mockImplementation((a: unknown) => {
      const q = sqlText(a);
      if (q.includes('UPDATE accounts.acc_voucher_header h')) return Promise.resolve([]);     // NOT EXISTS failed: nothing labelled
      if (q.includes('SELECT h.avh_doc_refno AS refno')) return Promise.resolve([{ refno: 'GRN/2026-2027/D14/00012' }]);
      return base(a);
    });
    await repointPlaceholderGrns(t as never, args(t));
    expect(t.txnStatusLog.create).toHaveBeenCalledWith({ data: expect.objectContaining({ tslEvent: 'SUPPLIER_SET',
      tslRemarks: 'ZT SUPPLIER NOT KNOWN → ZT-PUR Supplier by bill PUR/2026-2027/D14/00031 (voucher party not set: ZT-PUR Supplier already has voucher GRN/2026-2027/D14/00012)' }) });
  });

  it('N-a: the key taken between the NOT EXISTS and the UPDATE (23505) → rolled back to the savepoint, label skipped with the note', async () => {
    const t = tx();
    const q0 = t.$queryRaw as unknown as jest.Mock;
    const base = q0.getMockImplementation() as (a: unknown) => Promise<unknown>;
    q0.mockImplementation((a: unknown) => {
      const q = sqlText(a);
      if (q.includes('UPDATE accounts.acc_voucher_header h')) return Promise.reject(Object.assign(new Error('dup'), { code: 'P2010', meta: { code: '23505' } }));
      if (q.includes('SELECT h.avh_doc_refno AS refno')) return Promise.resolve([{ refno: 'GRN/2026-2027/D14/00012' }]);
      return base(a);
    });
    await repointPlaceholderGrns(t as never, args(t));
    expect(t.$executeRaw.mock.calls.map((c) => sqlText(c[0]))).toEqual(expect.arrayContaining(['SAVEPOINT ?', 'ROLLBACK TO SAVEPOINT ?']));
    expect(t.txnStatusLog.create).toHaveBeenCalledWith({ data: expect.objectContaining({ tslRemarks: expect.stringContaining('(voucher party not set: ZT-PUR Supplier already has voucher GRN/2026-2027/D14/00012)') }) });
  });

  it('D5: another company\'s bill supplier → 422 PUR_SUPPLIER_OTHER_COMPANY before any write', async () => {
    const t = tx({ supCompany: HAP });
    const e = await repointPlaceholderGrns(t as never, args(t)).catch((x: unknown) => x) as HttpException;
    expect(e.getStatus()).toBe(422);
    expect((e.getResponse() as { errors: { code: string }[] }).errors[0].code).toBe('PUR_SUPPLIER_OTHER_COMPANY');
    expect(t.$queryRaw.mock.calls.some((c) => sqlText(c[0]).includes('UPDATE'))).toBe(false);
    expect(t.$executeRaw).not.toHaveBeenCalled();
  });

  it('the GRN is no longer under the placeholder (another bill took it): 409 PUR_GRN_MISMATCH, nothing else written', async () => {
    const t = tx({ grnRow: false });
    const e = await repointPlaceholderGrns(t as never, args(t)).catch((x: unknown) => x) as HttpException;
    expect(e.getStatus()).toBe(409);
    expect((e.getResponse() as { errors: { code: string }[] }).errors[0].code).toBe('PUR_GRN_MISMATCH');
    expect(t.$executeRaw).not.toHaveBeenCalled();
  });

  it('nothing to re-point: no read, no write', async () => {
    const t = tx();
    await repointPlaceholderGrns(t as never, { ...args(t), grns: [] });
    expect(t.$queryRaw).not.toHaveBeenCalled();
  });

  it('lockGrnsOfLines holds the bill\'s GRN headers FOR UPDATE, in id order', async () => {
    const q = jest.fn().mockResolvedValue([]);
    await lockGrnsOfLines({ $queryRaw: q } as never, ['l1', 'l2', 'l1']);
    expect(sqlText(q.mock.calls[0][0])).toMatch(/ORDER BY g\.grn_id FOR UPDATE OF g/);
    expect(q.mock.calls[0][1]).toEqual(['l1', 'l2']);
    q.mockClear();
    await lockGrnsOfLines({ $queryRaw: q } as never, []);
    expect(q).not.toHaveBeenCalled();
  });
});

describe('PurchaseInvoiceService — the placeholder as the bill\'s supplier (N4)', () => {
  function svc(queryRaw: jest.Mock, tx: Record<string, unknown>) {
    const prisma = { $queryRaw: queryRaw, $transaction: jest.fn((fn: (t: unknown) => unknown) => fn({ $queryRaw: queryRaw, ...tx })) };
    // txn date rule P2-2: a date judge that passes everything (purchase-invoice-dates.spec.ts judges the dates)
    const txnDate = { checkDocDate: jest.fn(async () => []), checkPartyDate: jest.fn(() => []), partyDateDays: jest.fn(async () => ({ today: '2026-12-02', calendarToday: '2026-12-02' })) };
    return new PurchaseInvoiceService(prisma as never, { getUserId: () => 'u1' } as never, {} as never, {} as never, {} as never, {} as never, {} as never, txnDate as never, {} as never);
  }
  const placeholderHit = (a: unknown) => sqlText(a).includes('FROM public.app_setting_value') ? Promise.resolve([{ id: PH }]) : null;

  it('/post of a draft whose supplier is the placeholder: 422 PUR_UNKNOWN_SUPPLIER_NOT_HERE before its lines are read', async () => {
    const q = jest.fn((a: unknown) => placeholderHit(a) ?? Promise.resolve([]));
    const lines = jest.fn();
    const tx = { purInvoice: { findFirst: jest.fn().mockResolvedValue({ piId: 'p1', piRefno: 'PUR/1', piStatus: 'DRAFT', piSupplierId: PH }) }, purInvoiceItem: { findMany: lines } };
    const e = await svc(q, tx).post('p1', '2026-2027').catch((x: unknown) => x) as HttpException;
    expect(e.getStatus()).toBe(422);
    expect((e.getResponse() as { errors: { code: string; field: string }[] }).errors[0]).toMatchObject({ code: 'PUR_UNKNOWN_SUPPLIER_NOT_HERE', field: 'header.supplierId' });
    expect(lines).not.toHaveBeenCalled();
  });

  it('/validate (and save) of a bill for the placeholder: the same 422', async () => {
    const q = jest.fn((a: unknown) => placeholderHit(a) ?? (sqlText(a).includes('FROM purchase.suppliers s')
      ? Promise.resolve([{ sup_id: PH, sup_name: 'ZT SUPPLIER NOT KNOWN', sup_state_code: '33', sup_gst_type: 'UNREGISTERED', sup_gst_no: null, sup_credit_days: 0 }])
      : Promise.resolve([])));
    const dto = { header: { companyId: CO, branchId: 'b', accYear: '2026-2027', deviceId: 'd', godownId: 'g', supplierId: PH, docDate: '2026-12-02',
                            supplierInvNo: 'ZT-1', supplierInvDate: '2026-12-02', invoiceAmountPrinted: 0 },
                  lines: [{ lineNo: 1, itemId: 'i', uomId: 'u', billedQty: 1, rate: 1 }] };
    const e = await svc(q, {}).preview(dto as never).catch((x: unknown) => x) as HttpException;
    expect(e.getStatus()).toBe(422);
    expect((e.getResponse() as { errors: { code: string }[] }).errors[0].code).toBe('PUR_UNKNOWN_SUPPLIER_NOT_HERE');
  });

  it('grn-lines takes the supplier\'s GRNs and the placeholder\'s, and narrows to grnItemIds', async () => {
    const q = jest.fn((a: unknown) => {
      const t = sqlText(a);
      if (t.includes('fn_app_settings_effective')) return Promise.resolve([{ value: PH }]);
      if (t.includes('FROM purchase.suppliers WHERE sup_id')) return Promise.resolve([{ sup_name: 'ZT SUPPLIER NOT KNOWN' }]);
      return Promise.resolve([]);
    });
    const out = await svc(q, {}).grnLines({ companyId: CO, branchId: 'b', supplierId: X, grnItemIds: ['l9'] } as never);
    expect(out).toEqual([]);
    const call = q.mock.calls.find((c) => sqlText(c[0]).includes('SELECT gri.gri_id FROM purchase.pur_grn_item gri'))!;
    expect(sqlText(call[0])).toContain('g.grn_supplier_id = ANY(');
    expect(call.slice(1)).toEqual(expect.arrayContaining([[X, PH], ['l9']]));
  });
});


describe('grnOpenFigures (review N7) — grid 232\'s qty / open_value / short_open_qty', () => {
  const D = (v: number | string) => new Prisma.Decimal(v);
  const base = { gri_received_qty: D(8), gri_damaged_qty: D(1), gri_free_qty: D(2), gri_to_base_factor: D(12), gri_value: D('900.00'),
                 returned_qty: D(1), returned_free: D(1), returned_value: D('100.00'),
                 short_id: 's1', short_qty_base: D(36), short_rcv_base: D(12), short_rcv_value: D('100.00'), short_closed_base: D(6) };
  it('received + damaged + free − returned − returned free + received on a Shortage Receipt (÷ factor); value = provisional − returns + receipts', () => {
    const o = grnOpenFigures(base);
    expect(o.openQty.toString()).toBe('10');          // 8 + 1 + 2 − 1 − 1 + 12/12
    expect(o.openValue.toFixed(2)).toBe('900.00');    // 900 − 100 + 100
    expect(o.shortOpenQty.toString()).toBe('1.5');    // (36 − 12 − 6) / 12
  });
  it('no short row → shortOpenQty 0; a factor 0 reads as 1; 6 places as the grid\'s round(…, 6)', () => {
    const o = grnOpenFigures({ ...base, short_id: null, short_qty_base: null, short_rcv_base: D(1), gri_to_base_factor: D(0) });
    expect(o.shortOpenQty.toString()).toBe('0');
    expect(o.openQty.toString()).toBe('10');
    expect(grnOpenFigures({ ...base, short_rcv_base: D(1), gri_to_base_factor: D(3) }).openQty.toString()).toBe('9.333333');
    expect(grnOpenFigures({ ...base, short_rcv_base: D(40) }).shortOpenQty.toString()).toBe('0');   // never below 0
  });
});
