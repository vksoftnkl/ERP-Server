import { Prisma } from '@prisma/client';
import {
  pickSlab,
  slabLineRate,
  toTaxBasis,
  type QtySlab,
} from '../../Inventory/items-qty-price-master/qty-slab.rules';
import {
  HEADLINE_KEY,
  livePriceRows,
  resolveEffectivePrice,
  toDay,
  type PriceRowScope,
} from '../../Inventory/items-price-master/price-resolver';
import type {
  AheadEntry,
  CustRateHiddenReason,
  GroupByChoice,
  NoPriceChoice,
  PriceLevel,
  PriceListRow,
  RowStock,
  RunChoices,
  RunTiles,
  ShowChoice,
  UnitCell,
  UnitRole,
  UnitsChoice,
} from './types/price-list.types';

/**
 * Price List (menu 317) — the PURE rules (plan §5.1 price-list.rules.ts):
 * unit pick and pair (Q27 / Q52 / Q53), level cells, the customer rate
 * (decision 5: the bill's rate at qty 1), no-price chips (Q9 / Q29),
 * changed / ahead (Q14 / PL-15), the paper line texts (Q52), the Compact
 * pairing (Q64), the template choices v1 check (Q49) and Valid-until days.
 * No database, no request. Money is Prisma.Decimal until it becomes text.
 */

type Dec = Prisma.Decimal;
export const D0 = new Prisma.Decimal(0);
const D1 = new Prisma.Decimal(1);

/** More products than this refuses PRICE_LIST_TOO_MANY_ITEMS. */
export const ITEM_CAP = 20_000;
export const DEFAULT_LIMIT = 100;
export const MAX_LIMIT = 500;
export const GREETING_MAX = 200;
export const MESSAGE_MAX = 400;
export const TEMPLATE_NAME_MAX = 80;
/** Valid-until in a template: days after As on. */
export const VALID_UNTIL_DAYS_MAX = 3660;
/** The Compact design's params when it names none (decision 24). */
export const COMPACT_LINES_FIRST = 54;
export const COMPACT_LINES_PER_HALF = 62;
export const LEVEL_LETTERS = ['A', 'B', 'C', 'D'] as const;
export const NO_GROUP_KEY = 'NONE';

export function dec(v: Prisma.Decimal.Value | null | undefined): Dec {
  return v === null || v === undefined ? D0 : new Prisma.Decimal(v);
}

/** 2 dp text. */
export function money(v: Dec): string {
  return v.toFixed(2);
}

/** A quantity: up to 3 dp, no trailing zeros. */
export function qtyText(v: Dec): string {
  return v.toDecimalPlaces(3).toString();
}

/** dd/MM/yyyy of YYYY-MM-DD. */
export function dmy(iso: string | null | undefined): string {
  return iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '';
}

/** "14/12/2026 11:42 AM" of an IST instant text `YYYY-MM-DDTHH:MM…`. */
export function istText(instant: string | null | undefined): string {
  if (!instant) return '';
  const hh = Number(instant.slice(11, 13));
  const h12 = hh % 12 === 0 ? 12 : hh % 12;
  return `${dmy(instant.slice(0, 10))} ${String(h12).padStart(2, '0')}:${instant.slice(14, 16)} ${hh < 12 ? 'AM' : 'PM'}`;
}

/** YYYY-MM-DD plus n days. */
export function addDays(iso: string, n: number): string {
  const d = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Whole days from a to b (b − a). */
export function daysBetween(a: string, b: string): number {
  return Math.round(
    (Date.parse(`${b.slice(0, 10)}T00:00:00Z`) - Date.parse(`${a.slice(0, 10)}T00:00:00Z`)) / 86_400_000,
  );
}

// ═══════════════════════════════════════════════════════════════════════════
//  Units (Q27, Q52, Q53)
// ═══════════════════════════════════════════════════════════════════════════

export interface UnitIn {
  iucId: string;
  unitName: string;
  factor: Dec;
  slno: number;
  isDefault: boolean;
  isBase: boolean;
  isBig: boolean;
}

export interface PickedUnit {
  unit: UnitIn;
  role: UnitRole;
}

/** The base unit: the one ticked Base, else factor 1 (lowest slno), else the smallest factor. */
export function baseUnitOf(units: readonly UnitIn[]): UnitIn | null {
  if (units.length === 0) return null;
  const flagged = units.filter((u) => u.isBase).sort((a, b) => a.slno - b.slno)[0];
  if (flagged) return flagged;
  const one = units.filter((u) => u.factor.eq(D1)).sort((a, b) => a.slno - b.slno)[0];
  if (one) return one;
  return [...units].sort((a, b) => a.factor.comparedTo(b.factor) || a.slno - b.slno)[0];
}

/** Q27 — the first unit: the one ticked Def, else the base unit. */
export function firstUnitOf(units: readonly UnitIn[]): UnitIn | null {
  return units.filter((u) => u.isDefault).sort((a, b) => a.slno - b.slno)[0] ?? baseUnitOf(units);
}

/** Bigger first, then slno. */
function bigFirst(a: UnitIn, b: UnitIn): number {
  return b.factor.comparedTo(a.factor) || a.slno - b.slno;
}

/**
 * The units a product shows, bigger first, with their roles.
 *  - TWO (Q53): Def and base; when Def IS the base, the other is the is-Big
 *    unit, else the biggest. One unit only → that one.
 *  - EVERY: every unit.
 *  - FIRST: the first unit (Q27). BASE: the base unit.
 * Role BASE = the base unit; FIRST = the first (Def) unit when it is not the
 * base; OTHER = any other.
 */
export function pickUnits(units: readonly UnitIn[], mode: UnitsChoice): PickedUnit[] {
  const base = baseUnitOf(units);
  if (!base) return [];
  const first = firstUnitOf(units) ?? base;
  const roleOf = (u: UnitIn): UnitRole =>
    u.iucId === base.iucId ? 'BASE' : u.iucId === first.iucId ? 'FIRST' : 'OTHER';
  let chosen: UnitIn[];
  switch (mode) {
    case 'EVERY':
      chosen = [...units];
      break;
    case 'FIRST':
      chosen = [first];
      break;
    case 'BASE':
      chosen = [base];
      break;
    case 'TWO':
    default: {
      let other: UnitIn | null = first.iucId !== base.iucId ? first : null;
      if (!other) {
        const rest = units.filter((u) => u.iucId !== base.iucId);
        other = rest.filter((u) => u.isBig).sort(bigFirst)[0] ?? rest.sort(bigFirst)[0] ?? null;
      }
      chosen = other ? [other, base] : [base];
    }
  }
  return chosen.sort(bigFirst).map((unit) => ({ unit, role: roleOf(unit) }));
}

/** A factor without trailing zeros ("24", "0.5"). */
export function factorText(f: Dec): string {
  return f.toDecimalPlaces(6).toString();
}

/** "Box 24 · Pc": each bigger unit with its to-base factor, the base unit last by name. */
export function unitsTextOf(picked: readonly PickedUnit[]): string {
  return picked
    .map((p) => (p.role === 'BASE' || p.unit.factor.eq(D1) ? p.unit.unitName : `${p.unit.unitName} ${factorText(p.unit.factor)}`))
    .join(' · ');
}

// ═══════════════════════════════════════════════════════════════════════════
//  Prices (decision 5, Q3, Q10)
// ═══════════════════════════════════════════════════════════════════════════

/** One inventory.item_price_master row as the run reads it (the resolver's scope columns + prices). */
export interface PriceRowIn extends PriceRowScope {
  ipmId: string;
  itemId: string;
  /** ipm_uc_unit_id = an iuc_id. */
  iucId: string;
  a: Dec;
  b: Dec;
  c: Dec;
  d: Dec;
  aWot: Dec;
  bWot: Dec;
  cWot: Dec;
  dWot: Dec;
  max: Dec;
  min: Dec;
  cost: Dec;
  costWot: Dec;
}

/** The item's tax footing: stored prices include tax when inclTax (every dev item does). */
export interface Footing {
  withGst: boolean;
  inclTax: boolean;
  /** 0 when the company is not GST-applicable (as the lookup's gst_rate). */
  taxPerc: Dec;
}

/** The legacy level CASE (1–7 → a/b/c/d/max/min/cost), as priceForLevel, in Decimal. */
export function priceForLevelDec(row: PriceRowIn, level: number): Dec {
  switch (level) {
    case 2:
      return row.b;
    case 3:
      return row.c;
    case 4:
      return row.d;
    case 5:
      return row.max;
    case 6:
      return row.min;
    case 7:
      return row.cost;
    case 1:
    default:
      return row.a;
  }
}

function wotForLevel(row: PriceRowIn, level: number): Dec | null {
  switch (level) {
    case 1:
      return row.aWot;
    case 2:
      return row.bWot;
    case 3:
      return row.cWot;
    case 4:
      return row.dWot;
    default:
      return null;
  }
}

/** A stored-basis amount on the list's footing, 2 dp. */
export function onFooting(stored: Dec, f: Footing): Dec {
  const target = f.withGst;
  return toTaxBasis(stored, f.inclTax, target, f.taxPerc).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
}

/**
 * A level's price on the list's footing; null = no price (0). Without GST a
 * level 1–4 reads its `ipm_price_x_wot` (plan §5.3 step 5), derived from the
 * stored price when that column is 0.
 */
export function levelPrice(row: PriceRowIn, level: number, f: Footing): Dec | null {
  const stored = priceForLevelDec(row, level);
  if (stored.lte(0)) return null;
  if (!f.withGst && f.inclTax) {
    const wot = wotForLevel(row, level);
    if (wot && wot.gt(0)) return wot.toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
  }
  return onFooting(stored, f);
}

/** The headline row of one unit on a day (MRP buckets ignored, Q10). */
export function headlineRow<R extends PriceRowIn>(
  unitRows: readonly R[],
  onDate: string,
  scope: { companyId: string; branchId: string },
): R | null {
  return resolveEffectivePrice(unitRows, HEADLINE_KEY, onDate, scope)?.row ?? null;
}

/**
 * PL-15 — scheduled headline prices after `onDate` that differ from today's:
 * each future start (soonest first) and the levels whose price it changes.
 */
export function aheadOf(
  unitRows: readonly PriceRowIn[],
  onDate: string,
  scope: { companyId: string; branchId: string },
  levels: readonly number[],
  f: Footing,
): AheadEntry[] {
  const now = headlineRow(unitRows, onDate, scope);
  const starts = [
    ...new Set(
      unitRows
        .filter((r) => !r.ipmIsDeleted && toDay(r.ipmEffectiveFrom) > onDate)
        .map((r) => toDay(r.ipmEffectiveFrom)),
    ),
  ].sort();
  const out: AheadEntry[] = [];
  for (const day of starts) {
    const then = headlineRow(unitRows, day, scope);
    if (!then || then.ipmId === now?.ipmId) continue;
    for (const levelId of levels) {
      const p = levelPrice(then, levelId, f);
      const q = now ? levelPrice(now, levelId, f) : null;
      if (p && (!q || !p.eq(q))) out.push({ levelId, from: day, price: money(p) });
    }
  }
  return out;
}

export interface CustRateInput {
  row: PriceRowIn;
  /** The customer's level (1–7). */
  level: number;
  /** cust_item_rates.csr_disc_qty on the headline row; null = no own rate row. */
  discQty: Dec | null;
  /** The unit's qty slabs (already this item + unit); ranked by slabsFor for this scope. */
  rankedSlabs: readonly QtySlab[];
  /** sales.apply_qty_prices. */
  applyQtyPrices: boolean;
  footing: Footing;
}

/**
 * Decision 5 — the customer's rate = the bill's rate at qty 1: the level's
 * price less the customer's per-unit discount (levels 1–4 only, the lookup's
 * `sales_price`), then the first ranked slab holding qty 1, only when it is
 * BELOW that (slabLineRate, as the order / bill apply it). OWN = their own
 * cust_item_rates discount, or a slab naming the party.
 */
export function custRateOf(i: CustRateInput): { price: Dec | null; own: boolean; slab: QtySlab | null } {
  const base = priceForLevelDec(i.row, i.level);
  if (base.lte(0)) return { price: null, own: false, slab: null };
  const disc = i.discQty && i.level >= 1 && i.level <= 4 ? i.discQty : D0;
  const salesPrice = base.minus(disc);
  const slab = i.applyQtyPrices ? pickSlab(i.rankedSlabs, D1) : null;
  const basis = { inclTax: i.footing.inclTax, taxPerc: i.footing.taxPerc };
  const slabRate = slab ? slabLineRate(salesPrice, slab, basis) : null;
  // Review 15-12 N6: no discount and no slab = the level's own price, read as
  // the level column reads it (the stored _wot without GST), to the paisa.
  if (disc.isZero() && slabRate === null) {
    return { price: levelPrice(i.row, i.level, i.footing), own: false, slab: null };
  }
  const stored = slabRate ?? salesPrice;
  const own = !disc.isZero() || (slabRate !== null && slab !== null && slab.partyId !== null);
  if (stored.lte(0)) return { price: null, own, slab: slabRate ? slab : null };
  return { price: onFooting(stored, i.footing), own, slab: slabRate ? slab : null };
}

/**
 * The customer's level (decision 5): their own (cus_price_level_id above 0 —
 * 0 is "not set", as the bill's readAllowedLevels reads it), else
 * sales.default_price_level, else the first switched-on level.
 */
export function customerLevelOf(own: number | null | undefined, defaultLevel: number | null, firstOn: number): number {
  return own !== null && own !== undefined && own > 0 ? own : (defaultLevel ?? firstOn);
}

/**
 * Review N5 (owner 15-12 "dont show cost price"): a customer on level 7 (Cost)
 * or 6 (Min) — their own or the default level — is priced at a staff-only
 * figure. Without OVERRIDE the screen and the xlsx leave it out; a paper never
 * prints it.
 */
export function custRateHiddenReason(levelId: number | null | undefined): CustRateHiddenReason | null {
  if (levelId === 7) return 'COST_LEVEL';
  if (levelId === 6) return 'MIN_LEVEL';
  return null;
}

/** What a paper prints for a hidden customer rate (the level columns are untouched). */
export const HIDDEN_RATE_TEXT = '—';

/**
 * N5 — a row with the customer's rate left out: every unit's `cust` null and
 * `custHidden` true, and the qty offers dropped (on a customer list they are
 * worked out from the customer's level, i.e. from cost / min).
 */
export function withoutCustRate(row: PriceListRow): PriceListRow {
  return {
    ...row,
    units: row.units.map((u) => ({ ...u, cust: null, custHidden: true })),
    offers: [],
    offerChip: null,
  };
}

/** "Pc 12+: 15.50", "Box 5 – 10: 380.00" — one qty offer (Q5). */
export function slabOfferText(slab: QtySlab, unitName: string, rate: Dec): string {
  const range = slab.toQty
    ? `${qtyText(slab.fromQty)} – ${qtyText(slab.toQty)}`
    : `${qtyText(slab.fromQty)}+`;
  return `${unitName} ${range}: ${money(rate)}`;
}

/**
 * Q5 — the qty offers of one unit at one level: every ranked slab past qty 1
 * that lowers the price, on the list's footing.
 */
export function qtyOffersOf(
  base: Dec,
  ranked: readonly QtySlab[],
  unitName: string,
  footing: Footing,
): string[] {
  const basis = { inclTax: footing.inclTax, taxPerc: footing.taxPerc };
  const out: string[] = [];
  const seen = new Set<string>();
  for (const slab of ranked) {
    if (slab.fromQty.lte(D1) && (slab.toQty === null || slab.toQty.gt(D1))) continue; // qty 1 = the rate
    const rate = slabLineRate(base, slab, basis);
    if (!rate) continue;
    const key = `${slab.fromQty.toString()}|${slab.toQty?.toString() ?? ''}`;
    if (seen.has(key)) continue; // the most specific slab of a range wins (ranked first)
    seen.add(key);
    out.push(slabOfferText(slab, unitName, onFooting(rate, footing)));
  }
  return out;
}

/** Q14 — UP / DOWN of a level since the before-row, null when equal or not comparable. */
export function changeOf(before: Dec | null, now: Dec | null): 'UP' | 'DOWN' | null {
  if (!before || !now || before.eq(now)) return null;
  return now.gt(before) ? 'UP' : 'DOWN';
}

/** A price-change-log `ipcl_before` (the row as JSON) read as a price row for levelPrice. */
export function beforeRowOf(before: Record<string, unknown>, template: PriceRowIn): PriceRowIn {
  const n = (k: string): Dec => {
    const v = before[k];
    return typeof v === 'number' || typeof v === 'string' ? dec(v) : D0;
  };
  return {
    ...template,
    a: n('ipm_sales_price_a'),
    b: n('ipm_sales_price_b'),
    c: n('ipm_sales_price_c'),
    d: n('ipm_sales_price_d'),
    aWot: n('ipm_price_a_wot'),
    bWot: n('ipm_price_b_wot'),
    cWot: n('ipm_price_c_wot'),
    dWot: n('ipm_price_d_wot'),
    max: n('ipm_max_price'),
    min: n('ipm_min_price'),
    cost: n('ipm_cost_price'),
    costWot: n('ipm_cost_wot'),
  };
}

// ═══════════════════════════════════════════════════════════════════════════
//  Chips, flags, the paper's line texts (Q9, Q29, Q52)
// ═══════════════════════════════════════════════════════════════════════════

/**
 * The rate keys a row is printed with (decision 7): 'cust' with a customer;
 * the Compact level on Compact; else the Standard paper's levels.
 */
export function listRateKeys(c: RunChoices, onLevels: readonly PriceLevel[]): (number | 'cust')[] {
  if (c.customerId) return ['cust'];
  if (c.paper === 'COMPACT') return [compactLevelOf(c, onLevels)].filter((x): x is number => x !== null);
  return paperLevelsOf(c, onLevels);
}

export function paperLevelsOf(c: Pick<RunChoices, 'paperLevelIds'>, onLevels: readonly PriceLevel[]): number[] {
  const on = onLevels.map((l) => l.id);
  return c.paperLevelIds === null ? on : on.filter((id) => c.paperLevelIds!.includes(id));
}

export function compactLevelOf(
  c: Pick<RunChoices, 'compactLevelId'>,
  onLevels: readonly PriceLevel[],
): number | null {
  return c.compactLevelId ?? onLevels[0]?.id ?? null;
}

/** The price a unit cell has for a rate key. */
export function cellPrice(u: UnitCell, key: number | 'cust'): string | null {
  return key === 'cust' ? u.cust : (u.levels[String(key)] ?? null);
}

/**
 * Q9 / Q29 — the chips of a row: "NO PRICE" when the list's rate has no price
 * on any unit; else "NO WS PRICE" for an on-level priced on no unit, and
 * "NO BOX PRICE" for a non-base unit priced at no on-level.
 */
export function chipsOf(
  units: readonly UnitCell[],
  onLevels: readonly PriceLevel[],
  rateKeys: readonly (number | 'cust')[],
): { chips: string[]; noPrice: boolean } {
  const noPrice =
    units.length === 0 || rateKeys.length === 0 || rateKeys.every((k) => units.every((u) => cellPrice(u, k) === null));
  if (noPrice) return { chips: ['NO PRICE'], noPrice };
  const chips: string[] = [];
  for (const l of onLevels) {
    if (units.every((u) => u.levels[String(l.id)] === null)) chips.push(`NO ${l.short.toUpperCase()} PRICE`);
  }
  for (const u of units) {
    if (u.role !== 'BASE' && onLevels.every((l) => u.levels[String(l.id)] === null)) {
      chips.push(`NO ${u.unitName.toUpperCase()} PRICE`);
    }
  }
  return { chips, noPrice };
}

/**
 * Q52 — one rate of a product on paper, one line: "(Box) 396.00, (Pc) 16.50".
 * A product listed in one unit prints the bare price (the Pack column names
 * it). No price: "Ask us" when the list says so, else blank (Q9 / Q29 — a
 * missing bigger unit just drops out).
 */
export function rateLine(units: readonly UnitCell[], key: number | 'cust', noPrice: NoPriceChoice): string {
  const priced = units.filter((u) => cellPrice(u, key) !== null);
  if (priced.length === 0) return noPrice === 'ASK_US' ? 'Ask us' : '';
  if (units.length === 1) return cellPrice(priced[0], key)!;
  return priced.map((u) => `(${u.unitName}) ${cellPrice(u, key)}`).join(', ');
}

/** Q55 — the paper's MRP: the smaller unit's (the last priced one, bigger first). */
export function paperMrp(units: readonly UnitCell[]): string {
  for (let i = units.length - 1; i >= 0; i--) {
    if (units[i].mrp) return units[i].mrp!;
  }
  return '';
}

/** "Box 24 · Pc" as the paper's Pack column. */
export function packText(row: Pick<PriceListRow, 'unitsText'>): string {
  return row.unitsText;
}

export function starText(nos: readonly number[]): string {
  return nos.map((n) => `★${n}`).join(' ');
}

/**
 * The paper's scheme mark: "*1 *3". The print engine's fonts have no ★ (it printed as a box),
 * and the designs number the SCHEMES AND OFFERS list "*1", so the line mark matches it.
 * The screen keeps starText (★).
 */
export function printStarText(nos: readonly number[]): string {
  return nos.map((n) => `*${n}`).join(' ');
}

// ═══════════════════════════════════════════════════════════════════════════
//  Ordering, groups, filters, paging
// ═══════════════════════════════════════════════════════════════════════════

export interface GroupFacts {
  key: string;
  name: string;
  sort: number | null;
}

/** Q24 — group sort then name, then item sort order, then name; None = one A–Z list. */
export function compareRows(
  a: { group: GroupFacts; sortOrder: number | null; name: string },
  b: { group: GroupFacts; sortOrder: number | null; name: string },
  by: GroupByChoice,
): number {
  const text = (x: string, y: string) => x.localeCompare(y, 'en', { sensitivity: 'base' });
  if (by !== 'NONE') {
    const noA = a.group.key === NO_GROUP_KEY ? 1 : 0;
    const noB = b.group.key === NO_GROUP_KEY ? 1 : 0;
    const big = Number.MAX_SAFE_INTEGER;
    const g =
      noA - noB ||
      (a.group.sort ?? big) - (b.group.sort ?? big) ||
      text(a.group.name, b.group.name) ||
      a.group.key.localeCompare(b.group.key);
    if (g) return g;
    const s = (a.sortOrder ?? big) - (b.sortOrder ?? big);
    if (s) return s;
  }
  return text(a.name, b.name);
}

/** The show filter (tiles) and Find over code, name and Tamil name. */
export function filterRows(rows: readonly PriceListRow[], show: ShowChoice, find: string): PriceListRow[] {
  const f = find.trim().toLowerCase();
  return rows.filter((r) => {
    switch (show) {
      case 'NO_PRICE':
        if (!r.noPrice) return false;
        break;
      case 'SHORT':
        if (!r.stock || !dec(r.stock.available).lt(0)) return false;
        break;
      case 'SCHEMES':
        if (r.schemeNos.length === 0) return false;
        break;
      case 'AHEAD':
        if (!r.ahead) return false;
        break;
      case 'CHANGED':
        if (!r.changed) return false;
        break;
      case 'OWN':
        if (!r.units.some((u) => u.custOwn)) return false;
        break;
      default:
        break;
    }
    if (!f) return true;
    return (
      (r.code ?? '').toLowerCase().includes(f) ||
      r.name.toLowerCase().includes(f) ||
      (r.nameTa ?? '').toLowerCase().includes(f)
    );
  });
}

export function pageOf<T>(rows: readonly T[], page: number, limit: number): { slice: T[]; page: number; limit: number; total: number } {
  const lim = Math.min(Math.max(1, limit), MAX_LIMIT);
  const p = Math.max(1, page);
  return { slice: rows.slice((p - 1) * lim, p * lim), page: p, limit: lim, total: rows.length };
}

/** Without OVERRIDE, cost and min are left out of every answer (not a refusal). */
export function withoutCost(row: PriceListRow): PriceListRow {
  return {
    ...row,
    units: row.units.map((u) => {
      const { cost: _c, min: _m, ...rest } = u;
      return rest;
    }),
  };
}

export function tilesOf(
  rows: readonly PriceListRow[],
  o: { customer: boolean; stock: boolean; schemes: number; changedSince: boolean },
): RunTiles {
  return {
    products: rows.length,
    customerOwnRates: o.customer ? rows.filter((r) => r.units.some((u) => u.custOwn)).length : null,
    noPrice: rows.filter((r) => r.noPrice).length,
    shortAfterOrders: o.stock ? rows.filter((r) => r.stock && dec(r.stock.available).lt(0)).length : null,
    schemes: o.schemes,
    schemeProducts: rows.filter((r) => r.schemeNos.length > 0).length,
    changesAhead: rows.filter((r) => r.ahead).length,
    changedSince: o.changedSince ? rows.filter((r) => r.changed).length : null,
  };
}

/** Stock of a row, base unit (Q33 / Q32). */
export function stockOf(inHand: Dec, ordered: Dec, unit: string | null): RowStock {
  return { inHand: qtyText(inHand), ordered: qtyText(ordered), available: qtyText(inHand.minus(ordered)), unit };
}

/**
 * "-12 Pc" — a staff-copy quantity with its unit. A plain hyphen-minus: the print engine's
 * Noto Sans has no U+2212 (it printed as a box); the staff design reads either sign.
 */
export function qtyWithUnit(q: string, unit: string | null): string {
  return unit ? `${q} ${unit}` : q;
}

// ═══════════════════════════════════════════════════════════════════════════
//  Compact A4 · two halves (decision 24, Q62–Q64)
// ═══════════════════════════════════════════════════════════════════════════

export interface CompactLine {
  kind: 'GROUP' | 'ITEM';
  name: string;
  star: string;
  rate: string;
  mrp: string;
}

export interface CompactRow {
  page_no: number;
  line_no: number;
  left_kind: 'GROUP' | 'ITEM' | '';
  left_name: string;
  left_star: string;
  left_rate_text: string;
  left_mrp_text: string;
  right_kind: 'GROUP' | 'ITEM' | '';
  right_name: string;
  right_star: string;
  right_rate_text: string;
  right_mrp_text: string;
}

/** How many lines from `start` fill a half of `cap`: a heading never sits alone at its foot. */
function halfCount(lines: readonly CompactLine[], start: number, cap: number): number {
  const n = Math.min(cap, lines.length - start);
  if (n <= 0) return 0;
  if (start + n < lines.length && lines[start + n - 1].kind === 'GROUP' && n > 1) return n - 1;
  return n;
}

/**
 * Q64 — the printed lines in two halves: down the left half, then down the
 * right, then the next page; page 1 holds `linesFirst` a half, later pages
 * `linesPerHalf`; a group heading never ends a half; the last page's halves
 * are evened out (the left takes the odd line).
 */
export function pairCompact(
  lines: readonly CompactLine[],
  linesFirst = COMPACT_LINES_FIRST,
  linesPerHalf = COMPACT_LINES_PER_HALF,
): CompactRow[] {
  const out: CompactRow[] = [];
  let i = 0;
  let page = 1;
  while (i < lines.length) {
    const cap = Math.max(1, page === 1 ? linesFirst : linesPerHalf);
    const remaining = lines.length - i;
    let left: number;
    let right: number;
    if (remaining <= 2 * cap) {
      left = Math.ceil(remaining / 2);
      if (left > 1 && lines[i + left - 1].kind === 'GROUP') left -= 1;
      right = remaining - left;
      if (right > cap) {
        left = halfCount(lines, i, cap);
        right = halfCount(lines, i + left, cap);
      }
    } else {
      left = halfCount(lines, i, cap);
      right = halfCount(lines, i + left, cap);
    }
    const rows = Math.max(left, right);
    for (let k = 0; k < rows; k++) {
      const l = k < left ? lines[i + k] : null;
      const r = k < right ? lines[i + left + k] : null;
      out.push({
        page_no: page,
        line_no: k + 1,
        left_kind: l?.kind ?? '',
        left_name: l?.name ?? '',
        left_star: l?.star ?? '',
        left_rate_text: l?.rate ?? '',
        left_mrp_text: l?.mrp ?? '',
        right_kind: r?.kind ?? '',
        right_name: r?.name ?? '',
        right_star: r?.star ?? '',
        right_rate_text: r?.rate ?? '',
        right_mrp_text: r?.mrp ?? '',
      });
    }
    i += left + right;
    page += 1;
  }
  return out;
}

// ═══════════════════════════════════════════════════════════════════════════
//  Template choices v1 (Q49) and Valid-until days
// ═══════════════════════════════════════════════════════════════════════════

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The keys a run takes that a template never keeps (Q49): dropped on save. */
export const TEMPLATE_DROPPED_KEYS = ['companyId', 'branchId', 'asOn', 'validUntil', 'templateId', 'limit'] as const;

type Check = (v: unknown) => boolean;
const isBool: Check = (v) => typeof v === 'boolean';
const isUuidOrNull: Check = (v) => v === null || (typeof v === 'string' && UUID.test(v));
const isUuidList: Check = (v) => Array.isArray(v) && v.every((x) => typeof x === 'string' && UUID.test(x));
const oneOf = (list: readonly string[]): Check => (v) => typeof v === 'string' && list.includes(v);
const isLevelId: Check = (v) => typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= 99;
const textUpTo = (n: number): Check => (v) => v === null || (typeof v === 'string' && v.length <= n);

const OBJECT_KEYS: Record<string, Record<string, Check>> = {
  changedSince: { mode: oneOf(['NONE', 'LAST_LIST', 'DATE']) },
  columns: { mrp: isBool, gst: isBool, offers: isBool, costMin: isBool },
  print: {
    qtyOffers: isBool,
    schemes: isBool,
    itemCode: isBool,
    newPagePerGroup: isBool,
    tamil: (v) => v === null || typeof v === 'boolean',
  },
};

const TOP_KEYS: Record<string, Check> = {
  v: (v) => v === 1,
  customerId: isUuidOrNull,
  units: oneOf(['TWO', 'EVERY', 'FIRST', 'BASE']),
  paper: oneOf(['STANDARD', 'COMPACT']),
  stock: isBool,
  groupIds: isUuidList,
  brandIds: isUuidList,
  categoryIds: isUuidList,
  groupBy: oneOf(['GROUP', 'BRAND', 'CATEGORY', 'NONE']),
  priceListOnly: isBool,
  godownId: isUuidOrNull,
  withGst: isBool,
  noPrice: oneOf(['LEAVE_OUT', 'ASK_US']),
  onlyChanged: isBool,
  paperLevelIds: (v) => v === null || (Array.isArray(v) && v.every(isLevelId)),
  compactLevelId: (v) => v === null || isLevelId(v),
  greeting: textUpTo(GREETING_MAX),
  message: textUpTo(MESSAGE_MAX),
  validUntilDays: (v) => v === null || (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= VALID_UNTIL_DAYS_MAX),
};

/** The v1 keys, for the README and the screen builder. */
export const TEMPLATE_CHOICE_KEYS = [...Object.keys(TOP_KEYS), ...Object.keys(OBJECT_KEYS)];

export type TemplateChoicesCheck =
  | { ok: true; choices: Record<string, unknown> }
  | { ok: false; field: string; message: string };

/**
 * Q49 — a template's choices, v1: a JSON object of the run's choices without
 * Company, Branch and As on (dropped if sent, with templateId / validUntil /
 * limit), "Changed since" as its mode only (a date is dropped), Valid until as
 * `validUntilDays`. Any other key, or a wrong type, is not readable.
 */
export function checkTemplateChoices(raw: unknown): TemplateChoicesCheck {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return { ok: false, field: 'choices', message: 'choices must be a JSON object' };
  }
  const out: Record<string, unknown> = { v: 1 };
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if ((TEMPLATE_DROPPED_KEYS as readonly string[]).includes(key)) continue;
    if (key in OBJECT_KEYS) {
      if (typeof value !== 'object' || value === null || Array.isArray(value)) {
        return { ok: false, field: `choices.${key}`, message: `choices.${key} must be an object` };
      }
      const inner: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
        if (key === 'changedSince' && k === 'date') continue;
        const check = OBJECT_KEYS[key][k];
        if (!check) return { ok: false, field: `choices.${key}.${k}`, message: `choices.${key}.${k} is not a template choice` };
        if (!check(v)) return { ok: false, field: `choices.${key}.${k}`, message: `choices.${key}.${k} has a wrong value` };
        inner[k] = v;
      }
      out[key] = inner;
      continue;
    }
    const check = TOP_KEYS[key];
    if (!check) return { ok: false, field: `choices.${key}`, message: `choices.${key} is not a template choice` };
    if (!check(value)) return { ok: false, field: `choices.${key}`, message: `choices.${key} has a wrong value` };
    out[key] = value;
  }
  return { ok: true, choices: out };
}

/** Valid until kept as days after As on (Q49). */
export function validUntilDaysOf(asOn: string, validUntil: string | null): number | null {
  return validUntil ? Math.max(0, daysBetween(asOn, validUntil)) : null;
}

/** "Valid until 31/12/2026", or the no-notice line (Q13). */
export function validUntilText(validUntil: string | null): string {
  return validUntil ? `Valid until ${dmy(validUntil)}` : 'Rates may change without notice';
}

/** The live rows of one unit (rule 1 + 2), for the caller that picks a unit first. */
export function liveRowsOf<R extends PriceRowIn>(
  rows: readonly R[],
  onDate: string,
  scope: { companyId: string; branchId: string },
): R[] {
  return livePriceRows(rows, onDate, scope);
}
