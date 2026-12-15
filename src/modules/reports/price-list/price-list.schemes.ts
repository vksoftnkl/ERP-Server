import { Prisma } from '@prisma/client';

/**
 * Price List (menu 317) — the scheme reader, plan decision 6 / Q58–Q61.
 *
 * A READ-ONLY TypeScript copy of the Sale Bill's matcher, `PromoMatch` in
 * NexERP/src/shared/promotions/promotion_rules.{h,cpp}: schemeIsLive,
 * weekdayAllowed, timeAllowed, branchQualifies, customerQualifies, itemRowFor
 * and slabFor, rule for rule (the spec ports the C++ cases). Change both
 * together. It decides WHETHER a scheme reaches a branch, a customer and a
 * product; it never computes a benefit — a list is not a bill.
 *
 * The list itself (schemeListed) takes only the DATE part of "live": weekdays,
 * hours, bill type and the per-bill cap are printed as conditions, they do not
 * filter (decision 6). The level rule is decision 7 (listLevels).
 *
 * Quantities and amounts are Prisma.Decimal (house rule), where the C++ holds
 * doubles; the comparisons are the same.
 */

type Dec = Prisma.Decimal;
const D0 = new Prisma.Decimal(0);

export const PromoCode = {
  BillAmount: 'BILL_AMOUNT',
  BillQty: 'BILL_QTY',
  ItemAmount: 'ITEM_AMOUNT',
  ItemQty: 'ITEM_QTY',
  FreeItem: 'FREE_ITEM',
  DiscPerc: 'DISC_PERC',
  DiscAmt: 'DISC_AMT',
  FixedPrice: 'FIXED_PRICE',
  DiscPerItem: 'DISC_PER_ITEM',
  Approved: 'APPROVED',
  Exclusive: 'EXCLUSIVE',
  ScopeAll: 'ALL',
  ScopeList: 'LIST',
  BillAll: 'ALL',
  BillCash: 'CASH',
  BillCredit: 'CREDIT',
  Customer: 'CUSTOMER',
  CustomerGroup: 'CUSTOMER_GROUP',
  Area: 'AREA',
  City: 'CITY',
  Item: 'ITEM',
  ItemGroup: 'ITEM_GROUP',
  ItemCategory: 'ITEM_CATEGORY',
  ItemBrand: 'ITEM_BRAND',
  ItemSection: 'ITEM_SECTION',
} as const;

/** §5 promotion_scheme_slab — one offer band. */
export interface PromoSlab {
  id: string;
  benefit: string;
  exceeds: Dec;
  /** null = open-ended (0 is a legal ceiling). */
  upto: Dec | null;
  each: Dec;
  isRepeat: boolean;
  maxRepeats: number;
  freeItemId: string | null;
  freeItemName: string | null;
  freeUnitName: string | null;
  freeQty: Dec;
  discPerc: Dec;
  discQty: Dec;
  discAmt: Dec;
  /** null = not set. */
  fixedPrice: Dec | null;
  maxBenefitAmt: Dec;
}

/** §4 promotion_scheme_item — which stock the scheme looks at. */
export interface PromoItemRow {
  id: string;
  kind: string;
  scopeId: string;
  /** An iuc_id; required when kind == ITEM (ck_pri_unit). '' = none. */
  unitId: string;
  isExclude: boolean;
  discPerc: Dec;
  discQty: Dec;
  discAmt: Dec;
  minQty: Dec;
  matchPriority: number;
  /** For the coverage line only. */
  scopeName: string | null;
  unitName: string | null;
}

/** §3 promotion_scheme_party. CITY reaches a customer only through cus_area_id → arm_city_id. */
export interface PromoPartyRow {
  id: string;
  kind: string;
  scopeId: string;
  isExclude: boolean;
  matchPriority: number;
  scopeName: string | null;
}

/** §2 promotion_scheme_branch — flat, exclude-wins, no priority. */
export interface PromoBranchRow {
  id: string;
  branchId: string;
  isExclude: boolean;
  branchName: string | null;
}

/** §1 promotion_scheme — the campaign header. Empty text = NULL, as the C++ reads it. */
export interface PromoScheme {
  id: string;
  code: string;
  name: string;
  compId: string;
  /** '' = every branch. */
  branchId: string;
  status: string;
  applyOn: string;
  benefit: string;
  priority: number;
  stackMode: string;
  autoApply: boolean;
  calcOnAmountType: string;
  includeTax: boolean;
  billType: string;
  minBillAmount: Dec;
  minQty: Dec;
  branchScope: string;
  custScope: string;
  itemScope: string;
  /** 0 = every price level. */
  priceLevelId: number;
  maxBenefitPerBill: Dec;
  /** '' = no coupon. */
  couponBatchId: string;
  /** YYYY-MM-DD; null = not set. */
  startDate: string | null;
  endDate: string | null;
  /** HH:MM:SS; both set = a time window. */
  validFrom: string | null;
  validTo: string | null;
  validWeekdays: string;
  isActive: boolean;
  branches: PromoBranchRow[];
  parties: PromoPartyRow[];
  items: PromoItemRow[];
  slabs: PromoSlab[];
  /** "KIND|scopeId" → index (buildIndexes). */
  itemIndex: Map<string, number>;
  partyIndex: Map<string, number>;
  /** branch id → index. */
  branchIndex: Map<string, number>;
}

/** What the host knows (PromoDocContext). Dates YYYY-MM-DD, times HH:MM:SS; null = not given. */
export interface PromoDocContext {
  compId: string;
  branchId: string;
  docDate: string | null;
  docTime: string | null;
  billType: string;
  custId: string;
  custGroupId: string;
  areaId: string;
  cityId: string;
  priceLevelId: number;
}

/** One line as the rules see it (PromoLine), the fields itemRowFor reads. */
export interface PromoLine {
  itemId: string;
  /** iuc_id. */
  unitId: string;
  groupId: string;
  categoryId: string;
  brandId: string;
  sectionId: string;
  netQty: Dec;
}

export function scopeKey(kind: string, scopeId: string): string {
  return `${kind}|${scopeId}`;
}

/** Builds the three lookups (QHash::insert: a later row with the same key replaces). */
export function buildIndexes(s: PromoScheme): PromoScheme {
  s.itemIndex = new Map();
  s.partyIndex = new Map();
  s.branchIndex = new Map();
  s.items.forEach((r, i) => s.itemIndex.set(scopeKey(r.kind, r.scopeId), i));
  s.parties.forEach((r, i) => s.partyIndex.set(scopeKey(r.kind, r.scopeId), i));
  s.branches.forEach((r, i) => s.branchIndex.set(r.branchId, i));
  return s;
}

export function isBillLevel(s: Pick<PromoScheme, 'applyOn'>): boolean {
  return s.applyOn.startsWith('BILL_');
}

export function measuresMoney(s: Pick<PromoScheme, 'applyOn'>): boolean {
  return s.applyOn.endsWith('_AMOUNT');
}

// ═══════════════════════════════════════════════════════════════════════════
//  PromoMatch — the C++ rules, one for one
// ═══════════════════════════════════════════════════════════════════════════

const DAYS = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];

/** "MON,TUE,…" contains the date's weekday. Empty means every day. */
export function weekdayAllowed(csv: string | null, date: string): boolean {
  if (!csv || csv.trim() === '') return true;
  const d = new Date(`${date.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return true;
  const idx = (d.getUTCDay() + 6) % 7; // Monday = 0, as Qt's dayOfWeek() − 1
  return csv
    .split(',')
    .filter((p) => p.length > 0)
    .some((p) => p.trim().toUpperCase() === DAYS[idx]);
}

/** A window whose end reads before its start spans midnight (22:00–04:00). */
export function timeAllowed(
  s: Pick<PromoScheme, 'validFrom' | 'validTo'>,
  at: string | null,
): boolean {
  if (!s.validFrom || !s.validTo || !at) return true;
  if (s.validFrom <= s.validTo) return at >= s.validFrom && at <= s.validTo;
  return at >= s.validFrom || at <= s.validTo;
}

/**
 * §1, the DATE part: status, active flag, auto-apply, no coupon, the company,
 * the header branch and the date range. What a list filters on.
 */
export function schemeIsLiveOnDate(s: PromoScheme, ctx: PromoDocContext): boolean {
  if (s.status !== PromoCode.Approved || !s.isActive) return false;
  if (!s.autoApply) return false;
  if (s.couponBatchId !== '') return false;
  if (s.compId !== ctx.compId) return false;
  if (s.branchId !== '' && ctx.branchId !== '' && s.branchId !== ctx.branchId) return false;
  if (ctx.docDate) {
    if (s.startDate && ctx.docDate < s.startDate) return false;
    if (s.endDate && ctx.docDate > s.endDate) return false;
  }
  return true;
}

/** §1 — the whole of PromoMatch::schemeIsLive (the bill's rule). */
export function schemeIsLive(s: PromoScheme, ctx: PromoDocContext): boolean {
  if (!schemeIsLiveOnDate(s, ctx)) return false;
  if (ctx.docDate && !weekdayAllowed(s.validWeekdays, ctx.docDate)) return false;
  if (!timeAllowed(s, ctx.docTime)) return false;
  if (s.billType !== PromoCode.BillAll && s.billType !== '' && s.billType !== ctx.billType) {
    return false;
  }
  if (s.priceLevelId !== 0 && ctx.priceLevelId !== 0 && s.priceLevelId !== ctx.priceLevelId) {
    return false;
  }
  return true;
}

/** §2 — branch scope. EXCLUDE beats INCLUDE; no priority. */
export function branchQualifies(s: PromoScheme, ctx: Pick<PromoDocContext, 'branchId'>): boolean {
  if (s.branchScope !== PromoCode.ScopeList) return true;
  const at = s.branchIndex.get(ctx.branchId);
  if (at === undefined) return false;
  return !s.branches[at].isExclude;
}

/**
 * §3 — customer scope. Highest match_priority wins; at equal priority an
 * EXCLUDE beats an INCLUDE; a LIST no row reaches answers NO.
 */
export function customerQualifies(
  s: PromoScheme,
  ctx: Pick<PromoDocContext, 'custId' | 'custGroupId' | 'areaId' | 'cityId'>,
): boolean {
  if (s.custScope !== PromoCode.ScopeList) return true;
  const probes: [string, string][] = [
    [PromoCode.Customer, ctx.custId],
    [PromoCode.CustomerGroup, ctx.custGroupId],
    [PromoCode.Area, ctx.areaId],
    [PromoCode.City, ctx.cityId],
  ];
  let best: PromoPartyRow | null = null;
  for (const [kind, mine] of probes) {
    if (!mine) continue;
    const at = s.partyIndex.get(scopeKey(kind, mine));
    if (at === undefined) continue;
    const r = s.parties[at];
    if (
      !best ||
      r.matchPriority > best.matchPriority ||
      (r.matchPriority === best.matchPriority && r.isExclude && !best.isExclude)
    ) {
      best = r;
    }
  }
  return best !== null && !best.isExclude;
}

/**
 * §4 — the item scope for one line: the winning row (null when none), and
 * whether the line qualifies. Item scope ALL → qualifies with no row. Any
 * EXCLUDE row reached kills the line; an ITEM row must agree on the unit; the
 * highest match_priority wins; the row's min_qty is the line's floor.
 */
export function itemRowFor(
  s: PromoScheme,
  line: PromoLine,
): { row: PromoItemRow | null; qualifies: boolean } {
  if (s.itemScope !== PromoCode.ScopeList) return { row: null, qualifies: true };
  const probes: [string, string][] = [
    [PromoCode.Item, line.itemId],
    [PromoCode.ItemGroup, line.groupId],
    [PromoCode.ItemCategory, line.categoryId],
    [PromoCode.ItemBrand, line.brandId],
    [PromoCode.ItemSection, line.sectionId],
  ];
  let best: PromoItemRow | null = null;
  for (const [kind, mine] of probes) {
    if (!mine) continue;
    const at = s.itemIndex.get(scopeKey(kind, mine));
    if (at === undefined) continue;
    const r = s.items[at];
    if (r.isExclude) return { row: null, qualifies: false };
    if (r.kind === PromoCode.Item && r.unitId !== '' && line.unitId !== '' && r.unitId !== line.unitId) {
      continue;
    }
    if (!best || r.matchPriority > best.matchPriority) best = r;
  }
  if (!best) return { row: null, qualifies: false };
  if (line.netQty.lt(best.minQty)) return { row: null, qualifies: false };
  return { row: best, qualifies: true };
}

/** The band covering this measure, highest `exceeds` first. Null when none does. */
export function slabFor(s: Pick<PromoScheme, 'slabs'>, measure: Dec): PromoSlab | null {
  let best: PromoSlab | null = null;
  for (const b of s.slabs) {
    const covers = measure.gte(b.exceeds) && (b.upto === null || measure.lte(b.upto));
    if (!covers) continue;
    if (!best || b.exceeds.gt(best.exceeds)) best = b;
  }
  return best;
}

// ═══════════════════════════════════════════════════════════════════════════
//  The list's use of the rules (decision 6 / 7, Q58)
// ═══════════════════════════════════════════════════════════════════════════

/** A list's line: any qty (min_qty is printed as a condition, not applied). */
export const LIST_LINE_QTY = new Prisma.Decimal('1e12');

export interface ListContext {
  companyId: string;
  branchId: string;
  asOn: string;
  /** null = no customer picked: only schemes open to all customers. */
  customer: { id: string; groupId: string; areaId: string; cityId: string } | null;
  /** The list's rate levels (decision 7); a level-bound scheme is listed only for one of them. */
  listLevels: readonly number[];
}

/**
 * Q58 — the scheme is listed: approved, active, auto-apply, no coupon, in
 * force on As on, open to the branch; open to all customers, or (with a
 * customer) reaching that customer, their group, area or city; level-free or
 * tied to one of the list's rate levels.
 */
export function schemeListed(s: PromoScheme, ctx: ListContext): boolean {
  const doc: PromoDocContext = {
    compId: ctx.companyId,
    branchId: ctx.branchId,
    docDate: ctx.asOn,
    docTime: null,
    billType: PromoCode.BillAll,
    custId: ctx.customer?.id ?? '',
    custGroupId: ctx.customer?.groupId ?? '',
    areaId: ctx.customer?.areaId ?? '',
    cityId: ctx.customer?.cityId ?? '',
    priceLevelId: 0,
  };
  if (!schemeIsLiveOnDate(s, doc)) return false;
  if (!branchQualifies(s, doc)) return false;
  if (s.custScope === PromoCode.ScopeList && (!ctx.customer || !customerQualifies(s, doc))) {
    return false;
  }
  if (s.priceLevelId !== 0 && !ctx.listLevels.includes(s.priceLevelId)) return false;
  return true;
}

/** The product (any of its listed units) is in an ITEM scheme. Bill schemes star nothing. */
export function productInScheme(
  s: PromoScheme,
  product: Omit<PromoLine, 'unitId' | 'netQty'>,
  unitIds: readonly string[],
): boolean {
  if (isBillLevel(s)) return false;
  const ids = unitIds.length ? unitIds : [''];
  return ids.some((unitId) => itemRowFor(s, { ...product, unitId, netQty: LIST_LINE_QTY }).qualifies);
}

// ═══════════════════════════════════════════════════════════════════════════
//  Q60 — the words of a scheme entry
// ═══════════════════════════════════════════════════════════════════════════

/** 2 dp money, or a whole number without decimals. */
export function amountText(v: Dec): string {
  return v.isInteger() ? v.toFixed(0) : v.toFixed(2);
}

/** A quantity with no trailing zeros. */
export function qtyText(v: Dec): string {
  return v.toDecimalPlaces(3).toString();
}

function dmy(iso: string | null): string {
  return iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '';
}

export function datesText(s: Pick<PromoScheme, 'startDate' | 'endDate'>): string {
  if (s.startDate && s.endDate) return `${dmy(s.startDate)} to ${dmy(s.endDate)}`;
  if (s.startDate) return `From ${dmy(s.startDate)}`;
  if (s.endDate) return `Until ${dmy(s.endDate)}`;
  return '';
}

/** "10+ qty", "10 to 20 qty", "₹1000+" … — the band's range. */
function bandRange(s: PromoScheme, b: PromoSlab): string {
  const money = measuresMoney(s);
  const v = (x: Dec) => (money ? `₹${amountText(x)}` : qtyText(x));
  const range = b.upto === null ? `${v(b.exceeds)}+` : `${v(b.exceeds)} to ${v(b.upto)}`;
  if (isBillLevel(s)) return money ? `Bill ${range}` : `Bill qty ${range}`;
  return money ? `Buy for ${range}` : `Buy ${range}`;
}

/** What one band gives. */
function bandBenefit(s: PromoScheme, b: PromoSlab): string {
  const benefit = b.benefit || s.benefit;
  switch (benefit) {
    case PromoCode.FreeItem: {
      const unit = b.freeUnitName ? ` ${b.freeUnitName}` : '';
      const item = b.freeItemName ? ` ${b.freeItemName}` : '';
      return `${qtyText(b.freeQty)}${unit}${item} free`;
    }
    case PromoCode.DiscPerc:
      return `${amountText(b.discPerc)}% off`;
    case PromoCode.DiscAmt:
      return `₹${amountText(b.discAmt)} off`;
    case PromoCode.FixedPrice:
      return b.fixedPrice === null ? 'special price' : `₹${amountText(b.fixedPrice)} each`;
    case PromoCode.DiscPerItem:
      return `₹${amountText(b.discQty)} off each`;
    default:
      return benefit.toLowerCase().replace(/_/g, ' ');
  }
}

/**
 * Q60 — one plain offer line: each band as "<range>: <benefit>", a repeating
 * band "every <each>". DISC_PER_ITEM with no band: the per-product rates.
 */
export function offerText(s: PromoScheme): string {
  if (s.benefit === PromoCode.DiscPerItem && s.slabs.length === 0) {
    const own = s.items.filter((r) => !r.isExclude && (r.discPerc.gt(0) || r.discQty.gt(0) || r.discAmt.gt(0)));
    if (own.length === 0) return 'Discount on each item';
    return own
      .map((r) => {
        const what = r.discPerc.gt(0)
          ? `${amountText(r.discPerc)}% off`
          : r.discQty.gt(0)
            ? `₹${amountText(r.discQty)} off each`
            : `₹${amountText(r.discAmt)} off`;
        return `${r.scopeName ?? 'item'}${r.unitName ? ` (${r.unitName})` : ''}: ${what}`;
      })
      .join('; ');
  }
  const bands = [...s.slabs].sort((a, b) => a.exceeds.comparedTo(b.exceeds));
  if (bands.length === 0) return bandBenefit(s, { ...emptySlab(), benefit: s.benefit });
  return bands
    .map((b) => {
      const range = b.isRepeat
        ? `${measuresMoney(s) ? 'Every ₹' + amountText(b.each) : 'Every ' + qtyText(b.each)}`
        : bandRange(s, b);
      const times = b.isRepeat && b.maxRepeats > 0 ? ` (up to ${b.maxRepeats} times)` : '';
      return `${range}: ${bandBenefit(s, b)}${times}`;
    })
    .join('; ');
}

function emptySlab(): PromoSlab {
  return {
    id: '',
    benefit: '',
    exceeds: D0,
    upto: null,
    each: new Prisma.Decimal(1),
    isRepeat: false,
    maxRepeats: 0,
    freeItemId: null,
    freeItemName: null,
    freeUnitName: null,
    freeQty: D0,
    discPerc: D0,
    discQty: D0,
    discAmt: D0,
    fixedPrice: null,
    maxBenefitAmt: D0,
  };
}

function time12(hms: string): string {
  const h = Number(hms.slice(0, 2));
  const m = hms.slice(3, 5);
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${m} ${h < 12 ? 'AM' : 'PM'}`;
}

/**
 * Decision 6 — what a bill checks that a list cannot: weekdays, hours, bill
 * type, the per-bill cap, the minimum bill / qty, the level. Joined " · ".
 */
export function conditionsText(s: PromoScheme, levelName: string | null): string {
  const parts: string[] = [];
  if (s.validWeekdays.trim()) {
    const days = s.validWeekdays
      .split(',')
      .map((d) => d.trim())
      .filter(Boolean)
      .map((d) => d.charAt(0).toUpperCase() + d.slice(1, 3).toLowerCase());
    parts.push(`${days.join(', ')} only`);
  }
  if (s.validFrom && s.validTo) parts.push(`${time12(s.validFrom)} to ${time12(s.validTo)}`);
  if (s.billType === PromoCode.BillCash) parts.push('Cash bills only');
  if (s.billType === PromoCode.BillCredit) parts.push('Credit bills only');
  if (s.minBillAmount.gt(0)) parts.push(`Bill ₹${amountText(s.minBillAmount)}+`);
  if (s.minQty.gt(0)) parts.push(`Min qty ${qtyText(s.minQty)}`);
  const floors = s.items.filter((r) => !r.isExclude && r.minQty.gt(0));
  if (floors.length > 0) {
    parts.push(`Min qty per item ${qtyText(floors.reduce((m, r) => (r.minQty.lt(m) ? r.minQty : m), floors[0].minQty))}`);
  }
  if (s.maxBenefitPerBill.gt(0)) parts.push(`Up to ₹${amountText(s.maxBenefitPerBill)} per bill`);
  if (s.priceLevelId !== 0 && levelName) parts.push(`${levelName} price only`);
  return parts.join(' · ');
}

const ITEM_KIND_WORD: Record<string, string> = {
  ITEM: '',
  ITEM_GROUP: 'group',
  ITEM_CATEGORY: 'category',
  ITEM_BRAND: 'brand',
  ITEM_SECTION: 'section',
};

/** What the scheme covers: products (and their exceptions), then customers. */
export function coversText(s: PromoScheme): string {
  const parts: string[] = [];
  if (isBillLevel(s)) {
    parts.push('Whole bill');
  } else if (s.itemScope !== PromoCode.ScopeList) {
    parts.push('All products');
  } else {
    const name = (r: PromoItemRow) => {
      const word = ITEM_KIND_WORD[r.kind] ?? '';
      const unit = r.kind === PromoCode.Item && r.unitName ? ` (${r.unitName})` : '';
      return `${r.scopeName ?? r.scopeId}${unit}${word ? ` ${word}` : ''}`;
    };
    const inc = s.items.filter((r) => !r.isExclude).map(name);
    const exc = s.items.filter((r) => r.isExclude).map(name);
    parts.push(inc.length ? inc.join(', ') : 'No products');
    if (exc.length) parts.push(`except ${exc.join(', ')}`);
  }
  if (s.custScope === PromoCode.ScopeList) {
    const inc = s.parties.filter((p) => !p.isExclude).map((p) => p.scopeName ?? p.scopeId);
    if (inc.length) parts.push(`For ${inc.join(', ')}`);
  }
  return parts.join(' · ');
}
