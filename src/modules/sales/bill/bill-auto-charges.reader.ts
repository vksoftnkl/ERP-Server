import { Prisma } from '@prisma/client';
import {
  HEADLINE_KEY,
  resolveEffectivePrice,
} from '../../Inventory/items-price-master/price-resolver';
import { dcSourceOrdersOfLines } from '../delivery-challan/dc-common';
import { chargeRoleText } from '../posting/charge-carry.service';
import { BILL_CHARGE_DOC_TYPE } from './types/bill-api.types';
import {
  AUTO_ROLES,
  isAutoRole,
  type AutoRole,
  type FreightBand,
  type ItemFacts,
  type Kept,
  type KeptLine,
  type LoadRow,
  type OrderLineRate,
  type PriceFacts,
  type UnitFacts,
} from './bill-auto-charges';

/**
 * Sales Bill R3 (addendum 2 S3) — every DB read the charge work-out needs. Nothing here
 * decides anything: bill-auto-charges.ts does. Raw SQL so one round trip answers each part,
 * and every bill read names its accounting year (sale_bill / sale_bill_item are partitioned
 * by it).
 */

type Dec = Prisma.Decimal;
const D = (v: Prisma.Decimal.Value): Dec => new Prisma.Decimal(v);
const dec = (v: Prisma.Decimal.Value | null | undefined): Dec =>
  v === null || v === undefined ? D(0) : D(v);
const decOrNull = (v: Prisma.Decimal.Value | null | undefined): Dec | null =>
  v === null || v === undefined ? null : D(v);
const DELIVERY_CHALLAN = 'DELIVERY_CHALLAN';
const NIL_UUID = '00000000-0000-0000-0000-000000000000';

export type AutoChargesClient = Pick<Prisma.TransactionClient, '$queryRaw' | 'itemPriceMaster'>;

export interface WorkOutFacts {
  km: { ship: number | null; cust: number | null; area: number | null };
  items: Map<string, ItemFacts>;
  units: Map<string, UnitFacts>;
  prices: Map<string, PriceFacts>;
  bands: FreightBand[];
  loadRows: LoadRow[];
}

/** The facts for one work-out: km, item flags, unit weights, price rows, bands, 177 rows. */
export async function readWorkOutFacts(
  client: AutoChargesClient,
  q: {
    companyId: string;
    branchId: string;
    custId: string | null;
    shipAddrId: string | null;
    lines: { itemId: string; unitId: string }[];
    /** item_basis on either charge: the items' price rows are read. */
    needPrices: boolean;
    /** IST `YYYY-MM-DD` the price rows must be in force on. */
    onDate: string;
  },
): Promise<WorkOutFacts> {
  const itemIds = [...new Set(q.lines.map((l) => l.itemId))];
  const unitIds = [...new Set(q.lines.map((l) => l.unitId))];
  const [kmRows, itemRows, unitRows, bandRows, loadRows, priceRows] = await Promise.all([
    client.$queryRaw<{ ship_km: number | null; cust_km: number | null; area_km: number | null }[]>`
      SELECT (SELECT s.saa_distance_km FROM accounts.acc_ship_addrs s
               WHERE s.saa_id = ${q.shipAddrId ?? NIL_UUID}::uuid AND s.saa_is_deleted = false) AS ship_km,
             c.cus_distance_km AS cust_km,
             a.arm_distance_km AS area_km
        FROM (SELECT 1) one
        LEFT JOIN sales.customers c
               ON c.cus_id = ${q.custId ?? NIL_UUID}::uuid AND c.cus_is_deleted = false
        LEFT JOIN sales.area_master a
               ON a.arm_id = c.cus_area_id AND a.arm_is_deleted = false`,
    itemIds.length === 0
      ? Promise.resolve([])
      : client.$queryRaw<
          { item_id: string; item_allow_freight: boolean; item_allow_loading: boolean }[]
        >`
          SELECT item_id, item_allow_freight, item_allow_loading
            FROM inventory.item_master
           WHERE item_id = ANY(${itemIds}::uuid[])`,
    unitIds.length === 0
      ? Promise.resolve([])
      : client.$queryRaw<
          {
            iuc_id: string;
            iuc_uom_weight: Prisma.Decimal | null;
            iuc_to_base_factor: Prisma.Decimal | null;
            unit_uqc: string | null;
            base_uqc: string | null;
          }[]
        >`
          SELECT c.iuc_id, c.iuc_uom_weight, c.iuc_to_base_factor,
                 u.unit_uqc AS unit_uqc, b.unit_uqc AS base_uqc
            FROM inventory.item_unit_conversion c
            LEFT JOIN inventory.item_unit_master u ON u.unit_id = c.iuc_unit_id
            LEFT JOIN inventory.item_unit_master b ON b.unit_id = c.iuc_base_unit_id
           WHERE c.iuc_id = ANY(${unitIds}::uuid[])`,
    client.$queryRaw<
      {
        fr_id: string;
        fr_company_id: string | null;
        fr_branch_id: string | null;
        fr_from_km: number | null;
        fr_to_km: number | null;
        fr_rate_per_kg: Prisma.Decimal;
      }[]
    >`
      SELECT fr_id, fr_company_id, fr_branch_id, fr_from_km, fr_to_km, fr_rate_per_kg
        FROM sales.sale_freight_charges
       WHERE fr_rate_per_kg IS NOT NULL
         AND fr_is_deleted = false AND fr_is_active = true
         AND (fr_company_id IS NULL OR fr_company_id = ${q.companyId}::uuid)
         AND (fr_branch_id IS NULL OR fr_branch_id = ${q.branchId}::uuid)`,
    client.$queryRaw<
      {
        ilc_id: string;
        ilc_comp_id: string | null;
        ilc_branch_id: string | null;
        ilc_from_weight: Prisma.Decimal | null;
        ilc_to_weight: Prisma.Decimal | null;
        ilc_load_chrg: Prisma.Decimal | null;
        ilc_unload_chrg: Prisma.Decimal | null;
      }[]
    >`
      SELECT ilc_id, ilc_comp_id, ilc_branch_id, ilc_from_weight, ilc_to_weight,
             ilc_load_chrg, ilc_unload_chrg
        FROM sales.sale_loading_charges
       WHERE ilc_is_deleted = false AND ilc_is_active = true
         AND (ilc_comp_id IS NULL OR ilc_comp_id = ${q.companyId}::uuid)
         AND (ilc_branch_id IS NULL OR ilc_branch_id = ${q.branchId}::uuid)`,
    q.needPrices && unitIds.length > 0
      ? client.itemPriceMaster.findMany({
          where: {
            ipmItemId: { in: itemIds },
            ipmUcUnitId: { in: unitIds },
            ipmIsDeleted: false,
            AND: [
              { OR: [{ ipmCompanyId: q.companyId }, { ipmCompanyId: null }] },
              { OR: [{ ipmBranchId: q.branchId }, { ipmBranchId: null }] },
            ],
          },
          orderBy: { ipmId: 'asc' },
        })
      : Promise.resolve([]),
  ]);

  const prices = new Map<string, PriceFacts>();
  const byPair = new Map<string, typeof priceRows>();
  for (const row of priceRows) {
    const key = `${row.ipmItemId}|${row.ipmUcUnitId}`;
    byPair.set(key, [...(byPair.get(key) ?? []), row]);
  }
  for (const [key, rows] of byPair) {
    const headline = resolveEffectivePrice(rows, HEADLINE_KEY, q.onDate, {
      companyId: q.companyId,
      branchId: q.branchId,
    });
    if (headline) {
      prices.set(key, {
        freight: dec(headline.row.ipmFreightCharge),
        loading: dec(headline.row.ipmLoadingCharge),
      });
    }
  }
  const km = kmRows[0] ?? { ship_km: null, cust_km: null, area_km: null };
  return {
    km: { ship: km.ship_km, cust: km.cust_km, area: km.area_km },
    items: new Map(
      itemRows.map((r) => [
        r.item_id,
        {
          allowFreight: r.item_allow_freight === true,
          allowLoading: r.item_allow_loading === true,
        },
      ]),
    ),
    units: new Map(
      unitRows.map((r) => [
        r.iuc_id,
        {
          uomWeight: decOrNull(r.iuc_uom_weight),
          unitUqc: r.unit_uqc,
          baseUqc: r.base_uqc,
          toBaseFactor: decOrNull(r.iuc_to_base_factor),
        },
      ]),
    ),
    prices,
    bands: bandRows.map((r) => ({
      frId: r.fr_id,
      companyId: r.fr_company_id,
      branchId: r.fr_branch_id,
      fromKm: r.fr_from_km ?? 0,
      toKm: r.fr_to_km ?? 0,
      ratePerKg: D(r.fr_rate_per_kg),
    })),
    loadRows: loadRows.map((r) => ({
      ilcId: r.ilc_id,
      companyId: r.ilc_comp_id,
      branchId: r.ilc_branch_id,
      fromKg: dec(r.ilc_from_weight),
      toKg: dec(r.ilc_to_weight),
      load: dec(r.ilc_load_chrg),
      unload: dec(r.ilc_unload_chrg),
    })),
  };
}

// ─────────────────────────────────────────────────────────────────────────────
//  A stored bill, as the work-out and the save check read it
// ─────────────────────────────────────────────────────────────────────────────

export interface StoredLine {
  sbiId: string;
  lineNo: number;
  itemId: string;
  unitId: string;
  qty: Dec;
  hasFreight: boolean;
  kgPerUnit: Dec | null;
  freightQty: Dec;
  freightAmt: Dec;
  loadQty: Dec;
  loadAmt: Dec;
  unloadQty: Dec;
  unloadAmt: Dec;
  chrgBeforeTax: Dec | null;
  srcDocType: string | null;
  srcDocId: string | null;
  /** The order line or challan line. */
  srcItemId: string | null;
}

export interface StoredCharge {
  cdId: string;
  chgId: string | null;
  /** The charge master's role (chg_role), else the row's own cd_role. */
  role: AutoRole | null;
  method: string | null;
  type: string | null;
  beforeTax: boolean;
  taxApl: boolean;
  taxCode: string | null;
  amount: Dec;
  srcCdId: string | null;
  srcAccYear: string | null;
  carryBasis: string | null;
}

export interface StoredBill {
  sbId: string;
  accYear: string;
  companyId: string;
  branchId: string;
  status: string | null;
  custId: string | null;
  shipAddrId: string | null;
  on: Record<AutoRole, boolean>;
  header: Record<AutoRole, Dec>;
  freightCalcType: string | null;
  loadingCalcType: string | null;
  stamped: boolean;
  freightKm: number | null;
  freightRatePerKg: Dec | null;
  srcDocType: string | null;
  srcDocId: string | null;
  /** The Sales Orders behind its delivery challans (none when it names no challan). */
  challanOrderIds: ReadonlySet<string>;
  lines: StoredLine[];
  charges: StoredCharge[];
}

/** One bill with its live lines, its live charge rows and its ship-to, or null. */
export async function readStoredBill(
  client: Pick<Prisma.TransactionClient, '$queryRaw'>,
  keys: {
    sbId: string;
    sbAccYear?: string | null;
    sbCompanyId?: string | null;
    sbBranchId?: string | null;
  },
): Promise<StoredBill | null> {
  const year = keys.sbAccYear ?? null;
  const [h] = await client.$queryRaw<
    {
      sb_id: string;
      sb_acc_year: string;
      sb_company_id: string;
      sb_branch_id: string;
      sb_status: string | null;
      sb_cust_id: string | null;
      sb_has_freight: boolean | null;
      sb_has_load: boolean | null;
      sb_has_unload: boolean | null;
      sb_freight_amt: Prisma.Decimal | null;
      sb_load_amt: Prisma.Decimal | null;
      sb_unload_amt: Prisma.Decimal | null;
      sb_freight_calc_type: string | null;
      sb_loading_calc_type: string | null;
      sb_charges_stamped: boolean;
      sb_freight_km: number | null;
      sb_freight_rate_per_kg: Prisma.Decimal | null;
      sb_src_doc_type: string | null;
      sb_src_doc_id: string | null;
      ship_addr_id: string | null;
    }[]
  >`
    SELECT b.sb_id, b.sb_acc_year, b.sb_company_id, b.sb_branch_id, b.sb_status, b.sb_cust_id,
           b.sb_has_freight, b.sb_has_load, b.sb_has_unload,
           b.sb_freight_amt, b.sb_load_amt, b.sb_unload_amt,
           b.sb_freight_calc_type, b.sb_loading_calc_type, b.sb_charges_stamped,
           b.sb_freight_km, b.sb_freight_rate_per_kg, b.sb_src_doc_type, b.sb_src_doc_id,
           (SELECT t.ttd_to_addr_id FROM public.txn_transport_detail t
             WHERE t.ttd_doc_type = 'SALE_BILL' AND t.ttd_doc_id = b.sb_id
               AND t.ttd_acc_year = b.sb_acc_year AND t.ttd_is_deleted = false
             ORDER BY t.ttd_created_on DESC LIMIT 1) AS ship_addr_id
      FROM sales.sale_bill b
     WHERE b.sb_id = ${keys.sbId}::uuid
       AND (${year}::text IS NULL OR b.sb_acc_year = ${year}::char(9))
       AND (${keys.sbCompanyId ?? null}::uuid IS NULL OR b.sb_company_id = ${keys.sbCompanyId ?? null}::uuid)
       AND (${keys.sbBranchId ?? null}::uuid IS NULL OR b.sb_branch_id = ${keys.sbBranchId ?? null}::uuid)
       AND b.sb_is_deleted = false
     LIMIT 1`;
  if (!h) {
    return null;
  }
  const [lines, charges] = await Promise.all([
    client.$queryRaw<
      {
        sbi_id: string;
        sbi_line_no: number;
        sbi_item_id: string;
        sbi_item_unit_id: string;
        sbi_bill_qty: Prisma.Decimal | null;
        sbi_has_freight: boolean | null;
        sbi_kg_per_unit: Prisma.Decimal | null;
        sbi_freight_qty: Prisma.Decimal | null;
        sbi_freight_amt: Prisma.Decimal | null;
        sbi_load_qty: Prisma.Decimal | null;
        sbi_load_amt: Prisma.Decimal | null;
        sbi_unload_qty: Prisma.Decimal | null;
        sbi_unload_amt: Prisma.Decimal | null;
        sbi_chrg_before_tax: Prisma.Decimal | null;
        sbi_src_doc_type: string | null;
        sbi_src_doc_id: string | null;
        sbi_src_item_id: string | null;
      }[]
    >`
      SELECT sbi_id, sbi_line_no, sbi_item_id, sbi_item_unit_id, sbi_bill_qty, sbi_has_freight,
             sbi_kg_per_unit, sbi_freight_qty, sbi_freight_amt, sbi_load_qty, sbi_load_amt,
             sbi_unload_qty, sbi_unload_amt, sbi_chrg_before_tax, sbi_src_doc_type, sbi_src_doc_id,
             sbi_src_item_id
        FROM sales.sale_bill_item
       WHERE sbi_bill_id = ${h.sb_id}::uuid AND sbi_acc_year = ${h.sb_acc_year}::char(9)
         AND sbi_is_deleted = false
       ORDER BY sbi_line_no, sbi_id`,
    client.$queryRaw<
      {
        cd_id: string;
        cd_chg_id: string | null;
        chg_role: string | null;
        cd_role: string | null;
        cd_method: string | null;
        cd_type: string | null;
        cd_before_tax: boolean | null;
        cd_tax_apl: boolean | null;
        cd_tax_code: string | null;
        cd_amount: Prisma.Decimal | null;
        cd_src_cd_id: string | null;
        cd_src_acc_year: string | null;
        cd_carry_basis: string | null;
      }[]
    >`
      SELECT c.cd_id, c.cd_chg_id, m.chg_role, c.cd_role, c.cd_method, c.cd_type, c.cd_before_tax,
             c.cd_tax_apl, c.cd_tax_code, c.cd_amount, c.cd_src_cd_id, c.cd_src_acc_year,
             c.cd_carry_basis
        FROM public.txn_charge_detail c
        LEFT JOIN public.charge_master m ON m.chg_id = c.cd_chg_id
       WHERE c.cd_doc_type = ${BILL_CHARGE_DOC_TYPE} AND c.cd_doc_id = ${h.sb_id}::uuid
         AND c.cd_is_deleted = false AND c.cd_is_active = true
       ORDER BY c.cd_slno, c.cd_id`,
  ]);
  const challanOrderIds = await readChallanOrderIds(
    client,
    h.sb_src_doc_type,
    h.sb_src_doc_id,
    lines.map((l) => ({
      srcDocType: l.sbi_src_doc_type,
      srcDocId: l.sbi_src_doc_id,
      srcItemId: l.sbi_src_item_id,
    })),
  );
  return {
    sbId: h.sb_id,
    accYear: h.sb_acc_year.trim(),
    companyId: h.sb_company_id,
    branchId: h.sb_branch_id,
    status: h.sb_status,
    custId: h.sb_cust_id,
    shipAddrId: h.ship_addr_id,
    on: {
      FREIGHT: h.sb_has_freight === true,
      LOADING: h.sb_has_load === true,
      UNLOADING: h.sb_has_unload === true,
    },
    header: {
      FREIGHT: dec(h.sb_freight_amt),
      LOADING: dec(h.sb_load_amt),
      UNLOADING: dec(h.sb_unload_amt),
    },
    freightCalcType: h.sb_freight_calc_type,
    loadingCalcType: h.sb_loading_calc_type,
    stamped: h.sb_charges_stamped === true,
    freightKm: h.sb_freight_km,
    freightRatePerKg: decOrNull(h.sb_freight_rate_per_kg),
    srcDocType: h.sb_src_doc_type,
    srcDocId: h.sb_src_doc_id,
    challanOrderIds,
    lines: lines.map((l) => ({
      sbiId: l.sbi_id,
      lineNo: l.sbi_line_no,
      itemId: l.sbi_item_id,
      unitId: l.sbi_item_unit_id,
      qty: dec(l.sbi_bill_qty),
      hasFreight: l.sbi_has_freight === true,
      kgPerUnit: decOrNull(l.sbi_kg_per_unit),
      freightQty: dec(l.sbi_freight_qty),
      freightAmt: dec(l.sbi_freight_amt),
      loadQty: dec(l.sbi_load_qty),
      loadAmt: dec(l.sbi_load_amt),
      unloadQty: dec(l.sbi_unload_qty),
      unloadAmt: dec(l.sbi_unload_amt),
      chrgBeforeTax: decOrNull(l.sbi_chrg_before_tax),
      srcDocType: l.sbi_src_doc_type,
      srcDocId: l.sbi_src_doc_id,
      srcItemId: l.sbi_src_item_id,
    })),
    charges: charges.map((c) => ({
      cdId: c.cd_id,
      chgId: c.cd_chg_id,
      role: roleOf(c.chg_role, c.cd_role),
      method: c.cd_method,
      type: c.cd_type,
      beforeTax: c.cd_before_tax === true,
      taxApl: c.cd_tax_apl === true,
      taxCode: c.cd_tax_code,
      amount: dec(c.cd_amount),
      srcCdId: c.cd_src_cd_id,
      srcAccYear: c.cd_src_acc_year?.trim() ?? null,
      carryBasis: c.cd_carry_basis,
    })),
  };
}

/** The role a charge row plays, when it is one of the three (chargeRoleText's reading). */
export function roleOf(
  masterRole: string | null | undefined,
  rowRole: string | null | undefined,
): AutoRole | null {
  const r = chargeRoleText(masterRole, rowRole);
  return isAutoRole(r) ? r : null;
}

/** A2-25 — what a stored bill keeps, for the work-out of its next edit / amend / post. */
export function keptOf(bill: StoredBill): Kept {
  const lines = new Map<string, KeptLine>();
  for (const l of bill.lines) {
    lines.set(l.sbiId, {
      itemId: l.itemId,
      unitId: l.unitId,
      kgPerUnit: l.kgPerUnit,
      hasFreight: l.hasFreight,
      freightQty: l.freightQty,
      loadQty: l.loadQty,
      unloadQty: l.unloadQty,
    });
  }
  const roleWorked = {} as Record<AutoRole, boolean>;
  for (const role of AUTO_ROLES) {
    const typedOrCarried = bill.charges.some(
      (c) => c.role === role && (c.srcCdId !== null || isTypedMethod(c.method)),
    );
    roleWorked[role] = bill.on[role] && !typedOrCarried;
  }
  return {
    custId: bill.custId,
    shipAddrId: bill.shipAddrId,
    km: bill.freightKm,
    ratePerKg: bill.freightRatePerKg,
    lines,
    roleWorked,
  };
}

/**
 * The charges a bill was POSTED without: no row, or a zero one. Owner 23-12: such a charge stays
 * zero on every later amend, whatever the item card, the 177 table or the other bills of its
 * order say since; only a draft picks up a new charge.
 */
export function postedZeroRoles(posted: StoredBill | null): Set<AutoRole> {
  if (!posted) {
    return new Set();
  }
  return new Set(
    AUTO_ROLES.filter((role) => !posted.charges.some((c) => c.role === role && !c.amount.isZero())),
  );
}

/** The orders a bill names itself: its header's and its lines'. */
export function orderIdsOf(
  headType: string | null | undefined,
  headId: string | null | undefined,
  lines: readonly { srcDocType: string | null; srcDocId: string | null }[],
): Set<string> {
  const ids = new Set<string>();
  for (const src of [{ srcDocType: headType, srcDocId: headId }, ...lines]) {
    if (src.srcDocType === 'SALES_ORDER' && src.srcDocId) {
      ids.add(src.srcDocId);
    }
  }
  return ids;
}

/** What a bill names as its source: its header's type and id, and its lines'. */
type ChallanSource = [
  headType: string | null | undefined,
  headId: string | null | undefined,
  lines: readonly {
    srcDocType: string | null;
    srcDocId: string | null;
    srcItemId: string | null;
  }[],
];

/**
 * The challan lines behind a bill's challan sources: those its lines name, and every line of a
 * challan named without its line. The header's challan is followed only when no line names one:
 * the lines say what is billed.
 */
export async function readChallanLineIds(
  client: Pick<Prisma.TransactionClient, '$queryRaw'>,
  ...[headType, headId, lines]: ChallanSource
): Promise<string[]> {
  const ofChallan = lines.filter((l) => l.srcDocType === DELIVERY_CHALLAN);
  const lineIds = ofChallan.map((l) => l.srcItemId).filter((id): id is string => !!id);
  const docIds = ofChallan.filter((l) => !l.srcItemId).map((l) => l.srcDocId);
  if (ofChallan.length === 0 && headType === DELIVERY_CHALLAN) {
    docIds.push(headId ?? null);
  }
  const whole = [...new Set(docIds.filter((id): id is string => !!id))];
  if (whole.length > 0) {
    // An old link may hold the challan LINE's id where the challan's belongs.
    const rows = await client.$queryRaw<{ sdi_id: string }[]>`
      SELECT sdi_id FROM sales.sale_dc_item
       WHERE (sdi_dc_id = ANY(${whole}::uuid[]) OR sdi_id = ANY(${whole}::uuid[]))
         AND sdi_is_deleted = false`;
    lineIds.push(...rows.map((r) => r.sdi_id));
  }
  return lineIds;
}

/** The orders behind the bill's delivery challans, read from the challans (owner 22-12). */
export async function readChallanOrderIds(
  client: Pick<Prisma.TransactionClient, '$queryRaw'>,
  ...source: ChallanSource
): Promise<Set<string>> {
  const lineIds = await readChallanLineIds(client, ...source);
  if (lineIds.length === 0) {
    return new Set();
  }
  return new Set(
    (await dcSourceOrdersOfLines(client as Prisma.TransactionClient, lineIds)).orderIds,
  );
}

/** One order a bill's charges may be carried from, with the bill's lines that came from it. */
export interface CarryOrder {
  orderId: string;
  accYear: string;
  refno: string | null;
  /** The bill's own header order: every charge of it is offered, as ever. */
  isHeader: boolean;
  /** `qty`: what the bill takes of the order line itself; 0 through a challan, which took it already. */
  lines: { srcLineId: string; taxableAmt: number; qty: number }[];
}

/**
 * The orders whose charges /bills/validate offers a bill: its header's Sales Order, those its lines
 * were taken from directly (owner 23-12) and those its delivery challans came from (owner 22-12),
 * each ONCE with the bill's lines of THAT order only, so each order's share is worked out as if it
 * were billed alone. A challan line names its order itself, else its challan's header does (then it
 * is no line of the order and adds no share).
 */
export async function readCarryOrders(
  client: Pick<Prisma.TransactionClient, '$queryRaw'>,
  bill: {
    srcDocType: string | null;
    srcDocId: string | null;
    srcDocYear: string | null;
    items: readonly {
      srcDocType: string | null;
      srcDocId: string | null;
      srcItemId: string | null;
      taxableAmt: number;
      netQty?: number;
    }[];
  },
): Promise<CarryOrder[]> {
  const orders = new Map<string, CarryOrder>();
  if (bill.srcDocType === 'SALES_ORDER' && bill.srcDocId && bill.srcDocYear) {
    orders.set(bill.srcDocId, {
      orderId: bill.srcDocId,
      accYear: bill.srcDocYear,
      refno: null,
      isHeader: true,
      lines: [],
    });
  }
  const direct = bill.items.filter((i) => i.srcItemId && i.srcDocType !== DELIVERY_CHALLAN);
  const ofChallan = bill.items.filter((i) => i.srcItemId && i.srcDocType === DELIVERY_CHALLAN);
  /** The bill's source line -> its order, and the order's line it draws on. */
  const from = new Map<string, OrderOfLine>();
  if (direct.length > 0) {
    const rows = await client.$queryRaw<OrderOfLine[]>`
      SELECT i.soi_id AS src_line_id, i.soi_id, o.so_id, o.so_acc_year, o.so_order_refno
        FROM sales.sale_order_item i
        JOIN sales.sale_order o ON o.so_id = i.soi_order_id AND o.so_acc_year = i.soi_acc_year
       WHERE i.soi_id = ANY(${[...new Set(direct.map((i) => i.srcItemId!))]}::uuid[])
       ORDER BY o.so_id`;
    rows.forEach((r) => from.set(r.src_line_id, r));
  }
  if (ofChallan.length > 0) {
    const rows = await client.$queryRaw<OrderOfLine[]>`
      SELECT d.sdi_id AS src_line_id, o.so_id, o.so_acc_year, o.so_order_refno,
             CASE WHEN d.sdi_src_doc_type = 'SALES_ORDER' THEN d.sdi_src_item_id END AS soi_id
        FROM sales.sale_dc_item d
        JOIN sales.sale_dc c ON c.sdc_id = d.sdi_dc_id AND c.sdc_acc_year = d.sdi_acc_year
        JOIN sales.sale_order o
          ON o.so_id = COALESCE(CASE WHEN d.sdi_src_doc_type = 'SALES_ORDER' THEN d.sdi_src_doc_id END,
                                CASE WHEN c.sdc_src_doc_type = 'SALES_ORDER' THEN c.sdc_src_doc_id END)
       WHERE d.sdi_id = ANY(${[...new Set(ofChallan.map((i) => i.srcItemId!))]}::uuid[])
       ORDER BY o.so_id`;
    rows.forEach((r) => from.set(r.src_line_id, r));
  }
  for (const r of from.values()) {
    if (!orders.has(r.so_id)) {
      orders.set(r.so_id, {
        orderId: r.so_id,
        accYear: r.so_acc_year.trim(),
        refno: r.so_order_refno,
        isHeader: false,
        lines: [],
      });
    }
  }
  for (const i of [...direct, ...ofChallan]) {
    const r = from.get(i.srcItemId!);
    if (r?.soi_id) {
      orders.get(r.so_id)!.lines.push({
        srcLineId: r.soi_id,
        taxableAmt: i.taxableAmt,
        qty: i.srcDocType === DELIVERY_CHALLAN ? 0 : (i.netQty ?? 0),
      });
    }
  }
  return [...orders.values()];
}

/** The order one source line of a bill came from. */
interface OrderOfLine {
  src_line_id: string;
  /** The order's line; null = a challan line that names none. */
  soi_id: string | null;
  so_id: string;
  so_acc_year: string;
  so_order_refno: string | null;
}

/** A bill line's source, as far as the order-line rates need it. */
export interface LineSource {
  srcDocType: string | null;
  /** The order line or challan line. */
  srcItemId: string | null;
}

export const orderRateKey = (l: LineSource): string | null =>
  l.srcItemId && (l.srcDocType === 'SALES_ORDER' || l.srcDocType === DELIVERY_CHALLAN)
    ? `${l.srcDocType}|${l.srcItemId}`
    : null;

/**
 * Owner 23-12 (as 3.0's loadSalesOrder): the freight and loading ₹ a unit SAVED ON THE ORDER
 * LINE each bill line comes from, by orderRateKey. A line taken from the order names its order
 * line; a challan line is followed to the order line it was made from (sdi_src_item_id). A
 * challan line that names no order line, and a link by the document alone, are not here: such a
 * line is worked out by the mode. Only a live line of an order of the BILL'S COMPANY (review
 * 23-12): another company's order line, and a deleted one, give no rate (worked out by the mode).
 * `held`: the lines the bill was POSTED with, at its amend. Such a source stays an order line
 * though the order has deleted it since, or the bill's kept rates would give way to the mode's.
 */
export async function readOrderLineRates(
  client: Pick<Prisma.TransactionClient, '$queryRaw'>,
  companyId: string,
  lines: readonly LineSource[],
  held: readonly LineSource[] = [],
): Promise<Map<string, OrderLineRate>> {
  const idsOf = (type: string, of = lines) => [
    ...new Set(of.filter((l) => l.srcDocType === type && l.srcItemId).map((l) => l.srcItemId!)),
  ];
  const direct = idsOf('SALES_ORDER');
  const ofChallan = idsOf(DELIVERY_CHALLAN);
  type Row = {
    src_id: string;
    soi_item_id: string;
    soi_item_unit_id: string | null;
    iuc_to_base_factor: Prisma.Decimal | null;
    soi_freight_qty: Prisma.Decimal | null;
    soi_load_qty: Prisma.Decimal | null;
  };
  const [orderRows, challanRows] = await Promise.all([
    direct.length === 0
      ? Promise.resolve<Row[]>([])
      : client.$queryRaw<Row[]>`
          SELECT i.soi_id AS src_id, i.soi_item_id, i.soi_item_unit_id, u.iuc_to_base_factor,
                 i.soi_freight_qty, i.soi_load_qty
            FROM sales.sale_order_item i
            JOIN sales.sale_order o ON o.so_id = i.soi_order_id AND o.so_acc_year = i.soi_acc_year
            LEFT JOIN inventory.item_unit_conversion u ON u.iuc_id = i.soi_item_unit_id
           WHERE i.soi_id = ANY(${direct}::uuid[])
             AND ((o.so_company_id = ${companyId}::uuid AND i.soi_is_deleted = false)
                  OR i.soi_id = ANY(${idsOf('SALES_ORDER', held)}::uuid[]))`,
    ofChallan.length === 0
      ? Promise.resolve<Row[]>([])
      : client.$queryRaw<Row[]>`
          SELECT d.sdi_id AS src_id, i.soi_item_id, i.soi_item_unit_id, u.iuc_to_base_factor,
                 i.soi_freight_qty, i.soi_load_qty
            FROM sales.sale_dc_item d
            JOIN sales.sale_order_item i ON i.soi_id = d.sdi_src_item_id
            JOIN sales.sale_order o ON o.so_id = i.soi_order_id AND o.so_acc_year = i.soi_acc_year
            LEFT JOIN inventory.item_unit_conversion u ON u.iuc_id = i.soi_item_unit_id
           WHERE d.sdi_id = ANY(${ofChallan}::uuid[]) AND d.sdi_src_doc_type = 'SALES_ORDER'
             AND ((o.so_company_id = ${companyId}::uuid AND i.soi_is_deleted = false)
                  OR d.sdi_id = ANY(${idsOf(DELIVERY_CHALLAN, held)}::uuid[]))`,
  ]);
  const out = new Map<string, OrderLineRate>();
  const put = (type: string, rows: Row[]) =>
    rows.forEach((r) =>
      out.set(`${type}|${r.src_id}`, {
        itemId: r.soi_item_id,
        unitId: r.soi_item_unit_id,
        toBaseFactor: decOrNull(r.iuc_to_base_factor),
        freight: dec(r.soi_freight_qty),
        load: dec(r.soi_load_qty),
      }),
    );
  put('SALES_ORDER', orderRows);
  put(DELIVERY_CHALLAN, challanRows);
  return out;
}

/** Every order behind a stored bill: those it names and those of its challans. */
export function sourceOrderIds(bill: StoredBill): Set<string> {
  return new Set([
    ...orderIdsOf(bill.srcDocType, bill.srcDocId, bill.lines),
    ...bill.challanOrderIds,
  ]);
}

/** What a POSTED bill has taken of its orders' charges; any other bill has taken nothing. */
export function ownCarried(bill: StoredBill | null): Map<string, Dec> {
  const own = new Map<string, Dec>();
  if (bill?.status !== 'POSTED') {
    return own;
  }
  for (const c of bill.charges) {
    if (c.srcCdId) {
      own.set(c.srcCdId, (own.get(c.srcCdId) ?? D(0)).plus(c.amount.abs()));
    }
  }
  return own;
}

/** A2-10: FIXED (or no method) = typed; any other method = worked out. */
export function isTypedMethod(method: string | null | undefined): boolean {
  const m = (method ?? '').trim().toUpperCase();
  return m === '' || m === 'FIXED';
}

/** chg_id → its role, for request charge rows (the master's role wins, as stored rows). */
export async function readChargeRoles(
  client: Pick<Prisma.TransactionClient, '$queryRaw'>,
  chgIds: string[],
): Promise<Map<string, string | null>> {
  const ids = [...new Set(chgIds.filter(Boolean))];
  if (ids.length === 0) {
    return new Map();
  }
  const rows = await client.$queryRaw<{ chg_id: string; chg_role: string | null }[]>`
    SELECT chg_id, chg_role FROM public.charge_master WHERE chg_id = ANY(${ids}::uuid[])`;
  return new Map(rows.map((r) => [r.chg_id, r.chg_role]));
}

export interface CarrySourceFact {
  docType: string;
  docId: string;
  role: AutoRole | null;
  live: boolean;
}

/** The order charge rows a bill's carried rows name (S4 rule 4). */
export async function readCarrySources(
  client: Pick<Prisma.TransactionClient, '$queryRaw'>,
  srcIds: string[],
): Promise<Map<string, CarrySourceFact>> {
  const ids = [...new Set(srcIds.filter(Boolean))];
  if (ids.length === 0) {
    return new Map();
  }
  const rows = await client.$queryRaw<
    {
      cd_id: string;
      cd_doc_type: string;
      cd_doc_id: string;
      chg_role: string | null;
      cd_role: string | null;
      live: boolean;
    }[]
  >`
    SELECT c.cd_id, c.cd_doc_type, c.cd_doc_id, m.chg_role, c.cd_role,
           (c.cd_is_deleted = false AND c.cd_is_active = true) AS live
      FROM public.txn_charge_detail c
      LEFT JOIN public.charge_master m ON m.chg_id = c.cd_chg_id
     WHERE c.cd_id = ANY(${ids}::uuid[])`;
  return new Map(
    rows.map((r) => [
      r.cd_id,
      {
        docType: r.cd_doc_type,
        docId: r.cd_doc_id,
        role: roleOf(r.chg_role, r.cd_role),
        live: r.live,
      },
    ]),
  );
}
