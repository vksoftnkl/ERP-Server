"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.PriceListService = void 0;
exports.choicesOf = choicesOf;
exports.onLevelsOf = onLevelsOf;
exports.headFor = headFor;
exports.levelsTextOf = levelsTextOf;
exports.priceListWorkbook = priceListWorkbook;
const common_1 = require("@nestjs/common");
const client_1 = require("@prisma/client");
const ExcelJS = require("exceljs");
const prisma_service_1 = require("../../../database/prisma/prisma.service");
const request_context_service_1 = require("../../../common/request-context/request-context.service");
const qty_slab_rules_1 = require("../../Inventory/items-qty-price-master/qty-slab.rules");
const item_tax_rate_helper_1 = require("../../Inventory/utils/item-tax-rate.helper");
const price_list_errors_1 = require("./price-list.errors");
const price_list_build_1 = require("./price-list.build");
const price_list_rules_1 = require("./price-list.rules");
const price_list_run_store_1 = require("./price-list-run.store");
const price_list_sql_1 = require("./price-list.sql");
const TX_OPTIONS = {
    isolationLevel: client_1.Prisma.TransactionIsolationLevel.RepeatableRead,
    maxWait: 10_000,
    timeout: 120_000,
};
const PRINT_RUN_REUSE_MS = 60_000;
function choicesOf(dto, today) {
    const uniq = (ids) => [...new Set((ids ?? []).map((x) => x.toLowerCase()))];
    const text = (v) => {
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
        paperLevelIds: dto.paperLevelIds === null || dto.paperLevelIds === undefined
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
function onLevelsOf(rows) {
    return rows
        .filter((l) => l.active && !l.admin && l.id >= 1 && l.id <= 4)
        .sort((a, b) => a.id - b.id)
        .map((l) => ({ id: l.id, name: l.name, short: l.short, letter: price_list_rules_1.LEVEL_LETTERS[l.id - 1] }));
}
function headFor(head, rights) {
    if (!head.customer)
        return head;
    const reason = rights.override ? null : (0, price_list_rules_1.custRateHiddenReason)(head.customer.levelId);
    return { ...head, customer: { ...head.customer, rateHidden: reason !== null, rateHiddenReason: reason } };
}
function levelsTextOf(run) {
    if (run.head.customer)
        return run.head.customer.levelName ?? '';
    if (run.choices.paper === 'COMPACT') {
        const id = (0, price_list_rules_1.compactLevelOf)(run.choices, run.levels);
        return run.levels.find((l) => l.id === id)?.name ?? '';
    }
    const ids = (0, price_list_rules_1.paperLevelsOf)(run.choices, run.levels);
    const picked = run.levels.filter((l) => ids.includes(l.id));
    return picked.length === 1 ? picked[0].name : picked.map((l) => l.short).join(', ');
}
let PriceListService = class PriceListService {
    prisma;
    requestContext;
    runs;
    printRuns = new Map();
    constructor(prisma, requestContext, runs) {
        this.prisma = prisma;
        this.requestContext = requestContext;
        this.runs = runs;
    }
    async options(q) {
        const rights = await this.assertView();
        const companyId = q.companyId.toLowerCase();
        const branchId = q.branchId.toLowerCase();
        return this.snapshot(async (db) => {
            const m = await this.moment(db);
            const look = await this.lookup(db, { companyId, branchId });
            this.refuseScope(look, companyId);
            const levels = onLevelsOf(await db.$queryRaw((0, price_list_sql_1.levelsSql)()));
            const godowns = await db.$queryRaw `
        SELECT g.gdl_id::text AS id, g.gdl_name AS name
          FROM inventory.godown_locations g
         WHERE g.gdl_branch_id = ${branchId}::uuid AND g.gdl_is_deleted = false AND g.gdl_is_active = true
         ORDER BY g.gdl_sort NULLS LAST, lower(g.gdl_name), g.gdl_id`;
            const settings = await this.settings(db, companyId, branchId);
            const [opens] = await db.$queryRaw `
        SELECT t.plt_id::text AS id
          FROM inventory.price_list_template t
         WHERE t.plt_company_id = ${companyId}::uuid AND t.plt_opens_with AND t.plt_is_deleted = false
         ORDER BY COALESCE(t.plt_modified_on, t.plt_created_on) DESC, t.plt_id DESC
         LIMIT 1`;
            const [fy] = await db.$queryRaw((0, price_list_sql_1.fiscalYearSql)(companyId, m.today));
            return {
                company: { id: companyId, name: look.comp_name ?? '', phone: look.comp_phone || null },
                branch: { id: branchId, name: look.br_name ?? '', phone: look.br_phone || null },
                today: m.today,
                fyText: fy?.name ?? null,
                levels,
                godowns,
                applyQtyPrices: settings.applyQtyPrices,
                rights: (0, price_list_errors_1.priceListRightsOf)(rights),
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
    async run(dto) {
        const rights = await this.assertView();
        const data = await this.compute(dto, false);
        const run = this.runs.put(this.userId(), data.choices.companyId, data);
        return this.runPayload(run, rights, dto.limit ?? price_list_rules_1.DEFAULT_LIMIT);
    }
    async rows(q) {
        const rights = await this.assertView();
        const run = this.runOf(q.runId);
        const shown = (0, price_list_rules_1.filterRows)(run.rows, q.show ?? 'ALL', q.find ?? '');
        const p = (0, price_list_rules_1.pageOf)(shown, q.page ?? 1, q.limit ?? price_list_rules_1.DEFAULT_LIMIT);
        return { total: p.total, page: p.page, limit: p.limit, rows: this.forRights(p.slice, rights, run) };
    }
    async item(q) {
        const rights = await this.assertView();
        const run = this.runOf(q.runId);
        const itemId = q.itemId.toLowerCase();
        const row = run.rows.find((r) => r.itemId === itemId);
        const extra = run.extra.get(itemId);
        if (!row || !extra) {
            (0, price_list_errors_1.refuse404)(price_list_errors_1.PRICE_LIST_ERROR.ITEM_NOT_FOUND, 'itemId', 'This product is not on the list shown. Press Show again.');
        }
        const [shown] = this.forRights([row], rights, run);
        const paperHidden = (0, price_list_rules_1.custRateHiddenReason)(run.head.customer?.levelId) !== null;
        const screenHidden = paperHidden && !rights.override;
        const c = run.choices;
        let stock = null;
        if (!extra.isService) {
            stock = await this.snapshot(async (db) => {
                const godowns = await db.$queryRaw((0, price_list_sql_1.inHandByGodownSql)(itemId, c.companyId, c.branchId, c.godownId));
                const orders = await db.$queryRaw((0, price_list_sql_1.openOrdersSql)(itemId, c.companyId, c.branchId));
                const [ordered] = await db.$queryRaw((0, price_list_sql_1.orderedSql)([itemId], c.companyId, c.branchId));
                const inHand = godowns.reduce((s, g) => s.plus((0, price_list_rules_1.dec)(g.qty)), price_list_rules_1.D0);
                const orderedQty = (0, price_list_rules_1.dec)(ordered?.qty ?? 0);
                const big = extra.bigUnit;
                return {
                    inHand: (0, price_list_rules_1.qtyText)(inHand),
                    inHandBig: big ? (0, price_list_rules_1.qtyText)(inHand.div((0, price_list_rules_1.dec)(big.factor))) : null,
                    unit: extra.baseUnitName,
                    bigUnit: big?.name ?? null,
                    godowns: godowns.map((g) => ({ godownId: g.godown_id, name: g.name, qty: (0, price_list_rules_1.qtyText)((0, price_list_rules_1.dec)(g.qty)) })),
                    ordered: (0, price_list_rules_1.qtyText)(orderedQty),
                    openOrders: orders.map((o) => ({
                        orderId: o.order_id,
                        refNo: o.ref_no,
                        dateText: (0, price_list_rules_1.dmy)(o.order_date),
                        customer: o.customer,
                        qty: (0, price_list_rules_1.qtyText)((0, price_list_rules_1.dec)(o.qty)),
                        unit: o.unit || null,
                    })),
                    available: (0, price_list_rules_1.qtyText)(inHand.minus(orderedQty)),
                };
            });
        }
        const compactKey = c.customerId ? 'cust' : (0, price_list_rules_1.compactLevelOf)(c, run.levels);
        const paperIds = (0, price_list_rules_1.paperLevelsOf)(c, run.levels);
        const custLine = paperHidden ? price_list_rules_1.HIDDEN_RATE_TEXT : (0, price_list_rules_1.rateLine)(row.units, 'cust', c.noPrice);
        const standardLine = c.customerId
            ? custLine
            : run.levels
                .filter((l) => paperIds.includes(l.id))
                .map((l) => `${l.short}: ${(0, price_list_rules_1.rateLine)(row.units, l.id, c.noPrice) || '—'}`)
                .join(' · ');
        return {
            itemId,
            name: row.name,
            nameTa: row.nameTa,
            units: shown.units.map((u) => ({ ...u, ahead: extra.ahead[u.iucId] ?? [] })),
            offers: screenHidden ? extra.offers.filter((o) => o.kind !== 'QTY' && o.kind !== 'OWN') : extra.offers,
            schemes: row.schemeNos
                .map((no) => run.schemes.find((s) => s.no === no))
                .filter((s) => !!s)
                .map((s) => ({ no: s.no, name: s.name, datesText: s.datesText, offerText: s.offerText })),
            stock,
            paper: {
                standardLine,
                compactLine: compactKey === null ? '' : compactKey === 'cust' ? custLine : (0, price_list_rules_1.rateLine)(row.units, compactKey, c.noPrice),
            },
        };
    }
    async export(q) {
        const rights = await this.assertView();
        (0, price_list_errors_1.assertPriceListRight)(rights, 'export', 'export the price list to Excel');
        const run = this.runOf(q.runId);
        const bytes = await priceListWorkbook(run, rights.override);
        const name = `price-list-${run.head.companyName}-${run.choices.asOn}`.replace(/[^A-Za-z0-9._-]+/g, '-');
        return { fileName: `${name.slice(0, 110)}.xlsx`, bytes };
    }
    async printData(input) {
        const rights = await this.assertView();
        if (input.staff) {
            (0, price_list_errors_1.assertPriceListRight)(rights, 'print', 'print the price list');
        }
        else if (!rights.print && !rights.post) {
            (0, price_list_errors_1.assertPriceListRight)(rights, 'print', 'print the price list');
        }
        const userId = this.userId();
        const companyId = input.companyId.toLowerCase();
        let run = null;
        if (input.runId) {
            run = this.runs.get(input.runId.toLowerCase(), userId, { companyId });
            if (!run)
                (0, price_list_errors_1.runGone)(input.runId);
        }
        else {
            run = await this.defaultPrintRun(userId, companyId, input.staff);
        }
        const stock = input.staff ? await this.stockOfRun(run) : null;
        return { run, rights, stock };
    }
    liveRun(runId) {
        return this.runOf(runId);
    }
    async compute(dto, forceStock) {
        return this.snapshot(async (db) => {
            const m = await this.moment(db);
            const c = choicesOf(dto, m.today);
            const readStock = c.stock || forceStock;
            const look = await this.lookup(db, c);
            this.refuseScope(look, c.companyId);
            if (c.asOn < m.today) {
                (0, price_list_errors_1.refuse422)(price_list_errors_1.PRICE_LIST_ERROR.AS_ON_PAST, 'asOn', 'A price list cannot be made for a past date.');
            }
            if (c.validUntil && c.validUntil < c.asOn) {
                (0, price_list_errors_1.refuse422)(price_list_errors_1.PRICE_LIST_ERROR.VALID_UNTIL_BEFORE, 'validUntil', '"Valid until" is before the list\'s date.');
            }
            if (c.changedSince.mode === 'DATE' && c.changedSince.date && c.changedSince.date > m.today) {
                (0, price_list_errors_1.refuse422)(price_list_errors_1.PRICE_LIST_ERROR.CHANGED_SINCE_FUTURE, 'changedSince.date', '"Changed since" cannot be after today.');
            }
            if (c.customerId &&
                (!look.cus_id ||
                    look.cus_is_deleted ||
                    look.cus_is_active === false ||
                    (look.cus_company_id !== null && look.cus_company_id !== c.companyId))) {
                (0, price_list_errors_1.refuse422)(price_list_errors_1.PRICE_LIST_ERROR.CUSTOMER_NOT_FOUND, 'customerId', 'This customer is not in this company\'s list.');
            }
            if (c.godownId && (!look.gdl_branch_id || look.gdl_is_deleted || look.gdl_branch_id !== c.branchId)) {
                (0, price_list_errors_1.refuse422)(price_list_errors_1.PRICE_LIST_ERROR.GODOWN_NOT_IN_BRANCH, 'godownId', 'This godown is not in the branch you picked.');
            }
            if (look.groups_found < c.groupIds.length) {
                (0, price_list_errors_1.refuse422)(price_list_errors_1.PRICE_LIST_ERROR.GROUP_NOT_FOUND, 'groupIds', 'One of the groups picked is not in the list.');
            }
            if (look.brands_found < c.brandIds.length) {
                (0, price_list_errors_1.refuse422)(price_list_errors_1.PRICE_LIST_ERROR.BRAND_NOT_FOUND, 'brandIds', 'One of the brands picked is not in the list.');
            }
            if (look.categories_found < c.categoryIds.length) {
                (0, price_list_errors_1.refuse422)(price_list_errors_1.PRICE_LIST_ERROR.CATEGORY_NOT_FOUND, 'categoryIds', 'One of the categories picked is not in the list.');
            }
            const levelRows = await db.$queryRaw((0, price_list_sql_1.levelsSql)());
            const onLevels = onLevelsOf(levelRows);
            if (onLevels.length === 0) {
                (0, price_list_errors_1.refuse422)(price_list_errors_1.PRICE_LIST_ERROR.NO_LEVEL, 'paperLevelIds', 'No price level is switched on.');
            }
            const onIds = onLevels.map((l) => l.id);
            if (c.paperLevelIds?.some((id) => !onIds.includes(id))) {
                (0, price_list_errors_1.refuse422)(price_list_errors_1.PRICE_LIST_ERROR.LEVEL_NOT_ON, 'paperLevelIds', 'A level picked for the paper is switched off.');
            }
            if (c.compactLevelId !== null && !onIds.includes(c.compactLevelId)) {
                (0, price_list_errors_1.refuse422)(price_list_errors_1.PRICE_LIST_ERROR.LEVEL_NOT_ON, 'compactLevelId', 'A level picked for the paper is switched off.');
            }
            if ((c.greeting?.length ?? 0) > price_list_rules_1.GREETING_MAX || (c.message?.length ?? 0) > price_list_rules_1.MESSAGE_MAX) {
                (0, price_list_errors_1.refuse422)(price_list_errors_1.PRICE_LIST_ERROR.TEXT_TOO_LONG, (c.greeting?.length ?? 0) > price_list_rules_1.GREETING_MAX ? 'greeting' : 'message', 'The greeting can have 200 letters and the message 400.');
            }
            const settings = await this.settings(db, c.companyId, c.branchId);
            const products = await db.$queryRaw((0, price_list_sql_1.productsSql)({
                companyId: c.companyId,
                branchId: c.branchId,
                priceListOnly: c.priceListOnly,
                groupIds: c.groupIds,
                brandIds: c.brandIds,
                categoryIds: c.categoryIds,
                take: price_list_rules_1.ITEM_CAP + 1,
            }));
            if (products.length > price_list_rules_1.ITEM_CAP) {
                (0, price_list_errors_1.refuse422)(price_list_errors_1.PRICE_LIST_ERROR.TOO_MANY_ITEMS, 'groupIds', `This list would have more than ${price_list_rules_1.ITEM_CAP.toLocaleString('en-IN')} products.`);
            }
            const warnings = [];
            if (c.priceListOnly && products.length === 0) {
                const [t] = await db.$queryRaw((0, price_list_sql_1.tickedCountSql)(c.companyId, c.branchId));
                if (!t?.any_ticked) {
                    warnings.push({
                        code: price_list_errors_1.PRICE_LIST_ERROR.NO_TICKED_ITEMS,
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
                    level: (0, price_list_rules_1.customerLevelOf)(look.cus_price_level_id, settings.defaultLevel, onLevels[0].id),
                    groupId: look.cus_group_id ?? '',
                    areaId: look.cus_area_id ?? '',
                    cityId: look.arm_city_id ?? '',
                }
                : null;
            const lang = (look.led_wa_lang ?? settings.defaultLang ?? 'en').toLowerCase() === 'ta' ? 'ta' : 'en';
            let since = null;
            let sentOnText = null;
            if (c.changedSince.mode === 'DATE')
                since = c.changedSince.date;
            if (c.changedSince.mode === 'LAST_LIST') {
                const [last] = await db.$queryRaw((0, price_list_sql_1.lastSentSql)(c.companyId, c.branchId, c.customerId));
                if (last) {
                    since = last.at;
                    sentOnText = (0, price_list_rules_1.istText)(last.at);
                }
            }
            const empty = ids.length === 0;
            const units = empty ? [] : await db.$queryRaw((0, price_list_sql_1.unitsSql)(ids));
            const prices = empty ? [] : await db.$queryRaw((0, price_list_sql_1.pricesSql)(ids, c.companyId, c.branchId));
            const taxPerc = new Map();
            if (!empty && look.comp_gst_applicable) {
                const rates = await (0, item_tax_rate_helper_1.resolveItemTaxRates)(db, ids, new Date(`${c.asOn}T00:00:00Z`));
                for (const [itemId, r] of rates)
                    taxPerc.set(itemId, new client_1.Prisma.Decimal(r.taxPerc ?? 0));
            }
            const custDisc = new Map();
            if (!empty && customer) {
                const rows = await db.$queryRaw((0, price_list_sql_1.custRatesSql)(customer.id));
                for (const r of rows)
                    custDisc.set(r.csr_unit_rate_id, (0, price_list_rules_1.dec)(r.csr_disc_qty));
            }
            const slabs = !empty && settings.applyQtyPrices ? await db.$queryRaw((0, price_list_sql_1.qtySlabsSql)(ids)) : [];
            const changes = since === null
                ? null
                : empty
                    ? []
                    : await db.$queryRaw((0, price_list_sql_1.changesSql)(ids, c.companyId, c.branchId, since));
            let inHand = null;
            let ordered = null;
            if (readStock) {
                inHand = new Map();
                ordered = new Map();
                if (!empty) {
                    for (const r of await db.$queryRaw((0, price_list_sql_1.inHandSql)(ids, c.companyId, c.branchId, c.godownId))) {
                        inHand.set(r.item_id, (0, price_list_rules_1.dec)(r.qty));
                    }
                    for (const r of await db.$queryRaw((0, price_list_sql_1.orderedSql)(ids, c.companyId, c.branchId))) {
                        ordered.set(r.item_id, (0, price_list_rules_1.dec)(r.qty));
                    }
                }
            }
            const heads = empty ? [] : await db.$queryRaw((0, price_list_sql_1.schemesSql)(c.companyId, c.asOn));
            const schemeIds = heads.map((h) => h.prm_id);
            const schemes = schemeIds.length === 0
                ? []
                : (0, price_list_build_1.schemesOf)(heads, await db.$queryRaw((0, price_list_sql_1.schemeItemsSql)(schemeIds)), await db.$queryRaw((0, price_list_sql_1.schemePartiesSql)(schemeIds)), await db.$queryRaw((0, price_list_sql_1.schemeBranchesSql)(schemeIds)), await db.$queryRaw((0, price_list_sql_1.schemeSlabsSql)(schemeIds)));
            const built = (0, price_list_build_1.buildRun)({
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
            const [fy] = await db.$queryRaw((0, price_list_sql_1.fiscalYearSql)(c.companyId, c.asOn));
            const custLevel = customer?.level ?? null;
            return {
                choices: c,
                head: {
                    companyId: c.companyId,
                    companyName: look.comp_name ?? '',
                    branchId: c.branchId,
                    branchName: look.br_name ?? '',
                    asOn: c.asOn,
                    asOnText: (0, price_list_rules_1.dmy)(c.asOn),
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
                tiles: (0, price_list_rules_1.tilesOf)(built.rows, {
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
    runPayload(run, rights, limit) {
        const p = (0, price_list_rules_1.pageOf)(run.rows, 1, limit);
        return {
            runId: run.runId,
            asOfText: `as of ${(0, price_list_rules_1.istText)(run.at)}`,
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
    forRights(rows, rights, run) {
        if (rights.override)
            return [...rows];
        const hide = (0, price_list_rules_1.custRateHiddenReason)(run.head.customer?.levelId) !== null;
        return rows.map((r) => (hide ? (0, price_list_rules_1.withoutCustRate)((0, price_list_rules_1.withoutCost)(r)) : (0, price_list_rules_1.withoutCost)(r)));
    }
    async defaultPrintRun(userId, companyId, staff) {
        const branchId = this.requestContext.getWorkBranchId() ?? this.requestContext.getBranchId() ?? (await this.sampleBranchOf(companyId));
        const key = `${userId}|${companyId}|${branchId}|${staff}`;
        const t = Date.now();
        for (const [k, v] of this.printRuns) {
            if (t - v.at > PRINT_RUN_REUSE_MS)
                this.printRuns.delete(k);
        }
        let known = this.printRuns.get(key);
        while (known) {
            const built = await known.run;
            const live = this.runs.get(built.runId, userId, { companyId });
            if (live)
                return live;
            if (this.printRuns.get(key) === known)
                this.printRuns.delete(key);
            known = this.printRuns.get(key);
        }
        const entry = {
            run: this.compute({ companyId, branchId, stock: staff }, staff).then((data) => this.runs.put(userId, companyId, data)),
            at: t,
        };
        this.printRuns.set(key, entry);
        entry.run.then(() => {
            entry.at = Date.now();
        }, () => {
            if (this.printRuns.get(key) === entry)
                this.printRuns.delete(key);
        });
        return entry.run;
    }
    async sampleBranchOf(companyId) {
        const rows = await this.prisma.$queryRaw(client_1.Prisma.sql `
      SELECT b.br_id::text AS br_id
        FROM public.branch_master b
       WHERE b.br_comp_id::text = ${companyId}
         AND b.br_is_deleted = false
         AND b.br_is_active = true
       ORDER BY b.br_name
       LIMIT 1`);
        if (!rows[0]) {
            (0, price_list_errors_1.refuse422)(price_list_errors_1.PRICE_LIST_ERROR.BRANCH_NOT_IN_COMPANY, 'branchId', 'This branch is not in the company you picked.');
        }
        return rows[0].br_id;
    }
    async stockOfRun(run) {
        const out = new Map();
        if (run.stockRead) {
            for (const r of run.rows)
                if (r.stock)
                    out.set(r.itemId, r.stock);
            return out;
        }
        const c = run.choices;
        const goods = run.rows.filter((r) => !run.extra.get(r.itemId)?.isService);
        const ids = goods.map((r) => r.itemId);
        if (ids.length === 0)
            return out;
        const [inHand, ordered] = await this.snapshot(async (db) => [
            await db.$queryRaw((0, price_list_sql_1.inHandSql)(ids, c.companyId, c.branchId, c.godownId)),
            await db.$queryRaw((0, price_list_sql_1.orderedSql)(ids, c.companyId, c.branchId)),
        ]);
        const ih = new Map(inHand.map((r) => [r.item_id, (0, price_list_rules_1.dec)(r.qty)]));
        const od = new Map(ordered.map((r) => [r.item_id, (0, price_list_rules_1.dec)(r.qty)]));
        for (const r of goods) {
            out.set(r.itemId, (0, price_list_rules_1.stockOf)(ih.get(r.itemId) ?? price_list_rules_1.D0, od.get(r.itemId) ?? price_list_rules_1.D0, run.extra.get(r.itemId)?.baseUnitName ?? null));
        }
        return out;
    }
    userId() {
        return this.requestContext.getUserId() ?? '';
    }
    assertView() {
        return (0, price_list_errors_1.assertPriceListView)(this.prisma, this.requestContext.getUserId());
    }
    runOf(runId) {
        const run = this.runs.get(runId.toLowerCase(), this.userId());
        if (!run)
            (0, price_list_errors_1.runGone)(runId);
        return run;
    }
    snapshot(work) {
        return this.prisma.$transaction(async (tx) => {
            await tx.$executeRaw `SET TRANSACTION READ ONLY`;
            await tx.$executeRaw `SET LOCAL plan_cache_mode = force_custom_plan`;
            await tx.$executeRaw `SET LOCAL jit = off`;
            return work(tx);
        }, TX_OPTIONS);
    }
    async moment(db) {
        const [row] = await db.$queryRaw((0, price_list_sql_1.momentSql)());
        return { today: row.d, at: row.at };
    }
    async lookup(db, p) {
        const [row] = await db.$queryRaw((0, price_list_sql_1.lookupSql)({
            companyId: p.companyId,
            branchId: p.branchId,
            customerId: p.customerId ?? null,
            godownId: p.godownId ?? null,
            groupIds: p.groupIds ?? [],
            brandIds: p.brandIds ?? [],
            categoryIds: p.categoryIds ?? [],
        }));
        return row;
    }
    refuseScope(look, companyId) {
        if (!look.comp_id || look.comp_is_deleted) {
            (0, price_list_errors_1.refuse422)(price_list_errors_1.PRICE_LIST_ERROR.COMPANY_NOT_FOUND, 'companyId', 'This company is not in the list.');
        }
        if (!look.br_id || look.br_is_deleted || look.br_comp_id !== companyId) {
            (0, price_list_errors_1.refuse422)(price_list_errors_1.PRICE_LIST_ERROR.BRANCH_NOT_IN_COMPANY, 'branchId', 'This branch is not in the company you picked.');
        }
    }
    async settings(db, companyId, branchId) {
        const rows = await db.$queryRaw((0, price_list_sql_1.settingsSql)(companyId, branchId));
        const value = (k) => rows.find((r) => r.key === k)?.value?.trim() ?? null;
        const level = Number(value('sales.default_price_level'));
        return {
            applyQtyPrices: (0, qty_slab_rules_1.isApplyQtyPricesOn)(rows.map((r) => ({ asdKey: r.key, value: r.value }))),
            defaultLevel: Number.isInteger(level) && level >= 1 && level <= 7 ? level : null,
            defaultLang: value('whatsapp.default_language'),
        };
    }
};
exports.PriceListService = PriceListService;
exports.PriceListService = PriceListService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService,
        request_context_service_1.RequestContextService,
        price_list_run_store_1.PriceListRunStore])
], PriceListService);
function sheetKeys(run) {
    if (run.head.customer)
        return [{ key: 'cust', head: run.head.customer.levelName ? `Rate (${run.head.customer.levelName})` : 'Rate' }];
    return run.levels.map((l) => ({ key: l.id, head: l.short }));
}
async function priceListWorkbook(run, seeCost) {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Price list', { views: [{ state: 'frozen', ySplit: 1 }] });
    const keys = sheetKeys(run);
    const every = run.choices.units === 'EVERY';
    const places = every
        ? [{ label: '', pick: () => null }]
        : run.choices.units === 'TWO'
            ? [
                { label: 'Big unit', pick: (r) => (r.units.length > 1 ? r.units[0] : null) },
                { label: 'Base unit', pick: (r) => r.units.find((u) => u.role === 'BASE') ?? r.units[r.units.length - 1] ?? null },
            ]
            : [{ label: run.choices.units === 'FIRST' ? 'First unit' : 'Base unit', pick: (r) => r.units[0] ?? null }];
    const head = ['No', 'Code', 'Product', 'Tamil name', 'Group', every ? 'Unit' : 'Units'];
    if (every)
        head.push('Factor');
    for (const k of keys)
        for (const p of places)
            head.push(p.label ? `${k.head} · ${p.label}` : k.head);
    head.push('MRP', 'GST %', 'Qty offers', 'Schemes', 'No price');
    if (run.stockRead)
        head.push('In hand', 'Ordered', 'Available', 'Stock unit');
    if (seeCost)
        for (const p of places)
            head.push(p.label ? `Cost · ${p.label}` : 'Cost', p.label ? `Min · ${p.label}` : 'Min');
    ws.addRow(head).font = { bold: true };
    const n = (v) => (v === null || v === undefined || v === '' ? null : Number(v));
    const hideCust = !seeCost && (0, price_list_rules_1.custRateHiddenReason)(run.head.customer?.levelId) !== null;
    const cell = (u, key) => key === 'cust' && hideCust ? price_list_rules_1.HIDDEN_RATE_TEXT : u ? n(key === 'cust' ? u.cust : u.levels[String(key)]) : null;
    let no = 0;
    for (const r of hideCust ? run.rows.map(price_list_rules_1.withoutCustRate) : run.rows) {
        no += 1;
        const lines = every ? r.units.map((u) => [u]) : [[null]];
        for (const [only] of lines) {
            const values = [no, r.code ?? '', r.name, r.nameTa ?? '', r.groupName, every ? (only?.unitName ?? '') : r.unitsText];
            if (every)
                values.push(only ? Number(only.factor) : null);
            for (const k of keys)
                for (const p of places)
                    values.push(cell(every ? only : p.pick(r), k.key));
            values.push(every ? n(only?.mrp) : n((0, price_list_rules_1.paperMrp)(r.units)), n(r.gstPerc), r.offers.map((o) => o.text).join('; '), (0, price_list_rules_1.starText)(r.schemeNos), r.chips.join(', '));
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
        if (/·|^MRP$|^Cost|^Min|^[A-Z]{2,4}$|^Rate/.test(h) && h !== 'No')
            col.numFmt = '0.00';
    });
    if (run.schemes.length > 0) {
        const sh = wb.addWorksheet('Schemes');
        sh.addRow(['No', 'Scheme', 'Dates', 'Offer', 'Conditions', 'Covers']).font = { bold: true };
        for (const s of run.schemes)
            sh.addRow([s.no, s.name, s.datesText, s.offerText, s.conditionsText, s.coversText]);
        [6, 30, 26, 40, 40, 40].forEach((w, i) => (sh.getColumn(i + 1).width = w));
    }
    const bytes = await wb.xlsx.writeBuffer();
    return Buffer.from(bytes);
}
//# sourceMappingURL=price-list.service.js.map