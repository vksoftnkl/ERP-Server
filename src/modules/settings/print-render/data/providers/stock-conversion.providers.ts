import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../../database/prisma/prisma.service';
import { loadRights, NO_RIGHTS } from '../../../../../common/posting/rights';
import { StockConversionService } from '../../../../stocks/stock-conversion/stock-conversion.service';
import { STOCK_CONVERSION_MENU_ID } from '../../../../stocks/stock-conversion/stock-conversion.constants';
import type { ScvDocument } from '../../../../stocks/stock-conversion/stock-conversion.present';
import { PrintDataProvider, PrintRow, ProviderRequest } from '../print-data-provider.types';
import { requireDocument } from './provider.utils';
import { dmyText, istText, qtyText, RenderMemo, UUID } from './print-text.utils';

/**
 * Kit phase 1 B1 (plan §9.3 item 6): the datasets of print purpose STOCK_CONVERSION (Ctrl+P on a
 * Make / Break, menu 43): stock.conversion.header (one) · .items · .inputs · .scrap · .cost.
 * docId = scv_id, accYear = scv_acc_year. VIEW + PRINT on menu 43, else the render is refused with
 * the right named. The rows come from the entry's own /get (StockConversionService.document), so a
 * print and the screen read the same figures; every figure is w/o GST. Money and quantities are
 * numbers AND `*_text`; dates dd-MM-yyyy; times IST 12-hour.
 */

const TITLE_TEXT: Record<string, string> = { REPACK: 'Repack', MAKE: 'Make', BREAK: 'Break' };
const money = (v: number | null | undefined): number => Math.round((v ?? 0) * 100) / 100;
const dash = (iso: string | null | undefined): string => dmyText(iso ?? null).replace(/\//g, '-');

export interface ScvPrintData {
  head: PrintRow;
  items: PrintRow[];
  inputs: PrintRow[];
  scrap: PrintRow[];
  cost: PrintRow[];
}

@Injectable()
export class ScvPrintSource {
  private readonly memo = new RenderMemo<ScvPrintData>(0);

  constructor(
    private readonly prisma: PrismaService,
    private readonly conversions: StockConversionService,
  ) {}

  async data(request: ProviderRequest, code: string): Promise<ScvPrintData> {
    const { docId, accYear } = requireDocument(request, code);
    const { companyId, userId } = request.context;
    return this.memo.get(`${companyId}|${docId}|${accYear}|${userId ?? ''}`, async () => {
      const rights = userId && UUID.test(userId) ? await loadRights(this.prisma, userId, STOCK_CONVERSION_MENU_ID) : { ...NO_RIGHTS };
      for (const right of ['view', 'print'] as const) {
        if (!rights[right]) {
          throw new Error(`This user may not print stock conversions (menu ${STOCK_CONVERSION_MENU_ID}: um_can_${right} is not granted).`);
        }
      }
      const [found] = await this.prisma.$queryRaw<Array<{ ok: boolean }>>`
        SELECT true AS "ok" FROM stock.stock_conversion
         WHERE scv_id = ${docId}::uuid AND scv_acc_year = ${accYear}::bpchar
           AND scv_company_id = ${companyId}::uuid AND scv_is_deleted = false`;
      if (!found) {
        throw new Error(`No stock conversion ${docId} in this company for ${accYear}.`);
      }
      const doc = await this.conversions.document(this.prisma, docId, accYear);
      const [company] = await this.prisma.$queryRaw<
        Array<{ comp_name: string | null; comp_addr1: string | null; comp_addr2: string | null; comp_city: string | null; comp_gstin_no: string | null; br_name: string | null; prepared_by: string | null; printed_by: string | null }>
      >`
        SELECT c.comp_name, c.comp_addr1, c.comp_addr2, c.comp_city, c.comp_gstin_no, b.br_name,
               (SELECT COALESCE(NULLIF(btrim(u.usr_display_name), ''), u.usr_login_name) FROM public.user_master u
                 WHERE u.usr_id::text = h.scv_created_by) AS prepared_by,
               (SELECT COALESCE(NULLIF(btrim(u.usr_display_name), ''), u.usr_login_name) FROM public.user_master u
                 WHERE u.usr_id::text = ${userId ?? ''}) AS printed_by
          FROM stock.stock_conversion h
          JOIN public.companys c ON c.comp_id = h.scv_company_id
          LEFT JOIN public.branch_master b ON b.br_id = h.scv_branch_id
         WHERE h.scv_id = ${docId}::uuid AND h.scv_acc_year = ${accYear}::bpchar`;
      return scvPrintRows(doc, {
        companyName: company?.comp_name ?? '',
        companyAddress: [company?.comp_addr1, company?.comp_addr2, company?.comp_city].filter((x) => x && x.trim()).join(', '),
        companyGstin: company?.comp_gstin_no ?? '',
        branchName: company?.br_name ?? '',
        preparedBy: company?.prepared_by ?? '',
        printedBy: company?.printed_by ?? '',
        at: new Date(),
      });
    });
  }
}

/** The five datasets from the document (pure, pinned by the spec). */
export function scvPrintRows(
  doc: ScvDocument,
  ctx: { companyName: string; companyAddress: string; companyGstin: string; branchName: string; preparedBy: string; printedBy: string; at: Date },
): ScvPrintData {
  const h = doc.header;
  const t = doc.totals;
  const make = h.mode === 'MAKE';
  const head: PrintRow = {
    company_name: ctx.companyName,
    company_address: ctx.companyAddress,
    company_gstin: ctx.companyGstin,
    branch_name: ctx.branchName,
    doc_title: `Stock Conversion — ${TITLE_TEXT[h.title] ?? h.title}`,
    title: TITLE_TEXT[h.title] ?? h.title,
    mode: h.mode,
    refno: h.refno ?? '',
    doc_date: dash(h.docDate),
    status: h.status ?? '',
    to_godown: h.toGodownName ?? '',
    from_godown: h.fromGodownName ?? '',
    packed_by: h.packedByName ?? '',
    remarks: h.remarks ?? '',
    line_count: t.lines,
    input_count: t.inputs,
    made_qty: t.madeQty,
    made_qty_text: qtyText(t.madeQty),
    made_value: money(t.madeValue),
    input_value: money(t.inputValue),
    packing_value: money(t.packingValue),
    scrap_value: money(t.scrapValue),
    written_off_value: money(t.writtenOffValue),
    back_value: money(t.backValue),
    out_value: money(t.outValue),
    posted_on: h.postedOn ? istText(h.postedOn) : '',
    cancelled_on: h.cancelledOn ? istText(h.cancelledOn) : '',
    cancel_reason: h.cancelReason ?? '',
    prepared_by: ctx.preparedBy,
    printed_by: ctx.printedBy,
    printed_at: istText(ctx.at),
  };
  const items: PrintRow[] = doc.items.map((i) => ({
    line_no: i.lineNo,
    item_code: i.itemCode ?? '',
    item_name: i.itemName,
    unit: i.unitName ?? '',
    input_text: i.inputText,
    input_per1: i.inputPer1 ?? 0,
    input_per1_text: i.inputPer1 !== null ? `${qtyText(i.inputPer1)} ${i.inputUnitName ?? ''}`.trim() : '',
    qty: i.qty,
    qty_text: qtyText(i.qty),
    input_needed: i.inputNeeded ?? 0,
    input_needed_text: i.inputNeeded !== null ? `${qtyText(i.inputNeeded)} ${i.inputUnitName ?? ''}`.trim() : '',
    batch_no: i.batchNo ?? '',
    packed_on: dash(i.packedOn),
    expiry: dash(i.expiryDate),
    packing_rate: money(i.packingRate),
    cost_rate: money(i.costRate),
    value: money(i.value),
    mrp: money(i.newMrp ?? i.mrp),
    price: money(i.newPrice ?? i.price),
    stickers: i.stickers,
    made_by: i.srcConversion ? `${i.srcConversion.refno} · ${dash(i.srcConversion.docDate)}` : '',
  }));
  const inputs: PrintRow[] = doc.inputs.map((r) => ({
    row_no: r.rowNo,
    input_name: r.inputName,
    unit: r.unitName ?? '',
    for_text: r.forText,
    godown: r.fromGodownName ?? '',
    needed: r.needed,
    needed_text: qtyText(r.needed),
    actual_used: r.actualUsed ?? r.actualUsedDefault ?? r.needed,
    actual_used_text: qtyText(r.actualUsed ?? r.actualUsedDefault ?? r.needed),
    same_material_scrap: r.sameMaterialScrap,
    loss_qty: r.lossQty,
    loss_text: make ? `${qtyText(r.lossQty)} · ${r.lossPct.toFixed(2)} %` : '',
    allowed_text: make ? `${r.allowedPct.toFixed(2)} % = ${qtyText(r.allowedQty)}` : '',
    check: r.check ?? '',
    lots_text: r.lots.map((l) => [l.batchNo, l.expiryDate ? dash(l.expiryDate) : ''].filter(Boolean).join(' · ')).filter(Boolean).join(', '),
    cost_rate: money(r.costRate),
    value: money(r.value),
    scrap_value: money(r.scrapValue),
    written_off_qty: r.writtenOffQty,
    written_off_value: money(r.writtenOffValue),
    into_items: money(r.intoItems),
    per_unit_made: money(r.perUnitMade),
    bucket: r.bucket,
    back: r.back ?? 0,
    back_default: r.backDefault ?? 0,
    per1: r.per1 ?? 0,
  }));
  const scrap: PrintRow[] = doc.scrap.map((s) => ({
    line_no: s.lineNo,
    item_name: s.itemName,
    from_input: s.fromInputName ?? '',
    same_material: s.sameMaterial ? 'Yes' : '',
    unit: s.unitName ?? '',
    qty: s.qty,
    qty_text: qtyText(s.qty),
    rate: money(s.rate),
    value: money(s.value),
    into_godown: s.intoGodownName ?? '',
  }));
  // The COST panel (pictures 4 / 5): per input, never pooled. Packing is the input's when every
  // line it goes into is made from it alone (a pack); a hamper's packing is its own row's.
  // Review N4: the lines are matched by the input's id (never its name), and the packing is the
  // lines' own stored packing value (the rounding paisa included), not rate × qty again.
  const cost: PrintRow[] = make
    ? doc.inputs.map((r) => {
        const lines = doc.items.filter((i) => i.inputItemId === r.inputItemId);
        const packing = money(lines.reduce((s, i) => s + i.packingValue, 0));
        return {
          input_name: r.inputName,
          used_text: `${qtyText(r.actualUsed ?? r.actualUsedDefault ?? r.needed)} ${r.unitName ?? ''}`.trim(),
          out_value: money(r.value),
          packing: money(packing),
          scrap: money(r.scrapValue),
          written_off: money(r.writtenOffValue),
          into_items: money(r.intoItems + packing),
          per_unit_made: money(r.perUnitMade),
        };
      })
    : [];
  return { head, items, inputs, scrap, cost };
}

@Injectable()
export class ScvHeaderProvider implements PrintDataProvider {
  constructor(private readonly source: ScvPrintSource) {}
  readonly code = 'stock.conversion.header';
  readonly label = 'Stock Conversion — the entry: title (Repack / Make / Break), number, date, godowns, packed by, totals';
  readonly cardinality = 'one' as const;
  async resolve(request: ProviderRequest): Promise<PrintRow> {
    return (await this.source.data(request, this.code)).head;
  }
}

@Injectable()
export class ScvItemsProvider implements PrintDataProvider {
  constructor(private readonly source: ScvPrintSource) {}
  readonly code = 'stock.conversion.items';
  readonly label = 'Stock Conversion — items made (Make) / broken (Break): qty, batch, packed on, expiry, packing, cost, value';
  readonly cardinality = 'many' as const;
  async resolve(request: ProviderRequest): Promise<PrintRow[]> {
    return (await this.source.data(request, this.code)).items.slice(0, request.rowLimit);
  }
}

@Injectable()
export class ScvInputsProvider implements PrintDataProvider {
  constructor(private readonly source: ScvPrintSource) {}
  readonly code = 'stock.conversion.inputs';
  readonly label = 'Stock Conversion — what goes in (Make: needed, actual, loss, lots) / what comes back (Break: back, bucket, cost)';
  readonly cardinality = 'many' as const;
  async resolve(request: ProviderRequest): Promise<PrintRow[]> {
    return (await this.source.data(request, this.code)).inputs.slice(0, request.rowLimit);
  }
}

@Injectable()
export class ScvScrapProvider implements PrintDataProvider {
  constructor(private readonly source: ScvPrintSource) {}
  readonly code = 'stock.conversion.scrap';
  readonly label = 'Stock Conversion — scrap / by-product: item, from input, same material, qty, rate, value';
  readonly cardinality = 'many' as const;
  async resolve(request: ProviderRequest): Promise<PrintRow[]> {
    return (await this.source.data(request, this.code)).scrap.slice(0, request.rowLimit);
  }
}

@Injectable()
export class ScvCostProvider implements PrintDataProvider {
  constructor(private readonly source: ScvPrintSource) {}
  readonly code = 'stock.conversion.cost';
  readonly label = 'Stock Conversion — the cost per input, never pooled (used × cost, + packing, − scrap, = into its items, per unit made)';
  readonly cardinality = 'many' as const;
  async resolve(request: ProviderRequest): Promise<PrintRow[]> {
    return (await this.source.data(request, this.code)).cost.slice(0, request.rowLimit);
  }
}

/** For print-render.module.ts's explicit registry (the source is a helper, not a provider). */
export const SCV_PRINT_PROVIDERS = [ScvHeaderProvider, ScvItemsProvider, ScvInputsProvider, ScvScrapProvider, ScvCostProvider] as const;
