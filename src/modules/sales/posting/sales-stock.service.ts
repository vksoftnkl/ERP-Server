import { Injectable } from '@nestjs/common';
import { ConflictException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../database/prisma/prisma.service';
import { RequestContextService } from '../../../common/request-context/request-context.service';
import { TxnStatusDocType } from 'src/common/txn-status-log/txn-status-log.helper';
import { StockPostingService } from '../../stocks/posting/stock-posting.service';
import { StockVoucherSource } from '../../stocks/posting/stock-voucher.source';
import {
  lockStockVoucherSlno,
  nextStockVoucherSlno,
} from '../../stocks/stock-voucher/stock-voucher-numbering.helper';
import { lockDocumentItems } from '../../stocks/stock-voucher/stock-voucher-posting.helper';
import type { StockVoucherTypeRules } from '../../stocks/stock-voucher/types/stock-voucher.types';
import { throwSalesRefused } from './sales.errors';
import { SALES_ERROR_CODES } from './types/posting.types';
import { round2 } from './sales-doc.utils';

/**
 * §3.1 — how a sales document moves stock.
 *
 * The stock engine (`stock-voucher-posting.helper.ts`) is the ONE
 * implementation of the seven phases, and it reads `stock.stock_voucher_item`.
 * So a sale does not grow an engine of its own: it writes a SHADOW stock
 * voucher — `svh_link_src_*` pointing back at the bill, one `svi` per line —
 * and posts it through `StockPostingService`, telling the engine to label the
 * ledger rows `SALES / SALE_BILL / bil00042` rather than `STOCK / ISSUE`.
 *
 * What comes back is what the accounting side needs and cannot compute
 * itself: the COST the engine relieved per line (moving average at the
 * moment of issue), which is the COGS pair under PERPETUAL.
 *
 * Cancel is a reversal through the same engine; the shadow keeps its rows.
 */
export type SalesStockDocType = 'SALE_BILL' | 'DELIVERY_CHALLAN' | 'SALE_RETURN' | 'DC_RETURN';
export type SalesStockTxnType = 'SALE' | 'DC_ISSUE' | 'SALE_RETURN' | 'DC_RETURN';

export interface SalesStockLine {
  /** The document's own line id — written back with the lot and the cost. */
  lineId: string;
  lineNo: number;
  itemId: string;
  /** `item_unit_conversion.iuc_id` the line was keyed in. */
  itemUnitId: string;
  godownId: string;
  lotId?: string | null;
  bucket?: string | null;
  qty: number;
  freeQty?: number;
  weightQty?: number | null;
  toBaseFactor?: number | null;
  batchNo?: string | null;
  batchDate?: string | null;
  expiryDate?: string | null;
  serialNo?: string | null;
  mrp?: number | null;
  /** What the document charged per unit (the ledger's `sml_doc_rate`). */
  rate?: number | null;
  /** A cost the line already carries (a return quotes the bill's). 0 = engine decides. */
  costRate?: number | null;
  taxPerc?: number | null;
  isService?: boolean;
}

export interface SalesStockDoc {
  docType: SalesStockDocType;
  docId: string;
  accYear: string;
  companyId: string;
  branchId: string;
  tenantId?: string | null;
  deviceId: string | null;
  sessionId?: string | null;
  docDate: string;
  docDatetime: Date;
  refno: string;
  /** Bumped on amend so the shadow's refno stays unique. */
  revision: number;
  partyId?: string | null;
  direction: 'OUT' | 'IN';
  txnType: SalesStockTxnType;
  remarks?: string | null;
  lines: SalesStockLine[];
}

export interface SalesStockResult {
  svhId: string | null;
  rowsPosted: number;
  /** `lineId → cost relieved / received` for the document's own `*_cogs_amt` (the line's TOTAL). */
  costByLine: Map<string, number>;
  /**
   * `lineId → the cost of ONE BASE unit` the engine booked the line at: its
   * ledger rows' `sml_cost_rate` weighted by base qty (+ free), 6 places. A
   * document's unit cost per its own unit is this × the line's to-base factor
   * (challan plan, 2026-11-16: `sdi_cost_price` held the line total).
   */
  rateByLine?: Map<string, Prisma.Decimal>;
  lotByLine: Map<string, string | null>;
  cogsTotal: number;
}

interface UnitRow {
  iuc_id: string;
  iuc_unit_id: string;
  iuc_base_unit_id: string;
  iuc_to_base_factor: Prisma.Decimal;
  /** The item's BASE conversion row — what `svi_base_uom_id` keys on. */
  base_iuc_id: string;
}

@Injectable()
export class SalesStockService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly stockPosting: StockPostingService,
    private readonly requestContext: RequestContextService,
  ) {}

  /** Move the goods. Returns the cost the engine settled on, per line. */
  async post(
    tx: Prisma.TransactionClient,
    doc: SalesStockDoc,
    actor: string,
    postedOn: Date,
  ): Promise<SalesStockResult> {
    // Filtered by the SAME rounding the line will be stored at, so a line that
    // survives here is a line the engine will find a movement on.
    const lines = doc.lines.filter(
      (l) =>
        !l.isService &&
        decQty(l.qty)
          .plus(decQty(l.freeQty ?? 0))
          .greaterThan(0),
    );
    if (lines.length === 0) {
      return {
        svhId: null,
        rowsPosted: 0,
        costByLine: new Map(),
        rateByLine: new Map(),
        lotByLine: new Map(),
        cogsTotal: 0,
      };
    }

    const units = await this.units(
      tx,
      lines.map((l) => l.itemUnitId),
    );
    const rules = this.rules(doc);
    const svhId = await this.writeShadow(tx, doc, lines, units, rules, actor, postedOn);

    try {
      const { rowsPosted } = await this.stockPosting.post(
        tx,
        new StockVoucherSource({
          svhId,
          accYear: doc.accYear,
          companyId: doc.companyId,
          branchId: doc.branchId,
          rules,
        }),
        {
          actor,
          postedOn,
          ledgerSource: {
            srcModule: 'SALES',
            srcDocType: doc.docType,
            srcRefno: doc.refno,
            partyId: doc.partyId ?? null,
          },
        },
      );

      // The assertion of §9: Σ stock rows must equal Σ line qty. The engine
      // skips a zero line, and we filtered those, so any gap means a line was
      // lost — refused loudly rather than reconciled.
      const [sum] = await tx.$queryRaw<{ qty: Prisma.Decimal | null; rows: bigint }[]>`
        SELECT SUM(sml_qty + sml_free_qty) AS qty, COUNT(*) AS rows
          FROM stock.stock_ledger
         WHERE sml_src_doc_id = ${svhId}::uuid AND sml_acc_year = ${doc.accYear}::bpchar
           AND sml_is_reversal = false AND sml_is_deleted = false`;
      // Both sides in Decimal, and EQUAL rather than within a tolerance: the
      // expected total is summed from the very values `writeShadow` stored, so
      // any difference is a lost line and not a rounding artefact.
      const expected = totalQtyOf(lines);
      const got = decQty(sum?.qty);
      if (!expected.equals(got)) {
        throw new Error(
          `${SALES_ERROR_CODES.STOCK_QTY_MISMATCH}: ${doc.docType} ${doc.refno} moved ${got.toString()} against ${expected.toString()} on its lines`,
        );
      }

      // The header's totals are the engine's now: `recomputeHeaderTotals`
      // re-sums them from the ledger rows it wrote, on post and on cancel.

      const costs = await tx.$queryRaw<
        {
          svi_line_no: number;
          svi_lot_id: string | null;
          cost: Prisma.Decimal | null;
          rate_x_qty: Prisma.Decimal | null;
          base_qty: Prisma.Decimal | null;
        }[]
      >`
        SELECT svi.svi_line_no, svi.svi_lot_id, SUM(sml.sml_cost_value) AS cost,
               SUM(sml.sml_cost_rate * (sml.sml_base_qty + sml.sml_free_base_qty)) AS rate_x_qty,
               SUM(sml.sml_base_qty + sml.sml_free_base_qty) AS base_qty
          FROM stock.stock_voucher_item svi
          LEFT JOIN stock.stock_ledger sml
                 ON sml.sml_src_doc_id = svi.svi_voucher_id
                AND sml.sml_acc_year   = svi.svi_acc_year
                AND sml.sml_line_no    = svi.svi_line_no
                AND sml.sml_split_no   = svi.svi_split_no
                AND sml.sml_is_reversal = false
                AND sml.sml_is_deleted = false
         WHERE svi.svi_voucher_id = ${svhId}::uuid AND svi.svi_acc_year = ${doc.accYear}::bpchar
         GROUP BY svi.svi_line_no, svi.svi_lot_id`;

      const byLineNo = new Map(lines.map((l) => [l.lineNo, l]));
      const costByLine = new Map<string, number>();
      const lotByLine = new Map<string, string | null>();
      // Σ rate × base qty and Σ base qty per line, across the line's lot rows.
      const weighted = new Map<string, { rq: Prisma.Decimal; q: Prisma.Decimal }>();
      let total = 0;
      for (const r of costs) {
        const line = byLineNo.get(r.svi_line_no);
        if (!line) {
          continue;
        }
        const cost = round2(Number(r.cost ?? 0));
        costByLine.set(line.lineId, cost);
        lotByLine.set(line.lineId, r.svi_lot_id);
        total += cost;
        const w = weighted.get(line.lineId) ?? { rq: new Prisma.Decimal(0), q: new Prisma.Decimal(0) };
        weighted.set(line.lineId, {
          rq: w.rq.plus(new Prisma.Decimal(r.rate_x_qty ?? 0)),
          q: w.q.plus(new Prisma.Decimal(r.base_qty ?? 0)),
        });
      }
      const rateByLine = new Map<string, Prisma.Decimal>();
      for (const [lineId, w] of weighted) {
        rateByLine.set(
          lineId,
          w.q.isZero()
            ? new Prisma.Decimal(0)
            : w.rq.dividedBy(w.q).toDecimalPlaces(6, Prisma.Decimal.ROUND_HALF_UP),
        );
      }
      return { svhId, rowsPosted, costByLine, rateByLine, lotByLine, cogsTotal: round2(total) };
    } catch (error) {
      // The engine's BLOCK verdict is a 409 in stock's vocabulary; a sales
      // client switches on SALES_STOCK_NEGATIVE.
      if (error instanceof ConflictException) {
        const body = error.getResponse() as { message?: string; errors?: { message: string }[] };
        const detail =
          body?.errors?.map((e) => e.message).join('; ') ||
          body?.message ||
          'stock would go negative';
        throwSalesRefused(detail, SALES_ERROR_CODES.STOCK_NEGATIVE, 'items');
      }
      throw error;
    }
  }

  /**
   * Every lock on goods a bill or a return needs, taken ONCE: after its header, coupons, orders
   * and challans, before any voucher serial. Lock order of all its verbs: stock number of the
   * device (post / amend only; every stock document draws it before its items), all items in one
   * sorted call, voucher serial.
   */
  async lockGoods(
    tx: Prisma.TransactionClient,
    doc: Pick<
      SalesStockDoc,
      'docType' | 'docId' | 'accYear' | 'companyId' | 'branchId' | 'deviceId' | 'direction' | 'txnType'
    >,
    goods: { itemIds: string[]; orderIds?: string[]; orderLineIds?: string[] },
    verb: 'post' | 'cancel',
  ): Promise<void> {
    // No registered device: post() refuses it by its code if stock really moves.
    const deviceId = verb === 'post' ? await this.registeredDevice(tx, doc.deviceId) : null;
    if (deviceId) {
      await lockStockVoucherSlno(tx, {
        companyId: doc.companyId,
        branchId: doc.branchId,
        accYear: doc.accYear,
        voucherType: this.rules(doc).voucherType,
        deviceId,
      });
    }
    await lockDocumentItems(tx, {
      companyId: doc.companyId,
      branchId: doc.branchId,
      docType: doc.docType,
      docId: doc.docId,
      accYear: doc.accYear,
      itemIds: goods.itemIds.filter(isUuid),
      orderIds: (goods.orderIds ?? []).filter(isUuid),
      orderLineIds: (goods.orderLineIds ?? []).filter(isUuid),
    });
  }

  /** Reverse the movement the shadow made. A shadow that never posted is a no-op. */
  async cancel(
    tx: Prisma.TransactionClient,
    doc: Pick<
      SalesStockDoc,
      'docType' | 'docId' | 'accYear' | 'companyId' | 'branchId' | 'direction' | 'txnType'
    >,
    actor: string,
    reason: string,
    cancelledOn: Date,
  ): Promise<number> {
    const shadows = await tx.$queryRaw<{ svh_id: string }[]>`
      SELECT svh_id
        FROM stock.stock_voucher
       WHERE svh_link_src_module   = 'SALES'
         AND svh_link_src_doc_type = ${doc.docType}
         AND svh_link_src_doc_id   = ${doc.docId}::uuid
         AND svh_acc_year          = ${doc.accYear}::bpchar
         AND svh_status            = 'POSTED'
         AND svh_is_deleted        = false`;
    let reversed = 0;
    for (const s of shadows) {
      reversed += await this.stockPosting.cancel(
        tx,
        new StockVoucherSource({
          svhId: s.svh_id,
          accYear: doc.accYear,
          companyId: doc.companyId,
          branchId: doc.branchId,
          rules: this.rules(doc),
        }),
        { actor, reason, cancelledOn },
      );
    }
    return reversed;
  }

  private rules(
    doc: Pick<SalesStockDoc, 'docType' | 'direction' | 'txnType'>,
  ): StockVoucherTypeRules {
    const inward = doc.direction === 'IN';
    return {
      voucherType: inward ? 'RECEIPT' : 'ISSUE',
      typeCode: doc.docType,
      displayName: DISPLAY_NAME[doc.docType],
      requiresToGodown: inward,
      requiresFromGodown: !inward,
      isInward: inward,
      ledgerTxnTypes: [doc.txnType],
      quantityMode: 'QTY',
      defaultRateSource: 'AVG_COST',
      allowsCount: false,
      allowsToBranch: false,
      postShape: 'SIMPLE',
      auditScreenName: DISPLAY_NAME[doc.docType],
      statusDocType: STATUS_DOC_TYPE[doc.docType],
    } as StockVoucherTypeRules;
  }

  /**
   * The device the shadow voucher is filed under.
   *
   * `svh_device_id` is `uuid NOT NULL` with a foreign key to
   * `fixed.device_master`; a sales document's device id is free text (a
   * fingerprint or a hostname). So the document's id is used when it IS a
   * registered device, the session's counter otherwise, and a document with
   * neither is refused with a code the screen can read — the 'SERVER' literal
   * this used to fall back to could never have satisfied the column.
   */
  private async shadowDevice(tx: Prisma.TransactionClient, doc: SalesStockDoc): Promise<string> {
    const hit = await this.registeredDevice(tx, doc.deviceId);
    if (hit) {
      return hit;
    }
    throwSalesRefused(
      `${DISPLAY_NAME[doc.docType]} ${doc.refno} cannot move stock: its device (${doc.deviceId ?? 'none'}) is not a registered device and the session has no counter`,
      SALES_ERROR_CODES.DEVICE_UNREGISTERED,
      'deviceId',
    );
  }

  /** The document's device, else the session's counter: the first that is registered. */
  async registeredDevice(
    tx: Prisma.TransactionClient,
    deviceId: string | null,
  ): Promise<string | null> {
    const candidates = [deviceId?.trim(), this.requestContext.getDeviceId()].filter(isUuid);
    if (candidates.length === 0) {
      return null;
    }
    const rows = await tx.$queryRaw<{ dev_id: string }[]>`
      SELECT dev_id FROM fixed.device_master
       WHERE dev_id = ANY(${candidates}::uuid[]) AND dev_is_deleted = false`;
    const live = new Set(rows.map((r) => r.dev_id));
    return candidates.find((c) => live.has(c)) ?? null;
  }

  private async units(
    tx: Prisma.TransactionClient,
    iucIds: string[],
  ): Promise<Map<string, UnitRow>> {
    const ids = [...new Set(iucIds)];
    // `svi_uom_id` / `svi_base_uom_id` (and the ledger's) are foreign keys to
    // item_unit_conversion, NOT to the unit master: the line's own conversion
    // row is the unit, the item's base row (factor 1) is the base unit.
    const rows = await tx.$queryRaw<UnitRow[]>`
      SELECT iuc.iuc_id, iuc.iuc_unit_id, iuc.iuc_base_unit_id, iuc.iuc_to_base_factor,
             COALESCE(base.iuc_id, iuc.iuc_id) AS base_iuc_id
        FROM inventory.item_unit_conversion iuc
        LEFT JOIN LATERAL (
          SELECT b.iuc_id FROM inventory.item_unit_conversion b
           WHERE b.iuc_item_id = iuc.iuc_item_id AND b.iuc_is_base_unit = true
             AND b.iuc_is_deleted = false
           ORDER BY b.iuc_unit_slno LIMIT 1
        ) base ON true
       WHERE iuc.iuc_id = ANY(${ids}::uuid[])`;
    const by = new Map(rows.map((r) => [r.iuc_id, r]));
    const missing = ids.filter((id) => !by.has(id));
    if (missing.length > 0) {
      throwSalesRefused(
        `Unit conversion not found for ${missing.length === 1 ? 'a line' : `${missing.length} lines`}: ${missing.join(', ')}`,
        SALES_ERROR_CODES.STOCK_QTY_MISMATCH,
        'items',
      );
    }
    return by;
  }

  private async writeShadow(
    tx: Prisma.TransactionClient,
    doc: SalesStockDoc,
    lines: SalesStockLine[],
    units: Map<string, UnitRow>,
    rules: StockVoucherTypeRules,
    actor: string,
    now: Date,
  ): Promise<string> {
    const deviceId = await this.shadowDevice(tx, doc);
    // §1.6 — the same allocator every stock screen uses: an advisory lock on
    // (company, branch, year, type, device) around MAX+1. Two concurrent bills
    // on one device used to collide on ux_svh_slno.
    const slno = await nextStockVoucherSlno(tx, {
      companyId: doc.companyId,
      branchId: doc.branchId,
      accYear: doc.accYear,
      voucherType: rules.voucherType,
      deviceId,
    });
    const refno = `${doc.docType}/${doc.refno}/r${doc.revision}`;
    const godowns = [...new Set(lines.map((l) => l.godownId))];
    const inward = doc.direction === 'IN';

    const [header] = await tx.$queryRaw<{ svh_id: string }[]>`
      INSERT INTO stock.stock_voucher (
        svh_company_id, svh_branch_id, svh_tenant_id, svh_acc_year, svh_device_id, svh_session_id,
        svh_voucher_type, svh_slno, svh_refno, svh_usr_refno, svh_doc_date, svh_doc_datetime,
        svh_from_godown_id, svh_to_godown_id, svh_party_ref,
        svh_link_src_module, svh_link_src_doc_type, svh_link_src_doc_id, svh_link_src_acc_year,
        svh_line_count, svh_total_qty, svh_status, svh_rate_source, svh_remarks, svh_created_on, svh_created_by
      ) VALUES (
        ${doc.companyId}::uuid, ${doc.branchId}::uuid, ${doc.tenantId ?? null}::uuid, ${doc.accYear}::bpchar,
        ${deviceId}::uuid, ${doc.sessionId ?? null}::uuid,
        ${rules.voucherType}, ${slno}::bigint, ${refno}, ${doc.refno},
        ${doc.docDate}::date, ${doc.docDatetime},
        ${inward ? null : godowns[0]}::uuid, ${inward ? godowns[0] : null}::uuid,
        ${doc.partyId ?? null},
        'SALES', ${doc.docType}, ${doc.docId}::uuid, ${doc.accYear}::bpchar,
        ${lines.length}::int, ${totalQtyOf(lines)}::numeric,
        'DRAFT', 'AVG_COST', ${doc.remarks ?? `${DISPLAY_NAME[doc.docType]} ${doc.refno}`},
        ${now}, ${actor === '00000000-0000-0000-0000-000000000000' ? null : actor}
      )
      RETURNING svh_id`;
    const svhId = header.svh_id;

    const values = lines.map((l) => {
      const u = units.get(l.itemUnitId)!;
      const factor =
        l.toBaseFactor && l.toBaseFactor > 0 ? l.toBaseFactor : Number(u.iuc_to_base_factor) || 1;
      const qty = decQty(l.qty);
      const free = decQty(l.freeQty ?? 0);
      return Prisma.sql`(
        ${svhId}::uuid, ${doc.companyId}::uuid, ${doc.branchId}::uuid, ${doc.tenantId ?? null}::uuid,
        ${doc.accYear}::bpchar, ${l.lineNo}::int, 1,
        ${l.itemId}::uuid, ${u.iuc_id}::uuid, ${u.base_iuc_id}::uuid, ${factor}::numeric,
        ${l.godownId}::uuid, ${l.lotId ?? null}::uuid, ${l.bucket ?? 'SALEABLE'},
        ${l.batchNo ?? null}, ${l.batchDate ?? null}::date, ${l.expiryDate ?? null}::date,
        ${l.mrp ?? null}::numeric, ${l.rate ?? null}::numeric, ${l.serialNo ?? null},
        ${qty}::numeric, ${decBase(qty.times(factor))}::numeric,
        ${free}::numeric, ${decBase(free.times(factor))}::numeric,
        ${l.weightQty ?? 0}::numeric,
        ${l.costRate ?? 0}::numeric, ${costRateWot(l)}::numeric, ${l.taxPerc ?? 0}::numeric,
        ${now}, ${actor === '00000000-0000-0000-0000-000000000000' ? null : actor}
      )`;
    });

    await tx.$executeRaw`
      INSERT INTO stock.stock_voucher_item (
        svi_voucher_id, svi_company_id, svi_branch_id, svi_tenant_id,
        svi_acc_year, svi_line_no, svi_split_no,
        svi_item_id, svi_uom_id, svi_base_uom_id, svi_to_base_factor,
        svi_godown_id, svi_lot_id, svi_bucket,
        svi_batch_no, svi_mfg_date, svi_expiry_date,
        svi_mrp, svi_sale_price, svi_serial_no,
        svi_qty, svi_base_qty, svi_free_qty, svi_free_base_qty,
        svi_weight_qty,
        svi_cost_rate, svi_cost_rate_wot, svi_tax_perc,
        svi_created_on, svi_created_by
      ) VALUES ${Prisma.join(values)}`;

    return svhId;
  }
}

/**
 * The line's cost WITHOUT tax (notes 77). A return quotes the cost the goods
 * left at, tax-inclusive; it used to be copied into svi_cost_rate_wot as well,
 * and the engine takes a nonzero stated wot as given — so every SALE_RETURN /
 * DC_RETURN received its stock at the INCLUSIVE rate on the without-tax side
 * and skewed the branch's average wot with it. Net of the line's own tax
 * rate, as the engine derives it when nothing is stated (20 at 5% → 19.047619).
 * No quoted cost → 0, and the engine prices the line from the average pair.
 */
export function costRateWot(line: Pick<SalesStockLine, 'costRate' | 'taxPerc'>): Prisma.Decimal {
  const cost = new Prisma.Decimal(line.costRate ?? 0);
  if (!cost.isFinite() || cost.lte(0)) {
    return new Prisma.Decimal(0);
  }
  const taxPerc = new Prisma.Decimal(line.taxPerc ?? 0);
  return cost
    .dividedBy(new Prisma.Decimal(1).plus(taxPerc.dividedBy(100)))
    .toDecimalPlaces(6, Prisma.Decimal.ROUND_HALF_UP);
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function isUuid(v: string | null | undefined): v is string {
  return !!v && UUID.test(v);
}

/**
 * The scale a shadow line's quantity is held at.
 *
 * `svi_qty` and `sml_qty` are `numeric(18,6)`; four places is what this module
 * has always stored and is kept so a re-post writes what it wrote before. What
 * matters is that ONE scale is applied in ONE place: the per-line values and
 * the header total below are rounded by the same function, so the total is Σ of
 * exactly the values that were stored and the reconciliation can demand
 * equality instead of a tolerance.
 */
const QTY_SCALE = 4;

/** A quantity as a Decimal at the line scale. Never through a float. */
function decQty(v: number | string | Prisma.Decimal | null | undefined): Prisma.Decimal {
  if (v === null || v === undefined || v === '') {
    return new Prisma.Decimal(0);
  }
  let d: Prisma.Decimal;
  try {
    d = v instanceof Prisma.Decimal ? v : new Prisma.Decimal(v);
  } catch {
    return new Prisma.Decimal(0);
  }
  return d.isFinite()
    ? d.toDecimalPlaces(QTY_SCALE, Prisma.Decimal.ROUND_HALF_UP)
    : new Prisma.Decimal(0);
}

/**
 * A BASE quantity (qty × to-base factor) at its columns' scale: `svi_base_qty` /
 * `sml_base_qty` are numeric(18,6), the scale the stock voucher save, the delivery
 * note and the engine's own "base = round(qty × factor, 6)" check use. Item master
 * review 11-20 Q1: a "part" unit below the base (1 PC = 1/12 BOX = 0.083333) lost
 * two places here — 1 PC moved 0.0833 BOX, so twelve single sales left 0.0004 BOX
 * behind instead of 0.000004. The line quantity keeps QTY_SCALE.
 */
const BASE_QTY_SCALE = 6;
function decBase(v: Prisma.Decimal): Prisma.Decimal {
  return v.isFinite()
    ? v.toDecimalPlaces(BASE_QTY_SCALE, Prisma.Decimal.ROUND_HALF_UP)
    : new Prisma.Decimal(0);
}

/**
 * What the document moves, summed in Decimal — rule 1 of §3a. Adding the lines
 * in float64 and rounding at the end is how a twenty-line document ends up a
 * paise-equivalent short of the ledger it just wrote.
 */
function totalQtyOf(lines: readonly SalesStockLine[]): Prisma.Decimal {
  return lines.reduce(
    (total, l) => total.plus(decQty(l.qty)).plus(decQty(l.freeQty ?? 0)),
    new Prisma.Decimal(0),
  );
}

const DISPLAY_NAME: Record<SalesStockDocType, string> = {
  SALE_BILL: 'Sale bill',
  DELIVERY_CHALLAN: 'Delivery challan',
  SALE_RETURN: 'Sale return',
  DC_RETURN: 'Delivery challan return',
};

const STATUS_DOC_TYPE: Record<SalesStockDocType, TxnStatusDocType> = {
  SALE_BILL: TxnStatusDocType.SALE_BILL,
  DELIVERY_CHALLAN: TxnStatusDocType.DELIVERY_CHALLAN,
  SALE_RETURN: TxnStatusDocType.SALE_RETURN,
  DC_RETURN: TxnStatusDocType.DC_RETURN,
};
