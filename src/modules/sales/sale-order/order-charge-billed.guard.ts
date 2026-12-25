import { Prisma } from '@prisma/client';
import { throwSalesConflict } from 'src/common/utils/module-service.utils';
import { AUTO_ROLES } from '../bill/bill-auto-charges';
import { chargeRoleText } from '../posting/charge-carry.service';
import type { SalesCodedErrorDetail } from '../posting/sales.errors';
import { SaleOrderErrorCode } from './types/sale-order-error-codes';

/**
 * Owner 23-12 (Sales Bill R3): a Sales Order's charge or discount may not be removed or lowered
 * below what its POSTED bills have already taken of it (cd_carried_amt). Freight, loading and
 * unloading are outside this rule since the same day (see the loop below). Without this the charge,
 * keyed again, would be billed (or the discount given) a second time. Raising it is free;
 * cancelling the bill hands its share back and frees the row. Every charge of the order counts:
 * a direct bill carries them all.
 *
 * cd_carried_amt is a magnitude, a deduction's too (the bill's post hands over Math.abs), so sizes
 * are compared and the direction (ADD / DEDUCT) on its own.
 *
 * Every writer of an order's charge rows goes through ChargeDetailService (the order's save, amend
 * and delete, and /charge-details), so that service calls this, before it writes anything.
 */

type Dec = Prisma.Decimal;
type Client = Pick<Prisma.TransactionClient, '$queryRaw'>;

/** What a save makes of one stored charge row; a key left out stays as stored. */
export interface OrderChargeChange {
  cdId?: string;
  cdChgId?: string | null;
  cdRole?: string | null;
  cdType?: string | null;
  cdMethod?: string | null;
  cdRate?: Prisma.Decimal.Value | null;
  cdAmount?: Prisma.Decimal.Value | null;
  cdIsActive?: boolean | null;
}

const ZERO = new Prisma.Decimal(0);
const BILLS_NAMED = 3;

interface Row {
  cd_id: string;
  cd_chg_id: string | null;
  cd_chg_name: string | null;
  chg_name: string | null;
  chg_role: string | null;
  cd_role: string | null;
  cd_type: string | null;
  cd_method: string | null;
  cd_rate: Dec | null;
  cd_amount: Dec | null;
  cd_carried_amt: Dec;
  cd_is_active: boolean;
}

/**
 * 409 SALE_ORDER_CHARGE_BILLED, one error a charge. `after`: the rows the save sends (a taken row
 * not among them is being removed); `only`: the single row a /charge-details call touches.
 *
 * The order's row is locked first, as a bill takes it before it takes any charge
 * (lockSourceOrders), so what has been taken is final when it is read. A caller that already
 * holds it (the order's own save) waits for nothing.
 */
export async function assertOrderChargesNotBilled(
  tx: Client,
  orderId: string,
  after: readonly OrderChargeChange[],
  only?: string,
): Promise<void> {
  await tx.$queryRaw`
    SELECT so_id FROM sales.sale_order WHERE so_id = ${orderId}::uuid ORDER BY so_id FOR UPDATE`;
  const taken = await tx.$queryRaw<Row[]>`
    SELECT c.cd_id, c.cd_chg_id, c.cd_chg_name, m.chg_name, m.chg_role, c.cd_role, c.cd_type,
           c.cd_method, c.cd_rate, c.cd_amount, c.cd_carried_amt, c.cd_is_active
      FROM public.txn_charge_detail c
      LEFT JOIN public.charge_master m ON m.chg_id = c.cd_chg_id
     WHERE c.cd_doc_type = 'ORDER' AND c.cd_doc_id = ${orderId}::uuid
       AND c.cd_is_deleted = false AND c.cd_carried_amt > 0
       AND (${only ?? null}::uuid IS NULL OR c.cd_id = ${only ?? null}::uuid)
     ORDER BY c.cd_slno, c.cd_id`;
  const byId = new Map(after.filter((c) => c.cdId).map((c) => [c.cdId!, c]));
  const refused: Row[] = [];
  for (const row of taken) {
    // Owner 23-12 (as 3.0): a bill takes freight, loading and unloading from the order LINES'
    // rates, so the order's row of them cannot be billed twice and is free to change. (A bill
    // saved before that may still hold the row: its cancel and amend count it, nothing more.)
    if (AUTO_ROLES.some((r) => r === roleOf(row))) {
      continue;
    }
    const next = byId.get(row.cd_id);
    if (!next || !(await sameCharge(tx, row, next))) {
      refused.push(row);
      continue;
    }
    // At 2 places, as a bill takes it: a rate's amount is stored at 4.
    const left = amountAfter(row, next).toDecimalPlaces(2);
    const now = row.cd_is_active ? sizeOf(row.cd_amount) : ZERO;
    // One already below what was taken (saved before this rule) may stand or go up, not down.
    if (
      left.lt(row.cd_carried_amt) &&
      left.lt(now.toDecimalPlaces(2)) &&
      !(only === undefined && !left.isZero() && followsTheLines(row, next))
    ) {
      refused.push(row);
    }
  }
  if (refused.length === 0) {
    return;
  }
  const bills = await billsOf(
    tx,
    refused.map((r) => r.cd_id),
  );
  throwSalesConflict<SalesCodedErrorDetail>(
    'A charge of this order is already billed',
    refused.map((row) => {
      const params = {
        charge: labelOf(row),
        amount: sizeOf(row.cd_amount).toFixed(2),
        taken: row.cd_carried_amt.toFixed(2),
        bill: named(bills.get(row.cd_id) ?? []),
      };
      return {
        field: 'charges',
        message: `${params.charge} ${params.amount}: ${params.taken} of it is already billed on ${params.bill}`,
        code: SaleOrderErrorCode.CHARGE_BILLED,
        params,
      };
    }),
  );
}

const roleOf = (row: Row): string => chargeRoleText(row.chg_role, row.cd_role);

/** The charge by its own name. */
function labelOf(row: Row): string {
  return row.chg_name?.trim() || row.cd_chg_name?.trim() || 'Charge';
}

function sizeOf(amount: Prisma.Decimal.Value | null | undefined): Dec {
  return new Prisma.Decimal(amount ?? 0).abs();
}

/** Blank = ADD, the column's default. */
const isDeduct = (type: string | null): boolean => (type ?? '').trim().toUpperCase() === 'DEDUCT';

/** The size the save leaves on the row; 0 when it is switched off or its amount changes sign. */
function amountAfter(row: Row, next: OrderChargeChange): Dec {
  const active = next.cdIsActive === undefined ? row.cd_is_active : next.cdIsActive !== false;
  const amount =
    next.cdAmount === undefined ? row.cd_amount : new Prisma.Decimal(next.cdAmount ?? 0);
  const flipped = amount?.isNegative() !== row.cd_amount?.isNegative();
  return active && !flipped ? sizeOf(amount) : ZERO;
}

/**
 * Still the same charge, in the same direction: its role, or the charge itself when it has none
 * (a role is one charge a module, "no role" is many).
 */
async function sameCharge(tx: Client, row: Row, next: OrderChargeChange): Promise<boolean> {
  if (next.cdType !== undefined && isDeduct(next.cdType) !== isDeduct(row.cd_type)) {
    return false;
  }
  const own = next.cdRole === undefined ? row.cd_role : next.cdRole;
  const kept = !next.cdChgId || next.cdChgId === row.cd_chg_id;
  let master = row.chg_role;
  if (!kept) {
    const [other] = await tx.$queryRaw<{ chg_role: string | null }[]>`
      SELECT chg_role FROM public.charge_master WHERE chg_id = ${next.cdChgId}::uuid`;
    master = other?.chg_role ?? null;
  }
  const roles = [roleOf(row), chargeRoleText(master, own)].map((r) => (r === 'NONE' ? '' : r));
  return roles[0] === roles[1] && (kept || roles[0] !== '');
}

/**
 * A discount or charge keyed as a rate (10 %, Rs a qty / kg): the order screen works its amount
 * out again from the lines at every save. The same rate at a lower amount means the ORDER got
 * smaller, not that the charge was lowered, and nothing is left on it to bill twice: let through,
 * as before this rule. (An amount typed by hand has rate 0.)
 */
function followsTheLines(row: Row, next: OrderChargeChange): boolean {
  if (!row.cd_rate || row.cd_rate.isZero()) {
    return false;
  }
  const method = (v: string | null | undefined) => (v ?? '').trim().toUpperCase();
  return (
    !['', 'FIXED'].includes(method(row.cd_method)) &&
    (next.cdMethod === undefined || method(next.cdMethod) === method(row.cd_method)) &&
    (next.cdRate === undefined || row.cd_rate.eq(next.cdRate ?? 0))
  );
}

/** The POSTED bills that carry each order row, by number. */
async function billsOf(tx: Client, cdIds: string[]): Promise<Map<string, string[]>> {
  const rows = await tx.$queryRaw<{ cd_src_cd_id: string; refno: string }[]>`
    SELECT DISTINCT c.cd_src_cd_id, COALESCE(b.sb_bill_refno, b.sb_id::text) AS refno
      FROM public.txn_charge_detail c
      JOIN sales.sale_bill b ON b.sb_id = c.cd_doc_id AND b.sb_acc_year = c.cd_acc_year
     WHERE c.cd_doc_type = 'INVOICE' AND c.cd_src_cd_id = ANY(${cdIds}::uuid[])
       AND c.cd_is_deleted = false AND c.cd_amount <> 0
       AND b.sb_status = 'POSTED' AND b.sb_is_deleted = false
     ORDER BY refno`;
  const out = new Map<string, string[]>();
  for (const r of rows) {
    out.set(r.cd_src_cd_id, [...(out.get(r.cd_src_cd_id) ?? []), r.refno]);
  }
  return out;
}

function named(refnos: string[]): string {
  if (refnos.length === 0) {
    return 'a posted bill';
  }
  const more = refnos.length - BILLS_NAMED;
  return refnos.slice(0, BILLS_NAMED).join(', ') + (more > 0 ? ` and ${more} more` : '');
}
