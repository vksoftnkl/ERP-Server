import { Prisma } from '@prisma/client';
import { Injectable, Optional } from '@nestjs/common';
import { MasterErrorDetail, throwMasterNotFound } from '../../common/utils/module-service.utils';
import { MasterLookupErrorCode } from './types/master-lookup-error-codes';
import { PgService } from '../../database/pg/pg.service';
import { PrismaService } from '../../database/prisma/prisma.service';
import { AppSettingValueService } from '../settings/appSettings/app-setting-value.service';
import { RequestContextService } from '../../common/request-context/request-context.service';
import { businessTodayFor } from '../txn-date/business-day';
import { CustomerDetailQueryDto } from './dto/customer-detail-query.dto';
import { ItemPriceLookupQueryDto } from './dto/item-price-lookup-query.dto';
import { ItemPriceRefreshQueryDto } from './dto/item-price-refresh-query.dto';
import { DocumentNumberQueryDto } from './dto/document-number-query.dto';
import { ConfiguredDropdownLookup } from './lookups/configured-dropdown.lookup';
import { CustomerDetailLookup } from './lookups/customer-detail.lookup';
import { DocumentNumberLookup } from './lookups/document-number.lookup';
import { ItemPriceLookup } from './lookups/item-price.lookup';
import { buildModuleFetchers } from './lookups/module-fetchers';
import { ID_ORDERED_LOOKUP_MODULES } from './master-lookup.constants';
import {
  ACCOUNT_LOOKUP_MODULE_KEYS,
  AccountsLookupModuleKey,
  BarcodeItemLookup,
  CustomerDetail,
  DocumentNumberPayload,
  FiscalYearOption,
  FreightChargeOption,
  ItemPriceLookupPayload,
  ItemUnitCyclePayload,
  ItemUnitOption,
  LookupModuleKey,
  LOOKUP_MODULE_KEYS,
  MASTER_LOOKUP_MODULE_KEYS,
  MasterLookupDataPayload,
  NameIdOption,
  SingleModuleLookupPayload,
} from './types/master-lookup-api.types';
import { DropdownLookupConfig, ModuleFetcher } from './types/master-lookup-internal.types';
import {
  sortOptionsById,
  toDateOnly,
  toFreightChargeOption,
  toOption,
} from './utils/lookup-option.utils';
/**
 * Read-only lookups behind the master-lookup endpoints. Option lists come from
 * the dropdowns configured in `dropdown_details` where one exists, and from the
 * module's own Prisma query otherwise; the remaining endpoints are ports of the
 * legacy PL/pgSQL lookup cursors.
 */
@Injectable()
export class MasterLookupService {
  private readonly moduleFetchers: Record<LookupModuleKey, ModuleFetcher>;
  private readonly configuredDropdowns: ConfiguredDropdownLookup;
  private readonly customerDetail: CustomerDetailLookup;
  private readonly itemPrice: ItemPriceLookup;
  private readonly documentNumber: DocumentNumberLookup;
  constructor(
    private readonly prisma: PrismaService,
    pg: PgService,
    // Plan 2026-11-05 §4.4 — sales.apply_qty_prices for the item-price lookup's qty_slabs.
    @Optional() appSettings?: AppSettingValueService,
    // CSP review R1 (2026-12-03) — the login's home company, for the companies lookup.
    @Optional() private readonly requestContext?: RequestContextService,
  ) {
    this.moduleFetchers = buildModuleFetchers(prisma);
    this.configuredDropdowns = new ConfiguredDropdownLookup(prisma, pg);
    this.customerDetail = new CustomerDetailLookup(prisma);
    this.itemPrice = new ItemPriceLookup(prisma, appSettings);
    this.documentNumber = new DocumentNumberLookup(prisma);
  }
  // ─── Module option lookups ──────────────────────────────────────────────────
  /**
   * Every accounts/masters module's options, or just one when `module` is given.
   * `id` narrows each module to the row carrying it (see {@link fetchModuleItems}).
   */
  async getAllAccountsAndMasterNameIds(
    module?: LookupModuleKey,
    id?: string,
  ): Promise<MasterLookupDataPayload> {
    const configuredDropdowns = await this.configuredDropdowns.loadConfigsByModule();
    if (module) {
      const items = await this.fetchModuleItems(module, configuredDropdowns, id);
      return this.toSingleModulePayload(module, items);
    }
    const byModule = await this.fetchModules(LOOKUP_MODULE_KEYS, configuredDropdowns, id);
    return {
      accounts: pickModules(byModule, ACCOUNT_LOOKUP_MODULE_KEYS),
      masters: pickModules(byModule, MASTER_LOOKUP_MODULE_KEYS),
    };
  }
  /**
   * The master modules' options flattened into one `{ id, name }` list. `id`
   * narrows it to the single row carrying that id — one entry when the module
   * owns it, none when it does not.
   */
  async getAllMasters(module?: LookupModuleKey, id?: string): Promise<NameIdOption[]> {
    const configuredDropdowns = await this.configuredDropdowns.loadConfigsByModule();
    const moduleKeys: readonly LookupModuleKey[] = module ? [module] : MASTER_LOOKUP_MODULE_KEYS;
    const byModule = await this.fetchModules(moduleKeys, configuredDropdowns, id);
    return Object.values(byModule)
      .flat()
      .map((item) => ({ id: item.id, name: item.name }));
  }
  /** Options of one configured dropdown by id, empty when it is missing or unusable. */
  async getDropdownSqlData(dropdownId: number): Promise<NameIdOption[]> {
    const config = await this.configuredDropdowns.loadConfigById(dropdownId);
    if (!config) return [];
    return (await this.configuredDropdowns.fetchItems(config)) ?? [];
  }
  // ─── Scoped lookups ─────────────────────────────────────────────────────────
  async getBranchesByCompany(companyId: string): Promise<NameIdOption[]> {
    const rows = await this.prisma.branchMaster.findMany({
      where: {
        brCompId: companyId,
        brIsDeleted: false,
        brIsActive: true,
      },
      select: { brId: true, brName: true },
      orderBy: [{ brName: 'asc' }, { brId: 'asc' }],
    });
    return rows.map((row) => toOption(row.brId, row.brName));
  }
  /**
   * The company's years, newest first, with the CURRENT one first and flagged `isCurrent`: the
   * year holding today (the business day at the working branch), `fy_is_current` only when no
   * year holds it (txn date rule decision 63 — Start New Year never moves the flag, so from 01/04
   * the screens default to the new year by date).
   */
  async getFiscalYearsByCompany(companyId: string): Promise<FiscalYearOption[]> {
    const rows = await this.prisma.fiscalYear.findMany({
      where: {
        compId: companyId,
        isDeleted: false,
      },
      select: {
        fyId: true,
        fyYearName: true,
        fyBeginDate: true,
        fyEndDate: true,
        fyStatus: true,
        fyIsCurrent: true,
      },
      orderBy: [{ fyBeginDate: 'desc' }, { fyId: 'desc' }],
    });
    if (rows.length === 0) {
      return [];
    }
    const today = await businessTodayFor(this.prisma, {
      companyId,
      branchId: this.requestContext?.getWorkBranchId() ?? null,
    });
    const holds = (row: (typeof rows)[number]) => {
      const begin = toDateOnly(row.fyBeginDate);
      const end = toDateOnly(row.fyEndDate);
      return begin !== null && end !== null && begin <= today && today <= end;
    };
    const current = rows.find(holds) ?? rows.find((row) => row.fyIsCurrent) ?? null;
    const ordered = current ? [current, ...rows.filter((row) => row !== current)] : rows;
    return ordered.map((row) => ({
      id: row.fyId,
      name: row.fyYearName.trim(),
      beginDate: toDateOnly(row.fyBeginDate),
      endDate: toDateOnly(row.fyEndDate),
      status: row.fyStatus,
      isCurrent: row === current,
    }));
  }
  /**
   * Legacy `iflag = 9`: the active freight-charge slabs whose km range covers the
   * given distance (distance BETWEEN fr_from_km AND fr_to_km).
   *
   * Only the old per-bag weight slabs (Sales Order, Quotation): the ₹-a-kg bands
   * (fr_rate_per_kg) are the Sales Bill's and are read by /bills/auto-charges
   * (Sales Bill R3, A2-19).
   */
  async getFreightChargesForDistance(distance: number): Promise<FreightChargeOption[]> {
    const rows = await this.prisma.saleFreightCharge.findMany({
      where: {
        frIsDeleted: false,
        frIsActive: true,
        frRatePerKg: null,
        frFromKm: { lte: distance },
        frToKm: { gte: distance },
      },
      orderBy: [{ frFromKm: 'asc' }, { frFromWeight: 'asc' }],
    });
    return rows.map((row) => toFreightChargeOption(row));
  }
  /**
   * Legacy `iflag = 10` (barcode): resolve a scanned EAN code to its item and
   * selling unit. Matches item_ean_codes.ean_code case-insensitively (legacy
   * `lower(ean_code) = lower(...)`) among active, non-deleted codes.
   *
   * Company and branch are BOTH optional and independent. Each one, when
   * given, applies the legacy `IN (0, id)` shape: the item must belong to that
   * company / branch OR carry none (`item_company_id IS NULL`,
   * `item_branch_id IS NULL`), so a shared item still resolves. When both are
   * given both apply; when neither is, the lookup is by barcode alone.
   * Returns the sales flags the POS needs (allow_sales, item_status, etc.).
   */
  async getItemByBarcode(
    barcode: string,
    companyId?: string,
    branchId?: string,
  ): Promise<BarcodeItemLookup> {
    const code = barcode.trim();
    // Legacy INNER JOIN item_master ON item_id = ean.item_id
    //   AND item_comp_id IN (0, icompany_id)   — only when a company is given
    //   AND item_branch_id IN (0, ibranch_id)  — only when a branch is given.
    // Each is its own OR (the id, or null = shared); the two are ANDed.
    const scope: Prisma.ItemMasterWhereInput[] = [];
    if (companyId) {
      scope.push({ OR: [{ itemCompanyId: companyId }, { itemCompanyId: null }] });
    }
    if (branchId) {
      scope.push({ OR: [{ itemBranchId: branchId }, { itemBranchId: null }] });
    }
    const itemSelect = {
      itemId: true,
      itemNameEn: true,
      itemBatchConfig: true,
      itemAllowSales: true,
      itemIsActive: true,
      itemWeighScale: true,
    } satisfies Prisma.ItemMasterSelect;
    const ean = await this.prisma.itemEanCode.findFirst({
      where: {
        eanIsActive: true,
        eanIsDeleted: false,
        eanCode: { equals: code, mode: 'insensitive' },
      },
      select: { eanItemId: true, eanUcUnitId: true },
    });
    let item: Prisma.ItemMasterGetPayload<{ select: typeof itemSelect }> | null;
    let unitId: string | null;
    if (ean) {
      item = await this.prisma.itemMaster.findFirst({
        where: {
          itemId: ean.eanItemId,
          itemIsDeleted: false,
          ...(scope.length ? { AND: scope } : {}),
        },
        select: itemSelect,
      });
      unitId = ean.eanUcUnitId;
    } else {
      // Notes 137 B3 — a barcode typed only in the item header
      // (item_default_barcode, no EAN row) used to never scan. It is the
      // fallback, sold in the item's default unit (else its base unit, else
      // its first). Notes 137 B5 keeps a header barcode off every other live
      // item, so at most one item answers; the order only makes old data
      // deterministic.
      item = await this.prisma.itemMaster.findFirst({
        where: {
          itemIsDeleted: false,
          itemDefaultBarcode: { equals: code, mode: 'insensitive' },
          ...(scope.length ? { AND: scope } : {}),
        },
        orderBy: [{ itemNameEn: 'asc' }, { itemId: 'asc' }],
        select: itemSelect,
      });
      if (!item) {
        throwMasterNotFound<MasterErrorDetail>(
          'Barcode not found',
          'barcode',
          `No active item found for barcode ${code}`,
          MasterLookupErrorCode.BARCODE_NOT_FOUND,
        );
      }
      const unit = await this.prisma.itemUnitConversion.findFirst({
        where: { iucItemId: item.itemId, iucIsDeleted: false, iucIsActive: true },
        orderBy: [{ iucIsDefaultUnit: 'desc' }, { iucIsBaseUnit: 'desc' }, { iucUnitSlno: 'asc' }],
        select: { iucId: true },
      });
      unitId = unit?.iucId ?? null;
    }
    if (!item || !unitId) {
      throwMasterNotFound<MasterErrorDetail>(
        'Barcode not found',
        'barcode',
        !item && scope.length
          ? `Barcode ${code} is not linked to an item of ${[
              companyId ? `company ${companyId}` : null,
              branchId ? `branch ${branchId}` : null,
            ]
              .filter(Boolean)
              .join(' and ')}`
          : !item
            ? `Barcode ${code} is not linked to a valid item`
            : `Barcode ${code} names ${item.itemNameEn}, which has no live unit to sell in`,
        MasterLookupErrorCode.BARCODE_ITEM_NOT_FOUND,
      );
    }
    return {
      itemId: item.itemId,
      unitId,
      itemName: item.itemNameEn,
      batchConfig: item.itemBatchConfig,
      allowSales: item.itemAllowSales,
      itemStatus: item.itemIsActive,
      weighScale: item.itemWeighScale,
    };
  }
  /**
   * Resolve an item into its selling/purchase units from `item_unit_conversion`
   * joined to `item_unit_master`. Returns active, non-deleted conversion rows in
   * unit-slno order (base unit first). `itemUnitId` is the conversion PK (iuc_id)
   * that sale/quotation lines reference, `unitId`/`unitName` come from the unit.
   */
  async getUnitsByItem(itemId: string): Promise<ItemUnitOption[]> {
    const rows = await this.prisma.itemUnitConversion.findMany({
      where: { iucItemId: itemId, iucIsActive: true, iucIsDeleted: false },
      orderBy: [{ iucUnitSlno: 'asc' }],
      select: {
        iucId: true,
        iucUnitId: true,
        unit: { select: { unit_name: true } },
      },
    });
    return rows.map((row) => ({
      itemUnitId: row.iucId,
      unitId: row.iucUnitId,
      unitName: row.unit.unit_name,
    }));
  }
  /** Legacy `iflag = 7`: one customer's sales profile within a company. */
  async getCustomerDetail(query: CustomerDetailQueryDto): Promise<CustomerDetail> {
    return this.customerDetail.getCustomerDetail(query);
  }
  /** Legacy `getItemForSale`: one item + unit rate resolved for a sale line. */
  async getItemPriceLookup(query: ItemPriceLookupQueryDto): Promise<ItemPriceLookupPayload> {
    return this.itemPrice.getItemPriceLookup(query);
  }
  /**
   * The conversion after the one the caller has selected — the "cycle unit"
   * action of the entry screens. Returns the next iuc_id only, no price row.
   */
  async refreshItemPriceLookup(query: ItemPriceRefreshQueryDto): Promise<ItemUnitCyclePayload> {
    return this.itemPrice.refreshItemPriceLookup(query);
  }
  /**
   * A sale bill / sale order / sale quotation resolved from its printed number
   * into the (id, acc_year) key its partitioned row is addressed by.
   */
  async getDocumentByNumber(query: DocumentNumberQueryDto): Promise<DocumentNumberPayload> {
    return this.documentNumber.getDocumentByNumber(query);
  }
  // ─── Internals ──────────────────────────────────────────────────────────────
  private async fetchModules<TKey extends LookupModuleKey>(
    moduleKeys: readonly TKey[],
    configuredDropdowns: Map<LookupModuleKey, DropdownLookupConfig>,
    id?: string,
  ): Promise<Record<TKey, NameIdOption[]>> {
    const entries = await Promise.all(
      moduleKeys.map(
        async (key) => [key, await this.fetchModuleItems(key, configuredDropdowns, id)] as const,
      ),
    );
    return Object.fromEntries(entries) as Record<TKey, NameIdOption[]>;
  }

  /**
   * The configured dropdown of a module, falling back to its Prisma query.
   *
   * `id` is matched on the produced option id rather than pushed into the query:
   * a module's option id is not always its table PK (hsnCodes key on hsn_code,
   * stateCodes on state_code) and a configured dropdown's id column is whatever
   * its stored SQL selects. Matching what the caller was handed keeps a by-id
   * read consistent with the list it came from, on both paths.
   */
  private async fetchModuleItems(
    module: LookupModuleKey,
    configuredDropdowns: Map<LookupModuleKey, DropdownLookupConfig>,
    id?: string,
  ): Promise<NameIdOption[]> {
    const items = await this.fetchAllModuleItems(module, configuredDropdowns);
    return id === undefined ? items : items.filter((item) => String(item.id) === id);
  }

  private async fetchAllModuleItems(
    module: LookupModuleKey,
    configuredDropdowns: Map<LookupModuleKey, DropdownLookupConfig>,
  ): Promise<NameIdOption[]> {
    const fetched = await this.fetchModuleItemsInSourceOrder(module, configuredDropdowns);
    const items = module === 'companies' ? this.homeCompanyFirst(fetched) : fetched;
    // An ordinal module is re-ordered by id whichever path produced it: the
    // configured dropdown sorts by its own sort column (see ID_ORDERED_LOOKUP_MODULES).
    return ID_ORDERED_LOOKUP_MODULES.has(module) ? sortOptionsById(items) : items;
  }

  /**
   * CSP review R1 / D1 (owner 2026-12-03, "home company first, keep all") — the companies lookup
   * lists every active company as before (dropdown 8 "company", or the Prisma fallback; dropdown
   * 8 itself is unchanged), with the login's home company (user_master.usr_company_id, from the
   * token — never the X-Company-Id an ADMIN picked) moved to the top. The desktop takes the first
   * row as the session company, so a login starts in its home company and Switch Company still
   * offers the others. No home company, or one not in the list (inactive / deleted): the list in
   * its own order, as before.
   */
  private homeCompanyFirst(items: NameIdOption[]): NameIdOption[] {
    const home = this.requestContext?.getHomeCompanyId()?.toLowerCase() ?? null;
    const at = home === null ? -1 : items.findIndex((item) => String(item.id).toLowerCase() === home);
    if (at <= 0) {
      return items;
    }
    return [items[at], ...items.slice(0, at), ...items.slice(at + 1)];
  }

  private async fetchModuleItemsInSourceOrder(
    module: LookupModuleKey,
    configuredDropdowns: Map<LookupModuleKey, DropdownLookupConfig>,
  ): Promise<NameIdOption[]> {
    const config = configuredDropdowns.get(module);
    if (config) {
      const configured = await this.configuredDropdowns.fetchItems(config);
      if (configured !== null) return configured;
    }
    return this.moduleFetchers[module]();
  }

  private toSingleModulePayload(
    module: LookupModuleKey,
    items: NameIdOption[],
  ): SingleModuleLookupPayload {
    const scope = ACCOUNT_LOOKUP_MODULE_KEYS.includes(module as AccountsLookupModuleKey)
      ? 'accounts'
      : 'masters';
    return { scope, module, items };
  }
}

/** Narrows the fetched module map to one scope's keys, in payload order. */
function pickModules<TKey extends LookupModuleKey>(
  byModule: Record<LookupModuleKey, NameIdOption[]>,
  moduleKeys: readonly TKey[],
): Record<TKey, NameIdOption[]> {
  return Object.fromEntries(moduleKeys.map((key) => [key, byModule[key]])) as Record<
    TKey,
    NameIdOption[]
  >;
}
