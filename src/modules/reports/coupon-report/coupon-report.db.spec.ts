import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import { HttpException } from '@nestjs/common';
import { Prisma, PrismaClient } from '@prisma/client';
import type { RequestContextService } from '../../../common/request-context/request-context.service';
import type { PrismaService } from '../../../database/prisma/prisma.service';
import { CouponReportService } from './coupon-report.service';
import type { DetailPayload, SummaryPayload, SummaryRow } from './types/coupon-report.types';

/**
 * The report's SQL on the real tables: a ZT company with two branches is written in ONE transaction, read by the real
 * service, and rolled back. Nothing stays. Run by hand:
 *   COUPON_REPORT_DB=1 npx jest coupon-report.db
 */
const describeDb = process.env.COUPON_REPORT_DB === '1' ? describe : describe.skip;

class RollBack extends Error {}

interface Line {
  sales: number;
  cost: number;
  /** The offer a free line belongs to. */
  freeOf?: string;
  qty?: number;
  /** The cost price on the line: without GST, with GST. */
  costPreTax?: number;
  costPrice?: number;
  service?: boolean;
  /** sbi_net_qty as the client sent it; left out = `qty`. */
  netQty?: number;
  /** sbi_to_base_factor; left out = 0, as many real rows have it. */
  factor?: number;
  /** Another unit than the common one. */
  unit?: string;
  /** The delivery challan line it was billed from. */
  challanLine?: string;
  /** Filled by `bill`. */
  id?: string;
}

interface Back {
  of: Line;
  sales: number;
  cost: number;
  qty?: number;
  freeQty?: number;
  factor?: number;
  /** A claim line whose goods were destroyed at the shop. */
  destroyed?: boolean;
}

interface Coupon {
  lcbId: string;
  schemeId: string;
}

interface Bill {
  id: string;
  year: string;
  date: string;
  branchId: string;
  custId: string | null;
  lines: Line[];
}

const YEAR = '2026-2027';
const yearOf = (d: string): string => {
  const y = Number(d.slice(0, 4)) - (d.slice(5) < '04-01' ? 1 : 0);
  return `${y}-${y + 1}`;
};

describeDb('Coupon Report on the database (rolled back)', () => {
  const prisma = new PrismaClient();
  let tx: Prisma.TransactionClient;
  let undo: () => void = () => undefined;
  let done: Promise<unknown>;

  const co = randomUUID();
  const otherCo = randomUUID();
  const A = randomUUID();
  const B = randomUUID();
  const Y = randomUUID();
  const [walkIn, cust1, cust2, cust3, custY] = Array.from({ length: 5 }, () => randomUUID());
  const [hq, clerkB, noRight, onlyView] = Array.from({ length: 4 }, () => randomUUID());
  let item: { item: string; unit: string; godown: string; level: number };
  let pongal: Coupon,
    next: Coupon,
    free: Coupon,
    quick1: Coupon,
    quick2: Coupon,
    unused: Coupon,
    noStock: Coupon,
    hiddenBirthday: Coupon,
    shopBirthday: Coupon;
  let serial = 1000;

  // ─── writing the ZT data ──────────────────────────────────────────────────

  async function copyRow(table: string, change: Record<string, unknown>): Promise<void> {
    await tx.$executeRawUnsafe(
      `INSERT INTO ${table} SELECT (jsonb_populate_record(NULL::${table}, to_jsonb(x) || $1::jsonb)).* FROM (SELECT * FROM ${table} LIMIT 1) x`,
      JSON.stringify(change),
    );
  }

  async function coupon(p: {
    comp?: string;
    code: string;
    season?: string;
    printing?: number;
    giveBy?: string;
    benefit?: string;
    /** False = NexERP made it itself. */
    byShop?: boolean;
  }): Promise<Coupon> {
    const lcbId = randomUUID();
    const schemeId = randomUUID();
    const comp = p.comp ?? co;
    await tx.$executeRaw`
      INSERT INTO sales.loyalty_coupon_batch (lcb_id, lcb_comp_id, lcb_code, lcb_name, lcb_source, lcb_value_type,
             lcb_face_value, lcb_season, lcb_printing_cost, lcb_give_by, lcb_give_need_cust,
             lcb_is_transferable)
      VALUES (${lcbId}::uuid, ${comp}::uuid, ${p.code}, ${'ZT ' + p.code}, 'CAMPAIGN', 'SCHEME', 0,
              ${p.season ?? null}, ${p.printing ?? 0}, ${p.giveBy ?? 'HAND'}, ${(p.giveBy ?? 'HAND') !== 'HAND'},
              ${p.byShop ?? true})`;
    await scheme(schemeId, comp, lcbId, p.code, p.benefit ?? 'DISC_AMT');
    return { lcbId, schemeId };
  }

  async function scheme(
    id: string,
    comp: string,
    lcbId: string | null,
    code: string,
    benefit: string,
  ): Promise<void> {
    await tx.$executeRaw`
      INSERT INTO sales.promotion_scheme (prm_id, prm_comp_id, prm_code, prm_name, prm_start_date, prm_end_date,
             prm_benefit, prm_apply_on, prm_coupon_batch_id)
      VALUES (${id}::uuid, ${comp}::uuid, ${'ZTS' + code}, ${'ZT ' + code}, '2026-04-01'::date, '2027-12-31'::date,
              ${benefit}, 'BILL_AMOUNT', ${lcbId}::uuid)`;
  }

  async function number(
    c: Coupon,
    p: { made: string; given?: string; branch?: string; status?: string; comp?: string },
  ): Promise<string> {
    const id = randomUUID();
    serial += 1;
    await tx.$executeRaw`
      INSERT INTO sales.loyalty_coupon (lcp_id, lcp_comp_id, lcp_branch_id, lcp_acc_year, lcp_lcb_id, lcp_code,
             lcp_face_value, lcp_status, lcp_given_on, lcp_created_on)
      VALUES (${id}::uuid, ${p.comp ?? co}::uuid, ${p.branch ?? null}::uuid, ${yearOf(p.made.slice(0, 10))},
              ${c.lcbId}::uuid, ${'ZT' + serial}, 0, ${p.status ?? (p.given ? 'ISSUED' : 'MADE')},
              ${p.given ?? null}::date, ${p.made + '+05:30'}::timestamptz)`;
    return id;
  }

  async function bill(
    date: string,
    branchId: string,
    custId: string | null,
    lines: Line[],
    p: { status?: string; comp?: string } = {},
  ): Promise<Bill> {
    const id = randomUUID();
    const year = yearOf(date);
    const comp = p.comp ?? co;
    serial += 1;
    await tx.$executeRaw`
      INSERT INTO sales.sale_bill (sb_id, sb_company_id, sb_branch_id, sb_acc_year, sb_device_type, sb_device_id,
             sb_price_level, sb_bill_date, sb_bill_datetime, sb_cust_id, sb_cust_name, sb_user_id, sb_created_by,
             sb_status, sb_bill_refno)
      VALUES (${id}::uuid, ${comp}::uuid, ${branchId}::uuid, ${year}, 'DESKTOP', 'ZT', ${item.level}, ${date}::date,
              ${date + 'T10:00:00+05:30'}::timestamptz, ${custId}::uuid, 'ZT CUSTOMER', ${hq}::uuid, 'ZT',
              ${p.status ?? 'POSTED'}, ${'ZT' + serial})`;
    for (const [i, l] of lines.entries()) {
      l.id = randomUUID();
      await tx.$executeRaw`
        INSERT INTO sales.sale_bill_item (sbi_id, sbi_bill_id, sbi_company_id, sbi_branch_id, sbi_acc_year, sbi_line_no,
               sbi_item_id, sbi_item_unit_id, sbi_price_level, sbi_godown_id, sbi_created_by, sbi_taxable_amt,
               sbi_cogs_amt, sbi_is_free, sbi_scheme_id, sbi_net_qty, sbi_cost_pre_tax, sbi_cost_price, sbi_tax_perc,
               sbi_is_service, sbi_bill_qty, sbi_to_base_factor, sbi_src_doc_type, sbi_src_item_id, sbi_src_doc_year)
        VALUES (${l.id}::uuid, ${id}::uuid, ${comp}::uuid, ${branchId}::uuid, ${year}, ${i + 1}, ${item.item}::uuid,
                ${l.unit ?? item.unit}::uuid, ${item.level}, ${item.godown}::uuid, 'ZT', ${l.sales}::numeric, ${l.cost}::numeric,
                ${!!l.freeOf}, ${l.freeOf ?? null}::uuid, ${l.netQty ?? l.qty ?? 1}::numeric, ${l.costPreTax ?? null}::numeric,
                ${l.costPrice ?? null}::numeric, 18, ${!!l.service}, ${l.qty ?? 1}::numeric,
                ${l.factor ?? 0}::numeric, ${l.challanLine ? 'DELIVERY_CHALLAN' : null}, ${l.challanLine ?? null}::uuid,
                ${l.challanLine ? YEAR : null})`;
    }
    return { id, year, date, branchId, custId, lines };
  }

  async function use(c: Coupon, lcpId: string, b: Bill, amount: number, comp = co) {
    const id = randomUUID();
    await txnRow(id, c, lcpId, b, amount, b.date, null, comp);
    return id;
  }

  async function takeBack(
    useId: string,
    c: Coupon,
    lcpId: string,
    b: Bill,
    amt: number,
    on: string,
  ) {
    await txnRow(randomUUID(), c, lcpId, b, -amt, on, useId, co);
  }

  async function txnRow(
    id: string,
    c: Coupon,
    lcpId: string,
    b: Bill,
    amount: number,
    on: string,
    takesBack: string | null,
    comp: string,
  ): Promise<void> {
    await tx.$executeRaw`
      INSERT INTO sales.loyalty_coupon_txn (lct_id, lct_comp_id, lct_branch_id, lct_acc_year, lct_lcp_id, lct_lcb_id,
             lct_txn_type, lct_row_no, lct_amount, lct_txn_date, lct_src_module, lct_src_doc_type, lct_src_doc_id,
             lct_src_acc_year, lct_reversal_of_id, lct_reversal_of_acc_year)
      VALUES (${id}::uuid, ${comp}::uuid, ${b.branchId}::uuid, ${yearOf(on)}, ${lcpId}::uuid, ${c.lcbId}::uuid,
              'DISCOUNT', ${takesBack ? 2 : 1}, ${amount}::numeric, ${on}::date, 'SALES', 'SALE_BILL', ${b.id}::uuid,
              ${b.year}, ${takesBack}::uuid, ${takesBack ? b.year : null})`;
  }

  async function giveBack(b: Bill, on: string, lines: Back[], status = 'POSTED'): Promise<void> {
    const id = randomUUID();
    const year = yearOf(on);
    serial += 1;
    await tx.$executeRaw`
      INSERT INTO sales.sale_return (sr_id, sr_company_id, sr_branch_id, sr_acc_year, sr_counter_id, sr_return_slno,
             sr_return_refno, sr_return_date, sr_cust_id, sr_cust_name, sr_user_id, sr_created_by, sr_status,
             sr_is_against_bill, sr_bill_id, sr_bill_acc_year, sr_return_kind)
      VALUES (${id}::uuid, ${co}::uuid, ${b.branchId}::uuid, ${year}, ${randomUUID()}::uuid, ${serial},
              ${'ZT' + serial}, ${on}::date, ${b.custId}::uuid, 'ZT', ${hq}::uuid, 'ZT', ${status}, true,
              ${b.id}::uuid, ${b.year}, ${lines.some((l) => l.destroyed) ? 'CLAIM' : 'RETURN'})`;
    for (const [i, l] of lines.entries()) {
      await tx.$executeRaw`
        INSERT INTO sales.sale_return_item (sri_return_id, sri_company_id, sri_branch_id, sri_acc_year, sri_line_no,
               sri_item_id, sri_item_unit_id, sri_godown_id, sri_price_level, sri_created_by, sri_bill_item_id,
               sri_bill_acc_year, sri_taxable_amt, sri_cogs_amt, sri_is_free, sri_scheme_id,
               sri_return_qty, sri_free_qty, sri_to_base_factor, sri_claim_goods)
        VALUES (${id}::uuid, ${co}::uuid, ${b.branchId}::uuid, ${year}, ${i + 1}, ${item.item}::uuid,
                ${item.unit}::uuid, ${item.godown}::uuid, ${item.level}, 'ZT', ${l.of.id}::uuid, ${b.year},
                ${l.sales}::numeric, ${l.cost}::numeric, ${!!l.of.freeOf}, ${l.of.freeOf ?? null}::uuid,
                ${l.qty ?? 1}::numeric, ${l.freeQty ?? 0}::numeric, ${l.factor ?? 1}::numeric,
                ${l.destroyed ? 'DESTROYED' : null})`;
    }
  }

  /** A posted challan line; the unit cost is what its post wrote. */
  async function challanLine(p: {
    qty: number;
    factor: number;
    unitCost: number;
    unit?: string;
  }): Promise<string> {
    const dc = randomUUID();
    const id = randomUUID();
    serial += 1;
    await copyRow('sales.sale_dc', {
      sdc_id: dc,
      sdc_company_id: co,
      sdc_branch_id: A,
      sdc_acc_year: YEAR,
      sdc_dc_slno: serial,
      sdc_dc_refno: `ZT${serial}`,
      sdc_client_uuid: null,
      sdc_status: 'POSTED',
      sdc_is_deleted: false,
    });
    await tx.$executeRaw`
      INSERT INTO sales.sale_dc_item (sdi_id, sdi_dc_id, sdi_company_id, sdi_branch_id, sdi_acc_year, sdi_line_no,
             sdi_item_id, sdi_item_unit_id, sdi_godown_id, sdi_created_by, sdi_dc_qty, sdi_to_base_factor,
             sdi_cost_price)
      VALUES (${id}::uuid, ${dc}::uuid, ${co}::uuid, ${A}::uuid, ${YEAR}, 1, ${item.item}::uuid,
              ${p.unit ?? item.unit}::uuid, ${item.godown}::uuid, 'ZT', ${p.qty}::numeric, ${p.factor}::numeric, ${p.unitCost}::numeric)`;
    return id;
  }

  async function message(lcpId: string, status: string, made: string, delivered: string | null) {
    await tx.$executeRaw`
      INSERT INTO public.wa_message_log (wml_acc_year, wml_company_id, wml_kind, wml_trigger, wml_status,
             wml_created_by, wml_party_id, wml_src_doc_type, wml_src_doc_id, wml_error_code, wml_cost_rate,
             wml_cost_gst_pct, wml_created_on, wml_delivered_on)
      VALUES (${yearOf(made.slice(0, 10))}, ${co}::uuid, 'COUPON', 'MANUAL', ${status}, 'ZT', ${cust1}::uuid,
              'COUPON', ${lcpId}::uuid, ${status === 'FAILED' ? 'ZT' : null}, 0.8631, 18,
              ${made + '+05:30'}::timestamptz, ${delivered && delivered + '+05:30'}::timestamptz)`;
  }

  async function writeAll(): Promise<void> {
    await tx.$executeRaw`SET LOCAL lock_timeout = '3s'`;
    for (const [id, name] of [
      [co, 'ZT-CPNREP CO'],
      [otherCo, 'ZT-CPNREP OTHER'],
    ]) {
      await copyRow('public.companys', {
        comp_id: id,
        comp_name: `${name} ${id}`,
        comp_code: id.slice(0, 8),
        comp_gstin_no: null,
      });
    }
    for (const [id, comp, name] of [
      [A, co, 'ZT A'],
      [B, co, 'ZT B'],
      [Y, otherCo, 'ZT Y'],
    ]) {
      await copyRow('public.branch_master', {
        br_id: id,
        br_comp_id: comp,
        br_name: name,
        br_code: id.slice(0, 8),
        br_is_default: false,
        br_is_deleted: false,
      });
    }
    for (const id of [walkIn, cust1, cust2, cust3, custY]) {
      await copyRow('accounts.acc_ledger_master', {
        led_id: id,
        led_name: `ZT ${id}`,
        led_tally_guid: null,
        led_tally_master_id: null,
        led_tally_name: null,
      });
      await copyRow('sales.customers', { cus_id: id, cus_name: 'ZT CUSTOMER' });
    }
    for (const [id, branch] of [
      [hq, null],
      [clerkB, B],
      [noRight, null],
      [onlyView, null],
    ]) {
      await copyRow('public.user_master', {
        usr_id: id,
        usr_login_name: `ZT-${id?.slice(0, 13)}`,
        usr_company_id: co,
        usr_branch_id: branch,
      });
    }
    for (const id of [hq, clerkB, onlyView]) {
      await tx.$executeRaw`
        INSERT INTO public.user_menus (um_user_id, um_menu_id, um_can_view, um_can_export, um_created_by)
        VALUES (${id}::uuid, 331, true, ${id === hq}, ${id}::uuid)`;
    }
    await tx.$executeRaw`
      INSERT INTO public.app_setting_value (asv_setting_key, asv_scope, asv_company_id, asv_value, asv_created_by)
      VALUES ('sales.default_customer_id', 'COMPANY', ${co}::uuid, ${walkIn}, 'ZT')`;
    [item] = await tx.$queryRaw<(typeof item)[]>`
      SELECT sbi_item_id AS item, sbi_item_unit_id AS unit, sbi_godown_id AS godown, sbi_price_level AS level
        FROM sales.sale_bill_item WHERE sbi_acc_year = ${YEAR} LIMIT 1`;

    pongal = await coupon({ code: 'PONGAL', season: 'ZT PONGAL 2027', printing: 1000 });
    next = await coupon({ code: 'NEXT' });
    free = await coupon({
      code: 'FREE',
      season: 'ZT PONGAL 2027',
      printing: 400,
      benefit: 'FREE_ITEM',
    });
    quick1 = await coupon({ code: 'QK1', giveBy: 'QUICK', byShop: false });
    quick2 = await coupon({ code: 'QK2', giveBy: 'QUICK', byShop: false });
    unused = await coupon({ code: 'UNUSED', printing: 250 });
    const otherOffer = randomUUID();
    await scheme(otherOffer, co, null, 'OTHER', 'FREE_ITEM');

    // Pongal: 5 numbers made on 5 Jan, 4 of them given in January, one of those blocked later.
    const jan = '2027-01-05T00:30:00'; // still 4 January in UTC
    const p1 = await number(pongal, { made: jan, given: '2027-01-06', branch: A });
    const p2 = await number(pongal, { made: jan, given: '2027-01-06', branch: B });
    const p3 = await number(pongal, { made: jan, given: '2027-01-31', branch: A });
    await number(pongal, { made: jan, given: '2027-01-07', status: 'BLOCKED' });
    await number(pongal, { made: jan });
    // Free item: first number in December, a second lot in January.
    const f1 = await number(free, { made: '2026-12-10T10:00:00', given: '2026-12-11' });
    const f2 = await number(free, { made: '2027-01-08T10:00:00', given: '2027-01-08' });
    const f3 = await number(free, { made: '2027-01-08T10:00:00', given: '2027-01-08' });
    const f4 = await number(free, { made: '2027-01-08T10:00:00', given: '2027-01-08' });
    const n: string[] = [];
    for (let i = 0; i < 3; i += 1) {
      n.push(await number(next, { made: '2026-12-20T10:00:00', given: '2026-12-20' }));
    }
    const q1 = await number(quick1, {
      made: '2027-01-10T10:00:00',
      given: '2027-01-10',
      branch: A,
    });
    const q2 = await number(quick2, {
      made: '2027-01-10T10:00:00',
      given: '2027-01-10',
      branch: B,
    });
    await number(unused, { made: '2027-01-10T10:00:00' });

    // one bill, one coupon, first bill of the customer
    await use(
      pongal,
      p1,
      await bill('2027-01-12', A, cust1, [
        { sales: 1500, cost: 1200 },
        { sales: 650, cost: 440 },
      ]),
      100,
    );
    // two coupons on one bill, values that do not divide evenly; the customer came before
    const two = await bill('2027-01-13', B, cust1, [{ sales: 1000.01, cost: 700.01 }]);
    await use(pongal, p2, two, 100);
    await use(next, n[0], two, 50);
    // a free item of the coupon beside a free line of another offer, walk-in
    const gift = await bill('2027-01-14', A, walkIn, [
      { sales: 500, cost: 300 },
      { sales: 0, cost: 40, freeOf: free.schemeId },
      { sales: 0, cost: 15, freeOf: otherOffer },
    ]);
    await use(free, f1, gift, 50);
    // part returned, in the next accounting year; a draft and a cancelled return count for nothing
    const part = await bill('2027-01-15', A, cust2, [{ sales: 400, cost: 250 }]);
    await use(next, n[1], part, 50);
    await giveBack(part, '2027-04-02', [{ of: part.lines[0], sales: 100, cost: 60 }]);
    await giveBack(part, '2027-01-16', [{ of: part.lines[0], sales: 9, cost: 9 }], 'DRAFT');
    await giveBack(part, '2027-01-16', [{ of: part.lines[0], sales: 9, cost: 9 }], 'CANCELLED');
    // all returned, the free item too
    const whole = await bill('2027-01-16', B, cust2, [
      { sales: 200, cost: 120 },
      { sales: 0, cost: 40, freeOf: free.schemeId },
    ]);
    await use(free, f2, whole, 50);
    await giveBack(whole, '2027-01-17', [
      { of: whole.lines[0], sales: 200, cost: 120 },
      { of: whole.lines[1], sales: 0, cost: 40 },
    ]);
    // cancelled bill: status and row taken back
    const cancelled = await bill('2027-01-18', A, cust1, [{ sales: 999, cost: 1 }], {
      status: 'CANCELLED',
    });
    const undone = await use(pongal, p3, cancelled, 100);
    await takeBack(undone, pongal, p3, cancelled, 100, '2027-01-18');
    // two hidden batches, one row; the customer's earlier bill is two accounting years old
    await bill('2024-06-01', A, cust3, [{ sales: 10, cost: 5 }]);
    await use(quick1, q1, await bill('2027-01-20', A, cust3, [{ sales: 300, cost: 200 }]), 60);
    await use(quick2, q2, await bill('2027-01-20', B, custY, [{ sales: 80, cost: 90 }]), 60);

    // February: two numbers of one free coupon on one bill
    const pair = await bill('2027-02-03', A, cust1, [
      { sales: 700, cost: 500 },
      { sales: 0, cost: 40.01, freeOf: free.schemeId },
    ]);
    await use(free, f3, pair, 50);
    await use(free, f4, pair, 50);
    // March: taken back in the next accounting year; the bill row says POSTED, so only the reversal can hide it
    const late = await bill('2027-03-31', A, cust1, [{ sales: 5000, cost: 1 }]);
    const lateUse = await use(next, n[2], late, 50);
    await takeBack(lateUse, next, n[2], late, 50, '2027-04-01');

    // August: items sold without stock cost
    noStock = await coupon({ code: 'NOSTOCK', benefit: 'FREE_ITEM' });
    const sold = async (day: string, lines: Line[]): Promise<Bill> => {
      const id = await number(noStock, {
        made: '2027-08-01T10:00:00',
        given: '2027-08-01',
      });
      const b = await bill(day, A, cust1, lines);
      await use(noStock, id, b, 50);
      return b;
    };
    await sold('2027-08-02', [
      { sales: 1922.04, cost: 0, qty: 10, costPreTax: 177.97, costPrice: 210 },
    ]);
    // only the price with 18 % GST is known; the stock cost of the other line stays
    await sold('2027-08-03', [
      { sales: 300, cost: 0, qty: 2, costPreTax: 0, costPrice: 118 },
      { sales: 90, cost: 60, costPreTax: 999 },
    ]);
    await sold('2027-08-04', [{ sales: 50, cost: 0 }]);
    await sold('2027-08-05', [{ sales: 70, cost: 0, costPreTax: 30, service: true }]);
    // the coupon's own free item, and 1 of 4 given back
    const some = await sold('2027-08-06', [
      { sales: 400, cost: 0, qty: 4, costPreTax: 50 },
      { sales: 0, cost: 0, qty: 1, costPreTax: 20, freeOf: noStock.schemeId },
    ]);
    await giveBack(some, '2027-08-07', [{ of: some.lines[0], sales: 100, cost: 0, qty: 1 }]);

    // September: returns in another unit, after a purchase, destroyed; the client's net quantity; challans
    const [ten] = await tx.$queryRaw<{ id: string }[]>`
      SELECT iuc_id AS id FROM inventory.item_unit_conversion WHERE iuc_to_base_factor = 10 LIMIT 1`;
    const box = { sales: 900, cost: 0, qty: 1, factor: 12, costPreTax: 600 };
    const boxBill = await sold('2027-09-01', [{ ...box }]);
    await giveBack(boxBill, '2027-09-01', [
      { of: boxBill.lines[0], sales: 450, cost: 0, qty: 6, factor: 1 },
    ]);
    // no factor on the bill line, its unit is 10 pieces: 5 pieces are half of it
    const oldBox = await sold('2027-09-02', [{ ...box, factor: 0, unit: ten.id }]);
    await giveBack(oldBox, '2027-09-02', [
      { of: oldBox.lines[0], sales: 450, cost: 0, qty: 5, factor: 1 },
    ]);
    // bought afterwards: the return has the stock cost of today
    const later = await sold('2027-09-03', [
      { ...box, factor: 1, qty: 3, costPreTax: 0, costPrice: 70 },
    ]);
    for (let i = 0; i < 3; i += 1) {
      await giveBack(later, '2027-09-04', [
        {
          of: later.lines[0],
          sales: 300,
          cost: 99,
          qty: i === 2 ? 0 : 1,
          freeQty: i === 2 ? 1 : 0,
        },
      ]);
    }
    // neither stock cost nor cost price
    const unknown = await sold('2027-09-04', [{ sales: 50, cost: 0 }]);
    await giveBack(unknown, '2027-09-04', [{ of: unknown.lines[0], sales: 50, cost: 33 }]);
    // destroyed goods bring no cost back
    const broken = await sold('2027-09-05', [
      { sales: 100, cost: 0, costPreTax: 60 },
      { sales: 100, cost: 40 },
    ]);
    await giveBack(
      broken,
      '2027-09-05',
      broken.lines.map((of) => ({ of, sales: 100, cost: 0, destroyed: true })),
    );
    await sold('2027-09-06', [{ sales: 200, cost: 0, qty: 2, netQty: 0, costPreTax: 70 }]);
    // 6 pieces of a challan of 2 boxes of 12 at 480 a box; 3 come back. The cost price is not used.
    const sent = await challanLine({ qty: 2, factor: 12, unitCost: 480 });
    const fromChallan = await sold('2027-09-07', [
      { sales: 300, cost: 0, qty: 6, factor: 1, costPreTax: 999, challanLine: sent },
    ]);
    await giveBack(fromChallan, '2027-09-07', [
      { of: fromChallan.lines[0], sales: 150, cost: 77, qty: 3 },
    ]);
    // the challan itself went out without stock cost
    const sentFree = await challanLine({ qty: 1, factor: 1, unitCost: 0 });
    await sold('2027-09-08', [{ sales: 90, cost: 0, costPreTax: 50, challanLine: sentFree }]);

    // the tester's three: 3 pieces of a box of 10 back, a box of 10 out of 20 pieces back, a gift back (sri_free_qty)
    const tenBox = await sold('2027-09-09', [
      { sales: 815.25, cost: 0, qty: 1, factor: 10, costPreTax: 500 },
    ]);
    await giveBack(tenBox, '2027-09-09', [{ of: tenBox.lines[0], sales: 244.58, cost: 0, qty: 3 }]);
    const pieces = await sold('2027-09-10', [{ sales: 2000, cost: 0, qty: 20, costPreTax: 50 }]);
    await giveBack(pieces, '2027-09-10', [
      { of: pieces.lines[0], sales: 1000, cost: 0, qty: 1, factor: 10 },
    ]);
    const gifted = await sold('2027-09-11', [
      { sales: 800, cost: 160, qty: 4 },
      { sales: 0, cost: 0, qty: 1, costPreTax: 12, freeOf: noStock.schemeId },
    ]);
    await giveBack(gifted, '2027-09-11', [
      { of: gifted.lines[0], sales: 800, cost: 160, qty: 4 },
      { of: gifted.lines[1], sales: 0, cost: 0, qty: 0, freeQty: 1 },
    ]);

    // no factor on the challan line: its cost is of one piece (40), not of its box of 10
    const oldSent = await challanLine({ qty: 2, factor: 0, unit: ten.id, unitCost: 40 });
    await sold('2027-09-12', [
      { sales: 900, cost: 0, qty: 1, factor: 10, unit: ten.id, challanLine: oldSent },
    ]);
    await sold('2027-09-13', [
      { sales: 900, cost: 0, qty: 1, factor: 0, unit: ten.id, challanLine: oldSent },
    ]);

    // October: a birthday coupon of NexERP, and one the shop made and gives on birthdays
    hiddenBirthday = await coupon({ code: 'HBD', giveBy: 'BIRTHDAY', byShop: false });
    shopBirthday = await coupon({ code: 'SHOPBD', giveBy: 'BIRTHDAY' });
    for (const c of [hiddenBirthday, shopBirthday]) {
      await number(c, { made: '2027-10-01T10:00:00', given: '2027-10-01' });
    }

    // another company, same days
    const theirs = await coupon({ comp: otherCo, code: 'THEIRS', season: 'ZT THEIRS' });
    const t1 = await number(theirs, {
      made: '2027-01-05T10:00:00',
      given: '2027-01-05',
      comp: otherCo,
    });
    const tb = await bill('2027-01-12', Y, custY, [{ sales: 7777, cost: 1 }], { comp: otherCo });
    await use(theirs, t1, tb, 77, otherCo);

    await message(p1, 'DELIVERED', '2027-01-06T10:00:00', '2027-01-06T10:01:00');
    await message(p2, 'READ', '2027-01-06T10:00:00', '2027-01-06T10:01:00');
    await message(p3, 'SENT', '2027-01-06T10:00:00', null);
    await message(p3, 'FAILED', '2027-01-06T10:00:00', null);
    await message(p3, 'DELIVERED', '2027-01-31T23:00:00', '2027-02-01T00:10:00');
  }

  // ─── asking the report ────────────────────────────────────────────────────

  interface Who {
    userId?: string;
    type?: string;
    branch?: string | null;
    comp?: string | null;
  }

  function report(who: Who = {}): CouponReportService {
    const db = {
      $queryRaw: tx.$queryRaw.bind(tx),
      $transaction: (work: (t: Prisma.TransactionClient) => Promise<unknown>) => work(tx),
    };
    const ctx = {
      getUserId: () => who.userId ?? hq,
      getUserType: () => who.type ?? 'ADMIN',
      getBranchId: () => who.branch ?? null,
      getCompanyId: () => (who.comp === undefined ? co : who.comp),
    };
    return new CouponReportService(
      db as unknown as PrismaService,
      ctx as unknown as RequestContextService,
    );
  }

  const JAN = { from: '2027-01-01', to: '2027-01-31' };
  const rowOf = (s: SummaryPayload, c: Coupon): SummaryRow | undefined =>
    s.rows.find((r) => r.rowKey === c.lcbId);
  const add = (rows: object[], key: string): string =>
    rows
      .reduce<Prisma.Decimal>(
        (t, r) => t.plus((r as Record<string, string | number>)[key]),
        new Prisma.Decimal(0),
      )
      .toFixed(2);

  /** Rows = tiles; and for every row: gain panel = branches = customers = bills = the row itself. */
  async function assertAgrees(
    q: { from: string; to: string; branchId?: string; season?: string },
    who: Who = {},
  ): Promise<{ s: SummaryPayload; d: Map<string, DetailPayload> }> {
    const s = await report(who).summary(q);
    for (const key of ['sales', 'discount', 'cost', 'gifts', 'printMessage', 'gain'] as const) {
      expect(add(s.rows, key)).toBe(s.total[key]);
    }
    for (const key of ['made', 'given', 'used'] as const) {
      expect(Number(add(s.rows, key))).toBe(s.total[key]);
    }
    expect(s.total).toMatchObject(s.tiles);
    const d = new Map<string, DetailPayload>();
    for (const row of s.rows) {
      const one = await report(who).detail({ ...q, rowKey: row.rowKey });
      d.set(row.rowKey, one);
      const { sales, discount, cost, gifts, printMessage, gain } = row;
      expect(one.gain).toMatchObject({ sales, discount, cost, gifts, printMessage, gain });
      if (one.branches.length > 0) {
        for (const key of ['sales', 'discount', 'cost', 'gifts', 'printMessage', 'gain'] as const) {
          expect(add(one.branches, key)).toBe(row[key]);
        }
      } else expect(printMessage).toBe('0.00');
      expect(Number(add(one.branches, 'used'))).toBe(row.used);
      for (const key of ['sales', 'discount', 'cost', 'gifts'] as const) {
        expect(add(one.bills, key)).toBe(row[key]);
      }
      expect(add(one.bills, 'profit')).toBe(new Prisma.Decimal(gain).plus(printMessage).toFixed(2));
      expect(add(one.customers, 'sales')).toBe(sales);
      expect(Number(add(one.customers, 'bills'))).toBe(one.gain.bills);
      expect(one.billCount).toBe(one.gain.bills);
    }
    return { s, d };
  }

  const refusal = async (work: Promise<unknown>): Promise<[number, string]> => {
    const e = await work.then(
      () => null,
      (x: unknown) => x,
    );
    if (!(e instanceof HttpException)) throw new Error(`not refused: ${String(e)}`);
    const body = e.getResponse() as { errors: Array<{ code: string }> };
    return [e.getStatus(), body.errors[0].code];
  };

  beforeAll(async () => {
    await new Promise<void>((ready, fail) => {
      done = prisma
        .$transaction(
          async (t) => {
            tx = t;
            await writeAll();
            const asked = new Promise<void>((r) => (undo = r));
            ready();
            await asked;
            throw new RollBack();
          },
          { timeout: 60_000, maxWait: 10_000 },
        )
        .catch((e: unknown) => {
          if (!(e instanceof RollBack)) fail(e);
        });
    });
  }, 60_000);

  afterAll(async () => {
    undo();
    await done;
    const [left] = await prisma.$queryRaw<{ n: number }[]>`
      SELECT count(*)::int AS n FROM public.companys WHERE comp_id IN (${co}::uuid, ${otherCo}::uuid)`;
    await prisma.$disconnect();
    expect(left.n).toBe(0);
  });

  it('January: every coupon, each figure', async () => {
    const { s, d } = await assertAgrees(JAN);
    expect(s.rows).toHaveLength(5);

    // 2150 + its part of 1000.01 (100 of 150); 1000 printing + 2 messages of 0.8631 + 18 %
    expect(rowOf(s, pongal)).toEqual({
      rowKey: pongal.lcbId,
      name: 'ZT PONGAL',
      season: 'ZT PONGAL 2027',
      made: 5,
      given: 4,
      used: 2,
      usedPerc: 50,
      sales: '2816.67',
      discount: '200.00',
      cost: '2106.67',
      gifts: '0.00',
      printMessage: '1002.04',
      gain: '-292.04',
    });
    // the other part of the shared bill + a bill of 400 with 100 returned; given in December
    expect(rowOf(s, next)).toMatchObject({
      made: 0,
      given: 0,
      used: 2,
      usedPerc: null,
      sales: '633.34',
      discount: '100.00',
      cost: '423.34',
      printMessage: '0.00',
      gain: '210.00',
    });
    // discount 0; the other offer's free line stays in the cost; the returned bill is 0; printing was in December
    expect(rowOf(s, free)).toMatchObject({
      made: 3,
      given: 3,
      used: 2,
      sales: '500.00',
      discount: '0.00',
      cost: '315.00',
      gifts: '40.00',
      printMessage: '0.00',
      gain: '145.00',
    });
    // two hidden batches in one row
    expect(s.rows.find((r) => r.rowKey === 'QUICK')).toMatchObject({
      name: 'Quick Coupon',
      season: null,
      made: 2,
      used: 2,
      sales: '380.00',
      cost: '290.00',
      gain: '90.00',
    });
    // nobody used it: one line carries the printing cost
    expect(d.get(unused.lcbId)?.branches).toEqual([
      expect.objectContaining({
        branchId: null,
        name: 'Not used yet',
        printMessage: '250.00',
        gain: '-250.00',
      }),
    ]);
    expect(s.tiles).toEqual({
      given: 9,
      used: 8,
      usedPerc: 88.9,
      sales: '4330.01',
      discount: '420.00',
      gifts: '40.00',
      gain: '-97.04',
    });
  });

  it('two coupons on one bill are the bill again, whatever the filter', async () => {
    const parts: string[] = [];
    for (const [c, season] of [
      [pongal, 'ZT PONGAL 2027'],
      [next, undefined],
    ] as const) {
      const d = await report().detail({ ...JAN, season, rowKey: c.lcbId });
      parts.push(d.bills.find((b) => b.date === '2027-01-13')?.sales ?? '');
    }
    expect(parts.sort()).toEqual(['333.34', '666.67']);
  });

  it('first bill, came before (any year), no name', async () => {
    const kinds = async (rowKey: string) =>
      (await report().detail({ ...JAN, rowKey })).customers.map((c) => [c.kind, c.bills]);
    expect(await kinds(pongal.lcbId)).toEqual([
      ['FIRST', 1],
      ['BEFORE', 1],
    ]);
    expect(await kinds(free.lcbId)).toEqual([
      ['FIRST', 0],
      ['BEFORE', 1],
      ['NO_NAME', 1],
    ]);
    // custY's other bill is in another company: here it is the first
    expect(await kinds('QUICK')).toEqual([
      ['FIRST', 1],
      ['BEFORE', 1],
    ]);
  });

  it('two numbers of one coupon on one bill: one bill, used twice', async () => {
    const { d } = await assertAgrees({ from: '2027-02-01', to: '2027-02-28' });
    const one = d.get(free.lcbId);
    expect(one?.billCount).toBe(1);
    expect(one?.branches[0].used).toBe(2);
    expect(one?.bills[0]).toMatchObject({ sales: '700.00', cost: '500.00', gifts: '40.01' });
    expect(one?.bills[0].couponNo).toMatch(/^ZT\d+, ZT\d+$/);
    // the message written on 31 January and delivered on 1 February
    expect(d.get(pongal.lcbId)?.gain.printMessage).toBe('1.02');
  });

  it('printing cost only in the period of the first number', async () => {
    const dec = await assertAgrees({ from: '2026-12-01', to: '2026-12-31' });
    expect(rowOf(dec.s, free)?.printMessage).toBe('400.00');
    const both = await assertAgrees({ from: '2026-12-01', to: '2027-01-31' });
    expect(rowOf(both.s, free)?.printMessage).toBe('400.00');
    // made on 5 January at 00:30, Indian time
    const day4 = await assertAgrees({ from: '2027-01-04', to: '2027-01-04' });
    expect(rowOf(day4.s, pongal)).toBeUndefined();
  });

  it('a use taken back in the next accounting year is gone', async () => {
    const { s } = await assertAgrees({ from: '2027-03-01', to: '2027-04-30' });
    expect(s.rows).toEqual([]);
    expect(s.tiles).toMatchObject({ used: 0, usedPerc: null, gain: '0.00' });
  });

  it('a branch shows its own line of the whole company, and the branches add up', async () => {
    const all = await assertAgrees(JAN);
    const a = await assertAgrees({ ...JAN, branchId: A });
    const b = await assertAgrees({ ...JAN, branchId: B });
    for (const row of all.s.rows.filter((r) => r.used > 0)) {
      for (const [branchId, part] of [
        [A, a],
        [B, b],
      ] as const) {
        const line = all.d.get(row.rowKey)?.branches.find((x) => x.branchId === branchId);
        const own = part.s.rows.find((r) => r.rowKey === row.rowKey);
        expect(own?.gain ?? '0.00').toBe(line?.gain ?? '0.00');
        expect(own?.printMessage ?? '0.00').toBe(line?.printMessage ?? '0.00');
      }
    }
    // made and given by the number's own branch: the two without a branch are in neither
    expect([rowOf(a.s, pongal)?.made, rowOf(b.s, pongal)?.made]).toEqual([2, 1]);
  });

  it('season', async () => {
    const { s } = await assertAgrees({ ...JAN, season: 'ZT PONGAL 2027' });
    expect(s.rows.map((r) => r.rowKey).sort()).toEqual([pongal.lcbId, free.lcbId].sort());
    expect((await report().filters()).seasons).toEqual(['ZT PONGAL 2027']);
  });

  it('a user of one branch sees that branch only', async () => {
    const clerk: Who = { userId: clerkB, type: 'USER' };
    const mine = await assertAgrees(JAN, clerk);
    expect(mine.s).toEqual((await assertAgrees({ ...JAN, branchId: B })).s);
    expect([...mine.d.values()].flatMap((d) => d.bills).every((b) => b.branchId === B)).toBe(true);
    expect((await report(clerk).filters()).branches).toEqual([{ branchId: B, name: 'ZT B' }]);
    expect(await refusal(report(clerk).summary({ ...JAN, branchId: A }))).toEqual([
      403,
      'AUTH_BRANCH_NOT_ALLOWED',
    ]);
    // the counter's branch goes before the user's
    const atA = await report({ ...clerk, branch: A }).summary(JAN);
    expect(atA).toEqual((await assertAgrees({ ...JAN, branchId: A })).s);
  });

  it('another company sees nothing of this one', async () => {
    const theirs: Who = { comp: otherCo };
    const { s } = await assertAgrees(JAN, theirs);
    expect(s.rows.map((r) => r.name)).toEqual(['ZT THEIRS']);
    expect(await refusal(report(theirs).detail({ ...JAN, rowKey: pongal.lcbId }))).toEqual([
      404,
      'COUPON_NOT_FOUND',
    ]);
    expect(await refusal(report(theirs).summary({ ...JAN, branchId: A }))).toEqual([
      403,
      'AUTH_BRANCH_NOT_ALLOWED',
    ]);
  });

  it('rights and dates', async () => {
    const view = [403, 'CPNREP_RIGHT_VIEW'];
    const none = report({ userId: noRight });
    expect(await refusal(none.summary(JAN))).toEqual(view);
    expect(await refusal(none.detail({ ...JAN, rowKey: 'QUICK' }))).toEqual(view);
    expect(await refusal(none.filters())).toEqual(view);
    const allBills = { ...JAN, rowKey: 'QUICK', allBills: true };
    expect(await refusal(report({ userId: onlyView }).detail(allBills))).toEqual([
      403,
      'CPNREP_RIGHT_EXPORT',
    ]);
    expect((await report().detail(allBills)).bills).toHaveLength(2);
    for (const [from, to] of [
      ['2027-01-31', '2027-01-01'],
      ['2027-02-30', '2027-03-01'],
    ]) {
      expect(await refusal(report().summary({ from, to }))).toEqual([400, 'CPNREP_DATES']);
    }
  });

  it('sold without stock cost: the cost price on the bill line counts, and the bill says so', async () => {
    const { d } = await assertAgrees({ from: '2027-08-01', to: '2027-08-31' });
    const one = d.get(noStock.lcbId);
    const seen = one?.bills.map((b) => [b.date.slice(8), b.cost, b.gifts, b.profit, b.costFrom]);
    expect(seen).toEqual([
      ['06', '150.00', '20.00', '130.00', 'PRICE'],
      ['05', '0.00', '0.00', '70.00', null],
      ['04', '0.00', '0.00', '50.00', 'NONE'],
      ['03', '260.00', '0.00', '130.00', 'PRICE'],
      ['02', '1779.70', '0.00', '142.34', 'PRICE'],
    ]);
    expect(one?.gain).toMatchObject({ costPriceBills: 3, noCostBills: 1 });
  });

  it('a line without stock cost: units, returns, destroyed goods, quantity and challan', async () => {
    const { d } = await assertAgrees({ from: '2027-09-01', to: '2027-09-30' });
    const seen = d
      .get(noStock.lcbId)
      ?.bills.map((b) => [b.date.slice(8), b.sales, b.cost, b.gifts, b.profit, b.costFrom])
      .reverse();
    expect(seen).toEqual([
      ['01', '450.00', '300.00', '0.00', '150.00', 'PRICE'],
      ['02', '450.00', '300.00', '0.00', '150.00', 'PRICE'],
      ['03', '0.00', '0.00', '0.00', '0.00', 'PRICE'],
      ['04', '0.00', '0.00', '0.00', '0.00', 'NONE'],
      ['05', '0.00', '100.00', '0.00', '-100.00', 'PRICE'],
      ['06', '200.00', '140.00', '0.00', '60.00', 'PRICE'],
      ['07', '150.00', '120.00', '0.00', '30.00', null],
      ['08', '90.00', '50.00', '0.00', '40.00', 'PRICE'],
      ['09', '570.67', '350.00', '0.00', '220.67', 'PRICE'],
      ['10', '1000.00', '500.00', '0.00', '500.00', 'PRICE'],
      ['11', '0.00', '0.00', '0.00', '0.00', 'PRICE'],
      ['12', '900.00', '400.00', '0.00', '500.00', null],
      ['13', '900.00', '400.00', '0.00', '500.00', null],
    ]);
  });

  it('a birthday coupon the shop made has its own row', async () => {
    const { s } = await assertAgrees({ from: '2027-10-01', to: '2027-10-31' });
    expect(s.rows.map((r) => [r.rowKey, r.name, r.given]).sort()).toEqual(
      [
        ['BIRTHDAY', 'Birthday Coupon', 1],
        [shopBirthday.lcbId, 'ZT SHOPBD', 1],
      ].sort(),
    );
    const period = { from: '2027-10-01', to: '2027-10-31' };
    expect(await refusal(report().detail({ ...period, rowKey: hiddenBirthday.lcbId }))).toEqual([
      404,
      'COUPON_NOT_FOUND',
    ]);
  });
});
