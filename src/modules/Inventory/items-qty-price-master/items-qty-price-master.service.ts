import { assertDeleteState } from '../utils/master-tree.helper';
import { HttpException, Injectable, NotFoundException } from '@nestjs/common';
import { ItemQtyPrice, Prisma } from '@prisma/client';
import {
  ConfiguredGridListResult,
  ConfiguredGridSqlService,
} from 'src/common/configured-grid-sql/configured-grid-sql.service';
import { GetItemQtyPriceQueryDto } from './dto/get-item-qty-price-query.dto';
import { SaveItemQtyPriceDto } from './dto/save-item-qty-price.dto';
import {
  ItemQtyPriceDeleteResult,
  ItemQtyPriceErrorDetail,
  ItemQtyPriceListItem,
  ItemQtyPriceListMeta,
  ItemQtyPricePayload,
} from './types/item-qty-price-api.types';
import { ItemQtyPriceErrorCode } from './types/item-qty-price-error-codes';
import { PrismaService } from 'src/database/prisma/prisma.service';
import { AuditLogService } from 'src/modules/audit-log/audit-log.service';
import {
  DEFAULT_ACTOR,
  hasOwnProperty,
  isForeignKeyConstraintError,
  resolveActor,
  throwInventoryBadRequest,
  throwInventoryConflict,
  throwInventoryForbidden,
  throwInventoryNotFound,
  throwOnUniqueConstraintError,
  throwUnprocessable,
  toNullableNumber,
  toNumber,
} from 'src/common/utils/module-service.utils';
import {
  NO_RIGHTS,
  assertMenuRight,
  loadRights,
  type MenuRight,
  type MenuRights,
} from '../../../common/posting/rights';
import { AuthErrorCode } from '../../auth/types/auth-error-codes';
import { isHqUserType } from '../../stocks/selling-price-bulk/types/selling-price-bulk.types';
import { isSellingSlabLevel } from './qty-slab.rules';
import { buildErrorResponse } from 'src/common/utils/module-shared.utils';
import { COST_BULK_ITEM_NOT_FOUND } from '../../stocks/cost-price-bulk/types/cost-price-bulk.types';
import { sameSlabFigures, slabAfterSave, storedSlabOf } from '../item-qty-rates/item-qty-rates.rules';
import {
  resolvePagination,
  runConfiguredGridQuery,
  runInventoryListQuery,
} from 'src/common/utils/module-list.utils';
import { RequestContextService } from '../../../common/request-context/request-context.service';
import { PriceMasterWriter } from '../item-price-log/price-master-writer.service';
import { PRICE_ORIGIN } from '../item-price-log/types/price-change-log.types';

/** Qty-wise Prices — the menu whose user_menus flags gate every slab route (§4.3). */
export const QTY_PRICE_MENU_ID = 244;
/** assertMenuRight's code family: ITEM_QTY_PRICE_RIGHT_VIEW / _CREATE / _EDIT / _DELETE. */
export const QTY_PRICE_RIGHT_PREFIX = 'ITEM_QTY_PRICE';

/** ItemsQtyPriceMasterService.save's options (save-with-rates passes them; /create none). */
export interface SlabSaveOptions {
  /** File each row's refusal under `<fieldPrefix><index>.<field>` (C-e, 'slabs.'). */
  fieldPrefix?: string;
}

/** A slab named by id, as the rights / level / HQ / company checks read it. */
export interface StoredSlabScope {
  iqpId: string;
  itemId: string;
  /** iqp_company_id — null = a slab for every company (test fixes S3). */
  companyId: string | null;
  /** The company's name (companys.comp_name), null with none. */
  companyName: string | null;
  branchId: string | null;
  /** Review R1 — the stored branch's own company (branch_master.br_comp_id), null with no branch. */
  branchCompanyId: string | null;
  /** That company's name, null with none. */
  branchCompanyName: string | null;
  priceLevel: number | null;
  isDeleted: boolean;
}

/** S3 — the wording variant (fixed.error_message) of AUTH_COMPANY_NOT_ALLOWED on a slab. */
export const OTHER_COMPANY_SLAB_RULE = 'OTHER_COMPANY_SLAB';

/**
 * Review R1 (2026-12-03) — the company a stored slab belongs to: its own `iqp_company_id`, else
 * (company blank) its branch's company. Null only for a company-blank, branch-blank slab — the
 * one slab that is every company's (owner question open; unchanged).
 */
export function slabOwnerCompany(
  scope: Pick<StoredSlabScope, 'companyId' | 'companyName' | 'branchCompanyId' | 'branchCompanyName'>,
): { id: string; name: string | null } | null {
  if (scope.companyId) return { id: scope.companyId, name: scope.companyName };
  if (scope.branchCompanyId) return { id: scope.branchCompanyId, name: scope.branchCompanyName };
  return null;
}

/** S3 — a refusal of another company's slab: the house detail plus what the screen names. */
export interface OtherCompanySlabErrorDetail extends ItemQtyPriceErrorDetail {
  rule: typeof OTHER_COMPANY_SLAB_RULE;
  /** The slab's id; null for a new slab. */
  iqpId: string | null;
  /** The other company (the stored one, else the one sent). */
  companyId: string;
  params: { company: string };
}

/** S3b — the wording variant (fixed.error_message) of AUTH_BRANCH_NOT_ALLOWED on a slab. */
export const SLAB_BRANCH_OF_COMPANY_RULE = 'SLAB_BRANCH_OF_COMPANY';

/** S3b — a slab saved on a branch that is not its company's: the house detail plus what the screen names. */
export interface SlabBranchErrorDetail extends ItemQtyPriceErrorDetail {
  rule: typeof SLAB_BRANCH_OF_COMPANY_RULE;
  /** The slab's id; null for a new slab. */
  iqpId: string | null;
  /** The branch the slab names after the save. */
  branchId: string;
  /** That branch's own company (branch_master.br_comp_id); null when the id names no branch. */
  branchCompanyId: string | null;
  /** The company the branch must belong to: the slab's, else the request's; null with neither. */
  companyId: string | null;
  params: { branch: string; company: string };
}

/** Review R3 — a slab's item the login's company cannot see (404 LOOKUP_ITEM_NOT_FOUND). */
export interface ItemNotVisibleErrorDetail extends ItemQtyPriceErrorDetail {
  itemId: string;
}

/**
 * Qty-wise Prices test fixes S2 (owner Q5, 2026-12-03) — the figures a slab SENDS, in range: a %
 * off from 0 to below 100 (422 ITEM_QTY_PRICE_PCT_RANGE; review R2: 100 too — the save-with-rates
 * judgement's ZERO_OR_LESS skipped other-branch / inactive / not-in-force slabs and /create never
 * ran it), a ₹ off and a fixed price from 0 (422 ITEM_QTY_PRICE_VALUE_NEGATIVE). A figure
 * not sent is not read: a stored one passed when it was saved. `at` goes in front of each field:
 * '' on /create, `slabs.<i>.` on save-with-rates. The DTO no longer bounds them (that was a plain
 * VALIDATION_MAX / _MIN 400).
 */
export function slabValueErrors(
  row: Pick<SaveItemQtyPriceDto, 'iqp_disc_pct' | 'iqp_flat_off' | 'iqp_price'>,
  at = '',
): ItemQtyPriceErrorDetail[] {
  const out: ItemQtyPriceErrorDetail[] = [];
  const pct = row.iqp_disc_pct;
  if (pct !== undefined && pct !== null && (pct < 0 || pct >= 100)) {
    out.push({
      field: `${at}iqp_disc_pct`,
      code: ItemQtyPriceErrorCode.PCT_RANGE,
      message: `${pct} % off is not allowed: a slab takes from 0 to below 100 % off.`,
    });
  }
  const amounts = [
    ['iqp_flat_off', '₹ off'],
    ['iqp_price', 'The fixed price'],
  ] as const;
  for (const [field, label] of amounts) {
    const value = row[field];
    if (value !== undefined && value !== null && value < 0) {
      out.push({
        field: `${at}${field}`,
        code: ItemQtyPriceErrorCode.VALUE_NEGATIVE,
        message: `${label} ${value} is below 0: type 0 or more.`,
      });
    }
  }
  return out;
}

const ITEM_QTY_PRICE_TABLE_NAME = 'item qty price';
const ITEM_QTY_PRICE_AUDIT_SCREEN_NAME = 'Item Qty Price Master';

// Joins that resolve the foreign-key ids to their display names for the GET
// responses. iqp_item_unit_id holds an iuc_id, so the unit name is reached
// through item_unit_conversion -> unit.
const ITEM_QTY_PRICE_INCLUDE = {
  item: { select: { itemNameEn: true } },
  itemUnitConversion: { select: { unit: { select: { unit_name: true } } } },
  company: { select: { compName: true } },
  branch: { select: { brName: true } },
  priceLevel: { select: { iplName: true } },
  party: { select: { cusName: true } },
} satisfies Prisma.ItemQtyPriceInclude;

// toPayload also runs on plain rows (create/update/delete audit trail) where the
// joins above are absent, so every relation is optional here.
type ItemQtyPriceWithNames = ItemQtyPrice & {
  item?: { itemNameEn: string } | null;
  itemUnitConversion?: { unit: { unit_name: string } | null } | null;
  company?: { compName: string } | null;
  branch?: { brName: string } | null;
  priceLevel?: { iplName: string } | null;
  party?: { cusName: string | null } | null;
};

@Injectable()
export class ItemsQtyPriceMasterService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLogService: AuditLogService,
    private readonly configuredGridSqlService: ConfiguredGridSqlService,
    private readonly requestContextService: RequestContextService,
    /** Notes 144 — the one writer of the slab table; it logs every change it makes. */
    private readonly priceWriter: PriceMasterWriter,
  ) {}

  async save(
    saveItemQtyPriceDto: SaveItemQtyPriceDto,
    tx?: Prisma.TransactionClient,
    opts?: SlabSaveOptions,
  ): Promise<ItemQtyPricePayload>;
  async save(
    saveItemQtyPriceDto: SaveItemQtyPriceDto[],
    tx?: Prisma.TransactionClient,
    opts?: SlabSaveOptions,
  ): Promise<ItemQtyPricePayload[]>;
  async save(
    saveItemQtyPriceDto: SaveItemQtyPriceDto | SaveItemQtyPriceDto[],
    tx?: Prisma.TransactionClient,
    opts?: SlabSaveOptions,
  ): Promise<ItemQtyPricePayload | ItemQtyPricePayload[]>;
  /**
   * @param tx When supplied, the batch runs inside the caller's transaction
   * instead of opening its own.
   * @param opts `fieldPrefix` (save-with-rates: 'slabs.') — every refusal of a
   * row is filed under `<prefix><index>.<field>`; absent, the fields are as
   * /create has always answered them.
   */
  async save(
    saveItemQtyPriceDto: SaveItemQtyPriceDto | SaveItemQtyPriceDto[],
    tx?: Prisma.TransactionClient,
    opts?: SlabSaveOptions,
  ): Promise<ItemQtyPricePayload | ItemQtyPricePayload[]> {
    const saveItems = Array.isArray(saveItemQtyPriceDto)
      ? saveItemQtyPriceDto
      : [saveItemQtyPriceDto];
    const prefix = opts?.fieldPrefix;
    const saveAll = async (client: Prisma.TransactionClient) => {
      const savedItems: ItemQtyPricePayload[] = [];
      for (const [index, saveItem] of saveItems.entries()) {
        try {
          savedItems.push(await this.saveItemQtyPrice(client, saveItem));
        } catch (error: unknown) {
          throw prefix === undefined ? error : this.atRow(error, `${prefix}${index}.`);
        }
      }
      // After the whole batch, so a ladder re-cut in one save (1–10 → 1–5 and
      // 10–20 → 5–20) is judged on where it ends, not on the order sent.
      try {
        await this.assertNoOverlaps(
          client,
          savedItems.map((saved) => saved.iqp_id),
          Array.isArray(saveItemQtyPriceDto) ? 'indexed' : 'single',
          'iqp_from_qty',
        );
      } catch (error: unknown) {
        // Already `<index>.iqp_from_qty` (indexed): only the prefix goes on.
        throw prefix === undefined ? error : this.atRow(error, prefix, true);
      }
      return savedItems;
    };
    try {
      const results = tx ? await saveAll(tx) : await this.prisma.$transaction(saveAll);
      return Array.isArray(saveItemQtyPriceDto) ? results : results[0];
    } catch (error: unknown) {
      this.handleWriteError(error);
      throw error;
    }
  }

  /**
   * One row's refusal, filed under `at` (review fix C-e): a database error is
   * worded first (handleWriteError — DUPLICATE / REFERENCE_NOT_FOUND), then
   * every error's field gets `at` in front — `iqp_to_qty` → `slabs.2.iqp_to_qty`.
   * `indexed`: the field already starts with its index (`2.iqp_from_qty`), and
   * `at` is the prefix alone. The exception itself (class, status) is kept.
   */
  private atRow(error: unknown, at: string, indexed = false): unknown {
    let refusal = error;
    if (!(refusal instanceof HttpException)) {
      try {
        this.handleWriteError(refusal);
      } catch (worded: unknown) {
        refusal = worded;
      }
    }
    if (!(refusal instanceof HttpException)) {
      return refusal;
    }
    const body = refusal.getResponse();
    if (typeof body === 'object' && body !== null && Array.isArray((body as { errors?: unknown }).errors)) {
      const coded = body as { errors: Array<{ field?: unknown }> };
      coded.errors = coded.errors.map((detail) => {
        const field = typeof detail.field === 'string' && detail.field ? detail.field : 'request';
        return { ...detail, field: indexed && !/^\d+\./.test(field) ? field : `${at}${field}` };
      });
    }
    return refusal;
  }

  async list(
    queryDto: GetItemQtyPriceQueryDto,
  ): Promise<ConfiguredGridListResult<ItemQtyPriceListItem, ItemQtyPriceListMeta>> {
    const { page, limit, skip } = resolvePagination(queryDto);
    const where: Prisma.ItemQtyPriceWhereInput = {
      iqpIsDeleted: false,
      ...(queryDto.iqp_item_id !== undefined && { iqpItemId: queryDto.iqp_item_id }),
      ...(queryDto.iqp_item_unit_id !== undefined && { iqpItemUnitId: queryDto.iqp_item_unit_id }),
      ...(queryDto.iqp_company_id !== undefined && { iqpCompanyId: queryDto.iqp_company_id }),
      ...(queryDto.iqp_branch_id !== undefined && { iqpBranchId: queryDto.iqp_branch_id }),
      ...(queryDto.iqp_party_id !== undefined && { iqpPartyId: queryDto.iqp_party_id }),
      ...(queryDto.iqp_price_level !== undefined && { iqpPriceLevel: queryDto.iqp_price_level }),
      ...(queryDto.iqp_is_active !== undefined && { iqpIsActive: queryDto.iqp_is_active }),
    };
    return runInventoryListQuery<ItemQtyPriceWithNames, ItemQtyPriceListItem>(
      { page, limit },
      {
        configuredGridFn: () =>
          runConfiguredGridQuery<ItemQtyPriceListItem>(this.configuredGridSqlService, {
            tableName: ITEM_QTY_PRICE_TABLE_NAME,
            alias: 'item_qty_price_grid',
            search: queryDto.search,
            page,
            limit,
            skip,
          }),
        countFn: () => this.prisma.itemQtyPrice.count({ where }),
        findManyFn: () =>
          this.prisma.itemQtyPrice.findMany({
            where,
            include: ITEM_QTY_PRICE_INCLUDE,
            // Group a slab ladder by item + unit, then order low → high by lower
            // bound; iqp_id keeps ties stable.
            orderBy: [
              { iqpItemId: 'asc' },
              { iqpItemUnitId: 'asc' },
              { iqpFromQty: 'asc' },
              { iqpId: 'asc' },
            ],
            skip,
            take: limit,
          }),
        toItemFn: (record) => this.toPayload(record),
      },
    );
  }

  async getById(iqpId: string): Promise<ItemQtyPricePayload> {
    const record = await this.prisma.itemQtyPrice.findFirst({
      where: { iqpId, iqpIsDeleted: false },
      include: ITEM_QTY_PRICE_INCLUDE,
    });
    if (!record) {
      this.throwNotFound(iqpId);
    }
    return this.toPayload(record);
  }

  /**
   * DELETE deletes — it is no longer a toggle (notes 70 C1): a slab that is
   * already deleted is a 409, and restore() (POST /item-qty-prices/restore)
   * brings one back. A batch is all-or-nothing, like the save.
   */
  /**
   * @param tx When supplied, the batch runs inside the caller's transaction
   * instead of opening its own (Qty-wise Prices' save-with-rates: the deletes,
   * the card and the slabs commit or roll back together).
   */
  async softDelete(iqpId: string, tx?: Prisma.TransactionClient): Promise<ItemQtyPriceDeleteResult>;
  async softDelete(
    iqpId: string[],
    tx?: Prisma.TransactionClient,
  ): Promise<ItemQtyPriceDeleteResult[]>;
  async softDelete(
    iqpId: string | string[],
    tx?: Prisma.TransactionClient,
  ): Promise<ItemQtyPriceDeleteResult | ItemQtyPriceDeleteResult[]>;
  async softDelete(
    iqpId: string | string[],
    tx?: Prisma.TransactionClient,
  ): Promise<ItemQtyPriceDeleteResult | ItemQtyPriceDeleteResult[]> {
    return this.setDeleted(iqpId, true, tx);
  }
  /**
   * Restore deleted slabs. 409 when one is not deleted, or when a live slab now
   * holds the same key (uq_iqp_slab). `tx` as softDelete.
   */
  async restore(iqpId: string, tx?: Prisma.TransactionClient): Promise<ItemQtyPriceDeleteResult>;
  async restore(
    iqpId: string[],
    tx?: Prisma.TransactionClient,
  ): Promise<ItemQtyPriceDeleteResult[]>;
  async restore(
    iqpId: string | string[],
    tx?: Prisma.TransactionClient,
  ): Promise<ItemQtyPriceDeleteResult | ItemQtyPriceDeleteResult[]>;
  async restore(
    iqpId: string | string[],
    tx?: Prisma.TransactionClient,
  ): Promise<ItemQtyPriceDeleteResult | ItemQtyPriceDeleteResult[]> {
    return this.setDeleted(iqpId, false, tx);
  }

  private async setDeleted(
    iqpId: string | string[],
    wantDeleted: boolean,
    tx?: Prisma.TransactionClient,
  ): Promise<ItemQtyPriceDeleteResult | ItemQtyPriceDeleteResult[]> {
    const ids = Array.isArray(iqpId) ? iqpId : [iqpId];
    const applyAll = async (client: Prisma.TransactionClient) => {
      const results: ItemQtyPriceDeleteResult[] = [];
      for (const id of ids) {
        results.push(await this.setDeletedItemQtyPrice(client, id, wantDeleted));
      }
      if (!wantDeleted) {
        await this.assertNoOverlaps(
          client,
          ids,
          Array.isArray(iqpId) ? 'indexed' : 'single',
          'iqp_id',
        );
      }
      return results;
    };
    try {
      const results = tx ? await applyAll(tx) : await this.prisma.$transaction(applyAll);
      return Array.isArray(iqpId) ? results : results[0];
    } catch (error: unknown) {
      this.handleWriteError(error);
      throw error;
    }
  }

  // ── menu 244 rights and the slab rules shared with save-with-rates ────────
  // Plan 2026-11-05 §4.3 / §4.6 item 5 (A-13, A-14): until then the routes
  // checked only the login token.

  /** 403 `ITEM_QTY_PRICE_RIGHT_<RIGHT>` unless the caller holds `right` on menu 244. */
  async assertRight(right: MenuRight, action: string): Promise<MenuRights> {
    return assertMenuRight(this.prisma, {
      userId: this.requestContextService.getUserId(),
      menuId: QTY_PRICE_MENU_ID,
      right,
      codePrefix: QTY_PRICE_RIGHT_PREFIX,
      action,
    });
  }

  /** POST /create — CREATE for a row without iqp_id, EDIT for a row with one. */
  async assertSaveRights(rows: readonly Pick<SaveItemQtyPriceDto, 'iqp_id'>[]): Promise<void> {
    if (rows.some((row) => !row.iqp_id)) {
      await this.assertRight('create', 'add qty-wise prices');
    }
    if (rows.some((row) => row.iqp_id)) {
      await this.assertRight('edit', 'change qty-wise prices');
    }
  }

  /**
   * POST /create, rights FIRST (plan §4.3; review 2026-11-06): the same
   * verdict as assertSaveRights, read off the RAW body before it is validated,
   * so a caller without the right is told 403, not 400. A row names an iqp_id
   * when the key holds anything but undefined / null / ''. A body that is not
   * a non-empty array names no row: CREATE or EDIT will do (the shape check
   * answers next), neither is 403 ITEM_QTY_PRICE_RIGHT_CREATE. A caller who
   * holds the rights gets exactly the answer it got before.
   */
  async assertSaveRightsOfBody(body: unknown): Promise<void> {
    const rows = Array.isArray(body) ? (body as unknown[]) : [];
    if (rows.length) {
      const named = (row: unknown) => {
        const id =
          typeof row === 'object' && row !== null ? (row as { iqp_id?: unknown }).iqp_id : undefined;
        return id !== undefined && id !== null && id !== '';
      };
      return this.assertSaveRights(
        rows.map((row) => ({ iqp_id: named(row) ? 'named' : undefined })),
      );
    }
    const userId = this.requestContextService.getUserId();
    const rights = userId ? await loadRights(this.prisma, userId, QTY_PRICE_MENU_ID) : NO_RIGHTS;
    if (!rights.create && !rights.edit) {
      await this.assertRight('create', 'add qty-wise prices');
    }
  }

  /**
   * D16 (review fix C-d) — a user type that is not head office creates,
   * changes, deletes and restores only slabs of its OWN branch: the branch the
   * session logged in at (the access token's branch_id — the registered
   * device's branch — through the request context; never a body field). A
   * session with no such branch (no registered device: a web login, an
   * unregistered counter) falls back to the user's own branch
   * (`user_master.usr_branch_id`, user 2026-11-07); with neither it owns none.
   */
  private async ownBranchId(): Promise<string | null> {
    const loggedIn = this.requestContextService.getBranchId();
    if (loggedIn) return loggedIn.toLowerCase();
    const userId = this.requestContextService.getUserId();
    if (!userId) return null;
    const user = await this.prisma.userMaster.findUnique({
      where: { usrId: userId },
      select: { usrBranchId: true },
    });
    return user?.usrBranchId?.toLowerCase() ?? null;
  }

  private throwOtherBranch(fields: readonly string[], own: string | null): never {
    const message = own
      ? 'A slab for another branch can only be changed by head office. Pick your own branch for the slab.'
      : 'This login has no branch (no branch counter, no branch on the user), so only head office can change qty-wise prices.';
    throwInventoryForbidden<ItemQtyPriceErrorDetail>('A slab of another branch needs head office', [
      ...fields.map((field) => ({ field, code: ItemQtyPriceErrorCode.OTHER_BRANCH, message })),
    ]);
  }

  /**
   * C-d on a save: a new slab's branch, and a changed slab's stored branch
   * AND its branch after the save (sent, else stored), must be the session's
   * own. A branch blank after the save is assertChainSlabsAllowed's
   * (CHAIN_HQ_ONLY, run first); an id that names no slab is the writer's 404.
   * 403 `ITEM_QTY_PRICE_OTHER_BRANCH`, field `<prefix><index>.iqp_branch_id`.
   */
  async assertOwnBranchSlabs(
    client: Pick<Prisma.TransactionClient, 'itemQtyPrice'>,
    rows: readonly Pick<SaveItemQtyPriceDto, 'iqp_id' | 'iqp_branch_id'>[],
    fieldPrefix = '',
    stored?: ReadonlyMap<string, StoredSlabScope>,
  ): Promise<void> {
    if (!rows.length || isHqUserType(this.requestContextService.getUserType())) {
      return;
    }
    const known =
      stored ??
      (await this.readStoredSlabs(
        client,
        rows.filter((row) => row.iqp_id).map((row) => row.iqp_id!),
      ));
    const own = await this.ownBranchId();
    const owned = (branchId: string | null) => own !== null && branchId?.toLowerCase() === own;
    const wrong = rows
      .map((row, index) => {
        const before = row.iqp_id ? known.get(row.iqp_id.toLowerCase()) : undefined;
        const after =
          row.iqp_branch_id !== undefined ? row.iqp_branch_id : (before?.branchId ?? null);
        return {
          index,
          ok: (!before || owned(before.branchId)) && (after === null || owned(after)),
        };
      })
      .filter(({ ok }) => !ok);
    if (wrong.length) {
      this.throwOtherBranch(
        wrong.map(({ index }) => `${fieldPrefix}${index}.iqp_branch_id`),
        own,
      );
    }
  }

  /**
   * C-d on a delete / restore: each named slab's stored branch must be the
   * session's own (a branch-blank slab is head office's). An id that names no
   * slab is skipped — the writer answers its 404. `fieldOf(index)` names the
   * request path. 403 `ITEM_QTY_PRICE_OTHER_BRANCH`.
   */
  async assertOwnBranchSlabIds(
    client: Pick<Prisma.TransactionClient, 'itemQtyPrice'>,
    ids: readonly string[],
    fieldOf: (index: number) => string,
    stored?: ReadonlyMap<string, StoredSlabScope>,
  ): Promise<void> {
    if (!ids.length || isHqUserType(this.requestContextService.getUserType())) {
      return;
    }
    const known = stored ?? (await this.readStoredSlabs(client, ids));
    const own = await this.ownBranchId();
    const wrong = ids
      .map((id, index) => ({ index, slab: known.get(id.toLowerCase()) }))
      .filter(({ slab }) => slab && (own === null || slab.branchId?.toLowerCase() !== own));
    if (wrong.length) {
      this.throwOtherBranch(
        wrong.map(({ index }) => fieldOf(index)),
        own,
      );
    }
  }

  /** POST /create's C-d check: rows indexed as the batch (`<index>.iqp_branch_id`). */
  async assertOwnBranchSlabsOf(
    rows: readonly Pick<SaveItemQtyPriceDto, 'iqp_id' | 'iqp_branch_id'>[],
  ): Promise<void> {
    return this.assertOwnBranchSlabs(this.prisma, rows);
  }

  /** DELETE /delete and POST /restore's C-d check: `iqp_id`, or `<index>.iqp_id` for a batch. */
  async assertOwnBranchSlabIdsOf(ids: string | readonly string[]): Promise<void> {
    const list = typeof ids === 'string' ? [ids] : ids;
    return this.assertOwnBranchSlabIds(this.prisma, list, (index) =>
      typeof ids === 'string' ? 'iqp_id' : `${index}.iqp_id`,
    );
  }

  /** The stored scope of slabs named by id, any state (for the checks below and save-with-rates'). */
  async readStoredSlabs(
    client: Pick<Prisma.TransactionClient, 'itemQtyPrice'>,
    ids: readonly string[],
  ): Promise<Map<string, StoredSlabScope>> {
    const unique = [...new Set(ids.filter(Boolean))];
    if (!unique.length) {
      return new Map();
    }
    const rows = await client.itemQtyPrice.findMany({
      where: { iqpId: { in: unique } },
      select: {
        iqpId: true,
        iqpItemId: true,
        iqpCompanyId: true,
        iqpBranchId: true,
        iqpPriceLevel: true,
        iqpIsDeleted: true,
        company: { select: { compName: true } },
        branch: { select: { brCompId: true, company: { select: { compName: true } } } },
      },
    });
    // Keyed by the lower-case id: a uuid the client sent in capitals is the same row.
    return new Map(
      rows.map((row) => [
        row.iqpId.toLowerCase(),
        {
          iqpId: row.iqpId,
          itemId: row.iqpItemId,
          companyId: row.iqpCompanyId ?? null,
          companyName: row.company?.compName ?? null,
          branchId: row.iqpBranchId,
          branchCompanyId: row.branch?.brCompId ?? null,
          branchCompanyName: row.branch?.company?.compName ?? null,
          priceLevel: row.iqpPriceLevel,
          isDeleted: row.iqpIsDeleted,
        },
      ]),
    );
  }

  // ── S3 (owner Q11, 2026-12-03): another company's slab is shown, never changed ──────────────

  /**
   * Qty-wise Prices test fixes S3 (owner Q11 "show all companies", 2026-12-03) — the slab list
   * keeps every company's slabs (read-only on the screen), but a save changes only slabs of the
   * company the request works in (`companyId`), or slabs for EVERY company (company blank: their
   * rules are today's — CHAIN_HQ_ONLY / OTHER_BRANCH by the branch, nothing by the company). A
   * changed slab's STORED company and its company after the save (sent, else stored), and a new
   * slab's, must be `companyId` or blank. `companyId` null (a login that works in no company)
   * owns no company's slab. 403 AUTH_COMPANY_NOT_ALLOWED (wording variant
   * rule=OTHER_COMPANY_SLAB), field `<prefix><index>.iqp_company_id`, with iqpId, companyId and
   * params.company. An id that names no slab is left to the writer's 404.
   *
   * Review R1 (2026-12-03): the STORED slab is judged by its owner company (`slabOwnerCompany`:
   * its company, else its branch's company), so a company-blank slab on company A's branch is A's
   * — listed as another company's and never changed by B. The company after the save is judged
   * as sent (a company-blank slab's NEW branch is S3b's, which words it as a branch problem).
   */
  async assertOwnCompanySlabs(
    client: Pick<Prisma.TransactionClient, 'itemQtyPrice' | 'company'>,
    rows: readonly Pick<SaveItemQtyPriceDto, 'iqp_id' | 'iqp_company_id'>[],
    companyId: string | null,
    fieldPrefix = '',
    stored?: ReadonlyMap<string, StoredSlabScope>,
  ): Promise<void> {
    if (!rows.length) {
      return;
    }
    const known =
      stored ??
      (await this.readStoredSlabs(
        client,
        rows.filter((row) => row.iqp_id).map((row) => row.iqp_id!),
      ));
    const foreign = (id: string | null | undefined): id is string =>
      !!id && (companyId === null || id.toLowerCase() !== companyId.toLowerCase());
    const wrong = rows.flatMap((row, index) => {
      const before = row.iqp_id ? known.get(row.iqp_id.toLowerCase()) : undefined;
      const owner = before ? slabOwnerCompany(before) : null;
      const after = row.iqp_company_id !== undefined ? row.iqp_company_id : (before?.companyId ?? null);
      const other = foreign(owner?.id)
        ? { id: owner!.id, name: owner!.name }
        : foreign(after)
          ? { id: after, name: null }
          : null;
      return other
        ? [{ field: `${fieldPrefix}${index}.iqp_company_id`, iqpId: before?.iqpId ?? null, other }]
        : [];
    });
    if (!wrong.length) {
      return;
    }
    const names = await this.companyNames(
      client,
      wrong.filter((w) => !w.other.name).map((w) => w.other.id),
    );
    this.throwOtherCompany(
      wrong.map((w) => ({
        field: w.field,
        iqpId: w.iqpId,
        companyId: w.other.id,
        companyName: w.other.name ?? names.get(w.other.id.toLowerCase()) ?? null,
      })),
      companyId,
    );
  }

  /**
   * S3 on a delete / restore: each named slab's owner company (review R1: its company, else its
   * branch's) must be `companyId`, or none (company and branch blank). An id that names no slab is
   * skipped (the writer's 404). `fieldOf(index)` names the request path. 403
   * AUTH_COMPANY_NOT_ALLOWED, rule OTHER_COMPANY_SLAB.
   */
  async assertOwnCompanySlabIds(
    client: Pick<Prisma.TransactionClient, 'itemQtyPrice'>,
    ids: readonly string[],
    companyId: string | null,
    fieldOf: (index: number) => string,
    stored?: ReadonlyMap<string, StoredSlabScope>,
  ): Promise<void> {
    if (!ids.length) {
      return;
    }
    const known = stored ?? (await this.readStoredSlabs(client, ids));
    const wrong = ids.flatMap((id, index) => {
      const slab = known.get(id.toLowerCase());
      const owner = slab ? slabOwnerCompany(slab) : null;
      return slab && owner &&
        (companyId === null || owner.id.toLowerCase() !== companyId.toLowerCase())
        ? [
            {
              field: fieldOf(index),
              iqpId: slab.iqpId,
              companyId: owner.id,
              companyName: owner.name,
            },
          ]
        : [];
    });
    if (wrong.length) {
      this.throwOtherCompany(wrong, companyId);
    }
  }

  /** POST /create's S3 check: the login's company, rows indexed as the batch (`<index>.iqp_company_id`). */
  async assertOwnCompanySlabsOf(
    rows: readonly Pick<SaveItemQtyPriceDto, 'iqp_id' | 'iqp_company_id'>[],
  ): Promise<void> {
    return this.assertOwnCompanySlabs(this.prisma, rows, this.requestContextService.getCompanyId());
  }

  /** DELETE /delete and POST /restore's S3 check: `iqp_id`, or `<index>.iqp_id` for a batch. */
  async assertOwnCompanySlabIdsOf(ids: string | readonly string[]): Promise<void> {
    const list = typeof ids === 'string' ? [ids] : ids;
    return this.assertOwnCompanySlabIds(
      this.prisma,
      list,
      this.requestContextService.getCompanyId(),
      (index) => (typeof ids === 'string' ? 'iqp_id' : `${index}.iqp_id`),
    );
  }

  /** companys.comp_name of the ids given, keyed lower-case (only to word a refusal). */
  private async companyNames(
    client: Pick<Prisma.TransactionClient, 'company'>,
    ids: readonly string[],
  ): Promise<Map<string, string>> {
    const unique = [...new Set(ids.map((id) => id.toLowerCase()))];
    if (!unique.length) {
      return new Map();
    }
    const rows = await client.company.findMany({
      where: { compId: { in: unique } },
      select: { compId: true, compName: true },
    });
    return new Map(rows.map((row) => [row.compId.toLowerCase(), row.compName]));
  }

  private throwOtherCompany(
    wrong: ReadonlyArray<{
      field: string;
      iqpId: string | null;
      companyId: string;
      companyName: string | null;
    }>,
    companyId: string | null,
  ): never {
    throwInventoryForbidden<OtherCompanySlabErrorDetail>("Another company's slab", [
      ...wrong.map((w): OtherCompanySlabErrorDetail => {
        const company = w.companyName ?? w.companyId;
        return {
          field: w.field,
          code: AuthErrorCode.COMPANY_NOT_ALLOWED,
          message: companyId
            ? `This slab is for company ${company}, not the company this login works in: it is ` +
              'shown here but can be changed only from that company.'
            : `This login works in no company, so the slab for company ${company} cannot be changed.`,
          rule: OTHER_COMPANY_SLAB_RULE,
          iqpId: w.iqpId,
          companyId: w.companyId,
          params: { company },
        };
      }),
    ]);
  }

  // ── S3b (coordinator, 2026-12-03): a slab's branch is a branch of the slab's company ─────────

  /**
   * Qty-wise Prices test fixes S3b — a slab ADDED or CHANGED with a branch must name a branch of
   * the slab's company (its company after the save: sent, else stored), or, for a slab for every
   * company (company blank), a branch of the request's company (`companyId`). A blank branch is
   * not judged here (CHAIN_HQ_ONLY's). A sent slab that changes nothing (`sameSlabFigures` of it
   * after the save and as stored) is untouched and not judged, so a stored slab already on another
   * company's branch (the Q12 "hap chennai" leftovers) stays listed and deletable; changing it
   * means picking its company's branch. An id that names no slab is the writer's 404. Run after
   * S3 (the company), before the level / HQ / own-branch rules. 403 AUTH_BRANCH_NOT_ALLOWED
   * (wording variant rule=SLAB_BRANCH_OF_COMPANY), field `<prefix><index>.iqp_branch_id`, with
   * iqpId, branchId, branchCompanyId, companyId and params branch / company.
   */
  async assertSlabBranchesOfCompany(
    client: Pick<Prisma.TransactionClient, 'itemQtyPrice' | 'company' | 'branchMaster'>,
    rows: readonly SaveItemQtyPriceDto[],
    companyId: string | null,
    fieldPrefix = '',
    stored?: ReadonlyMap<string, StoredSlabScope>,
  ): Promise<void> {
    const named = rows.filter(
      (row) => row.iqp_branch_id || (row.iqp_id && row.iqp_branch_id === undefined),
    );
    if (!named.length) {
      return;
    }
    const known =
      stored ??
      (await this.readStoredSlabs(
        client,
        rows.filter((row) => row.iqp_id).map((row) => row.iqp_id!),
      ));
    const lower = (id: string | null | undefined) => id?.toLowerCase() ?? null;
    const candidates = rows.flatMap((row, index) => {
      const before = row.iqp_id ? known.get(row.iqp_id.toLowerCase()) : undefined;
      if (row.iqp_id && !before) {
        return []; // names no slab: the writer's 404
      }
      const branchId =
        row.iqp_branch_id !== undefined ? row.iqp_branch_id : (before?.branchId ?? null);
      if (!branchId) {
        return [];
      }
      const slabCompany =
        row.iqp_company_id !== undefined ? row.iqp_company_id : (before?.companyId ?? null);
      return [{ row, index, iqpId: before?.iqpId ?? null, branchId, owner: slabCompany || companyId }];
    });
    if (!candidates.length) {
      return;
    }
    const branchOf = await this.branchesById(
      client,
      candidates.map((c) => c.branchId),
    );
    const misplaced = candidates.filter(
      (c) => !c.owner || lower(branchOf.get(lower(c.branchId)!)?.brCompId) !== lower(c.owner),
    );
    if (!misplaced.length) {
      return;
    }
    // Untouched (sent, nothing changed) is not judged: read the full stored rows of the
    // misplaced updates only, and compare as save-with-rates' S1 does.
    const updates = misplaced.filter((c) => c.iqpId).map((c) => c.iqpId!);
    const full = updates.length
      ? await client.itemQtyPrice.findMany({ where: { iqpId: { in: updates } } })
      : [];
    const storedOf = new Map(full.map((record) => [record.iqpId.toLowerCase(), storedSlabOf(record)]));
    const wrong = misplaced.filter((c) => {
      const was = c.iqpId ? storedOf.get(c.iqpId.toLowerCase()) : undefined;
      return !was || !sameSlabFigures(slabAfterSave(c.row, was), was);
    });
    if (!wrong.length) {
      return;
    }
    const names = await this.companyNames(
      client,
      wrong.filter((w) => w.owner).map((w) => w.owner!),
    );
    throwInventoryForbidden<SlabBranchErrorDetail>("Another company's branch", [
      ...wrong.map((w): SlabBranchErrorDetail => {
        const branch = branchOf.get(lower(w.branchId)!);
        const branchName = branch?.brName ?? w.branchId;
        const company = w.owner
          ? (names.get(w.owner.toLowerCase()) ?? w.owner)
          : 'the company this login works in';
        return {
          field: `${fieldPrefix}${w.index}.iqp_branch_id`,
          code: AuthErrorCode.BRANCH_NOT_ALLOWED,
          message: w.owner
            ? `Branch ${branchName} is not a branch of company ${company}: a slab of ${company} ` +
              'can name only one of its own branches.'
            : `This login works in no company, so a slab for every company cannot name branch ${branchName}.`,
          rule: SLAB_BRANCH_OF_COMPANY_RULE,
          iqpId: w.iqpId,
          branchId: w.branchId,
          branchCompanyId: branch?.brCompId ?? null,
          companyId: w.owner,
          params: { branch: branchName, company },
        };
      }),
    ]);
  }

  /** POST /create's S3b check: the login's company, rows indexed as the batch (`<index>.iqp_branch_id`). */
  async assertSlabBranchesOfCompanyOf(rows: readonly SaveItemQtyPriceDto[]): Promise<void> {
    return this.assertSlabBranchesOfCompany(
      this.prisma,
      rows,
      this.requestContextService.getCompanyId(),
    );
  }

  /**
   * branch_master rows by id, keyed lower-case: the branch's own company (br_comp_id) and name.
   * S3b's read, and Qty-wise Prices' `iqp_other_company` for a company-blank slab (review R1).
   */
  async branchesById(
    client: Pick<Prisma.TransactionClient, 'branchMaster'>,
    ids: ReadonlyArray<string | null | undefined>,
  ): Promise<Map<string, { brId: string; brCompId: string; brName: string }>> {
    const unique = [...new Set(ids.filter((id): id is string => !!id).map((id) => id.toLowerCase()))];
    if (!unique.length) {
      return new Map();
    }
    const rows = await client.branchMaster.findMany({
      where: { brId: { in: unique } },
      select: { brId: true, brCompId: true, brName: true },
    });
    return new Map(rows.map((row) => [row.brId.toLowerCase(), row]));
  }

  // ── Review R3 (2026-12-03): the slab's item is one the login's company can see ───────────────

  /**
   * Review R3 — /create, /delete and /restore never checked the item: an Amazon login could add
   * a slab on another company's item. Each item named must be live and visible — the WHERE of
   * Change Selling Price / save-with-rates' item read (CostPriceBulkGateway.findItem): not
   * deleted, company blank or `companyId`, branch blank or `branchId`. `branchId` null (a login
   * with no branch: no registered counter, no branch on the user) judges the company only.
   * `companyId` null sees only company-blank items. 404 LOOKUP_ITEM_NOT_FOUND, one entry per bad
   * row (`field`, `itemId`), before the company / branch checks, so a hidden item's slab answers
   * 404 and no 403 names its company.
   */
  async assertItemsVisible(
    client: Pick<Prisma.TransactionClient, '$queryRaw'>,
    entries: ReadonlyArray<{ itemId: string; field: string }>,
    companyId: string | null,
    branchId: string | null,
  ): Promise<void> {
    const ids = [...new Set(entries.map((entry) => entry.itemId.toLowerCase()))];
    if (!ids.length) {
      return;
    }
    const seen = await client.$queryRaw<Array<{ itemId: string }>>`
      SELECT i.item_id::text AS "itemId"
        FROM inventory.item_master i
       WHERE i.item_id = ANY(${ids}::uuid[])
         AND i.item_is_deleted = false
         AND (i.item_company_id IS NULL OR i.item_company_id = ${companyId}::uuid)
         AND (${branchId}::uuid IS NULL OR i.item_branch_id IS NULL
              OR i.item_branch_id = ${branchId}::uuid)`;
    const visible = new Set(seen.map((row) => row.itemId.toLowerCase()));
    const hidden = entries.filter((entry) => !visible.has(entry.itemId.toLowerCase()));
    if (!hidden.length) {
      return;
    }
    throw new NotFoundException(
      buildErrorResponse<ItemNotVisibleErrorDetail>('Item not found', [
        ...hidden.map(
          (entry): ItemNotVisibleErrorDetail => ({
            field: entry.field,
            code: COST_BULK_ITEM_NOT_FOUND,
            message: `No live item ${entry.itemId} at this company${branchId ? ' and branch' : ''}.`,
            itemId: entry.itemId,
          }),
        ),
      ]),
    );
  }

  /**
   * POST /create's R3 check, by the login's company and branch: each row's item
   * (`<index>.iqp_item_id`), and an updated slab's stored item too (`<index>.iqp_id`).
   */
  async assertItemsVisibleOf(
    rows: readonly Pick<SaveItemQtyPriceDto, 'iqp_id' | 'iqp_item_id'>[],
  ): Promise<void> {
    const known = await this.readStoredSlabs(
      this.prisma,
      rows.filter((row) => row.iqp_id).map((row) => row.iqp_id!),
    );
    const entries = rows.flatMap((row, index) => {
      const stored = row.iqp_id ? known.get(row.iqp_id.toLowerCase()) : undefined;
      return [
        ...(row.iqp_item_id ? [{ itemId: row.iqp_item_id, field: `${index}.iqp_item_id` }] : []),
        ...(stored && stored.itemId.toLowerCase() !== row.iqp_item_id?.toLowerCase()
          ? [{ itemId: stored.itemId, field: `${index}.iqp_id` }]
          : []),
      ];
    });
    return this.assertItemsVisible(
      this.prisma,
      entries,
      this.requestContextService.getCompanyId(),
      await this.ownBranchId(),
    );
  }

  /** DELETE /delete and POST /restore's R3 check: each named slab's item (`iqp_id` / `<index>.iqp_id`). */
  async assertSlabItemsVisibleOf(ids: string | readonly string[]): Promise<void> {
    const list = typeof ids === 'string' ? [ids] : ids;
    const known = await this.readStoredSlabs(this.prisma, list);
    const entries = list.flatMap((id, index) => {
      const slab = known.get(id.toLowerCase());
      return slab
        ? [{ itemId: slab.itemId, field: typeof ids === 'string' ? 'iqp_id' : `${index}.iqp_id` }]
        : [];
    });
    return this.assertItemsVisible(
      this.prisma,
      entries,
      this.requestContextService.getCompanyId(),
      await this.ownBranchId(),
    );
  }

  /**
   * C6 / Q12 — a slab's price level, as it will stand after the save (sent,
   * else the stored one on an update), must be blank (all levels) or an ACTIVE
   * level 1–4 of the Price Level master (`fixed.price_levels`, what the screens
   * read). 422 `ITEM_QTY_PRICE_LEVEL_NOT_SELLING`, field `<prefix><index>.iqp_price_level`.
   */
  async assertSellingLevels(
    client: Pick<Prisma.TransactionClient, '$queryRaw' | 'itemQtyPrice'>,
    rows: readonly Pick<SaveItemQtyPriceDto, 'iqp_id' | 'iqp_price_level'>[],
    fieldPrefix = '',
    stored?: ReadonlyMap<string, StoredSlabScope>,
  ): Promise<void> {
    if (!rows.length) {
      return;
    }
    const known =
      stored ??
      (await this.readStoredSlabs(
        client,
        rows
          .filter((row) => row.iqp_id && row.iqp_price_level === undefined)
          .map((row) => row.iqp_id!),
      ));
    const active = await this.activeSellingLevels(client);
    const wrong = rows
      .map((row, index) => ({
        index,
        level:
          row.iqp_price_level !== undefined
            ? row.iqp_price_level
            : row.iqp_id
              ? (known.get(row.iqp_id.toLowerCase())?.priceLevel ?? null)
              : null,
      }))
      .filter(({ level }) => !isSellingSlabLevel(level, active));
    if (!wrong.length) {
      return;
    }
    throwUnprocessable<ItemQtyPriceErrorDetail>('A slab names a price level that is not for sale', [
      ...wrong.map(({ index, level }) => ({
        field: `${fieldPrefix}${index}.iqp_price_level`,
        code: ItemQtyPriceErrorCode.LEVEL_NOT_SELLING,
        message:
          `Price level ${level} is not an active selling level. Pick an active level 1–4 ` +
          `(${active.length ? active.join(', ') : 'none is active'}), or leave it blank for all levels.`,
      })),
    ]);
  }

  /**
   * Q9 (D16) — a slab for ALL branches (branch blank after the save: sent, else
   * stored) may only be saved by a head-office user type (`isHqUserType`, menu
   * 30's list): two branches working offline could otherwise both save the
   * same slab and break `uq_iqp_slab` at sync. 403 `ITEM_QTY_PRICE_CHAIN_HQ_ONLY`.
   */
  async assertChainSlabsAllowed(
    client: Pick<Prisma.TransactionClient, 'itemQtyPrice'>,
    rows: readonly Pick<SaveItemQtyPriceDto, 'iqp_id' | 'iqp_branch_id'>[],
    fieldPrefix = '',
    stored?: ReadonlyMap<string, StoredSlabScope>,
  ): Promise<void> {
    if (!rows.length || isHqUserType(this.requestContextService.getUserType())) {
      return;
    }
    const known =
      stored ??
      (await this.readStoredSlabs(
        client,
        rows
          .filter((row) => row.iqp_id && row.iqp_branch_id === undefined)
          .map((row) => row.iqp_id!),
      ));
    const chain = rows
      .map((row, index) => ({
        index,
        branchId:
          row.iqp_branch_id !== undefined
            ? row.iqp_branch_id
            : row.iqp_id
              ? (known.get(row.iqp_id.toLowerCase())?.branchId ?? null)
              : null,
      }))
      .filter(({ branchId }) => branchId === null);
    if (!chain.length) {
      return;
    }
    throwInventoryForbidden<ItemQtyPriceErrorDetail>('A slab for all branches needs head office', [
      ...chain.map(({ index }) => ({
        field: `${fieldPrefix}${index}.iqp_branch_id`,
        code: ItemQtyPriceErrorCode.CHAIN_HQ_ONLY,
        message:
          'A slab for all branches can only be saved by head office. Pick this branch for the slab.',
      })),
    ]);
  }

  /**
   * S2 (owner Q5, 2026-12-03) on a batch, before anything is read: every row's sent figures in
   * range (slabValueErrors), all rows at once. 422 ITEM_QTY_PRICE_PCT_RANGE / _VALUE_NEGATIVE,
   * field `<prefix><index>.<figure>` (save-with-rates: `slabs.<i>.iqp_disc_pct`).
   */
  assertSlabValues(
    rows: readonly Pick<SaveItemQtyPriceDto, 'iqp_disc_pct' | 'iqp_flat_off' | 'iqp_price'>[],
    fieldPrefix = '',
  ): void {
    const errors = rows.flatMap((row, index) => slabValueErrors(row, `${fieldPrefix}${index}.`));
    if (errors.length) {
      throwUnprocessable<ItemQtyPriceErrorDetail>('A slab value is out of range', errors);
    }
  }

  /** POST /create's C6 check: rows indexed as the batch (`<index>.iqp_price_level`). */
  async assertSellingLevelsOf(
    rows: readonly Pick<SaveItemQtyPriceDto, 'iqp_id' | 'iqp_price_level'>[],
  ): Promise<void> {
    return this.assertSellingLevels(this.prisma, rows);
  }

  /** POST /create's Q9 check: rows indexed as the batch (`<index>.iqp_branch_id`). */
  async assertChainSlabsAllowedOf(
    rows: readonly Pick<SaveItemQtyPriceDto, 'iqp_id' | 'iqp_branch_id'>[],
  ): Promise<void> {
    return this.assertChainSlabsAllowed(this.prisma, rows);
  }

  /** Price levels 1–4 that are active on the Price Level master (fixed.price_levels). */
  async activeSellingLevels(
    client: Pick<Prisma.TransactionClient, '$queryRaw'>,
  ): Promise<number[]> {
    const rows = await client.$queryRaw<Array<{ id: number }>>`
      SELECT price_lvl_id::int AS id
        FROM fixed.price_levels
       WHERE price_lvl_id BETWEEN 1 AND 4
         AND price_lvl_is_active IS TRUE
         AND "price_lvl_isDeleted" IS NOT TRUE
       ORDER BY 1`;
    return rows.map((row) => Number(row.id));
  }

  /**
   * Every live slab of one item, all scopes, in the /get payload shape (names
   * resolved), unit → lower bound → id. Qty-wise Prices' get-with-rates.
   */
  async listForItem(
    itemId: string,
    client: Pick<Prisma.TransactionClient, 'itemQtyPrice'> = this.prisma,
  ): Promise<ItemQtyPricePayload[]> {
    const rows = await client.itemQtyPrice.findMany({
      where: { iqpItemId: itemId, iqpIsDeleted: false },
      include: ITEM_QTY_PRICE_INCLUDE,
      orderBy: [{ iqpItemUnitId: 'asc' }, { iqpFromQty: 'asc' }, { iqpId: 'asc' }],
    });
    return rows.map((row) => this.toPayload(row));
  }

  private async saveItemQtyPrice(
    tx: Prisma.TransactionClient,
    saveItemQtyPriceDto: SaveItemQtyPriceDto,
  ): Promise<ItemQtyPricePayload> {
    if (saveItemQtyPriceDto.iqp_id) {
      return this.updateItemQtyPrice(tx, saveItemQtyPriceDto);
    }
    return this.createItemQtyPrice(tx, saveItemQtyPriceDto);
  }

  private async setDeletedItemQtyPrice(
    tx: Prisma.TransactionClient,
    iqpId: string,
    wantDeleted: boolean,
  ): Promise<ItemQtyPriceDeleteResult> {
    // Found regardless of its deleted state: restore needs the deleted row.
    const existing = await tx.itemQtyPrice.findFirst({
      where: { iqpId },
      include: ITEM_QTY_PRICE_INCLUDE,
    });
    if (!existing) {
      this.throwNotFound(iqpId);
    }

    assertDeleteState(existing.iqpIsDeleted, wantDeleted, {
      label: 'qty price slab',
      idField: 'iqp_id',
      restoreRoute: '/item-qty-prices/restore',
      alreadyDeletedCode: ItemQtyPriceErrorCode.ALREADY_DELETED,
      notDeletedCode: ItemQtyPriceErrorCode.NOT_DELETED,
    });
    const wasDeleted = existing.iqpIsDeleted;
    const nextDeleted = wantDeleted;
    const modifiedOn = new Date();
    const modifiedBy = this.requestContextService.getUserId() ?? DEFAULT_ACTOR;
    // Guarded update: only flips if state hasn't changed since the read.
    const moved = await this.priceWriter.setQtyPriceDeleted(
      tx,
      PRICE_ORIGIN.QTY_PRICE,
      iqpId,
      wasDeleted,
      { iqpIsDeleted: nextDeleted, iqpModifiedOn: modifiedOn, iqpModifiedBy: modifiedBy },
    );
    if (moved === 0) {
      this.throwNotFound(iqpId);
    }

    const originalRecord = this.toPayload(existing);
    const modifiedRecord = this.toPayload({
      ...existing,
      iqpIsDeleted: nextDeleted,
      iqpModifiedOn: modifiedOn,
      iqpModifiedBy: modifiedBy,
    });
    await this.auditLogService.logEntityChange(
      {
        action: nextDeleted ? 'cancel' : 'update',
        tableName: ITEM_QTY_PRICE_TABLE_NAME,
        screenName: ITEM_QTY_PRICE_AUDIT_SCREEN_NAME,
        screenType: 'master',
        pk: iqpId,
        displayName: this.buildDisplayName(existing),
        originalRecord,
        modifiedRecord,
        userId: modifiedBy,
        notes: nextDeleted ? 'Item qty price soft deleted' : 'Item qty price restored',
      },
      tx,
    );

    return { iqp_id: iqpId, deleted: nextDeleted };
  }

  private async createItemQtyPrice(
    tx: Prisma.TransactionClient,
    saveItemQtyPriceDto: SaveItemQtyPriceDto,
  ): Promise<ItemQtyPricePayload> {
    const effectiveFrom = this.parseRequiredDate(
      saveItemQtyPriceDto.iqp_effective_from,
      'iqp_effective_from',
    );
    const effectiveTo =
      this.parseOptionalDate(saveItemQtyPriceDto.iqp_effective_to, 'iqp_effective_to') ?? null;
    this.validateDateRange(effectiveFrom, effectiveTo);
    this.validateQtyRange(
      saveItemQtyPriceDto.iqp_from_qty ?? 0,
      saveItemQtyPriceDto.iqp_to_qty ?? null,
    );
    this.validateValueRanges(saveItemQtyPriceDto);
    this.validatePriceValue(saveItemQtyPriceDto, null);
    await this.assertUnitOfItem(
      tx,
      saveItemQtyPriceDto.iqp_item_id,
      saveItemQtyPriceDto.iqp_item_unit_id,
    );

    const now = new Date();
    const createdBy = resolveActor(
      saveItemQtyPriceDto.iqp_created_by,
      this.requestContextService.getUserId(),
    );
    const data: Prisma.ItemQtyPriceUncheckedCreateInput = {
      iqpItemId: saveItemQtyPriceDto.iqp_item_id,
      iqpItemUnitId: saveItemQtyPriceDto.iqp_item_unit_id,
      iqpEffectiveFrom: effectiveFrom,
      iqpCreatedOn: now,
      iqpCreatedBy: createdBy,
    };
    this.applyOptionalFields(data, saveItemQtyPriceDto);
    const created = await this.priceWriter.createQtyPrice(
      tx,
      PRICE_ORIGIN.QTY_PRICE,
      data,
      ITEM_QTY_PRICE_INCLUDE,
    );
    const payload = this.toPayload(created);
    await this.auditLogService.logEntityChange(
      {
        action: 'New',
        tableName: ITEM_QTY_PRICE_TABLE_NAME,
        screenName: ITEM_QTY_PRICE_AUDIT_SCREEN_NAME,
        screenType: 'master',
        pk: payload.iqp_id,
        displayName: this.buildDisplayName(created),
        originalRecord: null,
        modifiedRecord: payload,
        userId: createdBy,
        notes: 'Item qty price created',
      },
      tx,
    );
    return payload;
  }
  private async updateItemQtyPrice(
    tx: Prisma.TransactionClient,
    saveItemQtyPriceDto: SaveItemQtyPriceDto,
  ): Promise<ItemQtyPricePayload> {
    const iqpId = saveItemQtyPriceDto.iqp_id!;
    const existing = await tx.itemQtyPrice.findFirst({
      where: { iqpId, iqpIsDeleted: false },
      include: ITEM_QTY_PRICE_INCLUDE,
    });
    if (!existing) {
      this.throwNotFound(iqpId);
    }
    const nextEffectiveFrom = this.parseRequiredDate(
      saveItemQtyPriceDto.iqp_effective_from,
      'iqp_effective_from',
    );
    // `!== undefined`, not hasOwnProperty: every declared DTO field is an own
    // property (ES2022 class fields), so an omitted bound was validated as 0 /
    // open while the stored one was kept. An explicit null still clears.
    const nextEffectiveTo =
      saveItemQtyPriceDto.iqp_effective_to !== undefined
        ? (this.parseOptionalDate(saveItemQtyPriceDto.iqp_effective_to, 'iqp_effective_to') ?? null)
        : existing.iqpEffectiveTo;
    this.validateDateRange(nextEffectiveFrom, nextEffectiveTo);
    const nextFromQty =
      saveItemQtyPriceDto.iqp_from_qty !== undefined
        ? saveItemQtyPriceDto.iqp_from_qty
        : toNumber(existing.iqpFromQty);
    const nextToQty =
      saveItemQtyPriceDto.iqp_to_qty !== undefined
        ? saveItemQtyPriceDto.iqp_to_qty
        : toNullableNumber(existing.iqpToQty);
    this.validateQtyRange(nextFromQty, nextToQty);
    this.validateValueRanges(saveItemQtyPriceDto);
    this.validatePriceValue(saveItemQtyPriceDto, existing);
    await this.assertUnitOfItem(
      tx,
      saveItemQtyPriceDto.iqp_item_id,
      saveItemQtyPriceDto.iqp_item_unit_id,
    );
    const data: Prisma.ItemQtyPriceUncheckedUpdateInput = {
      iqpItemId: saveItemQtyPriceDto.iqp_item_id,
      iqpItemUnitId: saveItemQtyPriceDto.iqp_item_unit_id,
      iqpEffectiveFrom: nextEffectiveFrom,
      iqpModifiedOn: new Date(),
      iqpModifiedBy: resolveActor(
        saveItemQtyPriceDto.iqp_modified_by,
        this.requestContextService.getUserId(),
      ),
    };
    this.applyOptionalFields(data, saveItemQtyPriceDto);
    const updated = await this.priceWriter.updateQtyPrice(
      tx,
      PRICE_ORIGIN.QTY_PRICE,
      iqpId,
      data,
      ITEM_QTY_PRICE_INCLUDE,
    );
    const payload = this.toPayload(updated);
    await this.auditLogService.logEntityChange(
      {
        action: 'update',
        tableName: ITEM_QTY_PRICE_TABLE_NAME,
        screenName: ITEM_QTY_PRICE_AUDIT_SCREEN_NAME,
        screenType: 'master',
        pk: iqpId,
        displayName: this.buildDisplayName(updated),
        originalRecord: this.toPayload(existing),
        modifiedRecord: payload,
        userId: payload.iqp_modified_by ?? this.requestContextService.getUserId() ?? DEFAULT_ACTOR,
        notes: 'Item qty price updated',
      },
      tx,
    );
    return payload;
  }
  private applyOptionalFields(
    data: Prisma.ItemQtyPriceUncheckedCreateInput | Prisma.ItemQtyPriceUncheckedUpdateInput,
    saveItemQtyPriceDto: SaveItemQtyPriceDto,
  ): void {
    if (hasOwnProperty(saveItemQtyPriceDto, 'iqp_company_id'))
      data.iqpCompanyId = saveItemQtyPriceDto.iqp_company_id;
    if (hasOwnProperty(saveItemQtyPriceDto, 'iqp_branch_id'))
      data.iqpBranchId = saveItemQtyPriceDto.iqp_branch_id;
    if (hasOwnProperty(saveItemQtyPriceDto, 'iqp_party_id'))
      data.iqpPartyId = saveItemQtyPriceDto.iqp_party_id;
    if (hasOwnProperty(saveItemQtyPriceDto, 'iqp_price_level'))
      data.iqpPriceLevel = saveItemQtyPriceDto.iqp_price_level;
    if (hasOwnProperty(saveItemQtyPriceDto, 'iqp_from_qty'))
      data.iqpFromQty = saveItemQtyPriceDto.iqp_from_qty;
    if (hasOwnProperty(saveItemQtyPriceDto, 'iqp_to_qty'))
      data.iqpToQty = saveItemQtyPriceDto.iqp_to_qty;
    if (hasOwnProperty(saveItemQtyPriceDto, 'iqp_price_mode'))
      data.iqpPriceMode = saveItemQtyPriceDto.iqp_price_mode;
    if (hasOwnProperty(saveItemQtyPriceDto, 'iqp_disc_pct'))
      data.iqpDiscPct = saveItemQtyPriceDto.iqp_disc_pct;
    if (hasOwnProperty(saveItemQtyPriceDto, 'iqp_flat_off'))
      data.iqpFlatOff = saveItemQtyPriceDto.iqp_flat_off;
    if (hasOwnProperty(saveItemQtyPriceDto, 'iqp_price'))
      data.iqpPrice = saveItemQtyPriceDto.iqp_price;
    if (hasOwnProperty(saveItemQtyPriceDto, 'iqp_is_tax_incl'))
      data.iqpIsTaxIncl = saveItemQtyPriceDto.iqp_is_tax_incl;
    if (hasOwnProperty(saveItemQtyPriceDto, 'iqp_effective_to'))
      data.iqpEffectiveTo = this.parseOptionalDate(
        saveItemQtyPriceDto.iqp_effective_to,
        'iqp_effective_to',
      );
    if (hasOwnProperty(saveItemQtyPriceDto, 'iqp_is_active'))
      data.iqpIsActive = saveItemQtyPriceDto.iqp_is_active;
    if (hasOwnProperty(saveItemQtyPriceDto, 'iqp_sync_date'))
      data.iqpSyncDate = this.parseOptionalDate(saveItemQtyPriceDto.iqp_sync_date, 'iqp_sync_date');
  }
  /** S2 (owner Q5) — the figures this row sends in range (slabValueErrors): 422, bare fields. */
  private validateValueRanges(saveItemQtyPriceDto: SaveItemQtyPriceDto): void {
    const errors = slabValueErrors(saveItemQtyPriceDto);
    if (errors.length) {
      throwUnprocessable<ItemQtyPriceErrorDetail>('A slab value is out of range', errors);
    }
  }
  /**
   * Notes 139 A4 — a slab must state the figure its mode prices by: a fixed
   * price with no price, or a % mode with no %, was saved and meant nothing.
   * On an update an omitted figure is the stored one.
   */
  private validatePriceValue(
    saveItemQtyPriceDto: SaveItemQtyPriceDto,
    existing: ItemQtyPrice | null,
  ): void {
    const mode = saveItemQtyPriceDto.iqp_price_mode ?? existing?.iqpPriceMode ?? 'P';
    const [field, sent, stored] =
      mode === 'F'
        ? (['iqp_price', saveItemQtyPriceDto.iqp_price, existing?.iqpPrice] as const)
        : mode === 'R'
          ? (['iqp_flat_off', saveItemQtyPriceDto.iqp_flat_off, existing?.iqpFlatOff] as const)
          : (['iqp_disc_pct', saveItemQtyPriceDto.iqp_disc_pct, existing?.iqpDiscPct] as const);
    const value = sent !== undefined ? sent : toNullableNumber(stored ?? null);
    if (value === null || value === undefined) {
      throwInventoryBadRequest<ItemQtyPriceErrorDetail>('Validation failed', [
        {
          field,
          code: ItemQtyPriceErrorCode.VALUE_REQUIRED,
          message: `Price mode ${mode} needs ${field}.`,
        },
      ]);
    }
  }
  /**
   * Notes 139 A4 — fk_iqp_item_unit only proves the unit row exists; the slab
   * must name a live unit row OF its own item, or it prices item A in a unit of
   * item B.
   */
  private async assertUnitOfItem(
    tx: Prisma.TransactionClient,
    itemId: string,
    itemUnitId: string,
  ): Promise<void> {
    const unit = await tx.itemUnitConversion.findFirst({
      where: { iucId: itemUnitId, iucItemId: itemId, iucIsDeleted: false },
      select: { iucId: true },
    });
    if (!unit) {
      throwInventoryBadRequest<ItemQtyPriceErrorDetail>('Validation failed', [
        {
          field: 'iqp_item_unit_id',
          code: ItemQtyPriceErrorCode.UNIT_NOT_OF_ITEM,
          message: `${itemUnitId} is not a live unit of item ${itemId}.`,
        },
      ]);
    }
  }
  /**
   * Notes 139 A4 — two live slabs of one item, unit and scope (company, branch,
   * party, price level; NULL = all, compared as a value) may not share a qty
   * on a shared date: [from, to) against [from, to), effective dates inclusive,
   * a NULL upper bound open. uq_iqp_slab only refuses an exact duplicate.
   * Overlapping a deleted slab is fine; overlapping an inactive one is not, so
   * switching it back on cannot create the clash.
   */
  private async assertNoOverlaps(
    tx: Prisma.TransactionClient,
    iqpIds: readonly string[],
    shape: 'indexed' | 'single',
    column: 'iqp_from_qty' | 'iqp_id',
  ): Promise<void> {
    if (!iqpIds.length) {
      return;
    }
    // One lock per item, taken in item order: two saves of one item's ladder
    // would otherwise each pass before the other commits.
    await tx.$queryRaw<Array<{ locked: number }>>`
      SELECT count(pg_advisory_xact_lock(hashtext('inventory.item_qty_price'), hashtext(k)))::int AS locked
        FROM (SELECT DISTINCT iqp_item_id::text AS k
                FROM inventory.item_qty_price
               WHERE iqp_id = ANY(${iqpIds}::uuid[])
               ORDER BY 1) AS items
    `;
    const [clash] = await tx.$queryRaw<
      Array<{
        iqp_id: string;
        other_id: string;
        other_from: string;
        other_to: string | null;
        other_effective_from: string;
        other_effective_to: string | null;
      }>
    >`
      SELECT r.iqp_id::text,
             o.iqp_id::text                AS other_id,
             o.iqp_from_qty::text          AS other_from,
             o.iqp_to_qty::text            AS other_to,
             o.iqp_effective_from::text    AS other_effective_from,
             o.iqp_effective_to::text      AS other_effective_to
        FROM inventory.item_qty_price r
        JOIN inventory.item_qty_price o
          ON o.iqp_id <> r.iqp_id
         AND o.iqp_is_deleted = false
         AND o.iqp_item_id = r.iqp_item_id
         AND o.iqp_item_unit_id = r.iqp_item_unit_id
         AND o.iqp_company_id IS NOT DISTINCT FROM r.iqp_company_id
         AND o.iqp_branch_id IS NOT DISTINCT FROM r.iqp_branch_id
         AND o.iqp_party_id IS NOT DISTINCT FROM r.iqp_party_id
         AND o.iqp_price_level IS NOT DISTINCT FROM r.iqp_price_level
         AND o.iqp_from_qty < COALESCE(r.iqp_to_qty, 'Infinity'::numeric)
         AND r.iqp_from_qty < COALESCE(o.iqp_to_qty, 'Infinity'::numeric)
         AND o.iqp_effective_from <= COALESCE(r.iqp_effective_to, 'infinity'::date)
         AND r.iqp_effective_from <= COALESCE(o.iqp_effective_to, 'infinity'::date)
       WHERE r.iqp_id = ANY(${iqpIds}::uuid[])
         AND r.iqp_is_deleted = false
       ORDER BY array_position(${iqpIds}::uuid[], r.iqp_id), o.iqp_from_qty, o.iqp_id
       LIMIT 1
    `;
    if (!clash) {
      return;
    }
    const index = iqpIds.indexOf(clash.iqp_id);
    const range = `${clash.other_from}–${clash.other_to ?? 'above'}`;
    const dates = `${clash.other_effective_from} to ${clash.other_effective_to ?? 'open'}`;
    throwInventoryConflict<ItemQtyPriceErrorDetail>('Qty price slabs overlap', [
      {
        field: shape === 'indexed' ? `${index}.${column}` : column,
        code: ItemQtyPriceErrorCode.OVERLAP,
        message:
          `The qty range overlaps slab ${clash.other_id} (${range}, ${dates}) for the same ` +
          'item, unit and scope. Close one range where the other starts, or end one date first.',
      },
    ]);
  }
  private validateDateRange(effectiveFrom: Date, effectiveTo: Date | null): void {
    if (!effectiveTo) {
      return;
    }
    if (effectiveFrom.getTime() > effectiveTo.getTime()) {
      throwInventoryBadRequest<ItemQtyPriceErrorDetail>('Validation failed', [
        {
          field: 'iqp_effective_to',
          code: ItemQtyPriceErrorCode.DATE_RANGE_INVALID,
          message: 'iqp_effective_to must be greater than or equal to iqp_effective_from',
        },
      ]);
    }
  }
  private validateQtyRange(fromQty: number, toQty: number | null): void {
    if (toQty === null) {
      return;
    }
    // iqp_to_qty is an exclusive upper bound, so it must sit strictly above the
    // inclusive lower bound.
    if (fromQty >= toQty) {
      throwInventoryBadRequest<ItemQtyPriceErrorDetail>('Validation failed', [
        {
          field: 'iqp_to_qty',
          code: ItemQtyPriceErrorCode.QTY_RANGE_INVALID,
          message: 'iqp_to_qty must be greater than iqp_from_qty',
        },
      ]);
    }
  }
  private parseRequiredDate(value: string, fieldName: string): Date {
    const parsedDate = new Date(value);
    if (Number.isNaN(parsedDate.getTime())) {
      throwInventoryBadRequest<ItemQtyPriceErrorDetail>('Validation failed', [
        {
          field: fieldName,
          code: ItemQtyPriceErrorCode.DATE_INVALID,
          message: `${fieldName} must be a valid date`,
        },
      ]);
    }
    return parsedDate;
  }
  private parseOptionalDate(
    value: string | null | undefined,
    fieldName: string,
  ): Date | null | undefined {
    if (value === undefined) {
      return undefined;
    }
    if (value === null) {
      return null;
    }
    const parsedDate = new Date(value);
    if (Number.isNaN(parsedDate.getTime())) {
      throwInventoryBadRequest<ItemQtyPriceErrorDetail>('Validation failed', [
        {
          field: fieldName,
          code: ItemQtyPriceErrorCode.DATE_INVALID,
          message: `${fieldName} must be a valid date`,
        },
      ]);
    }
    return parsedDate;
  }
  private toPayload(record: ItemQtyPriceWithNames): ItemQtyPricePayload {
    return {
      iqp_id: record.iqpId,
      iqp_company_id: record.iqpCompanyId,
      iqp_branch_id: record.iqpBranchId,
      iqp_party_id: record.iqpPartyId,
      iqp_price_level: record.iqpPriceLevel,
      iqp_item_id: record.iqpItemId,
      iqp_item_unit_id: record.iqpItemUnitId,
      iqp_from_qty: toNumber(record.iqpFromQty),
      iqp_to_qty: toNullableNumber(record.iqpToQty),
      iqp_price_mode: record.iqpPriceMode,
      iqp_disc_pct: toNullableNumber(record.iqpDiscPct),
      iqp_flat_off: toNullableNumber(record.iqpFlatOff),
      iqp_price: toNullableNumber(record.iqpPrice),
      iqp_is_tax_incl: record.iqpIsTaxIncl,
      iqp_effective_from: record.iqpEffectiveFrom?.toISOString(),
      iqp_effective_to: record.iqpEffectiveTo ? record.iqpEffectiveTo.toISOString() : null,
      iqp_is_active: record.iqpIsActive,
      iqp_is_deleted: record.iqpIsDeleted,
      iqp_sync_date: record.iqpSyncDate ? record.iqpSyncDate.toISOString() : null,
      iqp_created_on: record.iqpCreatedOn.toISOString(),
      iqp_created_by: record.iqpCreatedBy,
      iqp_modified_on: record.iqpModifiedOn.toISOString(),
      iqp_modified_by: record.iqpModifiedBy,
      // Resolved foreign-key display names (only populated on the GET/save paths
      // that join the relations; null on plain audit-trail rows).
      iqp_item_name: record.item?.itemNameEn ?? null,
      iqp_unit_name: record.itemUnitConversion?.unit?.unit_name ?? null,
      iqp_company_name: record.company?.compName ?? null,
      iqp_branch_name: record.branch?.brName ?? null,
      iqp_price_level_name: record.priceLevel?.iplName ?? null,
      iqp_party_name: record.party?.cusName ?? null,
    };
  }
  private buildDisplayName(record: ItemQtyPrice): string {
    const levelSegment = record.iqpPriceLevel ?? 'ALL';
    const upperSegment = record.iqpToQty !== null ? toNumber(record.iqpToQty) : 'ABOVE';
    return `${record.iqpItemId}:${record.iqpItemUnitId}:L${levelSegment}:[${toNumber(record.iqpFromQty)}-${upperSegment})`;
  }
  private handleWriteError(error: unknown): void {
    throwOnUniqueConstraintError<ItemQtyPriceErrorDetail>(error, 'Item qty price already exists', [
      {
        field: 'iqp_item_id',
        code: ItemQtyPriceErrorCode.DUPLICATE,
        message: 'Duplicate qty price slab is not allowed',
      },
    ]);
    if (isForeignKeyConstraintError(error)) {
      throwInventoryBadRequest<ItemQtyPriceErrorDetail>('Invalid relation reference', [
        {
          field: 'iqp_item_id',
          code: ItemQtyPriceErrorCode.REFERENCE_NOT_FOUND,
          message: 'Referenced item, unit, company, branch, or party does not exist',
        },
      ]);
    }
  }
  private throwNotFound(iqpId: string): never {
    throwInventoryNotFound<ItemQtyPriceErrorDetail>(
      'Item qty price not found',
      'iqp_id',
      `No item qty price found with id ${iqpId}`,
      ItemQtyPriceErrorCode.NOT_FOUND,
    );
  }
}
