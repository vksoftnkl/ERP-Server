import { Prisma } from '@prisma/client';
import type { PurIssue } from '../invoice/purchase-invoice-checks';
import { PUR } from '../common/purchase.errors';

/**
 * GRN value rules (owner 2026-12-02, "refuse zero rate"). A GRN values a line at (received + damaged) × rate — free qty
 * and an excess taken as free (KEEP_FREE) carry no value, an excess held for the bill (HOLD_FOR_BILL) is inside received
 * and valued. Its voucher is Dr Stock (provisional + own charges) / Cr GRNI (provisional) / Cr each payee, so:
 *  - PUR_GRN_RATE_REQUIRED (lines.{i}.rate, params.line): a line with charged qty (received + damaged) > 0 whose VALUE,
 *    (received + damaged) × rate rounded to 2 places, is not above 0 — a rate of 0 / blank, or so small (0.004) that the line
 *    and its lot would be worth 0.00 (review N4). A PO-loaded line the same (its rate is what the line carries);
 *  - PUR_GRN_NO_VALUE (lines): nothing to post at all — provisional value + own (off-bill) charges come to 0.00 (e.g. only
 *    free lines). Asked only when no line already says "no rate" (the same cause).
 * Both are REFUSE entries of the strip: a post refuses them (save with post, /grns/post, an amend), /validate lists them,
 * a DRAFT still saves and shows them in refusals[]. Before these, a post reached VoucherPostingService with no legs → 500.
 */
export interface GrnValueLine { index: number; lineNo: number; received: Prisma.Decimal.Value; damaged: Prisma.Decimal.Value | null | undefined; rate: Prisma.Decimal.Value;
  /** live birds: valued on the slip kg, not on what arrived */ charged?: Prisma.Decimal.Value | null }

const D = (v: Prisma.Decimal.Value | null | undefined) => new Prisma.Decimal(v ?? 0);
const r2 = (v: Prisma.Decimal) => v.toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);

export function grnRateIssues(lines: readonly GrnValueLine[]): PurIssue[] {
  return lines.filter((l) => {
    const charged = l.charged != null ? D(l.charged) : D(l.received).plus(D(l.damaged));
    return charged.greaterThan(0) && !r2(charged.times(D(l.rate))).greaterThan(0);
  }).map((l) => ({
    code: PUR.GRN_RATE_REQUIRED, level: 'REFUSE' as const, lineNo: l.lineNo, field: `lines.${l.index}.rate`, needsRight: null, params: { line: l.lineNo },
    message: `Line ${l.lineNo} has no rate. Type the rate (the bill can change it later).`,
  }));
}

/** Null when the GRN has a value to post; else the PUR_GRN_NO_VALUE entry. `provisional` = Σ line values, `offbill` = its own charges. */
export function grnNoValueIssue(provisional: Prisma.Decimal.Value, offbill: Prisma.Decimal.Value | null | undefined): PurIssue | null {
  if (r2(D(provisional)).plus(r2(D(offbill).abs())).greaterThan(0)) return null;
  return { code: PUR.GRN_NO_VALUE, level: 'REFUSE', lineNo: null, field: 'lines', needsRight: null,
    message: 'This GRN has nothing to post: no line has a value (received or damaged × rate) and there are no charges. Type the rates, or leave it as a draft.' };
}

/** Both rules over a set of lines: the rate entries, else (no rate missing) the no-value entry. */
export function grnValueIssues(lines: readonly GrnValueLine[], provisional: Prisma.Decimal.Value, offbill: Prisma.Decimal.Value | null | undefined): PurIssue[] {
  const rate = grnRateIssues(lines);
  if (rate.length) return rate;
  const none = grnNoValueIssue(provisional, offbill);
  return none ? [none] : [];
}

/**
 * Review N6 — the same rules over a GRN as SENT, before a post asks its questions (409 PUR_GRN_UNKNOWN_SUPPLIER_ASK): a
 * refusal comes first, never after the operator said Yes. Judges only what the request alone settles: a line whose excess
 * is taken as free (KEEP_FREE moves received into free) is left to prepare, and "nothing to post" only when no line is
 * charged and no charge or coolie can come (no charges, no receivedBy).
 */
export function grnSentValueIssues(dto: { header: { receivedBy?: string[] | null }; lines: { lineNo: number; receivedQty: number; damagedQty?: number | null; rate: number; excessAction?: string | null }[];
                                          charges?: unknown[] | null }): PurIssue[] {
  const judged = dto.lines.map((l, i) => ({ l, i })).filter(({ l }) => l.excessAction !== 'KEEP_FREE');
  const rate = grnRateIssues(judged.map(({ l, i }) => ({ index: i, lineNo: l.lineNo, received: l.receivedQty, damaged: l.damagedQty, rate: l.rate })));
  if (rate.length) return rate;
  const charged = dto.lines.some((l) => D(l.receivedQty).plus(D(l.damagedQty)).greaterThan(0));
  if (charged || dto.charges?.length || dto.header.receivedBy?.length) return [];
  const none = grnNoValueIssue(0, 0);
  return none ? [none] : [];
}
