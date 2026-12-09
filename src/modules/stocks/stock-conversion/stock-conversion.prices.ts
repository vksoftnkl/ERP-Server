import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AuditLogService } from 'src/modules/audit-log/audit-log.service';
import { PriceMasterWriter } from 'src/modules/Inventory/item-price-log/price-master-writer.service';
import { PRICE_ORIGIN, type PriceWriteOrigin } from 'src/modules/Inventory/item-price-log/types/price-change-log.types';
import { PriceBucketGateway, type BucketPriceCandidate } from '../selling-price-bulk/price-bucket.gateway';
import { PurchasePriceStepGateway, type RowFigures } from '../selling-price-bulk/purchase-price-step.gateway';
import { insertOrYield, sourceWords, whenText } from '../selling-price-bulk/purchase-price-step.service';
import { SellingPriceBulkService } from '../selling-price-bulk/selling-price-bulk.service';
import { recomputeLevel } from '../selling-price-bulk/selling-price-math.helper';
import { resolveTargetScope } from '../selling-price-bulk/selling-price-scope.helper';
import { PRICE_LEVELS, type PriceLevel, type SellingPriceProblem } from '../selling-price-bulk/types/selling-price-bulk.types';
import { bucketKeyFor, readBucketTrackFlags } from '../stock-voucher/stock-voucher-posting.helper';
import { ScvErrorCode } from './stock-conversion.constants';
import { StockConversionGateway } from './stock-conversion.gateway';
import { D } from './stock-conversion.rules';
import { dmy, type Work } from './stock-conversion.worker';

/**
 * Kit phase 1 B1 — Q4 and N5 (plan decisions 25 / 26; the user 2026-11-28):
 *
 *  - apply: at a Make's post, a typed RET (level 2) and / or MRP of a made line becomes the item's
 *    price at THIS branch (BRANCH scope) from the post day, through
 *    SellingPriceBulkService.applyBucketPrice with origin STOCK_CONVERSION (menu 43). The line it
 *    writes copies every other figure of the item's current base-unit line (a branch override
 *    over an All branches line keeps the other levels), the COST included: a Make never writes a
 *    line cost (RP7). What it replaced goes into scvi_old_prices with the row's token.
 *  - undo: at the Make's cancel, each row it wrote goes back to those figures when it still
 *    matches its token (an UPDATE is put back, a CREATE soft-deleted); a row changed by hand since
 *    keeps its figures — the rule of a cancelled purchase (P2 Q7), its row tokens and figures read
 *    through PurchasePriceStepGateway.
 */

/** One price row a Make's post wrote (scvi_old_prices, a JSON array). */
export interface ScvOldPriceEntry {
  ipmId: string;
  action: 'UPDATE' | 'CREATE';
  /** The row's figures before the write (exact decimals as text); null for CREATE. */
  before: RowFigures | null;
  /** md5 of the row as written: an untouched row still matches it. */
  afterToken: string;
  itemName: string;
  unitName: string | null;
  newMrp: number | null;
  newPrice: number | null;
}

/**
 * V4 c — PUR_PRICE_KEPT_NEWER for a Make's line (P2's D16 note, purchase-price-step.service
 * keptNewerNote): {n} = the made line, {item} {unit}, and {when} (dd-MM-yyyy hh:mm AM) {who}
 * {source} when the winning line's change is logged. rule MAKE (kit phase 1 B2, catalogue
 * 2026-12-09.1) picks the Make's wording ("changed it at the same moment … this Make keeps its
 * typed price as history").
 */
export function keptNewerNote(
  lineNo: number,
  item: string,
  unit: string,
  changed: { at: Date; who: string | null; source: string } | null,
): ScvPriceNote {
  const when = changed ? whenText(changed.at, true) : null;
  const source = changed ? sourceWords(changed.source) : null;
  return {
    code: 'PUR_PRICE_KEPT_NEWER',
    rule: 'MAKE',
    field: `items.${lineNo}`,
    lineNo,
    message:
      `Line ${lineNo}: ${item} ${unit} price not updated — changed at the same moment` +
      (changed ? ` on ${when} (${source}${changed.who ? `, ${changed.who}` : ''})` : '') +
      '; that change stands and the entry keeps its typed price as history.',
    params: {
      n: lineNo,
      item,
      unit,
      ...(when ? { when } : {}),
      ...(changed?.who ? { who: changed.who } : {}),
      ...(source ? { source } : {}),
    },
  };
}

/**
 * A Q4 note, worded by the catalogue: the cancel's PUR_PRICE_RESTORED / _KEPT_ON_CANCEL, the post's
 * PUR_PRICE_KEPT_NEWER (V4 c).
 */
export interface ScvPriceNote {
  code: string;
  field: string;
  lineNo: number | null;
  message: string;
  params: Record<string, string | number>;
  rule?: string;
}

@Injectable()
export class StockConversionPrices {
  private readonly logger = new Logger(StockConversionPrices.name);

  constructor(
    private readonly bulk: SellingPriceBulkService,
    private readonly priceGateway: PriceBucketGateway,
    private readonly stepGateway: PurchasePriceStepGateway,
    private readonly writer: PriceMasterWriter,
    private readonly audit: AuditLogService,
    private readonly gateway: StockConversionGateway,
  ) {}

  /**
   * Q4 at the post. `oldPrices` per made line (scvi_old_prices); `notes` (V4 c, fix batch 2) — a
   * PUR_PRICE_KEPT_NEWER per line whose NEW price line another writer made first (the 23P01 race,
   * N2): P2's code and params {n} {item} {unit} and, from that line's last logged change, {when}
   * {who} {source}; field items.N, lineNo N (the shape of the cancel's notes).
   */
  async apply(
    tx: Prisma.TransactionClient,
    work: Work,
    args: { refno: string; actor: string; today: string },
  ): Promise<{ oldPrices: Map<number, ScvOldPriceEntry[]>; notes: ScvPriceNote[] }> {
    const { doc } = work;
    const out = new Map<number, ScvOldPriceEntry[]>();
    const notes: ScvPriceNote[] = [];
    const lines = work.lines.filter((l) => l.newMrp || l.newPrice);
    if (!lines.length) return { oldPrices: out, notes };
    const current = await this.gateway.priceLines(tx, { companyId: doc.companyId, branchId: doc.branchId }, lines.map((l) => l.itemId));
    const flags = await readBucketTrackFlags(
      tx,
      lines.map((l) => ({ itemId: l.itemId, companyId: doc.companyId, branchId: doc.branchId })),
      args.today,
    );
    const origin: PriceWriteOrigin = { ...PRICE_ORIGIN.STOCK_CONVERSION, reason: `Stock Conversion ${args.refno}` };
    const applied = [];
    // N2: the RETs posted past SCV_PRICE_BELOW_COST (warning + confirmBelowCost) are named in the price audit
    const confirmedBelowCost: SellingPriceProblem[] = doc.confirmBelowCost
      ? work.problems
          .filter((p) => p.code === ScvErrorCode.PRICE_BELOW_COST && p.confirm === 'COST' && p.line !== null)
          .flatMap((p) => {
            const line = work.lines.find((l) => l.lineNo === p.line);
            return line
              ? [{
                  lineNo: line.lineNo,
                  itemId: line.itemId,
                  itemCode: line.fact?.itemCode ?? null,
                  itemName: line.fact?.itemName ?? line.itemId,
                  uomId: line.fact?.baseUomId ?? '',
                  bucketId: null,
                  level: 2 as PriceLevel,
                  verdict: 'BELOW_COST' as const,
                  message: p.message,
                  code: p.code,
                  ...(p.params?.cost !== undefined ? { cost: Number(p.params.cost) } : {}),
                }]
              : [];
          })
      : [];
    for (const [k, line] of lines.entries()) {
      const cur = current.get(line.itemId) ?? null;
      const uomId = line.fact?.baseUomId;
      if (!uomId) continue;
      const mrp = line.newMrp ?? cur?.mrp ?? null;
      const key = bucketKeyFor(flags[k], { mrp: mrp ? mrp.toNumber() : null, salePrice: null });
      const cost = cur?.cost ?? D(0);
      const costWot = cur?.costWot ?? D(0);
      const levels = PRICE_LEVELS.map((level) => {
        const typed = level === 2 && line.newPrice ? line.newPrice : null;
        const price = typed ?? cur?.prices[level - 1] ?? D(0);
        const value = recomputeLevel(level as PriceLevel, price.toNumber(), line.taxPerc, cost.toNumber());
        return { level: level as PriceLevel, price: value.price, priceWot: value.priceWot, markupPerc: value.markupPerc };
      }).filter((l) => l.price > 0);
      const candidate: BucketPriceCandidate & { maxPrice?: number | null; profitType?: string | null } = {
        lineNo: line.lineNo,
        companyId: doc.companyId,
        itemId: line.itemId,
        uomId,
        itemCode: line.fact?.itemCode ?? null,
        itemName: line.fact?.itemName ?? line.itemId,
        bucketId: null,
        mrp: key.mrp,
        salePrice: null,
        levels,
        minPrice: cur?.minPrice ? cur.minPrice.toNumber() : null,
        roundOff: cur?.roundOff ? cur.roundOff.toNumber() : null,
        costRate: cost.toNumber(),
        costWot: costWot.toNumber(),
        actor: args.actor,
        unitName: line.fact?.baseUnitName ?? null,
        // a headline row (the item does not track MRP) carries a typed MRP as its max price
        ...(key.mrp === null && line.newMrp ? { maxPrice: line.newMrp.toNumber() } : {}),
        profitType: cur?.profitType ?? null,
      };
      const scope = resolveTargetScope('BRANCH', cur ? (cur.branchId ? 'BRANCH' : 'CHAIN') : null, doc.branchId);
      const existing = await this.priceGateway.findBucketRowForUpdate(tx, candidate, scope);
      const before = existing ? ((await this.stepGateway.rowFigures(tx, [existing.ipmId])).get(existing.ipmId) ?? null) : null;
      const writeIt = () => this.bulk.applyBucketPrice(tx, candidate, scope, undefined, origin);
      // N2 (P2's review N1): a NEW line is inserted inside a savepoint — a writer holding no key
      // lock (the item card) may make the same line first (ex_ipm_overlap, 23P01): that newer line
      // is kept and the post goes on, never a 500. The line then has no Q4 entry to put back.
      const result = existing ? await writeIt() : await insertOrYield(tx, writeIt);
      if (!result) {
        this.logger.warn(`${args.refno} line ${line.lineNo}: ${candidate.itemName} got its price line from another writer at the same moment; Q4 kept that line.`);
        // V4 c: said after the post — the line the other writer made, and its last logged change (as P2)
        const [winner] = await this.priceGateway.findPriceRows(
          tx,
          [{ companyId: doc.companyId, branchId: scope.targetBranchId, itemId: line.itemId, uomId, mrp: candidate.mrp, salePrice: candidate.salePrice }],
          undefined,
        );
        const last = winner ? await this.stepGateway.lastChange(tx, winner.ipmId) : null;
        notes.push(keptNewerNote(line.lineNo, candidate.itemName, candidate.unitName ?? '', last));
        continue;
      }
      applied.push(result);
      const token = (await this.stepGateway.rowTokens(tx, [result.ipmId])).get(result.ipmId) ?? '';
      out.set(line.lineNo, [
        {
          ipmId: result.ipmId,
          action: existing ? 'UPDATE' : 'CREATE',
          before,
          afterToken: token,
          itemName: candidate.itemName,
          unitName: candidate.unitName ?? null,
          newMrp: line.newMrp ? line.newMrp.toNumber() : null,
          newPrice: line.newPrice ? line.newPrice.toNumber() : null,
        },
      ]);
    }
    if (applied.length) {
      await this.bulk.auditWrites(tx, applied, {
        actor: args.actor,
        confirmedBelowCost,
        scopes: applied.map(() => 'BRANCH' as const),
        writer: `Stock Conversion ${args.refno} (${dmy(doc.docDate)})`,
      });
    }
    return { oldPrices: out, notes };
  }

  /** N5 — the cancel's put-back (P2 Q7's token rule). */
  async undo(
    tx: Prisma.TransactionClient,
    lines: ReadonlyArray<{ lineNo: number; oldPrices: unknown }>,
    args: { refno: string; actor: string },
  ): Promise<ScvPriceNote[]> {
    const entries: Array<{ entry: ScvOldPriceEntry; lineNo: number }> = [];
    for (const line of lines) {
      for (const entry of Array.isArray(line.oldPrices) ? (line.oldPrices as ScvOldPriceEntry[]) : []) {
        if (entry && typeof entry.ipmId === 'string') entries.push({ entry, lineNo: line.lineNo });
      }
    }
    const notes: ScvPriceNote[] = [];
    if (!entries.length) return notes;
    const states = await this.stepGateway.lockRowStates(tx, entries.map(({ entry }) => entry.ipmId));
    const origin: PriceWriteOrigin = { ...PRICE_ORIGIN.STOCK_CONVERSION, reason: `Stock Conversion ${args.refno} cancelled — back to before` };
    let restored = 0;
    for (const { entry, lineNo } of entries) {
      const state = states.get(entry.ipmId);
      const untouched = state && !state.isDeleted && state.token === entry.afterToken;
      if (!untouched) {
        if (state?.isDeleted && entry.action === 'CREATE') continue;
        // S6: {when} {who} {source} of the change that kept it, from the row's last logged change (as P2's cancel)
        const last = await this.stepGateway.lastChange(tx, entry.ipmId);
        const when = last ? whenText(last.at, false) : null;
        const source = last ? sourceWords(last.source) : null;
        const unit = entry.unitName ?? '';
        notes.push({
          code: 'PUR_PRICE_KEPT_ON_CANCEL',
          field: `items.${lineNo}`,
          lineNo,
          message:
            `${entry.itemName} ${unit} was changed after ${args.refno}` +
            (last ? ` (${when}${last.who ? `, ${last.who}` : ''}, ${source})` : '') +
            ': its prices were not put back.',
          params: {
            item: entry.itemName,
            unit,
            bill: args.refno,
            ...(when ? { when } : {}),
            ...(last?.who ? { who: last.who } : {}),
            ...(source ? { source } : {}),
          },
        });
        continue;
      }
      const snapshotBefore = await this.priceGateway.snapshotRows(tx, [entry.ipmId]);
      if (entry.action === 'CREATE' || !entry.before) {
        await this.writer.softDeletePriceRow(tx, entry.ipmId, args.actor, origin);
      } else {
        const b = entry.before;
        await this.writer.updatePrice(tx, origin, entry.ipmId, {
          ipmCostPrice: D(b.cost),
          ipmCostWot: D(b.costWot),
          ipmSalesPriceA: D(b.prices[0]),
          ipmSalesPriceB: D(b.prices[1]),
          ipmSalesPriceC: D(b.prices[2]),
          ipmSalesPriceD: D(b.prices[3]),
          ipmPriceAWot: D(b.pricesWot[0]),
          ipmPriceBWot: D(b.pricesWot[1]),
          ipmPriceCWot: D(b.pricesWot[2]),
          ipmPriceDWot: D(b.pricesWot[3]),
          ipmPriceAMarkupPerc: D(b.markups[0]),
          ipmPriceBMarkupPerc: D(b.markups[1]),
          ipmPriceCMarkupPerc: D(b.markups[2]),
          ipmPriceDMarkupPerc: D(b.markups[3]),
          ipmMinPrice: D(b.min),
          ipmMaxPrice: D(b.max),
          ipmProfitType: b.profitType,
          ipmRoundOff: D(b.roundOff),
          ipmUpdatedOn: new Date(),
          ipmUpdatedBy: /^[0-9a-f-]{36}$/i.test(args.actor) ? args.actor : null,
        });
      }
      const after = await this.priceGateway.snapshotRows(tx, [entry.ipmId]);
      await this.audit.logEntityChange(
        {
          action: entry.action === 'CREATE' ? 'cancel' : 'update',
          tableName: 'item price master',
          screenName: 'Item Price Master',
          screenType: 'master',
          pk: entry.ipmId,
          displayName: `${entry.itemName} ${entry.unitName ?? ''}`.trim(),
          originalRecord: snapshotBefore.get(entry.ipmId) ?? null,
          modifiedRecord: after.get(entry.ipmId) ?? null,
          userId: args.actor,
          notes: `Stock Conversion ${args.refno} cancelled — back to before`,
        },
        tx,
      );
      restored += 1;
    }
    if (restored) {
      notes.unshift({
        code: 'PUR_PRICE_RESTORED',
        field: 'header',
        lineNo: null,
        ...(restored === 1 ? { rule: 'ONE' } : {}),
        message: `Prices put back: ${restored} price line${restored === 1 ? '' : 's'} went back to their figures before ${args.refno}.`,
        params: { count: restored, bill: args.refno },
      });
    }
    return notes;
  }
}
