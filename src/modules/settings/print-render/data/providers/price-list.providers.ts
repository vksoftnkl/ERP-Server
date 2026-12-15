import { HttpException, Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../../database/prisma/prisma.service';
import { PRICE_LIST_ERROR } from '../../../../reports/price-list/price-list.errors';
import { PriceListService } from '../../../../reports/price-list/price-list.service';
import type { StoredRun } from '../../../../reports/price-list/price-list-run.store';
import {
  COMPACT_LINES_FIRST,
  COMPACT_LINES_PER_HALF,
  HIDDEN_RATE_TEXT,
  custRateHiddenReason,
  dmy,
  istText,
  listRateKeys,
  pairCompact,
  paperMrp,
  qtyWithUnit,
  rateLine,
  printStarText,
  validUntilText,
  type CompactLine,
} from '../../../../reports/price-list/price-list.rules';
import type { PriceListRow, RowStock } from '../../../../reports/price-list/types/price-list.types';
import { PrintDataProvider, PrintRow, ProviderRequest } from '../print-data-provider.types';

/**
 * Price List (menu 317, purposes PRICE_LIST and PRICE_LIST_STAFF) — plan
 * §5.4. The rows are the report's own run: with `run_id` (the Show on
 * screen, alive, the printing user's and of this company) they are read with
 * no SQL; without it (the Print Designer preview) the service builds ONE
 * default run — the company, the login branch, today, the defaults — shared
 * by the datasets of one render.
 *
 * Rights: VIEW, then PRINT or POST (WhatsApp sends a PDF); the staff copy
 * needs PRINT. Company: docId when it is a uuid, else the render's. staff_rows
 * runs only in a design of purpose PRICE_LIST_STAFF (review 15-12 N1).
 *
 * The customer providers (head, rows, schemes, compact_rows) carry NO stock,
 * cost or min field — the spec proves it. Only staff_rows adds stock (never
 * cost or min). A refusal reaches the render as PROVIDER_FAILED whose message
 * starts with the code ("PRICE_LIST_RUN_EXPIRED: …"): the screen runs Show
 * again and retries once.
 */

type Answers = Readonly<Record<string, unknown>>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The staff copy's print purpose (ppo_code; a company's own copy keeps the code). */
export const PRICE_LIST_STAFF_PURPOSE = 'PRICE_LIST_STAFF';

function text(answers: Answers, name: string): string | undefined {
  const value = answers[name];
  if (typeof value === 'number') return String(value);
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

function int(answers: Answers, name: string): number | undefined {
  const v = answers[name];
  if (typeof v === 'number' && Number.isInteger(v)) return v;
  if (typeof v === 'string' && /^\d+$/.test(v.trim())) return Number(v.trim());
  return undefined;
}

/** "CODE: sentence" for each refusal detail, so the screen can match the code. */
export function refusalText(error: unknown): string {
  if (error instanceof HttpException) {
    const body = error.getResponse() as { errors?: { code?: string; message?: string }[] } | string;
    if (typeof body === 'object' && body !== null) {
      const details = (body.errors ?? [])
        .filter((e) => e.message)
        .map((e) => (e.code ? `${e.code}: ${e.message}` : e.message));
      if (details.length > 0) return details.join(' ');
    }
    return error.message;
  }
  return error instanceof Error ? error.message : String(error);
}

@Injectable()
export class PriceListPrintSource {
  constructor(
    private readonly priceList: PriceListService,
    private readonly prisma: PrismaService,
  ) {}

  async data(request: ProviderRequest, staff: boolean): Promise<{ run: StoredRun; stock: Map<string, RowStock> | null }> {
    const runId = text(request.params, 'run_id') ?? null;
    if (runId && !UUID.test(runId)) throw new Error('PRICE_LIST_RUN_EXPIRED: The print\'s run_id is not a Price List run.');
    const docCompany = request.context.docId && UUID.test(request.context.docId) ? request.context.docId : null;
    const companyId = docCompany ?? request.context.companyId;
    try {
      const out = await this.priceList.printData({ runId, companyId, staff });
      return { run: out.run, stock: out.stock };
    } catch (error) {
      throw new Error(refusalText(error));
    }
  }

  /**
   * Review 15-12 N1: the staff rows carry stock, so they print only in a
   * design whose purpose is PRICE_LIST_STAFF — an admin cannot add them to a
   * customer paper. A render with no revision named is refused too.
   */
  async assertStaffDesign(versionId: string | null | undefined): Promise<void> {
    const rows =
      versionId && UUID.test(versionId)
        ? await this.prisma.$queryRaw<{ code: string | null }[]>`
            SELECT p.ppo_code AS code
              FROM public.print_template_version v
              JOIN public.print_template t ON t.ptl_id = v.ptv_template_id
              JOIN public.print_purpose p ON p.ppo_id = t.ptl_purpose_id
             WHERE v.ptv_id = ${versionId}::uuid`
        : [];
    if (rows[0]?.code !== PRICE_LIST_STAFF_PURPOSE) {
      throw new Error(
        `${PRICE_LIST_ERROR.STAFF_DESIGN_ONLY}: Stock figures print only on a Price List staff copy design ` +
          `(purpose ${PRICE_LIST_STAFF_PURPOSE}).`,
      );
    }
  }

  async printedBy(userId: string | null): Promise<string | null> {
    if (!userId || !UUID.test(userId)) return null;
    const [user] = await this.prisma.$queryRaw<{ name: string | null }[]>`
      SELECT COALESCE(NULLIF(btrim(usr_display_name), ''), usr_login_name) AS name
        FROM public.user_master WHERE usr_id = ${userId}::uuid`;
    return user?.name ?? null;
  }
}

// ═══════════════════════════════════════════════════════════════════════════
//  The rows (pure; exported for the spec)
// ═══════════════════════════════════════════════════════════════════════════

/** The rows the paper prints: No price "Leave out" drops the products with no price (Q9). */
export function printedRows(run: StoredRun): PriceListRow[] {
  return run.choices.noPrice === 'LEAVE_OUT' ? run.rows.filter((r) => !r.noPrice) : [...run.rows];
}

/** The paper's rate columns (decision 7): the customer's rate, the Compact level, or the paper levels. */
function rateColumns(run: StoredRun): { key: number | 'cust'; head: string }[] {
  return listRateKeys(run.choices, run.levels)
    .slice(0, 4)
    .map((key) => ({
      key,
      head: key === 'cust' ? 'Rate' : (run.levels.find((l) => l.id === key)?.name ?? 'Rate'),
    }));
}

export function headRow(run: StoredRun, printedBy: string | null, at: Date): PrintRow {
  const c = run.choices;
  const cols = rateColumns(run);
  const rows = printedRows(run);
  const now = new Date(at.getTime() + 330 * 60_000).toISOString().slice(0, 19);
  const cust = run.head.customer;
  const heads: Record<string, string> = {};
  for (let i = 0; i < 4; i++) heads[`rate${i + 1}_head`] = cols[i]?.head ?? '';
  return {
    company_name: run.head.companyName,
    company_addr1: run.company.addr1 ?? '',
    company_addr2: run.company.addr2 ?? '',
    company_addr3: run.company.addr3 ?? '',
    company_gstin: run.company.gstin ?? '',
    company_phone: run.company.phone ?? '',
    branch_name: run.head.branchName,
    title: 'PRICE LIST',
    as_on_text: dmy(c.asOn),
    valid_from_text: `Rates from ${dmy(c.asOn)}`,
    valid_until_text: validUntilText(c.validUntil),
    for_text: cust ? `For ${cust.name}${cust.area ? `, ${cust.area}` : ''}` : '',
    greeting: c.greeting ?? '',
    message: c.message ?? '',
    rate_cols: cols.length,
    ...heads,
    show_mrp: c.columns.mrp,
    show_gst: c.columns.gst,
    show_code: c.print.itemCode,
    tamil: run.head.tamil,
    printed_text: `Printed ${istText(now)}${printedBy ? ` by ${printedBy}` : ''}`,
    product_count: rows.length,
    group_count: new Set(rows.map((r) => r.groupKey)).size,
    scheme_count: c.print.schemes ? run.schemes.length : 0,
    paper: c.paper,
    with_gst: c.withGst,
    staff: false,
  };
}

/**
 * Review N5 (owner 15-12 "dont show cost price"): a customer on level 7 (Cost)
 * or 6 (Min) never gets that figure on paper, whatever the user's rights —
 * the rate prints "—" and the qty offers worked out from it are left out.
 */
function custHiddenOnPaper(run: StoredRun): boolean {
  return custRateHiddenReason(run.head.customer?.levelId) !== null;
}

function paperRate(run: StoredRun, row: PriceListRow, key: number | 'cust'): string {
  return key === 'cust' && custHiddenOnPaper(run) ? HIDDEN_RATE_TEXT : rateLine(row.units, key, run.choices.noPrice);
}

/** The offer line of a row on paper: the printed levels' qty offers ('' when off). */
function offerLine(run: StoredRun, row: PriceListRow, keys: (number | 'cust')[]): string {
  if (!run.choices.print.qtyOffers) return '';
  if (keys.includes('cust') && custHiddenOnPaper(run)) return '';
  const many = keys.filter((k) => k !== 'cust').length > 1;
  return row.offers
    .filter((o) => keys.includes('cust') || keys.includes(o.levelId))
    .map((o) => (many ? `${run.levels.find((l) => l.id === o.levelId)?.short ?? ''}: ${o.text}` : o.text))
    .join('; ');
}

export function productRows(run: StoredRun): PrintRow[] {
  const c = run.choices;
  const cols = rateColumns(run);
  const keys = cols.map((x) => x.key);
  const rows = printedRows(run);
  const perGroup = new Map<string, number>();
  for (const r of rows) perGroup.set(r.groupKey, (perGroup.get(r.groupKey) ?? 0) + 1);
  let lastGroup: string | null = null;
  return rows.map((r, i) => {
    const first = r.groupKey !== lastGroup;
    lastGroup = r.groupKey;
    const rates: Record<string, string> = {};
    for (let k = 0; k < 4; k++) rates[`rate${k + 1}_text`] = cols[k] ? paperRate(run, r, cols[k].key) : '';
    return {
      group_key: r.groupKey,
      group_name: r.groupName,
      group_count: perGroup.get(r.groupKey) ?? 0,
      new_page: c.groupBy !== 'NONE' && c.print.newPagePerGroup && first && i > 0,
      no: i + 1,
      code: c.print.itemCode ? (r.code ?? '') : '',
      name: run.head.tamil && r.nameTa ? r.nameTa : r.name,
      star_text: c.print.schemes ? printStarText(r.schemeNos) : '',
      pack_text: r.unitsText,
      ...rates,
      mrp_text: c.columns.mrp ? paperMrp(r.units) : '',
      gst_text: c.columns.gst && r.gstPerc !== null ? `${r.gstPerc}%` : '',
      offer_text: offerLine(run, r, keys),
    };
  });
}

export function schemeRows(run: StoredRun): PrintRow[] {
  if (!run.choices.print.schemes) return [];
  return run.schemes.map((s) => ({
    no: s.no,
    name: s.name,
    dates_text: s.datesText,
    offer_text: s.offerText,
    conditions_text: s.conditionsText,
    covers_text: s.coversText,
  }));
}

export function compactRows(run: StoredRun, linesFirst: number, linesPerHalf: number): PrintRow[] {
  const c = run.choices;
  const key = rateColumns(run)[0]?.key ?? null;
  const lines: CompactLine[] = [];
  let lastGroup: string | null = null;
  for (const r of printedRows(run)) {
    if (c.groupBy !== 'NONE' && r.groupKey !== lastGroup) {
      lines.push({ kind: 'GROUP', name: r.groupName, star: '', rate: '', mrp: '' });
    }
    lastGroup = r.groupKey;
    lines.push({
      kind: 'ITEM',
      name: run.head.tamil && r.nameTa ? r.nameTa : r.name,
      star: c.print.schemes ? printStarText(r.schemeNos) : '',
      rate: key === null ? '' : paperRate(run, r, key),
      mrp: c.columns.mrp ? paperMrp(r.units) : '',
    });
  }
  return pairCompact(lines, linesFirst, linesPerHalf) as unknown as PrintRow[];
}

export function staffRows(run: StoredRun, stock: Map<string, RowStock> | null): PrintRow[] {
  const printed = printedRows(run);
  return productRows(run).map((row, i) => {
    const s = stock?.get(printed[i].itemId) ?? null;
    return {
      ...row,
      in_hand_text: s ? qtyWithUnit(s.inHand, s.unit) : '',
      ordered_text: s ? qtyWithUnit(s.ordered, s.unit) : '',
      available_text: s ? qtyWithUnit(s.available, s.unit) : '',
    };
  });
}

// ═══════════════════════════════════════════════════════════════════════════
//  The providers
// ═══════════════════════════════════════════════════════════════════════════

@Injectable()
export class PriceListHeadProvider implements PrintDataProvider {
  readonly code = 'reports.price_list.head';
  readonly label = 'Price List — heading (company, customer, levels, texts)';
  readonly cardinality = 'one' as const;
  constructor(private readonly source: PriceListPrintSource) {}

  async resolve(request: ProviderRequest): Promise<PrintRow> {
    const [{ run }, printedBy] = await Promise.all([
      this.source.data(request, false),
      this.source.printedBy(request.context.userId),
    ]);
    return headRow(run, printedBy, new Date());
  }
}

@Injectable()
export class PriceListRowsProvider implements PrintDataProvider {
  readonly code = 'reports.price_list.rows';
  readonly label = 'Price List — one row per product (Standard paper)';
  readonly cardinality = 'many' as const;
  constructor(private readonly source: PriceListPrintSource) {}

  async resolve(request: ProviderRequest): Promise<PrintRow[]> {
    const { run } = await this.source.data(request, false);
    return productRows(run).slice(0, request.rowLimit);
  }
}

@Injectable()
export class PriceListSchemesProvider implements PrintDataProvider {
  readonly code = 'reports.price_list.schemes';
  readonly label = 'Price List — the numbered schemes (empty when Schemes is off)';
  readonly cardinality = 'many' as const;
  constructor(private readonly source: PriceListPrintSource) {}

  async resolve(request: ProviderRequest): Promise<PrintRow[]> {
    const { run } = await this.source.data(request, false);
    return schemeRows(run).slice(0, request.rowLimit);
  }
}

@Injectable()
export class PriceListCompactRowsProvider implements PrintDataProvider {
  readonly code = 'reports.price_list.compact_rows';
  readonly label = 'Price List — Compact A4, two halves per printed line (prompts lines_first, lines_per_half)';
  readonly cardinality = 'many' as const;
  constructor(private readonly source: PriceListPrintSource) {}

  async resolve(request: ProviderRequest): Promise<PrintRow[]> {
    const { run } = await this.source.data(request, false);
    const first = int(request.params, 'lines_first') ?? COMPACT_LINES_FIRST;
    const perHalf = int(request.params, 'lines_per_half') ?? COMPACT_LINES_PER_HALF;
    return compactRows(run, first, perHalf).slice(0, request.rowLimit);
  }
}

@Injectable()
export class PriceListStaffRowsProvider implements PrintDataProvider {
  readonly code = 'reports.price_list.staff_rows';
  readonly label = 'Price List — staff copy: the rows + In hand / Ordered / Available (PRICE_LIST_STAFF)';
  readonly cardinality = 'many' as const;
  constructor(private readonly source: PriceListPrintSource) {}

  async resolve(request: ProviderRequest): Promise<PrintRow[]> {
    await this.source.assertStaffDesign(request.versionId);
    const { run, stock } = await this.source.data(request, true);
    return staffRows(run, stock).slice(0, request.rowLimit);
  }
}

/** For print-render.module.ts's explicit registry (the source is a helper, not a provider). */
export const PRICE_LIST_PRINT_PROVIDERS = [
  PriceListHeadProvider,
  PriceListRowsProvider,
  PriceListSchemesProvider,
  PriceListCompactRowsProvider,
  PriceListStaffRowsProvider,
] as const;
