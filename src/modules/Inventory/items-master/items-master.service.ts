import { Injectable, Optional } from '@nestjs/common';
import { ItemMaster, Prisma } from '@prisma/client';
import { SaveItemDto } from './dto/save-item.dto';
import { SaveItemCompositeDto } from './dto/save-item-composite.dto';
import { BulkLoadItemPayload, ItemErrorDetail, ItemPayload } from './types/item-api.types';
import { ItemErrorCode } from './types/item-error-codes';
import { ItemCompositeDeleteResult, ItemCompositePayload } from './types/item-composite-api.types';
import { ItemUnitConversionService } from '../item-unit-conversion/item-unit-conversion.service';
import { ItemsPriceMasterService } from '../items-price-master/items-price-master.service';
import {
  ItemsEanCodeMasterService,
  type NewItemEanCode,
} from '../items-ean-code-master/items-ean-code-master.service';
import { ItemsReorderMasterService } from '../items-reorder-master/items-reorder-master.service';
import { ItemMasterUpdateService } from './item-master-update.service';
import { StockTrackPolicyService } from 'src/modules/stocks/stock-track-policy/stock-track-policy.service';
import { withImportLockWait } from '../utils/import-lock-wait';
import { countLiveReferences, type LiveReference } from '../utils/master-tree.helper';
import { baseRowRePick, refuseBaseUnitChange } from '../utils/item-base-unit.helper';
import {
  ITEM_REVISION_SCREEN_NAME,
  ITEM_REVISION_TABLE,
  itemRevisionSnapshot,
  sameRevision,
  type ItemRevisionSnapshot,
} from './item-revision';
import { rowUnitLock, unitRowsInUse } from '../utils/item-unit-in-use.helper';
import { ItemHsnCheckService } from './item-hsn-check.service';
import { ITEM_COUNT_CHECKS, resolveItemCountFields, type ItemCountState } from './item-count-weight';
import { ItemRecipeService } from '../item-recipe/item-recipe.service';
import { MADE_FROM_USERS_WORDS } from '../item-recipe/item-recipe-error-codes';
import { madeFromItemFields } from '../item-recipe/item-made-from.fields';
import { PriceBucketService } from '../items-price-master/price-bucket.service';
import type { ItemPricePayload } from '../items-price-master/types/item-price-api.types';
import { PrismaService } from 'src/database/prisma/prisma.service';
import { toNumber } from 'src/common/utils/module-service.utils';
import { AuditLogService } from 'src/modules/audit-log/audit-log.service';
import type { LogDocumentRevisionInput } from 'src/modules/audit-log/types/audit-log.types';
import {
  DEFAULT_ACTOR,
  hasOwnProperty,
  isPresentField,
  isExclusionConstraintError,
  isForeignKeyConstraintError,
  isUniqueConstraintError,
  resolveActor,
  throwInventoryBadRequest,
  throwInventoryConflict,
  throwInventoryNotFound,
  throwUnprocessable,
  violatedCheckOf,
  violatedConstraintOf,
} from 'src/common/utils/module-service.utils';
import { RequestContextService } from '../../../common/request-context/request-context.service';
const ITEM_TABLE_NAME = 'item master';
const ITEM_AUDIT_SCREEN_NAME = 'Item Master';
const BASE64_PATTERN = /^[A-Za-z0-9+/]+={0,2}$/;
// item_hsn_code is varchar(10); a group / category default HSN may be up to 20.
const ITEM_HSN_MAX_LENGTH = 10;
// A composite save writes the item plus four child collections (each row an
// insert/update alongside its audit-log row) in one transaction, so it needs
// more headroom than Prisma's 5s interactive-transaction default.
const COMPOSITE_TRANSACTION_OPTIONS = { maxWait: 10_000, timeout: 30_000 };
// The payload echoes the preset's name next to item_track_preset_id, so every
// path that builds one pulls that single column over the relation.
const TRACK_PRESET_INCLUDE = {
  trackPreset: { select: { sptName: true } },
} satisfies Prisma.ItemMasterInclude;
/**
 * item_master's foreign keys, by constraint name, and the payload field each
 * one checks. A write that trips one is reported against THAT field: every
 * FK error used to be filed under item_group_id, so a bad tax id read as a
 * bad group (notes 50 #4).
 */
const ITEM_FOREIGN_KEYS: Readonly<
  Record<string, { field: string; what: string; code: ItemErrorCode }>
> = {
  item_master_item_group_id_fkey: {
    field: 'item_group_id',
    what: 'item group',
    code: ItemErrorCode.UNKNOWN_GROUP,
  },
  item_master_item_default_tax_id_fkey: {
    field: 'item_default_tax_id',
    what: 'tax rate (tax_rate_master)',
    code: ItemErrorCode.UNKNOWN_TAX_RATE,
  },
  item_master_item_base_unit_id_fkey: {
    field: 'item_base_unit_id',
    what: 'unit',
    code: ItemErrorCode.UNKNOWN_UNIT,
  },
  item_master_item_category_id_fkey: {
    field: 'item_category_id',
    what: 'item category',
    code: ItemErrorCode.UNKNOWN_CATEGORY,
  },
  item_master_item_company_id_fkey: {
    field: 'item_company_id',
    what: 'company',
    code: ItemErrorCode.UNKNOWN_COMPANY,
  },
  fk_item_track_preset: {
    field: 'item_track_preset_id',
    what: 'stock track preset',
    code: ItemErrorCode.UNKNOWN_TRACK_PRESET,
  },
  // Kit phase 1 A: Scrap of (20261129100000).
  fk_item_scrap_of: {
    field: 'item_scrap_of_item_id',
    what: 'item',
    code: ItemErrorCode.UNKNOWN_REFERENCE,
  },
  // Meat shop step 1: Count unit (20261223130000).
  fk_item_count_unit: {
    field: 'item_count_unit_id',
    what: 'unit',
    code: ItemErrorCode.UNKNOWN_UNIT,
  },
};
/**
 * What keeps an item from being deleted: stock that still exists (notes 70
 * C4), and — notes 137 D3 — documents and schemes that are still going to use
 * it: an open sale order or quotation, a promotion or loyalty scheme that is
 * not closed. Past, finished documents do not block; a soft delete keeps them
 * readable. Another item's packing list is checked beside these (an array
 * column, see softDeleteComposite). Kit phase 1 A (user 2026-11-28: refuse):
 * another live item's Made from that takes it as an input, any line or "or" row.
 * Each label is the {what} of its ITEM_IN_USE refusal (params what / count).
 */
export const ITEM_DELETE_REFERENCES: readonly LiveReference[] = [
  {
    table: 'stock.stock_balance',
    column: 'sbl_item_id',
    live: 'sbl_is_deleted = false AND (sbl_on_hand_qty <> 0 OR sbl_transit_in_qty <> 0)',
    label: 'stock holdings with quantity on hand or in transit',
  },
  {
    table: 'sales.sale_order_item',
    column: 'soi_item_id',
    live:
      "soi_is_deleted = false AND soi_line_status IN ('PENDING', 'PARTIAL') AND EXISTS (" +
      'SELECT 1 FROM sales.sale_order o WHERE o.so_id = soi_order_id AND o.so_is_deleted = false ' +
      "AND o.so_status IN ('DRAFT', 'CONFIRMED', 'PARTIAL'))",
    label: 'open sale order lines',
  },
  {
    table: 'sales.sale_quotation_item',
    column: 'sqi_item_id',
    live:
      'sqi_is_deleted = false AND EXISTS (' +
      'SELECT 1 FROM sales.sale_quotation q WHERE q.sq_id = sqi_quote_id AND q.sq_is_deleted = false ' +
      "AND q.sq_status IN ('DRAFT', 'SENT', 'ACCEPTED'))",
    label: 'open quotation lines',
  },
  {
    table: 'sales.promotion_scheme_item',
    column: 'pri_item_id',
    live:
      'pri_is_deleted = false AND EXISTS (' +
      'SELECT 1 FROM sales.promotion_scheme p WHERE p.prm_id = pri_prm_id AND p.prm_is_deleted = false ' +
      "AND p.prm_status <> 'CLOSED')",
    label: 'promotion scheme items',
  },
  {
    table: 'sales.promotion_scheme_slab',
    column: 'prs_free_item_id',
    live:
      'prs_is_deleted = false AND EXISTS (' +
      'SELECT 1 FROM sales.promotion_scheme p WHERE p.prm_id = prs_prm_id AND p.prm_is_deleted = false ' +
      "AND p.prm_status <> 'CLOSED')",
    label: 'promotion free-item slabs',
  },
  {
    table: 'sales.loyalty_scheme_slab',
    column: 'lss_item_id',
    live:
      'lss_is_deleted = false AND EXISTS (' +
      'SELECT 1 FROM sales.loyalty_scheme l WHERE l.lsc_id = lss_lsc_id AND l.lsc_is_deleted = false ' +
      "AND l.lsc_status <> 'CLOSED')",
    label: 'loyalty scheme slabs',
  },
  {
    table: 'sales.loyalty_scheme_gift',
    column: 'lsg_item_id',
    live:
      'lsg_is_deleted = false AND EXISTS (' +
      'SELECT 1 FROM sales.loyalty_scheme l WHERE l.lsc_id = lsg_lsc_id AND l.lsc_is_deleted = false ' +
      "AND l.lsc_status <> 'CLOSED')",
    label: 'loyalty gifts',
  },
  {
    table: 'inventory.item_recipe_input',
    column: 'iri_input_item_id',
    live:
      'iri_is_deleted = false AND iri_is_active = true AND EXISTS (' +
      'SELECT 1 FROM inventory.item_master m WHERE m.item_id = iri_item_id AND m.item_is_deleted = false)',
    label: MADE_FROM_USERS_WORDS,
  },
];
/** The {what} of ITEM_IN_USE for other items' packing lists (item_packing_item_ids). */
export const PACKING_LIST_USERS_WORDS = 'packing lists of other items';
/** The item's unique keys (notes 137 B5 / B6), and the codes a clash answers with. */
type ItemUniqueField = 'item_name_en' | 'item_code' | 'item_sku' | 'item_default_barcode';
type ItemUniqueKeys = {
  companyId: string | null;
  name: string | null;
  code: string | null;
  sku: string | null;
  barcode: string | null;
};
const SAVE_CLASH_CODES: Readonly<Record<ItemUniqueField, ItemErrorCode>> = {
  item_name_en: ItemErrorCode.NAME_TAKEN,
  item_code: ItemErrorCode.CODE_TAKEN,
  item_sku: ItemErrorCode.SKU_TAKEN,
  item_default_barcode: ItemErrorCode.BARCODE_TAKEN,
};
const RESTORE_CLASH_CODES: Readonly<Record<ItemUniqueField, ItemErrorCode>> = {
  item_name_en: ItemErrorCode.RESTORE_NAME_TAKEN,
  item_code: ItemErrorCode.RESTORE_CODE_TAKEN,
  item_sku: ItemErrorCode.RESTORE_SKU_TAKEN,
  item_default_barcode: ItemErrorCode.BARCODE_TAKEN,
};
/** Namespace of the advisory locks the unique-key check takes (see assertUniqueKeys). */
const UNIQUE_LOCK_NAMESPACE = 'inventory.item_master.unique';
/**
 * The gate in front of those locks: every save shares it, an import with more values than
 * MAX_IMPORT_VALUE_LOCKS takes it alone in place of a lock per value.
 */
const UNIQUE_GATE_NAMESPACE = 'inventory.item_master.unique.gate';
/** The server's whole lock table holds about 6,400 (max_locks_per_transaction 64 x 100 connections). */
export const MAX_IMPORT_VALUE_LOCKS = 2000;
/** The advisory lock keys of an item's unique values, sorted (one lock order for every save). */
export function uniqueLockKeys(
  keys: Partial<Record<'name' | 'code' | 'sku' | 'barcode', string | null>>,
): string[] {
  return (['name', 'code', 'sku', 'barcode'] as const)
    .map((kind) => [kind, keys[kind]?.trim().toLowerCase()] as const)
    .filter(([, value]) => !!value)
    .map(([kind, value]) => `${kind}:${value}`)
    .sort();
}
const MADE_AT_PRINT_NOTE = 'Made when a sticker was printed';
/** The second argument of saveComposite (Item Import plan rev 2, P1-S / II-03). */
export interface ItemCompositeSaveOptions {
  /**
   * The History note of a NEW item, in place of none on its revision row and "Item created"
   * on its audit row (Item Import: "Imported from <file>, row N"). An update ignores it.
   */
  auditNote?: string;
  /**
   * The save runs inside this transaction instead of its own (Item Import: one for the whole
   * file), after lockForImport in it.
   */
  importTx?: Prisma.TransactionClient;
}
@Injectable()
export class ItemsMasterService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLogService: AuditLogService,
    private readonly requestContextService: RequestContextService,
    private readonly itemUnitConversionService: ItemUnitConversionService,
    private readonly itemsPriceMasterService: ItemsPriceMasterService,
    private readonly itemsEanCodeMasterService: ItemsEanCodeMasterService,
    private readonly itemsReorderMasterService: ItemsReorderMasterService,
    private readonly itemMasterUpdateService: ItemMasterUpdateService,
    private readonly stockTrackPolicyService: StockTrackPolicyService,
    private readonly priceBucketService: PriceBucketService,
    // Optional: the hand-built services of the e2e specs leave it out (no HSN check there).
    @Optional() private readonly itemHsnCheck?: ItemHsnCheckService,
    // Kit phase 1 A — the Made from tab (recipe, bulk godowns, RP7). Optional for the same
    // hand-built specs: without it the card neither saves nor answers those rows.
    @Optional() private readonly itemRecipe?: ItemRecipeService,
  ) {}
  /**
   * @param tx When supplied, the write runs inside the caller's transaction
   * instead of opening its own (see saveComposite).
   */
  async save(saveItemDto: SaveItemDto, tx?: Prisma.TransactionClient): Promise<ItemPayload> {
    if (saveItemDto.item_id) {
      return (await this.updateItem(saveItemDto, tx)).payload;
    }
    return this.createItem(saveItemDto, tx);
  }
  /**
   * Saves an item together with its unit conversions, prices, EAN codes and
   * reorders in a single request. Each provided child collection is DIFF-SYNCED
   * against the item's existing rows by natural key: new rows are created,
   * matched rows are updated when a field differs, and existing rows absent
   * from the payload are soft-deleted (see ItemMasterUpdateService). Omitted
   * child arrays are left untouched. The parent item_id is always injected into
   * each child row.
   *
   * ATOMIC: the item and every child collection are written in ONE transaction,
   * in dependency order (unit-conversions -> prices -> EAN codes -> reorders).
   * Any failure — including an EAN/reorder row naming a unit the item has no
   * conversion row for — rolls the whole save back, item included.
   */
  async saveComposite(
    dto: SaveItemCompositeDto,
    options: ItemCompositeSaveOptions = {},
  ): Promise<ItemCompositePayload> {
    // Item master review point 1 (2026-11-23): the HSN against the GST list and the
    // company's digits, by inventory.hsn_check — before anything is written.
    // An import judged its whole file by the same rule before its transaction began.
    if (!options.importTx) {
      await this.itemHsnCheck?.assertHsn(dto);
    }
    // History step 2 (2026-11-21): the whole item BEFORE this save, read before
    // anything is touched — the revision row's "before" (null on a create).
    let before = dto.item_id
      ? await this.getComposite(dto.item_id, options.importTx).catch(() => null)
      : null;
    const save = async (tx: Prisma.TransactionClient): Promise<ItemCompositePayload> => {
      if (before && dto.item_id && dto.ean_ids_loaded) {
        // Barcode at print: nothing can be made on this item from here to the end of the save.
        // The keys the update checks are locked first, so two saves of one item never cross.
        await this.lockForBarcodes(
          tx,
          [dto.item_id],
          uniqueLockKeys({
            name: dto.item_name_en ?? before.item.item_name_en,
            code: dto.item_code ?? before.item.item_code,
            sku: dto.item_sku ?? before.item.item_sku,
            barcode: dto.item_default_barcode ?? before.item.item_default_barcode,
          }),
        );
        before = await this.getComposite(dto.item_id, tx).catch(() => null);
        dto = this.keepDefaultMadeSince(dto, before);
      }
      const saved = dto.item_id
        ? await this.updateItem(dto, tx, {
            childrenFollow: true,
            unitConversions: dto.unit_conversions,
          })
        : {
            payload: await this.createItem(dto, tx, options.auditNote ?? null, !!options.importTx),
            before: null,
          };
      const itemId = saved.payload.item_id;
      // A second barcode of the card may be one a running import is saving.
      const children = await withImportLockWait(tx, () =>
        this.itemMasterUpdateService.syncChildren(itemId, dto, tx),
      );
      // Kit phase 1 A (plan §6.1 / §6.3): the Made from rows and bulk godown rows, judged on the
      // item as saved — a refusal rolls the whole card back.
      const recipe = this.itemRecipe
        ? await this.itemRecipe.syncCardRecipe(tx, {
            itemId,
            before: saved.before
              ? {
                  itemStockPolicy: saved.before.itemStockPolicy,
                  itemDefaultTaxId: saved.before.itemDefaultTaxId,
                }
              : null,
            taxId: saved.payload.item_default_tax_id,
            recipeInputs: dto.recipe_inputs,
            bulkGodowns: dto.bulk_godowns,
            gstConfirmed: dto.item_recipe_gst_confirmed === true,
          })
        : { recipe_inputs: [], bulk_godowns: [] };
      // AFTER the price sync, not before: this save may both change the
      // tracking (preset, group) and remove the row that would otherwise
      // collide under it, and the payload is the final word on which rows
      // exist. Re-keying first would refuse a save whose end state is valid.
      if (await this.priceBucketService.rekeyItem(tx, itemId)) {
        children.prices = await this.itemsPriceMasterService.findByItemId(itemId, tx);
      }
      // RP7 (decision 28): a made item's price line with no cost takes the recipe cost.
      if (this.itemRecipe && (await this.itemRecipe.fillEmptyLineCosts(tx, itemId))) {
        children.prices = await this.itemsPriceMasterService.findByItemId(itemId, tx);
      }
      // Notes 140 C — read-only beside the prices the card just saved.
      const scheduled_prices = await this.itemsPriceMasterService.findScheduledByItemId(itemId, tx);
      // Notes 137 C3, against the rows this save leaves: the payload may have
      // moved the price rows along with the item.
      if (saved.before) {
        await this.assertCompanyMove(tx, saved.before, saved.payload.item_company_id);
      }
      const item = await this.alignBaseUnit(tx, saved.payload, dto, children.unit_conversions);
      const result = { item, ...children, scheduled_prices, ...recipe };
      await this.writeItemRevision(tx, before, result, dto.item_id ? null : (options.auditNote ?? null));
      return result;
    };
    return options.importTx
      ? save(options.importTx)
      : this.prisma.$transaction(save, COMPOSITE_TRANSACTION_OPTIONS);
  }

  /**
   * Item Import: every unique value of the file's items, locked before the first is saved and in
   * the order every save uses, so an import and a card save never cross. Up to
   * MAX_IMPORT_VALUE_LOCKS a lock per value (only a save of the same value waits); above it the
   * gate alone (every save of a name, code, SKU or barcode waits), since the server has no room
   * for a lock per value. The caller sets its own lock_timeout.
   */
  async lockForImport(tx: Prisma.TransactionClient, lockKeys: readonly string[]): Promise<void> {
    const keys = [...new Set(lockKeys)].sort();
    if (keys.length <= MAX_IMPORT_VALUE_LOCKS) {
      await this.lockUniqueKeys(tx, keys);
      return;
    }
    await tx.$queryRaw`
      SELECT count(pg_advisory_xact_lock(hashtext(${UNIQUE_GATE_NAMESPACE}), 0))::int AS locked`;
  }

  /**
   * Barcode at print. The save's own locks, in its order: the unique keys
   * (`barcode:<code>`, as uniqueLockKeys builds them), then the item rows by
   * id. NO KEY UPDATE: billing the item goes on.
   */
  async lockForBarcodes(
    tx: Prisma.TransactionClient,
    itemIds: readonly string[],
    lockKeys: readonly string[],
  ): Promise<void> {
    await this.lockUniqueKeys(tx, [...lockKeys].sort());
    await tx.$queryRaw`
      SELECT item_id FROM inventory.item_master
       WHERE item_id = ANY(${[...itemIds]}::uuid[])
       ORDER BY item_id
         FOR NO KEY UPDATE`;
  }

  /**
   * The card was opened before a sticker made the item's default barcode, so it does not know it.
   * An empty Barcode box is then not "remove it", and neither is what NexERP sends for an empty
   * box: its first barcode row, marked default. The made number stays the default. A default the
   * user typed (a new code on the unit the box stands for) wins, and so does a default the card
   * already showed.
   */
  private keepDefaultMadeSince(
    dto: SaveItemCompositeDto,
    stored: ItemCompositePayload | null,
  ): SaveItemCompositeDto {
    const loaded = new Set(dto.ean_ids_loaded?.map((id) => id.toLowerCase()));
    const made = stored?.ean_codes.find((row) => row.ean_is_default && !loaded.has(row.ean_id));
    const hadDefault = stored?.ean_codes.some(
      (row) => row.ean_is_default && loaded.has(row.ean_id),
    );
    if (!stored || !made || hadDefault) {
      return dto;
    }
    const sent = dto.ean_codes?.find((row) => row.ean_is_default);
    if (sent) {
      const code = sent.ean_code.trim().toUpperCase();
      const units = stored.unit_conversions;
      const sentUnitId = sent.ean_unit_id.toLowerCase();
      const unitId = units.find((row) => row.iuc_id === sentUnitId)?.iuc_unit_id ?? sentUnitId;
      const boxUnits = [made.ean_unit_id, units.find((row) => row.iuc_is_base_unit)?.iuc_unit_id];
      const typed =
        !stored.ean_codes.some(
          (row) => row.ean_id === sent.ean_id?.toLowerCase() || row.ean_code.trim().toUpperCase() === code,
        ) && boxUnits.includes(unitId);
      if (typed || code === made.ean_code) {
        return dto;
      }
    } else if (dto.item_default_barcode === undefined || dto.item_default_barcode?.trim()) {
      return dto;
    }
    return {
      ...dto,
      ...(dto.item_default_barcode !== undefined && { item_default_barcode: made.ean_code }),
      ean_codes: dto.ean_codes?.map((row) =>
        row.ean_is_default ? { ...row, ean_is_default: false } : row,
      ),
    };
  }

  /**
   * Barcode at print (plan 3.7 / 4.3): the new numbers of a Print list, inside the caller's
   * transaction and after lockForBarcodes. The default unit's number becomes the item's default,
   * and its Barcode box, when it has none; any other is an extra barcode. One History row per
   * number and one Item Revision per item. Set-based: a list of 500 costs what a list of 1 does.
   */
  async addBarcodesMadeAtPrint(
    tx: Prisma.TransactionClient,
    made: readonly { itemId: string; unitId: string; isDefaultUnit: boolean; barcode: string }[],
  ): Promise<void> {
    const stored = await this.revisionSources(tx, [...new Set(made.map((row) => row.itemId))]);
    const rows: NewItemEanCode[] = [];
    const defaults = new Map<string, string>();
    for (const { item, ean_codes } of stored) {
      let slNo = Math.max(0, ...ean_codes.map((row) => row.ean_sl_no));
      const hasDefault =
        !!item.item_default_barcode?.trim() || ean_codes.some((row) => row.ean_is_default);
      for (const row of made.filter(({ itemId }) => itemId === item.item_id)) {
        const eanIsDefault = row.isDefaultUnit && !hasDefault && !defaults.has(item.item_id);
        if (eanIsDefault) {
          defaults.set(item.item_id, row.barcode);
        }
        rows.push({
          eanItemId: item.item_id,
          eanUcUnitId: row.unitId,
          eanCode: row.barcode,
          eanSlNo: ++slNo,
          eanIsDefault,
        });
      }
    }
    const created = await this.itemsEanCodeMasterService.createMany(tx, rows, MADE_AT_PRINT_NOTE);
    await tx.$executeRaw`
      UPDATE inventory.item_master i
         SET item_default_barcode = d.barcode, item_modified_on = now(),
             item_modified_by = ${resolveActor(null, this.requestContextService.getUserId())}
        FROM unnest(${[...defaults.keys()]}::uuid[], ${[...defaults.values()]}::text[]) AS d (item_id, barcode)
       WHERE i.item_id = d.item_id`;

    const after = stored.map(
      (composite): ItemCompositePayload => ({
        ...composite,
        item: {
          ...composite.item,
          item_default_barcode:
            defaults.get(composite.item.item_id) ?? composite.item.item_default_barcode,
        },
        ean_codes: [
          ...composite.ean_codes,
          ...created
            .filter((row) => row.ean_item_id === composite.item.item_id)
            .sort((a, b) => a.ean_sl_no - b.ean_sl_no),
        ],
      }),
    );
    const named = (await this.resolveCompositeNames([...stored, ...after], tx)).map((composite) =>
      itemRevisionSnapshot(composite),
    );
    await this.auditLogService.logDocumentRevisions(
      stored.map(({ item }, index) =>
        this.itemRevision(named[index], named[stored.length + index], item, MADE_AT_PRINT_NOTE),
      ),
      tx,
    );
  }

  /** What an Item Revision holds of several items (getComposite without names, use and scheduled prices). */
  private async revisionSources(
    tx: Prisma.TransactionClient,
    itemIds: string[],
  ): Promise<ItemCompositePayload[]> {
    const items = await tx.itemMaster.findMany({
      where: { itemId: { in: itemIds }, itemIsDeleted: false },
      include: TRACK_PRESET_INCLUDE,
    });
    const units = await this.itemUnitConversionService.findByItemId(itemIds, tx);
    const prices = await this.itemsPriceMasterService.findByItemId(itemIds, tx);
    const eans = await this.itemsEanCodeMasterService.findByItemId(itemIds, tx);
    const reorders = await this.itemsReorderMasterService.findByItemId(itemIds, tx);
    const ids = items.map((item) => item.itemId);
    const recipes = await this.itemRecipe?.readCards(tx, ids);
    return items.map((item, index) => ({
      item: this.toPayload(item),
      unit_conversions: units.filter((row) => row.iuc_item_id === item.itemId),
      prices: prices.filter((row) => row.ipm_item_id === item.itemId),
      scheduled_prices: [],
      ean_codes: eans.filter((row) => row.ean_item_id === item.itemId),
      reorders: reorders.filter((row) => row.ir_item_id === item.itemId),
      ...(recipes?.[index] ?? { recipe_inputs: [], bulk_godowns: [] }),
    }));
  }

  /**
   * History step 2 (user 2026-11-21: "history as a revision, easy to track"):
   * ONE audit row per item save under "Item Revision" (screen 170), holding
   * the whole item before and after — header and every unit, price, barcode
   * and reorder row (item-revision.ts) — numbered per item (log_rev_no). In
   * the save's transaction, so a revision exists exactly when the save does.
   * A save that changed nothing writes none. The names are read from the
   * other masters, which this save does not touch.
   */
  private async writeItemRevision(
    tx: Prisma.TransactionClient,
    before: ItemCompositePayload | null,
    saved: ItemCompositePayload,
    auditNote: string | null = null,
  ): Promise<void> {
    // On this connection: a second one, while saves wait for each other, can empty the pool.
    const [named] = await this.resolveCompositeNames([saved], tx);
    const after = itemRevisionSnapshot(named);
    const was = before ? itemRevisionSnapshot(before) : null;
    if (sameRevision(was, after)) {
      return;
    }
    await this.auditLogService.logDocumentRevision(
      this.itemRevision(was, after, saved.item, auditNote),
      tx,
    );
  }

  private itemRevision(
    before: ItemRevisionSnapshot | null,
    after: ItemRevisionSnapshot,
    item: ItemPayload,
    auditNote: string | null,
  ): LogDocumentRevisionInput {
    return {
      screenName: ITEM_REVISION_SCREEN_NAME,
      tableName: ITEM_REVISION_TABLE,
      docId: item.item_id,
      displayName: item.item_name_en,
      before,
      after,
      branchId: item.item_branch_id ?? null,
      // Item Import plan rev 2 P1-S (II-03): "Imported from <file>, row N" on the History row.
      ...(auditNote ? { notes: auditNote } : {}),
    };
  }
  async getById(
    itemId: string,
    client: Prisma.TransactionClient = this.prisma,
  ): Promise<ItemPayload> {
    const record = await client.itemMaster.findFirst({
      where: {
        itemId,
        itemIsDeleted: false,
      },
      include: TRACK_PRESET_INCLUDE,
    });
    if (!record) {
      throwInventoryNotFound<ItemErrorDetail>(
        'Item not found',
        'item_id',
        `No active item found with id ${itemId}`,
        ItemErrorCode.NOT_FOUND,
      );
    }
    return this.toPayload(record);
  }
  /**
   * Fetches an item together with all of its non-deleted child collections
   * (unit conversions, prices, EAN codes and reorders) by item id. Throws
   * NotFound when the item does not exist or is deleted; child collections come
   * back as empty arrays when the item has none. `client`: a caller already in
   * a transaction reads on its own connection.
   */
  async getComposite(
    itemId: string,
    client: Prisma.TransactionClient = this.prisma,
  ): Promise<ItemCompositePayload> {
    const item = await this.getById(itemId, client);
    const [unit_conversions, prices, scheduled_prices, ean_codes, reorders, inUse, recipe] =
      await Promise.all([
        this.itemUnitConversionService.findByItemId(itemId, client),
        this.itemsPriceMasterService.findByItemId(itemId, client),
        this.itemsPriceMasterService.findScheduledByItemId(itemId, client),
        this.itemsEanCodeMasterService.findByItemId(itemId, client),
        this.itemsReorderMasterService.findByItemId(itemId, client),
        unitRowsInUse(client, itemId),
        this.itemRecipe
          ? this.itemRecipe.readCard(client, itemId)
          : Promise.resolve({ recipe_inputs: [], bulk_godowns: [] }),
      ]);
    const [named] = await this.resolveCompositeNames(
      [{ item, unit_conversions, prices, scheduled_prices, ean_codes, reorders, ...recipe }],
      client,
    );
    // Item master review 11-20 Q2 — which unit rows are used, and by what: the
    // card's confirm names it before a re-pick (allowed either way since
    // 2026-11-21, user: "allow to change").
    return {
      ...named,
      item: { ...named.item, item_units_in_use: inUse.itemUsed },
      unit_conversions: named.unit_conversions.map((row) => {
        const lock = rowUnitLock(inUse, row);
        return { ...row, iuc_in_use: lock.locked, iuc_used_by: [...lock.usedBy] };
      }),
    };
  }
  /**
   * Enriches the composite payload with human-readable names for every
   * resolvable foreign-key id. Names are attached as flat sibling `*_name`
   * fields alongside the ids (matching the customer/supplier convention); the
   * ids are preserved. Reference tables are batch-loaded — one query per table
   * over the deduped id set — and resolved by id regardless of soft-delete, so a
   * name still shows even if the master was later deleted. Columns with no
   * master table (item_company_category_id, item_mfgr_id, item_barcode_sticker_id)
   * are not resolved. Every child row belongs to this item, so their
   * `*_item_name` echoes reuse the parent item name without an extra query.
   *
   * ipm_uc_unit_id, ean_unit_id and ir_unit_id store an iuc_id rather than a
   * unit_id, so each is resolved by hopping through the item's conversion rows
   * and the response rewrites the column to that underlying unit_id — callers
   * see a unit-master id, and update accepts either form back (see
   * ItemMasterUpdateService.resolveUnitConversionId). A row whose conversion
   * has since been soft-deleted cannot be resolved, so it keeps its stored
   * iuc_id and names to null.
   */
  private async resolveCompositeNames(
    composites: ItemCompositePayload[],
    client: Prisma.TransactionClient,
  ): Promise<ItemCompositePayload[]> {
    const items = composites.map((composite) => composite.item);
    const unit_conversions = composites.flatMap((composite) => composite.unit_conversions);
    const ean_codes = composites.flatMap((composite) => composite.ean_codes);
    const reorders = composites.flatMap((composite) => composite.reorders);
    // Notes 140 C — scheduled prices are named exactly like today's.
    const prices = composites.flatMap((composite) => [
      ...composite.prices,
      ...composite.scheduled_prices,
    ]);
    const collect = (...ids: (string | null | undefined)[]): string[] =>
      Array.from(new Set(ids.filter((id): id is string => !!id)));
    const unitIdByConversionId = new Map(unit_conversions.map((r) => [r.iuc_id, r.iuc_unit_id]));
    const conversionUnitId = (iucId: string | null | undefined): string | null =>
      iucId ? (unitIdByConversionId.get(iucId) ?? null) : null;
    const companyIds = collect(
      ...items.map((item) => item.item_company_id),
      ...prices.map((r) => r.ipm_company_id),
    );
    const branchIds = collect(
      ...items.map((item) => item.item_branch_id),
      ...prices.map((r) => r.ipm_branch_id),
      ...reorders.map((r) => r.ir_branch_id),
    );
    const unitIds = collect(
      ...items.map((item) => item.item_base_unit_id),
      // Meat shop step 1: the count unit.
      ...items.map((item) => item.item_count_unit_id),
      ...unit_conversions.flatMap((r) => [r.iuc_unit_id, r.iuc_base_unit_id]),
      ...prices.map((r) => conversionUnitId(r.ipm_uc_unit_id)),
      ...ean_codes.map((r) => conversionUnitId(r.ean_unit_id)),
      ...reorders.map((r) => conversionUnitId(r.ir_unit_id)),
    );
    const godownIds = collect(
      ...prices.map((r) => r.ipm_godown_id),
      ...reorders.map((r) => r.ir_godown_id),
    );
    const groupIds = collect(...items.map((item) => item.item_group_id));
    const categoryIds = collect(...items.map((item) => item.item_category_id));
    const brandIds = collect(...items.map((item) => item.item_brand_id));
    const sectionIds = collect(...items.map((item) => item.item_section_id));
    const supplierIds = collect(...items.map((item) => item.item_supplier_id));
    const custGroupIds = collect(...items.map((item) => item.item_cust_group));
    const taxIds = collect(...items.map((item) => item.item_default_tax_id));
    // Sticker printing S-P1: the item card's Sticker design (a print_template).
    const stickerIds = collect(...items.map((item) => item.item_barcode_sticker_id));
    // Kit phase 1 A: Scrap of.
    const scrapOfIds = collect(...items.map((item) => item.item_scrap_of_item_id));
    const [
      companies,
      branches,
      units,
      godowns,
      groups,
      categories,
      brands,
      sections,
      suppliers,
      custGroups,
      taxes,
      stickerDesigns,
      scrapOfItems,
    ] = await Promise.all([
      companyIds.length
        ? client.company.findMany({
            where: { compId: { in: companyIds } },
            select: { compId: true, compName: true },
          })
        : [],
      branchIds.length
        ? client.branchMaster.findMany({
            where: { brId: { in: branchIds } },
            select: { brId: true, brName: true },
          })
        : [],
      unitIds.length
        ? client.unit.findMany({
            where: { unit_id: { in: unitIds } },
            select: { unit_id: true, unit_name: true },
          })
        : [],
      godownIds.length
        ? client.godownLocation.findMany({
            where: { gdlId: { in: godownIds } },
            select: { gdlId: true, gdlName: true },
          })
        : [],
      groupIds.length
        ? client.itemGroupMaster.findMany({
            where: { itgId: { in: groupIds } },
            select: { itgId: true, itgName: true },
          })
        : [],
      categoryIds.length
        ? client.categoryMaster.findMany({
            where: { categoryId: { in: categoryIds } },
            select: { categoryId: true, categoryName: true },
          })
        : [],
      brandIds.length
        ? client.itemBrandMaster.findMany({
            where: { brand_id: { in: brandIds } },
            select: { brand_id: true, brand_name: true },
          })
        : [],
      sectionIds.length
        ? client.itemSectionMaster.findMany({
            where: { secId: { in: sectionIds } },
            select: { secId: true, secName: true },
          })
        : [],
      supplierIds.length
        ? client.supplier.findMany({
            where: { supId: { in: supplierIds } },
            select: { supId: true, supName: true },
          })
        : [],
      custGroupIds.length
        ? client.custGroup.findMany({
            where: { cgrId: { in: custGroupIds } },
            select: { cgrId: true, cgrName: true },
          })
        : [],
      // item_default_tax_id is a FK to tax_rate_master (20260912110000); the
      // retired item_tax_master holds none of these ids, which is why the name
      // always came back null (notes 67 B2).
      taxIds.length
        ? client.taxRateMaster.findMany({
            where: { taxId: { in: taxIds } },
            select: { taxId: true, taxName: true },
          })
        : [],
      stickerIds.length
        ? client.printTemplate.findMany({
            where: { ptlId: { in: stickerIds } },
            select: { ptlId: true, ptlName: true },
          })
        : [],
      scrapOfIds.length
        ? client.itemMaster.findMany({
            where: { itemId: { in: scrapOfIds } },
            select: { itemId: true, itemNameEn: true },
          })
        : [],
    ]);
    const companyName = new Map(companies.map((r) => [r.compId, r.compName]));
    const branchName = new Map(branches.map((r) => [r.brId, r.brName]));
    const unitName = new Map(units.map((r) => [r.unit_id, r.unit_name]));
    const godownName = new Map(godowns.map((r) => [r.gdlId, r.gdlName]));
    const groupName = new Map(groups.map((r) => [r.itgId, r.itgName]));
    const categoryName = new Map(categories.map((r) => [r.categoryId, r.categoryName]));
    const brandName = new Map(brands.map((r) => [r.brand_id, r.brand_name]));
    const sectionName = new Map(sections.map((r) => [r.secId, r.secName]));
    const supplierName = new Map(suppliers.map((r) => [r.supId, r.supName]));
    const custGroupName = new Map(custGroups.map((r) => [r.cgrId, r.cgrName]));
    const taxName = new Map(taxes.map((r) => [r.taxId, r.taxName]));
    const stickerDesignName = new Map(stickerDesigns.map((r) => [r.ptlId, r.ptlName]));
    const scrapOfName = new Map(scrapOfItems.map((r) => [r.itemId, r.itemNameEn]));
    const nameOf = <T>(map: Map<string, T>, id: string | null | undefined): T | null =>
      id ? (map.get(id) ?? null) : null;
    const namePrice = <T extends ItemPricePayload>(r: T): T => {
      const unitId = conversionUnitId(r.ipm_uc_unit_id);
      return {
        ...r,
        ipm_company_name: nameOf(companyName, r.ipm_company_id),
        ipm_branch_name: nameOf(branchName, r.ipm_branch_id),
        ipm_uc_unit_id: unitId ?? r.ipm_uc_unit_id,
        ipm_unit_name: nameOf(unitName, unitId),
        ipm_godown_name: nameOf(godownName, r.ipm_godown_id),
      };
    };
    return composites.map((composite) => ({
      item: {
        ...composite.item,
        item_company_name: nameOf(companyName, composite.item.item_company_id),
        item_branch_name: nameOf(branchName, composite.item.item_branch_id),
        item_group_name: nameOf(groupName, composite.item.item_group_id),
        item_category_name: nameOf(categoryName, composite.item.item_category_id),
        item_brand_name: nameOf(brandName, composite.item.item_brand_id),
        item_section_name: nameOf(sectionName, composite.item.item_section_id),
        item_supplier_name: nameOf(supplierName, composite.item.item_supplier_id),
        item_cust_group_name: nameOf(custGroupName, composite.item.item_cust_group),
        item_base_unit_name: nameOf(unitName, composite.item.item_base_unit_id),
        item_default_tax_name: nameOf(taxName, composite.item.item_default_tax_id),
        item_barcode_sticker_name: nameOf(
          stickerDesignName,
          composite.item.item_barcode_sticker_id,
        ),
        item_scrap_of_item_name: nameOf(scrapOfName, composite.item.item_scrap_of_item_id),
        item_count_unit_name: nameOf(unitName, composite.item.item_count_unit_id),
      },
      unit_conversions: composite.unit_conversions.map((r) => ({
        ...r,
        iuc_unit_name: nameOf(unitName, r.iuc_unit_id),
        iuc_base_unit_name: nameOf(unitName, r.iuc_base_unit_id),
      })),
      prices: composite.prices.map(namePrice),
      scheduled_prices: composite.scheduled_prices.map(namePrice),
      ean_codes: composite.ean_codes.map((r) => {
        const unitId = conversionUnitId(r.ean_unit_id);
        return {
          ...r,
          ean_unit_id: unitId ?? r.ean_unit_id,
          ean_unit_name: nameOf(unitName, unitId),
        };
      }),
      reorders: composite.reorders.map((r) => {
        const unitId = conversionUnitId(r.ir_unit_id);
        return {
          ...r,
          ir_branch_name: nameOf(branchName, r.ir_branch_id),
          ir_unit_id: unitId ?? r.ir_unit_id,
          ir_unit_name: nameOf(unitName, unitId),
          ir_godown_name: nameOf(godownName, r.ir_godown_id),
        };
      }),
      // Kit phase 1 A: named by their own reader (ItemRecipeService.readCard).
      recipe_inputs: composite.recipe_inputs ?? [],
      bulk_godowns: composite.bulk_godowns ?? [],
    }));
  }
  async listForBulkLoad(params: {
    itemCompanyId?: string;
    itemBranchId?: string;
    godownId?: string;
    itemGroupId?: string;
    itemBrandId?: string;
    itemSectionId?: string;
    itemCategoryId?: string;
    limit?: number;
    uiTableId?: string;
    uiColumnId?: string;
  }): Promise<BulkLoadItemPayload[]> {
    // A blank company or branch on an item means SHARED (notes 73): a
    // company's load takes its own items plus the shared ones, a branch's its
    // own plus the company-wide ones — never another company's or branch's.
    // Until notes 73 both were strict, so a branch-scoped load left out every
    // company-wide item and a company-scoped one every shared item.
    const scope: Prisma.ItemMasterWhereInput[] = [];
    if (params.itemCompanyId) {
      scope.push({ OR: [{ itemCompanyId: params.itemCompanyId }, { itemCompanyId: null }] });
    }
    if (params.itemBranchId) {
      scope.push({ OR: [{ itemBranchId: params.itemBranchId }, { itemBranchId: null }] });
    }
    const where: Prisma.ItemMasterWhereInput = {
      itemIsDeleted: false,
      itemIsActive: true,
      ...(scope.length ? { AND: scope } : {}),
      ...(params.itemGroupId ? { itemGroupId: params.itemGroupId } : {}),
      ...(params.itemBrandId ? { itemBrandId: params.itemBrandId } : {}),
      ...(params.itemSectionId ? { itemSectionId: params.itemSectionId } : {}),
      ...(params.itemCategoryId ? { itemCategoryId: params.itemCategoryId } : {}),
    };
    const items = await this.prisma.itemMaster.findMany({
      where,
      include: {
        prices: {
          // Headline rows only: the bulk load shows one price per item, and
          // an MRP bucket row is not it (plan-nestjs-one-price-table.md).
          where: { ipmIsDeleted: false, ipmBucketMrp: null, ipmBucketSp: null },
          orderBy: [
            { itemUnitConversion: { iucIsDefaultUnit: 'desc' } },
            { ipmSlNo: 'asc' },
            { itemUnitConversion: { iucUnitSlno: 'asc' } },
            { ipmId: 'asc' },
          ],
          // ipm_uc_unit_id is a FK to item_unit_conversion, so the unit itself
          // and the default-unit flag are one hop further out.
          include: { itemUnitConversion: { include: { unit: true } }, godown: true },
        },
      },
      orderBy: { itemNameEn: 'asc' },
      take: params.limit ?? 500,
    });
    if (items.length === 0) return [];
    const taxIds = Array.from(
      new Set(items.map((i) => i.itemDefaultTaxId).filter((id): id is string => id !== null)),
    );
    // tax_rate_master, the table item_default_tax_id points at — see
    // resolveCompositeNames. One rate serves sale and purchase alike.
    const taxRecords =
      taxIds.length > 0
        ? await this.prisma.taxRateMaster.findMany({
            where: { taxId: { in: taxIds }, taxIsDeleted: false },
          })
        : [];
    const taxById = new Map(taxRecords.map((t) => [t.taxId, t]));
    return items.map((item): BulkLoadItemPayload => {
      const p =
        (params.godownId
          ? item.prices.find((r) => r.ipmGodownId === params.godownId)
          : undefined) ??
        item.prices.find((r) => r.itemUnitConversion.iucIsDefaultUnit) ??
        item.prices[0] ??
        null;
      const tax = item.itemDefaultTaxId ? (taxById.get(item.itemDefaultTaxId) ?? null) : null;
      // A hint read off the item's OWN flags, not the resolved stock track
      // policy: since notes 68 an item with no preset follows its group's
      // policy, and for such an item the two can disagree.
      const trackingType =
        item.itemBatchConfig === 1
          ? 'MRP'
          : item.itemBatchConfig === 2 || item.itemIsBatchBased || item.itemIsExpiryItem
            ? 'BATCH'
            : 'NONE';
      return {
        item_id: item.itemId,
        item_name: item.itemNameEn,
        item_code: item.itemCode,
        item_default_barcode: item.itemDefaultBarcode,
        item_base_unit_id: item.itemBaseUnitId,
        item_batch_config: item.itemBatchConfig,
        price_master_id: p?.ipmId ?? null,
        // Consumers key stock and lookups off a real unit_id, so publish the
        // unit behind the price row's conversion, not the iuc_id it stores.
        unit_id: p?.itemUnitConversion.iucUnitId ?? item.itemBaseUnitId ?? null,
        unit_name: p?.itemUnitConversion.unit.unit_name ?? null,
        base_unit_id: p?.itemUnitConversion.iucBaseUnitId ?? item.itemBaseUnitId ?? null,
        godown_id: p?.ipmGodownId ?? null,
        godown_name: p?.godown?.gdlName ?? null,
        to_base_factor: toNumber(p?.itemUnitConversion.iucToBaseFactor ?? 0) || 1,
        cost_price: toNumber(p?.ipmCostPrice ?? 0),
        cost_wot: toNumber(p?.ipmCostWot ?? 0),
        mrp: toNumber(p?.ipmMaxPrice ?? 0),
        min_price: toNumber(p?.ipmMinPrice ?? 0),
        sales_price_a: toNumber(p?.ipmSalesPriceA ?? 0),
        sales_price_b: toNumber(p?.ipmSalesPriceB ?? 0),
        sales_price_c: toNumber(p?.ipmSalesPriceC ?? 0),
        sales_price_d: toNumber(p?.ipmSalesPriceD ?? 0),
        price_a_wot: toNumber(p?.ipmPriceAWot ?? 0),
        price_b_wot: toNumber(p?.ipmPriceBWot ?? 0),
        price_c_wot: toNumber(p?.ipmPriceCWot ?? 0),
        price_d_wot: toNumber(p?.ipmPriceDWot ?? 0),
        price_a_markup: toNumber(p?.ipmPriceAMarkupPerc ?? 0),
        price_b_markup: toNumber(p?.ipmPriceBMarkupPerc ?? 0),
        price_c_markup: toNumber(p?.ipmPriceCMarkupPerc ?? 0),
        price_d_markup: toNumber(p?.ipmPriceDMarkupPerc ?? 0),
        profit_type: p?.ipmProfitType ?? null,
        round_off: toNumber(p?.ipmRoundOff ?? 0),
        tax_id: item.itemDefaultTaxId ?? null,
        tax_name: tax?.taxName ?? null,
        tax_perc: toNumber(tax?.taxRatePerc ?? 0),
        // tax_cess_basis: NONE | PERCENT | PER_UNIT | BOTH.
        cess_type: tax?.taxCessBasis ?? 'NONE',
        cess_perc: toNumber(tax?.taxCessPerc ?? 0),
        cess_per_unit: toNumber(tax?.taxCessPerUnit ?? 0),
        tracking_type: trackingType,
      };
    });
  }
  /**
   * Soft-deletes an item and, in the SAME transaction, every live child row
   * (unit conversions, prices, EAN codes, reorders) and its derived stock track
   * policy. An item that is already deleted is a 409, not a restore: this used
   * to be a toggle, so a second DELETE brought the item back (notes 50 #5).
   *
   * The item's itemModifiedOn becomes the deletion instant and every child is
   * stamped at or after it in this transaction — restoreComposite reads that
   * instant to tell the rows deleted WITH the item from rows an earlier save
   * had removed on purpose.
   */
  async softDeleteComposite(itemId: string): Promise<ItemCompositeDeleteResult> {
    return this.prisma.$transaction(async (tx) => {
      const existing = await this.findItemForDeleteState(tx, itemId);
      if (existing.itemIsDeleted) {
        throwInventoryConflict<ItemErrorDetail>('Item is already deleted', [
          {
            field: 'item_id',
            code: ItemErrorCode.ALREADY_DELETED,
            message: `${existing.itemNameEn} is already deleted. POST /items/restore brings it back.`,
          },
        ]);
      }
      // Notes 70 C4 — an item with stock on hand (or on its way to a branch)
      // is not deleted: it would vanish from every picker while the holding
      // stays valued and unsellable. Past transactions do not block — a soft
      // delete keeps them readable — only stock that still exists, and (notes
      // 137 D3) open documents, live schemes and other items' packing lists.
      // Kit P1 A review (fix batch 11-28): ONE refusal, one errors[] entry per reason that
      // holds, in the list's order (the packing lists last), each with params { what, count }
      // for its wording row. A client words the first.
      const used = (await countLiveReferences(tx, ITEM_DELETE_REFERENCES, itemId)).filter(
        (ref) => ref.count > 0,
      );
      const packers = await tx.itemMaster.findMany({
        where: { itemIsDeleted: false, itemPackingItemIds: { has: itemId } },
        select: { itemNameEn: true },
      });
      if (used.length || packers.length) {
        const inUse = (what: string, count: number, message: string) => ({
          field: 'item_id',
          code: ItemErrorCode.IN_USE,
          message,
          params: { what, count },
        });
        const names = packers.map((row) => row.itemNameEn);
        throwInventoryConflict<ItemErrorDetail & { params: { what: string; count: number } }>(
          'This item is still in use',
          [
            ...used.map((ref) =>
              inUse(
                ref.label,
                ref.count,
                `Used by ${ref.count} ${ref.label}. Re-point or delete those first; a deleted item ` +
                  'would vanish from every picker while they keep using it.',
              ),
            ),
            ...(names.length
              ? [
                  inUse(
                    PACKING_LIST_USERS_WORDS,
                    names.length,
                    `Packed into ${names.slice(0, 5).join(', ')}${names.length > 5 ? ` and ${names.length - 5} more` : ''}. ` +
                      'Take it out of their packing lists first.',
                  ),
                ]
              : []),
          ],
        );
      }
      const item = await this.setItemDeleted(tx, existing, true);
      const [unitConversionIds, priceIds, eanCodeIds, reorderIds] = await Promise.all([
        tx.itemUnitConversion
          .findMany({ where: { iucItemId: itemId, iucIsDeleted: false }, select: { iucId: true } })
          .then((rows) => rows.map((row) => row.iucId)),
        tx.itemPriceMaster
          .findMany({ where: { ipmItemId: itemId, ipmIsDeleted: false }, select: { ipmId: true } })
          .then((rows) => rows.map((row) => row.ipmId)),
        tx.itemEanCode
          .findMany({ where: { eanItemId: itemId, eanIsDeleted: false }, select: { eanId: true } })
          .then((rows) => rows.map((row) => row.eanId)),
        tx.itemReorder
          .findMany({ where: { irItemId: itemId, irIsDeleted: false }, select: { irId: true } })
          .then((rows) => rows.map((row) => row.irId)),
      ]);
      const children = await this.toggleChildren(tx, {
        unitConversionIds,
        priceIds,
        eanCodeIds,
        reorderIds,
      });
      await this.stockTrackPolicyService.retireForItem(itemId, tx);
      // Kit phase 1 A (user 2026-11-28): a deleted made item takes its own Made from rows and
      // bulk godown rows with it, stamped at or after the item's deletion instant (restore
      // brings them back by that instant, fix batch 2 Q1).
      await this.itemRecipe?.retireForItem(tx, itemId);
      return { item, ...children };
    }, COMPOSITE_TRANSACTION_OPTIONS);
  }
  /**
   * Restores a soft-deleted item and ONLY the child rows deleted with it: those
   * soft-deleted at or after the item's deletion instant (its itemModifiedOn,
   * which nothing can move while the item is deleted). Rows an earlier save
   * removed — an old base unit, a replaced EAN — stay deleted; the old toggle
   * brought every one of them back (notes 67 B4). The derived stock track
   * policy is re-derived. One transaction: a restored name or EAN code that
   * another live item has taken since is a 409 and nothing is restored.
   * Kit phase 1 A fix batch 2 (Q1): a made item's Made from and bulk godown
   * rows come back by the same rule (reviveForItem), so its next save passes.
   */
  async restoreComposite(itemId: string): Promise<ItemCompositeDeleteResult> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const existing = await this.findItemForDeleteState(tx, itemId);
        if (!existing.itemIsDeleted) {
          throwInventoryConflict<ItemErrorDetail>('Item is not deleted', [
            {
              field: 'item_id',
              code: ItemErrorCode.NOT_DELETED,
              message: `${existing.itemNameEn} is not deleted; there is nothing to restore.`,
            },
          ]);
        }
        // Notes 137 B6 — the shared-vs-company half of the unique keys is not
        // in any index, so a restore checks it the way a save does.
        await this.assertUniqueKeys(
          tx,
          existing.itemId,
          {
            companyId: existing.itemCompanyId,
            name: existing.itemNameEn,
            code: existing.itemCode,
            sku: existing.itemSku,
            barcode: existing.itemDefaultBarcode,
          },
          RESTORE_CLASH_CODES,
        );
        const deletedOn = existing.itemModifiedOn;
        const [unitConversionIds, priceIds, eanCodeIds, reorderIds] = await Promise.all([
          tx.itemUnitConversion
            .findMany({
              where: { iucItemId: itemId, iucIsDeleted: true, iucUpdatedOn: { gte: deletedOn } },
              select: { iucId: true },
            })
            .then((rows) => rows.map((row) => row.iucId)),
          tx.itemPriceMaster
            .findMany({
              where: { ipmItemId: itemId, ipmIsDeleted: true, ipmUpdatedOn: { gte: deletedOn } },
              select: { ipmId: true },
            })
            .then((rows) => rows.map((row) => row.ipmId)),
          tx.itemEanCode
            .findMany({
              where: { eanItemId: itemId, eanIsDeleted: true, eanModifiedOn: { gte: deletedOn } },
              select: { eanId: true },
            })
            .then((rows) => rows.map((row) => row.eanId)),
          tx.itemReorder
            .findMany({
              where: { irItemId: itemId, irIsDeleted: true, irModifiedOn: { gte: deletedOn } },
              select: { irId: true },
            })
            .then((rows) => rows.map((row) => row.irId)),
        ]);
        const item = await this.setItemDeleted(tx, existing, false);
        const children = await this.toggleChildren(tx, {
          unitConversionIds,
          priceIds,
          eanCodeIds,
          reorderIds,
        });
        // Fix batch 2 Q1 (user 2026-11-28): the made item's Made from and bulk godown rows that
        // the delete retired come back the same way (soft-deleted at or after deletedOn); a
        // one-level break since is a 409 and nothing is restored (ItemRecipeService.reviveForItem).
        await this.itemRecipe?.reviveForItem(tx, itemId, deletedOn);
        const restored = await tx.itemMaster.findFirstOrThrow({ where: { itemId } });
        await this.stockTrackPolicyService.syncFromItem(restored, tx);
        // The group's policy may have changed while the item was deleted, so
        // the restored prices are re-keyed under the policy in force now, as a
        // save would (notes 137 D2).
        await this.priceBucketService.rekeyItem(tx, itemId);
        return { item, ...children };
      }, COMPOSITE_TRANSACTION_OPTIONS);
    } catch (error: unknown) {
      if (isUniqueConstraintError(error)) {
        const constraint = violatedConstraintOf(error) ?? '';
        throwInventoryConflict<ItemErrorDetail>('Item cannot be restored', [
          /item_name/.test(constraint)
            ? {
                field: 'item_name_en',
                code: ItemErrorCode.RESTORE_NAME_TAKEN,
                message: 'Another live item now has this name. Rename one of them, then restore.',
              }
            : /item_code/.test(constraint)
              ? {
                  field: 'item_code',
                  code: ItemErrorCode.RESTORE_CODE_TAKEN,
                  message: 'Another live item now has this code. Change one of them, then restore.',
                }
              : /item_sku/.test(constraint)
                ? {
                    field: 'item_sku',
                    code: ItemErrorCode.RESTORE_SKU_TAKEN,
                    message:
                      'Another live item now has this SKU. Change one of them, then restore.',
                  }
                : /ean_code/.test(constraint)
                  ? {
                      field: 'ean_codes',
                      code: ItemErrorCode.RESTORE_EAN_TAKEN,
                      message:
                        'An EAN code of this item now belongs to another live item. Remove it there, then restore.',
                    }
                  : {
                      field: 'item_id',
                      code: ItemErrorCode.RESTORE_CLASH,
                      message: 'A row of this item now clashes with a live row elsewhere.',
                    },
        ]);
      }
      // ex_ipm_overlap: a restored price row overlaps one written since — a
      // 409, not the 500 it used to be (notes 137 D2).
      if (isExclusionConstraintError(error)) {
        throwInventoryConflict<ItemErrorDetail>('Item cannot be restored', [
          {
            field: 'prices',
            code: ItemErrorCode.RESTORE_CLASH,
            message:
              'A price row of this item overlaps a live price row of the same company, branch, unit and MRP. Delete one of them, then restore.',
          },
        ]);
      }
      throw error;
    }
  }
  private async findItemForDeleteState(
    tx: Prisma.TransactionClient,
    itemId: string,
  ): Promise<ItemMaster> {
    const existing = await tx.itemMaster.findFirst({ where: { itemId } });
    if (!existing) {
      throwInventoryNotFound<ItemErrorDetail>(
        'Item not found',
        'item_id',
        `No item found with id ${itemId}`,
        ItemErrorCode.NOT_FOUND,
      );
    }
    return existing;
  }
  /** Flips the item row (guarded against a concurrent flip) and writes its audit row. */
  private async setItemDeleted(
    tx: Prisma.TransactionClient,
    existing: ItemMaster,
    deleted: boolean,
  ): Promise<{ item_id: string; deleted: boolean }> {
    const modifiedOn = new Date();
    const modifiedBy = this.requestContextService.getUserId() ?? DEFAULT_ACTOR;
    const result = await tx.itemMaster.updateMany({
      where: { itemId: existing.itemId, itemIsDeleted: !deleted },
      data: { itemIsDeleted: deleted, itemModifiedOn: modifiedOn, itemModifiedBy: modifiedBy },
    });
    if (result.count === 0) {
      throwInventoryConflict<ItemErrorDetail>('Item changed', [
        {
          field: 'item_id',
          code: ItemErrorCode.CHANGED_CONCURRENTLY,
          message: 'The item was deleted or restored by someone else just now. Reload it.',
        },
      ]);
    }
    await this.auditLogService.logEntityChange(
      {
        action: deleted ? 'cancel' : 'update',
        tableName: ITEM_TABLE_NAME,
        screenName: ITEM_AUDIT_SCREEN_NAME,
        screenType: 'master',
        pk: existing.itemId,
        displayName: existing.itemNameEn,
        originalRecord: this.toPayload(existing),
        modifiedRecord: this.toPayload({
          ...existing,
          itemIsDeleted: deleted,
          itemModifiedOn: modifiedOn,
          itemModifiedBy: modifiedBy,
        }),
        userId: modifiedBy,
        notes: deleted ? 'Item soft deleted' : 'Item restored',
      },
      tx,
    );
    return { item_id: existing.itemId, deleted };
  }
  /** Flips the named child rows through their own services, on the caller's transaction. */
  private async toggleChildren(
    tx: Prisma.TransactionClient,
    ids: {
      unitConversionIds: string[];
      priceIds: string[];
      eanCodeIds: string[];
      reorderIds: string[];
    },
  ): Promise<Omit<ItemCompositeDeleteResult, 'item'>> {
    // Sequential, not Promise.all: one transaction is one connection, and the
    // EAN service re-checks the single-default rule against the other rows.
    const unit_conversions = ids.unitConversionIds.length
      ? await this.itemUnitConversionService.toggleDelete(ids.unitConversionIds, tx)
      : [];
    const prices = ids.priceIds.length
      ? await this.itemsPriceMasterService.toggleDelete(ids.priceIds, tx)
      : [];
    const ean_codes = ids.eanCodeIds.length
      ? await this.itemsEanCodeMasterService.toggleDelete(ids.eanCodeIds, tx)
      : [];
    const reorders = ids.reorderIds.length
      ? await this.itemsReorderMasterService.toggleDelete(ids.reorderIds, tx)
      : [];
    return { unit_conversions, prices, ean_codes, reorders };
  }
  private async createItem(
    saveItemDto: SaveItemDto,
    tx?: Prisma.TransactionClient,
    /** The import's row note in place of "Item created" (Item Import P1-S). */
    auditNote: string | null = null,
    /** Item Import: lockForImport already holds this item's unique values. */
    locksHeld = false,
  ): Promise<ItemPayload> {
    const itemNameEn = saveItemDto.item_name_en?.trim();
    if (!itemNameEn) {
      throwInventoryBadRequest<ItemErrorDetail>('Validation failed', [
        {
          field: 'item_name_en',
          code: ItemErrorCode.NAME_REQUIRED,
          message: 'item_name_en is required',
        },
      ]);
    }
    const companyId = saveItemDto.item_company_id ?? null;
    const now = new Date();
    // The token's user, never the payload's item_created_by (notes 137 C2):
    // a body could name anyone.
    const createdBy = resolveActor(null, this.requestContextService.getUserId());
    const data: Prisma.ItemMasterUncheckedCreateInput = {
      itemCompanyId: companyId,
      itemNameEn,
      itemGroupId: saveItemDto.item_group_id,
      itemBaseUnitId: saveItemDto.item_base_unit_id ?? null,
      itemPackingItemIds: saveItemDto.item_packing_item_ids ?? [],
      itemCreatedOn: now,
      itemCreatedBy: createdBy,
    };
    this.applyOptionalFields(data, saveItemDto);
    // Kit phase 1 A: Scrap rate / Scrap of only on a Scrap item (before ck_item_scrap_fields).
    this.itemRecipe?.assertScrapFields({
      itemId: null,
      itemName: itemNameEn,
      isScrap: saveItemDto.item_is_scrap === true,
      scrapRate: saveItemDto.item_scrap_rate,
      scrapOfItemId: saveItemDto.item_scrap_of_item_id,
    });
    // Meat shop step 1: Count with weight (before ck_item_count_*). No key sent = the defaults.
    const countFields = resolveItemCountFields(saveItemDto, null);
    this.applyCountFields(data, countFields);
    const create = async (client: Prisma.TransactionClient) => {
      await this.assertBranchOfCompany(client, companyId, saveItemDto.item_branch_id ?? null);
      await this.inheritClassDefaults(client, data, saveItemDto);
      await this.assertReferencesLive(client, saveItemDto, null, countFields);
      await this.assertStickerDesign(client, saveItemDto, null, companyId);
      await this.assertUniqueKeys(
        client,
        null,
        {
          companyId,
          name: itemNameEn,
          code: saveItemDto.item_code ?? null,
          sku: saveItemDto.item_sku ?? null,
          barcode: saveItemDto.item_default_barcode ?? null,
        },
        SAVE_CLASH_CODES,
        locksHeld,
      );
      const created = await client.itemMaster.create({ data, include: TRACK_PRESET_INCLUDE });
      // Same transaction as the item: an item never exists without the policy
      // that says how its stock is keyed, and neither is written if the other
      // fails.
      await this.stockTrackPolicyService.syncFromItem(created, client);
      const payload = this.toPayload(created);
      await this.auditLogService.logEntityChange(
        {
          action: 'New',
          tableName: ITEM_TABLE_NAME,
          screenName: ITEM_AUDIT_SCREEN_NAME,
          screenType: 'master',
          pk: payload.item_id,
          displayName: payload.item_name_en,
          originalRecord: null,
          modifiedRecord: payload,
          userId: createdBy,
          notes: auditNote ?? 'Item created',
        },
        client,
      );
      return payload;
    };
    try {
      return tx ? await create(tx) : await this.prisma.$transaction(create);
    } catch (error: unknown) {
      this.handleWriteError(error);
      throw error;
    }
  }
  /**
   * Notes 73 C — a branch belongs to exactly one company, so an item scoped to
   * a branch must name that branch's company. A blank company shares the item
   * with every company; "every company, but only this one company's branch"
   * means nothing. 400 on item_branch_id for a branch without a company, a
   * branch that does not exist, or another company's branch.
   */
  private async assertBranchOfCompany(
    client: Prisma.TransactionClient,
    companyId: string | null,
    branchId: string | null,
  ): Promise<void> {
    if (!branchId) {
      return;
    }
    const refuse = (code: ItemErrorCode, message: string): never =>
      throwInventoryBadRequest<ItemErrorDetail>('Validation failed', [
        { field: 'item_branch_id', code, message },
      ]);
    if (!companyId) {
      return refuse(
        ItemErrorCode.BRANCH_NEEDS_COMPANY,
        "An item with a branch must name that branch's company: set item_company_id, or clear " +
          'item_branch_id to share the item with every company',
      );
    }
    const branch = await client.branchMaster.findFirst({
      where: { brId: branchId },
      select: { brCompId: true, brName: true },
    });
    if (!branch) {
      return refuse(ItemErrorCode.UNKNOWN_BRANCH, `No branch found with id ${branchId}`);
    }
    if (branch.brCompId !== companyId) {
      return refuse(
        ItemErrorCode.BRANCH_OTHER_COMPANY,
        `${branch.brName} belongs to another company, not to item_company_id`,
      );
    }
  }
  /**
   * Notes 70 D3: a NEW item takes the default tax, HSN and base unit of its
   * group — or, where the group names none, of its category — for each of the
   * three its payload leaves blank (omitted, null or ""). An explicit value
   * always wins, and an update never inherits: a default is where an item
   * starts, not a rule it keeps following.
   *
   * A default that points at a deleted or inactive tax rate or unit is skipped,
   * not copied — it must never turn into a 400 against a field the caller did
   * not send — and so is an HSN longer than item_hsn_code holds. The base unit
   * is left alone when the payload carries unit conversions: those rows are the
   * item's own answer about its units, and a group unit beside them could
   * disagree with them.
   */
  private async inheritClassDefaults(
    client: Prisma.TransactionClient,
    data: Prisma.ItemMasterUncheckedCreateInput,
    dto: SaveItemDto,
  ): Promise<void> {
    const wantsTax = !data.itemDefaultTaxId;
    const wantsHsn = !data.itemHsnCode?.trim();
    const wantsUnit =
      !data.itemBaseUnitId && !(dto as SaveItemCompositeDto).unit_conversions?.length;
    if (!wantsTax && !wantsHsn && !wantsUnit) {
      return;
    }
    const group = await client.itemGroupMaster.findUnique({
      where: { itgId: data.itemGroupId },
      select: { itgDefaultTaxId: true, itgDefaultHsn: true, itgDefaultUomId: true },
    });
    const category = data.itemCategoryId
      ? await client.categoryMaster.findUnique({
          where: { categoryId: data.itemCategoryId },
          select: {
            categoryDefaultTaxId: true,
            categoryDefaultHsn: true,
            categoryDefaultUomId: true,
          },
        })
      : null;
    // Group first, then category, field by field.
    const taxIds = [group?.itgDefaultTaxId, category?.categoryDefaultTaxId].filter(
      (id): id is string => !!id,
    );
    const unitIds = [group?.itgDefaultUomId, category?.categoryDefaultUomId].filter(
      (id): id is string => !!id,
    );
    if (wantsTax && taxIds.length) {
      const live = await client.taxRateMaster.findMany({
        where: { taxId: { in: taxIds }, taxIsActive: true, taxIsDeleted: false },
        select: { taxId: true },
      });
      const liveIds = new Set(live.map((row) => row.taxId));
      const taxId = taxIds.find((id) => liveIds.has(id));
      if (taxId) data.itemDefaultTaxId = taxId;
    }
    if (wantsHsn) {
      const hsn = [group?.itgDefaultHsn, category?.categoryDefaultHsn]
        .map((code) => code?.trim())
        .find((code) => !!code && code.length <= ITEM_HSN_MAX_LENGTH);
      if (hsn) data.itemHsnCode = hsn;
    }
    if (wantsUnit && unitIds.length) {
      const live = await client.unit.findMany({
        where: { unit_id: { in: unitIds }, unit_is_active: true, unit_is_deleted: false },
        select: { unit_id: true },
      });
      const liveIds = new Set(live.map((row) => row.unit_id));
      const unitId = unitIds.find((id) => liveIds.has(id));
      if (unitId) data.itemBaseUnitId = unitId;
    }
  }
  /**
   * @param options.childrenFollow true when saveComposite syncs the child rows
   *   after this update: it then re-derives the price buckets under the policy
   *   this save leaves in force (plan-nestjs-one-price-table.md §4.3) and runs
   *   the company-move check (notes 137 C3) itself, against the rows the sync
   *   leaves. A plain update does both here.
   * @returns the saved item, and the row as it stood before the save.
   */
  private async updateItem(
    saveItemDto: SaveItemDto,
    tx?: Prisma.TransactionClient,
    options: {
      childrenFollow: boolean;
      /** The composite save's rows, synced right after the item (saveComposite). */
      unitConversions?: SaveItemCompositeDto['unit_conversions'];
    } = { childrenFollow: false },
  ): Promise<{ payload: ItemPayload; before: ItemMaster }> {
    const itemId = saveItemDto.item_id!;
    const itemNameEn = saveItemDto.item_name_en?.trim();
    if (!itemNameEn) {
      throwInventoryBadRequest<ItemErrorDetail>('Validation failed', [
        {
          field: 'item_name_en',
          code: ItemErrorCode.NAME_REQUIRED,
          message: 'item_name_en cannot be empty',
        },
      ]);
    }
    const update = async (client: Prisma.TransactionClient) => {
      const existing = await client.itemMaster.findFirst({
        where: {
          itemId,
          itemIsDeleted: false,
        },
      });
      if (!existing) {
        throwInventoryNotFound<ItemErrorDetail>(
          'Item not found',
          'item_id',
          `No active item found with id ${itemId}`,
          ItemErrorCode.NOT_FOUND,
        );
      }
      // AN UPDATE WRITES WHAT THE PAYLOAD STATES. An omitted key keeps the
      // stored value — undefined is "leave it" to Prisma — and only an explicit
      // null clears one. Company and base unit used to be written `?? null`
      // (and the packing list `?? []`, in applyOptionalFields), so any client
      // that did not echo them wiped them (notes 50 #1, re-found in notes 67).
      const data: Prisma.ItemMasterUncheckedUpdateInput = {
        itemNameEn,
        itemGroupId: saveItemDto.item_group_id,
        itemModifiedOn: new Date(),
        // The token's user, never the payload's item_modified_by (notes 137 C2).
        itemModifiedBy: resolveActor(null, this.requestContextService.getUserId()),
      };
      // null clears the company — the item is then SHARED by every company —
      // and omitted keeps it. item_company_id was an OptionalUuid, which reads
      // null as "not sent", so an item could never be made shared again
      // (notes 137 A2).
      if (saveItemDto.item_company_id !== undefined) {
        data.itemCompanyId = saveItemDto.item_company_id ?? null;
      }
      // Notes 73 C, against what the item will hold after this save. An update
      // that states neither key leaves an existing row as it is.
      if (saveItemDto.item_company_id !== undefined || saveItemDto.item_branch_id !== undefined) {
        await this.assertBranchOfCompany(
          client,
          saveItemDto.item_company_id !== undefined
            ? (saveItemDto.item_company_id ?? null)
            : existing.itemCompanyId,
          saveItemDto.item_branch_id !== undefined
            ? (saveItemDto.item_branch_id ?? null)
            : existing.itemBranchId,
        );
      }
      // Notes 138 — once the item has a base row, the header's base unit is that
      // row's, whatever was sent: a different unit is refused, and a blank or
      // stale header is put right. Without one, the payload's value stands
      // until the first unit rows are saved (alignBaseUnit).
      const base = (await this.itemUnitConversionService.findByItemId(itemId, client)).find(
        (row) => row.iuc_is_base_unit,
      );
      if (base) {
        const sent = saveItemDto.item_base_unit_id;
        // Item master review 11-20 Q2: the composite save may re-pick the base
        // row's unit on the same row; the header follows it (allowed whether
        // the item is used or not since 2026-11-21).
        const rePicked = options.childrenFollow
          ? baseRowRePick(base, options.unitConversions)
          : null;
        if (sent && sent !== base.iuc_unit_id && sent !== rePicked) {
          refuseBaseUnitChange(
            ItemErrorCode.BASE_UNIT_LOCKED,
            'item_base_unit_id',
            `item_base_unit_id stays ${base.iuc_unit_id}, the unit of the item's base row.`,
          );
        }
        data.itemBaseUnitId = rePicked ?? base.iuc_unit_id;
      } else if (saveItemDto.item_base_unit_id !== undefined) {
        data.itemBaseUnitId = saveItemDto.item_base_unit_id ?? null;
      }
      this.applyOptionalFields(data, saveItemDto);
      // Kit phase 1 A: the Scrap fields as this save leaves them (an omitted key keeps its value).
      this.itemRecipe?.assertScrapFields({
        itemId,
        itemName: itemNameEn,
        isScrap:
          saveItemDto.item_is_scrap !== undefined
            ? saveItemDto.item_is_scrap === true
            : existing.itemIsScrap,
        scrapRate:
          saveItemDto.item_scrap_rate !== undefined
            ? saveItemDto.item_scrap_rate
            : existing.itemScrapRate,
        scrapOfItemId:
          saveItemDto.item_scrap_of_item_id !== undefined
            ? saveItemDto.item_scrap_of_item_id
            : existing.itemScrapOfItemId,
      });
      // Meat shop step 1: Count with weight as this save leaves it. None of the four keys
      // sent (an older desktop) = null = nothing written, the stored values stay.
      const countFields = resolveItemCountFields(saveItemDto, existing);
      this.applyCountFields(data, countFields);
      await this.assertReferencesLive(client, saveItemDto, existing, countFields);
      await this.assertStickerDesign(
        client,
        saveItemDto,
        existing,
        saveItemDto.item_company_id !== undefined
          ? (saveItemDto.item_company_id ?? null)
          : existing.itemCompanyId,
      );
      const after = <T>(sent: T | undefined, stored: T): T => (sent !== undefined ? sent : stored);
      await this.assertUniqueKeys(
        client,
        itemId,
        this.changedUniqueKeys(existing, {
          companyId: after(saveItemDto.item_company_id, existing.itemCompanyId),
          name: itemNameEn,
          code: after(saveItemDto.item_code, existing.itemCode),
          sku: after(saveItemDto.item_sku, existing.itemSku),
          barcode: after(saveItemDto.item_default_barcode, existing.itemDefaultBarcode),
        }),
        SAVE_CLASH_CODES,
      );
      const updated = await client.itemMaster.update({
        where: {
          itemId,
        },
        data,
        include: TRACK_PRESET_INCLUDE,
      });
      // Refreshes the derived policy from the saved row — a no-op write when
      // nothing the policy cares about changed, and left alone entirely when an
      // admin has hand-authored the policy for this item.
      await this.stockTrackPolicyService.syncFromItem(updated, client);
      // A new preset or group can change which price dimensions are buckets.
      // Every live price row of the item is re-keyed in this transaction, and
      // two that would become one are refused with both named.
      if (!options.childrenFollow) {
        await this.priceBucketService.rekeyItem(client, itemId);
        await this.assertCompanyMove(client, existing, updated.itemCompanyId);
      }
      const payload = this.toPayload(updated);
      await this.auditLogService.logEntityChange(
        {
          action: 'update',
          tableName: ITEM_TABLE_NAME,
          screenName: ITEM_AUDIT_SCREEN_NAME,
          screenType: 'master',
          pk: itemId,
          displayName: payload.item_name_en,
          originalRecord: this.toPayload(existing),
          modifiedRecord: payload,
          userId:
            payload.item_modified_by ?? this.requestContextService.getUserId() ?? DEFAULT_ACTOR,
          notes: 'Item updated',
          // Item master review 11-20 (Q12 step 1): a card save that changed only
          // unit / price / barcode / reorder rows wrote an empty "Item updated"
          // row each time; those rows have their own history lines.
          skipWhenUnchanged: true,
        },
        client,
      );
      return { payload, before: existing };
    };
    try {
      return tx ? await update(tx) : await this.prisma.$transaction(update);
    } catch (error: unknown) {
      this.handleWriteError(error);
      throw error;
    }
  }
  /**
   * The keys an update must re-check: those whose value — or whose company —
   * this save changes. A key nobody touches is left alone, so data stored
   * before notes 137 never blocks an unrelated edit; null skips a key.
   */
  private changedUniqueKeys(existing: ItemMaster, next: ItemUniqueKeys): ItemUniqueKeys {
    const same = (a: string | null, b: string | null) =>
      (a ?? '').trim().toLowerCase() === (b ?? '').trim().toLowerCase();
    const companyMoved = next.companyId !== existing.itemCompanyId;
    const keep = (value: string | null, stored: string | null) =>
      companyMoved || !same(value, stored) ? value : null;
    return {
      companyId: next.companyId,
      name: keep(next.name, existing.itemNameEn),
      code: keep(next.code, existing.itemCode),
      sku: keep(next.sku, existing.itemSku),
      barcode: same(next.barcode, existing.itemDefaultBarcode) ? null : next.barcode,
    };
  }
  /**
   * Notes 137 B5 / B6 — the user's rule (2026-10-21): name, code and SKU are
   * unique among the LIVE items of one company, in any case, and a shared item
   * (no company) clashes with every company's items. The same-company half is
   * also held by uq_item_name_en_company_ci / uq_item_code_company_ci /
   * uq_item_sku_company_ci; the shared-vs-company half is in no index, so it
   * is checked here, after an advisory lock per value that serialises two
   * saves of the same name (lowered, company-free, so a shared and a company
   * item contend too). The header barcode must not be another live item's EAN
   * code or header barcode. A null key is not checked.
   */
  private async assertUniqueKeys(
    client: Prisma.TransactionClient,
    selfId: string | null,
    keys: ItemUniqueKeys,
    codes: Readonly<Record<ItemUniqueField, ItemErrorCode>>,
    locksHeld = false,
  ): Promise<void> {
    const norm = (value: string | null) => value?.trim().toLowerCase() || null;
    const name = norm(keys.name);
    const code = norm(keys.code);
    const sku = norm(keys.sku);
    const barcode = norm(keys.barcode);
    const lockKeys = uniqueLockKeys(keys);
    if (!lockKeys.length) {
      return;
    }
    if (!locksHeld) {
      await this.lockUniqueKeys(client, lockKeys);
    }
    const clashes = await client.$queryRaw<Array<{ field: ItemUniqueField; holder: string }>>`
      WITH peer AS (
        SELECT item_id, item_name_en, item_code, item_sku, item_default_barcode
          FROM inventory.item_master
         WHERE item_is_deleted = false
           AND item_id IS DISTINCT FROM ${selfId}::uuid
           AND (${keys.companyId}::uuid IS NULL OR item_company_id IS NULL
                OR item_company_id = ${keys.companyId}::uuid)
      )
      SELECT 'item_name_en' AS field, item_name_en AS holder FROM peer
       WHERE ${name}::text IS NOT NULL AND lower(item_name_en) = ${name}::text
      UNION ALL
      SELECT 'item_code', item_name_en FROM peer
       WHERE ${code}::text IS NOT NULL AND lower(item_code) = ${code}::text
      UNION ALL
      SELECT 'item_sku', item_name_en FROM peer
       WHERE ${sku}::text IS NOT NULL AND lower(item_sku) = ${sku}::text
      UNION ALL
      SELECT 'item_default_barcode', m.item_name_en
        FROM inventory.item_master m
       WHERE ${barcode}::text IS NOT NULL AND m.item_is_deleted = false
         AND m.item_id IS DISTINCT FROM ${selfId}::uuid
         AND (lower(m.item_default_barcode) = ${barcode}::text
              OR EXISTS (SELECT 1 FROM inventory.item_ean_codes e
                          WHERE e.ean_item_id = m.item_id AND e.ean_is_deleted = false
                            AND upper(e.ean_code) = upper(${barcode}::text)))
    `;
    if (!clashes.length) {
      return;
    }
    const what: Record<ItemUniqueField, string> = {
      item_name_en: 'name',
      item_code: 'code',
      item_sku: 'SKU',
      item_default_barcode: 'barcode',
    };
    throwInventoryConflict<ItemErrorDetail>(
      'Item already exists',
      clashes.map((clash) => ({
        field: clash.field,
        code: codes[clash.field],
        message:
          clash.field === 'item_default_barcode'
            ? `${clash.holder} already scans with this barcode.`
            : `${clash.holder} already has this ${what[clash.field]} (letters compared in any ` +
              'case). Names, codes and SKUs are unique within a company, and a shared item ' +
              "shares them with every company's items.",
      })),
    );
  }
  /** The gate, then the values. An import holds them until its commit (withImportLockWait). */
  private async lockUniqueKeys(client: Prisma.TransactionClient, keys: string[]): Promise<void> {
    // CASE: the values are locked only once the gate is passed.
    await withImportLockWait(
      client,
      () => client.$queryRaw`
        SELECT CASE WHEN (SELECT count(pg_advisory_xact_lock_shared(hashtext(${UNIQUE_GATE_NAMESPACE}), 0))) = 1
                    THEN (SELECT count(pg_advisory_xact_lock(hashtext(${UNIQUE_LOCK_NAMESPACE}), hashtext(k)))::int
                            FROM unnest(${keys}::text[]) AS k)
                    END AS locked`,
    );
  }
  /**
   * Notes 137 B9 — every master the item names must be live and active when
   * this save CHOOSES it: brand, section, supplier and customer group have no
   * foreign key at all, and the ones that do (group, category, unit, tax,
   * preset) let a deleted or inactive row through. A value the save leaves as
   * it was is not re-checked, so a master retired since never blocks an edit.
   * item_mfgr_id, item_company_category_id and item_barcode_sticker_id have no
   * master table and are not checked.
   */
  private async assertReferencesLive(
    client: Prisma.TransactionClient,
    dto: SaveItemDto,
    existing: ItemMaster | null,
    /** Meat shop step 1: the count-with-weight columns as the save leaves them (null = not sent). */
    countFields: ItemCountState | null = null,
  ): Promise<void> {
    type State = { deleted: boolean; active: boolean } | null;
    const checks: Array<{
      field: string;
      value: string | null | undefined;
      stored: string | null | undefined;
      unknown: ItemErrorCode;
      what: string;
      load: (id: string) => Promise<State>;
    }> = [
      {
        field: 'item_group_id',
        value: dto.item_group_id,
        stored: existing?.itemGroupId,
        unknown: ItemErrorCode.UNKNOWN_GROUP,
        what: 'item group',
        load: async (id) => {
          const row = await client.itemGroupMaster.findUnique({
            where: { itgId: id },
            select: { itgIsDeleted: true, itgIsActive: true },
          });
          return row && { deleted: row.itgIsDeleted, active: row.itgIsActive };
        },
      },
      {
        field: 'item_category_id',
        value: dto.item_category_id,
        stored: existing?.itemCategoryId,
        unknown: ItemErrorCode.UNKNOWN_CATEGORY,
        what: 'item category',
        load: async (id) => {
          const row = await client.categoryMaster.findUnique({
            where: { categoryId: id },
            select: { categoryIsDeleted: true, categoryIsActive: true },
          });
          return row && { deleted: row.categoryIsDeleted, active: row.categoryIsActive };
        },
      },
      {
        field: 'item_base_unit_id',
        value: dto.item_base_unit_id,
        stored: existing?.itemBaseUnitId,
        unknown: ItemErrorCode.UNKNOWN_UNIT,
        what: 'unit',
        load: async (id) => {
          const row = await client.unit.findUnique({
            where: { unit_id: id },
            select: { unit_is_deleted: true, unit_is_active: true },
          });
          return row && { deleted: row.unit_is_deleted, active: row.unit_is_active };
        },
      },
      // Meat shop step 1: the count unit, as the save leaves it (empty on an unticked item).
      {
        field: 'item_count_unit_id',
        value: countFields?.itemCountUnitId,
        stored: existing?.itemCountUnitId,
        unknown: ItemErrorCode.UNKNOWN_UNIT,
        what: 'unit',
        load: async (id) => {
          const row = await client.unit.findUnique({
            where: { unit_id: id },
            select: { unit_is_deleted: true, unit_is_active: true },
          });
          return row && { deleted: row.unit_is_deleted, active: row.unit_is_active };
        },
      },
      {
        field: 'item_default_tax_id',
        value: dto.item_default_tax_id,
        stored: existing?.itemDefaultTaxId,
        unknown: ItemErrorCode.UNKNOWN_TAX_RATE,
        what: 'tax rate',
        load: async (id) => {
          const row = await client.taxRateMaster.findUnique({
            where: { taxId: id },
            select: { taxIsDeleted: true, taxIsActive: true },
          });
          return row && { deleted: row.taxIsDeleted, active: row.taxIsActive };
        },
      },
      {
        field: 'item_track_preset_id',
        value: dto.item_track_preset_id,
        stored: existing?.itemTrackPresetId,
        unknown: ItemErrorCode.UNKNOWN_TRACK_PRESET,
        what: 'stock track preset',
        load: async (id) => {
          const row = await client.stockTrackPreset.findUnique({
            where: { sptId: id },
            select: { sptIsDeleted: true, sptIsActive: true },
          });
          return row && { deleted: row.sptIsDeleted, active: row.sptIsActive };
        },
      },
      {
        field: 'item_brand_id',
        value: dto.item_brand_id,
        stored: existing?.itemBrandId,
        unknown: ItemErrorCode.UNKNOWN_BRAND,
        what: 'item brand',
        load: async (id) => {
          const row = await client.itemBrandMaster.findUnique({
            where: { brand_id: id },
            select: { brand_is_deleted: true, brand_is_active: true },
          });
          return row && { deleted: row.brand_is_deleted, active: row.brand_is_active };
        },
      },
      {
        field: 'item_section_id',
        value: dto.item_section_id,
        stored: existing?.itemSectionId,
        unknown: ItemErrorCode.UNKNOWN_SECTION,
        what: 'item section',
        load: async (id) => {
          const row = await client.itemSectionMaster.findUnique({
            where: { secId: id },
            select: { secIsDeleted: true, secIsActive: true },
          });
          return row && { deleted: row.secIsDeleted, active: row.secIsActive };
        },
      },
      {
        field: 'item_supplier_id',
        value: dto.item_supplier_id,
        stored: existing?.itemSupplierId,
        unknown: ItemErrorCode.UNKNOWN_SUPPLIER,
        what: 'supplier',
        load: async (id) => {
          const row = await client.supplier.findUnique({
            where: { supId: id },
            select: { supIsDeleted: true, supIsActive: true },
          });
          return row && { deleted: row.supIsDeleted, active: row.supIsActive };
        },
      },
      {
        field: 'item_cust_group',
        value: dto.item_cust_group,
        stored: existing?.itemCustGroup,
        unknown: ItemErrorCode.UNKNOWN_CUST_GROUP,
        what: 'customer group',
        load: async (id) => {
          const row = await client.custGroup.findUnique({
            where: { cgrId: id },
            select: { cgrIsDeleted: true, cgrIsActive: true },
          });
          return row && { deleted: row.cgrIsDeleted, active: row.cgrIsActive };
        },
      },
    ];
    for (const check of checks) {
      const id = check.value;
      if (!id || id === check.stored) {
        continue;
      }
      const state = await check.load(id);
      if (!state) {
        throwInventoryBadRequest<ItemErrorDetail>('Invalid relation reference', [
          {
            field: check.field,
            code: check.unknown,
            message: `${check.field} does not name an existing ${check.what}`,
          },
        ]);
      }
      if (state.deleted || !state.active) {
        const why = state.deleted ? 'deleted' : 'inactive';
        throwInventoryBadRequest<ItemErrorDetail & { params: { state: string } }>('Invalid relation reference', [
          {
            field: check.field,
            code: ItemErrorCode.REFERENCE_RETIRED,
            message: `The ${check.what} ${id} is ${why}. Choose a live one.`,
            params: { state: why },
          },
        ]);
      }
    }
  }
  /**
   * Sticker printing S-P1 (plan §7.3): the item card's "Sticker design".
   * When set and CHANGED it must be a live, active, published label design
   * (Item / Pack / Shelf label purpose, with a label sheet) that is shipped or
   * of the item's company — any company's when the item is shared (company
   * NULL). The same rows dropdown 81 offers. An unchanged value is not
   * re-checked, so a design retired since never blocks an edit; null clears.
   */
  private async assertStickerDesign(
    client: Prisma.TransactionClient,
    dto: SaveItemDto,
    existing: ItemMaster | null,
    companyId: string | null,
  ): Promise<void> {
    const id = dto.item_barcode_sticker_id;
    if (!id || id === existing?.itemBarcodeStickerId) {
      return;
    }
    const rows = await client.$queryRaw<{ ok: number }[]>`
      SELECT 1 AS ok
        FROM public.print_template t
        JOIN public.print_purpose p ON p.ppo_id = t.ptl_purpose_id
        JOIN public.print_template_version v ON v.ptv_id = t.ptl_published_rev_id
       WHERE t.ptl_id = ${id}::uuid
         AND t.ptl_is_deleted = false
         AND t.ptl_is_active = true
         AND p.ppo_is_deleted = false
         AND p.ppo_code IN ('ITEM_LABEL', 'PACK_LABEL', 'SHELF_LABEL')
         AND v.ptv_status = 'PUBLISHED'
         AND v.ptv_is_deleted = false
         AND v.ptv_label_width_mm IS NOT NULL
         AND (t.ptl_company_id IS NULL
              OR ${companyId}::uuid IS NULL
              OR t.ptl_company_id = ${companyId}::uuid)`;
    if (rows.length === 0) {
      throwUnprocessable<ItemErrorDetail>('Invalid sticker design', [
        {
          field: 'item_barcode_sticker_id',
          code: ItemErrorCode.STICKER_DESIGN_INVALID,
          message:
            `item_barcode_sticker_id ${id} is not a live, published label design (Item / Pack / ` +
            "Shelf label) that is shipped or of this item's company",
        },
      ]);
    }
  }
  /**
   * Notes 137 C3 — an item that moves INTO a company (from shared, or from
   * another company) must not leave stock or prices behind in a company that
   * can no longer see it. A move to shared only widens who sees the item and
   * is never refused; neither is a save that keeps the company.
   */
  private async assertCompanyMove(
    client: Prisma.TransactionClient,
    before: ItemMaster,
    companyId: string | null,
  ): Promise<void> {
    if (!companyId || companyId === before.itemCompanyId) {
      return;
    }
    const [row] = await client.$queryRaw<Array<{ stock_rows: number; price_rows: number }>>`
      SELECT
        (SELECT count(*)::int FROM stock.stock_balance b
          WHERE b.sbl_item_id = ${before.itemId}::uuid AND b.sbl_is_deleted = false
            AND (b.sbl_on_hand_qty <> 0 OR b.sbl_transit_in_qty <> 0)
            AND b.sbl_company_id <> ${companyId}::uuid) AS stock_rows,
        (SELECT count(*)::int FROM inventory.item_price_master p
           LEFT JOIN public.branch_master br ON br.br_id = p.ipm_branch_id
          WHERE p.ipm_item_id = ${before.itemId}::uuid AND p.ipm_is_deleted = false
            AND (p.ipm_company_id <> ${companyId}::uuid
                 OR br.br_comp_id <> ${companyId}::uuid)) AS price_rows
    `;
    const parts = [
      row?.stock_rows ? `${row.stock_rows} stock holding(s) with quantity` : null,
      row?.price_rows ? `${row.price_rows} price row(s)` : null,
    ].filter((part): part is string => part !== null);
    if (parts.length) {
      throwInventoryConflict<ItemErrorDetail>('The item cannot move to this company', [
        {
          field: 'item_company_id',
          code: ItemErrorCode.COMPANY_MOVE_BLOCKED,
          message:
            `Another company still holds ${parts.join(' and ')} of this item. ` +
            'Clear them there first, or keep the item shared.',
        },
      ]);
    }
  }
  /**
   * Notes 137 B7 — the header's base unit and the conversion row marked
   * iuc_is_base_unit are one fact stated twice. A save that names a header
   * unit other than the base row's is refused; a blank header (not sent, or
   * null — 322 items on the dev box carried one beside a base row) is filled
   * from the base row. Only checked when this save sends either.
   *
   * Notes 138 A2: an item that already had a base row took its header from
   * that row in updateItem, so what is decided here is the FIRST save of the
   * base row — a create, or the first unit rows of an item that had none —
   * whose base row then sets the header.
   */
  private async alignBaseUnit(
    tx: Prisma.TransactionClient,
    item: ItemPayload,
    dto: SaveItemCompositeDto,
    syncedConversions: Array<{ iuc_unit_id: string; iuc_is_base_unit: boolean }>,
  ): Promise<ItemPayload> {
    if (dto.item_base_unit_id === undefined && dto.unit_conversions === undefined) {
      return item;
    }
    const conversions =
      dto.unit_conversions !== undefined
        ? syncedConversions
        : await this.itemUnitConversionService.findByItemId(item.item_id, tx);
    const base = conversions.find((row) => row.iuc_is_base_unit);
    if (!base || base.iuc_unit_id === item.item_base_unit_id) {
      return item;
    }
    if (dto.item_base_unit_id) {
      throwInventoryBadRequest<ItemErrorDetail>('Validation failed', [
        {
          field: 'item_base_unit_id',
          code: ItemErrorCode.BASE_UNIT_MISMATCH,
          message: `item_base_unit_id must be ${base.iuc_unit_id}, the unit of the item's base unit conversion row.`,
        },
      ]);
    }
    const updated = await tx.itemMaster.update({
      where: { itemId: item.item_id },
      data: { itemBaseUnitId: base.iuc_unit_id },
      include: TRACK_PRESET_INCLUDE,
    });
    return this.toPayload(updated);
  }
  /** Meat shop step 1: the four count-with-weight columns; null = none sent = nothing written. */
  private applyCountFields(
    data: Prisma.ItemMasterUncheckedCreateInput | Prisma.ItemMasterUncheckedUpdateInput,
    countFields: ItemCountState | null,
  ): void {
    if (!countFields) {
      return;
    }
    data.itemCountWithWeight = countFields.itemCountWithWeight;
    data.itemCountUnitId = countFields.itemCountUnitId;
    data.itemCountMinKg = countFields.itemCountMinKg;
    data.itemCountMaxKg = countFields.itemCountMaxKg;
  }
  /**
   * `hasOwnProperty` is true for EVERY field declared on a DTO instance, sent or
   * not (target ES2022 defines class fields), so it guards nothing on its own:
   * what keeps an omitted field untouched is that its value is undefined, which
   * Prisma skips. A field must therefore never be written as `value ?? x` here
   * — that turns "not sent" into x.
   */
  private applyOptionalFields(
    data: Prisma.ItemMasterUncheckedCreateInput | Prisma.ItemMasterUncheckedUpdateInput,
    saveItemDto: SaveItemDto,
  ): void {
    if (hasOwnProperty(saveItemDto, 'item_branch_id')) {
      data.itemBranchId = saveItemDto.item_branch_id;
    }
    if (hasOwnProperty(saveItemDto, 'item_code')) {
      data.itemCode = saveItemDto.item_code;
    }
    if (hasOwnProperty(saveItemDto, 'item_sku')) {
      data.itemSku = saveItemDto.item_sku;
    }
    if (hasOwnProperty(saveItemDto, 'item_name_ta')) {
      data.itemNameTa = saveItemDto.item_name_ta;
    }
    if (hasOwnProperty(saveItemDto, 'item_alias')) {
      data.itemAlias = saveItemDto.item_alias;
    }
    if (hasOwnProperty(saveItemDto, 'item_stock_type')) {
      data.itemStockType = saveItemDto.item_stock_type;
    }
    if (hasOwnProperty(saveItemDto, 'item_default_barcode')) {
      data.itemDefaultBarcode = saveItemDto.item_default_barcode;
    }
    if (hasOwnProperty(saveItemDto, 'item_category_id')) {
      data.itemCategoryId = saveItemDto.item_category_id;
    }
    if (hasOwnProperty(saveItemDto, 'item_brand_id')) {
      data.itemBrandId = saveItemDto.item_brand_id;
    }
    if (hasOwnProperty(saveItemDto, 'item_section_id')) {
      data.itemSectionId = saveItemDto.item_section_id;
    }
    if (hasOwnProperty(saveItemDto, 'item_company_category_id')) {
      data.itemCompanyCategoryId = saveItemDto.item_company_category_id;
    }
    if (hasOwnProperty(saveItemDto, 'item_mfgr_id')) {
      data.itemMfgrId = saveItemDto.item_mfgr_id;
    }
    if (hasOwnProperty(saveItemDto, 'item_supplier_id')) {
      data.itemSupplierId = saveItemDto.item_supplier_id;
    }
    if (hasOwnProperty(saveItemDto, 'item_cust_group')) {
      data.itemCustGroup = saveItemDto.item_cust_group;
    }
    if (hasOwnProperty(saveItemDto, 'item_is_service')) {
      data.itemIsService = saveItemDto.item_is_service;
    }
    if (hasOwnProperty(saveItemDto, 'item_is_batch_based')) {
      data.itemIsBatchBased = saveItemDto.item_is_batch_based;
    }
    if (hasOwnProperty(saveItemDto, 'item_is_expiry_item')) {
      data.itemIsExpiryItem = saveItemDto.item_is_expiry_item;
    }
    if (hasOwnProperty(saveItemDto, 'item_expiry_days')) {
      data.itemExpiryDays = saveItemDto.item_expiry_days;
    }
    if (hasOwnProperty(saveItemDto, 'item_intimate_before_days')) {
      data.itemIntimateBeforeDays = saveItemDto.item_intimate_before_days;
    }
    if (hasOwnProperty(saveItemDto, 'item_allow_sales')) {
      data.itemAllowSales = saveItemDto.item_allow_sales;
    }
    if (hasOwnProperty(saveItemDto, 'item_allow_sales_return')) {
      data.itemAllowSalesReturn = saveItemDto.item_allow_sales_return;
    }
    if (hasOwnProperty(saveItemDto, 'item_allow_purchase')) {
      data.itemAllowPurchase = saveItemDto.item_allow_purchase;
    }
    // MST-03 purchase fields
    if (isPresentField(saveItemDto, 'item_purchase_uom_id')) {
      data.itemPurchaseUomId = saveItemDto.item_purchase_uom_id ?? null;
    }
    if (isPresentField(saveItemDto, 'item_min_shelf_life_pct')) {
      data.itemMinShelfLifePct = saveItemDto.item_min_shelf_life_pct ?? null;
    }
    if (isPresentField(saveItemDto, 'item_itc_class')) {
      data.itemItcClass = saveItemDto.item_itc_class ?? null;
    }
    if (isPresentField(saveItemDto, 'item_shortage_pct')) {
      data.itemShortagePct = saveItemDto.item_shortage_pct ?? null;
    }
    if (hasOwnProperty(saveItemDto, 'item_allow_po')) {
      data.itemAllowPo = saveItemDto.item_allow_po;
    }
    if (hasOwnProperty(saveItemDto, 'item_allow_so')) {
      data.itemAllowSo = saveItemDto.item_allow_so;
    }
    if (hasOwnProperty(saveItemDto, 'item_allow_neg_stock')) {
      data.itemAllowNegStock = saveItemDto.item_allow_neg_stock;
    }
    if (hasOwnProperty(saveItemDto, 'item_allow_negative_so')) {
      data.itemAllowNegativeSo = saveItemDto.item_allow_negative_so;
    }
    if (hasOwnProperty(saveItemDto, 'item_price_list')) {
      data.itemPriceList = saveItemDto.item_price_list;
    }
    if (hasOwnProperty(saveItemDto, 'item_weigh_scale')) {
      data.itemWeighScale = saveItemDto.item_weigh_scale;
    }
    if (hasOwnProperty(saveItemDto, 'item_retail_item')) {
      data.itemRetailItem = saveItemDto.item_retail_item;
    }
    // item_is_kit / item_auto_break / item_auto_make: retired from the card (kit phase 1,
    // 2026-11-29) — accepted by the DTO for older clients and never written here.
    // Kit phase 1 A — the Made from tab + Scrap. undefined = not sent = keep (Prisma skips it).
    if (saveItemDto.item_stock_policy !== undefined) {
      data.itemStockPolicy = saveItemDto.item_stock_policy ?? 'NORMAL';
    }
    if (saveItemDto.item_is_pack_of_input !== undefined) {
      data.itemIsPackOfInput = saveItemDto.item_is_pack_of_input;
    }
    if (saveItemDto.item_packing_charge !== undefined) {
      data.itemPackingCharge = new Prisma.Decimal(saveItemDto.item_packing_charge ?? 0);
    }
    if (saveItemDto.item_food_type !== undefined) {
      data.itemFoodType = saveItemDto.item_food_type;
    }
    if (saveItemDto.item_label_note !== undefined) {
      data.itemLabelNote = saveItemDto.item_label_note?.trim() || null;
    }
    if (saveItemDto.item_is_scrap !== undefined) {
      data.itemIsScrap = saveItemDto.item_is_scrap;
    }
    if (saveItemDto.item_scrap_rate !== undefined) {
      data.itemScrapRate =
        saveItemDto.item_scrap_rate === null
          ? null
          : new Prisma.Decimal(saveItemDto.item_scrap_rate);
    }
    if (saveItemDto.item_scrap_of_item_id !== undefined) {
      data.itemScrapOfItemId = saveItemDto.item_scrap_of_item_id;
    }
    if (hasOwnProperty(saveItemDto, 'item_allow_loyalty')) {
      data.itemAllowLoyalty = saveItemDto.item_allow_loyalty;
    }
    if (hasOwnProperty(saveItemDto, 'item_allow_promo')) {
      data.itemAllowPromo = saveItemDto.item_allow_promo;
    }
    if (hasOwnProperty(saveItemDto, 'item_has_offer')) {
      data.itemHasOffer = saveItemDto.item_has_offer;
    }
    if (hasOwnProperty(saveItemDto, 'item_damagable_product')) {
      data.itemDamagableProduct = saveItemDto.item_damagable_product;
    }
    if (hasOwnProperty(saveItemDto, 'item_is_demand')) {
      data.itemIsDemand = saveItemDto.item_is_demand;
    }
    if (hasOwnProperty(saveItemDto, 'item_allow_loading')) {
      data.itemAllowLoading = saveItemDto.item_allow_loading;
    }
    if (hasOwnProperty(saveItemDto, 'item_allow_freight')) {
      data.itemAllowFreight = saveItemDto.item_allow_freight;
    }
    if (hasOwnProperty(saveItemDto, 'item_random_stock')) {
      data.itemRandomStock = saveItemDto.item_random_stock;
    }
    if (hasOwnProperty(saveItemDto, 'item_barcode_sticker')) {
      data.itemBarcodeSticker = saveItemDto.item_barcode_sticker;
    }
    if (hasOwnProperty(saveItemDto, 'item_barcode_sticker_id')) {
      data.itemBarcodeStickerId = saveItemDto.item_barcode_sticker_id;
    }
    if (hasOwnProperty(saveItemDto, 'item_default_tax_id')) {
      data.itemDefaultTaxId = saveItemDto.item_default_tax_id;
    }
    if (hasOwnProperty(saveItemDto, 'item_hsn_code')) {
      data.itemHsnCode = saveItemDto.item_hsn_code;
    }
    if (hasOwnProperty(saveItemDto, 'item_batch_config')) {
      data.itemBatchConfig = saveItemDto.item_batch_config;
    }
    if (hasOwnProperty(saveItemDto, 'item_track_preset_id')) {
      data.itemTrackPresetId = saveItemDto.item_track_preset_id;
    }

    if (hasOwnProperty(saveItemDto, 'item_sort_order')) {
      data.itemSortOrder = saveItemDto.item_sort_order;
    }
    if (hasOwnProperty(saveItemDto, 'item_photo')) {
      data.itemPhoto = this.decodePhoto(saveItemDto.item_photo);
    }
    if (hasOwnProperty(saveItemDto, 'item_image_url')) {
      data.itemImageUrl = saveItemDto.item_image_url;
    }
    if (hasOwnProperty(saveItemDto, 'item_notes')) {
      data.itemNotes = saveItemDto.item_notes;
    }
    if (hasOwnProperty(saveItemDto, 'item_storage_location')) {
      data.itemStorageLocation = saveItemDto.item_storage_location;
    }
    // null clears the list; absent leaves it (create seeds [] itself).
    if (saveItemDto.item_packing_item_ids !== undefined) {
      data.itemPackingItemIds = saveItemDto.item_packing_item_ids ?? [];
    }
    if (hasOwnProperty(saveItemDto, 'item_incl_tax')) {
      data.itemInclTax = saveItemDto.item_incl_tax;
    }
    if (hasOwnProperty(saveItemDto, 'item_is_active')) {
      data.itemIsActive = saveItemDto.item_is_active;
    }
  }
  private decodePhoto(
    value: string | null | undefined,
  ): Uint8Array<ArrayBuffer> | null | undefined {
    if (value === undefined) {
      return undefined;
    }
    if (value === null) {
      return null;
    }
    const normalized = value.replace(/\s+/g, '');
    if (!normalized) {
      return null;
    }
    if (normalized.length % 4 !== 0 || !BASE64_PATTERN.test(normalized)) {
      throwInventoryBadRequest<ItemErrorDetail>('Validation failed', [
        {
          field: 'item_photo',
          code: ItemErrorCode.PHOTO_INVALID,
          message: 'item_photo must be a valid base64 string',
        },
      ]);
    }
    const bytes = Uint8Array.from(Buffer.from(normalized, 'base64'));
    return bytes;
  }
  private toPayload(
    record: ItemMaster & { trackPreset?: { sptName: string } | null },
  ): ItemPayload {
    return {
      item_id: record.itemId,
      item_company_id: record.itemCompanyId,
      item_branch_id: record.itemBranchId,
      item_code: record.itemCode,
      item_sku: record.itemSku,
      item_name_en: record.itemNameEn,
      item_name_ta: record.itemNameTa,
      item_alias: record.itemAlias,
      item_stock_type: record.itemStockType,
      item_default_barcode: record.itemDefaultBarcode,
      item_group_id: record.itemGroupId,
      item_category_id: record.itemCategoryId,
      item_brand_id: record.itemBrandId,
      item_section_id: record.itemSectionId,
      item_company_category_id: record.itemCompanyCategoryId,
      item_mfgr_id: record.itemMfgrId,
      item_supplier_id: record.itemSupplierId,
      item_cust_group: record.itemCustGroup,
      item_base_unit_id: record.itemBaseUnitId,
      item_is_service: record.itemIsService,
      item_is_batch_based: record.itemIsBatchBased,
      item_is_expiry_item: record.itemIsExpiryItem,
      item_expiry_days: record.itemExpiryDays,
      item_intimate_before_days: record.itemIntimateBeforeDays,
      item_allow_sales: record.itemAllowSales,
      item_allow_sales_return: record.itemAllowSalesReturn,
      item_allow_purchase: record.itemAllowPurchase,
      item_purchase_uom_id: record.itemPurchaseUomId ?? null,
      item_min_shelf_life_pct:
        record.itemMinShelfLifePct == null ? null : toNumber(record.itemMinShelfLifePct),
      item_itc_class: record.itemItcClass ?? null,
      item_shortage_pct: record.itemShortagePct == null ? null : toNumber(record.itemShortagePct),
      // Meat shop step 1: Count with weight.
      item_count_with_weight: record.itemCountWithWeight,
      item_count_unit_id: record.itemCountUnitId ?? null,
      item_count_min_kg: record.itemCountMinKg == null ? null : toNumber(record.itemCountMinKg),
      item_count_max_kg: record.itemCountMaxKg == null ? null : toNumber(record.itemCountMaxKg),
      item_allow_po: record.itemAllowPo,
      item_allow_so: record.itemAllowSo,
      item_allow_neg_stock: record.itemAllowNegStock,
      item_allow_negative_so: record.itemAllowNegativeSo,
      item_price_list: record.itemPriceList,
      item_weigh_scale: record.itemWeighScale,
      item_retail_item: record.itemRetailItem,
      // Kit phase 1 A (the retired kit ticks are no longer answered).
      ...madeFromItemFields(record),
      item_allow_loyalty: record.itemAllowLoyalty,
      item_allow_promo: record.itemAllowPromo,
      item_has_offer: record.itemHasOffer,
      item_damagable_product: record.itemDamagableProduct,
      item_is_demand: record.itemIsDemand,
      item_allow_loading: record.itemAllowLoading,
      item_allow_freight: record.itemAllowFreight,
      item_random_stock: record.itemRandomStock,
      item_barcode_sticker: record.itemBarcodeSticker,
      item_barcode_sticker_id: record.itemBarcodeStickerId,
      item_default_tax_id: record.itemDefaultTaxId,
      item_hsn_code: record.itemHsnCode,
      item_batch_config: record.itemBatchConfig,
      item_track_preset_id: record.itemTrackPresetId,
      item_track_preset_name: record.trackPreset?.sptName ?? null,
      item_sort_order: record.itemSortOrder,
      item_photo: record.itemPhoto ? Buffer.from(record.itemPhoto).toString('base64') : null,
      item_image_url: record.itemImageUrl,
      item_notes: record.itemNotes,
      item_storage_location: record.itemStorageLocation,
      item_packing_item_ids: record.itemPackingItemIds,
      item_incl_tax: record.itemInclTax,
      item_is_active: record.itemIsActive,
      item_is_deleted: record.itemIsDeleted,
      item_created_on: record.itemCreatedOn.toISOString(),
      item_created_by: record.itemCreatedBy,
      item_modified_on: record.itemModifiedOn.toISOString(),
      item_modified_by: record.itemModifiedBy,
    };
  }
  /**
   * Notes 137 D4 — a unique violation is reported against the key it hit (it
   * used to be ITEM_NAME_TAKEN whatever it was), and an exclusion violation
   * (the stock track policy's ex_stp_overlap, written in the same transaction)
   * is a 409, not a 500.
   */
  private handleWriteError(error: unknown): void {
    if (isUniqueConstraintError(error)) {
      const constraint = violatedConstraintOf(error) ?? '';
      const [field, code] = /item_name/.test(constraint)
        ? ['item_name_en', ItemErrorCode.NAME_TAKEN]
        : /item_code/.test(constraint)
          ? ['item_code', ItemErrorCode.CODE_TAKEN]
          : /item_sku/.test(constraint)
            ? ['item_sku', ItemErrorCode.SKU_TAKEN]
            : ['request', ItemErrorCode.DUPLICATE];
      throwInventoryConflict<ItemErrorDetail>('Item already exists', [
        {
          field,
          code,
          message:
            code === ItemErrorCode.DUPLICATE
              ? 'Another live item already holds one of these values'
              : `Another live item of this company (or a shared one) already has this ${field}`,
        },
      ]);
    }
    if (isExclusionConstraintError(error)) {
      throwInventoryConflict<ItemErrorDetail>('Stock track policy clash', [
        {
          field: 'item_track_preset_id',
          code: ItemErrorCode.TRACK_POLICY_CLASH,
          message:
            "The item's stock track policy overlaps another live policy for the same item and scope. Reload the item and save again.",
        },
      ]);
    }
    // Meat shop step 1: the count-with-weight CHECKs (two saves at once; the save checks first).
    const countCheck = ITEM_COUNT_CHECKS[violatedCheckOf(error) ?? ''];
    if (countCheck) {
      throwUnprocessable<ItemErrorDetail>('Count with weight check', [
        {
          field: countCheck.field,
          code: countCheck.code,
          message: 'The count with weight fields of the item do not agree. Reload the item and save again.',
        },
      ]);
    }
    if (isForeignKeyConstraintError(error)) {
      const known = ITEM_FOREIGN_KEYS[violatedConstraintOf(error) ?? ''];
      throwInventoryBadRequest<ItemErrorDetail>('Invalid relation reference', [
        known
          ? {
              field: known.field,
              code: known.code,
              message: `${known.field} does not name an existing ${known.what}`,
            }
          : {
              field: 'request',
              code: ItemErrorCode.UNKNOWN_REFERENCE,
              message: 'Referenced relation does not exist',
            },
      ]);
    }
  }
}
