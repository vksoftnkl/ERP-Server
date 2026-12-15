import { Prisma } from '@prisma/client';
import {
  qtySlabOf,
  slabsFor,
  type QtySlab,
} from '../../Inventory/items-qty-price-master/qty-slab.rules';
import {
  D0,
  NO_GROUP_KEY,
  aheadOf,
  beforeRowOf,
  changeOf,
  chipsOf,
  compareRows,
  custRateOf,
  dec,
  factorText,
  headlineRow,
  levelPrice,
  listRateKeys,
  money,
  onFooting,
  pickUnits,
  priceForLevelDec,
  qtyOffersOf,
  stockOf,
  unitsTextOf,
  type Footing,
  type GroupFacts,
  type PriceRowIn,
  type UnitIn,
} from './price-list.rules';
import {
  conditionsText,
  coversText,
  datesText,
  isBillLevel,
  offerText,
  productInScheme,
  schemeListed,
  type ListContext,
  type PromoScheme,
} from './price-list.schemes';
import type { RunRowExtra } from './price-list-run.store';
import type {
  PriceLevel,
  PriceListRow,
  RunChoices,
  SchemeEntry,
  UnitCell,
} from './types/price-list.types';

/**
 * Price List (menu 317) — a run assembled from the bulk reads (plan §5.3
 * steps 4–10), PURE: no database. The service reads once per step and hands
 * the rows here; the spec drives it with fixtures.
 */

type Dec = Prisma.Decimal;

export interface ProductRow {
  item_id: string;
  item_code: string | null;
  item_name_en: string;
  item_name_ta: string | null;
  item_group_id: string | null;
  item_brand_id: string | null;
  item_category_id: string | null;
  item_section_id: string | null;
  item_sort_order: number | null;
  item_is_service: boolean;
  item_incl_tax: boolean;
  itg_name: string | null;
  itg_sort: number | null;
  brand_name: string | null;
  brand_sort: number | null;
  category_name: string | null;
  category_sort: number | null;
}

export interface UnitRow {
  iuc_id: string;
  iuc_item_id: string;
  iuc_to_base_factor: Prisma.Decimal.Value | null;
  iuc_unit_slno: number;
  iuc_is_default_unit: boolean;
  iuc_is_base_unit: boolean;
  iuc_is_big_unit: boolean;
  unit_name: string;
}

export interface PriceDbRow {
  ipm_id: string;
  ipm_item_id: string;
  ipm_uc_unit_id: string;
  ipm_company_id: string | null;
  ipm_branch_id: string | null;
  ipm_key_mrp: Prisma.Decimal.Value | null;
  ipm_key_sp: Prisma.Decimal.Value | null;
  ipm_effective_from: string;
  ipm_effective_to: string;
  ipm_is_deleted: boolean;
  ipm_sales_price_a: Prisma.Decimal.Value;
  ipm_sales_price_b: Prisma.Decimal.Value;
  ipm_sales_price_c: Prisma.Decimal.Value;
  ipm_sales_price_d: Prisma.Decimal.Value;
  ipm_price_a_wot: Prisma.Decimal.Value;
  ipm_price_b_wot: Prisma.Decimal.Value;
  ipm_price_c_wot: Prisma.Decimal.Value;
  ipm_price_d_wot: Prisma.Decimal.Value;
  ipm_max_price: Prisma.Decimal.Value;
  ipm_min_price: Prisma.Decimal.Value;
  ipm_cost_price: Prisma.Decimal.Value;
  ipm_cost_wot: Prisma.Decimal.Value;
}

export interface SlabDbRow {
  iqp_id: string;
  iqp_item_id: string;
  iqp_item_unit_id: string;
  iqp_company_id: string | null;
  iqp_branch_id: string | null;
  iqp_party_id: string | null;
  iqp_price_level: number | null;
  iqp_from_qty: Prisma.Decimal;
  iqp_to_qty: Prisma.Decimal | null;
  iqp_price_mode: string;
  iqp_disc_pct: Prisma.Decimal | null;
  iqp_flat_off: Prisma.Decimal | null;
  iqp_price: Prisma.Decimal | null;
  iqp_is_tax_incl: boolean;
  iqp_effective_from: Date;
  iqp_effective_to: Date | null;
  iqp_is_active: boolean;
  iqp_modified_on: Date | null;
}

export interface ChangeDbRow {
  ipcl_item_id: string;
  ipcl_unit_id: string;
  ipcl_before: Record<string, unknown> | null;
}

export interface BuildInput {
  choices: RunChoices;
  /** Switched-on levels (1–4), by id. */
  onLevels: PriceLevel[];
  /** Every level's name by id (fixed.price_levels), for a scheme's level. */
  levelNames: Map<number, string>;
  products: ProductRow[];
  units: UnitRow[];
  prices: PriceDbRow[];
  /** GST % per item (0 when the company is not GST-applicable). */
  taxPerc: Map<string, Dec>;
  /** The customer and their effective level (rates), or null. */
  customer: { id: string; level: number; groupId: string; areaId: string; cityId: string } | null;
  /** cust_item_rates.csr_disc_qty by headline ipm_id. */
  custDisc: Map<string, Dec>;
  slabs: SlabDbRow[];
  applyQtyPrices: boolean;
  /** Null = no Changed since. */
  changes: ChangeDbRow[] | null;
  /** Null = Stock not read. */
  inHand: Map<string, Dec> | null;
  ordered: Map<string, Dec> | null;
  schemes: PromoScheme[];
}

export interface BuiltRun {
  rows: PriceListRow[];
  extra: Map<string, RunRowExtra>;
  schemes: SchemeEntry[];
  groups: { key: string; name: string; count: number }[];
}

export function priceRowOf(r: PriceDbRow): PriceRowIn {
  return {
    ipmId: r.ipm_id,
    itemId: r.ipm_item_id,
    iucId: r.ipm_uc_unit_id,
    ipmCompanyId: r.ipm_company_id,
    ipmBranchId: r.ipm_branch_id,
    ipmKeyMrp: r.ipm_key_mrp === null ? null : String(r.ipm_key_mrp),
    ipmKeySp: r.ipm_key_sp === null ? null : String(r.ipm_key_sp),
    ipmEffectiveFrom: r.ipm_effective_from,
    ipmEffectiveTo: r.ipm_effective_to,
    ipmIsDeleted: r.ipm_is_deleted,
    a: dec(r.ipm_sales_price_a),
    b: dec(r.ipm_sales_price_b),
    c: dec(r.ipm_sales_price_c),
    d: dec(r.ipm_sales_price_d),
    aWot: dec(r.ipm_price_a_wot),
    bWot: dec(r.ipm_price_b_wot),
    cWot: dec(r.ipm_price_c_wot),
    dWot: dec(r.ipm_price_d_wot),
    max: dec(r.ipm_max_price),
    min: dec(r.ipm_min_price),
    cost: dec(r.ipm_cost_price),
    costWot: dec(r.ipm_cost_wot),
  };
}

function groupOf(p: ProductRow, by: RunChoices['groupBy']): GroupFacts {
  switch (by) {
    case 'BRAND':
      return p.item_brand_id
        ? { key: p.item_brand_id, name: p.brand_name ?? '', sort: p.brand_sort }
        : { key: NO_GROUP_KEY, name: '(No brand)', sort: null };
    case 'CATEGORY':
      return p.item_category_id
        ? { key: p.item_category_id, name: p.category_name ?? '', sort: p.category_sort }
        : { key: NO_GROUP_KEY, name: '(No category)', sort: null };
    case 'NONE':
      return { key: NO_GROUP_KEY, name: '', sort: null };
    case 'GROUP':
    default:
      return p.item_group_id
        ? { key: p.item_group_id, name: p.itg_name ?? '', sort: p.itg_sort }
        : { key: NO_GROUP_KEY, name: '(No group)', sort: null };
  }
}

function groupBy<T, K>(list: readonly T[], key: (t: T) => K): Map<K, T[]> {
  const m = new Map<K, T[]>();
  for (const t of list) {
    const k = key(t);
    const arr = m.get(k);
    if (arr) arr.push(t);
    else m.set(k, [t]);
  }
  return m;
}

/** decision 7 — the list's rate levels, for a level-bound scheme. */
export function listLevelsOf(c: RunChoices, onLevels: readonly PriceLevel[], custLevel: number | null): number[] {
  if (c.customerId && custLevel !== null) return [custLevel];
  return listRateKeys(c, onLevels).filter((k): k is number => typeof k === 'number');
}

/** Steps 4–10: one row per product, the schemes numbered, the groups counted. */
export function buildRun(input: BuildInput): BuiltRun {
  const c = input.choices;
  const scope = { companyId: c.companyId, branchId: c.branchId };
  const onIds = input.onLevels.map((l) => l.id);
  const rateKeys = listRateKeys(c, input.onLevels);
  const unitsByItem = groupBy(input.units, (u) => u.iuc_item_id);
  const pricesByUnit = groupBy(input.prices.map(priceRowOf), (p) => p.iucId);
  const slabsByUnit = groupBy(input.slabs, (s) => s.iqp_item_unit_id);
  const changeByKey = new Map<string, Record<string, unknown>>();
  for (const ch of input.changes ?? []) {
    if (ch.ipcl_before) changeByKey.set(`${ch.ipcl_item_id}|${ch.ipcl_unit_id}`, ch.ipcl_before);
  }
  const listCtx: ListContext = {
    companyId: c.companyId,
    branchId: c.branchId,
    asOn: c.asOn,
    customer: input.customer
      ? {
          id: input.customer.id,
          groupId: input.customer.groupId,
          areaId: input.customer.areaId,
          cityId: input.customer.cityId,
        }
      : null,
    listLevels: listLevelsOf(c, input.onLevels, input.customer?.level ?? null),
  };
  const listed = input.schemes.filter((s) => schemeListed(s, listCtx));
  const itemSchemes = listed.filter((s) => !isBillLevel(s));
  const schemeHits = new Map<string, string[]>(); // itemId → scheme ids

  const built: { row: PriceListRow; extra: RunRowExtra; group: GroupFacts; sortOrder: number | null }[] = [];
  for (const p of input.products) {
    const unitsIn: UnitIn[] = (unitsByItem.get(p.item_id) ?? []).map((u) => ({
      iucId: u.iuc_id,
      unitName: u.unit_name,
      factor: dec(u.iuc_to_base_factor ?? 1),
      slno: u.iuc_unit_slno,
      isDefault: u.iuc_is_default_unit,
      isBase: u.iuc_is_base_unit,
      isBig: u.iuc_is_big_unit,
    }));
    const picked = pickUnits(unitsIn, c.units);
    const footing: Footing = {
      withGst: c.withGst,
      inclTax: p.item_incl_tax,
      taxPerc: input.taxPerc.get(p.item_id) ?? D0,
    };
    const cells: UnitCell[] = [];
    const ahead: Record<string, ReturnType<typeof aheadOf>> = {};
    const offersByLevel = new Map<number, string[]>();
    const paneOffers: RunRowExtra['offers'] = [];
    let anyChanged = false;
    for (const { unit, role } of picked) {
      const unitRows = pricesByUnit.get(unit.iucId) ?? [];
      const head = headlineRow(unitRows, c.asOn, scope);
      const levels: Record<string, string | null> = {};
      for (const l of input.onLevels) {
        const v = head ? levelPrice(head, l.id, footing) : null;
        levels[String(l.id)] = v ? money(v) : null;
      }
      let cust: string | null = null;
      let custOwn = false;
      const unitSlabs: QtySlab[] = (slabsByUnit.get(unit.iucId) ?? []).map((s) =>
        qtySlabOf({
          iqpId: s.iqp_id,
          iqpCompanyId: s.iqp_company_id,
          iqpBranchId: s.iqp_branch_id,
          iqpPartyId: s.iqp_party_id,
          iqpPriceLevel: s.iqp_price_level,
          iqpFromQty: s.iqp_from_qty,
          iqpToQty: s.iqp_to_qty,
          iqpPriceMode: s.iqp_price_mode,
          iqpDiscPct: s.iqp_disc_pct,
          iqpFlatOff: s.iqp_flat_off,
          iqpPrice: s.iqp_price,
          iqpIsTaxIncl: s.iqp_is_tax_incl,
          iqpEffectiveFrom: s.iqp_effective_from,
          iqpEffectiveTo: s.iqp_effective_to,
          iqpIsActive: s.iqp_is_active,
          iqpModifiedOn: s.iqp_modified_on,
        }),
      );
      const slabScope = (level: number, partyId: string | null) =>
        slabsFor(unitSlabs, { companyId: c.companyId, branchId: c.branchId, partyId, priceLevel: level, onDate: c.asOn });
      if (input.customer && head) {
        const level = input.customer.level;
        const ranked = input.applyQtyPrices ? slabScope(level, input.customer.id) : [];
        const disc = input.custDisc.get(head.ipmId) ?? null;
        const r = custRateOf({ row: head, level, discQty: disc, rankedSlabs: ranked, applyQtyPrices: input.applyQtyPrices, footing });
        cust = r.price ? money(r.price) : null;
        custOwn = r.own && r.price !== null;
        if (custOwn && r.price) paneOffers.push({ kind: 'OWN', text: `Own rate (${unit.unitName}): ${money(r.price)}` });
        const base = priceForLevelDec(head, level).minus(disc && level >= 1 && level <= 4 ? disc : D0);
        if (input.applyQtyPrices && base.gt(0)) {
          const texts = qtyOffersOf(base, ranked, unit.unitName, footing);
          if (texts.length) offersByLevel.set(level, [...(offersByLevel.get(level) ?? []), ...texts]);
        }
      } else if (head && input.applyQtyPrices) {
        for (const l of input.onLevels) {
          const base = priceForLevelDec(head, l.id);
          if (base.lte(0)) continue;
          const texts = qtyOffersOf(base, slabScope(l.id, null), unit.unitName, footing);
          if (texts.length) offersByLevel.set(l.id, [...(offersByLevel.get(l.id) ?? []), ...texts]);
        }
      }
      const changed: Record<string, 'UP' | 'DOWN'> = {};
      const before = changeByKey.get(`${p.item_id}|${unit.iucId}`);
      if (before && head) {
        const b = beforeRowOf(before, head);
        for (const l of input.onLevels) {
          const move = changeOf(levelPrice(b, l.id, footing), levelPrice(head, l.id, footing));
          if (move) {
            changed[String(l.id)] = move;
            anyChanged = true;
          }
        }
      }
      const aheadList = aheadOf(unitRows, c.asOn, scope, onIds, footing);
      ahead[unit.iucId] = aheadList;
      const costStored = head ? (c.withGst ? head.cost : head.costWot) : D0;
      cells.push({
        iucId: unit.iucId,
        unitName: unit.unitName,
        factor: factorText(unit.factor),
        role,
        mrp: head && head.max.gt(0) ? money(head.max) : null,
        levels,
        cust,
        custOwn,
        cost: costStored.gt(0) ? money(costStored.toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP)) : null,
        min: head && head.min.gt(0) ? money(onFooting(head.min, footing)) : null,
        changed,
        aheadLevels: [...new Set(aheadList.map((a) => a.levelId))],
      });
    }
    const { chips, noPrice } = chipsOf(cells, input.onLevels, rateKeys);
    const offers = [...offersByLevel].map(([levelId, texts]) => ({ levelId, text: texts.join('; ') }));
    for (const o of offers) paneOffers.unshift({ kind: 'QTY', text: o.text });
    const hits = itemSchemes
      .filter((s) =>
        productInScheme(
          s,
          {
            itemId: p.item_id,
            groupId: p.item_group_id ?? '',
            categoryId: p.item_category_id ?? '',
            brandId: p.item_brand_id ?? '',
            sectionId: p.item_section_id ?? '',
          },
          picked.map((x) => x.unit.iucId),
        ),
      )
      .map((s) => s.id);
    schemeHits.set(p.item_id, hits);
    const base = picked.find((x) => x.role === 'BASE')?.unit ?? null;
    const big = unitsIn.length > 1 ? [...unitsIn].sort((a, b) => b.factor.comparedTo(a.factor))[0] : null;
    const stock =
      input.inHand && !p.item_is_service
        ? stockOf(input.inHand.get(p.item_id) ?? D0, input.ordered?.get(p.item_id) ?? D0, base?.unitName ?? null)
        : null;
    const group = groupOf(p, c.groupBy);
    built.push({
      group,
      sortOrder: p.item_sort_order,
      row: {
        rowKey: p.item_id,
        itemId: p.item_id,
        code: p.item_code,
        name: p.item_name_en,
        nameTa: p.item_name_ta,
        groupKey: group.key,
        groupName: group.name,
        unitsText: unitsTextOf(picked),
        units: cells,
        gstPerc: footing.taxPerc.toDecimalPlaces(2).toString(),
        offerChip: offers.length ? 'QTY' : null,
        offers,
        schemeNos: [],
        chips,
        noPrice,
        changed: anyChanged,
        ahead: cells.some((u) => u.aheadLevels.length > 0),
        stock,
      },
      extra: {
        ahead,
        isService: p.item_is_service,
        offers: paneOffers,
        baseUnitName: base?.unitName ?? null,
        bigUnit: big && !big.factor.eq(1) ? { name: big.unitName, factor: factorText(big.factor) } : null,
      },
    });
  }

  // Q58 / Q59 — numbering: item schemes a listed product is in (by name), then bill schemes.
  const kept = built.filter((b) => !(input.choices.onlyChanged && input.changes !== null && !b.row.changed));
  const usedIds = new Set(kept.flatMap((b) => schemeHits.get(b.row.itemId) ?? []));
  const byName = (a: PromoScheme, b: PromoScheme) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }) || a.id.localeCompare(b.id);
  const numbered = [
    ...itemSchemes.filter((s) => usedIds.has(s.id)).sort(byName),
    ...listed.filter((s) => isBillLevel(s)).sort(byName),
  ];
  const noOf = new Map(numbered.map((s, i) => [s.id, i + 1]));
  for (const b of kept) {
    b.row.schemeNos = (schemeHits.get(b.row.itemId) ?? [])
      .map((id) => noOf.get(id))
      .filter((n): n is number => n !== undefined)
      .sort((x, y) => x - y);
  }
  kept.sort((a, b) =>
    compareRows(
      { group: a.group, sortOrder: a.sortOrder, name: a.row.name },
      { group: b.group, sortOrder: b.sortOrder, name: b.row.name },
      c.groupBy,
    ),
  );
  const groups: BuiltRun['groups'] = [];
  if (c.groupBy !== 'NONE') {
    for (const b of kept) {
      const last = groups[groups.length - 1];
      if (last && last.key === b.group.key) last.count += 1;
      else groups.push({ key: b.group.key, name: b.group.name, count: 1 });
    }
  }
  const schemes: SchemeEntry[] = numbered.map((s, i) => ({
    no: i + 1,
    id: s.id,
    name: s.name,
    datesText: datesText(s),
    offerText: offerText(s),
    conditionsText: conditionsText(s, s.priceLevelId ? (input.levelNames.get(s.priceLevelId) ?? null) : null),
    coversText: coversText(s),
    kind: isBillLevel(s) ? 'BILL' : 'ITEM',
    levelId: s.priceLevelId || null,
  }));
  return {
    rows: kept.map((b) => b.row),
    extra: new Map(kept.map((b) => [b.row.itemId, b.extra])),
    schemes,
    groups,
  };
}

/** A promotion_scheme row + children (snake_case from the SQL) as the matcher's PromoScheme. */
export interface SchemeDbRow {
  prm_id: string;
  prm_code: string | null;
  prm_name: string;
  prm_comp_id: string;
  prm_branch_id: string | null;
  prm_status: string;
  prm_apply_on: string;
  prm_benefit: string;
  prm_priority: number | null;
  prm_stack_mode: string | null;
  prm_auto_apply: boolean;
  prm_calc_on_amount_type: string | null;
  prm_include_tax: boolean | null;
  prm_bill_type: string | null;
  prm_min_bill_amount: Prisma.Decimal | null;
  prm_min_qty: Prisma.Decimal | null;
  prm_branch_scope: string | null;
  prm_cust_scope: string | null;
  prm_item_scope: string | null;
  prm_price_level_id: number | null;
  prm_max_benefit_per_bill: Prisma.Decimal | null;
  prm_coupon_batch_id: string | null;
  prm_start_date: string | null;
  prm_end_date: string | null;
  prm_valid_from_time: string | null;
  prm_valid_to_time: string | null;
  prm_valid_weekdays: string | null;
  prm_is_active: boolean;
}

export interface SchemeItemDbRow {
  pri_id: string;
  pri_prm_id: string;
  pri_kind: string;
  pri_scope_id: string;
  pri_unit_id: string | null;
  pri_is_exclude: boolean;
  pri_disc_perc: Prisma.Decimal | null;
  pri_disc_qty: Prisma.Decimal | null;
  pri_disc_amt: Prisma.Decimal | null;
  pri_min_qty: Prisma.Decimal | null;
  pri_match_priority: number | null;
  scope_name: string | null;
  unit_name: string | null;
}

export interface SchemePartyDbRow {
  prp_id: string;
  prp_prm_id: string;
  prp_kind: string;
  prp_scope_id: string;
  prp_is_exclude: boolean;
  prp_match_priority: number | null;
  scope_name: string | null;
}

export interface SchemeBranchDbRow {
  prb_id: string;
  prb_prm_id: string;
  prb_branch_id: string;
  prb_is_exclude: boolean;
  br_name: string | null;
}

export interface SchemeSlabDbRow {
  prs_id: string;
  prs_prm_id: string;
  prs_benefit: string | null;
  prs_exceeds: Prisma.Decimal | null;
  prs_upto: Prisma.Decimal | null;
  prs_each: Prisma.Decimal | null;
  prs_is_repeat: boolean | null;
  prs_max_repeats: number | null;
  prs_free_item_id: string | null;
  prs_free_qty: Prisma.Decimal | null;
  prs_disc_perc: Prisma.Decimal | null;
  prs_disc_qty: Prisma.Decimal | null;
  prs_disc_amt: Prisma.Decimal | null;
  prs_fixed_price: Prisma.Decimal | null;
  prs_max_benefit_amt: Prisma.Decimal | null;
  free_item_name: string | null;
  free_unit_name: string | null;
}

/** PromoScheme::fromJson, from the SQL rows (children already live and active). */
export function schemesOf(
  heads: readonly SchemeDbRow[],
  items: readonly SchemeItemDbRow[],
  parties: readonly SchemePartyDbRow[],
  branches: readonly SchemeBranchDbRow[],
  slabs: readonly SchemeSlabDbRow[],
): PromoScheme[] {
  const itemsOf = groupBy(items, (r) => r.pri_prm_id);
  const partiesOf = groupBy(parties, (r) => r.prp_prm_id);
  const branchesOf = groupBy(branches, (r) => r.prb_prm_id);
  const slabsOf = groupBy(slabs, (r) => r.prs_prm_id);
  const one = new Prisma.Decimal(1);
  return heads.map((h) => {
    const s: PromoScheme = {
      id: h.prm_id,
      code: h.prm_code ?? '',
      name: h.prm_name,
      compId: h.prm_comp_id,
      branchId: h.prm_branch_id ?? '',
      status: h.prm_status,
      applyOn: h.prm_apply_on,
      benefit: h.prm_benefit,
      priority: h.prm_priority ?? 1,
      stackMode: h.prm_stack_mode ?? '',
      autoApply: h.prm_auto_apply,
      calcOnAmountType: h.prm_calc_on_amount_type ?? '',
      includeTax: h.prm_include_tax ?? false,
      billType: h.prm_bill_type ?? '',
      minBillAmount: dec(h.prm_min_bill_amount),
      minQty: dec(h.prm_min_qty),
      branchScope: h.prm_branch_scope ?? '',
      custScope: h.prm_cust_scope ?? '',
      itemScope: h.prm_item_scope ?? '',
      priceLevelId: h.prm_price_level_id ?? 0,
      maxBenefitPerBill: dec(h.prm_max_benefit_per_bill),
      couponBatchId: h.prm_coupon_batch_id ?? '',
      startDate: h.prm_start_date,
      endDate: h.prm_end_date,
      validFrom: h.prm_valid_from_time,
      validTo: h.prm_valid_to_time,
      validWeekdays: h.prm_valid_weekdays ?? '',
      isActive: h.prm_is_active,
      branches: (branchesOf.get(h.prm_id) ?? []).map((b) => ({
        id: b.prb_id,
        branchId: b.prb_branch_id,
        isExclude: b.prb_is_exclude,
        branchName: b.br_name,
      })),
      parties: (partiesOf.get(h.prm_id) ?? []).map((r) => ({
        id: r.prp_id,
        kind: r.prp_kind,
        scopeId: r.prp_scope_id,
        isExclude: r.prp_is_exclude,
        matchPriority: r.prp_match_priority ?? 0,
        scopeName: r.scope_name,
      })),
      items: (itemsOf.get(h.prm_id) ?? []).map((r) => ({
        id: r.pri_id,
        kind: r.pri_kind,
        scopeId: r.pri_scope_id,
        unitId: r.pri_unit_id ?? '',
        isExclude: r.pri_is_exclude,
        discPerc: dec(r.pri_disc_perc),
        discQty: dec(r.pri_disc_qty),
        discAmt: dec(r.pri_disc_amt),
        minQty: dec(r.pri_min_qty),
        matchPriority: r.pri_match_priority ?? 0,
        scopeName: r.scope_name,
        unitName: r.unit_name,
      })),
      slabs: (slabsOf.get(h.prm_id) ?? []).map((b) => {
        const each = dec(b.prs_each);
        return {
          id: b.prs_id,
          benefit: b.prs_benefit ?? '',
          exceeds: dec(b.prs_exceeds),
          upto: b.prs_upto === null ? null : dec(b.prs_upto),
          each: each.lte(0) ? one : each,
          isRepeat: b.prs_is_repeat ?? false,
          maxRepeats: b.prs_max_repeats ?? 0,
          freeItemId: b.prs_free_item_id,
          freeItemName: b.free_item_name,
          freeUnitName: b.free_unit_name,
          freeQty: dec(b.prs_free_qty),
          discPerc: dec(b.prs_disc_perc),
          discQty: dec(b.prs_disc_qty),
          discAmt: dec(b.prs_disc_amt),
          fixedPrice: b.prs_fixed_price === null ? null : dec(b.prs_fixed_price),
          maxBenefitAmt: dec(b.prs_max_benefit_amt),
        };
      }),
      itemIndex: new Map(),
      partyIndex: new Map(),
      branchIndex: new Map(),
    };
    s.items.forEach((r, i) => s.itemIndex.set(`${r.kind}|${r.scopeId}`, i));
    s.parties.forEach((r, i) => s.partyIndex.set(`${r.kind}|${r.scopeId}`, i));
    s.branches.forEach((r, i) => s.branchIndex.set(r.branchId, i));
    return s;
  });
}
