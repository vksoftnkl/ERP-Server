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
exports.BillAutoChargesService = exports.LOADING_CALC_KEY = exports.FREIGHT_CALC_KEY = void 0;
exports.toAnswer = toAnswer;
exports.dropZeroCharges = dropZeroCharges;
const common_1 = require("@nestjs/common");
const client_1 = require("@prisma/client");
const prisma_service_1 = require("../../../database/prisma/prisma.service");
const request_context_service_1 = require("../../../common/request-context/request-context.service");
const rights_1 = require("../../../common/posting/rights");
const module_service_utils_1 = require("../../../common/utils/module-service.utils");
const sales_context_service_1 = require("../posting/sales-context.service");
const transport_band_service_1 = require("../posting/transport-band.service");
const source_lines_1 = require("../posting/source-lines");
const bill_transport_input_1 = require("./bill-transport-input");
const sales_doc_utils_1 = require("../posting/sales-doc.utils");
const posting_types_1 = require("../posting/types/posting.types");
const sales_errors_1 = require("../posting/sales.errors");
const bill_rate_discount_lock_1 = require("./bill-rate-discount-lock");
const bill_delivery_read_1 = require("./bill-delivery-read");
const bill_auto_charges_1 = require("./bill-auto-charges");
const bill_auto_charges_reader_1 = require("./bill-auto-charges.reader");
const bill_auto_charges_rule_1 = require("./bill-auto-charges.rule");
const ZERO = new client_1.Prisma.Decimal(0);
const dec = (v) => v === null || v === undefined || v === '' ? ZERO : new client_1.Prisma.Decimal(String(v));
exports.FREIGHT_CALC_KEY = 'sales.freight_calc_type';
exports.LOADING_CALC_KEY = 'sales.loading_calc_type';
const NO_FACTS = {
    km: { ship: null, cust: null, area: null },
    items: new Map(),
    units: new Map(),
    prices: new Map(),
    bands: [],
    loadRows: [],
};
const MANUAL = { freight: 'manual', loading: 'manual' };
let BillAutoChargesService = class BillAutoChargesService {
    prisma;
    salesContext;
    requestContext;
    constructor(prisma, salesContext, requestContext) {
        this.prisma = prisma;
        this.salesContext = salesContext;
        this.requestContext = requestContext;
    }
    async answer(dto) {
        await (0, rights_1.assertMenuRight)(this.prisma, {
            userId: this.requestContext.getUserId() ?? null,
            menuId: sales_doc_utils_1.SALES_MENU_ID.SALE_BILL,
            right: 'view',
            codePrefix: 'SALES',
            action: 'open sales bills',
        });
        const client = this.prisma;
        const stored = dto.sbId ? await (0, bill_auto_charges_reader_1.readStoredBill)(client, { ...dto, sbId: dto.sbId }) : null;
        if (dto.sbId && !stored) {
            (0, module_service_utils_1.throwSalesNotFound)('Bill not found', 'sbId', `No active bill found with id ${dto.sbId}`, posting_types_1.SALES_ERROR_CODES.NOT_FOUND);
        }
        const companyId = stored?.companyId ?? dto.sbCompanyId;
        const branchId = stored?.branchId ?? dto.sbBranchId;
        const stamped = stored ? stored.stamped : true;
        const calc = stored
            ? stored.stamped
                ? await this.calcOfStored(stored)
                : MANUAL
            : await this.calcTypesFor(companyId, branchId);
        const carried = new Set(bill_auto_charges_1.AUTO_ROLES.filter((role) => stored?.charges.some((c) => c.role === role && c.srcCdId && !c.amount.isZero()) &&
            (dto.carriedRoles === undefined || dto.carriedRoles.includes(role))));
        const sources = await this.sourcesOfRequest(client, dto, stored);
        const lines = dto.items.map((l, i) => ({
            key: l.key ?? String(i + 1),
            sbiId: l.sbiId ?? null,
            itemId: l.sbiItemId,
            unitId: l.sbiItemUnitId,
            qty: (0, bill_auto_charges_1.round3)(dec(l.sbiBillQty)),
            ...sources[i],
        }));
        const posted = postedOf(stored);
        const result = await this.workOut(client, {
            companyId,
            branchId,
            stamped,
            calc,
            on: {
                FREIGHT: dto.sbHasFreight === true,
                LOADING: dto.sbHasLoad === true,
                UNLOADING: dto.sbHasUnload === true,
            },
            skip: carried,
            carried,
            custId: dto.sbCustId ?? null,
            shipAddrId: dto.sbShipAddrId ?? null,
            lines,
            kept: stored?.stamped ? (0, bill_auto_charges_reader_1.keptOf)(stored) : null,
            retryGaps: true,
            posted,
        });
        return toAnswer(result);
    }
    async stampFor(companyId, branchId) {
        const calc = await this.calcTypesFor(companyId, branchId);
        return {
            sbFreightCalcType: calc.freight,
            sbLoadingCalcType: calc.loading,
            sbChargesStamped: true,
        };
    }
    readBefore(client, keys) {
        return (0, bill_auto_charges_reader_1.readStoredBill)(client, keys);
    }
    async checkAndKeep(tx, keys, before, sentShipAddrId, amend = false) {
        const written = await (0, bill_auto_charges_reader_1.readStoredBill)(tx, keys);
        if (!written?.stamped) {
            return null;
        }
        const now = sentShipAddrId === undefined ? written : { ...written, shipAddrId: sentShipAddrId };
        const kept = before?.stamped ? (0, bill_auto_charges_reader_1.keptOf)(before) : null;
        const { refusals, expected } = await this.judge(tx, now, kept, true, before?.charges ?? [], amend ? before : null);
        if (refusals.length > 0) {
            (0, sales_errors_1.throwSalesRefusals)('The bill’s freight / loading / unloading do not match', refusals);
        }
        return this.keep(tx, now, expected);
    }
    async postRefusals(tx, keys) {
        const now = await (0, bill_auto_charges_reader_1.readStoredBill)(tx, keys);
        if (!now?.stamped) {
            return [];
        }
        return (await this.judge(tx, now, (0, bill_auto_charges_reader_1.keptOf)(now), false, now.charges, null)).refusals;
    }
    async dryRun(tx, dto) {
        const stored = dto.sbId ? await (0, bill_auto_charges_reader_1.readStoredBill)(tx, { sbId: dto.sbId }) : null;
        if (stored && !stored.stamped) {
            return [];
        }
        const calc = stored
            ? await this.calcOfStored(stored)
            : await this.calcTypesFor(dto.sbCompanyId, dto.sbBranchId);
        const lines = dto.items
            ?.map((l, i) => sentLine(l, i, storedById(stored, l.sbiId)))
            .sort((x, y) => x.lineNo - y.lineNo) ?? null;
        const header = (sent, was) => sent === undefined ? (was ?? ZERO) : (0, bill_auto_charges_1.round2)(dec(sent));
        const headSrcType = dto.sbSrcDocType !== undefined ? dto.sbSrcDocType : stored?.srcDocType;
        const headSrcId = dto.sbSrcDocId !== undefined ? dto.sbSrcDocId : stored?.srcDocId;
        const from = lines ?? stored?.lines ?? [];
        const bill = {
            stamped: true,
            calc,
            on: {
                FREIGHT: dto.sbHasFreight ?? stored?.on.FREIGHT ?? false,
                LOADING: dto.sbHasLoad ?? stored?.on.LOADING ?? false,
                UNLOADING: dto.sbHasUnload ?? stored?.on.UNLOADING ?? false,
            },
            header: {
                FREIGHT: header(dto.sbFreightAmt, stored?.header.FREIGHT),
                LOADING: header(dto.sbLoadAmt, stored?.header.LOADING),
                UNLOADING: header(dto.sbUnloadAmt, stored?.header.UNLOADING),
            },
            orderIds: new Set([
                ...(0, bill_auto_charges_reader_1.orderIdsOf)(headSrcType, headSrcId, from),
                ...(await (0, bill_auto_charges_reader_1.readChallanOrderIds)(tx, headSrcType, headSrcId, from)),
            ]),
            lines: lines ?? stored?.lines ?? [],
            charges: dto.charges
                ? await this.sentCharges(tx, dto.charges, stored)
                : (stored?.charges ?? []),
        };
        const { refusals } = await this.judgeRule(tx, bill, {
            companyId: stored?.companyId ?? dto.sbCompanyId,
            branchId: stored?.branchId ?? dto.sbBranchId,
            custId: dto.sbCustId !== undefined ? (dto.sbCustId ?? null) : (stored?.custId ?? null),
            shipAddrId: shipAddrAfterSave(dto, stored),
            lines: lines ?? (stored?.lines ?? []).map(workLineOf),
            kept: stored ? (0, bill_auto_charges_reader_1.keptOf)(stored) : null,
            retryGaps: true,
            storedCharges: stored?.charges ?? [],
            posted: postedOf(stored),
        });
        return refusals;
    }
    async sentCharges(tx, charges, stored) {
        const was = new Map((stored?.charges ?? []).map((c) => [c.cdId, c]));
        const rows = charges.map((c) => {
            const prior = c.cdId ? was.get(c.cdId) : undefined;
            return { c, prior, chgId: c.cdChgId ?? prior?.chgId ?? null };
        });
        const roles = await (0, bill_auto_charges_reader_1.readChargeRoles)(tx, rows.map((r) => r.chgId).filter((id) => !!id));
        return rows
            .filter(({ c }) => c.cdIsActive !== false)
            .map(({ c, prior, chgId }) => {
            const or = (sent, before, none) => sent !== undefined ? sent : (before ?? none);
            return {
                role: chgId ? (0, bill_auto_charges_reader_1.roleOf)(roles.get(chgId), c.cdRole) : (0, bill_auto_charges_reader_1.roleOf)(null, c.cdRole),
                method: or(c.cdMethod, prior?.method, null),
                type: or(c.cdType, prior?.type, null),
                beforeTax: or(c.cdBeforeTax, prior?.beforeTax, false) === true,
                taxApl: or(c.cdTaxApl, prior?.taxApl, false) === true,
                taxCode: or(c.cdTaxCode, prior?.taxCode, null),
                amount: c.cdAmount === undefined ? (prior?.amount ?? ZERO) : dec(c.cdAmount),
                srcCdId: or(c.cdSrcCdId, prior?.srcCdId, null),
                carryBasis: or(c.cdCarryBasis, prior?.carryBasis, null),
            };
        });
    }
    async calcTypesFor(companyId, branchId) {
        const values = await this.salesContext.values(companyId, branchId, null, [
            exports.FREIGHT_CALC_KEY,
            exports.LOADING_CALC_KEY,
        ]);
        return {
            freight: (0, bill_auto_charges_1.calcTypeOf)(values[exports.FREIGHT_CALC_KEY]),
            loading: (0, bill_auto_charges_1.calcTypeOf)(values[exports.LOADING_CALC_KEY]),
        };
    }
    async calcOfStored(bill) {
        if (bill.freightCalcType && bill.loadingCalcType) {
            return {
                freight: (0, bill_auto_charges_1.calcTypeOf)(bill.freightCalcType),
                loading: (0, bill_auto_charges_1.calcTypeOf)(bill.loadingCalcType),
            };
        }
        const setting = await this.calcTypesFor(bill.companyId, bill.branchId);
        return {
            freight: bill.freightCalcType ? (0, bill_auto_charges_1.calcTypeOf)(bill.freightCalcType) : setting.freight,
            loading: bill.loadingCalcType ? (0, bill_auto_charges_1.calcTypeOf)(bill.loadingCalcType) : setting.loading,
        };
    }
    async canEditRate(client) {
        const user = await (0, bill_rate_discount_lock_1.readRateLockUser)(client, this.requestContext.getUserId());
        return user?.editRate === true;
    }
    judge(tx, bill, kept, retryGaps, storedCharges, posted) {
        return this.calcOfStored(bill).then((calc) => this.judgeRule(tx, {
            stamped: true,
            calc,
            on: bill.on,
            header: bill.header,
            orderIds: (0, bill_auto_charges_reader_1.sourceOrderIds)(bill),
            lines: bill.lines,
            charges: bill.charges,
        }, {
            companyId: bill.companyId,
            branchId: bill.branchId,
            custId: bill.custId,
            shipAddrId: bill.shipAddrId,
            lines: bill.lines.map(workLineOf),
            kept,
            retryGaps,
            storedCharges,
            posted,
        }));
    }
    async judgeRule(tx, bill, q) {
        const { storedCharges, posted, ...facts } = q;
        const { skip, carried } = (0, bill_auto_charges_rule_1.rolesNotWorked)(bill);
        const expected = await this.workOut(tx, {
            ...facts,
            posted,
            stamped: true,
            calc: bill.calc,
            on: bill.on,
            skip,
            carried,
        });
        const refusals = (0, bill_auto_charges_rule_1.autoChargeRefusals)({
            bill,
            expected,
            canEditRate: skip.size > 0 && (await this.canEditRate(tx)),
            storedCharges,
            postedCharges: posted?.charges ?? [],
            sources: await (0, bill_auto_charges_reader_1.readCarrySources)(tx, bill.charges.filter((c) => c.srcCdId && c.role).map((c) => c.srcCdId)),
        });
        return { refusals, expected };
    }
    async sourcesOfRequest(client, dto, stored) {
        const lines = dto.items.map((l) => ({ ...l }));
        await (0, source_lines_1.resolveSourceLines)(client, lines, source_lines_1.BILL_SOURCE_KEYS, ['SALES_ORDER', 'DELIVERY_CHALLAN']);
        return lines.map((l) => {
            const was = storedById(stored, l.sbiId ?? undefined);
            return {
                srcDocType: l.sbiSrcDocType !== undefined ? l.sbiSrcDocType : (was?.srcDocType ?? null),
                srcItemId: l.sbiSrcItemId !== undefined ? l.sbiSrcItemId : (was?.srcItemId ?? null),
            };
        });
    }
    async workOut(client, q) {
        const manual = q.calc.freight === 'manual' && q.calc.loading === 'manual';
        const facts = !q.stamped || manual
            ? NO_FACTS
            : await (0, bill_auto_charges_reader_1.readWorkOutFacts)(client, {
                companyId: q.companyId,
                branchId: q.branchId,
                custId: q.custId,
                shipAddrId: q.shipAddrId,
                lines: q.lines,
                needPrices: q.calc.freight === 'item_basis' || q.calc.loading === 'item_basis',
                onDate: (0, bill_delivery_read_1.istTodayYmd)(),
            });
        const rates = !q.stamped || manual
            ? new Map()
            : await (0, bill_auto_charges_reader_1.readOrderLineRates)(client, q.companyId, q.lines, q.posted?.lines);
        const lines = q.lines.map(({ srcDocType, srcItemId, ...line }) => ({
            ...line,
            order: rates.get((0, bill_auto_charges_reader_1.orderRateKey)({ srcDocType, srcItemId }) ?? '') ?? null,
        }));
        return (0, bill_auto_charges_1.workOutCharges)({
            companyId: q.companyId,
            branchId: q.branchId,
            stamped: q.stamped,
            calc: q.calc,
            on: q.on,
            skip: q.skip,
            carried: q.carried,
            postedZero: (0, bill_auto_charges_reader_1.postedZeroRoles)(q.posted),
            custId: q.custId,
            shipAddrId: q.shipAddrId,
            km: facts.km,
            lines,
            items: facts.items,
            units: facts.units,
            prices: facts.prices,
            bands: facts.bands,
            loadRows: facts.loadRows,
            kept: q.kept,
            retryGaps: q.retryGaps && !q.posted,
        });
    }
    async keep(tx, bill, result) {
        const { km, ratePerKg: rate } = result.keep;
        if (km !== bill.freightKm || !sameDec(rate, bill.freightRatePerKg)) {
            await tx.$executeRaw `
        UPDATE sales.sale_bill
           SET sb_freight_km = ${km}::int,
               sb_freight_rate_per_kg = ${rate === null ? null : rate.toFixed(4)}::numeric
         WHERE sb_id = ${bill.sbId}::uuid AND sb_acc_year = ${bill.accYear}::char(9)`;
        }
        const lines = bill.lines.map((l, i) => ({
            id: l.sbiId,
            was: l.kgPerUnit,
            kg: result.keep.kg ? (result.items[i]?.kgPerUnit ?? null) : null,
        }));
        const changed = lines.filter((l) => !sameDec(l.kg, l.was));
        if (changed.length > 0) {
            await tx.$executeRaw `
        UPDATE sales.sale_bill_item AS i
           SET sbi_kg_per_unit = v.kg::numeric
          FROM unnest(${changed.map((l) => l.id)}::uuid[],
                      ${changed.map((l) => l.kg?.toFixed(6) ?? null)}::text[]) AS v(id, kg)
         WHERE i.sbi_id = v.id AND i.sbi_acc_year = ${bill.accYear}::char(9)`;
        }
        return {
            sbFreightKm: km,
            sbFreightRatePerKg: rate,
            kgByLine: new Map(lines.map((l) => [l.id, l.kg])),
        };
    }
};
exports.BillAutoChargesService = BillAutoChargesService;
exports.BillAutoChargesService = BillAutoChargesService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService,
        sales_context_service_1.SalesContextService,
        request_context_service_1.RequestContextService])
], BillAutoChargesService);
const sameDec = (a, b) => (a === null || b === null ? a === b : a.eq(b));
function workLineOf(l) {
    return {
        key: l.sbiId,
        sbiId: l.sbiId,
        itemId: l.itemId,
        unitId: l.unitId,
        qty: l.qty,
        srcDocType: l.srcDocType,
        srcItemId: l.srcItemId,
    };
}
const storedById = (stored, sbiId) => sbiId ? stored?.lines.find((l) => l.sbiId === sbiId) : undefined;
function sentLine(l, index, was) {
    const qty3 = (sent, before) => sent === undefined ? (before ?? ZERO) : (0, bill_auto_charges_1.round3)(dec(sent));
    const amt2 = (sent, before) => sent === undefined ? (before ?? ZERO) : (0, bill_auto_charges_1.round2)(dec(sent));
    return {
        key: String(index + 1),
        sbiId: l.sbiId ?? null,
        itemId: l.sbiItemId,
        unitId: l.sbiItemUnitId,
        qty: qty3(l.sbiBillQty, was?.qty),
        lineNo: l.sbiLineNo ?? index + 1,
        hasFreight: l.sbiHasFreight ?? was?.hasFreight ?? false,
        freightQty: qty3(l.sbiFreightQty, was?.freightQty),
        freightAmt: amt2(l.sbiFreightAmt, was?.freightAmt),
        loadQty: qty3(l.sbiLoadQty, was?.loadQty),
        loadAmt: amt2(l.sbiLoadAmt, was?.loadAmt),
        unloadQty: qty3(l.sbiUnloadQty, was?.unloadQty),
        unloadAmt: amt2(l.sbiUnloadAmt, was?.unloadAmt),
        chrgBeforeTax: l.sbiChrgBeforeTax === undefined
            ? (was?.chrgBeforeTax ?? null)
            : l.sbiChrgBeforeTax === null
                ? null
                : dec(l.sbiChrgBeforeTax),
        srcDocType: l.sbiSrcDocType !== undefined ? l.sbiSrcDocType : (was?.srcDocType ?? null),
        srcDocId: l.sbiSrcDocId !== undefined ? l.sbiSrcDocId : (was?.srcDocId ?? null),
        srcItemId: l.sbiSrcItemId !== undefined ? l.sbiSrcItemId : (was?.srcItemId ?? null),
    };
}
function postedOf(stored) {
    return stored?.status === 'POSTED' ? stored : null;
}
function shipAddrAfterSave(dto, stored) {
    if (dto.sbShipAddrId !== undefined) {
        return dto.sbShipAddrId ?? null;
    }
    return transport_band_service_1.TransportBandService.hasContent((0, bill_transport_input_1.flatTransportOf)(dto))
        ? null
        : (stored?.shipAddrId ?? null);
}
const s = (v, places) => v.toFixed(places, client_1.Prisma.Decimal.ROUND_HALF_UP);
function toAnswer(r) {
    const role = (o) => ({
        calcType: o.calcType,
        on: o.on,
        carried: o.carried,
        bags: s(o.bags, 3),
        amount: s(o.amount, 2),
        orderAmount: s(o.orderAmount, 2),
    });
    return {
        chargesStamped: r.chargesStamped,
        freight: {
            calcType: r.freight.calcType,
            on: r.freight.on,
            carried: r.freight.carried,
            km: r.freight.km,
            kmFrom: r.freight.kmFrom,
            ratePerKg: r.freight.ratePerKg === null ? null : s(r.freight.ratePerKg, 4),
            rateKept: r.freight.rateKept,
            band: r.freight.band,
            kg: s(r.freight.kg, 3),
            amount: s(r.freight.amount, 2),
            orderAmount: s(r.freight.orderAmount, 2),
            note: r.freight.note,
        },
        loading: role(r.loading),
        unloading: role(r.unloading),
        items: r.items.map((l) => ({
            key: l.key,
            sbiId: l.sbiId,
            kept: l.kept,
            fromOrder: l.fromOrder,
            kgPerUnit: s(l.kgPerUnit, 6),
            hasFreight: l.hasFreight,
            freightQty: s(l.freightQty, 3),
            freightAmt: s(l.freightAmt, 2),
            loadQty: s(l.loadQty, 3),
            loadAmt: s(l.loadAmt, 2),
            unloadQty: s(l.unloadQty, 3),
            unloadAmt: s(l.unloadAmt, 2),
            notes: l.notes,
        })),
    };
}
function dropZeroCharges(charges) {
    return charges?.filter((c) => c.cdAmount === undefined || !dec(c.cdAmount).isZero());
}
//# sourceMappingURL=bill-auto-charges.service.js.map