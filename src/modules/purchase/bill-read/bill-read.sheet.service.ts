import { HttpException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from 'src/database/prisma/prisma.service';
import { supplierRow } from '../common/purchase-doc.helpers';
import { purRefuse } from '../common/purchase.errors';
import { accYearOf } from '../../till/till-dates';
import { businessTodayFor, yearHoldingDate } from '../../txn-date/business-day';
import { BR } from './bill-read.checks';
import { BrSheetQueue } from './bill-read.queue';
import { BillReadLearnRepository, type BrSavedSheetLayout } from './bill-read.repository';
import { PurchaseBillReadService, todayIst, type BillReadAnswer, type BillReadMatch, type BillReadMatchHow } from './bill-read.service';
import { BRS, checkSheetTotal, checkTwoRates, readBillSheet, readRateAgain, type BrSheetCell, type BrSheetInfo, type BrSheetLayout, type BrSheetLine, type BrSheetParsed } from './bill-read.sheet';
import { plainSheetLayout, type ParseBillSheetDto } from './bill-read.sheet.dto';
import { BR_PASTED_BYTES, BR_SHEET_LIMITS, columnLetters, PBS, readSheetFile, splitCsv, type BrSheetFile } from './bill-read.sheet-file';
import { BR_TEMPLATE_ITEMS, writeBillTemplate, type BrTemplateItem } from './bill-read.template';
import { worse } from './bill-read.parser';
import { brKey } from './bill-read.text';
import { BR_HEADER_KEYS, BR_LINE_KEYS, type BrHeaderKey, type BrLineKey } from './bill-read.types';

/**
 * Read bill from Excel (Purchase Entry, menu 24) — POST purchase/bill-read/parse-sheet and GET purchase/bill-read/template.
 * WRITES NOTHING. Contract: Shared/Prathap/purchase/excel-bill-2026-12-28/build/contract-part2.md.
 *
 * The file is read by pure functions (bill-read.sheet-file.ts, bill-read.sheet.ts). What needs the books is asked of
 * PurchaseBillReadService, the same steps as for a PDF: supplier, duplicate bill, waiting GRNs, charges, items, tax, unit.
 */
export const PBS_PASTE_EMPTY = 'PUR_BILL_SHEET_PASTE_EMPTY';
/** A note of a file made by "Save as Excel": the marks of doubt of that first reading may be missing in it. */
export const BR_SAVED_COMPARE_TOP = 'BR_SAVED_COMPARE_TOP';
/** Sheets that are looked into for the supplier when a file has several and none is picked. */
const SHEETS_TRIED = 5;

export interface BillSheetUpload { buffer: Buffer; originalname?: string }
export interface BillSheetAnswer extends Omit<BillReadAnswer, 'header' | 'lines' | 'layoutUsed' | 'detectedLayout'> {
  source: 'XLSX';
  needSheet: boolean;
  template: boolean;
  savedBill: boolean;
  header: Record<BrHeaderKey, BrSheetCell>;
  lines: { lineNo: number; page: number; row: number; note?: string; rateWithGst?: number; cess?: number | null;
    /** `sch` only when the sheet has our template's column Scheme Disc %. */
    cells: Record<BrLineKey, BrSheetCell> & { sch?: BrSheetCell }; match: BillReadMatch<BillReadMatchHow> }[];
  layoutUsed: { id: string; kind: 'XLSX'; version: number } | 'GENERAL' | 'GIVEN' | 'TEMPLATE';
  detectedLayout: BrSheetLayout | null;
  sheet: BrSheetInfo;
}

@Injectable()
export class PurchaseBillSheetService {
  private readonly queue = new BrSheetQueue();
  constructor(private readonly prisma: PrismaService, private readonly learned: BillReadLearnRepository, private readonly books: PurchaseBillReadService) {}

  /** Only a few files are read at a time, for all users together (bill-read.queue.ts). */
  async parse(dto: ParseBillSheetDto, upload?: BillSheetUpload): Promise<BillSheetAnswer> {
    // what is refused at a glance takes no place in the queue
    if (!upload && dto.pasted !== undefined) {
      if (!dto.pasted.trim()) purRefuse('No copied rows came', PBS_PASTE_EMPTY, 'pasted');
      if (Buffer.byteLength(dto.pasted) > BR_PASTED_BYTES) purRefuse('The copied rows are more than 1 MB', PBS.FILE_TOO_BIG, 'pasted', 413);
    } else if (!upload?.buffer.length) purRefuse('No file came', PBS.FILE_MISSING, 'file', 400);
    else if (upload.buffer.length > BR_SHEET_LIMITS.bytes) purRefuse('The file is larger than 5 MB', PBS.FILE_TOO_BIG, 'file', 413);
    return this.queue.run(() => this.read(dto, upload));
  }

  private async read(dto: ParseBillSheetDto, upload?: BillSheetUpload): Promise<BillSheetAnswer> {
    const { companyId, branchId, accYear } = dto;
    const pasted = !upload && dto.pasted !== undefined;
    const file = pasted ? await readSheetFile(Buffer.from(`sep=\t\n${dto.pasted}`), 'Copied rows') : await readSheetFile(upload?.buffer, upload?.originalname);
    const { ourGstin, given } = await this.books.buyerAndSupplier(dto);
    const today = todayIst(), tried = dto.layout ? plainSheetLayout(dto.layout) : null;
    const read = (layout: BrSheetLayout | null, sheet = dto.sheet) => readBillSheet(file, { sheet, layout, buyerGstin: ourGstin, today, pasted });

    // the layout tried (Teach), else the one of the supplier picked by hand; else that of the supplier the sheet names, below
    let saved = !tried && given ? await this.learned.activeSheetLayout(companyId, given.sup_id) : null;
    let bill = read(tried ?? saved?.layout ?? null);
    const byPlace = pasted && bill.sheet.headRow === null;
    if (byPlace) {
      const layout = tried ?? saved?.layout;
      bill = (layout && this.byTaughtColumns(file, dto.pasted as string, layout, (l) => read(l))) ?? purRefuse('The copied rows have no headings', PBS_PASTE_EMPTY, 'pasted');
    }
    if (bill.needSheet && !given && !tried) {
      const taught = await this.taughtSheet(companyId, ourGstin, file, bill, today);
      if (taught) bill = read(null, taught);
    }
    if (bill.needSheet) return this.answer(bill, { id: given?.sup_id ?? null, name: given?.sup_name ?? null, how: given ? 'GIVEN' : 'NONE', gstinRead: null, nameRead: null }, null);

    // ── supplier, and his layout when he is known only now ──
    const supplierChecks: BrSheetParsed['checks'] = [];
    const supplier = await this.books.findSupplier({ companyId, given, ourGstin, read: bill, checks: supplierChecks, sheet: bill.template ? 'TEMPLATE' : 'FILE' });
    if (!given && supplier.id && !tried && !bill.template && !bill.savedBill) {
      saved = await this.learned.activeSheetLayout(companyId, supplier.id);
      if (saved) bill = read(saved.layout, bill.sheet.name ?? undefined);                    // one that does not fit is said (BR_LAYOUT_MISMATCH)
    }
    // our template and a saved bill are read by their own rules, whatever layout was there
    if (bill.layoutUsed !== 'GIVEN') saved = null;
    const { checks } = bill;                                                                  // one list from here on: checkSheetTotal takes back what it said before
    checks.push(...supplierChecks);
    const master = given ?? (supplier.id ? await supplierRow(this.prisma, supplier.id) : null);
    // the supplier is known all the same: "pick him by hand" is no help, his GSTIN is
    const wrongGstin = master && checks.find((c) => c.code === BR.GSTIN_CHECK);
    if (wrongGstin) wrongGstin.message = `The GSTIN in the file (${supplier.gstinRead ?? ''}) has a wrong check digit. The supplier is ${master.sup_name}. Compare it with the GSTIN in the Supplier master.`;

    // ── duplicate bill, waiting GRNs, charges ──
    const { duplicate, waitingGrns } = await this.books.knownOfBill({ companyId, branchId, accYear, supplierId: supplier.id, billNo: bill.header.billNo.value, checks });
    // the charges taught on the supplier's PDF only name the charges of a sheet, they make no line a charge
    const chargePicks = supplier.id && !bill.savedBill ? await this.learned.layoutCharges(companyId, supplier.id) : [];
    const charges = await this.books.chargesOf(bill.lines.filter((l) => l.charge), [], chargePicks, new Set());

    // ── items, tax, unit; then the GST and the bill total again, with the items' GST % ──
    const lines = bill.lines.filter((l) => !l.charge);
    const { matches, itemGst, itemHsn } = await this.books.matchLines(companyId, supplier.id, accYear, lines, checks, () => false, { template: bill.template, csv: file.type === 'CSV' });
    const gstOf = new Map(lines.map((l, i) => [l.lineNo, typeof l.cells.gst?.value === 'number' ? l.cells.gst.value : itemGst[i]]));
    const gstDue = dto.gstBill !== 'false' && !/^(COMP|UNREG)/i.test(master?.sup_gst_type ?? '');          // a composition or unregistered supplier's bill has none, as its save says (gstBillState)
    for (const l of lines) if (l.rateWithGst !== undefined && (!gstDue || typeof l.cells.gst?.value !== 'number')) readRateAgain(l, gstOf.get(l.lineNo) ?? null, gstDue, checks);
    for (const l of lines) checkTwoRates(l, gstOf.get(l.lineNo) ?? null, gstDue, checks);
    checkSheetTotal(bill, { gstOf: (l) => gstOf.get(l.lineNo) ?? null, gstDue });
    if (pasted) this.onlyLines(bill);
    if (byPlace) this.placeProvesNothing(lines, itemHsn, checks);                             // last: nothing after it makes a figure sure again

    if (bill.savedBill) bill.sheet.notes.unshift({ code: BR_SAVED_COMPARE_TOP, message: 'This file was saved by Read bill. Its marks of doubt may be missing: compare supplier, bill no, date and total with the bill.' });
    return this.answer(bill, supplier, saved, { duplicate, waitingGrns, charges, chargePicks, matches });
  }

  private answer(bill: BrSheetParsed, supplier: BillReadAnswer['supplier'], saved: BrSavedSheetLayout | null,
                 more: Pick<BillReadAnswer, 'duplicate' | 'waitingGrns' | 'charges' | 'chargePicks'> & { matches: BillReadMatch<BillReadMatchHow>[] } = { duplicate: null, waitingGrns: 0, charges: [], chargePicks: [], matches: [] }): BillSheetAnswer {
    const { matches, ...books } = more;
    const lines = bill.lines.filter((l) => !l.charge);
    const doubted = new Set(bill.checks.filter((c) => c.cells.includes('name')).map((c) => c.lineNo));
    // a column the file does not have: only the item and the rate are asked for
    const blank = (l: BrSheetLine, k: BrLineKey, itemId: string | null): BrSheetCell =>
      ({ value: null, raw: '', page: 1, box: null, conf: 0, state: k === 'rate' || (k === 'name' && (!itemId || doubted.has(l.lineNo))) ? 'LOOK' : 'OK' });
    return {
      source: 'XLSX', needSheet: bill.needSheet, template: bill.template, savedBill: bill.savedBill,
      supplier, duplicate: books.duplicate, waitingGrns: books.waitingGrns,
      header: Object.fromEntries(BR_HEADER_KEYS.map((k) => [k, bill.header[k]])) as Record<BrHeaderKey, BrSheetCell>,
      lines: lines.map((l, i) => ({ lineNo: l.lineNo, page: l.page, row: l.row, ...(l.note === undefined ? {} : { note: l.note }), ...(l.rateWithGst === undefined ? {} : { rateWithGst: l.rateWithGst }),
        ...(l.cess === undefined ? {} : { cess: l.cess }),
        cells: { ...(Object.fromEntries(BR_LINE_KEYS.map((k) => [k, l.cells[k] ?? blank(l, k, matches[i].itemId)])) as Record<BrLineKey, BrSheetCell>), ...(l.cells.sch ? { sch: l.cells.sch } : {}) }, match: matches[i] })),
      charges: books.charges, chargePicks: books.chargePicks, checks: bill.checks,
      layoutUsed: bill.layoutUsed === 'GIVEN' && saved ? { id: saved.id, kind: saved.kind, version: saved.version } : bill.layoutUsed,
      detectedLayout: bill.detectedLayout, einvoice: null, sheet: bill.sheet,
    };
  }

  /**
   * Copied rows without headings: the same stretch of the supplier's sheet as was taught, from his first taught column or from A to
   * his last (columns of no meaning are among them). Only when the columns are exactly as many, and names and quantities stand where they should; else null.
   */
  private byTaughtColumns(file: BrSheetFile, pasted: string, layout: BrSheetLayout, read: (l: BrSheetLayout) => BrSheetParsed): BrSheetParsed | null {
    const letter = (col: string) => [...col].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0);
    const taught = layout.columns.map((c) => ({ ...c, at: letter(c.col) })).sort((a, b) => a.at - b.at);
    const width = splitCsv(pasted, '\t', BR_SHEET_LIMITS.rows).rows.reduce((most, r) => Math.max(most, r.length), 0);
    const last = taught[taught.length - 1].at;
    // the sheet's column that the first copied one is: his first taught column, or A
    const from = [taught[0].at, 1].find((c) => width === last - c + 1);
    if (from === undefined) return null;
    const columns = taught.map((c) => ({ heading: c.heading || brKey(c.meaning), col: columnLetters(c.at - from), meaning: c.meaning }));
    const heads = Array.from({ length: width }, (_, i) => { const c = columns.find((x) => x.col === columnLetters(i)); return c ? { k: 'T' as const, t: c.heading } : null; });
    const [sheet] = file.sheets;
    sheet.rows.unshift(heads); sheet.used++;
    const bill = read({ kind: 'XLSX', sheet: sheet.name, columns, header: {} });
    const most = (wrong: (l: BrSheetLine) => boolean) => bill.lines.filter(wrong).length * 2 > bill.lines.length;
    if (!bill.lines.length || most((l) => typeof l.cells.qty?.value !== 'number') || most((l) => /^[\d.,\s]+$/.test(String(l.cells.name?.value ?? '')))) return null;
    return bill;
  }
  /** Rows read by the place of their columns alone: another stretch of the sheet can be as wide, so no figure is sure. Red stays red. */
  private placeProvesNothing(lines: BrSheetLine[], itemHsn: (string | null)[], checks: BrSheetParsed['checks']): void {
    checks.unshift({ code: BRS.PASTED_BY_LAYOUT, level: 'LOOK', lineNo: null, cells: [], message: "The copied rows have no headings. Their columns were taken by their place in the supplier's saved layout. Compare the quantities and rates with the bill." });
    lines.forEach((l, i) => {
      for (const k of ['qty', 'free', 'rate', 'disc', 'mrp'] as const) { const c = l.cells[k]; if (c) c.state = worse(c.state, 'LOOK'); }
      const { qty } = l.cells, hsn = itemHsn[i];
      if (!qty || !hsn || typeof qty.value !== 'number' || qty.value !== Number(hsn)) return;                                    // as numbers: a copied 0402 is 402
      qty.state = 'ERROR';
      checks.push({ code: BRS.QTY_IS_HSN, level: 'ERROR', lineNo: l.lineNo, cells: ['qty'], message: `Line ${l.lineNo}: the quantity ${qty.value} is the HSN of the item. The columns were not copied as they stand in the saved layout.` });
    });
  }
  /** Copied rows are lines alone: what is said of a missing bill no, date and total does not count. */
  private onlyLines(bill: BrSheetParsed): void {
    const top = ['billNo', 'billDate', 'total'] as const;
    for (const k of top) if (bill.header[k].value === null && bill.header[k].raw === '') bill.header[k].state = 'OK';
    for (let i = bill.checks.length - 1; i >= 0; i--) { const c = bill.checks[i]; if (c.lineNo === null && c.code === BR.CELL_UNREAD && top.some((k) => k === c.cells[0] && bill.header[k].state === 'OK')) bill.checks.splice(i, 1); }
  }

  /** Several sheets and no supplier picked: when a sheet names a supplier whose saved layout names a sheet of this file, that one. */
  private async taughtSheet(companyId: string, ourGstin: string | null, file: BrSheetFile, bill: BrSheetParsed, today: string): Promise<string | null> {
    const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
    for (const { name } of bill.sheet.names.slice(0, SHEETS_TRIED)) {
      let one: BrSheetParsed;
      try { one = readBillSheet(file, { sheet: name, buyerGstin: ourGstin, today }); } catch (error) { if (error instanceof HttpException) continue; throw error; }
      const supplier = await this.books.findSupplier({ companyId, given: null, ourGstin, read: one, checks: [], sheet: 'FILE' });
      const layout = supplier.id ? await this.learned.activeSheetLayout(companyId, supplier.id) : null;
      const sheet = layout && bill.sheet.names.find((n) => same(n.name, layout.layout.sheet));
      if (sheet) return sheet.name;
    }
    return null;
  }

  /** The template for a supplier who sends no Excel: empty, or with his name, GSTIN and usual items. */
  async template(companyId: string, supplierId?: string): Promise<{ fileName: string; bytes: Buffer }> {
    if (!supplierId) return { fileName: 'purchase-bill-template.xlsx', bytes: await writeBillTemplate() };
    const s = await this.books.givenSupplier(companyId, supplierId);
    const bytes = await writeBillTemplate({ supplier: { name: s.sup_name, gstin: s.sup_gst_no?.trim() || null }, items: await this.usualItems(companyId, supplierId) });
    const name = s.sup_name.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
    return { fileName: `purchase-bill-template${name ? `-${name}` : ''}.xlsx`, bytes };
  }

  /**
   * The supplier's usual items: on his posted bills of this company in this year and the last, or mapped to him; switched on
   * only. The most often bought first. Last rate, MRP, date and unit are those of the newest posted bill; an item never bought
   * has the unit it is bought in (Supplier–Item map, item card).
   */
  private async usualItems(companyId: string, supplierId: string): Promise<BrTemplateItem[]> {
    const today = await businessTodayFor(this.prisma, { companyId });
    const year = (await yearHoldingDate(this.prisma, companyId, today))?.fyYearName ?? accYearOf(today);
    const [, from, to] = /^(\d{4})-(\d{4})$/.exec(year) ?? [];
    const years = from && to ? [year, `${Number(from) - 1}-${from}`] : [year];
    const rows = await this.prisma.$queryRaw<{ code: string | null; barcode: string | null; name: string; hsn: string | null; unit: string | null; gst: Prisma.Decimal | null; mrp: Prisma.Decimal | null; last_rate: Prisma.Decimal | null; last_bought: string | null }[]>`
      WITH bought AS (
        SELECT pii.pii_item_id AS item_id, count(DISTINCT pi.pi_id) AS bills, max(pi.pi_doc_date) AS last_on,
               (array_agg(pii.pii_id ORDER BY pi.pi_doc_date DESC, pi.pi_created_on DESC, pii.pii_line_no DESC, pii.pii_id DESC))[1] AS last_id
          FROM purchase.pur_invoice pi JOIN purchase.pur_invoice_item pii ON pii.pii_pi_id = pi.pi_id AND pii.pii_acc_year = pi.pi_acc_year
         WHERE pi.pi_acc_year = ANY(${years}::bpchar[]) AND pii.pii_acc_year = ANY(${years}::bpchar[])
           AND pi.pi_company_id = ${companyId}::uuid AND pi.pi_supplier_id = ${supplierId}::uuid AND pi.pi_status = 'POSTED' AND NOT pi.pi_is_deleted AND NOT pii.pii_is_deleted
         GROUP BY pii.pii_item_id),
      mapped AS (
        SELECT DISTINCT ON (psi.psi_item_id) psi.psi_item_id AS item_id, psi.psi_buy_uom_id AS uom_id
          FROM purchase.pur_supplier_item psi
         WHERE psi.psi_supplier_id = ${supplierId}::uuid AND psi.psi_is_active AND NOT psi.psi_is_deleted AND (psi.psi_company_id IS NULL OR psi.psi_company_id = ${companyId}::uuid)
         ORDER BY psi.psi_item_id, psi.psi_company_id NULLS LAST)
      SELECT NULLIF(btrim(im.item_code), '') AS code, NULLIF(btrim(im.item_default_barcode), '') AS barcode, im.item_name_en AS name, NULLIF(btrim(im.item_hsn_code), '') AS hsn, u.unit_name AS unit,
             t.tax_rate_perc AS gst, NULLIF(l.pii_mrp, 0) AS mrp, l.pii_rate AS last_rate, to_char(b.last_on, 'YYYY-MM-DD') AS last_bought
        FROM (SELECT item_id FROM bought UNION SELECT item_id FROM mapped) k
        JOIN inventory.item_master im ON im.item_id = k.item_id
        LEFT JOIN bought b ON b.item_id = k.item_id                                    -- mapped, never bought
        LEFT JOIN mapped m ON m.item_id = k.item_id                                    -- bought, the map row switched off
        LEFT JOIN purchase.pur_invoice_item l ON l.pii_id = b.last_id AND l.pii_acc_year = ANY(${years}::bpchar[])   -- never bought
        LEFT JOIN inventory.tax_rate_master t ON t.tax_id = im.item_default_tax_id     -- an item may have no tax
        LEFT JOIN LATERAL (
          SELECT iuc.iuc_unit_id FROM inventory.item_unit_conversion iuc
           WHERE iuc.iuc_item_id = im.item_id AND NOT iuc.iuc_is_deleted AND COALESCE(iuc.iuc_is_active, true)
           ORDER BY (iuc.iuc_id = l.pii_uom_id) DESC NULLS LAST, (iuc.iuc_id = m.uom_id) DESC NULLS LAST, (iuc.iuc_id = im.item_purchase_uom_id) DESC NULLS LAST,
                    COALESCE(iuc.iuc_is_default_unit, false) DESC, iuc.iuc_is_base_unit DESC, iuc.iuc_unit_slno LIMIT 1) x ON true       -- an item may have no unit
        LEFT JOIN inventory.item_unit_master u ON u.unit_id = x.iuc_unit_id            -- the same
       WHERE NOT im.item_is_deleted AND im.item_is_active AND (im.item_company_id IS NULL OR im.item_company_id = ${companyId}::uuid)
       ORDER BY b.bills DESC NULLS LAST, b.last_on DESC NULLS LAST, im.item_name_en
       LIMIT ${BR_TEMPLATE_ITEMS}`;
    return rows.map((r) => ({ code: r.code, barcode: r.barcode, name: r.name, hsn: r.hsn, unit: r.unit, gst: r.gst?.toString() ?? null, mrp: r.mrp?.toString() ?? null, lastRate: r.last_rate?.toString() ?? null, lastBought: r.last_bought }));
  }
}
