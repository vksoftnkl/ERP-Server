import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from 'src/database/prisma/prisma.service';
import { findGstinHolders } from 'src/common/party/party-gstin-duplicate';
import { PUR, purNotFound, purRefuse } from '../common/purchase.errors';
import { supplierCompanyProblem, supplierRow, type Tx } from '../common/purchase-doc.helpers';
import { assertNotUnknownSupplier, GRN_UNKNOWN_SUPPLIER_KEY } from '../common/purchase-unknown-supplier';
import { supplierByName } from './bill-read.supplier';
import { chargeByName, chargePicksFor, markPickedCharges, picksOf, taughtPick } from './bill-read.charges';
import { loadPurchaseSettings } from '../common/purchase-settings';
import { PurchaseInvoiceService } from '../invoice/purchase-invoice.service';
import type { GrnLinesQueryDto } from '../invoice/dto/save-purchase-invoice.dto';
import type { ParseBillDto } from './bill-read.dto';
import { BR } from './bill-read.checks';
import { parseBillAsync } from './bill-read.parser';
import type { BrPageRows } from './bill-read.rows';
import { breather, runStepsAsync } from './bill-read.yield';
import { BR_NAME_LETTERS, BrItemIndex, namesDisagree, normaliseBillItemName, sameUnit, type BrCandidate, type BrMatchItem } from './bill-read.match';
import { BillReadLearnRepository } from './bill-read.repository';
import type { BrSheetLine } from './bill-read.sheet';
import { itemOfSheetLine, keyText, withZeros, type BrSheetHow, type BrSheetMatchOptions } from './bill-read.sheet-match';
import { BR_HEADER_KEYS, BR_LINE_KEYS, type BrCell, type BrChargePick, type BrCheck, type BrDrawnCharge, type BrEInvoiceQr, type BrHeaderKey, type BrLayout, type BrLine, type BrLineKey, type BrParsed } from './bill-read.types';

/**
 * OCR "Read bill" (Purchase Entry, menu 24) — POST purchase/bill-read/parse. WRITES NOTHING.
 * Contract: Shared/Prathap/purchase/ocr/build/contract-2026-12-23.md section B; plan section 5.
 *
 * The words of the bill are parsed by pure functions (bill-read.parser.ts). This service adds what needs the books:
 *   supplier   the one given, else the supplier whose GSTIN (master or a bill-from address) the bill prints, else the one whose
 *              name the bill prints (for a look)
 *   duplicate  the same supplier + bill no already entered this year (the save's own test, purchase-invoice.service duplicateOf)
 *   GRNs       how many of the supplier's GRNs wait for a bill (the bill's own grn-lines list)
 *   items      per line, first hit wins: barcode, supplier item code, learned name, similar name among the items this
 *              supplier has sold us (always for a look), else none: the printed name stays and the user picks. No item is created.
 *   tax, unit  the tax rate with the printed GST %, a unit of the item with the printed name
 *   charges    lines printed as charges (but for one an item pick names: an item line), and lines a taught pick names (marked); charges drawn on the Teach, printed outside the
 *              table (drawn); per charge the taught one (TAUGHT), else the one its words name (NAME), else none (NONE)
 * Every read is bound to dto.companyId: items and suppliers of another company are never matched, listed or named.
 */

/** Check codes this service adds to the parser's (bill-read.checks.ts BR). */
export const BR_SVC = {
  /** ERROR / LOOK (purchase.duplicate_bill_mode REFUSE / WARN): the supplier's bill no is already entered. */
  DUPLICATE_BILL: 'BR_DUPLICATE_BILL',
  /** No supplier of this company has the GSTIN the bill prints. */
  SUPPLIER_NOT_FOUND: 'BR_SUPPLIER_NOT_FOUND',
  /** No GSTIN found the supplier; its name on the bill did (for a look). */
  SUPPLIER_BY_NAME: 'BR_SUPPLIER_BY_NAME',
  /** More than one supplier has the GSTIN: pick one. */
  SUPPLIER_AMBIGUOUS: 'BR_SUPPLIER_AMBIGUOUS',
  /** The picked supplier's GSTINs do not include the one on the bill. */
  SUPPLIER_GSTIN_DIFFERS: 'BR_SUPPLIER_GSTIN_DIFFERS',
  /** The printed GST % is not one of our tax rates. */
  GST_RATE_NOT_OURS: 'BR_GST_RATE_NOT_OURS',
  /** The printed GST % is not the item's own tax rate. */
  GST_DIFFERS: 'BR_GST_DIFFERS',
  /** The printed HSN is not the item's. */
  HSN_DIFFERS: 'BR_HSN_DIFFERS',
  /** The printed unit is not a unit of the item: the item's buying unit is offered. */
  UNIT_NOT_ITEMS: 'BR_UNIT_NOT_ITEMS',
  /** A barcode / supplier code on the line belongs to more than one of our items. */
  ITEM_AMBIGUOUS: 'BR_ITEM_AMBIGUOUS',
} as const;

export type BillReadHow = 'BARCODE' | 'CODE' | 'LEARNED' | 'SIMILAR' | 'NONE';
/** TAUGHT = a pick of the supplier's layout (Teach bill layout) names a usable purchase charge; NAME = the charge its words name; NONE = none (the user picks). */
export type BillReadChargeHow = 'TAUGHT' | 'NAME' | 'NONE';
/** What a line of a sheet can also be found by (bill-read.sheet-match.ts): ITEM_CODE = our own code, NAME = exactly the name of one of our items. */
export type BillReadMatchHow = BillReadHow | BrSheetHow;
export type BillSupplierRow = Awaited<ReturnType<typeof supplierRow>>;
export interface BillReadMatch<How extends string = BillReadHow> { itemId: string | null; itemName: string | null; uomId: string | null; taxId: string | null; how: How; candidates: BrCandidate[] }
export interface BillReadAnswer {
  /** how NAME = found by the name printed on the bill (always for a look); nameRead = that name as printed (upper case), or null. */
  supplier: { id: string | null; name: string | null; how: 'GIVEN' | 'GSTIN' | 'NAME' | 'NONE'; gstinRead: string | null; nameRead: string | null };
  duplicate: { piId: string; accYear: string; refno: string } | null;
  waitingGrns: number;
  header: Record<BrHeaderKey, BrCell>;
  lines: { lineNo: number; page: number; cells: Record<BrLineKey, BrCell>; match: BillReadMatch }[];
  /** Charges printed as lines (owner 26-12): out of `lines`, for the bill's Charges. chargeId = the charge taught for the printed
   * name when it is a purchase charge the bill can take (how TAUGHT), else the one purchase charge of the master its words name
   * (chargeByName, how NAME), else null (how NONE): the user picks it. marked = a line read as an item that a taught pick made a charge.
   * pickName = the name, as stored, of the pick that names the row (taughtPick: the first pick of exactly its name, its charge
   * usable or not; else the pick that won by the start of the name), else null: the Teach clears or removes a pick by it.
   * drawn = a charge of a pick with a spot (a box drawn on the Teach, owner 28-12), printed outside the table: found by the pick's
   * words, else in its box (bill-read.drawn.ts); its lineNo follows the table's lines, pickName is that pick's, marked false. */
  charges: { lineNo: number; page: number; name: BrCell; amount: BrCell; chargeId: string | null; chargeName: string | null; how: BillReadChargeHow; marked: boolean; pickName: string | null; drawn: boolean }[];
  /** The charges taught that are in force for this reading (layout.charges given, else the supplier's newest saved layout of either
   * kind; [] = none or no supplier), whatever layout read the bill: the Teach starts from them, also when it starts from a saved layout.
   * A pick's spot (a box drawn on the Teach) comes back with it. */
  chargePicks: BrChargePick[];
  checks: BrCheck[];
  layoutUsed: { id: string; kind: 'PDF' | 'SCAN'; version: number } | 'GENERAL' | 'GIVEN';
  /** What the general reading found, with `charges` = the picks in force for this reading (the Teach starts from them). */
  detectedLayout: BrLayout | null;
  /** The e-invoice QR as decoded. Its signature is not verified (signatureVerified is always false). */
  einvoice: BrEInvoiceQr | null;
}

interface ItemRow { item_id: string; item_name: string; hsn: string | null; tax_id: string | null; tax_pct: Prisma.Decimal | null; purchase_uom_id: string | null }
interface UnitRow { iuc_id: string; item_id: string; unit_name: string | null; unit_alias: string | null; unit_code: string | null; unit_uqc: string | null; is_base: boolean; is_default: boolean }
interface TaxRow { tax_id: string; pct: Prisma.Decimal }

const norm = (s: string) => s.trim().toUpperCase();
const digits = (s: string | null | undefined) => (s ?? '').replace(/\D/g, '');
export const todayIst = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
const NEEDED: BrLineKey[] = ['name', 'qty', 'rate', 'amount'];
const blank = (page: number, key: BrLineKey): BrCell => ({ value: null, raw: '', page, box: null, conf: 0, state: NEEDED.includes(key) ? 'LOOK' : 'OK' });

@Injectable()
export class PurchaseBillReadService {
  constructor(private readonly prisma: PrismaService, private readonly learned: BillReadLearnRepository, private readonly invoices: PurchaseInvoiceService) {}

  private get db(): Tx { return this.prisma as unknown as Tx; }

  async parse(dto: ParseBillDto): Promise<BillReadAnswer> {
    const { companyId, branchId } = dto;
    const { ourGstin, given } = await this.buyerAndSupplier(dto);

    const kind: 'PDF' | 'SCAN' = dto.pages.every((p) => p.source === 'PDF_TEXT') ? 'PDF' : 'SCAN';
    const today = todayIst();
    const rows: BrPageRows[] = [];                                                   // worked out once, also for a second reading by the supplier's layout
    const read = (layout: BrLayout | null, picks: BrChargePick[]) => parseBillAsync(dto.pages, { layout, picks, buyerGstin: ourGstin, today, rows });
    // the picks of the layout tried (Teach) are known before the reading; the supplier's own only once the supplier is
    const tried: BrChargePick[] | null = dto.layout ? picksOf(dto.layout.charges) : null;
    let saved = !dto.layout && given ? await this.learned.activeLayout(companyId, given.sup_id, kind) : null;
    // what `parsed` was read by: a charge drawn on the Teach is found by the reading itself (it counts in the arithmetic)
    let readBy: { layout: BrLayout | null; picks: BrChargePick[] } = { layout: dto.layout ?? saved?.layout ?? null, picks: tried ?? [] };
    let parsed = await read(readBy.layout, readBy.picks);
    const checks: BrCheck[] = [];

    // ── supplier ──
    const supplier = await this.findSupplier({ companyId, given, ourGstin, read: parsed, checks });
    if (!given && supplier.id && !dto.layout) {
      // the supplier is known only now: read again by its saved layout, when it has one that fits
      saved = await this.learned.activeLayout(companyId, supplier.id, kind);
      if (saved) { const again = await read(saved.layout, readBy.picks); if (again.layoutUsed === 'GIVEN') { parsed = again; readBy = { ...readBy, layout: saved.layout }; } else saved = null; }
    }
    const layoutUsed: BillReadAnswer['layoutUsed'] = parsed.layoutUsed === 'GENERAL' ? 'GENERAL' : dto.layout || !saved ? 'GIVEN' : { id: saved.id, kind: saved.kind, version: saved.version };

    // ── duplicate bill, waiting GRNs ──
    const { duplicate, waitingGrns } = await this.knownOfBill({ companyId, branchId, accYear: dto.accYear, supplierId: supplier.id, billNo: parsed.header.billNo.value, checks });

    // ── the charges taught for the supplier (Teach bill layout, owner 26-12): the layout tried, else its newest saved one of either kind ──
    const picks: BrChargePick[] = tried ?? (supplier.id ? await this.learned.layoutCharges(companyId, supplier.id) : []);
    // a box drawn on the Teach (owner 28-12) is looked for by the reading, and an item pick's line gets its qty 1 / rate there:
    // read again by the same layout with the supplier's picks
    if (picks !== readBy.picks && picks.some((p) => p.spot || p.item)) { readBy = { ...readBy, picks }; parsed = await read(readBy.layout, picks); }
    const { lines: readLines, marked } = markPickedCharges(parsed.lines, picks);

    // ── charges printed as lines (and those a pick marks): the bill's Charges, taught or by the purchase charges of the master; the rest are its items ──
    const chargeLines = readLines.filter((l) => l.charge);
    const chargeNos = new Set(chargeLines.map((l) => l.lineNo));
    const charges = await this.chargesOf(chargeLines, parsed.drawn, picks, marked);
    const items: BrParsed = { ...parsed, lines: readLines.filter((l) => !l.charge) };

    // ── items, tax, unit ──
    const { matches } = await this.matchLines(companyId, supplier.id, dto.accYear, items.lines, checks, (page) => dto.pages[page - 1]?.source === 'OCR');

    return {
      supplier, duplicate, waitingGrns,
      header: Object.fromEntries(BR_HEADER_KEYS.map((k) => [k, parsed.header[k]])) as Record<BrHeaderKey, BrCell>,
      lines: items.lines.map((l, i) => ({ lineNo: l.lineNo, page: l.page,
        cells: Object.fromEntries(BR_LINE_KEYS.map((k) => [k, l.cells[k] ?? blank(l.page, k)])) as Record<BrLineKey, BrCell>, match: matches[i] })),
      charges, chargePicks: picks,
      checks: [...parsed.checks.filter((c) => c.lineNo === null || !chargeNos.has(c.lineNo) || (c.code === BR.MINUS_SIGN && c.cells.includes('amount'))), ...checks],
      layoutUsed, detectedLayout: parsed.detectedLayout ? { ...parsed.detectedLayout, charges: picks } : null, einvoice: parsed.einvoice,
    };
  }

  /** The buyer's GSTIN: the branch is this company's; its GSTIN (else the company's) is the buyer on the bill, never the supplier. And the supplier picked by hand. */
  async buyerAndSupplier(dto: { companyId: string; branchId: string; supplierId?: string }): Promise<{ ourGstin: string | null; given: BillSupplierRow | null }> {
    const [branch] = await this.prisma.$queryRaw<{ gstin: string | null }[]>`
      SELECT upper(btrim(COALESCE(NULLIF(btrim(b.br_gstin_no), ''), c.comp_gstin_no))) AS gstin
        FROM public.branch_master b JOIN public.companys c ON c.comp_id = b.br_comp_id
       WHERE b.br_id = ${dto.branchId}::uuid AND b.br_comp_id = ${dto.companyId}::uuid`;
    if (!branch) purNotFound('This branch is not a branch of the company.', PUR.NOT_FOUND, 'branchId');
    return { ourGstin: branch.gstin || null, given: dto.supplierId ? await this.givenSupplier(dto.companyId, dto.supplierId) : null };
  }

  /** The supplier picked by hand: one of this company's reach, never the "supplier not known". */
  async givenSupplier(companyId: string, supplierId: string): Promise<BillSupplierRow> {
    await assertNotUnknownSupplier(this.db, [{ id: supplierId, field: 'supplierId' }]);
    const s = await supplierRow(this.db, supplierId);
    const problem = supplierCompanyProblem(s, companyId, 'supplierId');
    if (problem) purRefuse(problem.message, problem.code, problem.field);
    return s;
  }

  /** The supplier of a bill: the one given, else by the GSTIN it prints, else by its name (for a look). What is doubtful goes to `checks`. */
  async findSupplier(q: { companyId: string; given: BillSupplierRow | null; ourGstin: string | null; read: Pick<BrParsed, 'gstins' | 'einvoice' | 'supplierName'>; checks: BrCheck[];
    /** Read from a sheet: its words for a missing GSTIN; in our own template exactly the supplier's name is enough, unless its GSTIN is nobody's. */ sheet?: 'FILE' | 'TEMPLATE' }): Promise<BillReadAnswer['supplier']> {
    const { companyId, given, ourGstin, read, checks } = q;
    const printed = read.gstins.find((g) => g.role === 'SUPPLIER') ?? null;
    const sureGstin = printed?.valid ? printed.value : !printed && read.einvoice?.sellerGstin && read.einvoice.sellerGstin !== ourGstin ? read.einvoice.sellerGstin : null;
    const nameRead = read.supplierName?.name ?? null;
    const supplier: BillReadAnswer['supplier'] = { id: given?.sup_id ?? null, name: given?.sup_name ?? null, how: given ? 'GIVEN' : 'NONE', gstinRead: printed?.value ?? sureGstin, nameRead };
    const noGstin = q.sheet && !printed ? 'the file has no GSTIN' : 'its GSTIN could not be read';
    let gstinNobodys = false;
    if (!given && sureGstin) {
      const found = await this.activeFirst(await this.suppliersByGstin(companyId, sureGstin));
      if (found.length === 1) {
        supplier.id = found[0].id; supplier.name = found[0].name; supplier.how = 'GSTIN';
      } else if (found.length > 1) {
        checks.push({ code: BR_SVC.SUPPLIER_AMBIGUOUS, level: 'LOOK', lineNo: null, cells: ['gstin'], message: `GSTIN ${sureGstin} is on ${found.length} suppliers (${found.slice(0, 3).map((f) => f.name).join(', ')}${found.length > 3 ? ' …' : ''}). Pick the supplier.` });
      } else gstinNobodys = true;
    }
    // no GSTIN found it (none read, a misread one, or one no supplier of ours has): the name printed on the bill
    if (!given && !supplier.id && read.supplierName && !checks.some((c) => c.code === BR_SVC.SUPPLIER_AMBIGUOUS)) {
      const suppliers = await this.supplierNames(companyId);
      const same = q.sheet === 'TEMPLATE' ? suppliers.filter((s) => norm(s.name).replace(/\s+/g, ' ') === nameRead) : [];
      const m = supplierByName(read.supplierName.rows, suppliers, nameRead);
      if (same.length === 1 && !sureGstin) { supplier.id = same[0].id; supplier.name = same[0].name; supplier.how = 'NAME'; }
      else if (m.kind === 'ONE') {
        supplier.id = m.supplier.id; supplier.name = m.supplier.name; supplier.how = 'NAME';
        checks.push({ code: BR_SVC.SUPPLIER_BY_NAME, level: 'LOOK', lineNo: null, cells: ['gstin'], message: sureGstin
          ? `${m.supplier.name} is taken by the name on the bill (${nameRead}): no supplier has its GSTIN ${sureGstin}. Check the supplier, and add this GSTIN to its master.`
          : `${m.supplier.name} is taken by the name on the bill (${nameRead}): ${noGstin}. Check the supplier.` });
        gstinNobodys = false;
      } else if (m.kind === 'MANY') {
        checks.push({ code: BR_SVC.SUPPLIER_AMBIGUOUS, level: 'LOOK', lineNo: null, cells: ['gstin'],
          message: `The name on the bill (${nameRead}) fits ${m.suppliers.length} suppliers (${m.suppliers.slice(0, 3).map((f) => f.name).join(', ')}${m.suppliers.length > 3 ? ' …' : ''}). Pick the supplier.` });
        gstinNobodys = false;
      } else if (!sureGstin) {
        checks.push({ code: BR_SVC.SUPPLIER_NOT_FOUND, level: 'LOOK', lineNo: null, cells: ['gstin'],
          message: `The bill is from ${nameRead}, which is not one of our suppliers (${noGstin}). Pick the supplier, or add it in the Supplier master.` });
      }
    }
    if (gstinNobodys) {
      checks.push({ code: BR_SVC.SUPPLIER_NOT_FOUND, level: 'LOOK', lineNo: null, cells: ['gstin'], message: `${nameRead ? `${nameRead}: no supplier` : 'No supplier'} has GSTIN ${sureGstin}. Pick the supplier, or add this GSTIN to its master.` });
    }
    if (given && sureGstin) {
      const theirs = await this.suppliersByGstin(companyId, sureGstin);
      if (!theirs.some((t) => t.id.toLowerCase() === given.sup_id.toLowerCase())) {
        checks.push({ code: BR_SVC.SUPPLIER_GSTIN_DIFFERS, level: 'LOOK', lineNo: null, cells: ['gstin'], message: `The bill prints GSTIN ${sureGstin}, which is not one of ${given.sup_name}'s.` });
      }
    }
    return supplier;
  }

  /** What the books know of the bill: the same supplier bill no already entered, and the supplier's GRNs that wait for a bill. */
  async knownOfBill(q: { companyId: string; branchId: string; accYear: string; supplierId: string | null; billNo: BrCell['value']; checks: BrCheck[] }): Promise<Pick<BillReadAnswer, 'duplicate' | 'waitingGrns'>> {
    const { companyId, branchId, accYear, supplierId, checks } = q;
    let duplicate: BillReadAnswer['duplicate'] = null;
    let waitingGrns = 0;
    const billNo = typeof q.billNo === 'string' ? q.billNo : null;
    if (supplierId) {
      if (billNo) {
        const dup = await this.duplicateOf(companyId, supplierId, billNo, accYear);
        if (dup) {
          duplicate = { piId: dup.pi_id, accYear: dup.pi_acc_year, refno: dup.pi_refno };
          const settings = await loadPurchaseSettings(this.db, companyId, branchId);
          checks.push({ code: BR_SVC.DUPLICATE_BILL, level: settings.duplicateBillMode === 'WARN' ? 'LOOK' : 'ERROR', lineNo: null, cells: ['billNo'],
            message: `Supplier invoice ${billNo} is already entered as ${dup.pi_refno}${dup.br ? ` (${dup.br})` : ''}.` });
        }
      }
      const pending = await this.invoices.grnLines({ companyId, branchId, supplierId } as GrnLinesQueryDto) as { grnId: string; isUnknownSupplier: boolean }[];
      waitingGrns = new Set(pending.filter((l) => !l.isUnknownSupplier).map((l) => l.grnId)).size;
    }
    return { duplicate, waitingGrns };
  }

  /** The charge lines (and the drawn charges) with the purchase charge each stands for: the taught one, else the one its words name. */
  async chargesOf(chargeLines: BrLine[], drawn: BrDrawnCharge[], picks: BrChargePick[], marked: Set<number>): Promise<BillReadAnswer['charges']> {
    const printedName = (l: BrLine) => String(l.cells.name?.value ?? '');
    const pickedIds = [...new Set([...chargeLines.flatMap((l) => chargePicksFor(printedName(l), picks).found).map((f) => f.pick), ...drawn.map((d) => d.pick)]
      .map((p) => p.chargeId?.toLowerCase()).filter((id): id is string => !!id))];
    const usable = pickedIds.length ? await this.usableCharges(pickedIds) : [];
    const taught = chargeLines.map((l) => taughtPick(printedName(l), picks, usable));
    // a drawn charge is its own pick's: TAUGHT when the pick names a usable purchase charge
    const drawnTaught = drawn.map((d) => { const id = d.pick.chargeId?.toLowerCase(); return id ? usable.find((c) => c.id.toLowerCase() === id) ?? null : null; });
    const master = taught.some((t) => !t.charge) || drawnTaught.some((t) => !t) ? await this.purchaseCharges() : [];
    const charges: BillReadAnswer['charges'] = chargeLines.map((l, i) => {
      const fit = taught[i].charge ?? chargeByName(printedName(l), master);
      return { lineNo: l.lineNo, page: l.page, name: l.cells.name ?? blank(l.page, 'name'), amount: l.cells.amount ?? blank(l.page, 'amount'),
        chargeId: fit?.id ?? null, chargeName: fit?.name ?? null, how: taught[i].charge ? 'TAUGHT' : fit ? 'NAME' : 'NONE', marked: marked.has(l.lineNo), pickName: taught[i].pickName, drawn: false };
    });
    drawn.forEach((d, i) => {
      const fit = drawnTaught[i] ?? chargeByName(String(d.name.value ?? d.pick.name), master);
      charges.push({ lineNo: d.lineNo, page: d.page, name: d.name, amount: d.amount, chargeId: fit?.id ?? null, chargeName: fit?.name ?? null,
        how: drawnTaught[i] ? 'TAUGHT' : fit ? 'NAME' : 'NONE', marked: false, pickName: d.pick.name, drawn: true });
    });
    return charges;
  }

  /** The live suppliers within the company's reach that carry the GSTIN: on the master (findGstinHolders), or on a bill-from address (as supplierBillFrom reads them). */
  private async suppliersByGstin(companyId: string, gstin: string): Promise<{ id: string; name: string }[]> {
    const holders = (await findGstinHolders(this.prisma, { gstin, companyId })).filter((h) => h.kind === 'SUPPLIER').map((h) => ({ id: h.id, name: h.name }));
    const byAddress = await this.prisma.$queryRaw<{ id: string; name: string }[]>`
      SELECT DISTINCT s.sup_id AS id, s.sup_name AS name
        FROM accounts.acc_ship_addrs a JOIN purchase.suppliers s ON s.sup_id = a.saa_ledger_id
       WHERE upper(btrim(a.saa_gstin)) = ${norm(gstin)} AND a.saa_addr_type IN ('BILL_TO', 'BOTH', 'BILLING') AND a.saa_is_active AND NOT a.saa_is_deleted
         AND NOT s.sup_is_deleted AND (s.sup_company_id IS NULL OR s.sup_company_id = ${companyId}::uuid)`;
    const out = [...holders];
    for (const b of byAddress) if (!out.some((o) => o.id.toLowerCase() === b.id.toLowerCase())) out.push(b);
    return out;
  }

  /** The purchase charges a supplier's bill can carry: switched on, purchase or both, added to the bill (not a deduction), on the bill. */
  private async purchaseCharges(): Promise<{ id: string; name: string }[]> {
    return this.prisma.$queryRaw<{ id: string; name: string }[]>`
      SELECT c.chg_id::text AS id, c.chg_name AS name
        FROM public.charge_master c
       WHERE c.chg_is_active AND NOT COALESCE(c.chg_is_deleted, false) AND c.chg_module IN ('P', 'B') AND c.chg_type = 'ADD' AND COALESCE(c.chg_on_bill, true)`;
  }

  /**
   * Of these charge ids, the purchase charges the bill can take now: the set Purchase Entry's charge picker offers (grid 82
   * with imodule_name P: switched on, not deleted, purchase or both). charge_master is one list for every company (no
   * company column), so every such charge is within the company's reach. A deduction or an off-bill charge counts too: the
   * owner picked it.
   */
  private async usableCharges(ids: string[]): Promise<{ id: string; name: string }[]> {
    return this.prisma.$queryRaw<{ id: string; name: string }[]>`
      SELECT c.chg_id::text AS id, c.chg_name AS name
        FROM public.charge_master c
       WHERE c.chg_id = ANY(${ids}::uuid[]) AND c.chg_is_active AND NOT c.chg_is_deleted AND c.chg_module IN ('P', 'B')`;
  }

  /** This company's live suppliers (and the shared ones), not the "supplier not known" placeholder of any company: to find one by its printed name. */
  private async supplierNames(companyId: string): Promise<{ id: string; name: string }[]> {
    return this.prisma.$queryRaw<{ id: string; name: string }[]>`
      SELECT s.sup_id AS id, s.sup_name AS name
        FROM purchase.suppliers s
       WHERE NOT s.sup_is_deleted AND s.sup_is_active AND (s.sup_company_id IS NULL OR s.sup_company_id = ${companyId}::uuid)
         AND NOT EXISTS (SELECT 1 FROM public.app_setting_value v
                          WHERE v.asv_setting_key = ${GRN_UNKNOWN_SUPPLIER_KEY} AND NOT v.asv_is_deleted AND lower(btrim(v.asv_value)) = lower(s.sup_id::text))`;
  }

  /** Several suppliers with one GSTIN: those switched on, when there are any (a switched-off copy does not make the right one doubtful). */
  private async activeFirst(found: { id: string; name: string }[]): Promise<{ id: string; name: string }[]> {
    if (found.length < 2) return found;
    const rows = await this.prisma.$queryRaw<{ id: string }[]>`
      SELECT sup_id AS id FROM purchase.suppliers WHERE sup_id = ANY(${found.map((f) => f.id)}::uuid[]) AND sup_is_active`;
    const on = new Set(rows.map((r) => r.id.toLowerCase()));
    return on.size ? found.filter((f) => on.has(f.id.toLowerCase())) : found;
  }

  /** The bill this supplier invoice no is already entered as: the save's own test (PurchaseInvoiceService.duplicateOf — R1 / P17: company-wide, every branch, the year, not cancelled). */
  private async duplicateOf(companyId: string, supplierId: string, billNo: string, accYear: string) {
    const rows = await this.prisma.$queryRaw<{ pi_id: string; pi_acc_year: string; pi_refno: string; br: string | null }[]>`
      SELECT pi.pi_id, btrim(pi.pi_acc_year) AS pi_acc_year, pi.pi_refno, b.br_name AS br FROM purchase.pur_invoice pi
        LEFT JOIN public.branch_master b ON b.br_id = pi.pi_branch_id
       WHERE pi.pi_company_id = ${companyId}::uuid AND pi.pi_supplier_id = ${supplierId}::uuid
         AND upper(trim(pi.pi_supplier_inv_no)) = upper(trim(${billNo}))
         AND pi.pi_acc_year = ${accYear}::bpchar AND pi.pi_is_deleted = false AND pi.pi_status <> 'CANCELLED'
       LIMIT 1`;
    return rows[0] ?? null;
  }

  /** Per line: barcode → supplier item code → learned name → similar name → none; then the tax rate and the unit. */
  async matchLines(companyId: string, supplierId: string | null, accYear: string, lines: BrLine[], checks: BrCheck[], ocrPage: (page: number) => boolean): Promise<{ matches: BillReadMatch[]; itemGst: (number | null)[]; itemHsn: (string | null)[] }>;
  /**
   * The lines of a sheet: found by other steps (bill-read.sheet-match.ts), the rest is the same. `itemGst`, `itemHsn` = the GST % and the HSN of each line's item.
   * `checks` are all the checks of the sheet: a name that one of them doubts stays for a look.
   */
  async matchLines(companyId: string, supplierId: string | null, accYear: string, lines: BrSheetLine[], checks: BrCheck[], ocrPage: (page: number) => boolean, sheet: BrSheetMatchOptions): Promise<{ matches: BillReadMatch<BillReadMatchHow>[]; itemGst: (number | null)[]; itemHsn: (string | null)[] }>;
  async matchLines(companyId: string, supplierId: string | null, accYear: string, lines: (BrLine | BrSheetLine)[], checks: BrCheck[], ocrPage: (page: number) => boolean, sheet?: BrSheetMatchOptions): Promise<{ matches: BillReadMatch<BillReadMatchHow>[]; itemGst: (number | null)[]; itemHsn: (string | null)[] }> {
    const sheetLines = sheet ? (lines as BrSheetLine[]) : [];
    const text = (l: BrLine, k: BrLineKey): string | null => { const v = l.cells[k]?.value; return typeof v === 'string' && v.trim() ? v.trim() : null; };
    const number = (l: BrLine, k: BrLineKey): number | null => { const v = l.cells[k]?.value; return typeof v === 'number' ? v : null; };
    const barcodes = [...new Set(lines.map((l) => text(l, 'barcode')).filter((v): v is string => !!v).concat(sheetLines.flatMap((l) => withZeros(l, 'barcode', sheet!.csv))))];
    const codes = [...new Set(lines.map((l) => text(l, 'code')).filter((v): v is string => !!v).map(norm).concat(sheetLines.flatMap((l) => withZeros(l, 'code', sheet!.csv))))];
    const names = lines.map((l) => { const n = text(l, 'name'); return n ? normaliseBillItemName(n).slice(0, BR_NAME_LETTERS) || null : null; });

    // 1 barcode: the item's own, or the supplier's barcode for it
    const byBarcode = new Map<string, Set<string>>();
    if (barcodes.length) {
      const rows = await this.prisma.$queryRaw<{ code: string; item_id: string }[]>`
        SELECT btrim(im.item_default_barcode) AS code, im.item_id FROM inventory.item_master im
         WHERE btrim(im.item_default_barcode) = ANY(${barcodes}::text[]) AND NOT im.item_is_deleted AND im.item_is_active
           AND (im.item_company_id IS NULL OR im.item_company_id = ${companyId}::uuid)
        UNION
        SELECT btrim(psi.psi_supplier_barcode), psi.psi_item_id FROM purchase.pur_supplier_item psi
          JOIN inventory.item_master im ON im.item_id = psi.psi_item_id
         WHERE ${supplierId}::uuid IS NOT NULL AND psi.psi_supplier_id = ${supplierId}::uuid AND btrim(psi.psi_supplier_barcode) = ANY(${barcodes}::text[])
           AND psi.psi_is_active AND NOT psi.psi_is_deleted AND (psi.psi_company_id IS NULL OR psi.psi_company_id = ${companyId}::uuid)
           AND NOT im.item_is_deleted AND im.item_is_active AND (im.item_company_id IS NULL OR im.item_company_id = ${companyId}::uuid)`;
      for (const r of rows) (byBarcode.get(r.code) ?? byBarcode.set(r.code, new Set()).get(r.code)!).add(r.item_id);
    }
    // 2 the supplier's own code for the item (Supplier–Item map)
    const byCode = new Map<string, Set<string>>();
    if (sheet?.template && codes.length) {
      // our template asks for OUR item code, never the supplier's
      const rows = await this.prisma.$queryRaw<{ code: string; item_id: string }[]>`
        SELECT k.code, im.item_id FROM unnest(${codes}::text[]) AS k(code) JOIN inventory.item_master im ON lower(im.item_code) = lower(k.code)
         WHERE NOT im.item_is_deleted AND im.item_is_active AND (im.item_company_id IS NULL OR im.item_company_id = ${companyId}::uuid)`;
      for (const r of rows) (byCode.get(r.code) ?? byCode.set(r.code, new Set()).get(r.code)!).add(r.item_id);
    } else if (supplierId && codes.length) {
      const rows = await this.prisma.$queryRaw<{ code: string; item_id: string }[]>`
        SELECT upper(btrim(psi.psi_supplier_item_code)) AS code, psi.psi_item_id AS item_id FROM purchase.pur_supplier_item psi
          JOIN inventory.item_master im ON im.item_id = psi.psi_item_id
         WHERE psi.psi_supplier_id = ${supplierId}::uuid AND upper(btrim(psi.psi_supplier_item_code)) = ANY(${codes}::text[])
           AND psi.psi_is_active AND NOT psi.psi_is_deleted AND (psi.psi_company_id IS NULL OR psi.psi_company_id = ${companyId}::uuid)
           AND NOT im.item_is_deleted AND im.item_is_active AND (im.item_company_id IS NULL OR im.item_company_id = ${companyId}::uuid)`;
      for (const r of rows) (byCode.get(r.code) ?? byCode.set(r.code, new Set()).get(r.code)!).add(r.item_id);
    }
    // 3 learned names (nothing until the OCR migration: bill-read.repository.ts)
    const learnedRows = supplierId ? await this.learned.learnedNames(companyId, supplierId, [...new Set(names.filter((n): n is string => !!n))]) : [];
    const byLearned = new Map(learnedRows.map((r) => [r.nameNorm, r]));
    // a sheet only: exactly the name of one of our items, whoever sold it to us
    const byName = new Map<string, Set<string>>();
    const exact = [...new Set(sheetLines.map((l) => keyText(l, 'name')).filter((v): v is string => !!v))];
    if (exact.length) {
      const rows = await this.prisma.$queryRaw<{ name: string; item_id: string }[]>`
        SELECT k.name, im.item_id FROM unnest(${exact}::text[]) AS k(name) JOIN inventory.item_master im ON lower(im.item_name_en) = lower(k.name)
         WHERE NOT im.item_is_deleted AND im.item_is_active AND (im.item_company_id IS NULL OR im.item_company_id = ${companyId}::uuid)`;
      for (const r of rows) (byName.get(r.name) ?? byName.set(r.name, new Set()).get(r.name)!).add(r.item_id);
    }
    // 4 the items this supplier has sold us (bills of this year and the last, not cancelled) or is mapped to (every posted bill
    //   maps its items, so an older bill adds nothing). At most 5000: those bought last come first.
    const [, y] = /^(\d{4})-\d{4}$/.exec(accYear) ?? [];
    const years = y ? [accYear, `${Number(y) - 1}-${y}`] : [accYear];
    let theirs: BrMatchItem[] = [];
    if (supplierId) {
      const rows = await this.prisma.$queryRaw<{ item_id: string; item_name: string; hsn: string | null; pct: Prisma.Decimal | null; mrp: Prisma.Decimal | null }[]>`
        WITH sold AS (
          SELECT pii.pii_item_id AS item_id, (array_agg(pii.pii_mrp ORDER BY pi.pi_doc_date DESC, pi.pi_created_on DESC, pii.pii_line_no DESC, pii.pii_id DESC))[1] AS mrp, max(pi.pi_doc_date) AS last_on
            FROM purchase.pur_invoice pi JOIN purchase.pur_invoice_item pii ON pii.pii_pi_id = pi.pi_id AND pii.pii_acc_year = pi.pi_acc_year
           WHERE pi.pi_acc_year = ANY(${years}::bpchar[]) AND pii.pii_acc_year = ANY(${years}::bpchar[])
             AND pi.pi_company_id = ${companyId}::uuid AND pi.pi_supplier_id = ${supplierId}::uuid AND NOT pi.pi_is_deleted AND pi.pi_status <> 'CANCELLED' AND NOT pii.pii_is_deleted
           GROUP BY pii.pii_item_id
          UNION ALL
          SELECT psi.psi_item_id, NULL::numeric, NULL::date FROM purchase.pur_supplier_item psi
           WHERE psi.psi_supplier_id = ${supplierId}::uuid AND psi.psi_is_active AND NOT psi.psi_is_deleted AND (psi.psi_company_id IS NULL OR psi.psi_company_id = ${companyId}::uuid))
        SELECT im.item_id, im.item_name_en AS item_name, NULLIF(btrim(im.item_hsn_code), '') AS hsn, t.tax_rate_perc AS pct, max(s.mrp) AS mrp
          FROM sold s JOIN inventory.item_master im ON im.item_id = s.item_id
          LEFT JOIN inventory.tax_rate_master t ON t.tax_id = im.item_default_tax_id
         WHERE NOT im.item_is_deleted AND im.item_is_active AND (im.item_company_id IS NULL OR im.item_company_id = ${companyId}::uuid)
         GROUP BY im.item_id, im.item_name_en, im.item_hsn_code, t.tax_rate_perc
         ORDER BY max(s.last_on) DESC NULLS LAST, im.item_id
         LIMIT 5000`;
      theirs = rows.map((r) => ({ itemId: r.item_id, itemName: r.item_name, hsn: r.hsn, gstPct: r.pct === null ? null : Number(r.pct), mrp: r.mrp === null ? null : Number(r.mrp) }));
    }

    const breathe = breather();
    const index = await runStepsAsync(BrItemIndex.build(theirs), breathe);
    const looks = new Set<number>();                                                 // lines of a sheet whose item must be looked at
    const itemOf = (l: BrLine, i: number): BillReadMatch<BillReadMatchHow> => {
      const none: BillReadMatch<BillReadMatchHow> = { itemId: null, itemName: null, uomId: null, taxId: null, how: 'NONE', candidates: [] };
      const one = (set: Set<string> | undefined, how: BillReadHow, what: string): BillReadMatch<BillReadMatchHow> | null => {
        if (!set?.size) return null;
        if (set.size > 1) { checks.push({ code: BR_SVC.ITEM_AMBIGUOUS, level: 'LOOK', lineNo: l.lineNo, cells: ['name'], message: `Line ${l.lineNo}: ${what} is on ${set.size} of our items. Pick the item.` }); return null; }
        return { ...none, itemId: [...set][0], how };
      };
      const bc = text(l, 'barcode'), cd = text(l, 'code'), nm = names[i];
      if (sheet) {
        const known = nm ? byLearned.get(nm) : undefined;
        const got = itemOfSheetLine(l as BrSheetLine, { barcode: byBarcode, code: byCode, name: byName }, known?.itemId ?? null, sheet, checks);
        if (got) { if (got.look) looks.add(l.lineNo); return { ...none, itemId: got.itemId, uomId: got.how === 'LEARNED' ? known?.uomId ?? null : null, how: got.how }; }
        // our template asks for the exact name: a similar one is only offered
        if (sheet.template && nm) return { ...none, candidates: index.rank({ name: nm, hsn: text(l, 'hsn'), gstPct: number(l, 'gst'), mrp: number(l, 'mrp') }).candidates };
      }
      const hit = sheet ? null : (bc ? one(byBarcode.get(bc), 'BARCODE', `barcode ${bc}`) : null) ?? (cd ? one(byCode.get(norm(cd)), 'CODE', `the supplier's code ${cd}`) : null);
      if (hit) return hit;
      const learnt = nm && !sheet ? byLearned.get(nm) : undefined;
      if (learnt) return { ...none, itemId: learnt.itemId, uomId: learnt.uomId, how: 'LEARNED' };
      if (!nm) return none;
      const ranked = index.rank({ name: nm, hsn: text(l, 'hsn'), gstPct: number(l, 'gst'), mrp: number(l, 'mrp') });
      return ranked.pick ? { ...none, itemId: ranked.pick.itemId, how: 'SIMILAR', candidates: ranked.candidates } : { ...none, candidates: ranked.candidates };
    };
    const out: BillReadMatch<BillReadMatchHow>[] = [];
    for (let i = 0; i < lines.length; i++) { out.push(itemOf(lines[i], i)); await breathe(); }

    // the facts of the matched items (still bound to the company, still switched on)
    const ids = [...new Set(out.map((m) => m.itemId).filter((v): v is string => !!v))];
    const items = new Map<string, ItemRow>();
    const units = new Map<string, UnitRow[]>();
    const buyUom = new Map<string, string>();
    if (ids.length) {
      const rows = await this.prisma.$queryRaw<ItemRow[]>`
        SELECT im.item_id, im.item_name_en AS item_name, NULLIF(btrim(im.item_hsn_code), '') AS hsn, im.item_default_tax_id AS tax_id, t.tax_rate_perc AS tax_pct, im.item_purchase_uom_id AS purchase_uom_id
          FROM inventory.item_master im LEFT JOIN inventory.tax_rate_master t ON t.tax_id = im.item_default_tax_id
         WHERE im.item_id = ANY(${ids}::uuid[]) AND NOT im.item_is_deleted AND im.item_is_active AND (im.item_company_id IS NULL OR im.item_company_id = ${companyId}::uuid)`;
      for (const r of rows) items.set(r.item_id, r);
      const us = await this.prisma.$queryRaw<UnitRow[]>`
        SELECT iuc.iuc_id, iuc.iuc_item_id AS item_id, u.unit_name, u.unit_alias, u.unit_code, u.unit_uqc::text AS unit_uqc, iuc.iuc_is_base_unit AS is_base, COALESCE(iuc.iuc_is_default_unit, false) AS is_default
          FROM inventory.item_unit_conversion iuc LEFT JOIN inventory.item_unit_master u ON u.unit_id = iuc.iuc_unit_id
         WHERE iuc.iuc_item_id = ANY(${ids}::uuid[]) AND NOT iuc.iuc_is_deleted AND COALESCE(iuc.iuc_is_active, true)
         ORDER BY iuc.iuc_unit_slno`;
      for (const u of us) (units.get(u.item_id) ?? units.set(u.item_id, []).get(u.item_id)!).push(u);
      if (supplierId) {
        const bs = await this.prisma.$queryRaw<{ item_id: string; uom: string }[]>`
          SELECT psi_item_id AS item_id, psi_buy_uom_id AS uom FROM purchase.pur_supplier_item
           WHERE psi_supplier_id = ${supplierId}::uuid AND psi_item_id = ANY(${ids}::uuid[]) AND psi_buy_uom_id IS NOT NULL AND psi_is_active AND NOT psi_is_deleted
             AND (psi_company_id IS NULL OR psi_company_id = ${companyId}::uuid)
           ORDER BY psi_company_id NULLS LAST`;
        for (const b of bs) if (!buyUom.has(b.item_id)) buyUom.set(b.item_id, b.uom);
      }
    }
    const taxes = await this.prisma.$queryRaw<TaxRow[]>`
      SELECT tax_id, tax_rate_perc AS pct FROM inventory.tax_rate_master
       WHERE tax_is_active AND NOT tax_is_deleted ORDER BY (tax_taxability = 'TAXABLE') DESC, tax_sort_order, tax_name`;

    // a name of a sheet that is doubtful for another reason ("may be a total") stays so when its item is found
    if (sheet) for (const c of checks) if (c.lineNo !== null && c.cells.includes('name')) looks.add(c.lineNo);
    const itemGst: (number | null)[] = lines.map(() => null);
    const itemHsn: (string | null)[] = lines.map(() => null);
    lines.forEach((l, i) => {
      const m = out[i];
      const nameCell = l.cells.name;
      const item = m.itemId ? items.get(m.itemId) : undefined;
      if (!item) {
        out[i] = { itemId: null, itemName: null, uomId: null, taxId: null, how: 'NONE', candidates: m.candidates };
        if (nameCell && nameCell.state === 'OK') nameCell.state = 'LOOK';            // no item yet: the user picks one
        return;
      }
      m.itemName = item.item_name;
      // a learned name read from a picture stays for a look: a dropped pack size ("… 150 g") would land on the learned item of another size
      // a supplier code read from a picture has no check digit: one wrong character is another item's code, and only the printed name can tell
      const printedName = text(l, 'name');
      const wrongCode = m.how === 'CODE' && ocrPage(l.page) && !!printedName && namesDisagree(printedName, item.item_name);
      const unsure = m.how === 'SIMILAR' || wrongCode || looks.has(l.lineNo) || (m.how === 'LEARNED' && ocrPage(l.page));
      if (nameCell) nameCell.state = unsure ? (nameCell.state === 'ERROR' ? 'ERROR' : 'LOOK') : 'OK';

      // tax: the rate the bill prints; the item's own when the bill prints none
      const gst = number(l, 'gst');
      const own = item.tax_pct === null ? null : Number(item.tax_pct);
      itemGst[i] = own;
      itemHsn[i] = digits(item.hsn);
      if (gst === null) m.taxId = item.tax_id;
      else if (own !== null && own === gst) m.taxId = item.tax_id;
      else {
        const rate = taxes.find((t) => Number(t.pct) === gst);
        m.taxId = rate?.tax_id ?? null;
        const cell = l.cells.gst;
        if (cell && cell.state === 'OK') cell.state = 'LOOK';
        if (!rate) checks.push({ code: BR_SVC.GST_RATE_NOT_OURS, level: 'LOOK', lineNo: l.lineNo, cells: ['gst'], message: `Line ${l.lineNo}: GST ${gst} % is not one of our tax rates.` });
        else if (own !== null) checks.push({ code: BR_SVC.GST_DIFFERS, level: 'LOOK', lineNo: l.lineNo, cells: ['gst'], message: `Line ${l.lineNo}: the bill says GST ${gst} %, ${item.item_name} is kept at ${own} %.` });
      }
      // HSN: the item's agrees (one is the start of the other) → sure; else for a look
      const hsnCell = l.cells.hsn, hsn = digits(text(l, 'hsn')), ours = digits(item.hsn);
      if (hsnCell && hsn && ours) {
        if (hsn.startsWith(ours) || ours.startsWith(hsn)) {
          if (hsnCell.state === 'LOOK' && m.how !== 'SIMILAR' && !wrongCode && !looks.has(l.lineNo)) {
            hsnCell.state = 'OK';
            // the 0 put in front of a sheet's HSN is proved by the item
            const said = sheet ? checks.findIndex((c) => c.lineNo === l.lineNo && c.cells[0] === 'hsn') : -1;
            if (said >= 0) checks.splice(said, 1);
          }
        } else { if (hsnCell.state === 'OK') hsnCell.state = 'LOOK'; checks.push({ code: BR_SVC.HSN_DIFFERS, level: 'LOOK', lineNo: l.lineNo, cells: ['hsn'], message: `Line ${l.lineNo}: the bill says HSN ${hsn}, ${item.item_name} is kept under ${ours}.` }); }
      }
      // unit: the item's unit with the printed name; else what was learned / the supplier's buying unit / the item's purchase unit / its default / its base
      const mine = units.get(item.item_id) ?? [];
      const printedUnit = text(l, 'unit');
      const byName = printedUnit ? mine.find((u) => sameUnit(printedUnit, [u.unit_name, u.unit_alias, u.unit_code, u.unit_uqc])) : undefined;
      const has = (id: string | null | undefined) => (id && mine.some((u) => u.iuc_id === id) ? id : null);
      const fallback = has(m.uomId) ?? has(buyUom.get(item.item_id)) ?? has(item.purchase_uom_id) ?? mine.find((u) => u.is_default)?.iuc_id ?? mine.find((u) => u.is_base)?.iuc_id ?? mine[0]?.iuc_id ?? null;
      m.uomId = byName?.iuc_id ?? fallback;
      if (printedUnit && !byName) {
        const cell = l.cells.unit;
        if (cell && cell.state === 'OK') cell.state = 'LOOK';
        const used = mine.find((u) => u.iuc_id === fallback);
        checks.push({ code: BR_SVC.UNIT_NOT_ITEMS, level: 'LOOK', lineNo: l.lineNo, cells: ['unit'], message: `Line ${l.lineNo}: ${printedUnit} is not a unit of ${item.item_name}${used?.unit_name ? `; ${used.unit_name} is offered` : ''}.` });
      }
    });
    return { matches: out, itemGst, itemHsn };
  }
}
