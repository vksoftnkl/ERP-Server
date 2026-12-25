import { Prisma } from '@prisma/client';
import { pickScopedRow } from '../../master-lookup/utils/scoped-row.utils';

/**
 * Sales Bill rework R3 "charges" (addendum 2 rev 2, S3) — THE work-out of the bill's
 * freight, loading and unloading. PURE: no Prisma client, no Nest, no clock. The reader
 * (bill-auto-charges.reader.ts) hands it the rows it read; `/bills/auto-charges`, the save
 * check (bill-auto-charges.rule.ts), `/bills/validate` and `/bills/post` all run THIS code,
 * so the screen and the server cannot disagree by a paisa (A2-8).
 *
 *  - kg a unit (A2-4): the unit's weight on the item card, else its UQC when that is a weight,
 *    else the base unit's UQC × the conversion factor, else 0 (NO_WEIGHT).
 *  - km (A2-3): the ship-to address's, else the customer's, else the area's (0 = not set).
 *  - freight (A2-5): Σ kg × ₹ a kg of the km band, half up to the paisa, NO minimum (A2-23);
 *    shared over the freight lines by their kg, the last line with kg taking what is left.
 *  - loading / unloading (A2-6): qty × the 177 row's ₹ a bag for the unit's weight
 *    (from ≤ kg < to), each its own column.
 *  - item_basis (A2-18): freight and loading a unit from the item's price row; unloading 177.
 *  - every ₹ a bag / ₹ a unit is taken to 3 places before it is multiplied (A2-29).
 *  - kept rates (A2-25 … A2-27): an edit works a stored line out with what it was saved with.
 *  - a line that comes from a Sales Order line, directly or through a delivery challan (owner
 *    23-12, as 3.0): its ₹ a unit is the one SAVED ON THE ORDER LINE (soi_freight_qty,
 *    soi_load_qty; unloading takes the loading rate, with its own tick). Amount = billed qty ×
 *    that rate. No band, 177 row, price row, weight or item tick is read for it, and a rate of
 *    0 is 0. The other lines of the same bill are worked out by the mode, among themselves.
 */

type Dec = Prisma.Decimal;
const D = (v: Prisma.Decimal.Value): Dec => new Prisma.Decimal(v);
const ZERO = D(0);
const HALF_UP = Prisma.Decimal.ROUND_HALF_UP;

/** sales.freight_calc_type / sales.loading_calc_type. */
export type CalcType = 'auto' | 'item_basis' | 'manual';
export const CALC_TYPES: readonly CalcType[] = ['auto', 'item_basis', 'manual'];
/** The code default of both settings (app_setting_def): a company with no row is item_basis. */
export const DEFAULT_CALC_TYPE: CalcType = 'item_basis';

export const AUTO_ROLES = ['FREIGHT', 'LOADING', 'UNLOADING'] as const;
export type AutoRole = (typeof AUTO_ROLES)[number];

export type KmFrom = 'SHIP_TO' | 'CUSTOMER' | 'AREA' | 'KEPT';
export type FreightNote = 'NO_KM' | 'NO_BAND';
export type LineNote = 'NO_WEIGHT' | 'NO_LOAD_BAND';

/** A setting / stamped value as text → one of the three, else the code default. */
export function calcTypeOf(value: string | null | undefined): CalcType {
  const v = (value ?? '').trim().toLowerCase();
  return (CALC_TYPES as readonly string[]).includes(v) ? (v as CalcType) : DEFAULT_CALC_TYPE;
}

export function isAutoRole(value: string | null | undefined): value is AutoRole {
  return (AUTO_ROLES as readonly string[]).includes((value ?? '').toUpperCase());
}

// ─────────────────────────────────────────────────────────────────────────────
//  Facts the reader hands in
// ─────────────────────────────────────────────────────────────────────────────

export interface UnitFacts {
  /** item_unit_conversion.iuc_uom_weight (kg a unit on the item card). */
  uomWeight: Dec | null;
  /** The unit's UQC (item_unit_master.unit_uqc). */
  unitUqc: string | null;
  /** The base unit's UQC. */
  baseUqc: string | null;
  /** iuc_to_base_factor. */
  toBaseFactor: Dec | null;
}

export interface ItemFacts {
  allowFreight: boolean;
  allowLoading: boolean;
}

/** The item's headline price row for the unit (item_basis). */
export interface PriceFacts {
  freight: Dec;
  loading: Dec;
}

export interface ScopedRow {
  companyId: string | null;
  branchId: string | null;
}

export interface FreightBand extends ScopedRow {
  frId: string;
  fromKm: number;
  toKm: number;
  ratePerKg: Dec;
}

export interface LoadRow extends ScopedRow {
  ilcId: string;
  fromKg: Dec;
  toKg: Dec;
  load: Dec;
  unload: Dec;
}

/** One stored line as the bill kept it (A2-25). */
export interface KeptLine {
  itemId: string;
  unitId: string;
  kgPerUnit: Dec | null;
  hasFreight: boolean;
  freightQty: Dec;
  loadQty: Dec;
  unloadQty: Dec;
}

/** What a saved bill keeps (A2-25), read BEFORE the save / amend writes anything. */
export interface Kept {
  custId: string | null;
  shipAddrId: string | null;
  km: number | null;
  ratePerKg: Dec | null;
  lines: Map<string, KeptLine>;
  /**
   * Was the role worked out at the last save (its tick on, its row neither typed nor carried)?
   * A role that was not worked out kept no rate: its line figures were 0 by rule, not by rate,
   * so they are a gap (A2-27's "a gap is not a rate") and today's tables apply.
   */
  roleWorked: Record<AutoRole, boolean>;
}

/** The Sales Order line a bill line comes from, as the order saved it (owner 23-12, as 3.0). */
export interface OrderLineRate {
  itemId: string;
  /** soi_item_unit_id: an item_unit_conversion id. */
  unitId: string | null;
  /** That unit's iuc_to_base_factor. */
  toBaseFactor: Dec | null;
  /** soi_freight_qty: ₹ a unit of the ORDER line's unit. */
  freight: Dec;
  /** soi_load_qty: ₹ a unit to load; to unload is the same rate (3.0). */
  load: Dec;
}

export interface WorkOutLine {
  key: string;
  sbiId: string | null;
  itemId: string;
  /** sbi_item_unit_id: an item_unit_conversion id. */
  unitId: string;
  qty: Dec;
  /** Set = the line comes from this order line: its rates apply, not the mode's tables. */
  order?: OrderLineRate | null;
}

export interface WorkOutInput {
  companyId: string;
  branchId: string;
  /** false = a bill from before R3: answered as manual, nothing worked out (A2-28). */
  stamped: boolean;
  calc: { freight: CalcType; loading: CalcType };
  on: Record<AutoRole, boolean>;
  /** Roles NOT worked out on this bill: typed (A2-10), or an old row carried from an order. */
  skip: ReadonlySet<AutoRole>;
  /**
   * Roles whose row was carried from an order's charge row before 23-12-2026 (A2-31, replaced
   * by the order-line rates): answered `carried: true`. No new bill has one.
   */
  carried: ReadonlySet<AutoRole>;
  /** Roles this POSTED bill was posted without: they stay at zero (owner 23-12, postedZeroRoles). */
  postedZero: ReadonlySet<AutoRole>;
  custId: string | null;
  shipAddrId: string | null;
  km: { ship: number | null; cust: number | null; area: number | null };
  lines: WorkOutLine[];
  items: ReadonlyMap<string, ItemFacts>;
  units: ReadonlyMap<string, UnitFacts>;
  /** key `${itemId}|${unitId}`. */
  prices: ReadonlyMap<string, PriceFacts>;
  bands: readonly FreightBand[];
  loadRows: readonly LoadRow[];
  kept: Kept | null;
  /**
   * false on a bare /bills/post of a stored draft (A2-27) and on the amend of a POSTED bill
   * (owner 23-12): a stored line's zero is what it was saved with, not a gap to fill.
   */
  retryGaps: boolean;
}

// ─────────────────────────────────────────────────────────────────────────────
//  What it answers
// ─────────────────────────────────────────────────────────────────────────────

export interface RoleOut {
  calcType: CalcType;
  on: boolean;
  carried: boolean;
  amount: Dec;
  /** The part of `amount` that is billed qty × the order lines' own rates. */
  orderAmount: Dec;
}

export interface FreightOut extends RoleOut {
  km: number | null;
  kmFrom: KmFrom | null;
  ratePerKg: Dec | null;
  rateKept: boolean;
  band: { frId: string; fromKm: number; toKm: number } | null;
  /** Σ kg of the freight lines. */
  kg: Dec;
  note: FreightNote | null;
}

export interface LoadOut extends RoleOut {
  bags: Dec;
}

export interface LineOut {
  key: string;
  sbiId: string | null;
  /** The line used its stored kg a unit and rates (A2-26). */
  kept: boolean;
  /** The line comes from a Sales Order line: its rates are the order line's (or kept from it). */
  fromOrder: boolean;
  kgPerUnit: Dec;
  hasFreight: boolean;
  /** ₹ a unit (3 places): kg a unit × ₹ a kg, or the price row's. */
  freightQty: Dec;
  /** The line's share of the bill's freight. */
  freightAmt: Dec;
  /** ₹ a bag (3 places). */
  loadQty: Dec;
  loadAmt: Dec;
  unloadQty: Dec;
  unloadAmt: Dec;
  notes: LineNote[];
}

export interface WorkOutResult {
  chargesStamped: boolean;
  freight: FreightOut;
  loading: LoadOut;
  unloading: LoadOut;
  items: LineOut[];
  /**
   * What a save keeps (A2-25). km / ratePerKg: set only when auto freight found its band.
   * kg: false when both calc types are manual — nothing was worked out, so no kg is kept.
   */
  keep: { km: number | null; ratePerKg: Dec | null; kg: boolean };
}

// ─────────────────────────────────────────────────────────────────────────────
//  Small rules
// ─────────────────────────────────────────────────────────────────────────────

export const round2 = (v: Dec): Dec => v.toDecimalPlaces(2, HALF_UP);
export const round3 = (v: Dec): Dec => v.toDecimalPlaces(3, HALF_UP);

/** UQCs that are a weight, in kg (A2-4 step 2). */
const UQC_KG: Readonly<Record<string, string>> = {
  KGS: '1',
  GMS: '0.001',
  QTL: '100',
  TON: '1000',
};

function uqcKg(uqc: string | null | undefined): Dec | null {
  const kg = UQC_KG[(uqc ?? '').trim().toUpperCase()];
  return kg ? D(kg) : null;
}

/** A2-4: kg a unit, 6 places (iuc_uom_weight's scale); 0 = no weight. */
export function kgPerUnitOf(u: UnitFacts | undefined | null): Dec {
  if (!u) {
    return ZERO;
  }
  if (u.uomWeight && u.uomWeight.gt(0)) {
    return u.uomWeight.toDecimalPlaces(6, HALF_UP);
  }
  const own = uqcKg(u.unitUqc);
  if (own) {
    return own;
  }
  const base = uqcKg(u.baseUqc);
  if (base && u.toBaseFactor && u.toBaseFactor.gt(0)) {
    return base.mul(u.toBaseFactor).toDecimalPlaces(6, HALF_UP);
  }
  return ZERO;
}

/** A2-3: the first km that is set (> 0). */
export function resolveKm(km: {
  ship: number | null;
  cust: number | null;
  area: number | null;
}): { km: number; from: Exclude<KmFrom, 'KEPT'> } | null {
  if (km.ship !== null && km.ship > 0) return { km: km.ship, from: 'SHIP_TO' };
  if (km.cust !== null && km.cust > 0) return { km: km.cust, from: 'CUSTOMER' };
  if (km.area !== null && km.area > 0) return { km: km.area, from: 'AREA' };
  return null;
}

/** Company + branch > company > branch > all; a tie: the narrower band, then the lower "from". */
function pickBand<T extends ScopedRow>(
  rows: readonly T[],
  companyId: string,
  branchId: string,
  band: { from: (row: T) => Dec | number; to: (row: T) => Dec | number },
): T | null {
  // A row naming ANOTHER company or branch never applies.
  const mine = rows.filter(
    (r) =>
      (r.companyId === null || r.companyId === companyId) &&
      (r.branchId === null || r.branchId === branchId),
  );
  return pickScopedRow(mine, companyId, branchId, {
    companyId: (r) => r.companyId,
    branchId: (r) => r.branchId,
    band,
  });
}

/** The km band of a bill (inclusive at both ends, as today's lookup). */
export function matchFreightBand(
  bands: readonly FreightBand[],
  km: number,
  companyId: string,
  branchId: string,
): FreightBand | null {
  return pickBand(
    bands.filter((b) => b.fromKm <= km && km <= b.toKm),
    companyId,
    branchId,
    { from: (b) => b.fromKm, to: (b) => b.toKm },
  );
}

/** The 177 row of a bag weight: from ≤ kg < to (A2-6). */
export function matchLoadRow(
  rows: readonly LoadRow[],
  kg: Dec,
  companyId: string,
  branchId: string,
): LoadRow | null {
  return pickBand(
    rows.filter((r) => r.fromKg.lte(kg) && kg.lt(r.toKg)),
    companyId,
    branchId,
    { from: (r) => r.fromKg, to: (r) => r.toKg },
  );
}

/**
 * A2-5: share `total` over the lines by weight, each share half up to the paisa; the LAST
 * line with weight takes what is left, so the shares add up to the paisa. Lines without
 * weight get 0.
 */
export function spreadByWeight(total: Dec, weights: readonly Dec[]): Dec[] {
  const sum = weights.reduce((s, w) => s.plus(w), ZERO);
  const out = weights.map(() => ZERO);
  if (sum.lte(0) || total.isZero()) {
    return out;
  }
  let last = -1;
  weights.forEach((w, i) => {
    if (w.gt(0)) last = i;
  });
  let given = ZERO;
  weights.forEach((w, i) => {
    if (!w.gt(0) || i === last) return;
    out[i] = round2(total.mul(w).div(sum));
    given = given.plus(out[i]);
  });
  out[last] = total.minus(given);
  return out;
}

// ─────────────────────────────────────────────────────────────────────────────
//  The work-out
// ─────────────────────────────────────────────────────────────────────────────

const ROLE_CALC: Record<AutoRole, 'freight' | 'loading'> = {
  FREIGHT: 'freight',
  LOADING: 'loading',
  UNLOADING: 'loading',
};

export function calcOfRole(calc: WorkOutInput['calc'], role: AutoRole): CalcType {
  return calc[ROLE_CALC[role]];
}

interface LinePlan {
  line: WorkOutLine;
  /** The stored line, when its item and unit are unchanged. */
  stored: KeptLine | null;
  /** kgPerUnit is the stored one (A2-26); false = today's (a new / changed line, or a gap). */
  kgKept: boolean;
  kgPerUnit: Dec;
  hasFreight: boolean;
  allowLoading: boolean;
  /** ₹ a unit of THIS line's unit from its order line (3 places); null = no order line. */
  order: { freight: Dec; load: Dec; unload: Dec } | null;
  notes: LineNote[];
}

export function workOutCharges(input: WorkOutInput): WorkOutResult {
  const stamped = input.stamped;
  const calcOf = (role: AutoRole): CalcType => (stamped ? calcOfRole(input.calc, role) : 'manual');
  /** Worked out on this bill: ticked, auto / item_basis, not carried or typed. */
  const candidate = (role: AutoRole): boolean =>
    stamped && input.on[role] && calcOf(role) !== 'manual' && !input.skip.has(role);
  const active = (role: AutoRole): boolean => candidate(role) && !input.postedZero.has(role);
  const kept = stamped ? input.kept : null;

  const plans = input.lines.map((line) => planLine(input, line, kept));

  // ── freight ──────────────────────────────────────────────────────────────
  const freightCalc = calcOf('FREIGHT');
  const freight: FreightOut = {
    calcType: freightCalc,
    on: input.on.FREIGHT,
    carried: input.carried.has('FREIGHT'),
    amount: ZERO,
    orderAmount: ZERO,
    km: null,
    kmFrom: null,
    ratePerKg: null,
    rateKept: false,
    band: null,
    kg: ZERO,
    note: null,
  };
  // The kg the MODE works with: an order line's freight is qty × its own rate, not by weight.
  const lineKg = plans.map((p) =>
    !p.order && p.hasFreight && p.line.qty.gt(0) ? p.line.qty.mul(p.kgPerUnit) : ZERO,
  );
  freight.kg = round3(lineKg.reduce((s, w) => s.plus(w), ZERO));
  let freightQty = plans.map(() => ZERO);
  let freightAmt = plans.map(() => ZERO);
  const keep: WorkOutResult['keep'] = {
    km: null,
    ratePerKg: null,
    kg: calcOf('FREIGHT') !== 'manual' || calcOf('LOADING') !== 'manual',
  };
  if (active('FREIGHT') && freightCalc === 'auto') {
    const rate = freightRate(input, kept, freight);
    if (plans.length > 0 && plans.every((p) => p.order)) {
      // Nothing here is charged by the km: a missing km or band is no fault of this bill.
      freight.note = null;
    }
    if (rate) {
      keep.km = freight.km;
      keep.ratePerKg = rate;
      const exact = lineKg.reduce((s, w) => s.plus(w), ZERO);
      freight.amount = exact.gt(0) ? round2(exact.mul(rate)) : ZERO;
      freightAmt = spreadByWeight(freight.amount, lineKg);
      freightQty = plans.map((p) =>
        !p.order && p.hasFreight ? round3(p.kgPerUnit.mul(rate)) : ZERO,
      );
    }
  } else if (active('FREIGHT') && freightCalc === 'item_basis') {
    freightQty = plans.map((p) => {
      if (p.order || !p.hasFreight) return ZERO;
      if (p.stored && kept?.roleWorked.FREIGHT) return round3(p.stored.freightQty);
      return round3(input.prices.get(priceKey(p.line))?.freight ?? ZERO);
    });
    freightAmt = plans.map((p, i) =>
      p.line.qty.gt(0) ? round2(p.line.qty.mul(freightQty[i])) : ZERO,
    );
    freight.amount = freightAmt.reduce((s, a) => s.plus(a), ZERO);
  }
  if (active('FREIGHT')) {
    // Order lines, in either mode: billed qty × the order line's ₹ a unit (kept, on a saved bill).
    plans.forEach((p, i) => {
      if (!p.order) return;
      freightQty[i] = p.order.freight;
      freightAmt[i] = p.line.qty.gt(0) ? round2(p.line.qty.mul(p.order.freight)) : ZERO;
      freight.orderAmount = freight.orderAmount.plus(freightAmt[i]);
    });
    freight.amount = freight.amount.plus(freight.orderAmount);
  }

  // ── loading / unloading ─────────────────────────────────────────────────
  const load = loadRole(input, plans, kept, 'LOADING', calcOf('LOADING'), active('LOADING'));
  const unload = loadRole(
    input,
    plans,
    kept,
    'UNLOADING',
    calcOf('UNLOADING'),
    active('UNLOADING'),
  );

  // ── notes: only where the line needs a weight it does not have ─────────
  const freightNeedsKg = active('FREIGHT') && freightCalc === 'auto';
  const loadNeedsKg = (active('LOADING') && calcOf('LOADING') === 'auto') || active('UNLOADING');
  plans.forEach((p, i) => {
    const needsKg = (freightNeedsKg && p.hasFreight) || (loadNeedsKg && p.allowLoading);
    if (p.kgPerUnit.isZero() && needsKg && !p.order) {
      p.notes.unshift('NO_WEIGHT');
    }
    if (load.missing[i] || unload.missing[i]) {
      p.notes.push('NO_LOAD_BAND');
    }
  });

  return {
    chargesStamped: stamped,
    freight,
    loading: load.out,
    unloading: unload.out,
    items: plans.map((p, i) => ({
      key: p.line.key,
      sbiId: p.line.sbiId,
      kept: p.kgKept,
      fromOrder: p.order !== null,
      kgPerUnit: p.kgPerUnit,
      hasFreight: p.hasFreight,
      freightQty: freightQty[i],
      freightAmt: freightAmt[i],
      loadQty: load.qty[i],
      loadAmt: load.amt[i],
      unloadQty: unload.qty[i],
      unloadAmt: unload.amt[i],
      notes: [...new Set(p.notes)],
    })),
    keep,
  };
}

const priceKey = (l: { itemId: string; unitId: string }) => `${l.itemId}|${l.unitId}`;

/**
 * A2-26 / A2-27: a stored line whose item and unit are unchanged keeps its kg a unit; one kept
 * at 0 kg is a gap, worked out from today's data (unless the caller is a bare post, which never
 * retries a gap). An item_basis freight needs no weight, so 0 kg is no gap for it.
 */
function planLine(input: WorkOutInput, line: WorkOutLine, kept: Kept | null): LinePlan {
  const found = line.sbiId ? kept?.lines.get(line.sbiId) : undefined;
  const stored =
    found && found.itemId === line.itemId && found.unitId === line.unitId ? found : null;
  const storedKg = stored?.kgPerUnit ?? null;
  const kgKept = storedKg !== null && (storedKg.gt(0) || !input.retryGaps);
  const item = input.items.get(line.itemId);
  // "Allow freight" is kept only where freight was worked out at the last save: with the tick
  // off, or a typed / carried row, the stored flag says nothing.
  const freightKept =
    stored !== null &&
    kept!.roleWorked.FREIGHT &&
    (kgKept || calcOfRole(input.calc, 'FREIGHT') === 'item_basis');
  const order = orderRatesOf(input, line, stored, kept);
  return {
    line,
    stored,
    kgKept,
    kgPerUnit: kgKept ? storedKg : kgPerUnitOf(input.units.get(line.unitId)),
    // An order line carries freight when its rate says so, whatever the item card says (3.0).
    hasFreight: order
      ? order.freight.gt(0)
      : freightKept
        ? stored.hasFreight
        : (item?.allowFreight ?? false),
    allowLoading: item?.allowLoading ?? false,
    order,
    notes: [],
  };
}

/**
 * Owner 23-12 (as 3.0): the ₹ a unit of a line that comes from a Sales Order line, 3 places.
 *  - A stored line keeps the rate it was saved with (Q4 b), a kept 0 included: an order line's
 *    zero is its rate, never a gap.
 *  - Else the order line's own rate. Unloading has no rate of its own: it is the loading rate.
 *  - Another unit of the same item on the bill line: the rate is taken over by the two units'
 *    base factors (₹ 50 a bag of 50 kg = ₹ 1 a kg); a factor missing = the rate as it is.
 *  - Another ITEM on the bill line than on the order line: not an order line, the mode applies.
 */
function orderRatesOf(
  input: WorkOutInput,
  line: WorkOutLine,
  stored: KeptLine | null,
  kept: Kept | null,
): { freight: Dec; load: Dec; unload: Dec } | null {
  const o = line.order;
  if (!o || o.itemId !== line.itemId) {
    return null;
  }
  let k = D(1);
  if (o.unitId && o.unitId !== line.unitId) {
    const mine = input.units.get(line.unitId)?.toBaseFactor;
    if (mine?.gt(0) && o.toBaseFactor?.gt(0)) {
      k = mine.div(o.toBaseFactor);
    }
  }
  const load = round3(o.load.mul(k));
  const was = (role: AutoRole) => (stored && kept?.roleWorked[role] ? stored : null);
  return {
    freight: round3(was('FREIGHT')?.freightQty ?? o.freight.mul(k)),
    load: round3(was('LOADING')?.loadQty ?? load),
    unload: round3(was('UNLOADING')?.unloadQty ?? load),
  };
}

/** A2-26 / A2-27: does the line keep its stored ₹ a bag for this role? */
function keepsLoadRate(
  input: WorkOutInput,
  p: LinePlan,
  kept: Kept | null,
  role: 'LOADING' | 'UNLOADING',
  calcType: CalcType,
): boolean {
  if (!p.stored || !kept?.roleWorked[role]) return false;
  if (!input.retryGaps) return true;
  // No weight at the last save: a gap, but for an item_basis loading that had its price row.
  if (!p.kgKept) {
    return role === 'LOADING' && calcType === 'item_basis' && p.stored.loadQty.gt(0);
  }
  // Allowed, weighed, and kept at 0.00 to load AND to unload: no 177 row then, a gap.
  return !(p.allowLoading && p.stored.loadQty.isZero() && p.stored.unloadQty.isZero());
}

/** The bill's ₹ a kg — kept, or today's band — and the freight header facts. */
function freightRate(input: WorkOutInput, kept: Kept | null, out: FreightOut): Dec | null {
  const sameParty =
    kept !== null && kept.custId === input.custId && kept.shipAddrId === input.shipAddrId;
  if (sameParty && kept!.ratePerKg !== null && kept!.roleWorked.FREIGHT) {
    out.km = kept!.km;
    out.kmFrom = 'KEPT';
    out.ratePerKg = kept!.ratePerKg;
    out.rateKept = true;
    return kept!.ratePerKg;
  }
  if (sameParty && !input.retryGaps && kept!.roleWorked.FREIGHT) {
    // Worked out at the last save and no rate kept: no freight then, none now. (A posted typed
    // or carried freight that the amend takes off is worked out from today's band.)
    return null;
  }
  const km = resolveKm(input.km);
  if (!km) {
    out.note = 'NO_KM';
    return null;
  }
  out.km = km.km;
  out.kmFrom = km.from;
  const band = matchFreightBand(input.bands, km.km, input.companyId, input.branchId);
  if (!band) {
    out.note = 'NO_BAND';
    return null;
  }
  out.band = { frId: band.frId, fromKm: band.fromKm, toKm: band.toKm };
  out.ratePerKg = band.ratePerKg;
  return band.ratePerKg;
}

function loadRole(
  input: WorkOutInput,
  plans: LinePlan[],
  kept: Kept | null,
  role: 'LOADING' | 'UNLOADING',
  calcType: CalcType,
  isActive: boolean,
): { out: LoadOut; qty: Dec[]; amt: Dec[]; missing: boolean[] } {
  const qty = plans.map(() => ZERO);
  const amt = plans.map(() => ZERO);
  const missing = plans.map(() => false);
  const out: LoadOut = {
    calcType,
    on: input.on[role],
    carried: input.carried.has(role),
    amount: ZERO,
    orderAmount: ZERO,
    bags: ZERO,
  };
  if (!isActive) {
    return { out, qty, amt, missing };
  }
  plans.forEach((p, i) => {
    let rate: Dec;
    if (p.order) {
      rate = role === 'LOADING' ? p.order.load : p.order.unload;
    } else if (keepsLoadRate(input, p, kept, role, calcType)) {
      rate = role === 'LOADING' ? p.stored!.loadQty : p.stored!.unloadQty;
    } else if (!p.allowLoading) {
      rate = ZERO;
    } else if (role === 'LOADING' && calcType === 'item_basis') {
      rate = input.prices.get(priceKey(p.line))?.loading ?? ZERO;
    } else if (p.kgPerUnit.gt(0)) {
      const row = matchLoadRow(input.loadRows, p.kgPerUnit, input.companyId, input.branchId);
      if (!row) missing[i] = true;
      rate = row ? (role === 'LOADING' ? row.load : row.unload) : ZERO;
    } else {
      rate = ZERO;
    }
    qty[i] = round3(rate);
    amt[i] = p.line.qty.gt(0) ? round2(p.line.qty.mul(qty[i])) : ZERO;
    if (qty[i].gt(0) && p.line.qty.gt(0)) {
      out.bags = out.bags.plus(p.line.qty);
    }
    if (p.order) {
      out.orderAmount = out.orderAmount.plus(amt[i]);
    }
  });
  out.amount = amt.reduce((s, a) => s.plus(a), ZERO);
  return { out, qty, amt, missing };
}
