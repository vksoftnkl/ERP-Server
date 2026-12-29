import { HttpException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PurchaseBillReadService, BR_SVC } from '../bill-read.service';
import { BillReadLearnRepository } from '../bill-read.repository';
import { parseBill } from '../bill-read.parser';
import type { ParseBillDto } from '../bill-read.dto';
import type { BrPage, BrWord } from '../bill-read.types';

// OCR Read bill — POST purchase/bill-read/parse: what the service adds from the books (prisma stubbed by the table a query reads)
const assertNotUnknownSupplier = jest.fn();
jest.mock('../../common/purchase-unknown-supplier', () => ({ assertNotUnknownSupplier: (...a: unknown[]) => assertNotUnknownSupplier(...a) }));
const loadPurchaseSettings = jest.fn();
jest.mock('../../common/purchase-settings', () => ({ loadPurchaseSettings: (...a: unknown[]) => loadPurchaseSettings(...a) }));

const CO = '01a2aaaa-0000-7000-8000-0000000000c0', OTHER_CO = '01a2aaaa-0000-7000-8000-0000000000c9', BRANCH = '01a2aaaa-0000-7000-8000-0000000000b0';
const SUP_ID = '01a2aaaa-0000-7000-8000-00000000005a', SUP = '33AAAAA0001A1Z8', US = '33AAAAA9000A1ZR';
const TEA = 'tea-item', BREAD = 'bread-item', CREAM = 'cream-item';
type Cell = [string, number];
function page(rows: [number, Cell[]][]): BrPage {
  const words: BrWord[] = rows.flatMap(([y, cells]) => cells.map(([t, x]) => ({ t, x, y, w: t.length * 5, h: 8, c: 100 })));
  return { source: 'PDF_TEXT', width: 700, height: 800, words, qr: [] };
}
const bill = (gstin = SUP) => page([
  [20, [['DEMO', 30], ['AGENCIES', 60]]],
  [40, [['GSTIN:', 30], [gstin, 70], ['Bill', 420], ['No.', 445], ['DA-77', 470]]],
  [55, [['Date', 420], [':', 445], ['16/12/2026', 455]]],
  [100, [['Code', 30], ['Barcode', 70], ['Description', 160], ['HSN', 300], ['GST%', 360], ['Qty', 415], ['Unit', 445], ['Rate', 500], ['Amount', 570]]],
  [120, [['8901000000017', 70], ['Green', 160], ['Tea', 190], ['090240', 300], ['5', 370], ['6', 418], ['NOS', 445], ['100.00', 495], ['600.00', 565]]],
  [136, [['BB4', 30], ['Brown', 160], ['Bread', 190], ['190590', 300], ['12', 370], ['10', 418], ['PKT', 445], ['40.50', 495], ['405.00', 565]]],
  [152, [['Hair', 160], ['Creme', 185], ['90', 215], ['ml', 230], ['330510', 300], ['18', 370], ['2', 418], ['BOX', 445], ['250.25', 495], ['500.50', 565]]],
  [168, [['Garden', 160], ['Hose', 195], ['391739', 300], ['18', 370], ['1', 418], ['NOS', 445], ['99.00', 495], ['99.00', 565]]],
]);
const dto = (over: Partial<ParseBillDto> = {}): ParseBillDto => ({ companyId: CO, branchId: BRANCH, accYear: '2026-2027', pages: [bill()], ...over } as ParseBillDto);

interface World { suppliers: { sup_id: string; sup_name: string; sup_gst_no: string | null; sup_company_id: string | null }[]; addressGstin?: { id: string; name: string }[]; dup?: boolean; branchOk?: boolean; barcodeItems?: string[]; activeIds?: string[]; offItems?: string[]; charges?: { id: string; name: string }[]; usable?: { id: string; name: string }[] }
function build(world: World, learned: Partial<BillReadLearnRepository> = {}) {
  const seen: { sql: string; values: unknown[] }[] = [];
  const D = (v: number) => new Prisma.Decimal(v);
  const $queryRaw = jest.fn(async (strings: TemplateStringsArray, ...values: unknown[]) => {
    const sql = strings.join('?');
    seen.push({ sql, values });
    if (sql.includes('FROM public.branch_master b JOIN public.companys')) return world.branchOk === false ? [] : [{ gstin: US }];
    if (sql.includes('FROM purchase.suppliers WHERE sup_id = ANY')) return (world.activeIds ?? (values[0] as string[])).map((id) => ({ id }));
    if (sql.includes('FROM purchase.suppliers WHERE sup_id')) return world.suppliers.filter((s) => s.sup_id === values[0]);
    if (sql.includes("'SUPPLIER' AS kind")) return world.suppliers.filter((s) => s.sup_gst_no === values[0] && (!s.sup_company_id || s.sup_company_id === values[values.length - 1])).map((s) => ({ id: s.sup_id, name: s.sup_name, kind: 'SUPPLIER', company_id: s.sup_company_id }));
    if (sql.includes('FROM accounts.acc_ship_addrs')) return world.addressGstin ?? [];
    if (sql.includes('FROM purchase.suppliers s') && sql.includes('NOT EXISTS')) return world.suppliers.filter((s) => !s.sup_company_id || s.sup_company_id === values[0]).map((s) => ({ id: s.sup_id, name: s.sup_name }));
    if (sql.includes('upper(trim(pi.pi_supplier_inv_no))')) return world.dup ? [{ pi_id: 'pi-1', pi_acc_year: '2026-2027', pi_refno: 'PI/0042', br: 'Main' }] : [];
    if (sql.includes('im.item_default_barcode) AS code')) return (world.barcodeItems ?? [TEA]).map((item_id) => ({ code: '8901000000017', item_id }));
    if (sql.includes('psi.psi_supplier_item_code)) AS code')) return [{ code: 'BB4', item_id: BREAD }];
    if (sql.includes('WITH sold AS')) return [
      { item_id: CREAM, item_name: 'Hair Cream 90 ml', hsn: '330510', pct: D(18), mrp: D(300) },
      { item_id: 'x1', item_name: 'Hair Cream 180 ml', hsn: '330510', pct: D(18), mrp: D(550) },
      { item_id: TEA, item_name: 'Green Tea 500 g', hsn: '090240', pct: D(5), mrp: null }];
    if (sql.includes('im.item_purchase_uom_id AS purchase_uom_id')) return [
      { item_id: TEA, item_name: 'Green Tea 500 g', hsn: '0902', tax_id: 'tax-5', tax_pct: D(5), purchase_uom_id: 'tea-nos' },
      { item_id: BREAD, item_name: 'Brown Bread 400 g', hsn: '210690', tax_id: 'tax-5', tax_pct: D(5), purchase_uom_id: null },
      { item_id: CREAM, item_name: 'Hair Cream 90 ml', hsn: '330510', tax_id: 'tax-18', tax_pct: D(18), purchase_uom_id: 'cream-pcs' }].filter((r) => (values[0] as string[]).includes(r.item_id) && !(sql.includes('im.item_is_active') && world.offItems?.includes(r.item_id)));
    if (sql.includes('FROM inventory.item_unit_conversion iuc')) return [
      { iuc_id: 'tea-nos', item_id: TEA, unit_name: 'Numbers', unit_alias: 'Nos', unit_code: 'NOS', unit_uqc: 'NOS', is_base: true, is_default: true },
      { iuc_id: 'bread-pcs', item_id: BREAD, unit_name: 'Pieces', unit_alias: 'Pcs', unit_code: 'PCS', unit_uqc: 'PCS', is_base: true, is_default: false },
      { iuc_id: 'bread-pkt', item_id: BREAD, unit_name: 'Packet', unit_alias: 'Pkt', unit_code: 'PAC', unit_uqc: 'PAC', is_base: false, is_default: false },
      { iuc_id: 'cream-pcs', item_id: CREAM, unit_name: 'Pieces', unit_alias: 'Pcs', unit_code: 'PCS', unit_uqc: 'PCS', is_base: true, is_default: true }];
    if (sql.includes('psi_buy_uom_id AS uom')) return [];
    if (sql.includes('FROM public.charge_master c') && sql.includes('c.chg_id = ANY')) return (world.usable ?? []).filter((c) => (values[0] as string[]).includes(c.id.toLowerCase()));
    if (sql.includes('FROM public.charge_master c')) return world.charges ?? [];
    if (sql.includes('FROM inventory.tax_rate_master')) return [{ tax_id: 'tax-5', pct: D(5) }, { tax_id: 'tax-12', pct: D(12) }, { tax_id: 'tax-18', pct: D(18) }];
    throw new Error(`unexpected query: ${sql.slice(0, 120)}`);
  });
  // the books of Read bill are empty unless a test says otherwise (the repository's own SQL is in bill-read.repository.spec.ts)
  const repo = Object.assign(new BillReadLearnRepository({ $queryRaw: jest.fn(async () => []) } as never), learned);
  const grnLines = jest.fn(async () => [{ grnId: 'g1', isUnknownSupplier: false }, { grnId: 'g1', isUnknownSupplier: false }, { grnId: 'g2', isUnknownSupplier: false }, { grnId: 'g9', isUnknownSupplier: true }]);
  const service = new PurchaseBillReadService({ $queryRaw } as never, repo, { grnLines } as never);
  return { service, seen, grnLines, $queryRaw };
}
const ours = { sup_id: SUP_ID, sup_name: 'Demo Agencies', sup_gst_no: SUP, sup_company_id: null };
const code = async (p: Promise<unknown>) => { try { await p; return 'no refusal'; } catch (e) { const r = (e as HttpException).getResponse() as { errors?: { code: string; field?: string }[] }; return r.errors?.[0]; } };

beforeEach(() => { assertNotUnknownSupplier.mockReset(); loadPurchaseSettings.mockReset().mockResolvedValue({ duplicateBillMode: 'REFUSE' }); });

describe('supplier', () => {
  it('is found by the GSTIN the bill prints', async () => {
    const { service, grnLines } = build({ suppliers: [ours] });
    const r = await service.parse(dto());
    expect(r.supplier).toEqual({ id: SUP_ID, name: 'Demo Agencies', how: 'GSTIN', gstinRead: SUP, nameRead: 'DEMO AGENCIES' });
    expect(r.duplicate).toBeNull();
    expect(r.waitingGrns).toBe(2);                                                  // GRNs, not lines; the "supplier not known" GRN is not this supplier's
    expect(grnLines).toHaveBeenCalledWith({ companyId: CO, branchId: BRANCH, supplierId: SUP_ID });
    expect(r.layoutUsed).toBe('GENERAL');
    expect(r.detectedLayout).not.toBeNull();
  });
  it('is also found by the GSTIN of one of its bill-from addresses', async () => {
    const { service } = build({ suppliers: [{ ...ours, sup_gst_no: null }], addressGstin: [{ id: SUP_ID, name: 'Demo Agencies' }] });
    expect((await service.parse(dto())).supplier).toMatchObject({ id: SUP_ID, how: 'GSTIN' });
  });
  it('none has the GSTIN: no supplier, said, and nothing of the books is read for one', async () => {
    const { service, grnLines } = build({ suppliers: [] });
    const r = await service.parse(dto());
    expect(r.supplier).toEqual({ id: null, name: null, how: 'NONE', gstinRead: SUP, nameRead: 'DEMO AGENCIES' });
    expect(r.checks.find((c) => c.code === BR_SVC.SUPPLIER_NOT_FOUND)?.message).toBe(`DEMO AGENCIES: no supplier has GSTIN ${SUP}. Pick the supplier, or add this GSTIN to its master.`);
    expect([r.duplicate, r.waitingGrns]).toEqual([null, 0]);
    expect(grnLines).not.toHaveBeenCalled();
    expect(r.lines.map((l) => l.match.how)).toEqual(['BARCODE', 'NONE', 'NONE', 'NONE']);       // only our own barcode still matches
  });
  it('two suppliers have it: none is picked', async () => {
    const { service } = build({ suppliers: [ours, { ...ours, sup_id: 'other', sup_name: 'Demo Agencies (Old)' }] });
    const r = await service.parse(dto());
    expect(r.supplier.how).toBe('NONE');
    expect(r.checks.find((c) => c.code === BR_SVC.SUPPLIER_AMBIGUOUS)?.message).toMatch(/2 suppliers \(Demo Agencies, Demo Agencies \(Old\)\)/);
  });
  it('a switched-off copy with the same GSTIN does not make the right one doubtful; two that are on still do', async () => {
    const off = { ...ours, sup_id: 'other', sup_name: 'Demo Agencies (Old)' };
    const r = await build({ suppliers: [ours, off], activeIds: [SUP_ID] }).service.parse(dto());
    expect(r.supplier).toMatchObject({ id: SUP_ID, how: 'GSTIN' });
    expect(r.checks.map((c) => c.code)).not.toContain(BR_SVC.SUPPLIER_AMBIGUOUS);
    expect((await build({ suppliers: [ours, off], activeIds: [] }).service.parse(dto())).supplier.how).toBe('NONE');
    // the one picked by hand is one of its holders even when it is the switched-off one
    const given = await build({ suppliers: [ours, off], activeIds: [SUP_ID] }).service.parse(dto({ supplierId: 'other' }));
    expect(given.checks.map((c) => c.code)).not.toContain(BR_SVC.SUPPLIER_GSTIN_DIFFERS);
  });
  it('a supplier of another company is never found by GSTIN', async () => {
    const { service, seen } = build({ suppliers: [{ ...ours, sup_company_id: OTHER_CO }] });
    const r = await service.parse(dto());
    expect(r.supplier).toMatchObject({ id: null, how: 'NONE' });
    expect(JSON.stringify(r)).not.toContain('Demo Agencies"');
    expect(seen.find((q) => q.sql.includes("'SUPPLIER' AS kind"))?.values).toContain(CO);
  });
  it('a GSTIN with a wrong check digit is not looked up: the name on the bill finds the supplier, for a look', async () => {
    const { service, seen } = build({ suppliers: [{ ...ours, sup_gst_no: '33AAAAA0001A1Z9' }] });
    const r = await service.parse(dto({ pages: [bill('33AAAAA0001A1Z9')] }));
    expect(r.supplier).toEqual({ id: SUP_ID, name: 'Demo Agencies', how: 'NAME', gstinRead: '33AAAAA0001A1Z9', nameRead: 'DEMO AGENCIES' });
    expect(seen.some((q) => q.sql.includes("'SUPPLIER' AS kind"))).toBe(false);
    expect(r.checks.find((c) => c.code === BR_SVC.SUPPLIER_BY_NAME)).toMatchObject({ level: 'LOOK', cells: ['gstin'],
      message: 'Demo Agencies is taken by the name on the bill (DEMO AGENCIES): its GSTIN could not be read. Check the supplier.' });
  });
  it('a GSTIN no supplier has, the name of one of ours: that one, for a look, and the GSTIN is to be added to it', async () => {
    const { service } = build({ suppliers: [{ ...ours, sup_gst_no: '33AAAAA0002A1Z6' }] });
    const r = await service.parse(dto());
    expect(r.supplier).toMatchObject({ id: SUP_ID, how: 'NAME', gstinRead: SUP });
    expect(r.checks.map((c) => c.code)).not.toContain(BR_SVC.SUPPLIER_NOT_FOUND);
    expect(r.checks.find((c) => c.code === BR_SVC.SUPPLIER_BY_NAME)?.message).toBe(`Demo Agencies is taken by the name on the bill (DEMO AGENCIES): no supplier has its GSTIN ${SUP}. Check the supplier, and add this GSTIN to its master.`);
  });
  it('a name that fits two suppliers picks none; a name that fits none is said with the name', async () => {
    const two = build({ suppliers: [{ ...ours, sup_gst_no: null }, { ...ours, sup_id: 'other', sup_name: 'Demo Agencies Pvt Ltd', sup_gst_no: null }] });
    const r2 = await two.service.parse(dto({ pages: [bill('33AAAAA0001A1Z9')] }));
    expect(r2.supplier.how).toBe('NONE');
    expect(r2.checks.find((c) => c.code === BR_SVC.SUPPLIER_AMBIGUOUS)?.message).toMatch(/^The name on the bill \(DEMO AGENCIES\) fits 2 suppliers/);
    const none = build({ suppliers: [{ ...ours, sup_name: 'Royal Traders', sup_gst_no: null }] });
    const r0 = await none.service.parse(dto({ pages: [bill('33AAAAA0001A1Z9')] }));
    expect(r0.supplier).toMatchObject({ id: null, how: 'NONE', nameRead: 'DEMO AGENCIES' });
    expect(r0.checks.find((c) => c.code === BR_SVC.SUPPLIER_NOT_FOUND)?.message).toBe('The bill is from DEMO AGENCIES, which is not one of our suppliers (its GSTIN could not be read). Pick the supplier, or add it in the Supplier master.');
  });
  it('the one given is used as given; a different GSTIN on the bill is said', async () => {
    const { service } = build({ suppliers: [{ ...ours, sup_gst_no: '33AAAAA0002A1Z6' }] });
    const r = await service.parse(dto({ supplierId: SUP_ID }));
    expect(r.supplier).toMatchObject({ id: SUP_ID, how: 'GIVEN', gstinRead: SUP });
    expect(r.checks.map((c) => c.code)).toContain(BR_SVC.SUPPLIER_GSTIN_DIFFERS);
    expect(assertNotUnknownSupplier).toHaveBeenCalledWith(expect.anything(), [{ id: SUP_ID, field: 'supplierId' }]);
  });
  it('refuses a given supplier that is not there, or is another company\'s; and a branch that is not the company\'s', async () => {
    expect(await code(build({ suppliers: [] }).service.parse(dto({ supplierId: SUP_ID })))).toMatchObject({ code: 'PUR_SUPPLIER_NOT_FOUND' });
    expect(await code(build({ suppliers: [{ ...ours, sup_company_id: OTHER_CO }] }).service.parse(dto({ supplierId: SUP_ID })))).toMatchObject({ code: 'PUR_SUPPLIER_OTHER_COMPANY', field: 'supplierId' });
    expect(await code(build({ suppliers: [ours], branchOk: false }).service.parse(dto()))).toMatchObject({ code: 'PUR_NOT_FOUND', field: 'branchId' });
  });
});

describe('duplicate bill', () => {
  it('the same supplier bill no this year: the bill it is entered as, an ERROR (REFUSE) or a LOOK (WARN)', async () => {
    const a = build({ suppliers: [ours], dup: true });
    const r = await a.service.parse(dto());
    expect(r.duplicate).toEqual({ piId: 'pi-1', accYear: '2026-2027', refno: 'PI/0042' });
    expect(r.checks.find((c) => c.code === BR_SVC.DUPLICATE_BILL)).toMatchObject({ level: 'ERROR', cells: ['billNo'], message: 'Supplier invoice DA-77 is already entered as PI/0042 (Main).' });
    expect(a.seen.find((q) => q.sql.includes('pi_supplier_inv_no'))?.values).toEqual([CO, SUP_ID, 'DA-77', '2026-2027']);
    loadPurchaseSettings.mockResolvedValue({ duplicateBillMode: 'WARN' });
    expect((await build({ suppliers: [ours], dup: true }).service.parse(dto())).checks.find((c) => c.code === BR_SVC.DUPLICATE_BILL)?.level).toBe('LOOK');
  });
});

describe('items, tax, unit', () => {
  it('first hit wins: barcode, the supplier\'s code, a similar name (for a look), else none', async () => {
    const { service } = build({ suppliers: [ours] });
    const r = await service.parse(dto());
    expect(r.lines.map((l) => [l.match.how, l.match.itemId, l.match.itemName, l.cells.name.state])).toEqual([
      ['BARCODE', TEA, 'Green Tea 500 g', 'OK'], ['CODE', BREAD, 'Brown Bread 400 g', 'OK'], ['SIMILAR', CREAM, 'Hair Cream 90 ml', 'LOOK'], ['NONE', null, null, 'LOOK']]);
    expect(r.lines[2].match.candidates.map((c) => c.itemId)).toEqual([CREAM, 'x1']);
    expect(r.lines[3].cells.name.value).toBe('Garden Hose');                         // the printed name stays; no item is made
    expect(r.lines[3].match).toEqual({ itemId: null, itemName: null, uomId: null, taxId: null, how: 'NONE', candidates: [] });
  });
  it('tax is the printed GST %; a rate other than the item\'s own is for a look', async () => {
    const r = await build({ suppliers: [ours] }).service.parse(dto());
    expect(r.lines.map((l) => l.match.taxId)).toEqual(['tax-5', 'tax-12', 'tax-18', null]);
    expect(r.lines[1].cells.gst.state).toBe('LOOK');
    expect(r.checks.find((c) => c.code === BR_SVC.GST_DIFFERS)).toMatchObject({ lineNo: 2, cells: ['gst'], message: 'Line 2: the bill says GST 12 %, Brown Bread 400 g is kept at 5 %.' });
  });
  it('unit is the item\'s unit with the printed name; another unit is offered and said', async () => {
    const r = await build({ suppliers: [ours] }).service.parse(dto());
    expect(r.lines.map((l) => l.match.uomId)).toEqual(['tea-nos', 'bread-pkt', 'cream-pcs', null]);
    expect(r.lines[2].cells.unit.state).toBe('LOOK');
    expect(r.checks.find((c) => c.code === BR_SVC.UNIT_NOT_ITEMS)).toMatchObject({ lineNo: 3, message: 'Line 3: BOX is not a unit of Hair Cream 90 ml; Pieces is offered.' });
  });
  it('HSN: ours as the start of the printed one agrees; another is said', async () => {
    const r = await build({ suppliers: [ours] }).service.parse(dto());
    expect(r.checks.filter((c) => c.code === BR_SVC.HSN_DIFFERS).map((c) => [c.lineNo, c.message])).toEqual([[2, 'Line 2: the bill says HSN 190590, Brown Bread 400 g is kept under 210690.']]);
    expect([r.lines[0].cells.hsn.state, r.lines[1].cells.hsn.state]).toEqual(['OK', 'LOOK']);
  });
  it('a barcode on two of our items picks neither', async () => {
    const r = await build({ suppliers: [ours], barcodeItems: [TEA, BREAD] }).service.parse(dto());
    expect(r.checks.find((c) => c.code === BR_SVC.ITEM_AMBIGUOUS)).toMatchObject({ lineNo: 1 });
    expect(r.lines[0].match.how).not.toBe('BARCODE');
  });
  it('a learned name comes before a similar one, with its unit', async () => {
    const learnedNames = jest.fn(async () => [{ nameNorm: 'HAIR CREME 90 ML', itemId: CREAM, uomId: 'cream-pcs' }]);
    const { service } = build({ suppliers: [ours] }, { learnedNames });
    const r = await service.parse(dto());
    expect(r.lines[2].match).toMatchObject({ how: 'LEARNED', itemId: CREAM, uomId: 'cream-pcs', candidates: [] });
    expect(r.lines[2].cells.name.state).toBe('OK');
    expect(learnedNames).toHaveBeenCalledWith(CO, SUP_ID, expect.arrayContaining(['HAIR CREME 90 ML', 'GARDEN HOSE']));
  });
  it('a learned name read from a picture stays for a look (a dropped pack size would land on another size\'s item)', async () => {
    const learnedNames = jest.fn(async () => [{ nameNorm: 'HAIR CREME 90 ML', itemId: CREAM, uomId: 'cream-pcs' }]);
    const scan = bill(); scan.source = 'OCR'; scan.words.forEach((w) => { w.c = 96; });
    const r = await build({ suppliers: [ours] }, { learnedNames }).service.parse(dto({ pages: [scan] }));
    expect(r.lines.map((l) => [l.match.how, l.cells.name.state])).toEqual([['BARCODE', 'OK'], ['CODE', 'OK'], ['LEARNED', 'LOOK'], ['NONE', 'LOOK']]);
  });
  it('a learned name never fills an item that is switched off', async () => {
    const learnedNames = jest.fn(async () => [{ nameNorm: 'HAIR CREME 90 ML', itemId: CREAM, uomId: 'cream-pcs' }]);
    const r = await build({ suppliers: [ours], offItems: [CREAM] }, { learnedNames }).service.parse(dto());
    expect(r.lines[2].match).toMatchObject({ how: 'NONE', itemId: null, itemName: null });
    expect(r.lines[2].cells.name.state).toBe('LOOK');
  });
  it('a supplier code read from a picture is for a look when the printed name speaks against the item; a PDF is as it was', async () => {
    const as = (source: 'OCR' | 'PDF_TEXT', words: Record<string, string>) => { const p = bill(); p.source = source; p.words.forEach((w) => { w.c = 96; w.t = words[w.t] ?? w.t; }); return p; };
    const line2 = async (p: BrPage) => { const l = (await build({ suppliers: [ours] }).service.parse(dto({ pages: [p] }))).lines[1]; return [l.match.how, l.match.itemId, l.cells.name.state]; };
    expect(await line2(as('OCR', {}))).toEqual(['CODE', BREAD, 'OK']);                                              // Brown Bread
    expect(await line2(as('OCR', { Brown: 'Floor', Bread: 'Wiper' }))).toEqual(['CODE', BREAD, 'LOOK']);
    expect(await line2(as('OCR', { Bread: 'Bread 800 g' }))).toEqual(['CODE', BREAD, 'LOOK']);                        // the 400 g pack's code
    expect(await line2(as('PDF_TEXT', { Brown: 'Floor', Bread: 'Wiper' }))).toEqual(['CODE', BREAD, 'OK']);
  });
  it('the items the supplier sold us: this year and the last only, those bought last first', async () => {
    const { service, seen } = build({ suppliers: [ours] });
    await service.parse(dto());
    const q = seen.find((s) => s.sql.includes('WITH sold AS'))!;
    expect(q.sql).toMatch(/pi\.pi_acc_year = ANY\(\?::bpchar\[\]\) AND pii\.pii_acc_year = ANY/);
    expect(q.values[0]).toEqual(['2026-2027', '2025-2026']);
    expect(q.sql).toMatch(/ORDER BY max\(s\.last_on\) DESC NULLS LAST, im\.item_id\s+LIMIT 5000/);
  });
  it('every item, supplier-item and bill query is bound to the company', async () => {
    const { service, seen } = build({ suppliers: [ours] });
    await service.parse(dto());
    const bound = seen.filter((q) => /item_master|pur_supplier_item|pur_invoice|suppliers s/.test(q.sql));
    expect(bound.length).toBeGreaterThanOrEqual(6);
    for (const q of bound) expect([q.sql.slice(0, 60), q.values.includes(CO)]).toEqual([q.sql.slice(0, 60), true]);
  });
});

const withCharges = () => page([
    [20, [['DEMO', 30], ['AGENCIES', 60]]],
    [40, [['GSTIN:', 30], [SUP, 70], ['Bill', 420], ['No.', 445], ['DA-77', 470]]],
    [55, [['Date', 420], [':', 445], ['16/12/2026', 455]]],
    [100, [['Code', 30], ['Barcode', 70], ['Description', 160], ['HSN', 300], ['GST%', 360], ['Qty', 415], ['Unit', 445], ['Rate', 500], ['Amount', 570]]],
    [120, [['8901000000017', 70], ['Green', 160], ['Tea', 190], ['090240', 300], ['5', 370], ['6', 418], ['NOS', 445], ['100.00', 495], ['600.00', 565]]],
    [136, [['Packing', 140], ['&', 177], ['Forwarding', 184], ['Charges', 236], ['(GST)', 273], ['80.00', 567]]],   // as a real bill prints it
    [152, [['Courier', 160], ['Charges', 200], ['50.00', 567]]]]);
describe('charges printed as lines (owner 26-12)', () => {
  it('go to `charges` with the printed amount, not to the lines; a charge of the master is named when its words fit one', async () => {
    const { service, seen } = build({ suppliers: [ours], charges: [{ id: 'c-pf', name: 'Packing and Forwarding' }, { id: 'c-ins', name: 'Transit Insurance' }] });
    const r = await service.parse(dto({ pages: [withCharges()] }));
    expect(r.lines.map((l) => l.cells.name.value)).toEqual(['Green Tea']);
    expect(r.charges.map((c) => [c.name.value, c.amount.value, c.chargeId, c.chargeName])).toEqual([['Packing & Forwarding', 80, 'c-pf', 'Packing and Forwarding'], ['Courier Charges', 50, null, null]]);
    expect(r.charges.map((c) => c.lineNo)).toEqual([2, 3]);
    expect(r.charges.map((c) => [c.how, c.marked, c.pickName])).toEqual([['NAME', false, null], ['NONE', false, null]]);   // nothing taught: by the words, else none; no pick
    expect(r.checks.filter((c) => c.lineNo === 2 || c.lineNo === 3)).toEqual([]);   // what the lines' arithmetic said of them goes with them
    const sql = seen.find((q) => q.sql.includes('FROM public.charge_master c'))!.sql;
    expect(sql).toContain("chg_module IN ('P', 'B')");
    expect(sql).toContain("chg_type = 'ADD'");
    expect(sql).toContain('COALESCE(c.chg_on_bill, true)');
  });
  it('a minus printed apart before a charge: the amount is for a look and its reason goes out with it (owner 29-12)', async () => {
    const p = withCharges(); const fig = p.words.find((w) => w.t === '50.00')!; p.words.push({ ...fig, t: '-', x: fig.x - 10, w: 5 });
    const r = await build({ suppliers: [ours] }).service.parse(dto({ pages: [p] }));
    expect(r.charges.map((c) => [c.amount.value, c.amount.state])[1]).toEqual([50, 'LOOK']);
    expect(r.checks.filter((c) => c.lineNo === 3).map((c) => [c.code, c.cells])).toEqual([['BR_MINUS_SIGN', ['amount']]]);
  });
  it('a bill without charge lines does not ask the master', async () => {
    const { service, seen } = build({ suppliers: [ours] });
    await service.parse(dto());
    expect(seen.some((q) => q.sql.includes('charge_master'))).toBe(false);
  });
});

describe('charges taught for the supplier (Teach bill layout, owner 26-12)', () => {
  const PF = '385CC2F6-7517-47D1-8008-03E06315882B', COURIER = '38e9ee36-187d-4db7-9f7b-acc29e05f4d9', HOSE = 'd62fb896-e6f4-4e4d-86e7-9be01d3cbf8e';
  const usable = [{ id: PF.toLowerCase(), name: 'PACKING & FORWARDING CHARGES (GST)' }, { id: COURIER, name: 'Courier Charges' }, { id: HOSE, name: 'ZT Hose hire' }];
  const saved = (picks: { name: string; chargeId: string | null }[]) => jest.fn(async (..._a: unknown[]) => picks);

  it('TAUGHT: a pick of the supplier\'s newest layout that names a usable purchase charge fills it (green); the master is not asked for a name', async () => {
    const layoutCharges = saved([{ name: 'PACKING & FORWARDING', chargeId: PF }, { name: 'courier charges', chargeId: COURIER }]);
    const { service, seen } = build({ suppliers: [ours], usable, charges: [{ id: 'c-pf', name: 'Packing and Forwarding' }] }, { layoutCharges });
    const r = await service.parse(dto({ pages: [withCharges()] }));
    expect(layoutCharges).toHaveBeenCalledWith(CO, SUP_ID);
    expect(r.charges.map((c) => [c.lineNo, c.name.value, c.amount.value, c.chargeId, c.chargeName, c.how, c.marked])).toEqual([
      [2, 'Packing & Forwarding', 80, PF.toLowerCase(), 'PACKING & FORWARDING CHARGES (GST)', 'TAUGHT', false],
      [3, 'Courier Charges', 50, COURIER, 'Courier Charges', 'TAUGHT', false]]);
    expect(Object.keys(r.charges[0])).toEqual(['lineNo', 'page', 'name', 'amount', 'chargeId', 'chargeName', 'how', 'marked', 'pickName', 'drawn']);
    expect(r.charges.map((c) => c.drawn)).toEqual([false, false]);                          // charges of table lines
    expect(r.charges.map((c) => c.pickName)).toEqual(['PACKING & FORWARDING', 'courier charges']);       // exact picks: the name as stored, not as printed
    const q = seen.filter((x) => x.sql.includes('FROM public.charge_master c'));
    expect(q).toHaveLength(1);                                                             // the usable ones only: every charge line is taught
    expect(q[0].sql).toContain("c.chg_id = ANY(?::uuid[]) AND c.chg_is_active AND NOT c.chg_is_deleted AND c.chg_module IN ('P', 'B')");   // grid 82, imodule_name P
    expect(q[0].sql).not.toMatch(/chg_type|chg_on_bill/);
    expect(q[0].values[0]).toEqual([PF.toLowerCase(), COURIER]);
  });
  it('a pick taught on the PDF "… CHARGES (GST)" makes the photo row read without "(GST)" TAUGHT; an item line that only starts alike is not marked', async () => {
    const layoutCharges = saved([{ name: 'PACKING & FORWARDING CHARGES (GST)', chargeId: PF }, { name: 'Garden Hose Pipe', chargeId: HOSE }]);
    const { service, seen } = build({ suppliers: [ours], usable, charges: [{ id: 'c-pf', name: 'Packing and Forwarding' }] }, { layoutCharges });
    const r = await service.parse(dto({ pages: [withCharges()] }));                         // the row reads "Packing & Forwarding"
    expect(r.charges.map((c) => [c.name.value, c.chargeId, c.how, c.marked, c.pickName])).toEqual([
      ['Packing & Forwarding', PF.toLowerCase(), 'TAUGHT', false, 'PACKING & FORWARDING CHARGES (GST)'], ['Courier Charges', null, 'NONE', false, null]]);   // the prefix pick that won
    expect(seen.find((q) => q.sql.includes('c.chg_id = ANY'))?.values[0]).toEqual([PF.toLowerCase()]);
    const items = await build({ suppliers: [ours], usable }, { layoutCharges }).service.parse(dto());
    expect(items.charges).toEqual([]);                                                         // "Garden Hose" stays an item line
    expect(items.lines.map((l) => l.cells.name.value)).toContain('Garden Hose');
  });
  it('a pick whose charge was switched off since (or one with no charge id) is passed over: the name guess decides, NAME or NONE, never an error', async () => {
    const layoutCharges = saved([{ name: 'Packing & Forwarding', chargeId: PF }, { name: 'Courier Charges', chargeId: null }]);
    const r = await build({ suppliers: [ours], usable: [], charges: [{ id: 'c-pf', name: 'Packing and Forwarding' }] }, { layoutCharges }).service.parse(dto({ pages: [withCharges()] }));
    expect(r.charges.map((c) => [c.chargeId, c.chargeName, c.how, c.marked])).toEqual([['c-pf', 'Packing and Forwarding', 'NAME', false], [null, null, 'NONE', false]]);
    expect(r.charges.map((c) => c.pickName)).toEqual(['Packing & Forwarding', 'Courier Charges']);       // the exact pick is named all the same: the Teach can clear or remove it
  });
  it('mark: a line read as an item that a pick names becomes a charge (marked); it leaves the items, its checks go with it, items are matched on the lines left', async () => {
    const learnedNames = jest.fn(async (..._a: unknown[]) => []);
    const before = await build({ suppliers: [ours] }).service.parse(dto());
    expect(before.checks.filter((c) => c.lineNo === 3).map((c) => c.code)).toContain(BR_SVC.UNIT_NOT_ITEMS);
    const layoutCharges = saved([{ name: 'GARDEN HOSE', chargeId: HOSE }, { name: 'hair creme 90ml', chargeId: null }]);
    const r = await build({ suppliers: [ours], usable }, { layoutCharges, learnedNames }).service.parse(dto());
    expect(r.lines.map((l) => l.cells.name.value)).toEqual(['Green Tea', 'Brown Bread']);
    expect(r.charges.map((c) => [c.lineNo, c.name.value, c.amount.value, c.chargeId, c.how, c.marked, c.pickName])).toEqual([
      [3, 'Hair Creme 90 ml', 500.5, null, 'NONE', true, 'hair creme 90ml'], [4, 'Garden Hose', 99, HOSE, 'TAUGHT', true, 'GARDEN HOSE']]);   // a marked row: its exact pick
    expect(r.checks.filter((c) => c.lineNo === 3 || c.lineNo === 4)).toEqual([]);
    expect(learnedNames.mock.calls[0][2]).toEqual(['GREEN TEA', 'BROWN BREAD']);
  });
  it('picks in force: the layout tried (Teach) rules, the saved ones are not asked; with no supplier none are asked', async () => {
    const layout = { ...parseBill([bill()]).detectedLayout!, charges: [{ name: 'Garden Hose', chargeId: HOSE }] };
    const layoutCharges = saved([{ name: 'Green Tea', chargeId: HOSE }]);
    const r = await build({ suppliers: [ours], usable }, { layoutCharges }).service.parse(dto({ layout }));
    expect(r.layoutUsed).toBe('GIVEN');
    expect(layoutCharges).not.toHaveBeenCalled();
    expect(r.charges.map((c) => [c.lineNo, c.how, c.marked])).toEqual([[4, 'TAUGHT', true]]);
    expect(r.chargePicks).toEqual([{ name: 'Garden Hose', chargeId: HOSE }]);
    expect(r.detectedLayout).toBeNull();
    expect(r.lines).toHaveLength(3);
    const nobody = saved([{ name: 'Garden Hose', chargeId: HOSE }]);
    const r0 = await build({ suppliers: [], usable }, { layoutCharges: nobody }).service.parse(dto());
    expect(nobody).not.toHaveBeenCalled();
    expect(r0.charges).toEqual([]);
  });
  it('the newest layout of either kind rules: a photo of a supplier with a PDF layout takes its picks', async () => {
    const activeLayout = jest.fn(async (..._a: unknown[]) => null);
    const layoutCharges = saved([{ name: 'Garden Hose', chargeId: HOSE }]);                // as the repository answers: the newest of both kinds
    const scan = bill(); scan.source = 'OCR'; scan.words.forEach((w) => { w.c = 96; });
    const r = await build({ suppliers: [ours], usable }, { activeLayout, layoutCharges }).service.parse(dto({ pages: [scan] }));
    expect(activeLayout).toHaveBeenCalledWith(CO, SUP_ID, 'SCAN');
    expect(layoutCharges).toHaveBeenCalledWith(CO, SUP_ID);
    expect(r.charges.map((c) => [c.name.value, c.how, c.marked])).toEqual([['Garden Hose', 'TAUGHT', true]]);
  });
  it('chargePicks: a reading by the saved SCAN layout gives the newer PDF layout\'s picks, not the saved row\'s own, while detectedLayout is null', async () => {
    const scan = bill(); scan.source = 'OCR'; scan.words.forEach((w) => { w.c = 96; });
    const own = { ...parseBill([scan]).detectedLayout!, charges: [{ name: 'Green Tea', chargeId: null }] };     // the SCAN row, saved before the PDF teach
    expect(own.kind).toBe('SCAN');
    const activeLayout = jest.fn(async (..._a: unknown[]) => ({ id: 'lay-scan', kind: 'SCAN' as const, version: 2, layout: own }));
    const newer = [{ name: 'Garden Hose', chargeId: HOSE }, { name: 'LABOUR', chargeId: null }];                     // the PDF row, saved last
    const r = await build({ suppliers: [ours], usable }, { activeLayout, layoutCharges: saved(newer) }).service.parse(dto({ pages: [scan] }));
    expect(r.layoutUsed).toEqual({ id: 'lay-scan', kind: 'SCAN', version: 2 });
    expect(r.detectedLayout).toBeNull();
    expect(r.chargePicks).toEqual(newer);
    expect(r.charges.map((c) => [c.name.value, c.how, c.marked])).toEqual([['Garden Hose', 'TAUGHT', true]]);
    expect(r.lines.map((l) => l.cells.name.value)).toContain('Green Tea');                                      // the saved row's own pick does not rule
  });
  it('chargePicks: [] with no supplier (and no layout tried)', async () => {
    const layoutCharges = saved([{ name: 'Garden Hose', chargeId: HOSE }]);
    const r = await build({ suppliers: [], usable }, { layoutCharges }).service.parse(dto());
    expect(r.supplier.id).toBeNull();
    expect(layoutCharges).not.toHaveBeenCalled();
    expect(r.chargePicks).toEqual([]);
    expect(r.detectedLayout?.charges).toEqual([]);
  });
  it('detectedLayout carries the picks in force, so the Teach starts from them and a save keeps them', async () => {
    const picks = [{ name: 'Garden Hose', chargeId: HOSE }, { name: 'LABOUR', chargeId: null }];
    const r = await build({ suppliers: [ours], usable }, { layoutCharges: saved(picks) }).service.parse(dto());
    expect(r.layoutUsed).toBe('GENERAL');
    expect(r.detectedLayout?.charges).toEqual(picks);
    expect(r.chargePicks).toEqual(picks);
    expect((await build({ suppliers: [ours] }).service.parse(dto())).detectedLayout?.charges).toEqual([]);
    // a layout tried that does not fit is read the general way: its picks still rule, and come back
    const misfit = { ...parseBill([bill()]).detectedLayout!, headWords: ['Particulars', 'Batch', 'Expiry', 'MRP', 'Net'], charges: [{ name: 'LABOUR', chargeId: null }] };
    const m = await build({ suppliers: [ours] }).service.parse(dto({ layout: misfit }));
    expect(m.layoutUsed).toBe('GENERAL');
    expect(m.detectedLayout?.charges).toEqual([{ name: 'LABOUR', chargeId: null }]);
  });
});

describe('charges drawn on the Teach (owner 28-12): a box round a charge printed outside the table', () => {
  const FRT = '385cc2f6-7517-47d1-8008-03e06315882b', PF = '38e9ee36-187d-4db7-9f7b-acc29e05f4d9';
  const usable = [{ id: FRT, name: 'ZT Freight (supplier)' }, { id: PF, name: 'PACKING & FORWARDING CHARGES (GST)' }];
  const SPOT = { x: 0.2, y: 0.225, w: 0.7, h: 0.015 };
  // the freight row under the items ends the table: a charge the table does not read
  const withFreight = () => { const p = bill(); p.words.push(...[['Freight', 160], ['Charges', 200], ['50.00', 567]].map(([t, x]) => ({ t: t as string, x: x as number, y: 184, w: (t as string).length * 5, h: 8, c: 100 }))); return p; };
  const saved = (picks: { name: string; chargeId: string | null; spot?: typeof SPOT }[]) => jest.fn(async (..._a: unknown[]) => picks);

  it('Teach (layout tried): the drawn pick comes back as a charge, drawn true, TAUGHT, lineNo after the last line; chargePicks keep the spot', async () => {
    const charges = [{ name: 'Freight Charges', chargeId: FRT, spot: SPOT }];
    const layout = { ...parseBill([withFreight()]).detectedLayout!, charges };
    const layoutCharges = saved([]);
    const { service, seen } = build({ suppliers: [ours], usable }, { layoutCharges });
    const r = await service.parse(dto({ pages: [withFreight()], layout }));
    expect(r.layoutUsed).toBe('GIVEN');
    expect(layoutCharges).not.toHaveBeenCalled();
    expect(r.lines).toHaveLength(4);
    expect(r.charges.map((c) => [c.lineNo, c.page, c.name.value, c.amount.value, c.chargeId, c.chargeName, c.how, c.marked, c.pickName, c.drawn])).toEqual([
      [5, 1, 'Freight Charges', 50, FRT, 'ZT Freight (supplier)', 'TAUGHT', false, 'Freight Charges', true]]);
    expect(Object.keys(r.charges[0])).toEqual(['lineNo', 'page', 'name', 'amount', 'chargeId', 'chargeName', 'how', 'marked', 'pickName', 'drawn']);
    expect(r.charges[0].amount).toEqual({ value: 50, raw: '50.00', page: 1, box: { x: 567, y: 184, w: 25, h: 8 }, conf: 100, state: 'OK' });
    expect(r.chargePicks).toEqual(charges);
    expect(seen.find((q) => q.sql.includes('c.chg_id = ANY'))?.values[0]).toEqual([FRT]);
    expect(seen.some((q) => q.sql.includes("chg_type = 'ADD'"))).toBe(false);               // taught: the master is not asked for a name
  });
  it('a drawn pick with no charge yet, or one switched off since: NAME by the purchase charges of the master, else NONE', async () => {
    const layout = { ...parseBill([withFreight()]).detectedLayout!, charges: [{ name: 'Freight Charges', chargeId: null, spot: SPOT }] };
    const named = await build({ suppliers: [ours], usable, charges: [{ id: 'c-frt', name: 'Freight' }] }).service.parse(dto({ pages: [withFreight()], layout }));
    expect(named.charges.map((c) => [c.chargeId, c.chargeName, c.how, c.pickName, c.drawn])).toEqual([['c-frt', 'Freight', 'NAME', 'Freight Charges', true]]);
    const off = { ...layout, charges: [{ name: 'Freight Charges', chargeId: '0c0c0c0c-0000-4000-8000-000000000000', spot: SPOT }] };
    const none = await build({ suppliers: [ours], usable, charges: [] }).service.parse(dto({ pages: [withFreight()], layout: off }));
    expect(none.charges.map((c) => [c.chargeId, c.how, c.pickName, c.drawn])).toEqual([[null, 'NONE', 'Freight Charges', true]]);
  });
  it('the supplier\'s saved picks with a spot: the bill is read again with them, the charge found; detectedLayout and chargePicks keep the spot', async () => {
    const picks = [{ name: 'Freight Charges', chargeId: FRT, spot: SPOT }, { name: 'LABOUR', chargeId: null }];
    const r = await build({ suppliers: [ours], usable }, { layoutCharges: saved(picks) }).service.parse(dto({ pages: [withFreight()] }));
    expect(r.layoutUsed).toBe('GENERAL');
    expect(r.charges.map((c) => [c.lineNo, c.amount.value, c.how, c.drawn])).toEqual([[5, 50, 'TAUGHT', true]]);
    expect(r.chargePicks).toEqual(picks);
    expect(r.detectedLayout?.charges).toEqual(picks);
    expect(r.detectedLayout?.charges?.[0].spot).toEqual(SPOT);
    // the same saved picks without the spot: the freight below the table is not a charge (as before 28-12)
    const before = await build({ suppliers: [ours], usable }, { layoutCharges: saved([{ name: 'Freight Charges', chargeId: FRT }]) }).service.parse(dto({ pages: [withFreight()] }));
    expect(before.charges).toEqual([]);
  });
  it('a drawn pick of a charge the table reads as a line is not doubled: the line\'s charge only, drawn false', async () => {
    const layoutCharges = saved([{ name: 'Packing & Forwarding Charges (GST)', chargeId: PF, spot: SPOT }]);
    const r = await build({ suppliers: [ours], usable }, { layoutCharges }).service.parse(dto({ pages: [withCharges()] }));
    expect(r.charges.map((c) => [c.lineNo, c.name.value, c.how, c.drawn])).toEqual([[2, 'Packing & Forwarding', 'TAUGHT', false], [3, 'Courier Charges', 'NONE', false]]);
  });
});

describe('a row taught as an item (Teach "Item", owner 28-12: "if I choose Item it goes to item")', () => {
  const PF = '385cc2f6-7517-47d1-8008-03e06315882b';
  const saved = (picks: { name: string; chargeId: string | null; item?: boolean }[]) => jest.fn(async (..._a: unknown[]) => picks);
  const ITEM = { name: 'PACKING & FORWARDING', chargeId: null, item: true };

  it('saved: the line the reading took for a charge by its words stays among the lines, matched as an item; chargePicks and detectedLayout echo item', async () => {
    const before = await build({ suppliers: [ours], charges: [{ id: 'c-pf', name: 'Packing and Forwarding' }] }).service.parse(dto({ pages: [withCharges()] }));
    expect(before.charges.map((c) => c.lineNo)).toEqual([2, 3]);
    const layoutCharges = saved([ITEM]);
    const r = await build({ suppliers: [ours], charges: [{ id: 'c-pf', name: 'Packing and Forwarding' }] }, { layoutCharges }).service.parse(dto({ pages: [withCharges()] }));
    expect(layoutCharges).toHaveBeenCalledWith(CO, SUP_ID);
    expect(r.lines.map((l) => [l.lineNo, l.cells.name.value, l.cells.amount.value])).toEqual([[1, 'Green Tea', 600], [2, 'Packing & Forwarding', 80]]);
    expect(r.lines[1].match.itemId).toBeNull();                                                     // no item yet: the user picks one
    // no qty and no rate printed: qty 1 and rate = amount put in, for a look (read again with the saved item pick)
    expect([r.lines[1].cells.qty, r.lines[1].cells.rate]).toEqual([{ value: 1, raw: '', page: 1, box: null, conf: 0, state: 'LOOK' }, { value: 80, raw: '', page: 1, box: null, conf: 0, state: 'LOOK' }]);
    expect(r.checks.filter((c) => c.lineNo === 2).map((c) => [c.code, c.level, c.cells])).toEqual([['BR_QTY_RATE_PUT_IN', 'LOOK', ['qty', 'rate']]]);
    expect(r.charges.map((c) => [c.lineNo, c.name.value, c.how, c.marked, c.pickName, c.drawn])).toEqual([[3, 'Courier Charges', 'NONE', false, null, false]]);
    expect(r.chargePicks).toEqual([ITEM]);
    expect(r.detectedLayout?.charges).toEqual([ITEM]);
    expect(r.checks.filter((c) => c.lineNo === null)).toEqual(before.checks.filter((c) => c.lineNo === null));   // the bill's own checks as before
  });
  it('Teach (layout tried): the same; a charge pick of the same name loses to the item pick', async () => {
    const layout = { ...parseBill([withCharges()]).detectedLayout!, charges: [{ name: 'Packing & Forwarding', chargeId: PF }, ITEM] };
    const r = await build({ suppliers: [ours], usable: [{ id: PF, name: 'PACKING & FORWARDING CHARGES (GST)' }] }).service.parse(dto({ pages: [withCharges()], layout }));
    expect(r.layoutUsed).toBe('GIVEN');
    expect(r.lines.map((l) => l.cells.name.value)).toEqual(['Green Tea', 'Packing & Forwarding']);
    expect(r.charges.map((c) => [c.lineNo, c.name.value, c.marked, c.pickName])).toEqual([[3, 'Courier Charges', false, null]]);
    expect(r.chargePicks).toEqual([{ name: 'Packing & Forwarding', chargeId: PF }, ITEM]);
  });
  it('an item pick of a name the bill does not print, or one that only starts alike, changes nothing', async () => {
    const plain = await build({ suppliers: [ours] }).service.parse(dto({ pages: [withCharges()] }));
    for (const name of ['Garden Hose Pipe', 'PACKING & FORWARDING CHARGES (GST)']) {
      const r = await build({ suppliers: [ours] }, { layoutCharges: saved([{ name, chargeId: null, item: true }]) }).service.parse(dto({ pages: [withCharges()] }));
      expect({ ...r, chargePicks: [], detectedLayout: null }).toEqual({ ...plain, chargePicks: [], detectedLayout: null });
      expect(r.charges.map((c) => c.lineNo)).toEqual([2, 3]);
    }
  });
});

describe('the answer', () => {
  it('has every header and line cell of the contract; a column the bill does not print is an empty cell', async () => {
    const r = await build({ suppliers: [ours] }).service.parse(dto());
    expect(Object.keys(r)).toEqual(['supplier', 'duplicate', 'waitingGrns', 'header', 'lines', 'charges', 'chargePicks', 'checks', 'layoutUsed', 'detectedLayout', 'einvoice']);
    expect(r.charges).toEqual([]);
    expect(r.chargePicks).toEqual([]);
    expect(Object.keys(r.header)).toEqual(['billNo', 'billDate', 'total', 'taxable', 'tax', 'roundOff', 'irn', 'ackNo']);
    expect(Object.keys(r.lines[0])).toEqual(['lineNo', 'page', 'cells', 'match']);
    expect(Object.keys(r.lines[0].cells)).toEqual(['name', 'code', 'barcode', 'hsn', 'qty', 'free', 'unit', 'mrp', 'rate', 'disc', 'gst', 'batch', 'expiry', 'amount']);
    expect(Object.keys(r.lines[0].cells.qty)).toEqual(['value', 'raw', 'page', 'box', 'conf', 'state']);
    expect(Object.keys(r.lines[0].match)).toEqual(['itemId', 'itemName', 'uomId', 'taxId', 'how', 'candidates']);
    expect(r.lines[0].cells.mrp).toEqual({ value: null, raw: '', page: 1, box: null, conf: 0, state: 'OK' });
    expect(r.lines[0].cells.qty).toEqual({ value: 6, raw: '6', page: 1, box: { x: 418, y: 120, w: 5, h: 8 }, conf: 100, state: 'OK' });
  });
  it('a saved layout of the supplier is used and named; one that does not fit the bill is not', async () => {
    const layout = parseBill([bill()]).detectedLayout!;
    const activeLayout = jest.fn(async () => ({ id: 'lay-1', kind: 'PDF' as const, version: 3, layout }));
    const r = await build({ suppliers: [ours] }, { activeLayout }).service.parse(dto());
    expect(r.layoutUsed).toEqual({ id: 'lay-1', kind: 'PDF', version: 3 });
    expect(activeLayout).toHaveBeenCalledWith(CO, SUP_ID, 'PDF');
    expect(r.lines).toHaveLength(4);
    const misfit = jest.fn(async () => ({ id: 'lay-2', kind: 'PDF' as const, version: 1, layout: { ...layout, headWords: ['Particulars', 'Batch', 'Expiry', 'MRP', 'Net'] } }));
    expect((await build({ suppliers: [ours] }, { activeLayout: misfit }).service.parse(dto())).layoutUsed).toBe('GENERAL');
    expect((await build({ suppliers: [ours] }, { activeLayout }).service.parse(dto({ layout }))).layoutUsed).toBe('GIVEN');     // a layout in the request wins
  });
});
