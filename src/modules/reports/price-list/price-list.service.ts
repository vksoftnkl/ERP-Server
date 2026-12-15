import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import * as ExcelJS from 'exceljs';
import { PrismaService } from '../../../database/prisma/prisma.service';
import { RequestContextService } from '../../../common/request-context/request-context.service';
import type { MenuRights } from '../../../common/posting/rights';
import { isApplyQtyPricesOn } from '../../Inventory/items-qty-price-master/qty-slab.rules';
import { resolveItemTaxRates } from '../../Inventory/utils/item-tax-rate.helper';
import type {
  PriceListExportDto,
  PriceListItemDto,
  PriceListOptionsDto,
  PriceListRowsDto,
  PriceListRunDto,
} from './dto/price-list-run.dto';
import {
  PRICE_LIST_ERROR,
  assertPriceListRight,
  assertPriceListView,
  priceListRightsOf,
  refuse404,
  refuse422,
  runGone,
} from './price-list.errors';
import {
  buildRun,
  schemesOf,
  type ChangeDbRow,
  type PriceDbRow,
  type ProductRow,
  type SchemeBranchDbRow,
  type SchemeDbRow,
  type SchemeItemDbRow,
  type SchemePartyDbRow,
  type SchemeSlabDbRow,
  type SlabDbRow,
  type UnitRow,
} from './price-list.build';
import {
  D0,
  DEFAULT_LIMIT,
  GREETING_MAX,
  ITEM_CAP,
  LEVEL_LETTERS,
  MESSAGE_MAX,
  compactLevelOf,
  dec,
  dmy,
  filterRows,
  istText,
  pageOf,
  paperLevelsOf,
  paperMrp,
  qtyText,
  rateLine,
  starText,
  stockOf,
  tilesOf,
  withoutCost,
  custRateHiddenReason,
  customerLevelOf,
  HIDDEN_RATE_TEXT,
  withoutCustRate,
} from './price-list.rules';
import { PriceListRunStore, type RunData, type StoredRun } from './price-list-run.store';
import {
  changesSql,
  custRatesSql,
  fiscalYearSql,
  inHandByGodownSql,
  inHandSql,
  lastSentSql,
  levelsSql,
  lookupSql,
  momentSql,
  openOrdersSql,
  orderedSql,
  pricesSql,
  productsSql,
  qtySlabsSql,
  schemeBranchesSql,
  schemeItemsSql,
  schemePartiesSql,
  schemeSlabsSql,
  schemesSql,
  settingsSql,
  tickedCountSql,
  unitsSql,
} from './price-list.sql';
import type {
  ItemPanePayload,
  OptionsPayload,
  PriceLevel,
  PriceListRow,
  RowStock,
  RowsPage,
  RunChoices,
  RunPayload,
  RunWarning,
} from './types/price-list.types';

/**
 * Reports › Price List (menu 317, plan inventory/price-list/plan-price-list-2026-12-14.md).
 * Read-only: a Show (POST /run) reads every step in bulk inside ONE read-only
 * REPEATABLE READ snapshot (custom plans, JIT off), builds the rows in
 * Prisma.Decimal and keeps them in the run store; /rows, /item, /export, the
 * print providers and the Sent record read that run.
 *
 * Every route checks VIEW on 317 first (403 PRICE_LIST_RIGHT_VIEW). Cost and
 * Min leave every answer without OVERRIDE (not a refusal).
 */

const TX_OPTIONS = {
  isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
  maxWait: 10_000,
  timeout: 120_000,
} as const;

/** A print with no run_id builds one; the head / rows / schemes datasets of one render share it. */
const PRINT_RUN_REUSE_MS = 60_000;

type Db = Prisma.TransactionClient;
type Dec = Prisma.Decimal;

interface LookupRow {
  comp_id: string | null;
  comp_name: string | null;
  comp_is_deleted: boolean | null;
  comp_gst_applicable: boolean | null;
  comp_addr1: string | null;
  comp_addr2: string | null;
  comp_addr3: string | null;
  comp_gstin: string | null;
  comp_phone: string | null;
  br_id: string | null;
  br_name: string | null;
  br_comp_id: string | null;
  br_is_deleted: boolean | null;
  br_phone: string | null;
  cus_id: string | null;
  cus_name: string | null;
  cus_company_id: string | null;
  cus_is_deleted: boolean | null;
  cus_is_active: boolean | null;
  cus_price_level_id: number | null;
  cus_group_id: string | null;
  cus_area_id: string | null;
  arm_name: string | null;
  arm_city_id: string | null;
  led_wa_lang: string | null;
  gdl_branch_id: string | null;
  gdl_name: string | null;
  gdl_is_deleted: boolean | null;
  groups_found: number;
  brands_found: number;
  categories_found: number;
}

interface LevelRow {
  id: number;
  name: string;
  short: string;
  active: boolean;
  admin: boolean;
}

interface Moment {
  today: string;
  /** IST instant text YYYY-MM-DDTHH:MM:SS. */
  at: string;
}

export interface PriceListPrintData {
  run: StoredRun;
  rights: MenuRights;
  /** Staff copy only: the stock of every row (read now when the run did not). */
  stock: Map<string, RowStock> | null;
}

/** The screen's choices with every default filled (also the default print run). */
export function choicesOf(dto: Partial<PriceListRunDto> & { companyId: string; branchId: string }, today: string): RunChoices {
  const uniq = (ids: string[] | undefined): string[] => [...new Set((ids ?? []).map((x) => x.toLowerCase()))];
  const text = (v: string | null | undefined): string | null => {
    const t = (v ?? '').trim();
    return t ? t : null;
  };
  return {
    companyId: dto.companyId.toLowerCase(),
    branchId: dto.branchId.toLowerCase(),
    asOn: dto.asOn ?? today,
    customerId: dto.customerId ? dto.customerId.toLowerCase() : null,
    units: dto.units ?? 'TWO',
    paper: dto.paper ?? 'STANDARD',
    stock: dto.stock ?? false,
    groupIds: uniq(dto.groupIds),
    brandIds: uniq(dto.brandIds),
    categoryIds: uniq(dto.categoryIds),
    groupBy: dto.groupBy ?? 'GROUP',
    priceListOnly: dto.priceListOnly ?? true,
    godownId: dto.godownId ? dto.godownId.toLowerCase() : null,
    withGst: dto.withGst ?? true,
    noPrice: dto.noPrice ?? 'LEAVE_OUT',
    changedSince: {
      mode: dto.changedSince?.mode ?? 'NONE',
      date: dto.changedSince?.mode === 'DATE' ? (dto.changedSince.date ?? null) : null,
    },
    onlyChanged: dto.onlyChanged ?? false,
    columns: {
      mrp: dto.columns?.mrp ?? true,
      gst: dto.columns?.gst ?? false,
      offers: dto.columns?.offers ?? true,
      costMin: dto.columns?.costMin ?? false,
    },
    paperLevelIds:
      dto.paperLevelIds === null || dto.paperLevelIds === undefined
        ? null
        : [...new Set(dto.paperLevelIds)].sort((a, b) => a - b),
    compactLevelId: dto.compactLevelId ?? null,
    print: {
      qtyOffers: dto.print?.qtyOffers ?? true,
      schemes: dto.print?.schemes ?? true,
      itemCode: dto.print?.itemCode ?? false,
      newPagePerGroup: dto.print?.newPagePerGroup ?? false,
      tamil: dto.print?.tamil ?? null,
    },
    greeting: text(dto.greeting),
    message: text(dto.message),
    validUntil: dto.validUntil ?? null,
    templateId: dto.templateId ? dto.templateId.toLowerCase() : null,
  };
}

/** The switched-on levels a list prices with: active, not admin, 1–4 (A–D), by id. */
export function onLevelsOf(rows: readonly LevelRow[]): PriceLevel[] {
  return rows
    .filter((l) => l.active && !l.admin && l.id >= 1 && l.id <= 4)
    .sort((a, b) => a.id - b.id)
    .map((l) => ({ id: l.id, name: l.name, short: l.short, letter: LEVEL_LETTERS[l.id - 1] }));
}

/** N5 — the head of an answer: head.customer.rateHidden / rateHiddenReason for this user. */
export function headFor(head: StoredRun['head'], rights: Pick<MenuRights, 'override'>): StoredRun['head'] {
  if (!head.customer) return head;
  const reason = rights.override ? null : custRateHiddenReason(head.customer.levelId);
  return { ...head, customer: { ...head.customer, rateHidden: reason !== null, rateHiddenReason: reason } };
}

/** The levels the paper printed, as the Sent row keeps them ("Whole Sale", "WS, RET"). */
export function levelsTextOf(run: Pick<StoredRun, 'choices' | 'levels' | 'head'>): string {
  if (run.head.customer) return run.head.customer.levelName ?? '';
  if (run.choices.paper === 'COMPACT') {
    const id = compactLevelOf(run.choices, run.levels);
    return run.levels.find((l) => l.id === id)?.name ?? '';
  }
  const ids = paperLevelsOf(run.choices, run.levels);
  const picked = run.levels.filter((l) => ids.includes(l.id));
  return picked.length === 1 ? picked[0].name : picked.map((l) => l.short).join(', ');
}

@Injectable()
export class PriceListService {
  private readonly printRuns = new Map<string, { run: Promise<StoredRun>; at: number }>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly requestContext: RequestContextService,
    private readonly runs: PriceListRunStore,
  ) {}

  // ═════════════════════════════════════════════════════════════════════════
  //  /options
  // ═════════════════════════════════════════════════════════════════════════

  async options(q: PriceListOptionsDto): Promise<OptionsPayload> {
    const rights = await this.assertView();
    const companyId = q.companyId.toLowerCase();
    const branchId = q.branchId.toLowerCase();
    return this.snapshot(async (db) => {
      const m = await this.moment(db);
      const look = await this.lookup(db, { companyId, branchId });
      this.refuseScope(look, companyId);
      const levels = onLevelsOf(await db.$queryRaw<LevelRow[]>(levelsSql()));
      const godowns = await db.$queryRaw<{ id: string; name: string }[]>`
        SELECT g.gdl_id::text AS id, g.gdl_name AS name
          FROM inventory.godown_locations g
         WHERE g.gdl_branch_id = ${branchId}::uuid AND g.gdl_is_deleted = false AND g.gdl_is_active = true
         ORDER BY g.gdl_sort NULLS LAST, lower(g.gdl_name), g.gdl_id`;
      const settings = await this.settings(db, companyId, branchId);
      const [opens] = await db.$queryRaw<{ id: string }[]>`
        SELECT t.plt_id::text AS id
          FROM inventory.price_list_template t
         WHERE t.plt_company_id = ${companyId}::uuid AND t.plt_opens_with AND t.plt_is_deleted = false
         ORDER BY COALESCE(t.plt_modified_on, t.plt_created_on) DESC, t.plt_id DESC
         LIMIT 1`;
      const [fy] = await db.$queryRaw<{ name: string }[]>(fiscalYearSql(companyId, m.today));
      return {
        company: { id: companyId, name: look.comp_name ?? '', phone: look.comp_phone || null },
        branch: { id: branchId, name: look.br_name ?? '', phone: look.br_phone || null },
        today: m.today,
        fyText: fy?.name ?? null,
        levels,
        godowns,
        applyQtyPrices: settings.applyQtyPrices,
        rights: priceListRightsOf(rights),
        opensWithTemplateId: opens?.id ?? null,
        defaults: {
          units: 'TWO',
          paper: 'STANDARD',
          withGst: true,
          priceListOnly: true,
          groupBy: 'GROUP',
          compactLevelId: levels[0]?.id ?? null,
        },
      };
    });
  }

  // ═════════════════════════════════════════════════════════════════════════
  //  /run, /rows, /item, /export
  // ═════════════════════════════════════════════════════════════════════════

  async run(dto: PriceListRunDto): Promise<RunPayload> {
    const rights = await this.assertView();
    const data = await this.compute(dto, false);
    const run = this.runs.put(this.userId(), data.choices.companyId, data);
    return this.runPayload(run, rights, dto.limit ?? DEFAULT_LIMIT);
  }

  async rows(q: PriceListRowsDto): Promise<RowsPage> {
    const rights = await this.assertView();
    const run = this.runOf(q.runId);
    const shown = filterRows(run.rows, q.show ?? 'ALL', q.find ?? '');
    const p = pageOf(shown, q.page ?? 1, q.limit ?? DEFAULT_LIMIT);
    return { total: p.total, page: p.page, limit: p.limit, rows: this.forRights(p.slice, rights, run) };
  }

  async item(q: PriceListItemDto): Promise<ItemPanePayload> {
    const rights = await this.assertView();
    const run = this.runOf(q.runId);
    const itemId = q.itemId.toLowerCase();
    const row = run.rows.find((r) => r.itemId === itemId);
    const extra = run.extra.get(itemId);
    if (!row || !extra) {
      refuse404(PRICE_LIST_ERROR.ITEM_NOT_FOUND, 'itemId', 'This product is not on the list shown. Press Show again.');
    }
    const [shown] = this.forRights([row], rights, run);
    // N5: a cost / min customer rate — hidden on screen without OVERRIDE, never on paper
    const paperHidden = custRateHiddenReason(run.head.customer?.levelId) !== null;
    const screenHidden = paperHidden && !rights.override;
    const c = run.choices;
    let stock: ItemPanePayload['stock'] = null;
    if (!extra.isService) {
      stock = await this.snapshot(async (db) => {
        const godowns = await db.$queryRaw<{ godown_id: string; name: string; qty: Dec }[]>(
          inHandByGodownSql(itemId, c.companyId, c.branchId, c.godownId),
        );
        const orders = await db.$queryRaw<
          { order_id: string; ref_no: string | null; order_date: string; customer: string | null; qty: Dec; unit: string }[]
        >(openOrdersSql(itemId, c.companyId, c.branchId));
        const [ordered] = await db.$queryRaw<{ qty: Dec | null }[]>(orderedSql([itemId], c.companyId, c.branchId));
        const inHand = godowns.reduce((s, g) => s.plus(dec(g.qty)), D0);
        const orderedQty = dec(ordered?.qty ?? 0);
        const big = extra.bigUnit;
        return {
          inHand: qtyText(inHand),
          inHandBig: big ? qtyText(inHand.div(dec(big.factor))) : null,
          unit: extra.baseUnitName,
          bigUnit: big?.name ?? null,
          godowns: godowns.map((g) => ({ godownId: g.godown_id, name: g.name, qty: qtyText(dec(g.qty)) })),
          ordered: qtyText(orderedQty),
          openOrders: orders.map((o) => ({
            orderId: o.order_id,
            refNo: o.ref_no,
            dateText: dmy(o.order_date),
            customer: o.customer,
            qty: qtyText(dec(o.qty)),
            unit: o.unit || null,
          })),
          available: qtyText(inHand.minus(orderedQty)),
        };
      });
    }
    const compactKey = c.customerId ? 'cust' : compactLevelOf(c, run.levels);
    const paperIds = paperLevelsOf(c, run.levels);
    const custLine = paperHidden ? HIDDEN_RATE_TEXT : rateLine(row.units, 'cust', c.noPrice);
    const standardLine = c.customerId
      ? custLine
      : run.levels
          .filter((l) => paperIds.includes(l.id))
          .map((l) => `${l.short}: ${rateLine(row.units, l.id, c.noPrice) || '—'}`)
          .join(' · ');
    return {
      itemId,
      name: row.name,
      nameTa: row.nameTa,
      units: shown.units.map((u) => ({ ...u, ahead: extra.ahead[u.iucId] ?? [] })),
      offers: screenHidden ? extra.offers.filter((o) => o.kind !== 'QTY' && o.kind !== 'OWN') : extra.offers,
      schemes: row.schemeNos
        .map((no) => run.schemes.find((s) => s.no === no))
        .filter((s): s is NonNullable<typeof s> => !!s)
        .map((s) => ({ no: s.no, name: s.name, datesText: s.datesText, offerText: s.offerText })),
      stock,
      paper: {
        standardLine,
        compactLine: compactKey === null ? '' : compactKey === 'cust' ? custLine : rateLine(row.units, compactKey, c.noPrice),
      },
    };
  }

  /** The xlsx of the run (plan §5.3 step 11). Needs EXPORT. */
  async export(q: PriceListExportDto): Promise<{ fileName: string; bytes: Buffer }> {
    const rights = await this.assertView();
    assertPriceListRight(rights, 'export', 'export the price list to Excel');
    const run = this.runOf(q.runId);
    const bytes = await priceListWorkbook(run, rights.override);
    const name = `price-list-${run.head.companyName}-${run.choices.asOn}`.replace(/[^A-Za-z0-9._-]+/g, '-');
    return { fileName: `${name.slice(0, 110)}.xlsx`, bytes };
  }

  // ═════════════════════════════════════════════════════════════════════════
  //  For the print providers and the Sent record
  // ═════════════════════════════════════════════════════════════════════════

  /**
   * The run a print reads (plan §5.4): VIEW, then PRINT or POST (the staff
   * copy: PRINT); the caller's live run of this company by run_id (410
   * otherwise), or — with no run_id (the Print Designer preview) — a default
   * run of the company, the login branch, today, shared by the datasets of
   * one render for a minute.
   */
  async printData(input: { runId: string | null; companyId: string; staff: boolean }): Promise<PriceListPrintData> {
    const rights = await this.assertView();
    if (input.staff) {
      assertPriceListRight(rights, 'print', 'print the price list');
    } else if (!rights.print && !rights.post) {
      assertPriceListRight(rights, 'print', 'print the price list');
    }
    const userId = this.userId();
    const companyId = input.companyId.toLowerCase();
    let run: StoredRun | null = null;
    if (input.runId) {
      run = this.runs.get(input.runId.toLowerCase(), userId, { companyId });
      if (!run) runGone(input.runId);
    } else {
      run = await this.defaultPrintRun(userId, companyId, input.staff);
    }
    const stock = input.staff ? await this.stockOfRun(run) : null;
    return { run, rights, stock };
  }

  /** The caller's own live run (the Sent record), or 410. */
  liveRun(runId: string): StoredRun {
    return this.runOf(runId);
  }

  // ═════════════════════════════════════════════════════════════════════════
  //  Building a run (one snapshot)
  // ═════════════════════════════════════════════════════════════════════════

  private async compute(dto: PriceListRunDto, forceStock: boolean): Promise<RunData> {
    return this.snapshot(async (db) => {
      const m = await this.moment(db);
      const c = choicesOf(dto, m.today);
      const readStock = c.stock || forceStock;
      const look = await this.lookup(db, c);
      this.refuseScope(look, c.companyId);
      if (c.asOn < m.today) {
        refuse422(PRICE_LIST_ERROR.AS_ON_PAST, 'asOn', 'A price list cannot be made for a past date.');
      }
      if (c.validUntil && c.validUntil < c.asOn) {
        refuse422(PRICE_LIST_ERROR.VALID_UNTIL_BEFORE, 'validUntil', '"Valid until" is before the list\'s date.');
      }
      if (c.changedSince.mode === 'DATE' && c.changedSince.date && c.changedSince.date > m.today) {
        refuse422(PRICE_LIST_ERROR.CHANGED_SINCE_FUTURE, 'changedSince.date', '"Changed since" cannot be after today.');
      }
      if (
        c.customerId &&
        (!look.cus_id ||
          look.cus_is_deleted ||
          look.cus_is_active === false ||
          (look.cus_company_id !== null && look.cus_company_id !== c.companyId))
      ) {
        refuse422(PRICE_LIST_ERROR.CUSTOMER_NOT_FOUND, 'customerId', 'This customer is not in this company\'s list.');
      }
      if (c.godownId && (!look.gdl_branch_id || look.gdl_is_deleted || look.gdl_branch_id !== c.branchId)) {
        refuse422(PRICE_LIST_ERROR.GODOWN_NOT_IN_BRANCH, 'godownId', 'This godown is not in the branch you picked.');
      }
      if (look.groups_found < c.groupIds.length) {
        refuse422(PRICE_LIST_ERROR.GROUP_NOT_FOUND, 'groupIds', 'One of the groups picked is not in the list.');
      }
      if (look.brands_found < c.brandIds.length) {
        refuse422(PRICE_LIST_ERROR.BRAND_NOT_FOUND, 'brandIds', 'One of the brands picked is not in the list.');
      }
      if (look.categories_found < c.categoryIds.length) {
        refuse422(PRICE_LIST_ERROR.CATEGORY_NOT_FOUND, 'categoryIds', 'One of the categories picked is not in the list.');
      }
      const levelRows = await db.$queryRaw<LevelRow[]>(levelsSql());
      const onLevels = onLevelsOf(levelRows);
      if (onLevels.length === 0) {
        refuse422(PRICE_LIST_ERROR.NO_LEVEL, 'paperLevelIds', 'No price level is switched on.');
      }
      const onIds = onLevels.map((l) => l.id);
      if (c.paperLevelIds?.some((id) => !onIds.includes(id))) {
        refuse422(PRICE_LIST_ERROR.LEVEL_NOT_ON, 'paperLevelIds', 'A level picked for the paper is switched off.');
      }
      if (c.compactLevelId !== null && !onIds.includes(c.compactLevelId)) {
        refuse422(PRICE_LIST_ERROR.LEVEL_NOT_ON, 'compactLevelId', 'A level picked for the paper is switched off.');
      }
      if ((c.greeting?.length ?? 0) > GREETING_MAX || (c.message?.length ?? 0) > MESSAGE_MAX) {
        refuse422(
          PRICE_LIST_ERROR.TEXT_TOO_LONG,
          (c.greeting?.length ?? 0) > GREETING_MAX ? 'greeting' : 'message',
          'The greeting can have 200 letters and the message 400.',
        );
      }
      const settings = await this.settings(db, c.companyId, c.branchId);
      const products = await db.$queryRaw<ProductRow[]>(
        productsSql({
          companyId: c.companyId,
          branchId: c.branchId,
          priceListOnly: c.priceListOnly,
          groupIds: c.groupIds,
          brandIds: c.brandIds,
          categoryIds: c.categoryIds,
          take: ITEM_CAP + 1,
        }),
      );
      if (products.length > ITEM_CAP) {
        refuse422(
          PRICE_LIST_ERROR.TOO_MANY_ITEMS,
          'groupIds',
          `This list would have more than ${ITEM_CAP.toLocaleString('en-IN')} products.`,
        );
      }
      const warnings: RunWarning[] = [];
      if (c.priceListOnly && products.length === 0) {
        const [t] = await db.$queryRaw<{ any_ticked: boolean }[]>(tickedCountSql(c.companyId, c.branchId));
        if (!t?.any_ticked) {
          warnings.push({
            code: PRICE_LIST_ERROR.NO_TICKED_ITEMS,
            field: 'priceListOnly',
            message: 'No product has the Price list tick.',
          });
        }
      }
      const ids = products.map((p) => p.item_id);
      const levelNames = new Map(levelRows.map((l) => [l.id, l.name]));
      const customer = c.customerId
        ? {
            id: c.customerId,
            level: customerLevelOf(look.cus_price_level_id, settings.defaultLevel, onLevels[0].id),
            groupId: look.cus_group_id ?? '',
            areaId: look.cus_area_id ?? '',
            cityId: look.arm_city_id ?? '',
          }
        : null;
      const lang = (look.led_wa_lang ?? settings.defaultLang ?? 'en').toLowerCase() === 'ta' ? 'ta' : 'en';

      // Changed since (decision 8): a date, or the last Sent list of the customer / branch.
      let since: string | null = null;
      let sentOnText: string | null = null;
      if (c.changedSince.mode === 'DATE') since = c.changedSince.date;
      if (c.changedSince.mode === 'LAST_LIST') {
        const [last] = await db.$queryRaw<{ d: string; at: string }[]>(
          lastSentSql(c.companyId, c.branchId, c.customerId),
        );
        if (last) {
          since = last.at;
          sentOnText = istText(last.at);
        }
      }

      const empty = ids.length === 0;
      const units = empty ? [] : await db.$queryRaw<UnitRow[]>(unitsSql(ids));
      const prices = empty ? [] : await db.$queryRaw<PriceDbRow[]>(pricesSql(ids, c.companyId, c.branchId));
      const taxPerc = new Map<string, Dec>();
      if (!empty && look.comp_gst_applicable) {
        const rates = await resolveItemTaxRates(db, ids, new Date(`${c.asOn}T00:00:00Z`));
        for (const [itemId, r] of rates) taxPerc.set(itemId, new Prisma.Decimal(r.taxPerc ?? 0));
      }
      const custDisc = new Map<string, Dec>();
      if (!empty && customer) {
        const rows = await db.$queryRaw<{ csr_unit_rate_id: string; csr_disc_qty: Dec | null }[]>(
          custRatesSql(customer.id),
        );
        for (const r of rows) custDisc.set(r.csr_unit_rate_id, dec(r.csr_disc_qty));
      }
      const slabs = !empty && settings.applyQtyPrices ? await db.$queryRaw<SlabDbRow[]>(qtySlabsSql(ids)) : [];
      const changes =
        since === null
          ? null
          : empty
            ? []
            : await db.$queryRaw<ChangeDbRow[]>(changesSql(ids, c.companyId, c.branchId, since));
      let inHand: Map<string, Dec> | null = null;
      let ordered: Map<string, Dec> | null = null;
      if (readStock) {
        inHand = new Map();
        ordered = new Map();
        if (!empty) {
          for (const r of await db.$queryRaw<{ item_id: string; qty: Dec }[]>(
            inHandSql(ids, c.companyId, c.branchId, c.godownId),
          )) {
            inHand.set(r.item_id, dec(r.qty));
          }
          for (const r of await db.$queryRaw<{ item_id: string; qty: Dec }[]>(
            orderedSql(ids, c.companyId, c.branchId),
          )) {
            ordered.set(r.item_id, dec(r.qty));
          }
        }
      }
      const heads = empty ? [] : await db.$queryRaw<SchemeDbRow[]>(schemesSql(c.companyId, c.asOn));
      const schemeIds = heads.map((h) => h.prm_id);
      const schemes =
        schemeIds.length === 0
          ? []
          : schemesOf(
              heads,
              await db.$queryRaw<SchemeItemDbRow[]>(schemeItemsSql(schemeIds)),
              await db.$queryRaw<SchemePartyDbRow[]>(schemePartiesSql(schemeIds)),
              await db.$queryRaw<SchemeBranchDbRow[]>(schemeBranchesSql(schemeIds)),
              await db.$queryRaw<SchemeSlabDbRow[]>(schemeSlabsSql(schemeIds)),
            );
      const built = buildRun({
        choices: c,
        onLevels,
        levelNames,
        products,
        units,
        prices,
        taxPerc,
        customer,
        custDisc,
        slabs,
        applyQtyPrices: settings.applyQtyPrices,
        changes,
        inHand,
        ordered,
        schemes,
      });
      const [fy] = await db.$queryRaw<{ name: string }[]>(fiscalYearSql(c.companyId, c.asOn));
      const custLevel = customer?.level ?? null;
      return {
        choices: c,
        head: {
          companyId: c.companyId,
          companyName: look.comp_name ?? '',
          branchId: c.branchId,
          branchName: look.br_name ?? '',
          asOn: c.asOn,
          asOnText: dmy(c.asOn),
          customer: customer
            ? {
                id: customer.id,
                name: look.cus_name ?? '',
                area: look.arm_name,
                levelId: custLevel,
                levelName: custLevel !== null ? (levelNames.get(custLevel) ?? null) : null,
                lang,
              }
            : null,
          withGst: c.withGst,
          units: c.units,
          paper: c.paper,
          tamil: c.print.tamil ?? (customer ? lang === 'ta' : false),
        },
        levels: onLevels,
        tiles: tilesOf(built.rows, {
          customer: !!customer,
          stock: c.stock,
          schemes: built.schemes.length,
          changedSince: changes !== null,
        }),
        changedSinceFrom: {
          mode: c.changedSince.mode,
          date: since ? since.slice(0, 10) : null,
          sentOnText,
        },
        groups: built.groups,
        schemes: built.schemes,
        warnings,
        rows: built.rows,
        extra: built.extra,
        stockRead: readStock,
        at: m.at,
        fyText: fy?.name ?? null,
        company: {
          addr1: look.comp_addr1,
          addr2: look.comp_addr2,
          addr3: look.comp_addr3,
          gstin: look.comp_gstin,
          phone: look.br_phone ?? look.comp_phone,
        },
      };
    });
  }

  private runPayload(run: StoredRun, rights: MenuRights, limit: number): RunPayload {
    const p = pageOf(run.rows, 1, limit);
    return {
      runId: run.runId,
      asOfText: `as of ${istText(run.at)}`,
      fyText: run.fyText,
      head: headFor(run.head, rights),
      levels: run.levels,
      tiles: run.tiles,
      changedSinceFrom: run.changedSinceFrom,
      groups: run.groups,
      schemes: run.schemes,
      warnings: run.warnings,
      total: p.total,
      page: p.page,
      limit: p.limit,
      rows: this.forRights(p.slice, rights, run),
    };
  }

  /**
   * Without OVERRIDE: no cost / min key, and (N5) no customer rate when the
   * customer's level is Cost or Min.
   */
  private forRights(rows: readonly PriceListRow[], rights: MenuRights, run: StoredRun): PriceListRow[] {
    if (rights.override) return [...rows];
    const hide = custRateHiddenReason(run.head.customer?.levelId) !== null;
    return rows.map((r) => (hide ? withoutCustRate(withoutCost(r)) : withoutCost(r)));
  }

  /** A default print run (no run_id): built once per (user, company, branch, staff) a minute. */
  private async defaultPrintRun(userId: string, companyId: string, staff: boolean): Promise<StoredRun> {
    const branchId =
      this.requestContext.getWorkBranchId() ?? this.requestContext.getBranchId() ?? (await this.sampleBranchOf(companyId));
    const key = `${userId}|${companyId}|${branchId}|${staff}`;
    const t = Date.now();
    for (const [k, v] of this.printRuns) {
      if (t - v.at > PRINT_RUN_REUSE_MS) this.printRuns.delete(k);
    }
    let known = this.printRuns.get(key);
    while (known) {
      const built = await known.run;
      const live = this.runs.get(built.runId, userId, { companyId });
      if (live) return live;
      if (this.printRuns.get(key) === known) this.printRuns.delete(key);
      known = this.printRuns.get(key);
    }
    const entry = {
      run: this.compute({ companyId, branchId, stock: staff } as PriceListRunDto, staff).then((data) =>
        this.runs.put(userId, companyId, data),
      ),
      at: t,
    };
    this.printRuns.set(key, entry);
    entry.run.then(
      () => {
        entry.at = Date.now();
      },
      () => {
        if (this.printRuns.get(key) === entry) this.printRuns.delete(key);
      },
    );
    return entry.run;
  }

  /**
   * The designer's preview (no run_id) with no work branch in the login (a login without a
   * device): the company's first live branch by name. None → BRANCH_NOT_IN_COMPANY, never a raw
   * SQL error from an empty id.
   */
  private async sampleBranchOf(companyId: string): Promise<string> {
    const rows = await this.prisma.$queryRaw<{ br_id: string }[]>(Prisma.sql`
      SELECT b.br_id::text AS br_id
        FROM public.branch_master b
       WHERE b.br_comp_id::text = ${companyId}
         AND b.br_is_deleted = false
         AND b.br_is_active = true
       ORDER BY b.br_name
       LIMIT 1`);
    if (!rows[0]) {
      refuse422(PRICE_LIST_ERROR.BRANCH_NOT_IN_COMPANY, 'branchId', 'This branch is not in the company you picked.');
    }
    return rows[0].br_id;
  }

  /** Every row's stock: the run's own when it read stock, else read now (the staff copy). */
  private async stockOfRun(run: StoredRun): Promise<Map<string, RowStock>> {
    const out = new Map<string, RowStock>();
    if (run.stockRead) {
      for (const r of run.rows) if (r.stock) out.set(r.itemId, r.stock);
      return out;
    }
    const c = run.choices;
    const goods = run.rows.filter((r) => !run.extra.get(r.itemId)?.isService);
    const ids = goods.map((r) => r.itemId);
    if (ids.length === 0) return out;
    const [inHand, ordered] = await this.snapshot(async (db) => [
      await db.$queryRaw<{ item_id: string; qty: Dec }[]>(inHandSql(ids, c.companyId, c.branchId, c.godownId)),
      await db.$queryRaw<{ item_id: string; qty: Dec }[]>(orderedSql(ids, c.companyId, c.branchId)),
    ]);
    const ih = new Map(inHand.map((r) => [r.item_id, dec(r.qty)]));
    const od = new Map(ordered.map((r) => [r.item_id, dec(r.qty)]));
    for (const r of goods) {
      out.set(r.itemId, stockOf(ih.get(r.itemId) ?? D0, od.get(r.itemId) ?? D0, run.extra.get(r.itemId)?.baseUnitName ?? null));
    }
    return out;
  }

  // ═════════════════════════════════════════════════════════════════════════
  //  The guards, the snapshot and the lookups
  // ═════════════════════════════════════════════════════════════════════════

  private userId(): string {
    return this.requestContext.getUserId() ?? '';
  }

  assertView(): Promise<MenuRights> {
    return assertPriceListView(this.prisma, this.requestContext.getUserId());
  }

  private runOf(runId: string): StoredRun {
    const run = this.runs.get(runId.toLowerCase(), this.userId());
    if (!run) runGone(runId);
    return run;
  }

  private snapshot<T>(work: (db: Db) => Promise<T>): Promise<T> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SET TRANSACTION READ ONLY`;
      // `= ANY($ids)` over up to 20,000 ids: a generic plan after five runs is seconds, not ms.
      await tx.$executeRaw`SET LOCAL plan_cache_mode = force_custom_plan`;
      await tx.$executeRaw`SET LOCAL jit = off`;
      return work(tx);
    }, TX_OPTIONS);
  }

  private async moment(db: Db): Promise<Moment> {
    const [row] = await db.$queryRaw<{ d: string; at: string }[]>(momentSql());
    return { today: row.d, at: row.at };
  }

  private async lookup(
    db: Db,
    p: Partial<Pick<RunChoices, 'customerId' | 'godownId' | 'groupIds' | 'brandIds' | 'categoryIds'>> & {
      companyId: string;
      branchId: string;
    },
  ): Promise<LookupRow> {
    const [row] = await db.$queryRaw<LookupRow[]>(
      lookupSql({
        companyId: p.companyId,
        branchId: p.branchId,
        customerId: p.customerId ?? null,
        godownId: p.godownId ?? null,
        groupIds: p.groupIds ?? [],
        brandIds: p.brandIds ?? [],
        categoryIds: p.categoryIds ?? [],
      }),
    );
    return row;
  }

  /** COMPANY_NOT_FOUND, then BRANCH_NOT_IN_COMPANY (a deleted branch is not in it). */
  private refuseScope(look: LookupRow, companyId: string): void {
    if (!look.comp_id || look.comp_is_deleted) {
      refuse422(PRICE_LIST_ERROR.COMPANY_NOT_FOUND, 'companyId', 'This company is not in the list.');
    }
    if (!look.br_id || look.br_is_deleted || look.br_comp_id !== companyId) {
      refuse422(PRICE_LIST_ERROR.BRANCH_NOT_IN_COMPANY, 'branchId', 'This branch is not in the company you picked.');
    }
  }

  private async settings(
    db: Db,
    companyId: string,
    branchId: string,
  ): Promise<{ applyQtyPrices: boolean; defaultLevel: number | null; defaultLang: string | null }> {
    const rows = await db.$queryRaw<{ key: string; value: string | null }[]>(settingsSql(companyId, branchId));
    const value = (k: string) => rows.find((r) => r.key === k)?.value?.trim() ?? null;
    const level = Number(value('sales.default_price_level'));
    return {
      applyQtyPrices: isApplyQtyPricesOn(rows.map((r) => ({ asdKey: r.key, value: r.value }))),
      defaultLevel: Number.isInteger(level) && level >= 1 && level <= 7 ? level : null,
      defaultLang: value('whatsapp.default_language'),
    };
  }
}

// ═══════════════════════════════════════════════════════════════════════════
//  Excel (plan §5.3 step 11)
// ═══════════════════════════════════════════════════════════════════════════

/** The rate keys of the sheet: the customer's rate, else every switched-on level. */
function sheetKeys(run: StoredRun): { key: number | 'cust'; head: string }[] {
  if (run.head.customer) return [{ key: 'cust', head: run.head.customer.levelName ? `Rate (${run.head.customer.levelName})` : 'Rate' }];
  return run.levels.map((l) => ({ key: l.id, head: l.short }));
}

/**
 * One row per product (one per unit with Every unit): the group, the units,
 * one column per rate and unit place ("WS · Big unit", "WS · Base unit"),
 * MRP, GST %, offers, schemes, stock when read, Cost / Min with OVERRIDE only.
 */
export async function priceListWorkbook(run: StoredRun, seeCost: boolean): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Price list', { views: [{ state: 'frozen', ySplit: 1 }] });
  const keys = sheetKeys(run);
  const every = run.choices.units === 'EVERY';
  const places: { label: string; pick: (r: PriceListRow) => PriceListRow['units'][number] | null }[] = every
    ? [{ label: '', pick: () => null }]
    : run.choices.units === 'TWO'
      ? [
          { label: 'Big unit', pick: (r) => (r.units.length > 1 ? r.units[0] : null) },
          { label: 'Base unit', pick: (r) => r.units.find((u) => u.role === 'BASE') ?? r.units[r.units.length - 1] ?? null },
        ]
      : [{ label: run.choices.units === 'FIRST' ? 'First unit' : 'Base unit', pick: (r) => r.units[0] ?? null }];
  const head: string[] = ['No', 'Code', 'Product', 'Tamil name', 'Group', every ? 'Unit' : 'Units'];
  if (every) head.push('Factor');
  for (const k of keys) for (const p of places) head.push(p.label ? `${k.head} · ${p.label}` : k.head);
  head.push('MRP', 'GST %', 'Qty offers', 'Schemes', 'No price');
  if (run.stockRead) head.push('In hand', 'Ordered', 'Available', 'Stock unit');
  if (seeCost) for (const p of places) head.push(p.label ? `Cost · ${p.label}` : 'Cost', p.label ? `Min · ${p.label}` : 'Min');
  ws.addRow(head).font = { bold: true };
  const n = (v: string | null | undefined): number | null => (v === null || v === undefined || v === '' ? null : Number(v));
  // N5: without OVERRIDE a Cost / Min customer rate is "—" and its qty offers are left out
  const hideCust = !seeCost && custRateHiddenReason(run.head.customer?.levelId) !== null;
  const cell = (u: PriceListRow['units'][number] | null, key: number | 'cust'): number | string | null =>
    key === 'cust' && hideCust ? HIDDEN_RATE_TEXT : u ? n(key === 'cust' ? u.cust : u.levels[String(key)]) : null;
  let no = 0;
  for (const r of hideCust ? run.rows.map(withoutCustRate) : run.rows) {
    no += 1;
    const lines = every ? r.units.map((u) => [u]) : [[null]];
    for (const [only] of lines) {
      const values: (string | number | null)[] = [no, r.code ?? '', r.name, r.nameTa ?? '', r.groupName, every ? (only?.unitName ?? '') : r.unitsText];
      if (every) values.push(only ? Number(only.factor) : null);
      for (const k of keys) for (const p of places) values.push(cell(every ? only : p.pick(r), k.key));
      values.push(
        every ? n(only?.mrp) : n(paperMrp(r.units)),
        n(r.gstPerc),
        r.offers.map((o) => o.text).join('; '),
        starText(r.schemeNos),
        r.chips.join(', '),
      );
      if (run.stockRead) {
        values.push(n(r.stock?.inHand), n(r.stock?.ordered), n(r.stock?.available), r.stock?.unit ?? '');
      }
      if (seeCost) {
        for (const p of places) {
          const u = every ? only : p.pick(r);
          values.push(n(u?.cost ?? null), n(u?.min ?? null));
        }
      }
      ws.addRow(values);
    }
  }
  head.forEach((h, i) => {
    const col = ws.getColumn(i + 1);
    col.width = h === 'Product' ? 40 : h === 'Qty offers' ? 36 : Math.max(10, Math.min(24, h.length + 2));
    if (/·|^MRP$|^Cost|^Min|^[A-Z]{2,4}$|^Rate/.test(h) && h !== 'No') col.numFmt = '0.00';
  });
  if (run.schemes.length > 0) {
    const sh = wb.addWorksheet('Schemes');
    sh.addRow(['No', 'Scheme', 'Dates', 'Offer', 'Conditions', 'Covers']).font = { bold: true };
    for (const s of run.schemes) sh.addRow([s.no, s.name, s.datesText, s.offerText, s.conditionsText, s.coversText]);
    [6, 30, 26, 40, 40, 40].forEach((w, i) => (sh.getColumn(i + 1).width = w));
  }
  const bytes = await wb.xlsx.writeBuffer();
  return Buffer.from(bytes as unknown as ArrayBuffer);
}
