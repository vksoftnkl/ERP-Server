import { Injectable, UnprocessableEntityException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { RequestContextService } from 'src/common/request-context/request-context.service';
import {
  resolveActor,
  throwInventoryBadRequest,
  throwInventoryNotFound,
  throwUnprocessable,
  type InventoryErrorDetail,
} from 'src/common/utils/module-service.utils';
import { PrismaService } from 'src/database/prisma/prisma.service';
import { AppSettingValueService } from 'src/modules/settings/appSettings/app-setting-value.service';
import { NO_RIGHTS, loadRights } from '../../../common/posting/rights';
import { CostPriceBulkGateway } from '../../stocks/cost-price-bulk/cost-price-bulk.gateway';
import {
  leftOutReasonOf,
  money,
  trackedAsOf,
  unitLink,
} from '../../stocks/cost-price-bulk/cost-price-bulk.rules';
import { COST_BULK_ITEM_NOT_FOUND } from '../../stocks/cost-price-bulk/types/cost-price-bulk.types';
import {
  resolveBelowCostPolicy,
  resolveSkipMrp,
} from '../../stocks/selling-price-bulk/below-cost-policy.helper';
import {
  MAX_PRICE_GRID_LIMIT,
  type ListSellingPriceQueryDto,
} from '../../stocks/selling-price-bulk/dto/list-selling-price-query.dto';
import type { SaveSellingPriceBulkDto } from '../../stocks/selling-price-bulk/dto/save-selling-price-bulk.dto';
import { PriceBucketGateway } from '../../stocks/selling-price-bulk/price-bucket.gateway';
import {
  SellingPriceBulkService,
  type PreparedBulkSave,
} from '../../stocks/selling-price-bulk/selling-price-bulk.service';
import { recomputeLevel } from '../../stocks/selling-price-bulk/selling-price-math.helper';
import { stockCostWithGst } from '../../stocks/selling-price-bulk/stock-cost.reader';
import {
  isHqUserType,
  type BelowCostPolicy,
  type PriceLevel,
  type SellingPriceProblem,
} from '../../stocks/selling-price-bulk/types/selling-price-bulk.types';
import { StockErrorCode } from '../../stocks/types/stock-error-codes';
import { PRICE_MENU_ID } from '../item-price-log/types/price-change-log.types';
import {
  HEADLINE_KEY,
  isHeadlineKey,
  resolveEffectivePrice,
  type BucketKey,
  type PriceCallerScope,
} from '../items-price-master/price-resolver';
import type { SaveItemQtyPriceDto } from '../items-qty-price-master/dto/save-item-qty-price.dto';
import type { ItemQtyPricePayload } from '../items-qty-price-master/types/item-qty-price-api.types';
import {
  ItemsQtyPriceMasterService,
  type StoredSlabScope,
} from '../items-qty-price-master/items-qty-price-master.service';
import type { SlabCard } from '../items-qty-price-master/qty-slab.rules';
import { ItemQtyPriceErrorCode } from '../items-qty-price-master/types/item-qty-price-error-codes';
import { resolveItemTaxRates } from '../utils/item-tax-rate.helper';
import type { GetItemQtyRatesQueryDto } from './dto/get-item-qty-rates-query.dto';
import type { SaveItemQtyRatesDto, SaveQtyRatesCardRowDto } from './dto/save-item-qty-rates.dto';
import {
  ItemQtyRatesGateway,
  type QtyRatesLevelRecord,
  type QtyRatesUnitRecord,
} from './item-qty-rates.gateway';
import {
  belowCostSeverity,
  cardProblems,
  cardRowOf,
  dec,
  judgeSlabs,
  sameCost,
  sameKey,
  scheduledFromOf,
  slabProblems,
  slabsJudgedNow,
  slabsToJudge,
  storedCardRowOf,
  storedSlabOf,
  unitCardAfter,
  type SentCardRow,
  type StoredCardRow,
} from './item-qty-rates.rules';
import {
  QTY_RATES_MENU_ID,
  type QtyRatesProblem,
  type QtyRatesSaveResult,
  type QtyRatesSlab,
  type QtyRatesUnit,
  type QtyRatesView,
} from './types/item-qty-rates.types';

/** A save logs and audits each card row and slab; the default 5 s is short for a long ladder. */
const TX = { timeout: 60_000, maxWait: 10_000 } as const;

const num = (value: Prisma.Decimal | number | null | undefined): number =>
  value === null || value === undefined ? 0 : typeof value === 'number' ? value : value.toNumber();

/**
 * A slab's level named as menu 244 names it everywhere else: `fixed.price_levels`,
 * the table of the card's `levels` and the Level menu (dropdown 75). The slab's
 * own FK join is `inventory.item_price_levels`, whose names differ (1 = "WS Price"
 * there, "Whole Sale" here), so the line changed name after a reload
 * (qt-tester L3, 2026-11-07). A level outside 1–4 keeps the joined name.
 */
function withScreenLevelNames<
  T extends { iqp_price_level: number | null; iqp_price_level_name: string | null },
>(slabs: readonly T[], levels: readonly QtyRatesLevelRecord[]): T[] {
  const names = new Map(levels.map((level) => [level.level, level.name]));
  return slabs.map((slab) =>
    slab.iqp_price_level == null || !names.has(slab.iqp_price_level)
      ? slab
      : { ...slab, iqp_price_level_name: names.get(slab.iqp_price_level)! },
  );
}

/** `YYYY-MM-DD` as the UTC midnight resolveItemTaxRates reads its day from. */
function dayDate(day: string): Date {
  return new Date(`${day}T00:00:00.000Z`);
}

const lower = (id: string | null | undefined) => (id ?? '').toLowerCase();

/**
 * Test fixes S3 (owner Q11, 2026-12-03) — every slab of the item is listed, each flagged
 * `iqp_other_company` when it belongs to a company other than the request's: the screen shows it
 * read-only (a save or delete of it is 403 AUTH_COMPANY_NOT_ALLOWED, rule OTHER_COMPANY_SLAB).
 * Review R1: a company-blank slab belongs to its branch's company (`branches`: branch_master by
 * lower-case id); company and branch blank is every company's (false).
 */
function withCompanyFlag(
  slabs: readonly ItemQtyPricePayload[],
  companyId: string,
  branches: ReadonlyMap<string, { brCompId: string }>,
): QtyRatesSlab[] {
  return slabs.map((slab) => {
    const owner =
      slab.iqp_company_id ??
      (slab.iqp_branch_id ? (branches.get(lower(slab.iqp_branch_id))?.brCompId ?? null) : null);
    return { ...slab, iqp_other_company: !!owner && lower(owner) !== lower(companyId) };
  });
}

/** The branches `withCompanyFlag` reads: those of company-blank slabs. */
const flagBranchIds = (slabs: readonly ItemQtyPricePayload[]) =>
  slabs.filter((slab) => !slab.iqp_company_id && slab.iqp_branch_id).map((slab) => slab.iqp_branch_id);

/**
 * Qty-wise Prices + Cost + Card Rate — one form, one Save (menu 244, plan
 * 2026-11-05 §4.1–§4.3; addenda 1 and 2).
 *
 * It owns no write: the card rows go through Change Selling Price's
 * prepareBulk / writeBulkInTx (PriceMasterWriter, Price Change Log
 * CHANGE_SELLING_PRICE "via Qty-wise Prices (menu 244)", one audit row each),
 * the slabs through ItemsQtyPriceMasterService (QTY_PRICE log, its audit) —
 * all in ONE transaction, all or nothing. What it adds are the checks neither
 * makes alone: an MRP-kept item's MRP (2026-12-21: the item card's rule, no Plain-stock
 * limit), a cost not typed kept as stored, the headline's MRP, By User prices kept,
 * and the slabs judged against the card as it will stand (C7) — since test fixes
 * S1 (2026-12-03) only the new / changed slabs and the untouched ones whose card
 * basis moves.
 */
@Injectable()
export class ItemQtyRatesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly requestContext: RequestContextService,
    private readonly appSettingValueService: AppSettingValueService,
    private readonly gateway: ItemQtyRatesGateway,
    private readonly costGateway: CostPriceBulkGateway,
    private readonly bulk: SellingPriceBulkService,
    private readonly bulkGateway: PriceBucketGateway,
    private readonly slabService: ItemsQtyPriceMasterService,
  ) {}

  // ── GET /item-qty-prices/get-with-rates ───────────────────────────────────

  async getWithRates(query: GetItemQtyRatesQueryDto): Promise<QtyRatesView> {
    const qtyRights = await this.slabService.assertRight('view', 'open Qty-wise Prices');
    // CSP review R4 (owner 2026-12-03) — Change Selling Price's S3 / S3b: the company this login
    // works in and one of its branches only, before the item or a price is read.
    this.bulk.assertCompanyAllowed(query.companyId);
    await this.bulk.assertBranchOfCompany(query.companyId, query.branchId);
    const userId = this.requestContext.getUserId();
    const cardRights = userId
      ? await loadRights(this.prisma, userId, PRICE_MENU_ID.CHANGE_SELLING_PRICE)
      : { ...NO_RIGHTS };
    const { companyId, branchId, itemId } = query;
    const { policy } = await this.priceSettings(companyId, branchId);
    const found = await this.findItemOr404(this.prisma, companyId, branchId, itemId);
    const today = await this.gateway.today(this.prisma);
    const [taxes, barcode, names, levels, units, priceRows, slabs, grid, trackMrp] = await Promise.all([
      resolveItemTaxRates(this.prisma, [itemId], dayDate(today)),
      this.gateway.barcode(this.prisma, itemId),
      this.gateway.groupAndBrand(this.prisma, itemId),
      this.gateway.levels(this.prisma),
      this.gateway.units(this.prisma, itemId),
      this.gateway.priceRows(this.prisma, itemId, companyId, branchId),
      this.slabService.listForItem(itemId),
      this.bulk.listPrices({
        companyId,
        branchId,
        itemId,
        activeOnly: false,
        limit: MAX_PRICE_GRID_LIMIT,
        offset: 0,
      } as ListSellingPriceQueryDto),
      this.gateway.tracksMrp(this.prisma, itemId, companyId, branchId, today),
    ]);
    const tax = taxes.get(itemId);
    const plainStock = !found.presetTracks && !found.isBatchBased;
    const rights = {
      view: qtyRights.view,
      createSlab: qtyRights.create,
      editSlab: qtyRights.edit,
      deleteSlab: qtyRights.delete,
      editCard: cardRights.edit,
      allBranchSlab: isHqUserType(this.requestContext.getUserType()),
    };
    const caller: PriceCallerScope = { companyId, branchId };
    const unitsById = new Map(units.map((unit) => [unit.uomId, unit]));
    // An inactive unit: no bill sells in it, so the card does not show it (menu 298's rule).
    const listed = grid.items.filter((row) => unitsById.has(row.uomId));
    // 2026-12-21 — each row's stock cost as the save judges and costs it (Change Selling Price's
    // loadRowCosts, rule A3 / S8): this MRP's landing cost, else the branch average, WITH GST.
    const taxPerc = tax?.taxPerc ?? 0;
    const rowCosts = listed.length
      ? await this.bulkGateway.loadRowCosts(
          this.prisma,
          listed.map((row) => ({ itemId, uomId: row.uomId, mrp: row.mrp, salePrice: row.salePrice })),
          companyId,
          branchId,
          undefined,
          new Map([[itemId, { taxPerc }]]),
        )
      : [];
    const rows: QtyRatesUnit[] = [];
    for (const [index, row] of listed.entries()) {
      const unit = unitsById.get(row.uomId)!;
      const unitRows = priceRows.filter((price) => price.ipmUcUnitId === row.uomId);
      const answering = row.bucketId
        ? (priceRows.find((price) => price.ipmId === row.bucketId) ?? null)
        : null;
      const key: BucketKey = { mrp: row.mrp, salePrice: row.salePrice };
      const link = unitLink({
        parentToBase: unit.parentToBase,
        toBase: unit.toBase,
        unitFactor: unit.unitFactor,
      });
      // Owner 2026-12-21 ("follow the item card"; it replaces plan D2 / D5 / D17's Plain-stock
      // headline limits): the Cost column is the row's OWN cost on every item and row, as the
      // item card shows ipm_cost_price. A row with no row of its own — a stock MRP / sale price
      // the main row answers for (priceSource MASTER with a key), or a unit nothing prices yet —
      // starts from ITS stock cost, else nothing (menu 30's S8; never the main row's cost): what
      // the save stores for it unless a cost is typed. The stock average stays beside it
      // (stockAvg), shown and never written.
      const own = answering && (row.priceSource === 'BUCKET' || isHeadlineKey(key)) ? answering : null;
      const rowCost = own ? num(own.ipmCostPrice) : null;
      const stockCost = stockCostWithGst(rowCosts[index]?.stockCostWot ?? null, taxPerc);
      const cardCost = rowCost ?? stockCost ?? 0;
      rows.push({
        lineNo: rows.length + 1,
        uomId: row.uomId,
        unitName: row.unitName,
        unitSlno: unit.unitSlno,
        unitDecimals: unit.unitDecimals,
        parentUomId: unit.parentUomId,
        parentUnitName: unit.parentUnitName,
        unitsPerParent: link.unitsPerParent ? link.unitsPerParent.toNumber() : null,
        factorsAgree: link.factorsAgree,
        bucketId: row.bucketId,
        priceScope: row.priceScope,
        priceSource: row.priceSource,
        mrp: row.mrp,
        salePrice: row.salePrice,
        maxPrice: row.maxPrice,
        stockQty: row.stockQty,
        costRate: row.costRate,
        costWot: row.costWot,
        costBasis: row.costBasis,
        stockAvg: row.costBasis === 'ITEM' || row.costBasis === 'MRP' ? row.costRate : null,
        rowCost,
        rowCostWot: own ? num(own.ipmCostWot) : null,
        stockCost,
        cardCost,
        profitType: answering?.ipmProfitType ?? null,
        roundOff: row.roundOff,
        minPrice: row.minPrice,
        levels: row.levels.map((level) => {
          const value = recomputeLevel(
            level.level as PriceLevel,
            level.price,
            row.taxPerc,
            cardCost,
          );
          return {
            level: value.level,
            price: value.price,
            priceWot: value.priceWot,
            markupPerc: value.markupPerc,
          };
        }),
        // The item card: a cost is typed on any row, whatever the item's tracking; an MRP on any
        // row of an item not kept by MRP (a bucket row's MRP names its stock — and on an MRP-kept
        // item the main row's MRP would re-key it, which the item card's save refuses too).
        costEditable: rights.editCard,
        mrpEditable: rights.editCard && row.mrp === null && !trackMrp,
        scheduledFrom: scheduledFromOf(unitRows, key, today, caller),
      });
    }
    return {
      item: {
        itemId: found.itemId,
        itemCode: found.itemCode,
        itemName: found.itemName,
        barcode,
        groupName: names.groupName,
        brandName: names.brandName,
        taxPerc: tax?.taxPerc ?? 0,
        inclTax: tax?.inclTax ?? false,
        hasCess: tax?.hasCess ?? false,
        plainStock,
        trackMrp,
        trackedAs: trackedAsOf(found.presetName),
        leftOutReason: leftOutReasonOf({
          isActive: found.isActive,
          isBatchBased: found.isBatchBased,
          presetTracks: found.presetTracks,
        }),
      },
      rights,
      belowCostPolicy: policy,
      today,
      levels: levels
        .filter((level) => level.active)
        .map((level) => ({ level: level.level, name: level.name, short: level.short })),
      units: rows,
      slabs: withCompanyFlag(
        withScreenLevelNames(slabs, levels),
        companyId,
        await this.slabService.branchesById(this.prisma, flagBranchIds(slabs)),
      ),
    };
  }

  // ── POST /item-qty-prices/save-with-rates ─────────────────────────────────

  async saveWithRates(dto: SaveItemQtyRatesDto): Promise<QtyRatesSaveResult> {
    const slabRows = dto.slabs ?? [];
    const deleteIds = dto.deleteSlabIds ?? [];
    const cardRows = dto.rates?.rows ?? [];

    // 1 — rights, before anything is read (§4.3). 403s only.
    await this.slabService.assertRight('view', 'open Qty-wise Prices');
    if (slabRows.some((slab) => !slab.iqp_id)) {
      await this.slabService.assertRight('create', 'add qty-wise prices');
    }
    if (slabRows.some((slab) => slab.iqp_id)) {
      await this.slabService.assertRight('edit', 'change qty-wise prices');
    }
    if (deleteIds.length) {
      await this.slabService.assertRight('delete', 'remove qty-wise prices');
    }
    if (cardRows.length) {
      await this.bulk.assertCanEditPrices();
    }

    // 2 — the shape that needs no read.
    this.assertShape(dto.itemId, cardRows, slabRows, deleteIds);
    // Test fixes S2 (owner Q5, 2026-12-03): a slab's % off from 0 to below 100 (review R2: 100
    // or more refused), ₹ off / fixed price from 0 — 422 ITEM_QTY_PRICE_PCT_RANGE /
    // _VALUE_NEGATIVE, field slabs.<i>.<figure> (it was a plain VALIDATION_MAX 400, and 120 %
    // was judged "price is zero" first).
    this.slabService.assertSlabValues(slabRows, 'slabs.');

    // 2b — CSP review R4 (owner 2026-12-03): the company this login works in and one of its
    // branches only (Change Selling Price's S3 / S3b), before the item or a price is read.
    this.bulk.assertCompanyAllowed(dto.companyId);
    await this.bulk.assertBranchOfCompany(dto.companyId, dto.branchId);
    if (cardRows.length) {
      // 2c — CSP review D6 (2026-12-03): the card rows are saved by Change Selling Price's
      // writer (bulkDtoOf passes each row's own scope on), so the same gate as its save: a store
      // user prices his own branch only (403 STOCK_PRICE_BRANCH_HQ_ONLY) and never a line for
      // all branches (rows[].scope CHAIN, 403 STOCK_PRICE_CHAIN_HQ_ONLY, field
      // rates.rows.<index>.scope). The slabs keep their own branch rules.
      await this.bulk.assertBranchAllowed(dto.branchId);
      this.bulk.assertRowScopesAllowed(cardRows, (_lineNo, index) => `rates.rows.${index}.scope`);
    }

    const { companyId, branchId, itemId } = dto;
    const { policy, skipMrp } = await this.priceSettings(companyId, branchId);
    const actor = resolveActor(undefined, this.requestContext.getUserId());
    const via = cardRows.length ? await this.bulk.describeOriginMenu(QTY_RATES_MENU_ID) : null;
    const confirmed = dto.confirmed === true;

    return this.prisma.$transaction(async (tx) => {
      await this.gateway.lockItem(tx, itemId);

      // 3.1 — the item, and what may be typed on it. Review R4 (2026-12-03): first, so an item
      // this company / branch cannot see answers 404 before any slab check names a company.
      const found = await this.findItemOr404(tx, companyId, branchId, itemId);

      // 2 — the shape that needs the named slabs.
      const stored = await this.slabService.readStoredSlabs(tx, [
        ...slabRows.map((slab) => slab.iqp_id).filter((id): id is string => !!id),
        ...deleteIds,
      ]);
      this.assertNamedSlabs(itemId, slabRows, deleteIds, stored);
      // Test fixes S3 (owner Q11, 2026-12-03): another company's slab is listed, never changed —
      // a sent slab (stored owner company and company after the save) and a deleted one must be
      // this request's company or blank. Review R1: a company-blank slab's owner is its branch's
      // company. 403 AUTH_COMPANY_NOT_ALLOWED, rule OTHER_COMPANY_SLAB.
      await this.slabService.assertOwnCompanySlabs(tx, slabRows, companyId, 'slabs.', stored);
      await this.slabService.assertOwnCompanySlabIds(
        tx,
        deleteIds,
        companyId,
        (index) => `deleteSlabIds.${index}`,
        stored,
      );
      // Test fixes S3b (2026-12-03): a slab added or changed with a branch names a branch of its
      // company (company blank: of this request's company). An untouched one is not judged.
      // 403 AUTH_BRANCH_NOT_ALLOWED, rule SLAB_BRANCH_OF_COMPANY, field slabs.<i>.iqp_branch_id.
      await this.slabService.assertSlabBranchesOfCompany(tx, slabRows, companyId, 'slabs.', stored);
      await this.slabService.assertSellingLevels(tx, slabRows, 'slabs.', stored);
      await this.slabService.assertChainSlabsAllowed(tx, slabRows, 'slabs.', stored);
      // D16 (C-d): not head office → only the logged-in branch's slabs.
      await this.slabService.assertOwnBranchSlabs(tx, slabRows, 'slabs.', stored);
      await this.slabService.assertOwnBranchSlabIds(
        tx,
        deleteIds,
        (index) => `deleteSlabIds.${index}`,
        stored,
      );

      // The card as it stands (read before the card is prepared: C-c, the MRP check and the
      // costs kept need it).
      const today = await this.gateway.today(tx);
      const caller: PriceCallerScope = { companyId, branchId };
      const levels = await this.gateway.levels(tx);
      const priceRows = await this.gateway.priceRows(tx, itemId, companyId, branchId);
      const ctx = {
        activeLevels: levels.filter((level) => level.active).map((level) => level.level),
        levelNames: new Map(levels.map((level) => [level.level, level.name])),
      };
      // The row of each card row's own key (the resolver's answer today here, when it is that
      // key's row — not the main row a stock MRP with no row of its own copies from).
      const storedOf = (row: SaveQtyRatesCardRowDto) =>
        this.ownRowFor(
          priceRows,
          row.uomId,
          { mrp: row.mrp ?? null, salePrice: row.salePrice ?? null },
          today,
          caller,
        );

      // 3.1 (cont.) — what may be typed on the item (the item was read first, R4). Owner
      // 2026-12-21: the item card's rule, no Plain-stock limit — a cost on any row; an MRP on any
      // row of an item not kept by MRP.
      if (cardRows.some((row) => row.maxPrice !== undefined && row.maxPrice !== null)) {
        this.assertMrpNotTyped(cardRows, {
          trackMrp: await this.gateway.tracksMrp(tx, itemId, companyId, branchId, today),
          trackedAs: trackedAsOf(found.presetName),
          loadedMrp: (row) =>
            row.mrp !== undefined && row.mrp !== null ? dec(row.mrp) : (storedOf(row)?.maxPrice ?? dec(0)),
        });
      }

      // 3.2 — the card: Change Selling Price's own checks (its 422s), nothing
      // written; only the active levels priced above 0 judged (C-a), and a cost
      // sent back as loaded kept as stored (C-c) — so is a cost not sent at all (2026-12-21,
      // parked P4: bulkDtoOf sends the row's own stored cost on for it). A key with no row of
      // its own and no cost sent starts from ITS stock cost, else 0 — menu 30's S8
      // (keepLineCost), never the main row's cost; get-with-rates shows the same figure.
      const prepared = cardRows.length
        ? await this.bulk.prepareBulk(tx, this.bulkDtoOf(dto, cardRows, storedOf), {
            actor,
            policy,
            activeLevels: ctx.activeLevels,
            keepLineCost: true,
            keepCost: (_index, row, key) => {
              const stored = this.ownRowFor(priceRows, row.uomId, key, today, caller);
              return stored && row.costPrice !== undefined && row.costPrice !== null &&
                sameCost(dec(row.costPrice), stored.costPrice)
                ? { costRate: stored.costPrice.toNumber(), costWot: stored.costWot.toNumber() }
                : null;
            },
          })
        : null;

      // ... and as it will stand.
      const taxes = await resolveItemTaxRates(tx, [itemId], dayDate(today));
      const tax = taxes.get(itemId);
      const basis = { inclTax: tax?.inclTax ?? false, taxPerc: dec(tax?.taxPerc ?? 0) };
      const units = await this.gateway.units(tx, itemId);
      const liveSlabs = await this.gateway.liveSlabs(tx, itemId);
      const unitsById = new Map(units.map((unit) => [unit.uomId, unit]));
      const sent = prepared ? this.sentRowsOf(prepared, priceRows, unitsById, today, caller) : [];

      const problems: QtyRatesProblem[] = [];
      // 3.2's below cost (restrict has thrown already): warning asks, allow reports.
      if (prepared) {
        problems.push(...this.cardBelowCost(prepared, sent, policy));
      }
      // 3.3 / 3.4 (3.3 not under inventory.skip_mrp, as the item card).
      problems.push(...cardProblems(sent, { ...ctx, skipMrp }));
      // 3.5 — the slabs against the card after the save (C7), test fixes S1 (owner Q8,
      // 2026-12-03): the new and changed ones, and an untouched one only when its card moves.
      const cards = await this.unitCards(tx, {
        itemId,
        companyId,
        branchId,
        today,
        caller,
        units,
        priceRows,
        sent,
        prepared,
        basis,
        skipMrp,
      });
      const storedSlabs = liveSlabs.map(storedSlabOf);
      const entries = slabsJudgedNow(
        slabsToJudge({
          stored: storedSlabs,
          sent: slabRows,
          deleteIds,
          companyId,
          branchId,
          today,
        }),
        { stored: storedSlabs, cards, activeLevels: ctx.activeLevels },
      );
      problems.push(
        ...slabProblems(judgeSlabs(entries, cards, ctx.activeLevels, basis), { ...ctx, policy }),
      );

      // 3.6 — the verdict. Nothing has been written yet.
      const refusals = problems.filter((problem) => problem.severity === 'REFUSE');
      if (refusals.length) {
        throw new UnprocessableEntityException({
          success: false,
          message: 'These prices cannot be saved',
          errors: refusals.map((problem) => ({
            field: problem.field,
            code: problem.code,
            message: problem.message,
          })),
          problems,
          belowCostPolicy: policy,
        });
      }
      if (!confirmed && problems.some((problem) => problem.severity === 'ASK')) {
        // 200, not an error: the popup lists them; "Save anyway" re-posts with confirmed.
        return {
          needsConfirm: true,
          rates: null,
          slabs: [],
          deletedSlabIds: [],
          problems,
          belowCostPolicy: policy,
        };
      }

      // 4 — write, in the same transaction: deletes first (a deleted slab frees
      // its range), the card, then the slabs (their overlap check runs after
      // the batch; a 409 there rolls the card and the deletes back too).
      const deleted = deleteIds.length ? await this.slabService.softDelete(deleteIds, tx) : [];
      const rates = prepared
        ? await this.bulk.writeBulkInTx(tx, prepared, { confirmed, via, policy })
        : null;
      // Every slab refusal filed under slabs.<i>. (C-e).
      const saved = slabRows.length
        ? await this.slabService.save(slabRows, tx, { fieldPrefix: 'slabs.' })
        : [];
      return {
        needsConfirm: false,
        rates,
        slabs: withCompanyFlag(
          withScreenLevelNames(saved, levels),
          companyId,
          await this.slabService.branchesById(tx, flagBranchIds(saved)),
        ),
        deletedSlabIds: deleted.map((entry) => entry.iqp_id),
        problems,
        belowCostPolicy: policy,
      };
    }, TX);
  }

  buildSaveMessage(result: QtyRatesSaveResult): string {
    if (result.needsConfirm) {
      const asks = result.problems.filter((problem) => problem.severity === 'ASK').length;
      return `${asks} price${asks === 1 ? '' : 's'} need${asks === 1 ? 's' : ''} your OK. Save anyway to keep ${asks === 1 ? 'it' : 'them'}.`;
    }
    const parts = [
      `Saved · cost + card rate ${result.rates?.saved ?? 0} row${result.rates?.saved === 1 ? '' : 's'}`,
      `slabs ${result.slabs.length}`,
    ];
    if (result.deletedSlabIds.length) {
      parts.push(`${result.deletedSlabIds.length} removed`);
    }
    return parts.join(' · ');
  }

  // ── the checks ────────────────────────────────────────────────────────────

  /**
   * §4.2 step 2: nothing to save → 400 NOTHING_TO_SAVE; a slab of another item
   * → 400 ITEM_MISMATCH; one id twice, or both saved and deleted → 400
   * VALIDATION_ARRAY_UNIQUE.
   */
  private assertShape(
    itemId: string,
    cardRows: readonly SaveQtyRatesCardRowDto[],
    slabRows: readonly SaveItemQtyPriceDto[],
    deleteIds: readonly string[],
  ): void {
    if (!cardRows.length && !slabRows.length && !deleteIds.length) {
      throwInventoryBadRequest<InventoryErrorDetail>('Nothing to save', [
        {
          field: 'request',
          code: ItemQtyPriceErrorCode.NOTHING_TO_SAVE,
          message: 'Nothing was changed: send a card row, a slab, or a slab to remove.',
        },
      ]);
    }
    const mismatch = slabRows
      .map((slab, index) => ({ slab, index }))
      .filter(({ slab }) => lower(slab.iqp_item_id) !== lower(itemId));
    if (mismatch.length) {
      throwInventoryBadRequest<InventoryErrorDetail>('A slab of another item was sent', [
        ...mismatch.map(({ index }) => ({
          field: `slabs.${index}.iqp_item_id`,
          code: ItemQtyPriceErrorCode.ITEM_MISMATCH,
          message: `Slab ${index + 1} is for another item; this form saves item ${itemId} only.`,
        })),
      ]);
    }
    const seen = new Map<string, string>();
    const named = [
      ...slabRows.flatMap((slab, index) =>
        slab.iqp_id ? [{ id: lower(slab.iqp_id), field: `slabs.${index}.iqp_id` }] : [],
      ),
      ...deleteIds.map((id, index) => ({ id: lower(id), field: `deleteSlabIds.${index}` })),
    ];
    for (const { id, field } of named) {
      const first = seen.get(id);
      if (first) {
        throwInventoryBadRequest<InventoryErrorDetail>('Validation failed', [
          {
            field,
            code: 'VALIDATION_ARRAY_UNIQUE',
            message: `Slab ${id} is named twice (${first} and ${field}); save it, or remove it, once.`,
          },
        ]);
      }
      seen.set(id, field);
    }
  }

  /** A slab named by id is there and is this item's: else 404 NOT_FOUND / 400 ITEM_MISMATCH. */
  private assertNamedSlabs(
    itemId: string,
    slabRows: readonly SaveItemQtyPriceDto[],
    deleteIds: readonly string[],
    stored: ReadonlyMap<string, StoredSlabScope>,
  ): void {
    const named = [
      ...slabRows.flatMap((slab, index) =>
        slab.iqp_id ? [{ id: slab.iqp_id, field: `slabs.${index}.iqp_id`, edit: true }] : [],
      ),
      ...deleteIds.map((id, index) => ({ id, field: `deleteSlabIds.${index}`, edit: false })),
    ];
    for (const { id, field, edit } of named) {
      const slab = stored.get(lower(id));
      // A slab already deleted is the slab writer's 409 on delete; an edit needs a live one.
      if (!slab || (edit && slab.isDeleted)) {
        throwInventoryNotFound<InventoryErrorDetail>(
          'Item qty price not found',
          field,
          `No item qty price found with id ${id}. Load the item again.`,
          ItemQtyPriceErrorCode.NOT_FOUND,
        );
      }
      if (lower(slab.itemId) !== lower(itemId)) {
        throwInventoryBadRequest<InventoryErrorDetail>('A slab of another item was sent', [
          {
            field,
            code: ItemQtyPriceErrorCode.ITEM_MISMATCH,
            message: `Slab ${id} belongs to another item; this form saves item ${itemId} only.`,
          },
        ]);
      }
    }
  }

  /**
   * §4.2 step 3.1 — owner 2026-12-21 ("follow the item card"; replaces D2 / D5 / D17, which
   * refused a typed cost and MRP on every item but a Plain-stock headline): a cost is typed on
   * any row, and an MRP on any row EXCEPT on an item whose stock is kept by MRP here — a bucket
   * row's MRP names its stock (the item card: "its MRP is fixed here"), and a typed MRP on such
   * an item's main row would make it another MRP's price (the item card's save refuses it,
   * ITEM_PRICE_BUCKET_CHANGED; Change Selling Price's writer would store it unkeyed). A
   * maxPrice equal to the loaded one is not a change. 422 ITEM_QTY_PRICE_MRP_NOT_PLAIN_STOCK
   * (its catalogue wording: the item's stock is kept by MRP, so its MRP belongs to the stock),
   * field rates.rows.<i>.maxPrice.
   */
  private assertMrpNotTyped(
    cardRows: readonly SaveQtyRatesCardRowDto[],
    item: {
      trackMrp: boolean;
      trackedAs: string;
      /** The MRP the row was loaded with: its bucket's, else the stored row's (0 when none). */
      loadedMrp: (row: SaveQtyRatesCardRowDto) => Prisma.Decimal;
    },
  ): void {
    if (!item.trackMrp) {
      return;
    }
    const errors: InventoryErrorDetail[] = [];
    cardRows.forEach((row, index) => {
      if (row.maxPrice === undefined || row.maxPrice === null) {
        return;
      }
      if (dec(row.maxPrice).eq(item.loadedMrp(row))) {
        return;
      }
      const line = row.lineNo ?? index + 1;
      errors.push({
        field: `rates.rows.${index}.maxPrice`,
        code: ItemQtyPriceErrorCode.MRP_NOT_PLAIN_STOCK,
        message:
          row.mrp !== undefined && row.mrp !== null
            ? `Line ${line}: this row is the price of the MRP ${money(dec(row.mrp))} stock, so its MRP is fixed here.`
            : `Line ${line}: this item is tracked as ${item.trackedAs}, so its stock is kept by MRP and its MRP can't be typed here.`,
      });
    });
    if (errors.length) {
      throwUnprocessable<InventoryErrorDetail>('These prices cannot be saved', errors);
    }
  }

  // ── reading the card ──────────────────────────────────────────────────────

  /**
   * The card rows as Change Selling Price saves them: this branch, from today, via menu 244.
   *
   * Parked P4 (11-27), fixed 2026-12-21 — a row's own cost is only ever changed by a typed cost
   * (the item card's rule). A row that sends no costPrice gets the stored cost of the row it
   * writes over (`storedOf`, the resolver's answer) sent on for it, so `keepCost` (C-c) writes
   * the stored cost and its w/o-tax half back exactly; it used to take the stock-first cost
   * (with GST since 11-27), which is how a saved row's cost drifted to the stock average. A key
   * no row prices yet sends nothing and is costed as before (the stock-first cost — the
   * cardCost get-with-rates showed for it).
   */
  private bulkDtoOf(
    dto: SaveItemQtyRatesDto,
    rows: readonly SaveQtyRatesCardRowDto[],
    storedOf: (row: SaveQtyRatesCardRowDto) => StoredCardRow | null,
  ): SaveSellingPriceBulkDto {
    return {
      companyId: dto.companyId,
      branchId: dto.branchId,
      scope: 'BRANCH',
      confirmed: dto.confirmed === true,
      rows: rows.map((row) => {
        const typed = row.costPrice !== undefined && row.costPrice !== null;
        const stored = typed ? null : storedOf(row);
        return {
          ...row,
          itemId: dto.itemId,
          ...(stored ? { costPrice: stored.costPrice.toNumber() } : {}),
        };
      }),
      originMenuId: QTY_RATES_MENU_ID,
    } as SaveSellingPriceBulkDto;
  }

  /** Each prepared candidate with what was sent and the row it writes over (today's answer). */
  private sentRowsOf(
    prepared: PreparedBulkSave,
    priceRows: Awaited<ReturnType<ItemQtyRatesGateway['priceRows']>>,
    unitsById: ReadonlyMap<string, QtyRatesUnitRecord>,
    today: string,
    caller: PriceCallerScope,
  ): SentCardRow[] {
    return prepared.candidates.map((candidate, index) => {
      const raw = prepared.dto.rows[index];
      const key: BucketKey = { mrp: candidate.mrp, salePrice: candidate.salePrice };
      const stored = this.storedRowFor(priceRows, candidate.uomId, key, today, caller);
      const own = this.ownRowFor(priceRows, candidate.uomId, key, today, caller);
      // A row whose MRP is its own figure, not its key: the headline, or (2026-12-21, the item
      // card types an MRP on any such row) a sale-price bucket row.
      const ownMrp = key.mrp === null;
      const sentCost =
        raw.costPrice !== undefined && raw.costPrice !== null ? dec(raw.costPrice) : null;
      return {
        index,
        lineNo: candidate.lineNo,
        uomId: candidate.uomId,
        unitName: unitsById.get(candidate.uomId)?.unitName ?? null,
        key,
        levels: candidate.levels.map((level) => ({ level: level.level, price: dec(level.price) })),
        // C-c: a cost equal to the stored one at 2 decimals is the stored one
        // (no By User question; prepareBulk kept the stored figures too).
        costPrice:
          sentCost && own && sameCost(sentCost, own.costPrice) ? own.costPrice : sentCost,
        maxPrice:
          ownMrp && raw.maxPrice !== undefined && raw.maxPrice !== null
            ? dec(raw.maxPrice)
            : null,
        minPrice: raw.minPrice !== undefined && raw.minPrice !== null ? dec(raw.minPrice) : null,
        profitType: raw.profitType ?? null,
        stored,
        ownStored: own !== null,
      };
    });
  }

  /** The row a card row writes over or copies from: the resolver's answer today here, else null. */
  private storedRowFor(
    priceRows: Awaited<ReturnType<ItemQtyRatesGateway['priceRows']>>,
    uomId: string,
    key: BucketKey,
    today: string,
    caller: PriceCallerScope,
  ) {
    const unitRows = priceRows.filter((row) => row.ipmUcUnitId === uomId);
    const answer = resolveEffectivePrice(unitRows, key, today, caller);
    return answer ? storedCardRowOf(answer.row) : null;
  }

  /**
   * 2026-12-21 — the row of THIS key only: the resolver's answer when it is the key's own row
   * (a bucket's, or the headline for the headline key), else null — a stock MRP / sale price
   * with no row of its own is not costed from the main row (menu 30's S8).
   */
  private ownRowFor(
    priceRows: Awaited<ReturnType<ItemQtyRatesGateway['priceRows']>>,
    uomId: string,
    key: BucketKey,
    today: string,
    caller: PriceCallerScope,
  ) {
    const unitRows = priceRows.filter((row) => row.ipmUcUnitId === uomId);
    const answer = resolveEffectivePrice(unitRows, key, today, caller);
    return answer && (answer.source === 'BUCKET' || isHeadlineKey(key))
      ? storedCardRowOf(answer.row)
      : null;
  }

  /** Change Selling Price's below-cost verdicts as the form's problems. */
  private cardBelowCost(
    prepared: PreparedBulkSave,
    sent: readonly SentCardRow[],
    policy: BelowCostPolicy,
  ): QtyRatesProblem[] {
    return prepared.belowCost.map((problem: SellingPriceProblem) => {
      const index = prepared.candidates.findIndex((c) => c.lineNo === problem.lineNo);
      const candidate = prepared.candidates[index];
      const row = sent[index];
      const price = candidate?.levels.find((level) => level.level === problem.level)?.price ?? null;
      return {
        source: 'CARD',
        code: StockErrorCode.PRICE_BELOW_COST,
        severity: belowCostSeverity(policy),
        lineNo: problem.lineNo,
        slabIndex: null,
        iqpId: null,
        uomId: problem.uomId,
        unitName: row?.unitName ?? null,
        level: problem.level,
        price,
        // Change Selling Price P1, A3 option C — the cost the price was judged against (the
        // higher of the line's own cost and the stock cost), else the candidate's.
        cost: problem.cost ?? (candidate ? candidate.costRate : null),
        field: `rates.rows.${index < 0 ? 0 : index}.levels`,
        message: `Line ${problem.lineNo}${row?.unitName ? ` · ${row.unitName}` : ''}: ${problem.message}`,
      };
    });
  }

  /**
   * §4.2 step 3.5 — each active unit's card after the save (and, S1, before it): the row it stands
   * on (headline, else the dearest bucket), the sent row for it, and rule A3's stock cost
   * (2026-12-21: a slab is judged below cost as the card rows are — the higher of the row's
   * cost and the stock cost) — the prepared row's, else loadRowCosts' (one read for all).
   */
  private async unitCards(
    tx: Prisma.TransactionClient,
    args: {
      itemId: string;
      companyId: string;
      branchId: string;
      today: string;
      caller: PriceCallerScope;
      units: readonly QtyRatesUnitRecord[];
      priceRows: Awaited<ReturnType<ItemQtyRatesGateway['priceRows']>>;
      sent: readonly SentCardRow[];
      prepared: PreparedBulkSave | null;
      basis: SlabCard['basis'];
      /** inventory.skip_mrp: a row's own MRP is no slab ceiling (an MRP bucket's still is). */
      skipMrp: boolean;
    },
  ): Promise<Map<string, { card: SlabCard; before: SlabCard; unitName: string | null }>> {
    const plans = args.units.map((unit) => {
      const unitRows = args.priceRows.filter((row) => row.ipmUcUnitId === unit.uomId);
      const standing = cardRowOf(unitRows, args.today, args.caller);
      const key = standing?.key ?? { ...HEADLINE_KEY };
      const sentRow =
        args.sent.find((row) => row.uomId === unit.uomId && sameKey(row.key, key)) ?? null;
      return { unit, standing, key, sentRow };
    });
    const needCost = plans.filter((plan) => plan.sentRow === null);
    const costs = needCost.length
      ? await this.bulkGateway.loadRowCosts(
          tx,
          needCost.map((plan) => ({
            itemId: args.itemId,
            uomId: plan.unit.uomId,
            mrp: plan.key.mrp,
            salePrice: plan.key.salePrice,
          })),
          args.companyId,
          args.branchId,
          undefined,
          // The stock cost WITH GST (stockCostWithGst) on the card's own tax.
          new Map([[args.itemId, { taxPerc: args.basis.taxPerc.toNumber() }]]),
        )
      : [];
    const cards = new Map<string, { card: SlabCard; before: SlabCard; unitName: string | null }>();
    plans.forEach((plan) => {
      const rowCost = plan.sentRow
        ? args.prepared?.costs[plan.sentRow.index]
        : costs[needCost.indexOf(plan)];
      const stockCost = stockCostWithGst(rowCost?.stockCostWot ?? null, args.basis.taxPerc);
      const input = {
        stored: plan.standing ? storedCardRowOf(plan.standing.row) : null,
        key: plan.key,
        stockCost: stockCost === null ? null : dec(stockCost),
        skipMrp: args.skipMrp,
        inclTax: args.basis.inclTax,
        taxPerc: args.basis.taxPerc,
      };
      cards.set(plan.unit.uomId, {
        unitName: plan.unit.unitName,
        card: unitCardAfter({ ...input, sent: plan.sentRow }),
        // S1 — the card as it stands (the same cost basis, nothing sent): what moved is what
        // the sent row changes.
        before: unitCardAfter({ ...input, sent: null }),
      });
    });
    return cards;
  }

  private async findItemOr404(
    client: Pick<Prisma.TransactionClient, '$queryRaw'>,
    companyId: string,
    branchId: string,
    itemId: string,
  ) {
    const item = await this.costGateway.findItem(client, companyId, branchId, itemId);
    if (!item) {
      throwInventoryNotFound<InventoryErrorDetail>(
        'Item not found',
        'itemId',
        `No live item ${itemId} at this company and branch.`,
        COST_BULK_ITEM_NOT_FOUND,
      );
    }
    return item;
  }

  /**
   * inventory.below_cost_price through the resolver (restrict / warning / allow), as menu 30
   * reads it, and (2026-12-21) inventory.skip_mrp from the same read — the item card skips its
   * MRP ceiling under it.
   */
  private async priceSettings(
    companyId: string,
    branchId: string,
  ): Promise<{ policy: BelowCostPolicy; skipMrp: boolean }> {
    const effective = await this.appSettingValueService.resolveEffective({
      companyId,
      branchId,
      deviceId: this.requestContext.getDeviceId() ?? undefined,
      userId: this.requestContext.getUserId() ?? undefined,
    });
    return { policy: resolveBelowCostPolicy(effective), skipMrp: resolveSkipMrp(effective) };
  }
}
