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
exports.PRICE_LIST_PRINT_PROVIDERS = exports.PriceListStaffRowsProvider = exports.PriceListCompactRowsProvider = exports.PriceListSchemesProvider = exports.PriceListRowsProvider = exports.PriceListHeadProvider = exports.PriceListPrintSource = exports.PRICE_LIST_STAFF_PURPOSE = void 0;
exports.refusalText = refusalText;
exports.printedRows = printedRows;
exports.headRow = headRow;
exports.productRows = productRows;
exports.schemeRows = schemeRows;
exports.compactRows = compactRows;
exports.staffRows = staffRows;
const common_1 = require("@nestjs/common");
const prisma_service_1 = require("../../../../../database/prisma/prisma.service");
const price_list_errors_1 = require("../../../../reports/price-list/price-list.errors");
const price_list_service_1 = require("../../../../reports/price-list/price-list.service");
const price_list_rules_1 = require("../../../../reports/price-list/price-list.rules");
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
exports.PRICE_LIST_STAFF_PURPOSE = 'PRICE_LIST_STAFF';
function text(answers, name) {
    const value = answers[name];
    if (typeof value === 'number')
        return String(value);
    return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}
function int(answers, name) {
    const v = answers[name];
    if (typeof v === 'number' && Number.isInteger(v))
        return v;
    if (typeof v === 'string' && /^\d+$/.test(v.trim()))
        return Number(v.trim());
    return undefined;
}
function refusalText(error) {
    if (error instanceof common_1.HttpException) {
        const body = error.getResponse();
        if (typeof body === 'object' && body !== null) {
            const details = (body.errors ?? [])
                .filter((e) => e.message)
                .map((e) => (e.code ? `${e.code}: ${e.message}` : e.message));
            if (details.length > 0)
                return details.join(' ');
        }
        return error.message;
    }
    return error instanceof Error ? error.message : String(error);
}
let PriceListPrintSource = class PriceListPrintSource {
    priceList;
    prisma;
    constructor(priceList, prisma) {
        this.priceList = priceList;
        this.prisma = prisma;
    }
    async data(request, staff) {
        const runId = text(request.params, 'run_id') ?? null;
        if (runId && !UUID.test(runId))
            throw new Error('PRICE_LIST_RUN_EXPIRED: The print\'s run_id is not a Price List run.');
        const docCompany = request.context.docId && UUID.test(request.context.docId) ? request.context.docId : null;
        const companyId = docCompany ?? request.context.companyId;
        try {
            const out = await this.priceList.printData({ runId, companyId, staff });
            return { run: out.run, stock: out.stock };
        }
        catch (error) {
            throw new Error(refusalText(error));
        }
    }
    async assertStaffDesign(versionId) {
        const rows = versionId && UUID.test(versionId)
            ? await this.prisma.$queryRaw `
            SELECT p.ppo_code AS code
              FROM public.print_template_version v
              JOIN public.print_template t ON t.ptl_id = v.ptv_template_id
              JOIN public.print_purpose p ON p.ppo_id = t.ptl_purpose_id
             WHERE v.ptv_id = ${versionId}::uuid`
            : [];
        if (rows[0]?.code !== exports.PRICE_LIST_STAFF_PURPOSE) {
            throw new Error(`${price_list_errors_1.PRICE_LIST_ERROR.STAFF_DESIGN_ONLY}: Stock figures print only on a Price List staff copy design ` +
                `(purpose ${exports.PRICE_LIST_STAFF_PURPOSE}).`);
        }
    }
    async printedBy(userId) {
        if (!userId || !UUID.test(userId))
            return null;
        const [user] = await this.prisma.$queryRaw `
      SELECT COALESCE(NULLIF(btrim(usr_display_name), ''), usr_login_name) AS name
        FROM public.user_master WHERE usr_id = ${userId}::uuid`;
        return user?.name ?? null;
    }
};
exports.PriceListPrintSource = PriceListPrintSource;
exports.PriceListPrintSource = PriceListPrintSource = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [price_list_service_1.PriceListService,
        prisma_service_1.PrismaService])
], PriceListPrintSource);
function printedRows(run) {
    return run.choices.noPrice === 'LEAVE_OUT' ? run.rows.filter((r) => !r.noPrice) : [...run.rows];
}
function rateColumns(run) {
    return (0, price_list_rules_1.listRateKeys)(run.choices, run.levels)
        .slice(0, 4)
        .map((key) => ({
        key,
        head: key === 'cust' ? 'Rate' : (run.levels.find((l) => l.id === key)?.name ?? 'Rate'),
    }));
}
function headRow(run, printedBy, at) {
    const c = run.choices;
    const cols = rateColumns(run);
    const rows = printedRows(run);
    const now = new Date(at.getTime() + 330 * 60_000).toISOString().slice(0, 19);
    const cust = run.head.customer;
    const heads = {};
    for (let i = 0; i < 4; i++)
        heads[`rate${i + 1}_head`] = cols[i]?.head ?? '';
    return {
        company_name: run.head.companyName,
        company_addr1: run.company.addr1 ?? '',
        company_addr2: run.company.addr2 ?? '',
        company_addr3: run.company.addr3 ?? '',
        company_gstin: run.company.gstin ?? '',
        company_phone: run.company.phone ?? '',
        branch_name: run.head.branchName,
        title: 'PRICE LIST',
        as_on_text: (0, price_list_rules_1.dmy)(c.asOn),
        valid_from_text: `Rates from ${(0, price_list_rules_1.dmy)(c.asOn)}`,
        valid_until_text: (0, price_list_rules_1.validUntilText)(c.validUntil),
        for_text: cust ? `For ${cust.name}${cust.area ? `, ${cust.area}` : ''}` : '',
        greeting: c.greeting ?? '',
        message: c.message ?? '',
        rate_cols: cols.length,
        ...heads,
        show_mrp: c.columns.mrp,
        show_gst: c.columns.gst,
        show_code: c.print.itemCode,
        tamil: run.head.tamil,
        printed_text: `Printed ${(0, price_list_rules_1.istText)(now)}${printedBy ? ` by ${printedBy}` : ''}`,
        product_count: rows.length,
        group_count: new Set(rows.map((r) => r.groupKey)).size,
        scheme_count: c.print.schemes ? run.schemes.length : 0,
        paper: c.paper,
        with_gst: c.withGst,
        staff: false,
    };
}
function custHiddenOnPaper(run) {
    return (0, price_list_rules_1.custRateHiddenReason)(run.head.customer?.levelId) !== null;
}
function paperRate(run, row, key) {
    return key === 'cust' && custHiddenOnPaper(run) ? price_list_rules_1.HIDDEN_RATE_TEXT : (0, price_list_rules_1.rateLine)(row.units, key, run.choices.noPrice);
}
function offerLine(run, row, keys) {
    if (!run.choices.print.qtyOffers)
        return '';
    if (keys.includes('cust') && custHiddenOnPaper(run))
        return '';
    const many = keys.filter((k) => k !== 'cust').length > 1;
    return row.offers
        .filter((o) => keys.includes('cust') || keys.includes(o.levelId))
        .map((o) => (many ? `${run.levels.find((l) => l.id === o.levelId)?.short ?? ''}: ${o.text}` : o.text))
        .join('; ');
}
function productRows(run) {
    const c = run.choices;
    const cols = rateColumns(run);
    const keys = cols.map((x) => x.key);
    const rows = printedRows(run);
    const perGroup = new Map();
    for (const r of rows)
        perGroup.set(r.groupKey, (perGroup.get(r.groupKey) ?? 0) + 1);
    let lastGroup = null;
    return rows.map((r, i) => {
        const first = r.groupKey !== lastGroup;
        lastGroup = r.groupKey;
        const rates = {};
        for (let k = 0; k < 4; k++)
            rates[`rate${k + 1}_text`] = cols[k] ? paperRate(run, r, cols[k].key) : '';
        return {
            group_key: r.groupKey,
            group_name: r.groupName,
            group_count: perGroup.get(r.groupKey) ?? 0,
            new_page: c.groupBy !== 'NONE' && c.print.newPagePerGroup && first && i > 0,
            no: i + 1,
            code: c.print.itemCode ? (r.code ?? '') : '',
            name: run.head.tamil && r.nameTa ? r.nameTa : r.name,
            star_text: c.print.schemes ? (0, price_list_rules_1.printStarText)(r.schemeNos) : '',
            pack_text: r.unitsText,
            ...rates,
            mrp_text: c.columns.mrp ? (0, price_list_rules_1.paperMrp)(r.units) : '',
            gst_text: c.columns.gst && r.gstPerc !== null ? `${r.gstPerc}%` : '',
            offer_text: offerLine(run, r, keys),
        };
    });
}
function schemeRows(run) {
    if (!run.choices.print.schemes)
        return [];
    return run.schemes.map((s) => ({
        no: s.no,
        name: s.name,
        dates_text: s.datesText,
        offer_text: s.offerText,
        conditions_text: s.conditionsText,
        covers_text: s.coversText,
    }));
}
function compactRows(run, linesFirst, linesPerHalf) {
    const c = run.choices;
    const key = rateColumns(run)[0]?.key ?? null;
    const lines = [];
    let lastGroup = null;
    for (const r of printedRows(run)) {
        if (c.groupBy !== 'NONE' && r.groupKey !== lastGroup) {
            lines.push({ kind: 'GROUP', name: r.groupName, star: '', rate: '', mrp: '' });
        }
        lastGroup = r.groupKey;
        lines.push({
            kind: 'ITEM',
            name: run.head.tamil && r.nameTa ? r.nameTa : r.name,
            star: c.print.schemes ? (0, price_list_rules_1.printStarText)(r.schemeNos) : '',
            rate: key === null ? '' : paperRate(run, r, key),
            mrp: c.columns.mrp ? (0, price_list_rules_1.paperMrp)(r.units) : '',
        });
    }
    return (0, price_list_rules_1.pairCompact)(lines, linesFirst, linesPerHalf);
}
function staffRows(run, stock) {
    const printed = printedRows(run);
    return productRows(run).map((row, i) => {
        const s = stock?.get(printed[i].itemId) ?? null;
        return {
            ...row,
            in_hand_text: s ? (0, price_list_rules_1.qtyWithUnit)(s.inHand, s.unit) : '',
            ordered_text: s ? (0, price_list_rules_1.qtyWithUnit)(s.ordered, s.unit) : '',
            available_text: s ? (0, price_list_rules_1.qtyWithUnit)(s.available, s.unit) : '',
        };
    });
}
let PriceListHeadProvider = class PriceListHeadProvider {
    source;
    code = 'reports.price_list.head';
    label = 'Price List — heading (company, customer, levels, texts)';
    cardinality = 'one';
    constructor(source) {
        this.source = source;
    }
    async resolve(request) {
        const [{ run }, printedBy] = await Promise.all([
            this.source.data(request, false),
            this.source.printedBy(request.context.userId),
        ]);
        return headRow(run, printedBy, new Date());
    }
};
exports.PriceListHeadProvider = PriceListHeadProvider;
exports.PriceListHeadProvider = PriceListHeadProvider = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [PriceListPrintSource])
], PriceListHeadProvider);
let PriceListRowsProvider = class PriceListRowsProvider {
    source;
    code = 'reports.price_list.rows';
    label = 'Price List — one row per product (Standard paper)';
    cardinality = 'many';
    constructor(source) {
        this.source = source;
    }
    async resolve(request) {
        const { run } = await this.source.data(request, false);
        return productRows(run).slice(0, request.rowLimit);
    }
};
exports.PriceListRowsProvider = PriceListRowsProvider;
exports.PriceListRowsProvider = PriceListRowsProvider = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [PriceListPrintSource])
], PriceListRowsProvider);
let PriceListSchemesProvider = class PriceListSchemesProvider {
    source;
    code = 'reports.price_list.schemes';
    label = 'Price List — the numbered schemes (empty when Schemes is off)';
    cardinality = 'many';
    constructor(source) {
        this.source = source;
    }
    async resolve(request) {
        const { run } = await this.source.data(request, false);
        return schemeRows(run).slice(0, request.rowLimit);
    }
};
exports.PriceListSchemesProvider = PriceListSchemesProvider;
exports.PriceListSchemesProvider = PriceListSchemesProvider = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [PriceListPrintSource])
], PriceListSchemesProvider);
let PriceListCompactRowsProvider = class PriceListCompactRowsProvider {
    source;
    code = 'reports.price_list.compact_rows';
    label = 'Price List — Compact A4, two halves per printed line (prompts lines_first, lines_per_half)';
    cardinality = 'many';
    constructor(source) {
        this.source = source;
    }
    async resolve(request) {
        const { run } = await this.source.data(request, false);
        const first = int(request.params, 'lines_first') ?? price_list_rules_1.COMPACT_LINES_FIRST;
        const perHalf = int(request.params, 'lines_per_half') ?? price_list_rules_1.COMPACT_LINES_PER_HALF;
        return compactRows(run, first, perHalf).slice(0, request.rowLimit);
    }
};
exports.PriceListCompactRowsProvider = PriceListCompactRowsProvider;
exports.PriceListCompactRowsProvider = PriceListCompactRowsProvider = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [PriceListPrintSource])
], PriceListCompactRowsProvider);
let PriceListStaffRowsProvider = class PriceListStaffRowsProvider {
    source;
    code = 'reports.price_list.staff_rows';
    label = 'Price List — staff copy: the rows + In hand / Ordered / Available (PRICE_LIST_STAFF)';
    cardinality = 'many';
    constructor(source) {
        this.source = source;
    }
    async resolve(request) {
        await this.source.assertStaffDesign(request.versionId);
        const { run, stock } = await this.source.data(request, true);
        return staffRows(run, stock).slice(0, request.rowLimit);
    }
};
exports.PriceListStaffRowsProvider = PriceListStaffRowsProvider;
exports.PriceListStaffRowsProvider = PriceListStaffRowsProvider = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [PriceListPrintSource])
], PriceListStaffRowsProvider);
exports.PRICE_LIST_PRINT_PROVIDERS = [
    PriceListHeadProvider,
    PriceListRowsProvider,
    PriceListSchemesProvider,
    PriceListCompactRowsProvider,
    PriceListStaffRowsProvider,
];
//# sourceMappingURL=price-list.providers.js.map