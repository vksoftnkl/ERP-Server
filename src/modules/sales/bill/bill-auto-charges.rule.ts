import { Prisma } from '@prisma/client';
import type { SalesRefusal } from '../posting/types/posting.types';
import { SaleBillErrorCode } from './types/sale-bill-error-codes';
import {
  AUTO_ROLES,
  calcOfRole,
  type AutoRole,
  type CalcType,
  type LineOut,
  type WorkOutResult,
} from './bill-auto-charges';
import { isTypedMethod, type CarrySourceFact } from './bill-auto-charges.reader';

/**
 * Sales Bill R3 (addendum 2 rev 2, S4) — the save check of the three charges. PURE.
 *
 * It judges a bill AS IT STANDS (a saved draft read back, or a /validate body) against the
 * work-out of the same lines (bill-auto-charges.ts), and answers refusals; the caller throws
 * them (422 via throwSalesRefusals) or lists them (/bills/validate). Nothing runs for a bill
 * from before R3 (A2-28). Per charge:
 *  - shape, whatever the mode (SALE_BILL_CHARGE_ROW_WRONG): two rows of the role, unless each
 *    is carried from a different order row (a bill of several orders); a row whose
 *    tax flags do not go together (hasTaxShape) or not of type ADD; a row, a line figure or a header
 *    figure with the tick off; the header not the row. Manual mode checks nothing else of the charge.
 *  - a row carried from an order's charge row (rule 4, A2-34): since 23-12-2026 (owner: as 3.0,
 *    the order LINES' rates) no bill takes one any more. Only a row the stored bill already
 *    holds passes, judged as before: its source a live ORDER row of the same
 *    role on an order of this bill, or the row this bill was POSTED with, at no more than it
 *    took then (the order may have dropped it since); lines 0; MANUAL basis needs the rate right.
 *  - a typed row (FIXED, rule 2 / A2-10): the rate right, else
 *    SALE_BILL_CHARGE_TYPED_NOT_ALLOWED; lines 0. The amount the stored bill already holds as
 *    typed passes without the right (owner 22-12); so does a MANUAL carried one.
 *  - worked out (rule 1): every line figure, the row and the header exactly as the work-out
 *    (SALE_BILL_CHARGE_CHANGED, params { charge, expected, sent, lineText, line? }), and the
 *    row the sum of its lines (rule 3).
 * Then per line: its before-tax charges must hold what it has of the three, those with an
 * after-tax row left out.
 */

type Dec = Prisma.Decimal;
const ZERO = new Prisma.Decimal(0);

export interface RuleLine {
  lineNo: number;
  hasFreight: boolean;
  freightQty: Dec;
  freightAmt: Dec;
  loadQty: Dec;
  loadAmt: Dec;
  unloadQty: Dec;
  unloadAmt: Dec;
  chrgBeforeTax: Dec | null;
}

export interface RuleCharge {
  role: AutoRole | null;
  method: string | null;
  type: string | null;
  beforeTax: boolean;
  taxApl: boolean;
  taxCode: string | null;
  amount: Dec;
  srcCdId: string | null;
  carryBasis: string | null;
}

export interface RuleBill {
  stamped: boolean;
  calc: { freight: CalcType; loading: CalcType };
  on: Record<AutoRole, boolean>;
  header: Record<AutoRole, Dec>;
  /** The orders this bill comes from: named by its header or lines, or behind its challans. */
  orderIds: ReadonlySet<string>;
  lines: RuleLine[];
  /** Live rows only; a 0.00 row counts as no row. */
  charges: RuleCharge[];
}

export const CHARGE_LABEL: Record<AutoRole, string> = {
  FREIGHT: 'Freight',
  LOADING: 'Loading',
  UNLOADING: 'Unloading',
};

const HEADER_FIELD: Record<AutoRole, string> = {
  FREIGHT: 'sbFreightAmt',
  LOADING: 'sbLoadAmt',
  UNLOADING: 'sbUnloadAmt',
};

type LineKey = 'freightQty' | 'freightAmt' | 'loadQty' | 'loadAmt' | 'unloadQty' | 'unloadAmt';
const LINE_FIELDS: Record<AutoRole, { key: LineKey; field: string; places: number }[]> = {
  FREIGHT: [
    { key: 'freightQty', field: 'sbiFreightQty', places: 3 },
    { key: 'freightAmt', field: 'sbiFreightAmt', places: 2 },
  ],
  LOADING: [
    { key: 'loadQty', field: 'sbiLoadQty', places: 3 },
    { key: 'loadAmt', field: 'sbiLoadAmt', places: 2 },
  ],
  UNLOADING: [
    { key: 'unloadQty', field: 'sbiUnloadQty', places: 3 },
    { key: 'unloadAmt', field: 'sbiUnloadAmt', places: 2 },
  ],
};

const LINE_AMOUNT: Record<AutoRole, LineKey> = {
  FREIGHT: 'freightAmt',
  LOADING: 'loadAmt',
  UNLOADING: 'unloadAmt',
};

/**
 * Before tax: taxed with the goods, so no GST of its own. After tax: with or without its own GST, and a rate only with
 * it. The row follows the Charge Master's "Apply Before Tax" (owner, 01-01-2027; replaces A2-7). It is not compared with
 * the master: a saved row keeps its own tick, and a till may hold an older list.
 */
function hasTaxShape(c: RuleCharge): boolean {
  return c.taxApl ? !c.beforeTax : !c.taxCode;
}

/** The three are charged, never taken off: a type other than ADD (blank = ADD, the column's default). */
const isAdded = (c: RuleCharge): boolean =>
  ['', 'ADD'].includes((c.type ?? '').trim().toUpperCase());

const liveRows = (bill: RuleBill, role: AutoRole) =>
  bill.charges.filter((c) => c.role === role && !c.amount.isZero());

/**
 * The roles the work-out must leave alone on this bill: a carried row (A2-31) and a typed
 * row (A2-10) are not worked out, and their lines carry 0.
 */
export function rolesNotWorked(bill: Pick<RuleBill, 'charges'>): {
  skip: Set<AutoRole>;
  carried: Set<AutoRole>;
} {
  const skip = new Set<AutoRole>();
  const carried = new Set<AutoRole>();
  for (const c of bill.charges) {
    if (!c.role || c.amount.isZero()) continue;
    if (c.srcCdId) {
      carried.add(c.role);
      skip.add(c.role);
    } else if (isTypedMethod(c.method)) {
      skip.add(c.role);
    }
  }
  return { skip, carried };
}

export function autoChargeRefusals(input: {
  bill: RuleBill;
  /** The work-out of the SAME lines, in the same order. */
  expected: WorkOutResult;
  canEditRate: boolean;
  /** The charge rows the bill held before this save (a bare post: the draft's own). */
  storedCharges: readonly RuleCharge[];
  /** The charge rows the bill was POSTED with, when this is its amend; else none. */
  postedCharges: readonly RuleCharge[];
  sources: ReadonlyMap<string, CarrySourceFact>;
}): SalesRefusal[] {
  const { bill, expected } = input;
  if (!bill.stamped) {
    return [];
  }
  const out: SalesRefusal[] = [];
  const rowWrong = (role: AutoRole, why: string, extra: Partial<SalesRefusal> = {}) =>
    out.push({
      code: SaleBillErrorCode.CHARGE_ROW_WRONG,
      message: `${CHARGE_LABEL[role]}: ${why}`,
      field: 'charges',
      params: { charge: CHARGE_LABEL[role] },
      ...extra,
    });
  const mayType = (row: RuleCharge): boolean =>
    input.canEditRate || input.storedCharges.some((was) => sameTyped(was, row));
  const postedWith = (row: RuleCharge): boolean =>
    input.postedCharges.some(
      (was) => was.srcCdId === row.srcCdId && was.role === row.role && row.amount.lte(was.amount),
    );
  const lineFigure = (role: AutoRole) =>
    bill.lines.find((l) => LINE_FIELDS[role].some((f) => !l[f.key].isZero()));

  for (const role of AUTO_ROLES) {
    const rows = liveRows(bill, role);
    const row = rows[0];
    const rowAmt = rows.reduce((sum, r) => sum.plus(r.amount), ZERO);
    const sources = new Set(rows.map((r) => r.srcCdId).filter(Boolean));
    if (rows.length > 1 && sources.size !== rows.length) {
      rowWrong(role, `${rows.length} rows of one charge`);
      continue;
    }
    if (!rows.every(hasTaxShape)) {
      rowWrong(
        role,
        'the row is either before tax or has its own GST, and a GST rate only with its own GST',
      );
      continue;
    }
    if (!rows.every(isAdded)) {
      rowWrong(role, 'the row must be added to the bill (type ADD), not deducted');
      continue;
    }
    if (!bill.on[role]) {
      const line = lineFigure(role);
      if (row || line || !bill.header[role].isZero()) {
        rowWrong(
          role,
          line
            ? `line ${line.lineNo} carries a figure with the tick off`
            : 'a figure with the tick off',
          line ? { line: line.lineNo, field: 'items' } : {},
        );
      }
      continue;
    }
    const headerIsRow = () => {
      if (!bill.header[role].eq(rowAmt)) {
        rowWrong(
          role,
          `the header (${fmt(bill.header[role], 2)}) is not the row (${fmt(rowAmt, 2)})`,
          { field: HEADER_FIELD[role] },
        );
      }
    };
    // A typed or carried row is spread by value like any charge: its lines carry 0 for it.
    const linesAreZero = () => {
      const line = lineFigure(role);
      if (line) {
        rowWrong(role, `line ${line.lineNo} carries a figure for a typed or carried charge`, {
          line: line.lineNo,
          field: 'items',
        });
      }
    };
    // Owner 23-12-2026: no bill carries the order's charge ROW of these three any more, typed by
    // hand (manual) or not. Only a bill that already holds such a row keeps it.
    const heldBefore = (r: RuleCharge) =>
      [...input.storedCharges, ...input.postedCharges].some(
        (was) => was.srcCdId === r.srcCdId && was.role === r.role && !was.amount.isZero(),
      );
    if (rows.some((r) => r.srcCdId && !heldBefore(r))) {
      rowWrong(
        role,
        'it is no longer carried from the order’s charge: the bill works it out from the order lines',
      );
      continue;
    }
    if (calcOfRole(bill.calc, role) === 'manual') {
      headerIsRow();
      continue;
    }
    if (row?.srcCdId) {
      const fromThisBillsOrder = (r: RuleCharge) => {
        const src = input.sources.get(r.srcCdId!);
        return (
          !!src &&
          (src.live || postedWith(r)) &&
          src.docType === 'ORDER' &&
          src.role === role &&
          bill.orderIds.has(src.docId)
        );
      };
      if (!rows.every(fromThisBillsOrder)) {
        rowWrong(
          role,
          'the carried row does not name a live order row of the same charge on this bill',
        );
        continue;
      }
      linesAreZero();
      headerIsRow();
      if (rows.some((r) => (r.carryBasis ?? '').toUpperCase() === 'MANUAL' && !mayType(r))) {
        out.push(typedNotAllowed(role));
      }
      continue;
    }
    if (row && isTypedMethod(row.method)) {
      if (!mayType(row)) {
        out.push(typedNotAllowed(role));
        continue;
      }
      linesAreZero();
      headerIsRow();
      continue;
    }
    // ── worked out: exact to the paisa ────────────────────────────────────
    const exp = {
      FREIGHT: expected.freight,
      LOADING: expected.loading,
      UNLOADING: expected.unloading,
    }[role];
    let linesTotal = ZERO;
    bill.lines.forEach((line, i) => {
      const want: LineOut | undefined = expected.items[i];
      linesTotal = linesTotal.plus(line[LINE_AMOUNT[role]]);
      if (!want) return;
      if (role === 'FREIGHT' && line.hasFreight !== want.hasFreight) {
        out.push(
          changed(
            role,
            yesNo(want.hasFreight),
            yesNo(line.hasFreight),
            'sbiHasFreight',
            line.lineNo,
          ),
        );
      }
      for (const f of LINE_FIELDS[role]) {
        if (!line[f.key].eq(want[f.key])) {
          out.push(
            changed(
              role,
              fmt(want[f.key], f.places),
              fmt(line[f.key], f.places),
              f.field,
              line.lineNo,
            ),
          );
        }
      }
    });
    if (!rowAmt.eq(exp.amount)) {
      out.push(changed(role, fmt(exp.amount, 2), fmt(rowAmt, 2), 'cdAmount'));
    }
    if (!bill.header[role].eq(exp.amount)) {
      out.push(changed(role, fmt(exp.amount, 2), fmt(bill.header[role], 2), HEADER_FIELD[role]));
    }
    if (!rowAmt.eq(linesTotal)) {
      rowWrong(
        role,
        `the row (${fmt(rowAmt, 2)}) is not the sum of its lines (${fmt(linesTotal, 2)})`,
      );
    }
    headerIsRow();
  }

  // A line's before-tax charges must hold its freight, loading and unloading (S4 rule 3). One with
  // an after-tax row sits in the line's after-tax part instead. A before-tax DEDUCT row lowers that
  // figure by its own share, which this check cannot see, so a bill with one is left to the "bill
  // adds up" guard (SALES_AMOUNT_MISMATCH).
  const hasBeforeTaxDeduct = bill.charges.some(
    (c) => c.beforeTax && (c.type ?? '').toUpperCase() === 'DEDUCT' && !c.amount.isZero(),
  );
  if (!hasBeforeTaxDeduct) {
    const withGoods = AUTO_ROLES.filter((role) => liveRows(bill, role).every((c) => c.beforeTax));
    for (const line of bill.lines) {
      const held = withGoods.filter((role) => !line[LINE_AMOUNT[role]].isZero());
      const roles = held.reduce((sum, role) => sum.plus(line[LINE_AMOUNT[role]]), ZERO);
      if (roles.gt(0) && (line.chrgBeforeTax ?? ZERO).lt(roles)) {
        const names = held.map((role) => CHARGE_LABEL[role].toLowerCase()).join(' + ');
        rowWrong(
          held[0],
          `line ${line.lineNo}: before-tax charges ${fmt(line.chrgBeforeTax ?? ZERO, 2)} are less than its ${names} ${fmt(roles, 2)}`,
          { line: line.lineNo, field: 'sbiChrgBeforeTax' },
        );
      }
    }
  }
  return out;
}

/** How a row's amount was typed: by hand, or over an order's row (MANUAL); null = not typed. */
function typedAs(c: RuleCharge): string | null {
  if (c.srcCdId) {
    return (c.carryBasis ?? '').toUpperCase() === 'MANUAL' ? `MANUAL|${c.srcCdId}` : null;
  }
  return isTypedMethod(c.method) ? 'FIXED' : null;
}

/** The same typed charge at the same amount as the stored bill's. */
function sameTyped(was: RuleCharge, now: RuleCharge): boolean {
  const how = typedAs(now);
  return how !== null && typedAs(was) === how && was.role === now.role && was.amount.eq(now.amount);
}

function typedNotAllowed(role: AutoRole): SalesRefusal {
  return {
    code: SaleBillErrorCode.CHARGE_TYPED_NOT_ALLOWED,
    message: `You may not type the ${CHARGE_LABEL[role]} amount yourself`,
    field: 'charges',
    params: { charge: CHARGE_LABEL[role] },
  };
}

function changed(
  role: AutoRole,
  expected: string,
  sent: string,
  field: string,
  line?: number,
): SalesRefusal {
  const lineText = line === undefined ? '' : ` on line ${line}`;
  return {
    code: SaleBillErrorCode.CHARGE_CHANGED,
    message: `${CHARGE_LABEL[role]} is now ${expected}, not ${sent}${lineText}`,
    field,
    ...(line === undefined ? {} : { line }),
    params: {
      charge: CHARGE_LABEL[role],
      expected,
      sent,
      lineText,
      ...(line === undefined ? {} : { line }),
    },
  };
}

const yesNo = (v: boolean) => (v ? 'Yes' : 'No');

function fmt(v: Dec, places: number): string {
  return v.toFixed(places, Prisma.Decimal.ROUND_HALF_UP);
}
