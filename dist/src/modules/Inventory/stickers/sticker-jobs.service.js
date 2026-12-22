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
var StickerJobsService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.StickerJobsService = void 0;
exports.testLabelBands = testLabelBands;
const common_1 = require("@nestjs/common");
const client_1 = require("@prisma/client");
const prisma_service_1 = require("../../../database/prisma/prisma.service");
const rights_1 = require("../../../common/posting/rights");
const request_context_service_1 = require("../../../common/request-context/request-context.service");
const txn_status_log_helper_1 = require("../../../common/txn-status-log/txn-status-log.helper");
const module_shared_utils_1 = require("../../../common/utils/module-shared.utils");
const print_render_service_1 = require("../../settings/print-render/print-render.service");
const bar_snap_1 = require("../../settings/print-render/engine/label/bar-snap");
const stock_voucher_numbering_helper_1 = require("../../stocks/stock-voucher/stock-voucher-numbering.helper");
const sticker_lines_service_1 = require("./sticker-lines.service");
const sticker_doc_source_service_1 = require("./sticker-doc-source.service");
const sticker_pack_label_1 = require("./sticker-pack-label");
const business_day_1 = require("../../txn-date/business-day");
const till_dates_1 = require("../../till/till-dates");
const sticker_label_row_1 = require("./sticker-label-row");
const sticker_errors_1 = require("./sticker.errors");
const sticker_rules_1 = require("./sticker.rules");
const sticker_error_codes_1 = require("./types/sticker-error-codes");
const JOB_TX_OPTIONS = { timeout: 180_000, maxWait: 15_000 };
const LABEL_SIZE_TEXT_DEFAULT = '';
let StickerJobsService = StickerJobsService_1 = class StickerJobsService {
    prisma;
    requestContext;
    lines;
    render;
    docs;
    logger = new common_1.Logger(StickerJobsService_1.name);
    constructor(prisma, requestContext, lines, render, docs = new sticker_doc_source_service_1.StickerDocSourceService(prisma, requestContext, lines)) {
        this.prisma = prisma;
        this.requestContext = requestContext;
        this.lines = lines;
        this.render = render;
        this.docs = docs;
    }
    async fromItems(q) {
        await this.lines.assertRight('view');
        const scope = await this.lines.scopeFor(q);
        const mode = (q.labelsMode ?? 'ONE').toUpperCase();
        if (mode === 'TYPED' &&
            !(Number.isInteger(q.labelsEach) &&
                q.labelsEach >= 1 &&
                q.labelsEach <= sticker_rules_1.STICKER_MAX_LABELS_PER_LINE)) {
            (0, sticker_errors_1.refuseSticker)(sticker_error_codes_1.STICKER_ERROR.LABELS_INVALID, `labelsEach must be 1 to ${sticker_rules_1.STICKER_MAX_LABELS_PER_LINE} for TYPED, got ${q.labelsEach ?? 'nothing'}`, 'labelsEach');
        }
        const itemIds = await this.lines.itemIdsFor({
            companyId: q.companyId,
            groupId: q.groupId ?? null,
            brandId: q.brandId ?? null,
            supplierId: q.supplierId ?? null,
            name: q.name ?? null,
            stickerOnly: q.stickerOnly ?? true,
            limit: sticker_rules_1.STICKER_MAX_LINES + 1,
        });
        if (itemIds.length > sticker_rules_1.STICKER_MAX_LINES) {
            (0, sticker_errors_1.refuseSticker)(sticker_error_codes_1.STICKER_ERROR.TOO_MANY_ITEMS, `The filters pick more than ${sticker_rules_1.STICKER_MAX_LINES} items; narrow them`, 'groupId');
        }
        const built = await this.lines.buildLines(scope, itemIds.map((itemId, index) => ({
            key: String(index + 1),
            itemId,
            labels: mode === 'TYPED' ? q.labelsEach : 1,
        })));
        let noStock = 0;
        const lines = [];
        for (const entry of built) {
            if (mode === 'STOCK') {
                const labels = (0, sticker_rules_1.labelsFromStock)(entry.line.stockQty, entry.facts.unitHasDecimals);
                if (labels === 0) {
                    noStock += 1;
                    continue;
                }
                entry.line.labels = labels;
            }
            lines.push(entry.line);
        }
        return { lines, skipped: { noStock }, assignment: scope.assignment };
    }
    async resolve(body) {
        await this.lines.assertRight('view');
        const scope = await this.lines.scopeFor(body);
        if (body.lines.length > sticker_rules_1.STICKER_MAX_LINES) {
            (0, sticker_errors_1.refuseSticker)(sticker_error_codes_1.STICKER_ERROR.TOO_MANY_ITEMS, `One list takes at most ${sticker_rules_1.STICKER_MAX_LINES} lines, got ${body.lines.length}`, 'lines');
        }
        const built = await this.lines.buildLines(scope, body.lines);
        return { lines: built.map((entry) => entry.line), assignment: scope.assignment };
    }
    async preview(body) {
        await this.lines.assertRight('view');
        await this.lines.assertBranchInCompany(body.companyId, body.branchId);
        const design = await this.designFor(body.companyId, body.templateId, null);
        const scope = await this.jobScope(body.companyId, body.branchId, design, body.priceLevel);
        const [built] = await this.lines.buildLines(scope, [
            {
                key: '1',
                itemId: body.line.itemId,
                unitId: body.line.unitId,
                lotId: body.line.lotId ?? null,
            },
        ]);
        if (built.refusal && this.isLineIdentityRefusal(built.refusal.code)) {
            (0, sticker_errors_1.throwRefusal)(built.refusal);
        }
        const shop = await this.loadShop(body.companyId, body.branchId);
        const [pack] = await this.packValues(body.companyId, [this.packInputOf(built)]);
        return this.render.renderLabels({
            versionId: design.ptv_id,
            context: this.renderContext(body.companyId, body.branchId),
            rows: [
                {
                    row: (0, sticker_label_row_1.labelRow)(this.labelInput(built), shop, { jobNo: null, printedOn: new Date() }, null, pack),
                    labels: 1,
                    binds: (0, sticker_label_row_1.labelRunBinds)(built.line, body.priceLevel),
                },
            ],
            printDpi: body.printerDpi ?? null,
            singleLabel: true,
            packChecks: true,
        });
    }
    async print(body) {
        await this.lines.assertRight('print');
        await this.lines.assertBranchInCompany(body.companyId, body.branchId);
        const purpose = await this.lines.loadPurpose(body.companyId, body.purposeCode);
        if (!body.templateId) {
            (0, sticker_errors_1.refuseSticker)(sticker_error_codes_1.STICKER_ERROR.NO_DESIGN, 'The job names no design (templateId)', 'templateId');
        }
        const design = await this.designFor(body.companyId, body.templateId, purpose.ppoCode);
        const printerName = this.requirePrinter(body.printerName);
        const deviceId = await this.requireDevice();
        if (body.lines.length === 0) {
            (0, sticker_errors_1.refuseSticker)(sticker_error_codes_1.STICKER_ERROR.NOTHING_TO_PRINT, 'The job has no lines', 'lines');
        }
        if (body.lines.length > sticker_rules_1.STICKER_MAX_LINES) {
            (0, sticker_errors_1.refuseSticker)(sticker_error_codes_1.STICKER_ERROR.TOO_MANY_ITEMS, `One job takes at most ${sticker_rules_1.STICKER_MAX_LINES} lines, got ${body.lines.length}`, 'lines');
        }
        let source = null;
        let doc = null;
        let guard;
        let docSupplierCode = null;
        let lineFacts = new Map();
        if (body.source) {
            const prepared = await this.docs.prepareDocJob({
                companyId: body.companyId,
                branchId: body.branchId,
                source: body.source,
                lines: body.lines,
            });
            source = prepared.source;
            doc = { docNo: source.refno, docDate: (0, sticker_rules_1.dmyText)(prepared.head.docDate) };
            guard = prepared.guard;
            docSupplierCode = prepared.head.supplierShort;
            lineFacts = prepared.lineFacts;
        }
        else {
            this.docs.refuseManualDocLines(body.lines);
        }
        const scope = {
            ...(await this.jobScope(body.companyId, body.branchId, design, body.priceLevel)),
            purpose,
            ...(source ? { docSupplierCode } : {}),
        };
        const built = await this.lines.buildLines(scope, body.lines.map((line, index) => ({
            key: String(index + 1),
            itemId: line.itemId,
            unitId: line.unitId,
            lotId: line.lotId ?? null,
            labels: line.labels,
            ...(0, sticker_doc_source_service_1.docFactsInput)(line.srcLineId ? lineFacts.get(line.srcLineId) : undefined),
        })));
        built.forEach((entry, index) => {
            const lineNo = index + 1;
            if (entry.refusal) {
                (0, sticker_errors_1.throwRefusal)(entry.refusal, { line: lineNo });
            }
            if (entry.line.lotRequired) {
                (0, sticker_errors_1.refuseSticker)(sticker_error_codes_1.STICKER_ERROR.LOT_REQUIRED, `Line ${lineNo} (${entry.line.itemName}): the stock here has more than one MRP — pick the lot`, 'lotId', { line: lineNo });
            }
            if (entry.line.designHasBarcode && !entry.line.barcode) {
                (0, sticker_errors_1.refuseSticker)(sticker_error_codes_1.STICKER_ERROR.LINE_NO_BARCODE, `Line ${lineNo} (${entry.line.itemName}) has no barcode and ${design.ptl_name} prints one`, 'barcode', { line: lineNo });
            }
        });
        this.assertLabelTotal(built.reduce((total, entry) => total + entry.line.labels, 0));
        const shop = await this.loadShop(body.companyId, body.branchId);
        const packs = await this.packValues(body.companyId, built.map((entry, index) => {
            const srcLineId = source ? body.lines[index].srcLineId : null;
            return this.packInputOf(entry, srcLineId ? lineFacts.get(srcLineId)?.recipe : undefined);
        }));
        const frozen = built.map((entry, index) => ({
            ...this.freeze(entry, index + 1),
            ...(source ? { srcLineId: body.lines[index].srcLineId ?? null } : {}),
        }));
        return this.makeJob({
            companyId: body.companyId,
            branchId: body.branchId,
            deviceId,
            accYear: await this.currentAccYear(body.companyId, body.branchId),
            purposeId: purpose.ppoId,
            templateId: design.ptl_id,
            versionId: design.ptv_id,
            printerName,
            printerDpi: body.printerDpi ?? null,
            priceLevel: body.priceLevel,
            startAt: body.startAt ?? 1,
            kind: 'PRINT',
            reprintOf: null,
            resendOf: null,
            reasonCode: null,
            reasonNote: null,
            ...(source ? { source, guard } : {}),
            lines: frozen,
            rowsFor: (job) => built.map((entry, index) => (0, sticker_label_row_1.labelRow)(this.labelInput(entry), shop, job, doc, packs[index])),
        });
    }
    async status(body) {
        await this.lines.assertRight('print');
        await this.lines.assertBranchInCompany(body.companyId, body.branchId);
        const job = await this.findJob(body.companyId, body.branchId, body.accYear, body.jobId);
        if (job.lbj_status !== 'SENT') {
            (0, sticker_errors_1.refuseSticker)(sticker_error_codes_1.STICKER_ERROR.JOB_STATUS_SET, `Job ${job.lbj_refno} is already ${job.lbj_status}`, 'status');
        }
        const deviceId = this.requestContext.getDeviceId();
        if (deviceId !== job.lbj_device_id) {
            (0, sticker_errors_1.refuseSticker)(sticker_error_codes_1.STICKER_ERROR.JOB_OTHER_COUNTER, `Job ${job.lbj_refno} was printed by another counter; only that counter marks it`, 'jobId');
        }
        const userId = this.requestContext.getUserId();
        const now = new Date();
        const message = body.printerMessage?.trim() ? body.printerMessage.trim().slice(0, 250) : null;
        await this.prisma.$transaction(async (tx) => {
            const moved = await tx.labelJob.updateMany({
                where: { lbjId: job.lbj_id, lbjAccYear: job.lbj_acc_year, lbjStatus: 'SENT' },
                data: {
                    lbjStatus: body.status,
                    lbjStatusOn: now,
                    lbjPrinterMessage: body.status === 'FAILED' ? message : null,
                    lbjModifiedOn: now,
                    lbjModifiedBy: userId,
                },
            });
            if (moved.count === 0) {
                (0, sticker_errors_1.refuseSticker)(sticker_error_codes_1.STICKER_ERROR.JOB_STATUS_SET, `Job ${job.lbj_refno} was marked meanwhile`, 'status');
            }
            await (0, txn_status_log_helper_1.appendTxnStatusLog)(tx, {
                companyId: job.lbj_company_id,
                branchId: job.lbj_branch_id,
                accYear: job.lbj_acc_year,
                srcModule: txn_status_log_helper_1.TxnStatusSrcModule.INVENTORY,
                srcDocType: txn_status_log_helper_1.TxnStatusDocType.LABEL_JOB,
                srcDocId: job.lbj_id,
                srcDocRefno: job.lbj_refno,
                event: body.status === 'PRINTED' ? txn_status_log_helper_1.TxnStatusEvent.PRINTED : txn_status_log_helper_1.TxnStatusEvent.PRINT_FAILED,
                fromStatus: 'SENT',
                toStatus: body.status,
                changedOn: now,
                changedBy: userId ?? '',
                remarks: body.status === 'FAILED' ? message : null,
                deviceId,
            });
        });
        return {
            jobId: job.lbj_id,
            jobNo: job.lbj_refno,
            status: body.status,
            statusOn: (0, sticker_rules_1.istDateTimeText)(now),
        };
    }
    async reprint(body) {
        await this.lines.assertRight('print');
        await this.lines.assertBranchInCompany(body.companyId, body.branchId);
        if (!body.reasonCode?.trim()) {
            (0, sticker_errors_1.refuseSticker)(sticker_error_codes_1.STICKER_ERROR.REASON_REQUIRED, 'A reprint needs a reason', 'reasonCode');
        }
        const reason = (0, sticker_rules_1.asReprintReason)(body.reasonCode);
        if (!reason) {
            (0, sticker_errors_1.refuseSticker)(sticker_error_codes_1.STICKER_ERROR.REASON_INVALID, `reasonCode "${body.reasonCode}" is not JAMMED, ROLL_OUT, TORN or OTHER`, 'reasonCode');
        }
        const note = body.reasonNote?.trim() ? body.reasonNote.trim().slice(0, 250) : null;
        if (reason === 'OTHER' && !note) {
            (0, sticker_errors_1.refuseSticker)(sticker_error_codes_1.STICKER_ERROR.NOTE_REQUIRED, 'Reason Other needs a note', 'reasonNote');
        }
        const clicked = await this.findJob(body.companyId, body.branchId, body.accYear, body.jobId);
        if (clicked.lbj_status !== 'PRINTED') {
            (0, sticker_errors_1.refuseSticker)(sticker_error_codes_1.STICKER_ERROR.REPRINT_NOT_PRINTED, `Job ${clicked.lbj_refno} is ${clicked.lbj_status}; only a printed job is reprinted`, 'jobId');
        }
        const original = clicked.lbj_kind === 'REPRINT' && clicked.lbj_reprint_of_id && clicked.lbj_reprint_of_acc_year
            ? await this.findJob(body.companyId, body.branchId, clicked.lbj_reprint_of_acc_year, clicked.lbj_reprint_of_id)
            : clicked;
        const printerName = this.requirePrinter(body.printerName);
        const deviceId = await this.requireDevice();
        const sourceLines = await this.loadJobLines(body.companyId, original);
        const byId = new Map(sourceLines.map((line) => [line.lbjl_id, line]));
        const aliases = new Map();
        if (original !== clicked) {
            for (const line of await this.loadJobLines(body.companyId, clicked)) {
                const target = line.lbjl_reprint_of_line_id
                    ? byId.get(line.lbjl_reprint_of_line_id)
                    : undefined;
                if (target) {
                    aliases.set(line.lbjl_id, target);
                }
            }
        }
        const pickedByLine = new Map();
        body.lines.forEach((wanted, index) => {
            const source = byId.get(wanted.lineId) ?? aliases.get(wanted.lineId);
            if (!source) {
                (0, sticker_errors_1.refuseSticker)(sticker_error_codes_1.STICKER_ERROR.LINE_NOT_ON_JOB, `Line ${wanted.lineId} is not on job ${original.lbj_refno}` +
                    (original !== clicked ? ` nor on its reprint ${clicked.lbj_refno}` : ''), 'lineId', { line: index + 1 });
            }
            if (!Number.isInteger(wanted.labels) ||
                wanted.labels < 0 ||
                wanted.labels > sticker_rules_1.STICKER_MAX_LABELS_PER_LINE) {
                (0, sticker_errors_1.refuseSticker)(sticker_error_codes_1.STICKER_ERROR.LABELS_INVALID, `labels must be 0 to ${sticker_rules_1.STICKER_MAX_LABELS_PER_LINE}, got ${wanted.labels}`, 'labels', { line: index + 1 });
            }
            if (wanted.labels > 0) {
                const entry = pickedByLine.get(source.lbjl_id) ?? { source, labels: 0 };
                entry.labels += wanted.labels;
                if (entry.labels > sticker_rules_1.STICKER_MAX_LABELS_PER_LINE) {
                    (0, sticker_errors_1.refuseSticker)(sticker_error_codes_1.STICKER_ERROR.LABELS_INVALID, `Line ${source.lbjl_line_no} of ${original.lbj_refno} is asked ${entry.labels} labels in all; ` +
                        `one line takes at most ${sticker_rules_1.STICKER_MAX_LABELS_PER_LINE}`, 'labels', { line: index + 1 });
                }
                pickedByLine.set(source.lbjl_id, entry);
            }
        });
        const picked = [...pickedByLine.values()];
        if (picked.length === 0) {
            (0, sticker_errors_1.refuseSticker)(sticker_error_codes_1.STICKER_ERROR.NOTHING_TO_PRINT, 'Every line asks for 0 labels', 'lines');
        }
        this.assertLabelTotal(picked.reduce((total, entry) => total + entry.labels, 0));
        const shop = await this.loadShop(body.companyId, body.branchId);
        const levelShort = await this.priceLevelShort(original.lbj_price_level);
        picked.sort((left, right) => left.source.lbjl_line_no - right.source.lbjl_line_no);
        const docSource = this.sourceOf(original);
        const doc = await this.labelDocOf(docSource);
        const packs = await this.frozenPackValues(body.companyId, picked.map((entry) => entry.source), docSource);
        return this.makeJob({
            companyId: body.companyId,
            branchId: body.branchId,
            deviceId,
            accYear: await this.currentAccYear(body.companyId, body.branchId),
            purposeId: original.lbj_purpose_id,
            templateId: original.lbj_template_id,
            versionId: original.lbj_version_id,
            printerName,
            printerDpi: body.printerDpi ?? null,
            priceLevel: original.lbj_price_level,
            startAt: body.startAt ?? 1,
            kind: 'REPRINT',
            reprintOf: { id: original.lbj_id, accYear: original.lbj_acc_year },
            resendOf: null,
            reasonCode: reason,
            reasonNote: note,
            ...(docSource ? { source: docSource } : {}),
            lines: picked.map((entry, index) => this.copyFrozen(entry.source, index + 1, entry.labels, entry.source.lbjl_id)),
            rowsFor: (job) => picked.map((entry, index) => this.frozenLabelRow(entry.source, levelShort, shop, job, doc, packs[index])),
        });
    }
    async resend(body) {
        await this.lines.assertRight('print');
        await this.lines.assertBranchInCompany(body.companyId, body.branchId);
        const failed = await this.findJob(body.companyId, body.branchId, body.accYear, body.jobId);
        if (failed.lbj_status !== 'FAILED') {
            (0, sticker_errors_1.refuseSticker)(sticker_error_codes_1.STICKER_ERROR.RESEND_NOT_FAILED, `Job ${failed.lbj_refno} is ${failed.lbj_status}; only a failed job is sent again`, 'jobId');
        }
        this.refuseIfResent(failed, await this.findResend(this.prisma, failed));
        const printerName = this.requirePrinter(body.printerName);
        const deviceId = await this.requireDevice();
        const sourceLines = await this.loadJobLines(body.companyId, failed);
        const shop = await this.loadShop(body.companyId, body.branchId);
        const levelShort = await this.priceLevelShort(failed.lbj_price_level);
        const docSource = this.sourceOf(failed);
        const doc = await this.labelDocOf(docSource);
        const packs = await this.frozenPackValues(body.companyId, sourceLines, docSource);
        return this.makeJob({
            companyId: body.companyId,
            branchId: body.branchId,
            deviceId,
            accYear: await this.currentAccYear(body.companyId, body.branchId),
            purposeId: failed.lbj_purpose_id,
            templateId: failed.lbj_template_id,
            versionId: failed.lbj_version_id,
            printerName,
            printerDpi: body.printerDpi ?? null,
            priceLevel: failed.lbj_price_level,
            startAt: failed.lbj_start_at,
            kind: 'PRINT',
            reprintOf: null,
            resendOf: { id: failed.lbj_id, accYear: failed.lbj_acc_year },
            reasonCode: null,
            reasonNote: null,
            ...(docSource ? { source: docSource } : {}),
            lines: sourceLines.map((line, index) => this.copyFrozen(line, index + 1, line.lbjl_labels, line.lbjl_reprint_of_line_id)),
            rowsFor: (job) => sourceLines.map((line, index) => this.frozenLabelRow(line, levelShort, shop, job, doc, packs[index])),
            guard: async (tx) => {
                const lockKey = `${failed.lbj_id}|${failed.lbj_acc_year}`;
                await tx.$queryRaw `SELECT count(pg_advisory_xact_lock(hashtext('label_job_resend'), hashtext(${lockKey})))::int AS locked`;
                this.refuseIfResent(failed, await this.findResend(tx, failed));
                if (docSource) {
                    await this.docs.checkDocResend(tx, {
                        companyId: body.companyId,
                        branchId: body.branchId,
                        source: docSource,
                        lines: sourceLines
                            .filter((line) => !line.lbjl_reprint_of_line_id)
                            .map((line) => ({
                            itemId: line.lbjl_item_id,
                            unitId: line.lbjl_unit_id,
                            lotId: line.lbjl_lot_id,
                            labels: line.lbjl_labels,
                            srcLineId: line.lbjl_src_line_id ?? null,
                            itemName: line.item_name,
                        })),
                    });
                }
            },
        });
    }
    async findResend(db, failed) {
        const [row] = await db.$queryRaw `
      SELECT j.lbj_refno AS refno, j.lbj_status AS status, d.dev_code AS device_code
        FROM inventory.label_job j
        LEFT JOIN fixed.device_master d ON d.dev_id = j.lbj_device_id
       WHERE j.lbj_resend_of_id = ${failed.lbj_id}::uuid
         AND j.lbj_resend_of_acc_year = ${failed.lbj_acc_year}::char(9)
         AND j.lbj_status IN ('SENT', 'PRINTED')
       ORDER BY (j.lbj_status = 'PRINTED') DESC, j.lbj_printed_on DESC
       LIMIT 1`;
        return row;
    }
    refuseIfResent(failed, resend) {
        if (!resend) {
            return;
        }
        if (resend.status === 'PRINTED') {
            (0, sticker_errors_1.refuseSticker)(sticker_error_codes_1.STICKER_ERROR.ALREADY_RESENT, `Job ${failed.lbj_refno} was already sent again and printed as ${resend.refno}`, 'jobId');
        }
        const counter = resend.device_code ? `counter ${resend.device_code}` : 'the counter that sent it';
        (0, sticker_errors_1.refuseSticker)(sticker_error_codes_1.STICKER_ERROR.ALREADY_RESENT, `Job ${failed.lbj_refno} was already sent again as ${resend.refno}, which is not marked ` +
            `Printed or Failed yet; ${counter} marks it first`, 'jobId', { rule: 'SENT' });
    }
    async get(q) {
        await this.lines.assertRight('view');
        await this.lines.assertBranchInCompany(q.companyId, q.branchId);
        const job = await this.findJob(q.companyId, q.branchId, q.accYear, q.id);
        const [facts] = await this.prisma.$queryRaw `
      SELECT p.ppo_code AS purpose_code, t.ptl_name AS template_name, v.ptv_rev_no AS rev_no,
             v.ptv_label_width_mm AS width, v.ptv_label_height_mm AS height,
             v.ptv_label_across AS across, v.ptv_label_down AS down, v.ptv_paper_code AS paper_code,
             COALESCE(NULLIF(btrim(u.usr_full_name), ''), u.usr_login_name) AS printed_by_name,
             d.dev_code AS device_code, d.dev_device_name AS device_name,
             (SELECT o.lbj_refno FROM inventory.label_job o
               WHERE o.lbj_id = ${job.lbj_reprint_of_id}::uuid AND o.lbj_acc_year = ${job.lbj_reprint_of_acc_year}::char(9)) AS reprint_of_no,
             (SELECT o.lbj_refno FROM inventory.label_job o
               WHERE o.lbj_id = ${job.lbj_resend_of_id}::uuid AND o.lbj_acc_year = ${job.lbj_resend_of_acc_year}::char(9)) AS resend_of_no
        FROM public.print_purpose p
        JOIN public.print_template t ON t.ptl_id = ${job.lbj_template_id}::uuid
        JOIN public.print_template_version v ON v.ptv_id = ${job.lbj_version_id}::uuid
        LEFT JOIN public.user_master u ON u.usr_id = ${job.lbj_printed_by}::uuid
        LEFT JOIN fixed.device_master d ON d.dev_id = ${job.lbj_device_id}::uuid
       WHERE p.ppo_id = ${job.lbj_purpose_id}::uuid`;
        const lines = await this.loadJobLines(q.companyId, job);
        const reprints = await this.loadReprints(job);
        return {
            job: {
                jobId: job.lbj_id,
                jobNo: job.lbj_refno,
                accYear: job.lbj_acc_year,
                kind: job.lbj_kind,
                reprintOfJobId: job.lbj_reprint_of_id,
                reprintOfJobNo: facts?.reprint_of_no ?? null,
                reprintOfAccYear: job.lbj_reprint_of_acc_year ?? null,
                resendOfJobId: job.lbj_resend_of_id,
                resendOfJobNo: facts?.resend_of_no ?? null,
                resendOfAccYear: job.lbj_resend_of_acc_year ?? null,
                reasonCode: job.lbj_reason_code,
                reasonText: (0, sticker_rules_1.reasonText)(job.lbj_reason_code, null),
                reasonNote: job.lbj_reason_note,
                status: job.lbj_status,
                statusOn: (0, sticker_rules_1.istDateTimeText)(job.lbj_status_on),
                printerMessage: job.lbj_printer_message,
                purposeCode: facts?.purpose_code ?? null,
                templateId: job.lbj_template_id,
                templateName: facts?.template_name ?? null,
                versionId: job.lbj_version_id,
                revNo: facts?.rev_no ?? null,
                labelWidthMm: facts?.width ? Number(facts.width) : null,
                labelHeightMm: facts?.height ? Number(facts.height) : null,
                labelsAcross: facts?.across ?? null,
                labelsDown: facts?.down ?? null,
                paperCode: facts?.paper_code ?? null,
                printerName: job.lbj_printer_name,
                printerDpi: job.lbj_printer_dpi,
                priceLevel: job.lbj_price_level,
                startAt: job.lbj_start_at,
                lineCount: job.lbj_line_count,
                labelCount: job.lbj_label_count,
                pageCount: job.lbj_page_count,
                printedOn: (0, sticker_rules_1.istDateTimeText)(job.lbj_printed_on),
                printedBy: job.lbj_printed_by,
                printedByName: facts?.printed_by_name ?? null,
                deviceId: job.lbj_device_id,
                deviceCode: facts?.device_code ?? null,
                deviceName: facts?.device_name ?? null,
                srcKind: job.lbj_src_kind ?? 'MANUAL',
                srcDocType: job.lbj_src_doc_type ?? null,
                srcDocId: job.lbj_src_doc_id ?? null,
                srcAccYear: job.lbj_src_acc_year ?? null,
                srcRefno: job.lbj_src_refno ?? null,
            },
            lines: lines.map((line) => ({
                lineId: line.lbjl_id,
                lineNo: line.lbjl_line_no,
                itemId: line.lbjl_item_id,
                itemName: line.item_name,
                unitId: line.lbjl_unit_id,
                unitName: line.unit_name,
                lotId: line.lbjl_lot_id,
                barcode: line.lbjl_barcode,
                batchNo: line.lbjl_batch_no,
                mrp: (0, sticker_rules_1.money)(line.lbjl_mrp),
                price: (0, sticker_rules_1.money)(line.lbjl_price),
                mfgDate: line.lbjl_mfg_date,
                expiryDate: line.lbjl_expiry_date,
                labels: line.lbjl_labels,
                reprintedLabels: line.reprinted,
                reprintOfLineId: line.lbjl_reprint_of_line_id,
                srcLineId: line.lbjl_src_line_id ?? null,
            })),
            reprints: reprints.map((row) => ({
                jobId: row.lbj_id,
                jobNo: row.lbj_refno,
                accYear: row.lbj_acc_year,
                kind: row.lbj_kind,
                printedOn: (0, sticker_rules_1.istDateTimeText)(row.lbj_printed_on),
                labels: row.labels,
                reasonText: (0, sticker_rules_1.reasonText)(row.why_code, row.why_note),
                status: row.lbj_status,
                resendOfJobId: row.lbj_resend_of_id,
                resendOfJobNo: row.resend_of_no,
            })),
        };
    }
    async testPrint(body) {
        await (0, rights_1.assertMenuRight)(this.prisma, {
            userId: this.requestContext.getUserId(),
            menuId: sticker_rules_1.PRINT_ASSIGNMENTS_MENU_ID,
            right: 'print',
            codePrefix: sticker_error_codes_1.PRINT_ASSIGN_RIGHT_PREFIX,
            action: 'print a test label',
        });
        await this.lines.assertBranchInCompany(body.companyId, body.branchId);
        const rows = await this.prisma.$queryRaw `
      SELECT t.ptl_id, t.ptl_company_id, t.ptl_is_deleted, v.ptv_id,
             v.ptv_label_width_mm AS width, v.ptv_label_height_mm AS height,
             v.ptv_label_across AS across, v.ptv_label_dpi AS dpi
        FROM public.print_template t
        LEFT JOIN LATERAL (
          SELECT * FROM public.print_template_version x
           WHERE x.ptv_template_id = t.ptl_id AND x.ptv_is_deleted = false
           ORDER BY (x.ptv_id = t.ptl_published_rev_id) DESC, x.ptv_rev_no DESC
           LIMIT 1) v ON true
       WHERE t.ptl_id = ${body.templateId}::uuid`;
        const design = rows[0];
        if (!design ||
            design.ptl_is_deleted ||
            (design.ptl_company_id !== null && design.ptl_company_id !== body.companyId) ||
            !design.ptv_id) {
            (0, sticker_errors_1.refuseSticker)(sticker_error_codes_1.STICKER_ERROR.DESIGN_NOT_FOUND, `No live design ${body.templateId}`, 'templateId');
        }
        if (design.width === null ||
            design.height === null ||
            design.across === null ||
            design.dpi === null) {
            (0, sticker_errors_1.refuseSticker)(sticker_error_codes_1.STICKER_ERROR.DESIGN_NOT_LABEL, 'This design has no label sheet, so it cannot print a test label', 'templateId');
        }
        const width = Number(design.width);
        const height = Number(design.height);
        const dpi = body.printerDpi && body.printerDpi >= 72 ? Math.round(body.printerDpi) : design.dpi;
        return this.render.renderLabels({
            versionId: design.ptv_id,
            context: this.renderContext(body.companyId, body.branchId),
            rows: [{ row: {}, labels: 1 }],
            startAt: 1,
            printDpi: dpi,
            bands: testLabelBands({
                widthMm: width,
                heightMm: height,
                across: design.across,
                dpi,
                counter: body.counterName?.trim() || 'Counter',
                printer: body.printerName.trim(),
            }),
        });
    }
    async makeJob(draft, attempt = 1) {
        const userId = this.requestContext.getUserId();
        if (!userId) {
            (0, sticker_errors_1.refuseSticker)(sticker_error_codes_1.STICKER_ERROR.RIGHT_PRINT, 'No user in the session', 'userId');
        }
        const labels = draft.lines.reduce((total, line) => total + line.labels, 0);
        try {
            return await this.prisma.$transaction(async (tx) => {
                const deviceCode = await (0, stock_voucher_numbering_helper_1.resolveDeviceCode)(tx, draft.deviceId);
                const lockKey = [
                    'LABEL_JOB',
                    draft.companyId,
                    draft.branchId,
                    draft.deviceId,
                    draft.accYear,
                ].join('|');
                await tx.$queryRaw `SELECT count(pg_advisory_xact_lock(hashtext('label_job_no'), hashtext(${lockKey})))::int AS locked`;
                if (draft.guard) {
                    await draft.guard(tx);
                }
                const [next] = await tx.$queryRaw `
          SELECT (COALESCE(MAX(lbj_slno), 0) + 1)::int AS n FROM inventory.label_job
           WHERE lbj_company_id = ${draft.companyId}::uuid AND lbj_branch_id = ${draft.branchId}::uuid
             AND lbj_device_id = ${draft.deviceId}::uuid AND lbj_acc_year = ${draft.accYear}::char(9)`;
                const slno = Number(next?.n ?? 1);
                const jobNo = (0, sticker_rules_1.jobRefno)(deviceCode, slno);
                const printedOn = new Date();
                const rows = draft.rowsFor({ jobNo, printedOn });
                const outcome = await this.render.renderLabels({
                    versionId: draft.versionId,
                    context: this.renderContext(draft.companyId, draft.branchId),
                    rows: rows.map((row, index) => ({
                        row,
                        labels: draft.lines[index].labels,
                        lineNo: draft.lines[index].lineNo,
                        binds: (0, sticker_label_row_1.labelRunBinds)(draft.lines[index], draft.priceLevel),
                    })),
                    startAt: draft.startAt,
                    printDpi: draft.printerDpi,
                });
                const job = await tx.labelJob.create({
                    data: {
                        lbjAccYear: draft.accYear,
                        lbjCompanyId: draft.companyId,
                        lbjBranchId: draft.branchId,
                        lbjDeviceId: draft.deviceId,
                        lbjSlno: slno,
                        lbjRefno: jobNo,
                        lbjPurposeId: draft.purposeId,
                        lbjTemplateId: draft.templateId,
                        lbjVersionId: draft.versionId,
                        lbjPrinterName: draft.printerName,
                        lbjPrinterDpi: draft.printerDpi,
                        lbjPriceLevel: draft.priceLevel,
                        lbjStartAt: outcome.startAt,
                        lbjKind: draft.kind,
                        lbjReprintOfId: draft.reprintOf?.id ?? null,
                        lbjReprintOfAccYear: draft.reprintOf?.accYear ?? null,
                        lbjResendOfId: draft.resendOf?.id ?? null,
                        lbjResendOfAccYear: draft.resendOf?.accYear ?? null,
                        lbjReasonCode: draft.reasonCode,
                        lbjReasonNote: draft.reasonNote,
                        ...(draft.source
                            ? {
                                lbjSrcKind: 'DOCUMENT',
                                lbjSrcDocType: draft.source.docType,
                                lbjSrcDocId: draft.source.docId,
                                lbjSrcAccYear: draft.source.accYear,
                                lbjSrcRefno: draft.source.refno,
                            }
                            : {}),
                        lbjLineCount: draft.lines.length,
                        lbjLabelCount: labels,
                        lbjPageCount: outcome.pageCount,
                        lbjStatus: 'SENT',
                        lbjPrintedOn: printedOn,
                        lbjPrintedBy: userId,
                        lines: {
                            create: draft.lines.map((line) => ({
                                lbjlLineNo: line.lineNo,
                                lbjlItemId: line.itemId,
                                lbjlUnitId: line.unitId,
                                lbjlLotId: line.lotId,
                                lbjlBarcode: line.barcode,
                                lbjlMrp: line.mrp,
                                lbjlPrice: line.price,
                                lbjlBatchNo: line.batchNo,
                                lbjlMfgDate: (0, sticker_rules_1.dayToDate)(line.mfgDate),
                                lbjlExpiryDate: (0, sticker_rules_1.dayToDate)(line.expiryDate),
                                lbjlCostCode: line.costCode,
                                lbjlPriceCode: line.priceCode,
                                lbjlLabels: line.labels,
                                lbjlReprintOfLineId: line.reprintOfLineId,
                                ...(line.srcLineId ? { lbjlSrcLineId: line.srcLineId } : {}),
                            })),
                        },
                    },
                    include: { lines: { orderBy: { lbjlLineNo: 'asc' } } },
                });
                await (0, txn_status_log_helper_1.appendTxnStatusLog)(tx, {
                    companyId: draft.companyId,
                    branchId: draft.branchId,
                    accYear: draft.accYear,
                    srcModule: txn_status_log_helper_1.TxnStatusSrcModule.INVENTORY,
                    srcDocType: txn_status_log_helper_1.TxnStatusDocType.LABEL_JOB,
                    srcDocId: job.lbjId,
                    srcDocRefno: jobNo,
                    event: txn_status_log_helper_1.TxnStatusEvent.SENT,
                    fromStatus: null,
                    toStatus: 'SENT',
                    changedOn: printedOn,
                    changedBy: userId,
                    remarks: draft.kind === 'REPRINT'
                        ? (0, sticker_rules_1.reasonText)(draft.reasonCode, draft.reasonNote)
                        : draft.resendOf
                            ? 'Sent again'
                            : null,
                    deviceId: draft.deviceId,
                });
                const warnings = outcome.warnings.map((warning) => warning.message);
                return {
                    outcome,
                    inspect: {
                        jobId: job.lbjId,
                        jobNo,
                        accYear: draft.accYear,
                        labels,
                        pages: outcome.pageCount,
                        source: draft.source ?? null,
                        lines: job.lines.map((line) => ({
                            lineId: line.lbjlId,
                            lineNo: line.lbjlLineNo,
                            itemId: line.lbjlItemId,
                            unitId: line.lbjlUnitId,
                            lotId: line.lbjlLotId,
                            barcode: line.lbjlBarcode,
                            mrp: (0, sticker_rules_1.money)(line.lbjlMrp),
                            price: (0, sticker_rules_1.money)(line.lbjlPrice),
                            batchNo: line.lbjlBatchNo,
                            mfgDate: (0, sticker_rules_1.isoDay)(line.lbjlMfgDate),
                            expiryDate: (0, sticker_rules_1.isoDay)(line.lbjlExpiryDate),
                            costCode: line.lbjlCostCode,
                            priceCode: line.lbjlPriceCode,
                            labels: line.lbjlLabels,
                            srcLineId: line.lbjlSrcLineId ?? null,
                        })),
                        warnings,
                    },
                };
            }, JOB_TX_OPTIONS);
        }
        catch (error) {
            if (attempt === 1 &&
                (0, module_shared_utils_1.isUniqueConstraintError)(error) &&
                (await this.isDeviceNumberClash(error))) {
                this.logger.warn(`Sticker job number clash on device ${draft.deviceId}; retrying once`);
                return this.makeJob(draft, 2);
            }
            throw error;
        }
    }
    async isDeviceNumberClash(error) {
        const reported = (0, module_shared_utils_1.violatedConstraintOf)(error) ?? '';
        if (reported.includes('ux_lbj_device_no') || reported.includes('lbj_slno')) {
            return true;
        }
        try {
            const rows = await this.prisma.$queryRaw `
        SELECT parent.relname AS parent
          FROM pg_class child
          JOIN pg_inherits inh ON inh.inhrelid = child.oid
          JOIN pg_class parent ON parent.oid = inh.inhparent
         WHERE child.relname = ${reported}`;
            return rows[0]?.parent === 'ux_lbj_device_no';
        }
        catch {
            return false;
        }
    }
    async designFor(companyId, templateId, purposeCode) {
        const design = (await this.lines.loadDesigns([templateId])).get(templateId);
        const verdict = this.lines.designVerdict(templateId, design, purposeCode ?? design?.ppo_code ?? '', companyId);
        if (verdict) {
            (0, sticker_errors_1.throwRefusal)(verdict);
        }
        return design;
    }
    async jobScope(companyId, branchId, design, priceLevel) {
        const purpose = await this.lines.loadPurpose(companyId, design.ppo_code);
        return {
            companyId,
            branchId,
            deviceId: this.requestContext.getDeviceId(),
            purpose,
            priceLevel,
            assignment: {
                purposeId: purpose.ppoId,
                purposeCode: purpose.ppoCode,
                purposeName: purpose.ppoName,
                ptaId: null,
                scope: null,
                templateId: null,
                templateName: null,
                printerName: null,
                printerSource: null,
                lastPriceLevel: priceLevel,
            },
            jobTemplateId: design.ptl_id,
        };
    }
    requirePrinter(name) {
        const printer = name?.trim() ?? '';
        if (!printer) {
            (0, sticker_errors_1.refuseSticker)(sticker_error_codes_1.STICKER_ERROR.NO_PRINTER, 'No printer is named for this job', 'printerName');
        }
        return printer.slice(0, 150);
    }
    async requireDevice() {
        const deviceId = this.requestContext.getDeviceId();
        if (!deviceId) {
            (0, sticker_errors_1.refuseSticker)(sticker_error_codes_1.STOCK_DEVICE_NOT_FOUND, 'This session logged in at no registered counter; sticker jobs are numbered per counter', 'deviceId');
        }
        await this.prisma.$transaction((tx) => (0, stock_voucher_numbering_helper_1.resolveDeviceCode)(tx, deviceId));
        return deviceId;
    }
    assertLabelTotal(total) {
        if (total > sticker_rules_1.STICKER_MAX_LABELS_PER_JOB) {
            (0, sticker_errors_1.refuseSticker)(sticker_error_codes_1.STICKER_ERROR.TOO_MANY_LABELS, `One print takes at most ${sticker_rules_1.STICKER_MAX_LABELS_PER_JOB} labels, this one ${total}`, 'lines');
        }
    }
    isLineIdentityRefusal(code) {
        return (code === sticker_error_codes_1.STICKER_ERROR.ITEM_NOT_FOUND ||
            code === sticker_error_codes_1.STICKER_ERROR.UNIT_NOT_OF_ITEM ||
            code === sticker_error_codes_1.STICKER_ERROR.LOT_NOT_OF_ITEM ||
            code === sticker_error_codes_1.STICKER_ERROR.DESIGN_NOT_FOUND ||
            code === sticker_error_codes_1.STICKER_ERROR.DESIGN_NOT_PUBLISHED ||
            code === sticker_error_codes_1.STICKER_ERROR.DESIGN_NOT_LABEL);
    }
    renderContext(companyId, branchId) {
        return {
            companyId,
            branchId,
            accYear: null,
            docId: null,
            userId: this.requestContext.getUserId(),
            deviceId: this.requestContext.getDeviceId(),
        };
    }
    async currentAccYear(companyId, branchId) {
        const today = await (0, business_day_1.businessTodayFor)(this.prisma, { companyId, branchId });
        const year = await (0, business_day_1.yearHoldingDate)(this.prisma, companyId, today);
        if (year && /^\d{4}-\d{4}$/.test(year.fyYearName)) {
            return year.fyYearName;
        }
        return (0, till_dates_1.accYearOf)(today);
    }
    async findJob(companyId, branchId, accYear, jobId) {
        const [job] = await this.prisma.$queryRaw `
      SELECT * FROM inventory.label_job
       WHERE lbj_id = ${jobId}::uuid AND lbj_acc_year = ${accYear}::char(9)
         AND lbj_company_id = ${companyId}::uuid AND lbj_branch_id = ${branchId}::uuid`;
        if (!job) {
            (0, sticker_errors_1.refuseSticker)(sticker_error_codes_1.STICKER_ERROR.JOB_NOT_FOUND, `No sticker job ${jobId} (${accYear}) at this branch`, 'jobId');
        }
        return job;
    }
    async loadReprints(job) {
        return this.prisma.$queryRaw `
      WITH mine AS (
        SELECT l.lbjl_id FROM inventory.label_job_line l
         WHERE l.lbjl_job_id = ${job.lbj_id}::uuid AND l.lbjl_acc_year = ${job.lbj_acc_year}::char(9)
      ), hits AS (
        SELECT r.lbjl_job_id AS job_id, r.lbjl_acc_year AS acc_year, SUM(r.lbjl_labels)::int AS labels
          FROM inventory.label_job_line r
         WHERE r.lbjl_reprint_of_line_id IN (SELECT lbjl_id FROM mine)
         GROUP BY r.lbjl_job_id, r.lbjl_acc_year
      )
      SELECT j.lbj_id, j.lbj_acc_year, j.lbj_refno, j.lbj_kind, j.lbj_printed_on, j.lbj_status,
             j.lbj_reason_code, j.lbj_reason_note, j.lbj_resend_of_id,
             src.lbj_refno AS resend_of_no,
             COALESCE(j.lbj_reason_code, why.lbj_reason_code) AS why_code,
             CASE WHEN j.lbj_reason_code IS NOT NULL THEN j.lbj_reason_note ELSE why.lbj_reason_note END AS why_note,
             h.labels
        FROM hits h
        JOIN inventory.label_job j ON j.lbj_id = h.job_id AND j.lbj_acc_year = h.acc_year
        LEFT JOIN inventory.label_job src
          ON src.lbj_id = j.lbj_resend_of_id AND src.lbj_acc_year = j.lbj_resend_of_acc_year
        LEFT JOIN LATERAL (
          WITH RECURSIVE up AS (
            SELECT u.lbj_kind, u.lbj_reason_code, u.lbj_reason_note, u.lbj_resend_of_id,
                   u.lbj_resend_of_acc_year, 1 AS depth
              FROM inventory.label_job u
             WHERE u.lbj_id = j.lbj_resend_of_id AND u.lbj_acc_year = j.lbj_resend_of_acc_year
            UNION ALL
            SELECT u.lbj_kind, u.lbj_reason_code, u.lbj_reason_note, u.lbj_resend_of_id,
                   u.lbj_resend_of_acc_year, up.depth + 1
              FROM up
              JOIN inventory.label_job u
                ON u.lbj_id = up.lbj_resend_of_id AND u.lbj_acc_year = up.lbj_resend_of_acc_year
             WHERE up.lbj_kind <> 'REPRINT' AND up.depth < 20
          )
          SELECT up.lbj_reason_code, up.lbj_reason_note FROM up
           WHERE up.lbj_kind = 'REPRINT' ORDER BY up.depth LIMIT 1
        ) why ON j.lbj_reason_code IS NULL
       ORDER BY j.lbj_printed_on, j.lbj_id`;
    }
    async loadJobLines(companyId, job) {
        return this.prisma.$queryRaw `
      SELECT l.lbjl_id, l.lbjl_line_no, l.lbjl_item_id, l.lbjl_unit_id, l.lbjl_lot_id, l.lbjl_barcode,
             l.lbjl_mrp, l.lbjl_price, l.lbjl_batch_no,
             l.lbjl_mfg_date::text AS lbjl_mfg_date, l.lbjl_expiry_date::text AS lbjl_expiry_date,
             l.lbjl_cost_code, l.lbjl_price_code, l.lbjl_labels, l.lbjl_reprint_of_line_id,
             l.lbjl_src_line_id,
             (SELECT lt.slt_supplier_id FROM stock.stock_lot lt
               WHERE lt.slt_id = l.lbjl_lot_id) AS lot_supplier_id,
             (SELECT NULLIF(btrim(sp.sup_short), '')
                FROM stock.stock_lot lt
                JOIN purchase.suppliers sp ON sp.sup_id = lt.slt_supplier_id
               WHERE lt.slt_id = l.lbjl_lot_id) AS supplier_code,
             i.item_name_en AS item_name, NULLIF(btrim(i.item_name_ta), '') AS item_name_ta,
             NULLIF(btrim(i.item_code), '') AS item_code, b.brand_name AS brand, g.itg_name AS group_name,
             um.unit_name, COALESCE(NULLIF(c.iuc_to_base_factor, 0), 1) AS unit_factor,
             sz.isz_name AS size, cl.icl_name AS colour, NULLIF(btrim(sbd.sbd_model), '') AS model,
             COALESCE((SELECT SUM(r.lbjl_labels) FROM inventory.label_job_line r
                         JOIN inventory.label_job rj
                           ON rj.lbj_id = r.lbjl_job_id AND rj.lbj_acc_year = r.lbjl_acc_year
                        WHERE r.lbjl_reprint_of_line_id = l.lbjl_id
                          AND rj.lbj_status <> 'FAILED'), 0)::int AS reprinted
        FROM inventory.label_job_line l
        JOIN inventory.item_master i ON i.item_id = l.lbjl_item_id
        LEFT JOIN inventory.item_brand_master b ON b.brand_id = i.item_brand_id
        LEFT JOIN inventory.item_group_master g ON g.itg_id = i.item_group_id
        LEFT JOIN inventory.item_unit_conversion c ON c.iuc_id = l.lbjl_unit_id
        LEFT JOIN inventory.item_unit_master um ON um.unit_id = c.iuc_unit_id
        LEFT JOIN LATERAL (
          SELECT d.sbd_size_id, d.sbd_colour_id, d.sbd_model FROM stock.stock_batch_detail d
           WHERE d.sbd_item_id = l.lbjl_item_id AND d.sbd_batch_no = l.lbjl_batch_no
             AND d.sbd_company_id = ${companyId}::uuid AND d.sbd_is_deleted = false
           ORDER BY d.sbd_created_on DESC LIMIT 1) sbd ON true
        LEFT JOIN inventory.item_size_master sz ON sz.isz_id = sbd.sbd_size_id
        LEFT JOIN inventory.item_colour_master cl ON cl.icl_id = sbd.sbd_colour_id
       WHERE l.lbjl_job_id = ${job.lbj_id}::uuid AND l.lbjl_acc_year = ${job.lbj_acc_year}::char(9)
       ORDER BY l.lbjl_line_no`;
    }
    async loadShop(companyId, branchId) {
        const [row] = await this.prisma.$queryRaw `
      SELECT c.comp_name, NULLIF(btrim(c.comp_legal_name), '') AS comp_legal_name,
             NULLIF(btrim(c.comp_fssai_no), '') AS comp_fssai_no,
             NULLIF(btrim(c.comp_support_phone), '') AS comp_support_phone,
             NULLIF(btrim(c.comp_support_email), '') AS comp_support_email,
             b.br_name, NULLIF(btrim(b.br_short), '') AS br_short,
             NULLIF(concat_ws(', ', NULLIF(btrim(b.br_addr1), ''), NULLIF(btrim(b.br_addr2), ''),
                              NULLIF(btrim(b.br_addr3), ''), NULLIF(btrim(b.br_city), ''),
                              b.br_pin::text), '') AS br_address,
             NULLIF(btrim(b.br_fssai_no), '') AS br_fssai_no
        FROM public.companys c
        JOIN public.branch_master b ON b.br_id = ${branchId}::uuid
       WHERE c.comp_id = ${companyId}::uuid`;
        return {
            companyName: row?.comp_name ?? null,
            legalName: row?.comp_legal_name ?? null,
            companyFssai: row?.comp_fssai_no ?? null,
            carePhone: row?.comp_support_phone ?? null,
            careEmail: row?.comp_support_email ?? null,
            branchName: row?.br_name ?? null,
            branchShort: row?.br_short ?? null,
            branchAddress: row?.br_address ?? null,
            branchFssai: row?.br_fssai_no ?? null,
        };
    }
    async priceLevelShort(level) {
        const [row] = await this.prisma.$queryRaw `
      SELECT NULLIF(btrim(price_lvl_short), '') AS short FROM fixed.price_levels WHERE price_lvl_id = ${level}`;
        return row?.short ?? null;
    }
    freeze(entry, lineNo) {
        const { line, facts } = entry;
        return {
            lineNo,
            itemId: line.itemId,
            unitId: line.unitId,
            lotId: line.lotId,
            barcode: line.barcode,
            mrp: (0, sticker_rules_1.money2)(facts.mrp),
            price: (0, sticker_rules_1.money2)(facts.price),
            batchNo: line.batchNo,
            mfgDate: line.mfgDate,
            expiryDate: line.expiryDate,
            costCode: line.costCode,
            priceCode: line.priceCode,
            labels: line.labels,
            reprintOfLineId: null,
        };
    }
    copyFrozen(source, lineNo, labels, reprintOfLineId) {
        return {
            lineNo,
            itemId: source.lbjl_item_id,
            unitId: source.lbjl_unit_id,
            lotId: source.lbjl_lot_id,
            barcode: source.lbjl_barcode,
            mrp: source.lbjl_mrp === null ? null : new client_1.Prisma.Decimal(source.lbjl_mrp),
            price: source.lbjl_price === null ? null : new client_1.Prisma.Decimal(source.lbjl_price),
            batchNo: source.lbjl_batch_no,
            mfgDate: (0, sticker_rules_1.isoDay)(source.lbjl_mfg_date),
            expiryDate: (0, sticker_rules_1.isoDay)(source.lbjl_expiry_date),
            costCode: source.lbjl_cost_code,
            priceCode: source.lbjl_price_code,
            labels,
            reprintOfLineId,
            ...(source.lbjl_src_line_id ? { srcLineId: source.lbjl_src_line_id } : {}),
        };
    }
    sourceOf(job) {
        return job.lbj_src_kind === 'DOCUMENT' &&
            job.lbj_src_doc_type &&
            job.lbj_src_doc_id &&
            job.lbj_src_acc_year
            ? {
                docType: job.lbj_src_doc_type,
                docId: job.lbj_src_doc_id,
                accYear: job.lbj_src_acc_year,
                refno: job.lbj_src_refno ?? '',
            }
            : null;
    }
    async labelDocOf(source) {
        if (!source) {
            return null;
        }
        const facts = await this.docs.docLabelFacts(source);
        return { docNo: source.refno || null, docDate: facts.docDate, supplierCode: facts.supplierCode };
    }
    labelInput(entry) {
        const { line, facts } = entry;
        return {
            itemName: line.itemName,
            itemNameTa: line.itemNameTa,
            itemCode: line.itemCode,
            brand: facts.brand,
            groupName: facts.groupName,
            size: facts.size,
            colour: facts.colour,
            model: facts.model,
            unitName: line.unitName,
            barcode: line.barcode,
            mrp: facts.mrp,
            price: facts.price,
            priceLevel: facts.priceLevelShort,
            costCode: line.costCode,
            priceCode: line.priceCode,
            batchNo: line.batchNo,
            mfgDate: line.mfgDate,
            expiryDate: line.expiryDate,
            supplierCode: facts.supplierCode ?? null,
        };
    }
    frozenLabelRow(source, levelShort, shop, job, doc = null, pack = null) {
        return (0, sticker_label_row_1.labelRow)({
            itemName: source.item_name,
            itemNameTa: source.item_name_ta,
            itemCode: source.item_code,
            brand: source.brand,
            groupName: source.group_name,
            size: source.size,
            colour: source.colour,
            model: source.model,
            unitName: source.unit_name,
            barcode: source.lbjl_barcode,
            mrp: source.lbjl_mrp === null ? null : new client_1.Prisma.Decimal(source.lbjl_mrp),
            price: source.lbjl_price === null ? null : new client_1.Prisma.Decimal(source.lbjl_price),
            priceLevel: levelShort,
            costCode: source.lbjl_cost_code,
            priceCode: source.lbjl_price_code,
            batchNo: source.lbjl_batch_no,
            mfgDate: (0, sticker_rules_1.isoDay)(source.lbjl_mfg_date),
            expiryDate: (0, sticker_rules_1.isoDay)(source.lbjl_expiry_date),
            supplierCode: source.lot_supplier_id
                ? (source.supplier_code ?? null)
                : (doc?.supplierCode ?? null),
        }, shop, job, doc, pack);
    }
    async packValues(companyId, lines) {
        if (lines.length === 0) {
            return [];
        }
        const [items, law] = await Promise.all([
            (0, sticker_pack_label_1.loadPackItems)(this.prisma, lines.map((line) => line.itemId ?? '').filter(Boolean)),
            (0, sticker_pack_label_1.loadPackLaw)(this.prisma, companyId, (0, sticker_pack_label_1.istDay)()),
        ]);
        return lines.map((line) => (0, sticker_pack_label_1.packLabelValues)({
            facts: line.itemId ? items.get(line.itemId) : undefined,
            recipe: line.recipe,
            unitFactor: line.unitFactor,
            unitName: line.unitName,
            mrp: line.mrp,
            packedOn: line.packedOn,
            useBy: line.useBy,
        }, law));
    }
    packInputOf(entry, recipe) {
        return {
            itemId: entry.line.itemId,
            unitFactor: entry.facts.unitFactor ?? null,
            unitName: entry.line.unitName,
            mrp: entry.facts.mrp,
            packedOn: entry.line.mfgDate,
            useBy: entry.line.expiryDate,
            ...(recipe !== undefined ? { recipe } : {}),
        };
    }
    async frozenPackValues(companyId, lines, source) {
        const facts = await this.docs.docLineFacts(source);
        return this.packValues(companyId, lines.map((line) => {
            const made = line.lbjl_src_line_id ? facts.get(line.lbjl_src_line_id) : undefined;
            return {
                itemId: line.lbjl_item_id,
                unitFactor: line.unit_factor === null || line.unit_factor === undefined
                    ? null
                    : new client_1.Prisma.Decimal(line.unit_factor),
                unitName: line.unit_name,
                mrp: line.lbjl_mrp === null ? null : new client_1.Prisma.Decimal(line.lbjl_mrp),
                packedOn: (0, sticker_rules_1.isoDay)(line.lbjl_mfg_date),
                useBy: (0, sticker_rules_1.isoDay)(line.lbjl_expiry_date),
                ...(made ? { recipe: made.recipe } : {}),
            };
        }));
    }
};
exports.StickerJobsService = StickerJobsService;
exports.StickerJobsService = StickerJobsService = StickerJobsService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService,
        request_context_service_1.RequestContextService,
        sticker_lines_service_1.StickerLinesService,
        print_render_service_1.PrintRenderService,
        sticker_doc_source_service_1.StickerDocSourceService])
], StickerJobsService);
function testLabelBands(spec) {
    const { widthMm: w, heightMm: h, dpi } = spec;
    const dot = (dots) => (0, bar_snap_1.dotsToMm)(dots, dpi);
    const snap = (mm) => dot(Math.round((mm * dpi) / 25.4));
    const small = Math.max(4.5, Math.min(7, h * 0.24));
    const lineMm = (small / 72) * 25.4 * 1.25;
    const text = (id, x, y, width, value, size, bold = false) => ({
        kind: 'TEXT',
        id,
        x,
        y,
        w: width,
        h: (size / 72) * 25.4 * 1.3,
        value,
        font: { family: 'NotoSans', size, bold },
        align: 'left',
    });
    const elements = [
        {
            kind: 'RECT',
            id: 'frame',
            x: dot(0.5),
            y: dot(0.5),
            w: Math.max(0.1, w - dot(1)),
            h: Math.max(0.1, h - dot(1)),
            style: { stroke: '#000000', strokeWidthPt: (72 / dpi) * 1 },
        },
        text('who', 1, 0.8, w - 2, `TEST · ${spec.counter} · ${spec.printer}`, small, true),
        text('what', 1, 0.8 + lineMm, w - 2, `${dpi} dpi · ${(0, sticker_rules_1.sizeText)(w, h, spec.across) || LABEL_SIZE_TEXT_DEFAULT}`, small * 0.9),
        text('aa6', 1, 0.8 + lineMm * 2, 6, 'Aa', 6),
        text('aa8', 4.5, 0.8 + lineMm * 2, 7, 'Aa', 8),
        text('aa10', 9, 0.8 + lineMm * 2, 9, 'Aa', 10),
        {
            ...text('tamil', 15, 0.8 + lineMm * 2, Math.max(5, w - 16), 'தமிழ் எழுத்து', 7),
            font: { family: 'NotoSansTamil', size: 7 },
        },
    ];
    const ladderTop = snap(0.8 + lineMm * 2 + (10 / 72) * 25.4 * 1.3 + 0.3);
    const ladderHeight = Math.max(2, h - ladderTop - 1.2);
    let x = snap(1);
    for (let n = 1; n <= 4; n += 1) {
        for (let bar = 0; bar < 3; bar += 1) {
            elements.push({
                kind: 'RECT',
                id: `ladder${n}_${bar}`,
                x,
                y: ladderTop,
                w: dot(n),
                h: ladderHeight,
                style: { fill: '#000000' },
            });
            x += dot(2 * n);
        }
        x = snap(x + 1);
    }
    const barcodeWidth = dot(95 * 2);
    const barcodeX = snap(Math.max(x + 0.5, w - barcodeWidth - 1.5));
    elements.push({
        kind: 'BARCODE',
        id: 'ean',
        x: barcodeX,
        y: ladderTop,
        w: Math.max(barcodeWidth, w - barcodeX - 0.5),
        h: ladderHeight,
        symbology: 'ean13',
        value: '4006381333931',
        showText: true,
        moduleDots: 2,
    });
    return [
        { type: 'REPORT_HEADER', heightMm: h, elements },
    ];
}
//# sourceMappingURL=sticker-jobs.service.js.map