import { Prisma } from '@prisma/client';
import { normalizePartyGstType, OVERSEAS_STATE_CODE } from '../../../common/party/party-gst-type';
import { arrivedLate } from '../../till/late-arrival';
import { supplyNatureOf } from '../posting/sales-doc.utils';
import type { SalesRefusal } from '../posting/types/posting.types';
import { SaleBillErrorCode } from './types/sale-bill-error-codes';

/**
 * A taxed line without its tax is refused (owner, 02-01-2027): 422 SALE_BILL_LINE_TAX_MISSING,
 * field sbiTaxPerc, line n, params { item, gst, tax }.
 *
 * Seen when the place of supply of a bill changed and its lines held 0 % for the other side:
 * a bill of taxable 2,00,000 was stored with tax 0. So a line whose GST % is above 0 must
 * carry the tax its place of supply calls for: IGST in another state, CGST + SGST in the
 * same state, both of them (any tax at all while one of the two states is not known). Only a
 * tax of 0.00 is refused: a difference in the amounts is not judged here.
 *
 * Never refused:
 *  - 0 % lines (exempt, nil rated, zero rated, non-GST), and free, fully discounted or
 *    negative lines: taxable value not above 0, or so small that its tax rounds to 0.00;
 *  - a bill of supply, and a company that charges no GST: composition, SEZ, GST switched
 *    off, or unregistered with no GSTIN;
 *  - SEZ and overseas customers: they may be billed without paying tax (LUT), and the bill
 *    has no mark that says which;
 *  - an item whose tax rate is reverse charge, or not TAXABLE;
 *  - a line that was already without tax on the POSTED bill, while the bill stays on the same
 *    side of the state border: an old bill can be opened and amended;
 *  - a bill made offline that reaches the server later (a phone's, a closed till's): the sale
 *    has happened, and a refusal would lose it.
 *
 * Runs in the draft save and in the guards that validate, post and amend share.
 */
export interface BillTaxLine {
  lineNo: number;
  itemId: string;
  sbiId?: string | null;
  taxId?: string | null;
  taxPerc: Prisma.Decimal.Value;
  taxableAmt: Prisma.Decimal.Value;
  cgstAmt: Prisma.Decimal.Value;
  sgstAmt: Prisma.Decimal.Value;
  igstAmt: Prisma.Decimal.Value;
}

export interface BillTaxHeader {
  companyId: string;
  branchId: string;
  custId: string | null;
  custGstType: string | null;
  posStcd: string | null;
  docType: string;
}

export interface BillTaxContext {
  /** An amend (or its validate): the bill as it was POSTED. */
  posted?: { posStcd: string | null; lines: readonly BillTaxLine[] };
  /** When the bill was made and when it reached this server; `phone` = uploaded by a phone. */
  arrival?:
    | 'phone'
    | { sessionId: string | null; docTime: Date | null; arrivedAt: Date | null };
}

type Side = 'INTRA' | 'INTER' | 'UNKNOWN';

const dec = (v: Prisma.Decimal.Value) => new Prisma.Decimal(v);
const blank = (v: string | null | undefined) => (v ?? '').trim() === '';

export function supplySideOf(companyState: string | null, posStcd: string | null): Side {
  return blank(companyState) || blank(posStcd) ? 'UNKNOWN' : supplyNatureOf(companyState, posStcd);
}

/** GST % above 0, and 0.00 of a tax `side` calls for: its name, else null. */
export function lineTaxMissing(line: BillTaxLine, side: Side): string | null {
  const full = dec(line.taxableAmt).times(dec(line.taxPerc)).dividedBy(100);
  // Each half is rounded by itself, so a half under half a paisa is a true 0.00.
  const due = side === 'INTER' ? full : full.dividedBy(2);
  if (!due.toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP).greaterThan(0)) {
    return null;
  }
  const noIgst = dec(line.igstAmt).isZero();
  if (side === 'INTER') {
    return noIgst ? 'IGST' : null;
  }
  const noCgst = dec(line.cgstAmt).isZero();
  const noSgst = dec(line.sgstAmt).isZero();
  if (noCgst && noSgst) {
    return side === 'INTRA' || noIgst ? 'CGST + SGST' : null;
  }
  // One half only. A GST of 0.01 is 0.01 + 0.00 once it is split, so it takes 0.02 for two halves.
  const halves = full.toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP).greaterThanOrEqualTo('0.02');
  if (side !== 'INTRA' || !halves) {
    return null;
  }
  return noCgst ? 'CGST' : noSgst ? 'SGST' : null;
}

/** The lines that lost their tax, without those the POSTED bill already held without tax. */
export function linesWithoutTax<T extends BillTaxLine>(
  lines: readonly T[],
  companyState: string | null,
  posStcd: string | null,
  posted?: BillTaxContext['posted'],
): T[] {
  const side = supplySideOf(companyState, posStcd);
  const missing = lines.filter((l) => lineTaxMissing(l, side));
  if (missing.length === 0 || !posted || supplySideOf(companyState, posted.posStcd) !== side) {
    return missing;
  }
  const before = posted.lines.filter((l) => lineTaxMissing(l, side));
  // The same tax must have been missing: a line that had one half may not lose the other too.
  const key = (id: string, l: BillTaxLine) => `${id}|${lineTaxMissing(l, side)}`;
  const ids = new Set(before.map((l) => key(l.sbiId ?? '', l)));
  // The desktop sends its lines without their id, so the save stores them under a new one:
  // those are known by their item.
  const items = new Set(before.map((l) => key(l.itemId, l)));
  return missing.filter((l) => !ids.has(key(l.sbiId ?? '', l)) && !items.has(key(l.itemId, l)));
}

export type BillTaxReader = Pick<
  Prisma.TransactionClient,
  'company' | 'customer' | 'itemMaster' | 'taxRateMaster' | 'tillSession'
>;

/** Reads what the exemptions need (one small read for a good bill) and judges the lines. */
export async function billLineTaxRefusals(
  client: BillTaxReader,
  bill: BillTaxHeader,
  lines: readonly BillTaxLine[],
  context: BillTaxContext = {},
): Promise<SalesRefusal[]> {
  if (bill.docType === 'BILL_OF_SUPPLY' || context.arrival === 'phone') {
    return [];
  }
  // A line with both kinds of tax, or with none due on any side, needs no read at all.
  if (!lines.some((l) => lineTaxMissing(l, 'INTER') || lineTaxMissing(l, 'INTRA'))) {
    return [];
  }
  const company = await client.company.findUnique({
    where: { compId: bill.companyId },
    select: {
      compStateCode: true,
      compGstRegType: true,
      compGstApplicable: true,
      compGstinNo: true,
    },
  });
  if (!company || chargesNoGst(company)) {
    return [];
  }
  const missing = linesWithoutTax(lines, company.compStateCode, bill.posStcd, context.posted);
  if (missing.length === 0 || (await mayBeBilledWithoutTax(client, bill))) {
    return [];
  }
  const items = await client.itemMaster.findMany({
    where: { itemId: { in: [...new Set(missing.map((l) => l.itemId))] } },
    select: { itemId: true, itemNameEn: true, itemDefaultTaxId: true },
  });
  const itemOf = new Map(items.map((i) => [i.itemId, i]));
  const rateOf = (l: BillTaxLine) => l.taxId ?? itemOf.get(l.itemId)?.itemDefaultTaxId ?? null;
  const rateIds = [...new Set(missing.map(rateOf).filter((id): id is string => !!id))];
  const rates = rateIds.length
    ? await client.taxRateMaster.findMany({
        where: {
          taxId: { in: rateIds },
          OR: [{ taxIsReverseCharge: true }, { taxTaxability: { not: 'TAXABLE' } }],
        },
        select: { taxId: true },
      })
    : [];
  const noTaxRates = new Set(rates.map((r) => r.taxId));
  const wrong = missing.filter((l) => !noTaxRates.has(rateOf(l) ?? ''));
  if (wrong.length === 0 || (context.arrival && (await arrivedLate(client, { ...bill, ...context.arrival })))) {
    return [];
  }

  const side = supplySideOf(company.compStateCode, bill.posStcd);
  const seen = new Set<number>(); // a line split over lots repeats its number
  return wrong
    .filter((l) => !seen.has(l.lineNo) && seen.add(l.lineNo))
    .map((l) => {
      const item = itemOf.get(l.itemId)?.itemNameEn ?? 'This item';
      const gst = dec(l.taxPerc).toString();
      const tax = lineTaxMissing(l, side)!;
      return {
        code: SaleBillErrorCode.LINE_TAX_MISSING,
        message: `Line ${l.lineNo}: ${item} has ${gst}% GST, but its ${tax} is 0.00.`,
        field: 'sbiTaxPerc',
        line: l.lineNo,
        params: { item, gst, tax },
      };
    });
}

function chargesNoGst(c: {
  compGstRegType: string | null;
  compGstApplicable: boolean;
  compGstinNo: string | null;
}): boolean {
  const type = c.compGstRegType ?? '';
  return (
    !c.compGstApplicable ||
    type === 'COMPOSITION' ||
    type === 'SEZ' ||
    // UNREGISTERED is also the column's default: a company with a GSTIN is registered.
    (type === 'UNREGISTERED' && blank(c.compGstinNo))
  );
}

/** SEZ / overseas: by the bill's own customer type, its place of supply, or the customer master. */
async function mayBeBilledWithoutTax(
  client: Pick<BillTaxReader, 'customer'>,
  bill: BillTaxHeader,
): Promise<boolean> {
  const special = (type: string | null | undefined) =>
    ['SEZ', 'OVERSEAS'].includes(normalizePartyGstType(type) ?? '');
  if (special(bill.custGstType) || bill.posStcd?.trim() === OVERSEAS_STATE_CODE) {
    return true;
  }
  if (!bill.custId) {
    return false;
  }
  // /validate has the body only: the save copies the type from the master.
  const customer = await client.customer.findFirst({
    where: { cusId: bill.custId },
    select: { cusGstType: true },
  });
  return special(customer?.cusGstType);
}

/** Stored rows (SaleBillItem) as the lines this rule reads. */
export function taxLinesOf(
  rows: readonly {
    sbiId: string;
    sbiLineNo: number;
    sbiItemId: string;
    sbiTaxId: string | null;
    sbiTaxPerc: Prisma.Decimal;
    sbiTaxableAmt: Prisma.Decimal;
    sbiCgstAmt: Prisma.Decimal;
    sbiSgstAmt: Prisma.Decimal;
    sbiIgstAmt: Prisma.Decimal;
  }[],
): BillTaxLine[] {
  return rows.map((r) => ({
    sbiId: r.sbiId,
    lineNo: r.sbiLineNo,
    itemId: r.sbiItemId,
    taxId: r.sbiTaxId,
    taxPerc: r.sbiTaxPerc ?? 0,
    taxableAmt: r.sbiTaxableAmt ?? 0,
    cgstAmt: r.sbiCgstAmt ?? 0,
    sgstAmt: r.sbiSgstAmt ?? 0,
    igstAmt: r.sbiIgstAmt ?? 0,
  }));
}
