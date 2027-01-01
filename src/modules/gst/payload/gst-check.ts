import { DOC_NO_MAX } from '../formats/number-rules';
import { pinInState, pinShapeOk } from '../formats/pin-state';
import {
  type FixKind,
  type GstBill,
  type GstParty,
  gstinOk,
  NO_GSTIN,
  OVERSEAS_STATE,
} from './gst-bill';

/**
 * What the portal would refuse, found without it (picture 8). Each fault names the master it is
 * corrected in, so the screen shows "1 customer, 3 bills" and opens the right card.
 * These are findings in an answer, not refusals: nothing here stops a bill from being saved.
 */
export interface GstFault {
  code: string;
  text: string;
  kind: FixKind;
  id: string;
  name: string;
}

export interface CheckFacts {
  einvoice: boolean;
  eway: boolean;
  /** IST day. */
  today: string;
  /** HSN digits the company's turnover asks for. */
  hsnDigits: number;
  /** Another branch with the same GST number and the same document number. */
  twin: { branch: string } | null;
  /** The portal makes e-way bills for documents up to so many days old. */
  docAgeDays: number | null;
}

/** The rates the portal knows. */
const RATES = [0, 0.1, 0.25, 1, 1.5, 3, 5, 6, 7.5, 12, 18, 28, 40];
/** The portal allows one rupee of rounding on each figure. */
const ROUNDING = 1;

export function checkBill(bill: GstBill, f: CheckFacts): GstFault[] {
  const out: GstFault[] = [];
  const doc = { kind: 'BILL' as const, id: bill.gdrId, name: bill.docNo };
  const add = (at: { kind: FixKind; id: string; name: string }, code: string, text: string) =>
    out.push({ code, text, ...at });

  if (bill.docNo.length > DOC_NO_MAX) {
    add(
      doc,
      'GST_DOC_NO_TOO_LONG',
      `The bill number has ${bill.docNo.length} letters. The portal takes ${DOC_NO_MAX}.`,
    );
  }
  if (f.twin) {
    add(
      doc,
      'GST_DOC_NO_TWO_BRANCHES',
      `Bill number ${bill.docNo} is also used in ${f.twin.branch}, with the same GST number.`,
    );
  }
  if (bill.docDate > f.today) {
    add(doc, 'GST_CHECK_DATE_FUTURE', 'The bill date is in the future.');
  }
  if (f.eway && f.docAgeDays !== null && daysBetween(bill.docDate, f.today) > f.docAgeDays) {
    add(
      doc,
      'GST_EWB_TOO_OLD',
      `The portal makes e-way bills for bills up to ${f.docAgeDays} days old.`,
    );
  }

  // The seller of a self-invoice has no GST number, that is why we make it.
  checkParty(bill.seller, bill.sellerFix, !bill.selfInvoice, add);
  checkParty(bill.buyer, bill.buyerFix, f.einvoice && !bill.supply.startsWith('EXP'), add);

  if (bill.items.length === 0) {
    add(doc, 'GST_CHECK_NO_ITEMS', 'The bill has no item lines.');
  }
  for (const i of bill.items) {
    // A line on a ledger (a note made in Vouchers) has no item card: it is corrected on the document.
    const item = i.itemId ? { kind: 'ITEM' as const, id: i.itemId, name: i.name } : doc;
    const of = i.itemId ? '' : ` of ${i.name}`;
    if (!/^\d+$/.test(i.hsn)) {
      add(item, 'GST_CHECK_HSN_MISSING', `The HSN code${of} is missing.`);
    } else if (i.hsn.length < f.hsnDigits || ![4, 6, 8].includes(i.hsn.length)) {
      add(
        item,
        'GST_CHECK_HSN_SHORT',
        `The HSN code ${i.hsn}${of} needs ${f.hsnDigits} digits or more.`,
      );
    }
    if (!i.isService && i.uqc === '') {
      add(
        { kind: 'UNIT', id: i.unitId ?? '', name: i.unitName },
        'GST_CHECK_UNIT',
        'The unit has no GST unit name.',
      );
    }
    const rate = i.rate.toNumber();
    const tax = i.cgst.plus(i.sgst).plus(i.igst);
    if (!RATES.includes(rate) || tax.minus(i.taxable.times(i.rate).div(100)).abs().gt(ROUNDING)) {
      add(doc, 'GST_CHECK_TAX', `The tax of ${i.name} does not fit its rate of ${rate} %.`);
    }
  }
  const sum = (pick: (i: GstBill['items'][number]) => GstBill['taxable']) =>
    bill.items.reduce((s, i) => s.plus(pick(i)), bill.taxable.times(0));
  const off =
    sum((i) => i.taxable)
      .minus(bill.taxable)
      .abs()
      .gt(ROUNDING) ||
    sum((i) => i.cgst.plus(i.sgst).plus(i.igst))
      .minus(bill.cgst.plus(bill.sgst).plus(bill.igst))
      .abs()
      .gt(ROUNDING);
  if (bill.items.length > 0 && off) {
    add(doc, 'GST_CHECK_TOTALS', 'The lines do not add up to the bill.');
  }
  return dedupe(out);
}

function checkParty(
  p: GstParty,
  fix: { kind: FixKind; id: string; name: string },
  needsGstin: boolean,
  add: (at: typeof fix, code: string, text: string) => void,
): void {
  if (p.gstin === NO_GSTIN) {
    if (needsGstin) add(fix, 'GST_CHECK_GSTIN_MISSING', 'The GST number is missing.');
  } else if (!gstinOk(p.gstin)) {
    add(fix, 'GST_CHECK_GSTIN_WRONG', `The GST number ${p.gstin} is wrong.`);
  }
  if (p.legalName.length < 3) add(fix, 'GST_CHECK_NAME', 'The name is missing.');
  if (p.addr1 === '') add(fix, 'GST_CHECK_ADDRESS', 'The address is missing.');
  if (p.place.length < 3) add(fix, 'GST_CHECK_PLACE', 'The place is missing.');
  if (p.stateCode === '') add(fix, 'GST_CHECK_STATE', 'The state is missing.');
  if (p.stateCode === OVERSEAS_STATE) return;
  if (p.pin === '') {
    add(fix, 'GST_CHECK_PIN_MISSING', 'The PIN code is missing.');
  } else if (!pinShapeOk(p.pin)) {
    add(fix, 'GST_CHECK_PIN_WRONG', `The PIN code ${p.pin} is wrong.`);
  } else if (p.stateCode !== '' && !pinInState(p.pin, p.stateCode)) {
    add(fix, 'GST_CHECK_PIN_STATE', `The PIN code ${p.pin} is not in the state of the GST number.`);
  }
}

/** The same item on two lines, or the same words twice, is one fault. */
function dedupe(faults: GstFault[]): GstFault[] {
  const seen = new Set<string>();
  return faults.filter((f) => {
    const key = `${f.code}|${f.kind}|${f.id || f.name}|${f.kind === 'BILL' ? f.text : ''}`;
    return seen.has(key) ? false : !!seen.add(key);
  });
}

export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

export interface FaultGroup extends GstFault {
  docs: { gdrId: string; accYear: string; docNo: string }[];
}

/** One group per thing to correct, the one that frees the most bills first. */
export function groupFaults(
  found: readonly { bill: GstBill; faults: readonly GstFault[] }[],
): FaultGroup[] {
  const groups = new Map<string, FaultGroup>();
  for (const { bill, faults } of found) {
    for (const f of faults) {
      const key = `${f.code}|${f.kind}|${f.id || f.name}`;
      const group = groups.get(key) ?? { ...f, docs: [] };
      if (!group.docs.some((d) => d.gdrId === bill.gdrId)) {
        group.docs.push({ gdrId: bill.gdrId, accYear: bill.accYear, docNo: bill.docNo });
      }
      groups.set(key, group);
    }
  }
  return [...groups.values()].sort(
    (a, b) => b.docs.length - a.docs.length || a.code.localeCompare(b.code),
  );
}
