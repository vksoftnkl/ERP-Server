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
exports.SCV_PRINT_PROVIDERS = exports.ScvCostProvider = exports.ScvScrapProvider = exports.ScvInputsProvider = exports.ScvItemsProvider = exports.ScvHeaderProvider = exports.ScvPrintSource = void 0;
exports.scvPrintRows = scvPrintRows;
const common_1 = require("@nestjs/common");
const prisma_service_1 = require("../../../../../database/prisma/prisma.service");
const rights_1 = require("../../../../../common/posting/rights");
const stock_conversion_service_1 = require("../../../../stocks/stock-conversion/stock-conversion.service");
const stock_conversion_constants_1 = require("../../../../stocks/stock-conversion/stock-conversion.constants");
const provider_utils_1 = require("./provider.utils");
const print_text_utils_1 = require("./print-text.utils");
const TITLE_TEXT = { REPACK: 'Repack', MAKE: 'Make', BREAK: 'Break' };
const money = (v) => Math.round((v ?? 0) * 100) / 100;
const dash = (iso) => (0, print_text_utils_1.dmyText)(iso ?? null).replace(/\//g, '-');
let ScvPrintSource = class ScvPrintSource {
    prisma;
    conversions;
    memo = new print_text_utils_1.RenderMemo(0);
    constructor(prisma, conversions) {
        this.prisma = prisma;
        this.conversions = conversions;
    }
    async data(request, code) {
        const { docId, accYear } = (0, provider_utils_1.requireDocument)(request, code);
        const { companyId, userId } = request.context;
        return this.memo.get(`${companyId}|${docId}|${accYear}|${userId ?? ''}`, async () => {
            const rights = userId && print_text_utils_1.UUID.test(userId) ? await (0, rights_1.loadRights)(this.prisma, userId, stock_conversion_constants_1.STOCK_CONVERSION_MENU_ID) : { ...rights_1.NO_RIGHTS };
            for (const right of ['view', 'print']) {
                if (!rights[right]) {
                    throw new Error(`This user may not print stock conversions (menu ${stock_conversion_constants_1.STOCK_CONVERSION_MENU_ID}: um_can_${right} is not granted).`);
                }
            }
            const [found] = await this.prisma.$queryRaw `
        SELECT true AS "ok" FROM stock.stock_conversion
         WHERE scv_id = ${docId}::uuid AND scv_acc_year = ${accYear}::bpchar
           AND scv_company_id = ${companyId}::uuid AND scv_is_deleted = false`;
            if (!found) {
                throw new Error(`No stock conversion ${docId} in this company for ${accYear}.`);
            }
            const doc = await this.conversions.document(this.prisma, docId, accYear);
            const [company] = await this.prisma.$queryRaw `
        SELECT c.comp_name, c.comp_addr1, c.comp_addr2, c.comp_city, c.comp_gstin_no, b.br_name,
               (SELECT COALESCE(NULLIF(btrim(u.usr_display_name), ''), u.usr_login_name) FROM public.user_master u
                 WHERE u.usr_id::text = h.scv_created_by) AS prepared_by,
               (SELECT COALESCE(NULLIF(btrim(u.usr_display_name), ''), u.usr_login_name) FROM public.user_master u
                 WHERE u.usr_id::text = ${userId ?? ''}) AS printed_by
          FROM stock.stock_conversion h
          JOIN public.companys c ON c.comp_id = h.scv_company_id
          LEFT JOIN public.branch_master b ON b.br_id = h.scv_branch_id
         WHERE h.scv_id = ${docId}::uuid AND h.scv_acc_year = ${accYear}::bpchar`;
            return scvPrintRows(doc, {
                companyName: company?.comp_name ?? '',
                companyAddress: [company?.comp_addr1, company?.comp_addr2, company?.comp_city].filter((x) => x && x.trim()).join(', '),
                companyGstin: company?.comp_gstin_no ?? '',
                branchName: company?.br_name ?? '',
                preparedBy: company?.prepared_by ?? '',
                printedBy: company?.printed_by ?? '',
                at: new Date(),
            });
        });
    }
};
exports.ScvPrintSource = ScvPrintSource;
exports.ScvPrintSource = ScvPrintSource = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService,
        stock_conversion_service_1.StockConversionService])
], ScvPrintSource);
function scvPrintRows(doc, ctx) {
    const h = doc.header;
    const t = doc.totals;
    const make = h.mode === 'MAKE';
    const head = {
        company_name: ctx.companyName,
        company_address: ctx.companyAddress,
        company_gstin: ctx.companyGstin,
        branch_name: ctx.branchName,
        doc_title: `Stock Conversion — ${TITLE_TEXT[h.title] ?? h.title}`,
        title: TITLE_TEXT[h.title] ?? h.title,
        mode: h.mode,
        refno: h.refno ?? '',
        doc_date: dash(h.docDate),
        status: h.status ?? '',
        to_godown: h.toGodownName ?? '',
        from_godown: h.fromGodownName ?? '',
        packed_by: h.packedByName ?? '',
        remarks: h.remarks ?? '',
        line_count: t.lines,
        input_count: t.inputs,
        made_qty: t.madeQty,
        made_qty_text: (0, print_text_utils_1.qtyText)(t.madeQty),
        made_value: money(t.madeValue),
        input_value: money(t.inputValue),
        packing_value: money(t.packingValue),
        scrap_value: money(t.scrapValue),
        written_off_value: money(t.writtenOffValue),
        back_value: money(t.backValue),
        out_value: money(t.outValue),
        posted_on: h.postedOn ? (0, print_text_utils_1.istText)(h.postedOn) : '',
        cancelled_on: h.cancelledOn ? (0, print_text_utils_1.istText)(h.cancelledOn) : '',
        cancel_reason: h.cancelReason ?? '',
        prepared_by: ctx.preparedBy,
        printed_by: ctx.printedBy,
        printed_at: (0, print_text_utils_1.istText)(ctx.at),
    };
    const items = doc.items.map((i) => ({
        line_no: i.lineNo,
        item_code: i.itemCode ?? '',
        item_name: i.itemName,
        unit: i.unitName ?? '',
        input_text: i.inputText,
        input_per1: i.inputPer1 ?? 0,
        input_per1_text: i.inputPer1 !== null ? `${(0, print_text_utils_1.qtyText)(i.inputPer1)} ${i.inputUnitName ?? ''}`.trim() : '',
        qty: i.qty,
        qty_text: (0, print_text_utils_1.qtyText)(i.qty),
        input_needed: i.inputNeeded ?? 0,
        input_needed_text: i.inputNeeded !== null ? `${(0, print_text_utils_1.qtyText)(i.inputNeeded)} ${i.inputUnitName ?? ''}`.trim() : '',
        batch_no: i.batchNo ?? '',
        packed_on: dash(i.packedOn),
        expiry: dash(i.expiryDate),
        packing_rate: money(i.packingRate),
        cost_rate: money(i.costRate),
        value: money(i.value),
        mrp: money(i.newMrp ?? i.mrp),
        price: money(i.newPrice ?? i.price),
        stickers: i.stickers,
        made_by: i.srcConversion ? `${i.srcConversion.refno} · ${dash(i.srcConversion.docDate)}` : '',
    }));
    const inputs = doc.inputs.map((r) => ({
        row_no: r.rowNo,
        input_name: r.inputName,
        unit: r.unitName ?? '',
        for_text: r.forText,
        godown: r.fromGodownName ?? '',
        needed: r.needed,
        needed_text: (0, print_text_utils_1.qtyText)(r.needed),
        actual_used: r.actualUsed ?? r.actualUsedDefault ?? r.needed,
        actual_used_text: (0, print_text_utils_1.qtyText)(r.actualUsed ?? r.actualUsedDefault ?? r.needed),
        same_material_scrap: r.sameMaterialScrap,
        loss_qty: r.lossQty,
        loss_text: make ? `${(0, print_text_utils_1.qtyText)(r.lossQty)} · ${r.lossPct.toFixed(2)} %` : '',
        allowed_text: make ? `${r.allowedPct.toFixed(2)} % = ${(0, print_text_utils_1.qtyText)(r.allowedQty)}` : '',
        check: r.check ?? '',
        lots_text: r.lots.map((l) => [l.batchNo, l.expiryDate ? dash(l.expiryDate) : ''].filter(Boolean).join(' · ')).filter(Boolean).join(', '),
        cost_rate: money(r.costRate),
        value: money(r.value),
        scrap_value: money(r.scrapValue),
        written_off_qty: r.writtenOffQty,
        written_off_value: money(r.writtenOffValue),
        into_items: money(r.intoItems),
        per_unit_made: money(r.perUnitMade),
        bucket: r.bucket,
        back: r.back ?? 0,
        back_default: r.backDefault ?? 0,
        per1: r.per1 ?? 0,
    }));
    const scrap = doc.scrap.map((s) => ({
        line_no: s.lineNo,
        item_name: s.itemName,
        from_input: s.fromInputName ?? '',
        same_material: s.sameMaterial ? 'Yes' : '',
        unit: s.unitName ?? '',
        qty: s.qty,
        qty_text: (0, print_text_utils_1.qtyText)(s.qty),
        rate: money(s.rate),
        value: money(s.value),
        into_godown: s.intoGodownName ?? '',
    }));
    const cost = make
        ? doc.inputs.map((r) => {
            const lines = doc.items.filter((i) => i.inputItemId === r.inputItemId);
            const packing = money(lines.reduce((s, i) => s + i.packingValue, 0));
            return {
                input_name: r.inputName,
                used_text: `${(0, print_text_utils_1.qtyText)(r.actualUsed ?? r.actualUsedDefault ?? r.needed)} ${r.unitName ?? ''}`.trim(),
                out_value: money(r.value),
                packing: money(packing),
                scrap: money(r.scrapValue),
                written_off: money(r.writtenOffValue),
                into_items: money(r.intoItems + packing),
                per_unit_made: money(r.perUnitMade),
            };
        })
        : [];
    return { head, items, inputs, scrap, cost };
}
let ScvHeaderProvider = class ScvHeaderProvider {
    source;
    constructor(source) {
        this.source = source;
    }
    code = 'stock.conversion.header';
    label = 'Stock Conversion — the entry: title (Repack / Make / Break), number, date, godowns, packed by, totals';
    cardinality = 'one';
    async resolve(request) {
        return (await this.source.data(request, this.code)).head;
    }
};
exports.ScvHeaderProvider = ScvHeaderProvider;
exports.ScvHeaderProvider = ScvHeaderProvider = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [ScvPrintSource])
], ScvHeaderProvider);
let ScvItemsProvider = class ScvItemsProvider {
    source;
    constructor(source) {
        this.source = source;
    }
    code = 'stock.conversion.items';
    label = 'Stock Conversion — items made (Make) / broken (Break): qty, batch, packed on, expiry, packing, cost, value';
    cardinality = 'many';
    async resolve(request) {
        return (await this.source.data(request, this.code)).items.slice(0, request.rowLimit);
    }
};
exports.ScvItemsProvider = ScvItemsProvider;
exports.ScvItemsProvider = ScvItemsProvider = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [ScvPrintSource])
], ScvItemsProvider);
let ScvInputsProvider = class ScvInputsProvider {
    source;
    constructor(source) {
        this.source = source;
    }
    code = 'stock.conversion.inputs';
    label = 'Stock Conversion — what goes in (Make: needed, actual, loss, lots) / what comes back (Break: back, bucket, cost)';
    cardinality = 'many';
    async resolve(request) {
        return (await this.source.data(request, this.code)).inputs.slice(0, request.rowLimit);
    }
};
exports.ScvInputsProvider = ScvInputsProvider;
exports.ScvInputsProvider = ScvInputsProvider = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [ScvPrintSource])
], ScvInputsProvider);
let ScvScrapProvider = class ScvScrapProvider {
    source;
    constructor(source) {
        this.source = source;
    }
    code = 'stock.conversion.scrap';
    label = 'Stock Conversion — scrap / by-product: item, from input, same material, qty, rate, value';
    cardinality = 'many';
    async resolve(request) {
        return (await this.source.data(request, this.code)).scrap.slice(0, request.rowLimit);
    }
};
exports.ScvScrapProvider = ScvScrapProvider;
exports.ScvScrapProvider = ScvScrapProvider = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [ScvPrintSource])
], ScvScrapProvider);
let ScvCostProvider = class ScvCostProvider {
    source;
    constructor(source) {
        this.source = source;
    }
    code = 'stock.conversion.cost';
    label = 'Stock Conversion — the cost per input, never pooled (used × cost, + packing, − scrap, = into its items, per unit made)';
    cardinality = 'many';
    async resolve(request) {
        return (await this.source.data(request, this.code)).cost.slice(0, request.rowLimit);
    }
};
exports.ScvCostProvider = ScvCostProvider;
exports.ScvCostProvider = ScvCostProvider = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [ScvPrintSource])
], ScvCostProvider);
exports.SCV_PRINT_PROVIDERS = [ScvHeaderProvider, ScvItemsProvider, ScvInputsProvider, ScvScrapProvider, ScvCostProvider];
//# sourceMappingURL=stock-conversion.providers.js.map