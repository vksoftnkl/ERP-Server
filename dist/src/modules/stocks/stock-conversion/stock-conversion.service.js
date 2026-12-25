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
var StockConversionService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.StockConversionService = exports.SCV_DATE_FIELD = void 0;
exports.normalize = normalize;
exports.refuse = refuse;
const common_1 = require("@nestjs/common");
const business_day_1 = require("../../txn-date/business-day");
const txn_date_errors_1 = require("../../txn-date/txn-date.errors");
const txn_date_service_1 = require("../../txn-date/txn-date.service");
const client_1 = require("@prisma/client");
const voucher_posting_service_1 = require("../../../common/posting/voucher-posting.service");
const request_context_service_1 = require("../../../common/request-context/request-context.service");
const txn_status_log_helper_1 = require("../../../common/txn-status-log/txn-status-log.helper");
const module_shared_utils_1 = require("../../../common/utils/module-shared.utils");
const prisma_service_1 = require("../../../database/prisma/prisma.service");
const audit_log_service_1 = require("../../audit-log/audit-log.service");
const stock_cogs_mode_service_1 = require("../posting/stock-cogs-mode.service");
const stock_posting_service_1 = require("../posting/stock-posting.service");
const stock_voucher_source_1 = require("../posting/stock-voucher.source");
const stock_voucher_numbering_helper_1 = require("../stock-voucher/stock-voucher-numbering.helper");
const stock_conversion_constants_1 = require("./stock-conversion.constants");
const stock_conversion_gateway_1 = require("./stock-conversion.gateway");
const stock_conversion_present_1 = require("./stock-conversion.present");
const stock_conversion_prices_1 = require("./stock-conversion.prices");
const stock_conversion_rules_1 = require("./stock-conversion.rules");
const stock_conversion_store_1 = require("./stock-conversion.store");
const stock_conversion_worker_1 = require("./stock-conversion.worker");
const TX_OPTS = { timeout: 120_000, maxWait: 15_000 };
exports.SCV_DATE_FIELD = 'header.docDate';
let StockConversionService = StockConversionService_1 = class StockConversionService {
    prisma;
    requestContext;
    worker;
    gateway;
    store;
    stockPosting;
    voucherPosting;
    cogs;
    prices;
    audit;
    txnDate;
    logger = new common_1.Logger(StockConversionService_1.name);
    constructor(prisma, requestContext, worker, gateway, store, stockPosting, voucherPosting, cogs, prices, audit, txnDate) {
        this.prisma = prisma;
        this.requestContext = requestContext;
        this.worker = worker;
        this.gateway = gateway;
        this.store = store;
        this.stockPosting = stockPosting;
        this.voucherPosting = voucherPosting;
        this.cogs = cogs;
        this.prices = prices;
        this.audit = audit;
        this.txnDate = txnDate;
    }
    actor() {
        return this.requestContext.getUserId() ?? module_shared_utils_1.DEFAULT_ACTOR;
    }
    async validate(dto) {
        const doc = normalize(dto);
        const extra = [];
        let stored = null;
        if (doc.scvId) {
            stored = await this.store.header(this.prisma, doc.scvId, doc.accYear);
            const refusal = stored ? this.headerRefusal(stored, doc) : notFound(doc.scvId);
            if (refusal)
                extra.push(refusal);
            if (stored) {
                doc.slno = stored.slno;
                doc.deviceCode = stored.deviceCode;
            }
        }
        const dates = (await this.dateRefusals(this.prisma, {
            companyId: stored?.companyId ?? doc.companyId,
            branchId: stored?.branchId ?? doc.branchId,
            accYear: doc.accYear,
            docDate: doc.docDate,
            mode: 'NEW',
        })).map(dateProblem);
        const work = await this.build(this.prisma, doc);
        work.problems.unshift(...extra, ...dates);
        return (0, stock_conversion_present_1.presentWork)(work, stored && !extra.length ? this.store.storedHeader(stored) : null, { problems: true });
    }
    async save(dto, options = {}) {
        const phone = options.phone === true;
        const actor = this.actor();
        let doc = normalize(dto);
        const newId = dto.header.scvId ? null : (dto.header.newScvId ?? null);
        let notes = [];
        const made = newId ? await this.alreadyMade(newId, doc) : null;
        if (made)
            return made;
        const work = async (tx) => {
            const saved = await this.saveIn(tx, doc, actor, newId, phone);
            if (dto.header.post === true) {
                notes = await this.postIn(tx, saved.scvId, saved.accYear, actor, { confirmAboveLoss: dto.header.confirmAboveLoss === true, confirmBelowCost: dto.header.confirmBelowCost === true, confirmKgPerCount: dto.header.confirmKgPerCount === true }, saved.sent, phone);
            }
            return saved;
        };
        let id;
        try {
            id = await this.run(work);
        }
        catch (error) {
            const other = newId ? await this.alreadyMade(newId, doc) : null;
            if (other)
                return other;
            if (!newId || !(0, module_shared_utils_1.isUniqueConstraintError)(error))
                throw error;
            const drafted = await this.store.header(this.prisma, newId, doc.accYear);
            if (drafted?.status !== 'DRAFT')
                throw error;
            doc = { ...normalize(dto), scvId: newId };
            id = await this.run(work);
        }
        return { document: await this.read(id.scvId, id.accYear), notes };
    }
    async postedMake(scvId, companyId, branchId) {
        const accYear = await this.store.postedMakeYear(this.prisma, scvId, companyId, branchId);
        return accYear ? this.read(scvId, accYear) : null;
    }
    async changesDraft(newId, accYear) {
        return (await this.store.header(this.prisma, newId, accYear))?.status === 'DRAFT';
    }
    async alreadyMade(newId, doc) {
        const h = await this.store.header(this.prisma, newId, doc.accYear);
        if (!h)
            return null;
        if (h.status === 'POSTED' && sameScope(h, doc.companyId, doc.branchId) && h.mode === doc.mode) {
            return { document: await this.read(newId, doc.accYear), notes: [] };
        }
        doc.scvId = newId;
        return null;
    }
    async saveIn(tx, doc, actor, newId = null, phone = false) {
        let stored = null;
        if (doc.scvId) {
            stored = await this.store.header(tx, doc.scvId, doc.accYear, true);
            const refusal = stored ? this.headerRefusal(stored, doc) : notFound(doc.scvId);
            if (refusal)
                refuse([refusal], {});
            doc.slno = stored.slno;
            doc.deviceCode = stored.deviceCode;
            doc.deviceId = stored.deviceId;
        }
        else {
            doc.deviceCode = await (0, stock_voucher_numbering_helper_1.resolveDeviceCode)(tx, doc.deviceId);
        }
        await this.assertDate(tx, {
            companyId: stored?.companyId ?? doc.companyId,
            branchId: stored?.branchId ?? doc.branchId,
            accYear: doc.accYear,
            docDate: doc.docDate,
            mode: 'NEW',
            userId: actor,
            phone,
        });
        const before = stored ? await this.document(tx, stored.scvId, stored.accYear) : null;
        for (const input of doc.inputs) {
            if (input.count === undefined)
                input.count = before?.inputs.find((r) => r.inputItemId === input.inputItemId)?.count ?? null;
        }
        let refno = stored?.refno ?? null;
        if (!stored) {
            const n = await this.allocateNumber(tx, doc);
            doc.slno = n.slno;
            refno = n.refno;
        }
        const work = await this.build(tx, doc);
        refuse(work.problems.filter((p) => p.stage === 'SAVE'), {});
        const sent = (0, stock_conversion_worker_1.sentNumbers)((0, stock_conversion_worker_1.renumberLines)(work));
        if (doc.mode === 'MAKE') {
            for (const line of work.lines)
                line.batchNo = line.batchNo ?? defaultBatch(doc);
        }
        const now = new Date();
        const totals = this.store.totals(work);
        let scvId;
        if (stored) {
            scvId = stored.scvId;
            await tx.stockConversion.update({
                where: { scvId_scvAccYear: { scvId, scvAccYear: doc.accYear } },
                data: {
                    scvDocDate: new Date(`${doc.docDate}T00:00:00Z`),
                    scvToGodownId: doc.toGodownId,
                    scvFromGodownId: doc.fromGodownId,
                    scvPackedByEmpId: doc.packedByEmpId,
                    scvRemarks: doc.remarks,
                    ...totals,
                    scvVersionNo: { increment: 1 },
                    scvModifiedOn: now,
                    scvModifiedBy: actor,
                },
            });
        }
        else {
            const created = await tx.stockConversion.create({
                data: {
                    ...(newId ? { scvId: newId } : {}),
                    scvAccYear: doc.accYear,
                    scvCompanyId: doc.companyId,
                    scvBranchId: doc.branchId,
                    scvDeviceId: doc.deviceId,
                    scvSessionId: null,
                    scvMode: doc.mode,
                    scvSlno: doc.slno,
                    scvRefno: refno,
                    scvDocDate: new Date(`${doc.docDate}T00:00:00Z`),
                    scvDocDatetime: now,
                    scvToGodownId: doc.toGodownId,
                    scvFromGodownId: doc.fromGodownId,
                    scvPackedByEmpId: doc.packedByEmpId,
                    scvRemarks: doc.remarks,
                    scvStatus: 'DRAFT',
                    ...totals,
                    scvCreatedOn: now,
                    scvCreatedBy: actor,
                },
                select: { scvId: true },
            });
            scvId = created.scvId;
        }
        await this.store.writeChildren(tx, work, { scvId, accYear: doc.accYear, companyId: doc.companyId, branchId: doc.branchId }, actor);
        if (!stored) {
            await this.step(tx, { doc, scvId, refno: refno, event: txn_status_log_helper_1.TxnStatusEvent.CREATED, from: null, to: 'DRAFT', actor });
        }
        await this.revision(tx, { scvId, accYear: doc.accYear, refno: refno, before, actor, branchId: doc.branchId, deviceId: doc.deviceId, notes: stored ? 'Saved' : 'Created' });
        return { scvId, accYear: doc.accYear, sent };
    }
    async allocateNumber(tx, doc) {
        const key = [doc.companyId, doc.branchId, doc.accYear, doc.deviceId].join('|');
        await tx.$queryRaw `SELECT count(pg_advisory_xact_lock(hashtext('stock_conversion_no'), hashtext(${key})))::int AS locked`;
        const [r] = await tx.$queryRaw `
      SELECT COALESCE(MAX(scv_slno), 0) + 1 AS n FROM stock.stock_conversion
       WHERE scv_company_id = ${doc.companyId}::uuid AND scv_branch_id = ${doc.branchId}::uuid
         AND scv_acc_year = ${doc.accYear}::bpchar AND scv_device_id = ${doc.deviceId}::uuid`;
        const slno = BigInt(r.n);
        return { slno, refno: [stock_conversion_constants_1.SCV_REFNO_PREFIX, doc.accYear, doc.deviceCode, slno.toString().padStart(5, '0')].join('/') };
    }
    async get(q) {
        const h = await this.store.header(this.prisma, q.scvId, q.accYear);
        if (!h || !sameScope(h, q.companyId, q.branchId)) {
            refuse([notFound(q.scvId)], {});
        }
        return this.document(this.prisma, q.scvId, q.accYear);
    }
    async read(scvId, accYear) {
        return this.document(this.prisma, scvId, accYear);
    }
    async document(client, scvId, accYear) {
        const h = (await this.store.header(client, scvId, accYear));
        const c = await this.store.children(client, scvId, accYear);
        if (h.status === 'DRAFT') {
            const work = await this.build(client, this.store.toNormal(h, c));
            return (0, stock_conversion_present_1.presentWork)(work, this.store.storedHeader(h));
        }
        return (0, stock_conversion_present_1.presentWork)(await this.store.postedWork(client, h, c), this.store.storedHeader(h));
    }
    async post(dto) {
        const actor = this.actor();
        let notes = [];
        await this.run(async (tx) => {
            const h = await this.store.header(tx, dto.scvId, dto.accYear, true);
            if (!h || !sameScope(h, dto.companyId, dto.branchId))
                refuse([notFound(dto.scvId)], {});
            notes = await this.postIn(tx, dto.scvId, dto.accYear, actor, {
                confirmAboveLoss: dto.confirmAboveLoss === true,
                confirmBelowCost: dto.confirmBelowCost === true,
                confirmKgPerCount: dto.confirmKgPerCount === true,
            });
            return { scvId: dto.scvId, accYear: dto.accYear };
        });
        return { document: await this.read(dto.scvId, dto.accYear), notes };
    }
    async postIn(tx, scvId, accYear, actor, confirm, sent, phone = false) {
        const named = (problems) => (sent ? (0, stock_conversion_worker_1.renameProblems)(problems, sent) : problems);
        const h = (await this.store.header(tx, scvId, accYear, true));
        if (h.status !== 'DRAFT')
            refuse([notDraft(h)], {});
        await this.assertDate(tx, { companyId: h.companyId, branchId: h.branchId, accYear: h.accYear, docDate: h.docDate, mode: 'NEW', userId: actor, phone });
        const before = await this.document(tx, scvId, accYear);
        const c = await this.store.children(tx, scvId, accYear);
        const doc = this.store.toNormal(h, c, confirm);
        const postedOn = new Date();
        const work = await this.build(tx, doc);
        refuse(named(work.problems), { ...confirm, at: 'POST' });
        const label = { srcModule: stock_conversion_constants_1.SCV_SRC_MODULE, srcDocType: stock_conversion_constants_1.SCV_DOC_TYPE, srcRefno: h.refno };
        const make = h.mode === 'MAKE';
        const outRows = make
            ? work.lines.flatMap((l) => l.uses.flatMap((u) => {
                const input = work.inputs.find((r) => r.inputItemId === u.inputItemId);
                const splits = u.splits.length ? u.splits : [{ lotId: '', batchNo: null, expiryDate: null, qty: u.used, rateWot: stock_conversion_rules_1.ZERO }];
                return splits.map((s, j) => ({
                    lineNo: u.index + 1,
                    splitNo: j + 1,
                    itemId: u.inputItemId,
                    uomId: input.fact?.baseUomId,
                    godownId: input.godownId,
                    lotId: s.lotId || null,
                    bucket: 'SALEABLE',
                    qty: s.qty,
                    costRate: stock_conversion_rules_1.ZERO,
                    batchNo: s.batchNo,
                    expiryDate: s.expiryDate,
                }));
            }))
            : work.lines.map((l, k) => ({
                lineNo: k + 1,
                splitNo: 1,
                itemId: l.itemId,
                uomId: l.fact?.baseUomId,
                godownId: doc.fromGodownId,
                lotId: l.lotId,
                bucket: 'SALEABLE',
                qty: l.qty,
                costRate: stock_conversion_rules_1.ZERO,
                batchNo: l.lot?.batchNo ?? null,
                expiryDate: l.lot?.expiryDate ?? null,
                mrp: l.lot?.mrp ?? null,
                salePrice: l.lot?.salePrice ?? null,
            }));
        const outSvhId = await this.shadow(tx, stock_conversion_constants_1.REPACK_OUT_RULES, h, 'OUT', outRows, actor, postedOn, label);
        const out = await this.gateway.ledgerSplits(tx, outSvhId, accYear);
        if (make)
            this.worker.recostMake(work, out);
        else
            this.worker.recostBreak(work, out);
        refuse(named(work.problems), { ...confirm, at: 'POST' });
        const batchOf = (lineNo) => work.lines.find((l) => l.lineNo === lineNo)?.batchNo ?? defaultBatch(doc);
        const inRows = make
            ? work.lines.map((l, k) => ({
                lineNo: k + 1,
                splitNo: 1,
                itemId: l.itemId,
                uomId: l.fact?.baseUomId,
                godownId: doc.toGodownId,
                lotId: null,
                bucket: 'SALEABLE',
                qty: l.qty,
                costRate: l.costRate,
                batchNo: batchOf(l.lineNo),
                mfgDate: doc.docDate,
                expiryDate: l.expiry,
                mrp: l.newMrp ?? l.mrp,
            }))
            : work.backs.map((b, k) => ({
                lineNo: k + 1,
                splitNo: 1,
                itemId: b.inputItemId,
                uomId: b.fact?.baseUomId,
                godownId: b.godownId,
                lotId: b.lotId,
                bucket: b.bucket,
                qty: b.back,
                costRate: b.rateWot,
                batchNo: b.lot?.batchNo ?? null,
                mfgDate: b.lot?.mfgDate ?? null,
                expiryDate: b.lot?.expiryDate ?? null,
                mrp: b.lot?.mrp ?? null,
                salePrice: b.lot?.salePrice ?? null,
                serialNo: b.lot?.serialNo ?? null,
                supplierId: b.lot?.supplierId ?? null,
            }));
        const firstScrap = inRows.length;
        work.scrap.forEach((s, k) => inRows.push({
            lineNo: firstScrap + k + 1,
            splitNo: 1,
            itemId: s.itemId,
            uomId: s.fact?.baseUomId,
            godownId: s.godownId,
            lotId: null,
            bucket: 'SALEABLE',
            qty: s.qty,
            costRate: s.rate,
        }));
        const live = inRows.filter((r) => r.qty.greaterThan(0));
        const inSvhId = live.length ? await this.shadow(tx, stock_conversion_constants_1.REPACK_IN_RULES, h, 'IN', live, actor, postedOn, label) : null;
        const inLots = inSvhId ? await this.gateway.voucherLineLots(tx, inSvhId, accYear) : new Map();
        const inLedger = inSvhId ? await this.gateway.ledgerSplits(tx, inSvhId, accYear) : [];
        const outTotal = (0, stock_conversion_rules_1.sum)(out.map((r) => r.valueWot));
        const inTotal = (0, stock_conversion_rules_1.sum)(inLedger.map((r) => r.valueWot));
        const expected = work.packingValue.minus(work.writtenOff);
        if (!inTotal.minus(outTotal).equals(expected)) {
            throw new Error(`Stock conversion ${h.refno}: REPACK_IN ${inTotal.toFixed(2)} − REPACK_OUT ${outTotal.toFixed(2)} = ${inTotal.minus(outTotal).toFixed(2)}, ` +
                `not packing ${work.packingValue.toFixed(2)} − written off ${work.writtenOff.toFixed(2)}`);
        }
        if (make) {
            work.lines.forEach((l, k) => {
                const v = (0, stock_conversion_rules_1.sum)(inLedger.filter((r) => r.lineNo === k + 1).map((r) => r.valueWot));
                if (!v.equals(l.value))
                    throw new Error(`Stock conversion ${h.refno} line ${l.lineNo}: ledger ${v.toFixed(2)} ≠ value ${l.value.toFixed(2)}`);
            });
        }
        const q4 = make
            ? await this.prices.apply(tx, work, {
                refno: h.refno,
                actor,
                today: await (0, business_day_1.businessTodayFor)(tx, { companyId: h.companyId, branchId: h.branchId }),
            })
            : { oldPrices: new Map(), notes: [] };
        const oldPrices = q4.oldPrices;
        const voucherId = await this.accountsVoucher(tx, h, work, actor);
        const scrapLots = new Map();
        work.scrap.forEach((s, k) => scrapLots.set(s.lineNo, inLots.get(firstScrap + k + 1) ?? null));
        const lineLots = new Map();
        if (make)
            work.lines.forEach((l, k) => lineLots.set(l.lineNo, inLots.get(k + 1) ?? null));
        if (make)
            work.lines.forEach((l) => (l.batchNo = batchOf(l.lineNo)));
        await this.store.writeChildren(tx, work, { scvId, accYear, companyId: h.companyId, branchId: h.branchId }, actor, {
            lineLots,
            scrapLots,
            oldPrices,
            batchOf,
        });
        await tx.stockConversion.update({
            where: { scvId_scvAccYear: { scvId, scvAccYear: accYear } },
            data: {
                ...this.store.totals(work),
                scvStatus: 'POSTED',
                scvOutSvhId: outSvhId,
                scvInSvhId: inSvhId,
                scvAccVoucherId: voucherId,
                scvPostedOn: postedOn,
                scvPostedBy: actor,
                scvVersionNo: { increment: 1 },
                scvModifiedOn: postedOn,
                scvModifiedBy: actor,
            },
        });
        await this.step(tx, { doc, scvId, refno: h.refno, event: txn_status_log_helper_1.TxnStatusEvent.POSTED, from: 'DRAFT', to: 'POSTED', actor });
        await this.revision(tx, { scvId, accYear, refno: h.refno, before, actor, branchId: h.branchId, deviceId: h.deviceId, notes: work.breakScaled ? 'Posted (back values scaled down to the value broken)' : 'Posted' });
        this.logger.log(`${h.refno} posted: OUT ${outTotal.toFixed(2)}, IN ${inTotal.toFixed(2)}, packing ${work.packingValue.toFixed(2)}, written off ${work.writtenOff.toFixed(2)}`);
        return q4.notes;
    }
    async accountsVoucher(tx, h, work, actor) {
        const make = h.mode === 'MAKE';
        const legs = (0, stock_conversion_rules_1.conversionLegs)(work.packingValue, work.writtenOff);
        if (!legs.length || (await this.cogs.cogsMode(h.companyId, h.branchId)) !== 'PERPETUAL') {
            return null;
        }
        const typeId = await this.gateway.voucherTypeId(tx, stock_conversion_constants_1.SCV_VOUCHER_TYPE_CODE);
        if (!typeId)
            throw new Error(`Voucher type ${stock_conversion_constants_1.SCV_VOUCHER_TYPE_CODE} is missing (migration 20261130100000).`);
        const amount = (0, stock_conversion_rules_1.sum)(legs.filter((l) => l.drCr === 'DR').map((l) => l.amount));
        const what = make
            ? `Stock Conversion ${h.refno}: packing ${work.packingValue.toFixed(2)}${work.writtenOff.greaterThan(0) ? `, written off ${work.writtenOff.toFixed(2)}` : ''}`
            : `Stock Conversion ${h.refno} (Break): written off ${work.writtenOff.toFixed(2)}`;
        const posted = await this.voucherPosting.postLegs(tx, {
            header: {
                companyId: h.companyId,
                branchId: h.branchId,
                accYear: h.accYear,
                voucherTypeId: typeId,
                voucherDate: h.docDate,
                srcModule: stock_conversion_constants_1.SCV_SRC_MODULE,
                srcDocType: stock_conversion_constants_1.SCV_DOC_TYPE,
                srcDocId: h.scvId,
                docLabel: 'Stock Conversion',
                docRefno: h.refno,
                docDate: h.docDate,
                docAmount: amount.toNumber(),
                partyId: null,
                userId: actor,
                deviceId: h.deviceId,
                remarks: what,
                presetRefno: h.refno.length <= 50 ? h.refno : undefined,
                createdBy: actor === module_shared_utils_1.DEFAULT_ACTOR ? 'SYSTEM' : actor,
            },
            legs: legs.map((l) => ({ role: l.role, roleTag: l.role, drCr: l.drCr, amount: l.amount.toNumber(), remarks: what, field: 'header' })),
        });
        return posted.voucherId;
    }
    async shadow(tx, rules, h, side, rows, actor, postedOn, label) {
        const slno = await (0, stock_voucher_numbering_helper_1.nextStockVoucherSlno)(tx, { companyId: h.companyId, branchId: h.branchId, accYear: h.accYear, voucherType: rules.voucherType, deviceId: h.deviceId });
        const total = (0, stock_conversion_rules_1.sum)(rows.map((r) => r.qty));
        const lines = new Set(rows.map((r) => r.lineNo)).size;
        const inward = rules.isInward;
        const [hdr] = await tx.$queryRaw `
      INSERT INTO stock.stock_voucher (
        svh_company_id, svh_branch_id, svh_acc_year, svh_device_id, svh_session_id,
        svh_voucher_type, svh_slno, svh_refno, svh_doc_date, svh_doc_datetime,
        svh_from_godown_id, svh_to_godown_id,
        svh_link_src_module, svh_link_src_doc_type, svh_link_src_doc_id, svh_link_src_acc_year,
        svh_line_count, svh_total_qty, svh_status, svh_rate_source, svh_remarks, svh_created_on, svh_created_by)
      VALUES (${h.companyId}::uuid, ${h.branchId}::uuid, ${h.accYear}::bpchar, ${h.deviceId}::uuid, ${h.sessionId}::uuid,
        ${rules.voucherType}, ${slno}::bigint, ${`SCV-${side}/${h.refno}`}, ${h.docDate}::date, ${postedOn},
        ${inward ? null : rows[0].godownId}::uuid, ${inward ? (h.mode === 'MAKE' ? h.toGodownId : rows[0].godownId) : null}::uuid,
        ${stock_conversion_constants_1.SCV_SRC_MODULE}, ${stock_conversion_constants_1.SCV_DOC_TYPE}, ${h.scvId}::uuid, ${h.accYear}::bpchar,
        ${lines}::int, ${total}::numeric, 'DRAFT', ${inward ? 'MANUAL' : 'AVG_COST'}, ${`Stock Conversion ${h.refno}`}, ${postedOn}, ${actor})
      RETURNING svh_id`;
        const values = rows.map((r) => client_1.Prisma.sql `(
        ${hdr.svh_id}::uuid, ${h.companyId}::uuid, ${h.branchId}::uuid, ${h.accYear}::bpchar, ${r.lineNo}::int, ${r.splitNo}::int,
        ${r.itemId}::uuid, ${r.uomId}::uuid, ${r.uomId}::uuid, 1::numeric,
        ${r.godownId}::uuid, ${r.lotId}::uuid, ${r.bucket}, ${r.batchNo ?? null}, ${r.mfgDate ?? null}::date, ${r.expiryDate ?? null}::date,
        ${r.mrp ?? null}::numeric, ${r.salePrice ?? null}::numeric, ${r.serialNo ?? null}, ${r.supplierId ?? null}::uuid,
        ${r.qty}::numeric, ${r.qty}::numeric, 0::numeric, 0::numeric,
        ${r.costRate}::numeric, ${r.costRate}::numeric, ${r.costRate}::numeric, 0::numeric, ${postedOn}, ${actor})`);
        await tx.$executeRaw `
      INSERT INTO stock.stock_voucher_item (
        svi_voucher_id, svi_company_id, svi_branch_id, svi_acc_year, svi_line_no, svi_split_no,
        svi_item_id, svi_uom_id, svi_base_uom_id, svi_to_base_factor,
        svi_godown_id, svi_lot_id, svi_bucket, svi_batch_no, svi_mfg_date, svi_expiry_date,
        svi_mrp, svi_sale_price, svi_serial_no, svi_supplier_id,
        svi_qty, svi_base_qty, svi_free_qty, svi_free_base_qty,
        svi_cost_rate, svi_cost_rate_wot, svi_landed_rate, svi_tax_perc, svi_created_on, svi_created_by) VALUES ${client_1.Prisma.join(values)}`;
        await this.stockPosting.post(tx, new stock_voucher_source_1.StockVoucherSource({ svhId: hdr.svh_id, accYear: h.accYear, companyId: h.companyId, branchId: h.branchId, rules }), { actor, postedOn, ledgerSource: label });
        return hdr.svh_id;
    }
    async cancel(dto) {
        const actor = this.actor();
        const reason = (dto.reason ?? '').trim();
        if (!reason) {
            refuse([{ code: stock_conversion_constants_1.ScvErrorCode.CANCEL_REASON_REQUIRED, field: 'reason', line: null, message: 'Say why this entry is cancelled.', status: 422, stage: 'SAVE' }], {});
        }
        let notes = [];
        await this.run(async (tx) => {
            const h = await this.store.header(tx, dto.scvId, dto.accYear, true);
            if (!h || !sameScope(h, dto.companyId, dto.branchId))
                refuse([notFound(dto.scvId)], {});
            if (h.status === 'CANCELLED')
                refuse([notDraft(h)], {});
            if (h.status === 'POSTED') {
                await this.assertDate(tx, {
                    companyId: h.companyId,
                    branchId: h.branchId,
                    accYear: h.accYear,
                    docDate: h.docDate,
                    mode: 'CANCEL',
                    userId: actor,
                });
            }
            const before = await this.document(tx, h.scvId, h.accYear);
            const now = new Date();
            if (h.status === 'POSTED') {
                notes = await this.reverse(tx, h, reason, actor, now);
            }
            await tx.stockConversion.update({
                where: { scvId_scvAccYear: { scvId: h.scvId, scvAccYear: h.accYear } },
                data: {
                    scvStatus: 'CANCELLED',
                    scvCancelledOn: now,
                    scvCancelledBy: actor,
                    scvCancelReason: reason.slice(0, 250),
                    scvVersionNo: { increment: 1 },
                    scvModifiedOn: now,
                    scvModifiedBy: actor,
                },
            });
            await this.step(tx, {
                doc: { companyId: h.companyId, branchId: h.branchId, accYear: h.accYear, deviceId: h.deviceId },
                scvId: h.scvId,
                refno: h.refno,
                event: txn_status_log_helper_1.TxnStatusEvent.CANCELLED,
                from: h.status,
                to: 'CANCELLED',
                actor,
                remarks: reason,
            });
            await this.revision(tx, { scvId: h.scvId, accYear: h.accYear, refno: h.refno, before, actor, branchId: h.branchId, deviceId: h.deviceId, notes: `Cancelled — ${reason}` });
            return { scvId: h.scvId, accYear: h.accYear };
        });
        return { document: await this.read(dto.scvId, dto.accYear), notes };
    }
    async reverse(tx, h, reason, actor, now) {
        const c = await this.store.children(tx, h.scvId, h.accYear);
        const make = h.mode === 'MAKE';
        const brought = [
            ...(make
                ? c.items.map((i) => ({ itemId: i.scviItemId, lotId: i.scviLotId, godownId: i.scviGodownId, bucket: 'SALEABLE', qty: (0, stock_conversion_rules_1.D)(i.scviQty), batch: i.scviBatchNo }))
                : c.inputs.map((r) => ({ itemId: r.scvnInputItemId, lotId: r.scvnLotId, godownId: r.scvnGodownId, bucket: r.scvnBucket, qty: (0, stock_conversion_rules_1.D)(r.scvnActualQty), batch: null }))),
            ...c.scrap.map((s) => ({ itemId: s.scvsItemId, lotId: s.scvsLotId, godownId: s.scvsGodownId, bucket: 'SALEABLE', qty: (0, stock_conversion_rules_1.D)(s.scvsQty), batch: null })),
        ];
        const need = new Map();
        for (const b of brought) {
            if (!b.lotId || !b.qty.greaterThan(0))
                continue;
            const k = `${b.itemId}|${b.lotId}|${b.godownId}|${b.bucket}`;
            const e = need.get(k) ?? { row: b, qty: stock_conversion_rules_1.ZERO };
            e.qty = e.qty.plus(b.qty);
            need.set(k, e);
        }
        const facts = await this.gateway.items(tx, brought.map((b) => b.itemId));
        const lots = await this.gateway.lots(tx, brought.map((b) => b.lotId).filter((x) => !!x));
        const names = await this.gateway.names(tx, { godowns: brought.map((b) => b.godownId) });
        const problems = [];
        for (const { row, qty } of need.values()) {
            const have = await this.gateway.lotOnHand(tx, { companyId: h.companyId, branchId: h.branchId, godownId: row.godownId, itemId: row.itemId, lotId: row.lotId, bucket: row.bucket });
            if (have.lessThan(qty)) {
                const item = facts.get(row.itemId)?.itemName ?? row.itemId;
                const batch = row.batch ?? lots.get(row.lotId)?.batchNo ?? '';
                const godown = names.godown.get(row.godownId)?.name ?? row.godownId;
                const gone = qty.minus(have.greaterThan(0) ? have : stock_conversion_rules_1.ZERO);
                problems.push({
                    code: stock_conversion_constants_1.ScvErrorCode.CANCEL_OUTPUT_USED,
                    field: 'scvId',
                    line: null,
                    message: `${gone.toFixed()} of ${item} ${batch} has left ${godown} since ${h.refno}.`,
                    params: { qty: gone.toFixed(), item, batch, godown },
                    status: 409,
                    stage: 'POST',
                });
            }
        }
        refuse(problems, {});
        const label = { srcModule: stock_conversion_constants_1.SCV_SRC_MODULE, srcDocType: stock_conversion_constants_1.SCV_DOC_TYPE, srcRefno: h.refno };
        if (h.inSvhId) {
            await this.stockPosting.cancel(tx, new stock_voucher_source_1.StockVoucherSource({ svhId: h.inSvhId, accYear: h.accYear, companyId: h.companyId, branchId: h.branchId, rules: stock_conversion_constants_1.REPACK_IN_RULES }), { actor, reason, cancelledOn: now, ledgerSource: label, refuseNegative: true });
        }
        if (h.outSvhId) {
            await this.stockPosting.cancel(tx, new stock_voucher_source_1.StockVoucherSource({ svhId: h.outSvhId, accYear: h.accYear, companyId: h.companyId, branchId: h.branchId, rules: stock_conversion_constants_1.REPACK_OUT_RULES }), { actor, reason, cancelledOn: now, ledgerSource: label });
        }
        if (h.accVoucherId) {
            await this.voucherPosting.reverseLegs(tx, h.accVoucherId, h.accYear, reason, actor === module_shared_utils_1.DEFAULT_ACTOR ? 'SYSTEM' : actor);
        }
        return make
            ? this.prices.undo(tx, c.items.map((i) => ({ lineNo: i.scviLineNo, oldPrices: i.scviOldPrices })), { refno: h.refno, actor })
            : [];
    }
    async dateRefusals(client, c) {
        const docDate = c.docDate.slice(0, 10);
        const all = await this.txnDate.checkDocDate(client, {
            companyId: c.companyId,
            branchId: c.branchId,
            accYear: c.accYear.trim(),
            docDate,
            field: exports.SCV_DATE_FIELD,
            userId: c.userId ?? this.actor(),
            ...(c.phone ? { kind: 'MOBILE', noTill: true } : { kind: 'OTHER' }),
            mode: c.mode,
            storedDate: c.mode === 'CANCEL' ? docDate : null,
        });
        return all.filter((r) => !r.warning);
    }
    async assertDate(tx, c) {
        const refusals = await this.dateRefusals(tx, c);
        if (refusals.length)
            (0, txn_date_errors_1.throwTxnDate)(refusals);
    }
    build(client, doc) {
        return doc.mode === 'MAKE' ? this.worker.buildMake(client, doc) : this.worker.buildBreak(client, doc);
    }
    async run(fn) {
        try {
            return await this.prisma.$transaction(fn, TX_OPTS);
        }
        catch (error) {
            if ((0, module_shared_utils_1.isUniqueConstraintError)(error)) {
                const clash = await this.numberClash(error);
                if (clash) {
                    (0, module_shared_utils_1.throwConflict)('Number taken', [
                        { field: 'header.scvId', code: stock_conversion_constants_1.ScvErrorCode.NUMBER_TAKEN, message: `Another entry took this number at the same moment (${clash}). Save again.` },
                    ]);
                }
            }
            throw error;
        }
    }
    async numberClash(error) {
        const target = error.meta?.target;
        if (Array.isArray(target) && target.some((c) => /^(scv_?slno|scv_?refno)$/i.test(String(c)))) {
            return target.join(',');
        }
        const index = await this.resolveDuplicateIndex(error);
        return /^ux_scv_(slno|refno)$/.test(index) ? index : null;
    }
    async resolveDuplicateIndex(error) {
        const meta = error.meta ?? {};
        const raw = Array.isArray(meta.target) ? meta.target.join(',') : typeof meta.target === 'string' ? meta.target : '';
        const fromMessage = typeof meta.message === 'string' ? (/constraint "([^"]+)"/.exec(meta.message)?.[1] ?? '') : '';
        const reported = raw || fromMessage;
        if (!reported)
            return '';
        try {
            const rows = await this.prisma.$queryRaw `
        SELECT parent.relname AS "parentIndex"
          FROM pg_class child
          JOIN pg_inherits inh ON inh.inhrelid = child.oid
          JOIN pg_class parent ON parent.oid = inh.inhparent
         WHERE child.relname = ${reported}`;
            return rows[0]?.parentIndex ?? reported;
        }
        catch {
            return reported;
        }
    }
    headerRefusal(h, doc) {
        if (!sameScope(h, doc.companyId, doc.branchId))
            return notFound(h.scvId);
        if (h.status !== 'DRAFT')
            return notDraft(h);
        if (h.mode !== doc.mode) {
            return { code: stock_conversion_constants_1.ScvErrorCode.MODE_LOCKED, field: 'header.mode', line: null, message: `This entry was saved as ${h.mode}.`, params: { mode: h.mode === 'MAKE' ? 'Make' : 'Break' }, status: 422, stage: 'SAVE' };
        }
        return null;
    }
    async step(tx, a) {
        await (0, txn_status_log_helper_1.appendTxnStatusLog)(tx, {
            companyId: a.doc.companyId,
            branchId: a.doc.branchId,
            accYear: a.doc.accYear,
            srcModule: txn_status_log_helper_1.TxnStatusSrcModule.INVENTORY,
            srcDocType: stock_conversion_constants_1.SCV_STATUS_DOC_TYPE,
            srcDocId: a.scvId,
            srcDocRefno: a.refno,
            event: a.event,
            fromStatus: a.from,
            toStatus: a.to,
            changedBy: a.actor,
            deviceId: a.doc.deviceId,
            remarks: a.remarks ?? null,
        });
    }
    async revision(tx, a) {
        const after = await this.document(tx, a.scvId, a.accYear);
        await this.audit.logDocumentRevision({
            screenName: stock_conversion_constants_1.SCV_AUDIT.screenName,
            tableName: stock_conversion_constants_1.SCV_AUDIT.tableName,
            docId: a.scvId,
            displayName: a.refno,
            before: a.before,
            after: after,
            userId: a.actor,
            branchId: a.branchId,
            deviceId: a.deviceId,
            notes: a.notes,
        }, tx);
    }
};
exports.StockConversionService = StockConversionService;
exports.StockConversionService = StockConversionService = StockConversionService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService,
        request_context_service_1.RequestContextService,
        stock_conversion_worker_1.StockConversionWorker,
        stock_conversion_gateway_1.StockConversionGateway,
        stock_conversion_store_1.StockConversionStore,
        stock_posting_service_1.StockPostingService,
        voucher_posting_service_1.VoucherPostingService,
        stock_cogs_mode_service_1.StockCogsModeService,
        stock_conversion_prices_1.StockConversionPrices,
        audit_log_service_1.AuditLogService,
        txn_date_service_1.TxnDateService])
], StockConversionService);
function normalize(dto) {
    const h = dto.header;
    const pos = (v) => (v !== null && v !== undefined && v > 0 ? (0, stock_conversion_rules_1.D)(String(v)) : null);
    const dec = (v) => (v !== null && v !== undefined ? (0, stock_conversion_rules_1.D)(String(v)) : null);
    return {
        scvId: h.scvId ?? null,
        accYear: h.accYear.trim(),
        companyId: h.companyId,
        branchId: h.branchId,
        deviceId: h.deviceId,
        mode: h.mode,
        docDate: h.docDate,
        toGodownId: h.toGodownId,
        fromGodownId: h.fromGodownId ?? null,
        packedByEmpId: h.packedByEmpId ?? null,
        remarks: h.remarks?.trim() || null,
        confirmAboveLoss: h.confirmAboveLoss === true,
        confirmBelowCost: h.confirmBelowCost === true,
        confirmKgPerCount: h.confirmKgPerCount === true,
        items: (dto.items ?? []).map((i, k) => ({
            lineNo: k + 1,
            lineId: null,
            itemId: i.itemId,
            qty: (0, stock_conversion_rules_1.D)(String(i.qty)),
            batchNo: i.batchNo?.trim() || null,
            expiryDate: i.expiryDate || null,
            packingRate: dec(i.packingRate),
            newMrp: pos(i.newMrp),
            newPrice: pos(i.newPrice),
            stickers: i.stickers ?? null,
            choices: (i.choices ?? []).map((c) => ({ recipeLineNo: c.recipeLineNo, inputItemId: c.inputItemId })),
            lotId: i.lotId ?? null,
        })),
        inputs: (dto.inputs ?? []).map((r) => ({ inputItemId: r.inputItemId, fromGodownId: r.fromGodownId ?? null, actualUsed: dec(r.actualUsed), count: r.count })),
        scrap: (dto.scrap ?? []).map((s, k) => ({
            lineNo: k + 1,
            itemId: s.itemId,
            fromInputItemId: s.fromInputItemId ?? null,
            qty: (0, stock_conversion_rules_1.D)(String(s.qty)),
            rate: dec(s.rate),
            intoGodownId: s.intoGodownId ?? null,
            suggested: s.suggested === true,
        })),
        back: (dto.back ?? []).map((b) => ({ inputItemId: b.inputItemId, lotId: b.lotId, back: (0, stock_conversion_rules_1.D)(String(b.back)) })),
        frozen: null,
        slno: null,
        deviceCode: null,
    };
}
function defaultBatch(doc) {
    return doc.slno !== null && doc.deviceCode ? `${doc.deviceCode}-${doc.slno.toString().padStart(5, '0')}` : null;
}
function sameScope(h, companyId, branchId) {
    return h.companyId.toLowerCase() === companyId.toLowerCase() && h.branchId.toLowerCase() === branchId.toLowerCase();
}
function dateProblem(r) {
    return {
        code: r.code,
        field: r.field,
        line: null,
        message: r.message,
        params: r.params,
        ...(r.rule ? { rule: r.rule } : {}),
        status: 422,
        stage: 'SAVE',
    };
}
function notFound(scvId) {
    return { code: stock_conversion_constants_1.ScvErrorCode.NOT_FOUND, field: 'scvId', line: null, message: `No stock conversion ${scvId} in this branch.`, status: 404, stage: 'SAVE' };
}
function notDraft(h) {
    const status = h.status === 'POSTED' ? 'posted' : 'cancelled';
    return {
        code: stock_conversion_constants_1.ScvErrorCode.NOT_DRAFT,
        field: 'scvId',
        line: null,
        message: `${h.refno} is ${status}.`,
        params: { status, refno: h.refno },
        status: 409,
        stage: 'SAVE',
    };
}
function refuse(problems, confirm) {
    const live = problems.filter((p) => !(p.confirm === 'LOSS' && confirm.confirmAboveLoss) && !(p.confirm === 'COST' && confirm.confirmBelowCost) && !(p.confirm === 'KG' && confirm.confirmKgPerCount));
    if (!live.length)
        return;
    const detail = (p) => ({
        field: p.field,
        code: p.code,
        message: p.message,
        ...(p.line !== null ? { line: p.line } : {}),
        ...(p.params ? { params: p.params } : {}),
        ...(p.rule ? { rule: p.rule } : {}),
        ...(p.confirm ? { confirmable: true } : {}),
    });
    const of = (status, confirmable) => live.filter((p) => p.status === status && !!p.confirm === confirmable);
    const nf = of(404, false);
    if (nf.length)
        (0, module_shared_utils_1.throwNotFound)('Entry not found', nf[0].field, nf[0].message, nf[0].code);
    const conflict = of(409, false);
    if (conflict.length)
        (0, module_shared_utils_1.throwConflict)(conflict[0].message, conflict.map(detail));
    const bad = of(400, false);
    if (bad.length)
        (0, module_shared_utils_1.throwBadRequest)('Validation failed', bad.map(detail));
    const unprocessable = of(422, false);
    if (unprocessable.length) {
        const posting = confirm.at === 'POST' || unprocessable.some((p) => p.stage === 'POST');
        (0, module_shared_utils_1.throwUnprocessable)(`This stock conversion cannot be ${posting ? 'posted' : 'saved'}`, unprocessable.map(detail));
    }
    const ask = of(409, true);
    if (ask.length)
        (0, module_shared_utils_1.throwConflict)('Confirm to post', ask.map(detail));
}
//# sourceMappingURL=stock-conversion.service.js.map