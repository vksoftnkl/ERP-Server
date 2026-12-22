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
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.PurchaseShortageController = exports.PurchaseShortageService = exports.CloseUndoDto = exports.CloseShortageDto = exports.OpenShortagesQueryDto = exports.ShortageReceiptCancelDto = exports.ShortageReceiptRefDto = exports.SaveShortageReceiptDto = exports.ShortageReceiptHeaderDto = exports.ShortageReceiptLineDto = exports.SHORTAGE_CLAIM_ACTIONS = exports.SHORTAGE_CLAIM_SETTLE_DOC = exports.SHR_DATE_FIELD = exports.SHORTAGE_MENU_ID = void 0;
exports.nextShortageCloseRef = nextShortageCloseRef;
const common_1 = require("@nestjs/common");
const swagger_1 = require("@nestjs/swagger");
const class_transformer_1 = require("class-transformer");
const class_validator_1 = require("class-validator");
const client_1 = require("@prisma/client");
const api_version_1 = require("../../../common/constants/api-version");
const rights_1 = require("../../../common/posting/rights");
const voucher_posting_service_1 = require("../../../common/posting/voucher-posting.service");
const request_context_service_1 = require("../../../common/request-context/request-context.service");
const prisma_service_1 = require("../../../database/prisma/prisma.service");
const stock_posting_service_1 = require("../../stocks/posting/stock-posting.service");
const purchase_errors_1 = require("../common/purchase.errors");
const purchase_claim_locks_1 = require("../common/purchase-claim-locks");
const purchase_unknown_supplier_1 = require("../common/purchase-unknown-supplier");
const save_purchase_invoice_dto_1 = require("../invoice/dto/save-purchase-invoice.dto");
const purchase_doc_helpers_1 = require("../common/purchase-doc.helpers");
const txn_date_service_1 = require("../../txn-date/txn-date.service");
const txn_date_errors_1 = require("../../txn-date/txn-date.errors");
const purchase_doc_dates_1 = require("../common/purchase-doc-dates");
exports.SHORTAGE_MENU_ID = 195;
const DOC = 'SHORTAGE_RECEIPT';
exports.SHR_DATE_FIELD = { DOC: 'header.docDate', EVENT: 'docDate', EVENT_CN: 'cnDate' };
const SOURCE_LABEL = { PURCHASE_BILL: 'purchase bill', GRN: 'GRN', PURCHASE_RETURN: 'purchase return' };
const CLOSE_DOC = 'SHORTAGE_CLOSE';
exports.SHORTAGE_CLAIM_SETTLE_DOC = 'SHORTAGE_CLAIM_SETTLEMENT';
function nextShortageCloseRef(prefix, taken) {
    let max = 0;
    for (const t of taken) {
        if (!t.startsWith(`${prefix}/X`))
            continue;
        const m = /^(\d+)$/.exec(t.slice(prefix.length + 2));
        if (m)
            max = Math.max(max, Number(m[1]));
    }
    return `${prefix}/X${max + 1}`;
}
exports.SHORTAGE_CLAIM_ACTIONS = ['CREDIT', 'SHORT_SETTLED', 'REJECTED'];
class ShortageReceiptLineDto {
    lineNo;
    shortageId;
    shortageAccYear;
    qty;
    batchNo;
    expiryDate;
    mrp;
    remarks;
    allocs;
}
exports.ShortageReceiptLineDto = ShortageReceiptLineDto;
__decorate([
    (0, swagger_1.ApiProperty)(),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(1),
    __metadata("design:type", Number)
], ShortageReceiptLineDto.prototype, "lineNo", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", String)
], ShortageReceiptLineDto.prototype, "shortageId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(9),
    __metadata("design:type", String)
], ShortageReceiptLineDto.prototype, "shortageAccYear", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ description: 'In the item\'s BASE unit (a shortage is kept in base units).' }),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(0),
    __metadata("design:type", Number)
], ShortageReceiptLineDto.prototype, "qty", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ description: 'Default: the batch the shortage\'s source line came in.' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(40),
    __metadata("design:type", String)
], ShortageReceiptLineDto.prototype, "batchNo", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)(),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsDateString)(),
    __metadata("design:type", String)
], ShortageReceiptLineDto.prototype, "expiryDate", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)(),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumber)(),
    __metadata("design:type", Number)
], ShortageReceiptLineDto.prototype, "mrp", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)(),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(250),
    __metadata("design:type", String)
], ShortageReceiptLineDto.prototype, "remarks", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ type: [save_purchase_invoice_dto_1.PurchaseAllocDto], description: 'F12: several batches / serials (qty in BASE units, Σ qty = the line qty; a serial row is qty 1). Bucket is always SALEABLE; godown default the header\'s. Omit = one row from batchNo / expiryDate / mrp.' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ValidateNested)({ each: true }),
    (0, class_transformer_1.Type)(() => save_purchase_invoice_dto_1.PurchaseAllocDto),
    __metadata("design:type", Array)
], ShortageReceiptLineDto.prototype, "allocs", void 0);
class ShortageReceiptHeaderDto {
    psrId;
    companyId;
    branchId;
    accYear;
    deviceId;
    supplierId;
    godownId;
    docDate;
    receivedAt;
    challanNo;
    receivedBy;
    supervisorId;
    remarks;
    post;
}
exports.ShortageReceiptHeaderDto = ShortageReceiptHeaderDto;
__decorate([
    (0, swagger_1.ApiPropertyOptional)(),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", String)
], ShortageReceiptHeaderDto.prototype, "psrId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", String)
], ShortageReceiptHeaderDto.prototype, "companyId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", String)
], ShortageReceiptHeaderDto.prototype, "branchId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(9),
    __metadata("design:type", String)
], ShortageReceiptHeaderDto.prototype, "accYear", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", String)
], ShortageReceiptHeaderDto.prototype, "deviceId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", String)
], ShortageReceiptHeaderDto.prototype, "supplierId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", String)
], ShortageReceiptHeaderDto.prototype, "godownId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    (0, class_validator_1.IsDateString)(),
    __metadata("design:type", String)
], ShortageReceiptHeaderDto.prototype, "docDate", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ description: 'When the goods came (date-time, ISO 8601 with offset). Default: now on the first save, then kept. Composed onto docDate\'s BUSINESS day at its IST time of day (txn date rule P2-2), never after now.' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsDateString)(),
    __metadata("design:type", String)
], ShortageReceiptHeaderDto.prototype, "receivedAt", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)(),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(60),
    __metadata("design:type", String)
], ShortageReceiptHeaderDto.prototype, "challanNo", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ description: 'The loadmen (employees, dd 72).' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.IsUUID)('all', { each: true }),
    __metadata("design:type", Array)
], ShortageReceiptHeaderDto.prototype, "receivedBy", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ nullable: true, description: 'The supervisor (an employee, public.employee_master.emp_id → psr_supervisor_id; get: header.supervisorName). Omit = keep the saved one; null = clear.' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", Object)
], ShortageReceiptHeaderDto.prototype, "supervisorId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)(),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(500),
    __metadata("design:type", String)
], ShortageReceiptHeaderDto.prototype, "remarks", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)(),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], ShortageReceiptHeaderDto.prototype, "post", void 0);
class SaveShortageReceiptDto {
    header;
    lines;
}
exports.SaveShortageReceiptDto = SaveShortageReceiptDto;
__decorate([
    (0, swagger_1.ApiProperty)({ type: ShortageReceiptHeaderDto }),
    (0, class_validator_1.ValidateNested)(),
    (0, class_transformer_1.Type)(() => ShortageReceiptHeaderDto),
    __metadata("design:type", ShortageReceiptHeaderDto)
], SaveShortageReceiptDto.prototype, "header", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ type: [ShortageReceiptLineDto] }),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayMinSize)(1),
    (0, class_validator_1.ValidateNested)({ each: true }),
    (0, class_transformer_1.Type)(() => ShortageReceiptLineDto),
    __metadata("design:type", Array)
], SaveShortageReceiptDto.prototype, "lines", void 0);
class ShortageReceiptRefDto {
    psrId;
    accYear;
}
exports.ShortageReceiptRefDto = ShortageReceiptRefDto;
__decorate([
    (0, swagger_1.ApiProperty)(),
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", String)
], ShortageReceiptRefDto.prototype, "psrId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(9),
    __metadata("design:type", String)
], ShortageReceiptRefDto.prototype, "accYear", void 0);
class ShortageReceiptCancelDto extends ShortageReceiptRefDto {
    reason;
}
exports.ShortageReceiptCancelDto = ShortageReceiptCancelDto;
__decorate([
    (0, swagger_1.ApiProperty)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(250),
    __metadata("design:type", String)
], ShortageReceiptCancelDto.prototype, "reason", void 0);
class OpenShortagesQueryDto {
    companyId;
    branchId;
    supplierId;
    all;
}
exports.OpenShortagesQueryDto = OpenShortagesQueryDto;
__decorate([
    (0, swagger_1.ApiProperty)(),
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", String)
], OpenShortagesQueryDto.prototype, "companyId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", String)
], OpenShortagesQueryDto.prototype, "branchId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)(),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", String)
], OpenShortagesQueryDto.prototype, "supplierId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ description: 'Also rows with nothing open (history).' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsIn)(['true', 'false']),
    __metadata("design:type", String)
], OpenShortagesQueryDto.prototype, "all", void 0);
class CloseShortageDto {
    shortageId;
    accYear;
    closeAccYear;
    deviceId;
    kind;
    partyId;
    claimAgainst;
    qty;
    cnNo;
    cnDate;
    docDate;
    reason;
}
exports.CloseShortageDto = CloseShortageDto;
__decorate([
    (0, swagger_1.ApiProperty)(),
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", String)
], CloseShortageDto.prototype, "shortageId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(9),
    __metadata("design:type", String)
], CloseShortageDto.prototype, "accYear", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ description: 'The close row\'s own year (default: the year holding docDate; txn date rule P2-2 Q2).' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(9),
    __metadata("design:type", String)
], CloseShortageDto.prototype, "closeAccYear", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", String)
], CloseShortageDto.prototype, "deviceId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ enum: ['SUPPLIER_CN', 'CLAIM', 'WRITE_OFF'], description: 'CLAIM: on a transporter / insurer (partyId) — Dr Claim receivable / Cr Shortage receivable (+ the GST parked or claimed), like a supplier CN but the money is due from that party.' }),
    (0, class_validator_1.IsIn)(['SUPPLIER_CN', 'CLAIM', 'WRITE_OFF']),
    __metadata("design:type", String)
], CloseShortageDto.prototype, "kind", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ description: 'CLAIM: the transporter / insurer ledger (acc_ledger_master.led_id).' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", String)
], CloseShortageDto.prototype, "partyId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ enum: ['TRANSPORTER', 'INSURER'], description: 'CLAIM: who the party is (kept in the reason text).' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsIn)(['TRANSPORTER', 'INSURER']),
    __metadata("design:type", String)
], CloseShortageDto.prototype, "claimAgainst", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ description: 'Base units; default the whole open qty.' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(0),
    __metadata("design:type", Number)
], CloseShortageDto.prototype, "qty", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)(),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(60),
    __metadata("design:type", String)
], CloseShortageDto.prototype, "cnNo", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)(),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsDateString)(),
    __metadata("design:type", String)
], CloseShortageDto.prototype, "cnDate", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ description: 'The close date (default: the shop\'s business day; txn date rule P2-2).' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsDateString)(),
    __metadata("design:type", String)
], CloseShortageDto.prototype, "docDate", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)(),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(250),
    __metadata("design:type", String)
], CloseShortageDto.prototype, "reason", void 0);
class CloseUndoDto {
    closeId;
    accYear;
    reason;
}
exports.CloseUndoDto = CloseUndoDto;
__decorate([
    (0, swagger_1.ApiProperty)(),
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", String)
], CloseUndoDto.prototype, "closeId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(9),
    __metadata("design:type", String)
], CloseUndoDto.prototype, "accYear", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(250),
    __metadata("design:type", String)
], CloseUndoDto.prototype, "reason", void 0);
let PurchaseShortageService = class PurchaseShortageService {
    prisma;
    ctx;
    vouchers;
    stockPosting;
    txnDate;
    constructor(prisma, ctx, vouchers, stockPosting, txnDate) {
        this.prisma = prisma;
        this.ctx = ctx;
        this.vouchers = vouchers;
        this.stockPosting = stockPosting;
        this.txnDate = txnDate;
    }
    async shortageSources(db, shortageIds) {
        const ids = [...new Set(shortageIds)];
        if (!ids.length)
            return [];
        const rows = await db.$queryRaw `
      SELECT DISTINCT s.psh_src_doc_type AS t, COALESCE(pi.pi_refno, g.grn_refno, r.pr_refno, s.psh_src_doc_refno) AS ref,
             to_char(COALESCE(pi.pi_doc_date, g.grn_doc_date, r.pr_doc_date), 'YYYY-MM-DD') AS d
        FROM purchase.pur_shortage s
        LEFT JOIN purchase.pur_invoice pi ON s.psh_src_doc_type = 'PURCHASE_BILL' AND pi.pi_id = s.psh_src_doc_id AND pi.pi_acc_year = s.psh_src_doc_year
        LEFT JOIN purchase.pur_grn g ON s.psh_src_doc_type = 'GRN' AND g.grn_id = s.psh_src_doc_id AND g.grn_acc_year = s.psh_src_doc_year
        LEFT JOIN purchase.pur_return r ON s.psh_src_doc_type = 'PURCHASE_RETURN' AND r.pr_id = s.psh_src_doc_id AND r.pr_acc_year = s.psh_src_doc_year
       WHERE s.psh_id = ANY(${ids}::uuid[]) AND NOT s.psh_is_deleted`;
        return rows.filter((r) => r.d).map((r) => ({ date: r.d, label: SOURCE_LABEL[r.t] ?? 'document', ref: (r.ref ?? '').trim() }));
    }
    async lockedDraft(tx, psrId, accYear) {
        await tx.$queryRaw `SELECT psr_id FROM purchase.pur_shortage_receipt WHERE psr_id = ${psrId}::uuid AND psr_acc_year = ${accYear}::bpchar FOR UPDATE`;
        const cur = await tx.purShortageReceipt.findFirst({ where: { psrId, psrAccYear: accYear, psrIsDeleted: false } });
        if (!cur)
            (0, purchase_errors_1.purNotFound)(`Shortage receipt ${psrId} not found`);
        if (cur.psrStatus !== 'DRAFT')
            (0, purchase_errors_1.purConflict)(`${cur.psrRefno} is ${cur.psrStatus} — only a draft can be edited.`, purchase_errors_1.PUR.NOT_DRAFT, 'psrId');
        return cur;
    }
    async assertStoredDraftDates(tx, psrId, accYear, actor) {
        const [s] = await tx.$queryRaw `
      SELECT psr_status AS status, psr_company_id AS company_id, psr_branch_id AS branch_id, to_char(psr_doc_date, 'YYYY-MM-DD') AS doc
        FROM purchase.pur_shortage_receipt WHERE psr_id = ${psrId}::uuid AND psr_acc_year = ${accYear}::bpchar AND NOT psr_is_deleted FOR UPDATE`;
        if (!s || s.status !== 'DRAFT')
            return;
        const lines = await tx.$queryRaw `
      SELECT psri_shortage_id AS id FROM purchase.pur_shortage_receipt_item WHERE psri_psr_id = ${psrId}::uuid AND psri_acc_year = ${accYear}::bpchar AND NOT psri_is_deleted`;
        const refusals = await (0, purchase_doc_dates_1.docDateRefusals)(this.txnDate, tx, {
            companyId: s.company_id, branchId: s.branch_id, accYear, userId: actor, docDate: s.doc, docField: exports.SHR_DATE_FIELD.DOC, mode: 'NEW',
            sources: await this.shortageSources(tx, lines.map((l) => l.id)), party: await (0, purchase_doc_dates_1.storedMfgDates)(tx, DOC, psrId, accYear, 'SHORTAGE_RECEIPT'),
        });
        if (refusals.length)
            (0, txn_date_errors_1.throwTxnDate)(refusals);
    }
    actor() {
        const u = this.ctx.getUserId();
        if (!u)
            (0, purchase_errors_1.purRefuse)('No signed-in user on the request.', 'PUR_NO_USER', 'userId', 401);
        return u;
    }
    rules() { return (0, purchase_doc_helpers_1.stockRules)('IN', DOC, 'Shortage Receipt', 'PURCHASE', purchase_doc_helpers_1.TxnStatusDocType.SHORTAGE_RECEIPT); }
    async facts(db, ids, exceptPsrId, postedOnly = false) {
        if (!ids.length)
            return new Map();
        const live = postedOnly ? client_1.Prisma.sql `r.psr_status = 'POSTED'` : client_1.Prisma.sql `r.psr_status <> 'CANCELLED'`;
        const rows = await db.$queryRaw `
      SELECT s.psh_id, s.psh_acc_year, s.psh_company_id, s.psh_branch_id, s.psh_supplier_id, s.psh_item_id, s.psh_reason, s.psh_src_doc_refno,
             s.psh_src_doc_type, s.psh_src_item_id, s.psh_qty_base, COALESCE(s.psh_value, 0) AS value, COALESCE(s.psh_gst_pending, 0) AS gst,
             COALESCE(s.psh_origin_cost_rate, 0) AS origin_rate,
             COALESCE(pii.pii_cgst_amt, pri.pri_cgst_amt, 0) AS cgst, COALESCE(pii.pii_sgst_amt, pri.pri_sgst_amt, 0) AS sgst,
             COALESCE(pii.pii_igst_amt, pri.pri_igst_amt, 0) AS igst, COALESCE(pii.pii_cess_amt, pri.pri_cess_amt, 0) AS cess,
             COALESCE(pii.pii_tax_id, pri.pri_tax_id) AS tax_id,
             COALESCE(pii.pii_billed_qty * pii.pii_to_base_factor, pri.pri_qty * pri.pri_to_base_factor) AS src_base_qty,
             COALESCE(pii.pii_base_uom_id, gri.gri_base_uom_id, pri.pri_base_uom_id) AS base_uom, COALESCE(pii.pii_hsn_code, gri.gri_hsn_code, pri.pri_hsn_code) AS hsn,
             COALESCE((SELECT SUM(i.psri_qty * i.psri_to_base_factor) FROM purchase.pur_shortage_receipt_item i JOIN purchase.pur_shortage_receipt r ON r.psr_id = i.psri_psr_id AND r.psr_acc_year = i.psri_acc_year
                        WHERE i.psri_shortage_id = s.psh_id AND NOT i.psri_is_deleted AND NOT r.psr_is_deleted AND ${live}
                          AND (${exceptPsrId ?? null}::uuid IS NULL OR r.psr_id <> ${exceptPsrId ?? null}::uuid)), 0) AS received,
             COALESCE((SELECT SUM(i.psri_value) FROM purchase.pur_shortage_receipt_item i JOIN purchase.pur_shortage_receipt r ON r.psr_id = i.psri_psr_id AND r.psr_acc_year = i.psri_acc_year
                        WHERE i.psri_shortage_id = s.psh_id AND NOT i.psri_is_deleted AND NOT r.psr_is_deleted AND r.psr_status = 'POSTED'), 0) AS rcv_value,
             COALESCE((SELECT SUM(i.psri_gst_released) FROM purchase.pur_shortage_receipt_item i JOIN purchase.pur_shortage_receipt r ON r.psr_id = i.psri_psr_id AND r.psr_acc_year = i.psri_acc_year
                        WHERE i.psri_shortage_id = s.psh_id AND NOT i.psri_is_deleted AND NOT r.psr_is_deleted AND r.psr_status = 'POSTED'), 0) AS rcv_gst,
             COALESCE((SELECT SUM(c.psc_qty_base) FROM purchase.pur_shortage_close c WHERE c.psc_shortage_id = s.psh_id AND NOT c.psc_is_deleted), 0) AS closed,
             COALESCE((SELECT SUM(c.psc_amount) FROM purchase.pur_shortage_close c WHERE c.psc_shortage_id = s.psh_id AND NOT c.psc_is_deleted), 0) AS cls_amount,
             a.pia_batch_no AS batch_no, a.pia_expiry_date AS expiry, a.pia_mrp AS mrp
        FROM purchase.pur_shortage s
        -- the bill line whose GST is pending: the line that opened it, or the bill that adopted a GRN challan short (R3)
        LEFT JOIN purchase.pur_invoice_item pii ON pii.pii_id = COALESCE(s.psh_bill_item_id, CASE WHEN s.psh_src_doc_type = 'PURCHASE_BILL' THEN s.psh_src_item_id END)
              AND pii.pii_acc_year = COALESCE(s.psh_bill_doc_year, s.psh_src_doc_year)
        LEFT JOIN purchase.pur_grn_item gri ON s.psh_src_doc_type = 'GRN' AND gri.gri_id = s.psh_src_item_id AND gri.gri_acc_year = s.psh_src_doc_year
        LEFT JOIN purchase.pur_return_item pri ON s.psh_src_doc_type = 'PURCHASE_RETURN' AND pri.pri_id = s.psh_src_item_id AND pri.pri_acc_year = s.psh_src_doc_year
        LEFT JOIN LATERAL (SELECT x.pia_batch_no, x.pia_expiry_date, x.pia_mrp FROM purchase.pur_item_alloc x
                            WHERE x.pia_line_id = s.psh_src_item_id AND NOT x.pia_is_deleted ORDER BY x.pia_row_no LIMIT 1) a ON true
       WHERE s.psh_id = ANY(${ids}::uuid[]) AND NOT s.psh_is_deleted`;
        const out = new Map();
        for (const r of rows) {
            const qtyBase = (0, purchase_doc_helpers_1.D)(r.psh_qty_base), value = (0, purchase_doc_helpers_1.D)(r.value);
            const reason = r.psh_reason;
            const srcBase = (0, purchase_doc_helpers_1.D)(r.src_base_qty);
            const share = (v) => (srcBase.isZero() ? purchase_doc_helpers_1.ZERO : (0, purchase_doc_helpers_1.D)(v).times(qtyBase).dividedBy(srcBase));
            const raw = [['INPUT_CGST', r.cgst], ['INPUT_SGST', r.sgst], ['INPUT_IGST', r.igst], ['INPUT_CESS', r.cess]]
                .map(([role, v]) => ({ role: role, amt: share(v), taxId: r.tax_id ?? null }))
                .filter((h) => h.amt.greaterThan(0));
            const parked = (0, purchase_doc_helpers_1.D)(r.gst);
            const gstPending = reason === 'SHORT_BILL' || (reason === 'REPLACE' && parked.greaterThan(0));
            const gst = gstPending ? parked : reason === 'REPLACE' ? (0, purchase_doc_helpers_1.r2)(raw.reduce((s, h) => s.plus(h.amt), purchase_doc_helpers_1.ZERO)) : purchase_doc_helpers_1.ZERO;
            const rawTotal = raw.reduce((s, h) => s.plus(h.amt), purchase_doc_helpers_1.ZERO);
            let given = purchase_doc_helpers_1.ZERO;
            const heads = raw.map((h, k) => {
                const amt = k === raw.length - 1 ? gst.minus(given) : (0, purchase_doc_helpers_1.r2)(rawTotal.isZero() ? purchase_doc_helpers_1.ZERO : gst.times(h.amt).dividedBy(rawTotal));
                given = given.plus(amt);
                return { ...h, amt };
            }).filter((h) => !h.amt.isZero());
            const received = (0, purchase_doc_helpers_1.D)(r.received), closed = (0, purchase_doc_helpers_1.D)(r.closed);
            const clsAmount = (0, purchase_doc_helpers_1.D)(r.cls_amount);
            const clsGst = qtyBase.isZero() ? purchase_doc_helpers_1.ZERO : (0, purchase_doc_helpers_1.r2)(gst.times(closed).dividedBy(qtyBase));
            out.set(r.psh_id, {
                id: r.psh_id, accYear: r.psh_acc_year, companyId: r.psh_company_id, branchId: r.psh_branch_id,
                supplierId: r.psh_supplier_id, itemId: r.psh_item_id, reason, srcRefno: r.psh_src_doc_refno ?? null,
                qtyBase, value, gst, heads, inter: heads.some((h) => h.role === 'INPUT_IGST'), gstPending,
                costRate: value.greaterThan(0) && qtyBase.greaterThan(0) ? value.dividedBy(qtyBase).toDecimalPlaces(6) : (0, purchase_doc_helpers_1.D)(r.origin_rate),
                baseUomId: r.base_uom, hsn: r.hsn ?? null,
                received, closed, open: qtyBase.minus(received).minus(closed),
                valueUsed: (0, purchase_doc_helpers_1.D)(r.rcv_value).plus(clsAmount.minus(clsGst)), gstUsed: (0, purchase_doc_helpers_1.D)(r.rcv_gst).plus(clsGst),
                batchNo: r.batch_no ?? null, expiry: r.expiry ?? null, mrp: r.mrp ?? null,
            });
        }
        return out;
    }
    piece(f, q) {
        const last = q.equals(f.open);
        const value = last ? f.value.minus(f.valueUsed) : (0, purchase_doc_helpers_1.r2)(f.value.times(q).dividedBy(f.qtyBase));
        const gst = last ? f.gst.minus(f.gstUsed) : (0, purchase_doc_helpers_1.r2)(f.gst.times(q).dividedBy(f.qtyBase));
        let given = purchase_doc_helpers_1.ZERO;
        const total = f.heads.reduce((s, h) => s.plus(h.amt), purchase_doc_helpers_1.ZERO);
        const heads = f.heads.map((h, k) => {
            const amt = k === f.heads.length - 1 ? gst.minus(given) : (0, purchase_doc_helpers_1.r2)(total.isZero() ? purchase_doc_helpers_1.ZERO : gst.times(h.amt).dividedBy(total));
            given = given.plus(amt);
            return { ...h, amt };
        }).filter((h) => !h.amt.isZero());
        return { value: value.isNegative() ? purchase_doc_helpers_1.ZERO : value, gst: gst.isNegative() ? purchase_doc_helpers_1.ZERO : gst, heads };
    }
    async open(q) {
        const ids = await this.prisma.$queryRaw `
      SELECT s.psh_id AS id FROM purchase.pur_shortage s
       WHERE s.psh_company_id = ${q.companyId}::uuid AND s.psh_branch_id = ${q.branchId}::uuid AND NOT s.psh_is_deleted
         AND (${q.supplierId ?? null}::uuid IS NULL OR s.psh_supplier_id = ${q.supplierId ?? null}::uuid)
       ORDER BY s.psh_created_on`;
        const facts = await this.facts(this.prisma, ids.map((i) => i.id));
        const live = [...facts.values()].filter((f) => q.all === 'true' || f.open.greaterThan(0));
        const names = await (0, purchase_doc_helpers_1.unitNames)(this.prisma, live.map((f) => f.baseUomId));
        const sups = await this.prisma.$queryRaw `
      SELECT sup_id, sup_name FROM purchase.suppliers WHERE sup_id = ANY(${[...new Set(live.map((f) => f.supplierId))]}::uuid[])`;
        const supName = new Map(sups.map((s) => [s.sup_id, s.sup_name]));
        const meta = live.length ? await this.prisma.$queryRaw `
      SELECT s.psh_id AS id, s.psh_src_doc_type AS src_type, s.psh_src_doc_id AS src_id,
             COALESCE(pi.pi_doc_date, g.grn_doc_date, pr.pr_doc_date) AS src_date,
             COALESCE(sii.pii_line_no, sgi.gri_line_no, sri.pri_line_no) AS src_line_no,
             (current_date - COALESCE(pi.pi_doc_date, g.grn_doc_date, pr.pr_doc_date))::int AS age,
             COALESCE((SELECT SUM(c.psc_qty_base) FROM purchase.pur_shortage_close c WHERE c.psc_shortage_id = s.psh_id AND c.psc_kind = 'SUPPLIER_CN' AND NOT c.psc_is_deleted), 0) AS cn_qty,
             COALESCE((SELECT SUM(c.psc_qty_base) FROM purchase.pur_shortage_close c WHERE c.psc_shortage_id = s.psh_id AND c.psc_kind = 'CLAIM' AND NOT c.psc_is_deleted), 0) AS claim_qty,
             COALESCE((SELECT SUM(c.psc_qty_base) FROM purchase.pur_shortage_close c WHERE c.psc_shortage_id = s.psh_id AND c.psc_kind = 'WRITE_OFF' AND NOT c.psc_is_deleted), 0) AS wo_qty,
             la.psc_id AS last_id, la.psc_acc_year AS last_year, la.psc_kind AS last_kind, la.psc_qty_base AS last_qty, la.psc_amount AS last_amount,
             la.psc_cn_no AS last_cn, la.psc_party_id AS last_party, la.led_name AS last_party_name, la.psc_reason AS last_reason, la.psc_created_on AS last_on
        FROM purchase.pur_shortage s
        LEFT JOIN purchase.pur_invoice pi ON s.psh_src_doc_type = 'PURCHASE_BILL' AND pi.pi_id = s.psh_src_doc_id AND pi.pi_acc_year = s.psh_src_doc_year
        LEFT JOIN purchase.pur_grn g ON s.psh_src_doc_type = 'GRN' AND g.grn_id = s.psh_src_doc_id AND g.grn_acc_year = s.psh_src_doc_year
        LEFT JOIN purchase.pur_return pr ON s.psh_src_doc_type = 'PURCHASE_RETURN' AND pr.pr_id = s.psh_src_doc_id AND pr.pr_acc_year = s.psh_src_doc_year
        LEFT JOIN purchase.pur_invoice_item sii ON s.psh_src_doc_type = 'PURCHASE_BILL' AND sii.pii_id = s.psh_src_item_id AND sii.pii_acc_year = s.psh_src_doc_year
        LEFT JOIN purchase.pur_grn_item sgi ON s.psh_src_doc_type = 'GRN' AND sgi.gri_id = s.psh_src_item_id AND sgi.gri_acc_year = s.psh_src_doc_year
        LEFT JOIN purchase.pur_return_item sri ON s.psh_src_doc_type = 'PURCHASE_RETURN' AND sri.pri_id = s.psh_src_item_id AND sri.pri_acc_year = s.psh_src_doc_year
        LEFT JOIN LATERAL (
          SELECT c.psc_id, c.psc_acc_year, c.psc_kind, c.psc_qty_base, c.psc_amount, c.psc_cn_no, c.psc_party_id, l.led_name, c.psc_reason, c.psc_created_on
            FROM purchase.pur_shortage_close c LEFT JOIN accounts.acc_ledger_master l ON l.led_id = c.psc_party_id
           WHERE c.psc_shortage_id = s.psh_id AND NOT c.psc_is_deleted AND c.psc_reversal_of_id IS NULL
             AND NOT EXISTS (SELECT 1 FROM purchase.pur_shortage_close u WHERE u.psc_reversal_of_id = c.psc_id AND NOT u.psc_is_deleted)
           ORDER BY c.psc_created_on DESC LIMIT 1) la ON true
       WHERE s.psh_id = ANY(${live.map((f) => f.id)}::uuid[])` : [];
        const metaOf = new Map(meta.map((m) => [m.id, m]));
        const WHY = { SHORT_BILL: 'Short on bill', SHORT_CHALLAN: 'Short vs challan', REPLACE: 'Replace' };
        return (0, purchase_doc_helpers_1.jsonSafe)(live.map((f) => {
            const m = metaOf.get(f.id) ?? {};
            return {
                shortageId: f.id, accYear: f.accYear, supplierId: f.supplierId, supplierName: supName.get(f.supplierId) ?? null, itemId: f.itemId,
                ...names.get(f.baseUomId), uomId: f.baseUomId, reason: f.reason, reasonText: WHY[f.reason] ?? f.reason, srcRefno: f.srcRefno,
                srcDocType: m.src_type ?? null, srcDocId: m.src_id ?? null, srcDocDate: m.src_date ?? null, srcLineNo: m.src_line_no ?? null, ageDays: m.age ?? null,
                qtyBase: f.qtyBase, received: f.received, closed: f.closed, closedByCn: m.cn_qty ?? 0, closedByClaim: m.claim_qty ?? 0, writtenOffQty: m.wo_qty ?? 0,
                openQty: f.open, value: f.value, gst: f.gst, openValue: f.value.minus(f.valueUsed), openGst: f.gst.minus(f.gstUsed), costRate: f.costRate,
                gstPending: f.gstPending,
                batchNo: f.batchNo, expiryDate: f.expiry, mrp: f.mrp,
                status: !f.open.greaterThan(0) ? 'CLOSED' : f.received.plus(f.closed).greaterThan(0) ? 'PART' : 'OPEN',
                lastAction: m.last_id ? { closeId: m.last_id, accYear: m.last_year, kind: m.last_kind, qty: m.last_qty, amount: m.last_amount, cnNo: m.last_cn,
                    partyId: m.last_party, partyName: m.last_party_name, reason: m.last_reason, on: m.last_on } : null,
            };
        }));
    }
    async save(dto) {
        const actor = this.actor();
        const h = dto.header;
        const id = await this.prisma.$transaction(async (tx) => {
            await (0, purchase_unknown_supplier_1.assertNotUnknownSupplier)(tx, [{ id: h.supplierId, field: 'header.supplierId' }]);
            const cur = h.psrId ? await this.lockedDraft(tx, h.psrId, h.accYear) : null;
            if (cur)
                await (0, purchase_doc_helpers_1.refuseOtherBranchResave)(tx, { companyId: cur.psrCompanyId, branchId: cur.psrBranchId, refno: cur.psrRefno }, h);
            const dateRefusals = await (0, purchase_doc_dates_1.docDateRefusals)(this.txnDate, tx, {
                companyId: cur?.psrCompanyId ?? h.companyId, branchId: cur?.psrBranchId ?? h.branchId, accYear: h.accYear, userId: actor,
                docDate: h.docDate.slice(0, 10), docField: exports.SHR_DATE_FIELD.DOC, mode: 'NEW',
                sources: await this.shortageSources(tx, dto.lines.map((l) => l.shortageId)), party: (0, purchase_doc_dates_1.mfgPartyDates)(dto.lines),
            });
            if (dateRefusals.length)
                (0, txn_date_errors_1.throwTxnDate)(dateRefusals);
            const facts = await this.facts(tx, dto.lines.map((l) => l.shortageId), h.psrId);
            const want = new Map();
            const problems = [];
            dto.lines.forEach((l, i) => {
                if (l.allocs?.length) {
                    const sum = l.allocs.reduce((t, a) => t.plus((0, purchase_doc_helpers_1.D)(a.qty)).plus((0, purchase_doc_helpers_1.D)(a.freeQty)), purchase_doc_helpers_1.ZERO);
                    if (!sum.equals((0, purchase_doc_helpers_1.D)(l.qty)))
                        problems.push({ field: `lines.${i}.allocs`, code: purchase_errors_1.PUR.ALLOC_SUM_MISMATCH, message: `Line ${l.lineNo}: the batch / serial rows add up to ${sum}, it must be ${l.qty}` });
                    l.allocs.forEach((a, k) => {
                        if (a.bucket && a.bucket !== 'SALEABLE')
                            problems.push({ field: `lines.${i}.allocs.${k}.bucket`, code: purchase_errors_1.PUR.QTY_INVALID, message: `Line ${l.lineNo}: a shortage comes in as saleable goods` });
                        if (a.serialNo?.trim() && !(0, purchase_doc_helpers_1.D)(a.qty).plus((0, purchase_doc_helpers_1.D)(a.freeQty)).equals(1))
                            problems.push({ field: `lines.${i}.allocs.${k}.qty`, code: purchase_errors_1.PUR.SERIAL_COUNT, message: `Line ${l.lineNo}: a serial row is one piece` });
                    });
                }
                const f = facts.get(l.shortageId);
                if (!f) {
                    problems.push({ field: `lines.${i}.shortageId`, code: purchase_errors_1.PUR.NOT_FOUND, message: `Line ${l.lineNo}: that shortage is not open` });
                    return;
                }
                if (f.supplierId !== h.supplierId)
                    problems.push({ field: `lines.${i}.shortageId`, code: purchase_errors_1.PUR.QTY_INVALID, message: `Line ${l.lineNo}: that shortage is another supplier's` });
                if (f.branchId !== h.branchId)
                    problems.push({ field: `lines.${i}.shortageId`, code: purchase_errors_1.PUR.QTY_INVALID, message: `Line ${l.lineNo}: that shortage is another branch's` });
                if (!(0, purchase_doc_helpers_1.D)(l.qty).greaterThan(0))
                    problems.push({ field: `lines.${i}.qty`, code: purchase_errors_1.PUR.QTY_INVALID, message: `Line ${l.lineNo}: nothing received` });
                want.set(l.shortageId, (want.get(l.shortageId) ?? purchase_doc_helpers_1.ZERO).plus((0, purchase_doc_helpers_1.D)(l.qty)));
            });
            for (const [sid, q] of want) {
                const f = facts.get(sid);
                if (f && q.greaterThan(f.open))
                    problems.push({ field: 'lines', code: 'PUR_SHORTAGE_QTY_EXCEEDS', message: `${f.srcRefno ?? 'Shortage'}: ${q} received, only ${f.open} is short` });
            }
            if (h.supervisorId) {
                const [e] = await tx.$queryRaw `SELECT count(*) AS n FROM public.employee_master WHERE emp_id = ${h.supervisorId}::uuid`;
                if (!Number(e?.n))
                    problems.push({ field: 'header.supervisorId', code: 'PUR_SUPERVISOR_NOT_FOUND', message: 'That supervisor is not an employee' });
            }
            if (problems.length)
                (0, purchase_errors_1.purRefuseMany)(problems[0].message, problems);
            let psrId = h.psrId ?? null;
            let slno, refno, isNew = false;
            let receivedAt = h.receivedAt ? new Date(h.receivedAt) : new Date();
            if (psrId && cur) {
                slno = cur.psrSlno;
                refno = cur.psrRefno;
                if (!h.receivedAt && cur.psrReceivedAt)
                    receivedAt = cur.psrReceivedAt;
                await tx.purItemAlloc.deleteMany({ where: { piaDocType: DOC, piaDocId: psrId, piaAccYear: h.accYear } });
                await tx.purShortageReceiptItem.deleteMany({ where: { psriPsrId: psrId, psriAccYear: h.accYear } });
            }
            else {
                ({ slno, refno } = await (0, purchase_doc_helpers_1.allocateDocNumber)(tx, 'SHR', h.companyId, h.branchId, h.accYear, h.deviceId));
                isNew = true;
            }
            const rc = await (0, purchase_doc_dates_1.receivedAtClock)(tx, { companyId: cur?.psrCompanyId ?? h.companyId, branchId: cur?.psrBranchId ?? h.branchId });
            receivedAt = (0, purchase_doc_dates_1.receivedAtOnDocDate)(h.docDate, receivedAt, rc.cutoff, rc.now);
            const total = dto.lines.reduce((s, l) => s.plus((0, purchase_doc_helpers_1.r2)((0, purchase_doc_helpers_1.D)(l.qty).times(facts.get(l.shortageId).costRate))), purchase_doc_helpers_1.ZERO);
            const data = {
                psrCompanyId: h.companyId, psrBranchId: h.branchId, psrAccYear: h.accYear, psrDeviceId: cur?.psrDeviceId ?? h.deviceId, psrSlno: slno, psrRefno: refno,
                psrDocDate: (0, purchase_doc_helpers_1.dateOf)(h.docDate), psrSupplierId: h.supplierId, psrGodownId: h.godownId, psrReceivedAt: receivedAt, psrChallanNo: h.challanNo ?? null,
                psrReceivedBy: h.receivedBy ?? [], psrValue: total, psrRemarks: h.remarks ?? null, psrStatus: 'DRAFT',
                ...(h.supervisorId !== undefined ? { psrSupervisorId: h.supervisorId } : {}),
            };
            if (isNew)
                psrId = (await tx.purShortageReceipt.create({ data: { ...data, psrCreatedBy: actor }, select: { psrId: true } })).psrId;
            else
                await tx.purShortageReceipt.update({ where: { psrId_psrAccYear: { psrId: psrId, psrAccYear: h.accYear } }, data: { ...data, psrModifiedBy: actor, psrModifiedOn: new Date(), psrRevisionNo: { increment: 1 } } });
            for (const l of dto.lines) {
                const f = facts.get(l.shortageId);
                const row = await tx.purShortageReceiptItem.create({ data: {
                        psriPsrId: psrId, psriCompanyId: h.companyId, psriBranchId: h.branchId, psriAccYear: h.accYear, psriLineNo: l.lineNo,
                        psriShortageId: f.id, psriShortageAccYear: f.accYear, psriItemId: f.itemId, psriUomId: f.baseUomId, psriBaseUomId: f.baseUomId, psriToBaseFactor: (0, purchase_doc_helpers_1.D)(1),
                        psriHsnCode: f.hsn, psriQty: (0, purchase_doc_helpers_1.D)(l.qty), psriCostRate: f.costRate, psriValue: (0, purchase_doc_helpers_1.r2)((0, purchase_doc_helpers_1.D)(l.qty).times(f.costRate)), psriGstReleased: purchase_doc_helpers_1.ZERO,
                        psriRemarks: l.remarks ?? null, psriCreatedBy: actor,
                    }, select: { psriId: true } });
                const rows = l.allocs?.length ? l.allocs : [{ batchNo: l.batchNo, expiryDate: l.expiryDate, mrp: l.mrp, qty: l.qty }];
                let k = 0;
                for (const a of rows) {
                    await tx.purItemAlloc.create({ data: {
                            piaCompanyId: h.companyId, piaBranchId: h.branchId, piaAccYear: h.accYear, piaDocType: DOC, piaDocId: psrId, piaLineId: row.psriId, piaRowNo: ++k,
                            piaGodownId: a.godownId ?? h.godownId, piaBucket: 'SALEABLE', piaBatchNo: (a.batchNo ?? f.batchNo)?.trim() || null,
                            piaMfgDate: (0, purchase_doc_helpers_1.dateOf)(a.mfgDate), piaExpiryDate: a.expiryDate ? (0, purchase_doc_helpers_1.dateOf)(a.expiryDate) : f.expiry, piaMrp: a.mrp ?? f.mrp,
                            piaSerialNo: a.serialNo?.trim() || null, piaWarrantyTo: (0, purchase_doc_helpers_1.dateOf)(a.warrantyTo),
                            piaQty: (0, purchase_doc_helpers_1.D)(a.qty).plus((0, purchase_doc_helpers_1.D)(a.freeQty)), piaFreeQty: purchase_doc_helpers_1.ZERO, piaCreatedBy: actor,
                        } });
                }
            }
            if (isNew)
                await (0, purchase_doc_helpers_1.statusLog)(tx, { companyId: h.companyId, branchId: h.branchId, accYear: h.accYear, docType: purchase_doc_helpers_1.TxnStatusDocType.SHORTAGE_RECEIPT, docId: psrId, refno, event: purchase_doc_helpers_1.TxnStatusEvent.CREATED, from: null, to: 'DRAFT', actor, deviceId: h.deviceId });
            if (h.post)
                await this.postInTx(tx, psrId, h.accYear, actor);
            return psrId;
        }, { timeout: 60000, maxWait: 10000 }).catch(purchase_doc_helpers_1.refuseDocNumberClash);
        return this.get(id, h.accYear);
    }
    async post(psrId, accYear) {
        const actor = this.actor();
        await this.prisma.$transaction(async (tx) => {
            await this.assertStoredDraftDates(tx, psrId, accYear, actor);
            return this.postInTx(tx, psrId, accYear, actor);
        }, { timeout: 60000, maxWait: 10000 });
        return this.get(psrId, accYear);
    }
    async postInTx(tx, psrId, accYear, actor) {
        const r = await tx.purShortageReceipt.findFirst({ where: { psrId, psrAccYear: accYear, psrIsDeleted: false } });
        if (!r)
            (0, purchase_errors_1.purNotFound)(`Shortage receipt ${psrId} not found`);
        if (r.psrStatus !== 'DRAFT')
            (0, purchase_errors_1.purConflict)(`${r.psrRefno} is ${r.psrStatus} — only a draft can be posted.`, purchase_errors_1.PUR.NOT_DRAFT, 'psrId');
        await (0, purchase_unknown_supplier_1.assertNotUnknownSupplier)(tx, [{ id: r.psrSupplierId, field: 'header.supplierId' }]);
        const lines = await tx.purShortageReceiptItem.findMany({ where: { psriPsrId: psrId, psriAccYear: accYear, psriIsDeleted: false }, orderBy: { psriLineNo: 'asc' } });
        const allocs = await tx.purItemAlloc.findMany({ where: { piaDocType: DOC, piaDocId: psrId, piaAccYear: accYear, piaIsDeleted: false }, orderBy: { piaRowNo: 'asc' } });
        for (const l of lines)
            await tx.$queryRaw `SELECT count(pg_advisory_xact_lock(hashtext('purchase_shortage'), hashtext(${l.psriShortageId})))::int AS locked`;
        const facts = await this.facts(tx, lines.map((l) => l.psriShortageId), psrId, true);
        const pieces = lines.map((l) => {
            const f = facts.get(l.psriShortageId);
            if (!f)
                (0, purchase_errors_1.purConflict)(`Line ${l.psriLineNo}: its shortage is gone (its bill / GRN was cancelled).`, purchase_errors_1.PUR.NOT_FOUND, 'lines');
            const q = l.psriQty.times(l.psriToBaseFactor);
            if (q.greaterThan(f.open))
                (0, purchase_errors_1.purConflict)(`Line ${l.psriLineNo}: ${q} received, only ${f.open} is still short.`, 'PUR_SHORTAGE_QTY_EXCEEDS', 'lines');
            const p = f.value.greaterThan(0) ? this.piece(f, q) : { value: (0, purchase_doc_helpers_1.r2)(q.times(f.costRate)), gst: purchase_doc_helpers_1.ZERO, heads: [] };
            f.open = f.open.minus(q);
            f.valueUsed = f.valueUsed.plus(p.value);
            f.gstUsed = f.gstUsed.plus(p.gst);
            return { l, f, q, p };
        });
        const postedOn = new Date();
        const docDate = (0, purchase_doc_helpers_1.isoDate)(r.psrDocDate);
        const stockRows = pieces.flatMap(({ l, q, p }) => {
            const rate = q.isZero() ? purchase_doc_helpers_1.ZERO : p.value.dividedBy(q).toDecimalPlaces(6, client_1.Prisma.Decimal.ROUND_HALF_UP);
            return allocs.filter((a) => a.piaLineId === l.psriId).map((a) => ({ a, l, rate }));
        });
        const { perRow } = await (0, purchase_doc_helpers_1.postShadowStock)(tx, this.stockPosting, { companyId: r.psrCompanyId, branchId: r.psrBranchId, accYear, deviceId: r.psrDeviceId, sessionId: r.psrSessionId, docType: DOC, docId: psrId,
            refno: r.psrRefno, revision: r.psrRevisionNo, usrRefno: r.psrChallanNo, docDate, supplierId: r.psrSupplierId, remarks: `Shortage receipt ${r.psrRefno}` }, this.rules(), stockRows.map(({ a, l, rate }) => ({ itemId: l.psriItemId, uomId: l.psriUomId, baseUomId: l.psriBaseUomId, factor: l.psriToBaseFactor, godownId: a.piaGodownId, bucket: a.piaBucket,
            batchNo: a.piaBatchNo, mfgDate: a.piaMfgDate, expiryDate: a.piaExpiryDate, mrp: a.piaMrp, serialNo: a.piaSerialNo, supplierId: r.psrSupplierId,
            qty: a.piaQty, freeQty: purchase_doc_helpers_1.ZERO, costRate: rate })), actor, postedOn);
        for (const { l, p } of pieces)
            await tx.purShortageReceiptItem.update({ where: { psriId_psriAccYear: { psriId: l.psriId, psriAccYear: accYear } }, data: { psriValue: p.value, psriGstReleased: p.gst } });
        for (let i = 0; i < stockRows.length; i++) {
            if (perRow[i]?.sviId)
                await tx.purItemAlloc.update({ where: { piaId_piaAccYear: { piaId: stockRows[i].a.piaId, piaAccYear: accYear } }, data: { piaLotId: perRow[i].lotId, piaSviId: perRow[i].sviId, piaSviAccYear: accYear } });
        }
        const legs = [];
        const add = (leg) => { if (leg.amount >= 0.005)
            legs.push(leg); };
        let stockDr = purchase_doc_helpers_1.ZERO, srCr = purchase_doc_helpers_1.ZERO, grniCr = purchase_doc_helpers_1.ZERO, pendingCr = purchase_doc_helpers_1.ZERO;
        const inputDr = new Map();
        for (const { f, p } of pieces) {
            stockDr = stockDr.plus(p.value);
            if (f.reason === 'SHORT_CHALLAN')
                grniCr = grniCr.plus(p.value);
            else
                srCr = srCr.plus(p.value);
            if (f.gstPending) {
                pendingCr = pendingCr.plus(p.gst);
                for (const hd of p.heads) {
                    const k = `${hd.role}|${hd.taxId ?? ''}`;
                    const cur = inputDr.get(k) ?? { ...hd, amt: purchase_doc_helpers_1.ZERO };
                    cur.amt = cur.amt.plus(hd.amt);
                    inputDr.set(k, cur);
                }
            }
        }
        const inter = pieces.some(({ f }) => f.inter);
        add({ role: 'INVENTORY', drCr: 'DR', amount: (0, purchase_doc_helpers_1.num2)(stockDr), roleTag: 'INVENTORY', remarks: `Shortage received · ${r.psrRefno}` });
        add({ role: 'SHORTAGE_RECEIVABLE', drCr: 'CR', amount: (0, purchase_doc_helpers_1.num2)(srCr), roleTag: 'SHORTAGE_RECEIVABLE', remarks: `Shortage received · ${r.psrRefno}` });
        add({ role: 'GRNI', drCr: 'CR', amount: (0, purchase_doc_helpers_1.num2)(grniCr), roleTag: 'GRNI', remarks: `Challan short received — bill pending · ${r.psrRefno}` });
        for (const hd of inputDr.values())
            add({ role: hd.role, drCr: 'DR', amount: (0, purchase_doc_helpers_1.num2)(hd.amt), taxId: hd.taxId, supplyNature: (inter ? 'INTER' : 'INTRA'), roleTag: hd.role });
        add({ role: 'INPUT_TAX_PENDING', drCr: 'CR', amount: (0, purchase_doc_helpers_1.num2)(pendingCr), roleTag: 'INPUT_TAX_PENDING', remarks: `GST released · ${r.psrRefno}` });
        let voucherId = null;
        if (legs.length) {
            const vt = await (0, purchase_doc_helpers_1.voucherTypeId)(tx, 'SHR');
            const posted = await this.vouchers.postLegs(tx, {
                header: { companyId: r.psrCompanyId, branchId: r.psrBranchId, accYear, voucherTypeId: vt, voucherDate: docDate, srcModule: 'PURCHASE', srcDocType: DOC, srcDocId: psrId,
                    docLabel: 'Shortage Receipt', docRefno: r.psrRefno, docDate, usrRefno: r.psrChallanNo, docAmount: (0, purchase_doc_helpers_1.num2)(stockDr), partyId: r.psrSupplierId,
                    userId: actor, sessionId: r.psrSessionId, deviceId: r.psrDeviceId, remarks: r.psrRemarks ?? `Shortage receipt ${r.psrRefno}`, createdBy: actor,
                    presetRefno: r.psrRefno },
                legs,
            });
            voucherId = posted.voucherId;
        }
        await tx.purShortageReceipt.update({ where: { psrId_psrAccYear: { psrId, psrAccYear: accYear } }, data: { psrStatus: 'POSTED', psrValue: stockDr, psrPostedVoucherId: voucherId, psrModifiedBy: actor, psrModifiedOn: postedOn } });
        await (0, purchase_doc_helpers_1.statusLog)(tx, { companyId: r.psrCompanyId, branchId: r.psrBranchId, accYear, docType: purchase_doc_helpers_1.TxnStatusDocType.SHORTAGE_RECEIPT, docId: psrId, refno: r.psrRefno, event: purchase_doc_helpers_1.TxnStatusEvent.POSTED, from: 'DRAFT', to: 'POSTED', actor, deviceId: r.psrDeviceId });
    }
    async get(psrId, accYear) {
        const header = await this.prisma.purShortageReceipt.findFirst({ where: { psrId, psrAccYear: accYear, psrIsDeleted: false } });
        if (!header)
            (0, purchase_errors_1.purNotFound)(`Shortage receipt ${psrId} not found`);
        const [lines, allocs, sup] = await Promise.all([
            this.prisma.purShortageReceiptItem.findMany({ where: { psriPsrId: psrId, psriAccYear: accYear, psriIsDeleted: false }, orderBy: { psriLineNo: 'asc' } }),
            this.prisma.purItemAlloc.findMany({ where: { piaDocType: DOC, piaDocId: psrId, piaAccYear: accYear, piaIsDeleted: false } }),
            this.prisma.$queryRaw `SELECT sup_name FROM purchase.suppliers WHERE sup_id = ${header.psrSupplierId}::uuid`,
        ]);
        const names = await (0, purchase_doc_helpers_1.unitNames)(this.prisma, lines.map((l) => l.psriUomId));
        const facts = await this.facts(this.prisma, lines.map((l) => l.psriShortageId), header.psrStatus === 'DRAFT' ? psrId : null);
        const [gd] = await this.prisma.$queryRaw `SELECT gdl_name FROM inventory.godown_locations WHERE gdl_id = ${header.psrGodownId}::uuid`;
        const people = [...header.psrReceivedBy, ...(header.psrSupervisorId ? [header.psrSupervisorId] : [])];
        const men = people.length ? await this.prisma.$queryRaw `
      SELECT emp_id AS id, emp_name AS name FROM public.employee_master WHERE emp_id = ANY(${people}::uuid[])` : [];
        const manName = new Map(men.map((m) => [m.id, m.name]));
        const auditIds = [header.psrCreatedBy, header.psrModifiedBy].filter((x) => !!x);
        const users = auditIds.length ? await this.prisma.$queryRaw `
      SELECT usr_id::text AS id, usr_login_name AS name FROM public.user_master WHERE usr_id::text = ANY(${auditIds}::text[])` : [];
        const userName = new Map(users.map((u) => [u.id.toLowerCase(), u.name]));
        return (0, purchase_doc_helpers_1.jsonSafe)({
            header: { ...header, supplierName: sup[0]?.sup_name ?? null, godownName: gd?.gdl_name ?? null,
                receivedBy: header.psrReceivedBy.map((id) => ({ id, name: manName.get(id) ?? id })),
                supervisorName: header.psrSupervisorId ? manName.get(header.psrSupervisorId) ?? null : null,
                createdByName: header.psrCreatedBy ? userName.get(header.psrCreatedBy.toLowerCase()) ?? null : null,
                modifiedByName: header.psrModifiedBy ? userName.get(header.psrModifiedBy.toLowerCase()) ?? null : null },
            lines: lines.map((l) => {
                const mine = allocs.filter((x) => x.piaLineId === l.psriId).sort((x, y) => x.piaRowNo - y.piaRowNo);
                const a = mine[0];
                const f = facts.get(l.psriShortageId);
                return { ...l, ...names.get(l.psriUomId), reason: f?.reason ?? null, srcRefno: f?.srcRefno ?? null, openQty: f?.open ?? null, shortQty: f?.qtyBase ?? null,
                    batchNo: a?.piaBatchNo ?? null, expiryDate: a?.piaExpiryDate ?? null, mrp: a?.piaMrp ?? null,
                    allocs: mine.map((x) => ({ rowNo: x.piaRowNo, godownId: x.piaGodownId, batchNo: x.piaBatchNo, mfgDate: x.piaMfgDate, expiryDate: x.piaExpiryDate, mrp: x.piaMrp,
                        serialNo: x.piaSerialNo, warrantyTo: x.piaWarrantyTo, qty: x.piaQty, lotId: x.piaLotId })) };
            }),
        });
    }
    async cancel(dto) {
        const actor = this.actor();
        await this.prisma.$transaction(async (tx) => {
            await tx.$queryRaw `SELECT psr_id FROM purchase.pur_shortage_receipt WHERE psr_id = ${dto.psrId}::uuid AND psr_acc_year = ${dto.accYear}::bpchar FOR UPDATE`;
            const r = await tx.purShortageReceipt.findFirst({ where: { psrId: dto.psrId, psrAccYear: dto.accYear, psrIsDeleted: false } });
            if (!r)
                (0, purchase_errors_1.purNotFound)(`Shortage receipt ${dto.psrId} not found`);
            if (r.psrStatus === 'CANCELLED')
                (0, purchase_errors_1.purConflict)(`${r.psrRefno} is already cancelled.`, purchase_errors_1.PUR.NOT_POSTED, 'psrId');
            if (r.psrStatus === 'POSTED') {
                const stored = (0, purchase_doc_helpers_1.isoDate)(r.psrDocDate);
                const refusals = await (0, purchase_doc_dates_1.docDateRefusals)(this.txnDate, tx, { companyId: r.psrCompanyId, branchId: r.psrBranchId, accYear: r.psrAccYear.trim(), userId: actor,
                    docDate: stored, docField: exports.SHR_DATE_FIELD.DOC, mode: 'CANCEL', storedDate: stored });
                if (refusals.length)
                    (0, txn_date_errors_1.throwTxnDate)(refusals);
            }
            if (r.psrStatus === 'POSTED') {
                await (0, purchase_doc_helpers_1.cancelShadowStock)(tx, this.stockPosting, DOC, dto.psrId, dto.accYear, r.psrCompanyId, r.psrBranchId, this.rules(), actor, dto.reason);
                if (r.psrPostedVoucherId)
                    await this.vouchers.reverseLegs(tx, r.psrPostedVoucherId, dto.accYear, `Shortage receipt ${r.psrRefno} cancelled: ${dto.reason}`, actor);
            }
            await tx.purShortageReceipt.update({ where: { psrId_psrAccYear: { psrId: dto.psrId, psrAccYear: dto.accYear } }, data: { psrStatus: 'CANCELLED', psrModifiedBy: actor, psrModifiedOn: new Date() } });
            await (0, purchase_doc_helpers_1.statusLog)(tx, { companyId: r.psrCompanyId, branchId: r.psrBranchId, accYear: dto.accYear, docType: purchase_doc_helpers_1.TxnStatusDocType.SHORTAGE_RECEIPT, docId: dto.psrId, refno: r.psrRefno, event: purchase_doc_helpers_1.TxnStatusEvent.CANCELLED, from: r.psrStatus, to: 'CANCELLED', actor, remarks: dto.reason });
        }, { timeout: 60000, maxWait: 10000 });
        return this.get(dto.psrId, dto.accYear);
    }
    async close(dto) {
        const actor = this.actor();
        if (dto.kind === 'CLAIM' && !dto.partyId)
            (0, purchase_errors_1.purRefuse)('Name the transporter / insurer the claim is on.', 'PUR_CLAIM_PARTY_REQUIRED', 'partyId');
        const out = await this.prisma.$transaction(async (tx) => {
            let partyName = null;
            if (dto.kind === 'CLAIM') {
                const [pl] = await tx.$queryRaw `SELECT led_name FROM accounts.acc_ledger_master WHERE led_id = ${dto.partyId}::uuid AND NOT led_is_deleted`;
                if (!pl)
                    (0, purchase_errors_1.purNotFound)(`Ledger ${dto.partyId} not found`, 'PUR_CLAIM_PARTY_NOT_FOUND', 'partyId');
                partyName = pl.led_name;
            }
            await tx.$queryRaw `SELECT count(pg_advisory_xact_lock(hashtext('purchase_shortage'), hashtext(${dto.shortageId})))::int AS locked`;
            const f = (await this.facts(tx, [dto.shortageId], null, true)).get(dto.shortageId);
            const reserved = (await this.facts(tx, [dto.shortageId])).get(dto.shortageId);
            if (!f)
                (0, purchase_errors_1.purNotFound)(`Shortage ${dto.shortageId} not found`);
            const docDate = (0, purchase_doc_dates_1.dayOf)(dto.docDate) ?? await this.txnDate.businessToday(tx, { companyId: f.companyId, branchId: f.branchId });
            const accYear = dto.closeAccYear ?? (await this.txnDate.yearHolding(tx, f.companyId, docDate)) ?? dto.accYear;
            {
                const refusals = await (0, purchase_doc_dates_1.docDateRefusals)(this.txnDate, tx, { companyId: f.companyId, branchId: f.branchId, accYear, userId: actor, docDate,
                    docField: exports.SHR_DATE_FIELD.EVENT, mode: 'NEW',
                    party: [{ date: dto.cnDate, field: exports.SHR_DATE_FIELD.EVENT_CN, label: 'credit note date', mayFollowDoc: true }] });
                if (refusals.length)
                    (0, txn_date_errors_1.throwTxnDate)(refusals);
            }
            if (dto.kind === 'SUPPLIER_CN')
                await (0, purchase_unknown_supplier_1.assertNotUnknownSupplier)(tx, [{ id: f.supplierId, field: 'shortageId' }]);
            if (dto.kind === 'CLAIM')
                await (0, purchase_unknown_supplier_1.assertNotUnknownSupplier)(tx, [{ id: dto.partyId, field: 'partyId' }]);
            if (!f.open.greaterThan(0))
                (0, purchase_errors_1.purConflict)('Nothing of that shortage is open.', purchase_errors_1.PUR.QTY_INVALID, 'shortageId');
            const q = dto.qty == null ? (reserved?.open ?? purchase_doc_helpers_1.ZERO) : (0, purchase_doc_helpers_1.D)(dto.qty);
            if (!q.greaterThan(0) || q.greaterThan(reserved?.open ?? purchase_doc_helpers_1.ZERO))
                (0, purchase_errors_1.purRefuse)(`Qty must be more than 0 and at most the open ${reserved?.open ?? 0} (draft receipts hold the rest).`, purchase_errors_1.PUR.QTY_INVALID, 'qty');
            const p = f.value.greaterThan(0) ? this.piece(f, q) : { value: purchase_doc_helpers_1.ZERO, gst: purchase_doc_helpers_1.ZERO, heads: [] };
            const prefix = f.srcRefno ?? 'SHORT';
            await tx.$queryRaw `SELECT count(pg_advisory_xact_lock(hashtext('purchase_shortage_close_ref'), hashtext(${`${f.companyId}|${prefix}`})))::int AS locked`;
            const taken = await tx.$queryRaw `
        SELECT avh_doc_refno AS ref FROM accounts.acc_voucher_header
         WHERE avh_company_id = ${f.companyId}::uuid AND avh_src_module = 'PURCHASE' AND avh_src_doc_type = ${CLOSE_DOC}
           AND left(avh_doc_refno, ${prefix.length + 2}::int) = ${`${prefix}/X`}::text`;
            const ref = nextShortageCloseRef(prefix, taken.map((t) => t.ref));
            const c = await tx.purShortageClose.create({ data: {
                    pscCompanyId: f.companyId, pscBranchId: f.branchId, pscAccYear: accYear, pscShortageId: f.id, pscShortageAccYear: f.accYear, pscKind: dto.kind,
                    pscQtyBase: q, pscAmount: p.value.plus(p.gst), pscPartyId: dto.kind === 'SUPPLIER_CN' ? f.supplierId : dto.kind === 'CLAIM' ? dto.partyId : null,
                    pscCnNo: dto.cnNo ?? null, pscCnDate: (0, purchase_doc_helpers_1.dateOf)(dto.cnDate),
                    pscReason: (dto.kind === 'CLAIM' ? `${dto.claimAgainst === 'INSURER' ? 'Insurer' : 'Transporter'} claim on ${partyName}${dto.reason ? ` — ${dto.reason}` : ''}` : dto.reason ?? null)?.slice(0, 250) ?? null,
                    pscCreatedBy: actor,
                }, select: { pscId: true } });
            let voucherRefno = null;
            if (p.value.plus(p.gst).greaterThan(0)) {
                const total = p.value.plus(p.gst);
                const legs = [];
                if (dto.kind === 'SUPPLIER_CN')
                    legs.push({ ledgerId: f.supplierId, drCr: 'DR', amount: (0, purchase_doc_helpers_1.num2)(total), remarks: `Shortage ${ref} — supplier CN${dto.cnNo ? ` ${dto.cnNo}` : ''}`, docRefno: ref });
                else if (dto.kind === 'CLAIM')
                    legs.push({ role: 'CLAIM_RECEIVABLE', drCr: 'DR', amount: (0, purchase_doc_helpers_1.num2)(total), roleTag: 'CLAIM_RECEIVABLE', remarks: `Shortage ${ref} — claim on ${partyName}` });
                else
                    legs.push({ role: 'WRITE_OFF', drCr: 'DR', amount: (0, purchase_doc_helpers_1.num2)(total), roleTag: 'WRITE_OFF', remarks: `Shortage ${ref} written off` });
                legs.push({ role: 'SHORTAGE_RECEIVABLE', drCr: 'CR', amount: (0, purchase_doc_helpers_1.num2)(p.value), roleTag: 'SHORTAGE_RECEIVABLE', remarks: `Shortage ${ref}` });
                if (f.gstPending)
                    legs.push({ role: 'INPUT_TAX_PENDING', drCr: 'CR', amount: (0, purchase_doc_helpers_1.num2)(p.gst), roleTag: 'INPUT_TAX_PENDING' });
                else
                    for (const hd of p.heads)
                        legs.push({ role: hd.role, drCr: 'CR', amount: (0, purchase_doc_helpers_1.num2)(hd.amt), taxId: hd.taxId, supplyNature: (f.inter ? 'INTER' : 'INTRA'), roleTag: hd.role });
                const vt = await (0, purchase_doc_helpers_1.voucherTypeId)(tx, 'PCL');
                const posted = await this.vouchers.postLegs(tx, {
                    header: { companyId: f.companyId, branchId: f.branchId, accYear, voucherTypeId: vt, voucherDate: docDate, srcModule: 'PURCHASE', srcDocType: CLOSE_DOC, srcDocId: c.pscId,
                        docLabel: 'Shortage close', docRefno: ref, docDate, usrRefno: dto.cnNo ?? null, docAmount: (0, purchase_doc_helpers_1.num2)(total), partyId: dto.kind === 'CLAIM' ? dto.partyId : f.supplierId,
                        userId: actor, deviceId: dto.deviceId,
                        remarks: dto.reason ?? `Shortage ${ref} ${dto.kind === 'SUPPLIER_CN' ? 'credited by the supplier' : dto.kind === 'CLAIM' ? `claimed on ${partyName}` : 'written off'}`, createdBy: actor },
                    legs: legs.filter((g) => g.amount >= 0.005),
                });
                voucherRefno = posted.voucherRefno;
                await tx.purShortageClose.update({ where: { pscId_pscAccYear: { pscId: c.pscId, pscAccYear: accYear } }, data: { pscVoucherId: posted.voucherId } });
                if (dto.kind === 'SUPPLIER_CN') {
                    await (0, purchase_doc_helpers_1.raiseBillRow)(tx, { companyId: f.companyId, branchId: f.branchId, accYear, partyId: f.supplierId, billType: 'PURCHASE_RETURN', drCr: 'DR', amount: total,
                        docType: CLOSE_DOC, docId: c.pscId, voucherId: posted.voucherId, voucherTypeId: vt, voucherNo: posted.voucherSlno, voucherDate: docDate,
                        refno: posted.voucherRefno ?? ref, docDate: (0, purchase_doc_helpers_1.dateOf)(docDate), narration: `Shortage ${ref} — supplier CN${dto.cnNo ? ` ${dto.cnNo}` : ''}`, actor });
                }
            }
            return { closeId: c.pscId, accYear, kind: dto.kind, partyId: dto.kind === 'CLAIM' ? dto.partyId : dto.kind === 'SUPPLIER_CN' ? f.supplierId : null, partyName,
                qty: q, amount: p.value.plus(p.gst), openQty: f.open.minus(q), voucherRefno };
        }, { timeout: 60000, maxWait: 10000 });
        return (0, purchase_doc_helpers_1.jsonSafe)(out);
    }
    async closeUndo(dto) {
        const actor = this.actor();
        const out = await this.prisma.$transaction(async (tx) => {
            const c = await tx.purShortageClose.findFirst({ where: { pscId: dto.closeId, pscAccYear: dto.accYear, pscIsDeleted: false } });
            if (!c)
                (0, purchase_errors_1.purNotFound)(`Shortage close ${dto.closeId} not found`);
            if (c.pscReversalOfId)
                (0, purchase_errors_1.purConflict)('That row is itself an undo.', purchase_errors_1.PUR.NOT_POSTED, 'closeId');
            await tx.$queryRaw `SELECT count(pg_advisory_xact_lock(hashtext('purchase_shortage'), hashtext(${c.pscShortageId})))::int AS locked`;
            await tx.$queryRaw `SELECT count(pg_advisory_xact_lock(hashtext(${purchase_claim_locks_1.SHORTAGE_CLAIM_LOCK}), hashtext(${c.pscId})))::int AS locked`;
            const [undone] = await tx.$queryRaw `SELECT count(*) AS n FROM purchase.pur_shortage_close WHERE psc_reversal_of_id = ${dto.closeId}::uuid AND NOT psc_is_deleted`;
            if (Number(undone.n) > 0)
                (0, purchase_errors_1.purConflict)('That close is already undone.', purchase_errors_1.PUR.NOT_POSTED, 'closeId');
            if (c.pscVoucherId) {
                const [v] = await tx.$queryRaw `
          SELECT to_char(avh_voucher_date, 'YYYY-MM-DD') AS d FROM accounts.acc_voucher_header WHERE avh_voucher_id = ${c.pscVoucherId}::uuid AND avh_acc_year = ${c.pscAccYear}::bpchar`;
                if (v?.d) {
                    const refusals = await (0, purchase_doc_dates_1.docDateRefusals)(this.txnDate, tx, { companyId: c.pscCompanyId, branchId: c.pscBranchId, accYear: c.pscAccYear.trim(), userId: actor,
                        docDate: v.d, docField: exports.SHR_DATE_FIELD.EVENT, mode: 'CANCEL', storedDate: v.d });
                    if (refusals.length)
                        (0, txn_date_errors_1.throwTxnDate)(refusals);
                }
            }
            await (0, purchase_doc_helpers_1.assertBillsUnsettled)(tx, CLOSE_DOC, dto.closeId, 'The supplier credit');
            if (c.pscKind === 'CLAIM' && (await this.claimSettled(tx, [c.pscId])).get(c.pscId)?.settled.greaterThan(0))
                (0, purchase_errors_1.purConflict)('That claim is already part-settled on Supplier dues — undo the settlement first.', purchase_errors_1.PUR.EDIT_LOCKED_PAID, 'closeId');
            const rev = await tx.purShortageClose.create({ data: {
                    pscCompanyId: c.pscCompanyId, pscBranchId: c.pscBranchId, pscAccYear: c.pscAccYear, pscShortageId: c.pscShortageId, pscShortageAccYear: c.pscShortageAccYear,
                    pscKind: c.pscKind, pscQtyBase: c.pscQtyBase.negated(), pscAmount: c.pscAmount.negated(), pscPartyId: c.pscPartyId, pscCnNo: c.pscCnNo, pscCnDate: c.pscCnDate,
                    pscReason: dto.reason, pscReversalOfId: c.pscId, pscCreatedBy: actor,
                }, select: { pscId: true } });
            if (c.pscVoucherId)
                await this.vouchers.reverseLegs(tx, c.pscVoucherId, c.pscAccYear, `Shortage close undone: ${dto.reason}`, actor);
            await (0, purchase_doc_helpers_1.withdrawBillRows)(tx, CLOSE_DOC, c.pscId, actor);
            return { reversalId: rev.pscId, shortageId: c.pscShortageId };
        }, { timeout: 60000, maxWait: 10000 });
        return (0, purchase_doc_helpers_1.jsonSafe)(out);
    }
    async claimSettled(db, closeIds) {
        const out = new Map();
        if (!closeIds.length)
            return out;
        const rows = await db.$queryRaw `
      SELECT s.pcs_shortage_close_id AS close_id, s.pcs_id AS id, s.pcs_acc_year AS acc_year, s.pcs_amount AS amount, s.pcs_action AS action,
             s.pcs_received_as AS received_as, s.pcs_reason AS reason, s.pcs_cn_no AS cn_no, s.pcs_cn_date AS cn_date, s.pcs_doc_date AS on_date,
             h.avh_voucher_refno AS refno,
             (s.pcs_reversal_of_id IS NULL AND NOT EXISTS (SELECT 1 FROM purchase.pur_claim_settlement u WHERE u.pcs_reversal_of_id = s.pcs_id AND NOT u.pcs_is_deleted)) AS standing
        FROM purchase.pur_claim_settlement s
        LEFT JOIN accounts.acc_voucher_header h ON h.avh_voucher_id = s.pcs_voucher_id AND h.avh_acc_year = s.pcs_acc_year
       WHERE s.pcs_shortage_close_id = ANY(${closeIds}::uuid[]) AND NOT s.pcs_is_deleted
       ORDER BY s.pcs_created_on`;
        for (const r of rows) {
            const cur = out.get(r.close_id) ?? { credited: purchase_doc_helpers_1.ZERO, writtenOff: purchase_doc_helpers_1.ZERO, settled: purchase_doc_helpers_1.ZERO, last: null };
            const amt = (0, purchase_doc_helpers_1.D)(r.amount);
            if (r.action === 'CREDIT')
                cur.credited = cur.credited.plus(amt);
            else
                cur.writtenOff = cur.writtenOff.plus(amt);
            cur.settled = cur.settled.plus(amt);
            if (r.standing)
                cur.last = { settlementId: r.id, accYear: r.acc_year, action: r.action, receivedAs: r.received_as,
                    cnNo: r.cn_no, cnDate: r.cn_date, amount: amt, on: r.on_date, reason: r.reason, voucherRefno: r.refno };
            out.set(r.close_id, cur);
        }
        return out;
    }
    async duesClaims(q) {
        const rows = await this.prisma.$queryRaw `
      SELECT c.psc_id AS "shortageCloseId", c.psc_acc_year AS "accYear", c.psc_shortage_id AS "shortageId", c.psc_shortage_acc_year AS "shortageAccYear",
             COALESCE(v.avh_doc_refno, s.psh_src_doc_refno) AS "refno", COALESCE(v.avh_voucher_date, c.psc_created_on::date) AS "docDate",
             (current_date - COALESCE(v.avh_voucher_date, c.psc_created_on::date))::int AS "ageDays",
             s.psh_src_doc_type AS "srcDocType", s.psh_src_doc_id AS "srcDocId", s.psh_src_doc_refno AS "srcRefno",
             COALESCE(pi.pi_doc_date, g.grn_doc_date, pr.pr_doc_date) AS "srcDocDate", pi.pi_supplier_inv_no AS "srcSupplierInvNo",
             s.psh_item_id AS "itemId", im.item_name_en AS "itemName", c.psc_qty_base AS "qty", un.unit_name AS "unitName",
             s.psh_reason AS "shortReason", c.psc_reason AS "reasonName",
             CASE WHEN c.psc_reason LIKE 'Insurer%' THEN 'INSURER' ELSE 'TRANSPORTER' END AS "claimAgainst",
             c.psc_party_id AS "claimPartyId", lm.led_name AS "partyName", s.psh_supplier_id AS "supplierId", sp.sup_name AS "supplierName",
             c.psc_amount AS "claimValue"
        FROM purchase.pur_shortage_close c
        JOIN purchase.pur_shortage s ON s.psh_id = c.psc_shortage_id AND s.psh_acc_year = c.psc_shortage_acc_year
        JOIN inventory.item_master im ON im.item_id = s.psh_item_id
        LEFT JOIN LATERAL (SELECT u.unit_name FROM inventory.item_unit_conversion iuc JOIN inventory.item_unit_master u ON u.unit_id = iuc.iuc_unit_id
                            WHERE iuc.iuc_item_id = s.psh_item_id AND iuc.iuc_to_base_factor = 1 LIMIT 1) un ON true
        LEFT JOIN accounts.acc_voucher_header v ON v.avh_voucher_id = c.psc_voucher_id AND v.avh_acc_year = c.psc_acc_year
        LEFT JOIN accounts.acc_ledger_master lm ON lm.led_id = c.psc_party_id
        LEFT JOIN purchase.suppliers sp ON sp.sup_id = s.psh_supplier_id
        LEFT JOIN purchase.pur_invoice pi ON s.psh_src_doc_type = 'PURCHASE_BILL' AND pi.pi_id = s.psh_src_doc_id AND pi.pi_acc_year = s.psh_src_doc_year
        LEFT JOIN purchase.pur_grn g ON s.psh_src_doc_type = 'GRN' AND g.grn_id = s.psh_src_doc_id AND g.grn_acc_year = s.psh_src_doc_year
        LEFT JOIN purchase.pur_return pr ON s.psh_src_doc_type = 'PURCHASE_RETURN' AND pr.pr_id = s.psh_src_doc_id AND pr.pr_acc_year = s.psh_src_doc_year
       WHERE c.psc_company_id = ${q.companyId}::uuid AND c.psc_branch_id = ${q.branchId}::uuid AND c.psc_kind = 'CLAIM'
         AND NOT c.psc_is_deleted AND NOT s.psh_is_deleted AND c.psc_reversal_of_id IS NULL AND c.psc_amount > 0
         AND NOT EXISTS (SELECT 1 FROM purchase.pur_shortage_close u WHERE u.psc_reversal_of_id = c.psc_id AND NOT u.psc_is_deleted)
         AND (${q.supplierId ?? null}::uuid IS NULL OR s.psh_supplier_id = ${q.supplierId ?? null}::uuid)
       ORDER BY 6, 5`;
        const st = await this.claimSettled(this.prisma, rows.map((r) => r.shortageCloseId));
        const out = rows.map((r) => {
            const x = st.get(r.shortageCloseId);
            const value = (0, purchase_doc_helpers_1.D)(r.claimValue), settled = x?.settled ?? purchase_doc_helpers_1.ZERO, credited = x?.credited ?? purchase_doc_helpers_1.ZERO, off = x?.writtenOff ?? purchase_doc_helpers_1.ZERO;
            const open = value.minus(settled);
            const status = !open.greaterThan(0) ? (credited.isZero() ? 'WRITTEN_OFF' : 'SETTLED') : settled.isZero() ? 'OPEN' : 'PART';
            return { source: 'SHORTAGE', returnItemId: null, ...r, outcome: 'SHORTAGE_CLAIM', kindText: 'Shortage claim', claimRef: `${r.refno}`,
                credited: credited.toFixed(2), writtenOff: off.toFixed(2), settled: settled.toFixed(2), open: open.toFixed(2), status,
                lastSettlementId: x?.last?.settlementId ?? null, lastAction: x?.last ?? null };
        });
        return q.all ? out : out.filter((r) => r.status === 'OPEN' || r.status === 'PART');
    }
    async settleClaimIn(tx, dto, actor, opts = {}) {
        const c = await tx.purShortageClose.findFirst({ where: { pscId: dto.shortageCloseId, pscAccYear: dto.accYear, pscIsDeleted: false } });
        if (!c)
            (0, purchase_errors_1.purNotFound)(`Shortage claim ${dto.shortageCloseId} not found`);
        if (c.pscKind !== 'CLAIM' || c.pscReversalOfId || !c.pscPartyId)
            (0, purchase_errors_1.purConflict)('Only a shortage closed as a claim (transporter / insurer) is settled here.', purchase_errors_1.PUR.QTY_INVALID, 'shortageCloseId');
        await tx.$queryRaw `SELECT count(pg_advisory_xact_lock(hashtext(${purchase_claim_locks_1.SHORTAGE_CLAIM_LOCK}), hashtext(${c.pscId})))::int AS locked`;
        const [undone] = await tx.$queryRaw `SELECT count(*) AS n FROM purchase.pur_shortage_close WHERE psc_reversal_of_id = ${c.pscId}::uuid AND NOT psc_is_deleted`;
        if (Number(undone.n) > 0)
            (0, purchase_errors_1.purConflict)('That claim was undone on the shortage — nothing to settle.', purchase_errors_1.PUR.NOT_POSTED, 'shortageCloseId');
        const [v] = c.pscVoucherId ? await tx.$queryRaw `
      SELECT avh_doc_refno AS ref FROM accounts.acc_voucher_header WHERE avh_voucher_id = ${c.pscVoucherId}::uuid AND avh_acc_year = ${c.pscAccYear}::bpchar` : [];
        const ref = v?.ref ?? `SHORT/${c.pscId.slice(-6)}`;
        const open = c.pscAmount.minus((await this.claimSettled(tx, [c.pscId])).get(c.pscId)?.settled ?? purchase_doc_helpers_1.ZERO).minus(opts.takenAlready ?? purchase_doc_helpers_1.ZERO);
        if (!open.greaterThan(0))
            (0, purchase_errors_1.purConflict)(`The claim ${ref} is fully settled.`, purchase_errors_1.PUR.EDIT_LOCKED_PAID, 'shortageCloseId');
        const amount = dto.action === 'CREDIT' ? (0, purchase_doc_helpers_1.r2)((0, purchase_doc_helpers_1.D)(dto.amount ?? open)) : open;
        if (!amount.greaterThan(0) || amount.greaterThan(open))
            (0, purchase_errors_1.purRefuse)(`Amount must be more than 0 and at most the open ${open.toFixed(2)}.`, purchase_errors_1.PUR.QTY_INVALID, 'amount');
        const docDate = (0, purchase_doc_dates_1.dayOf)(dto.docDate) ?? await this.txnDate.businessToday(tx, { companyId: c.pscCompanyId, branchId: c.pscBranchId });
        const accYear = dto.settleAccYear ?? (await this.txnDate.yearHolding(tx, c.pscCompanyId, docDate)) ?? dto.accYear;
        {
            const refusals = await (0, purchase_doc_dates_1.docDateRefusals)(this.txnDate, tx, { companyId: c.pscCompanyId, branchId: c.pscBranchId, accYear, userId: actor, docDate,
                docField: exports.SHR_DATE_FIELD.EVENT, mode: 'NEW',
                party: [{ date: dto.cnDate, field: exports.SHR_DATE_FIELD.EVENT_CN, label: 'credit note date', mayFollowDoc: true }] });
            if (refusals.length)
                (0, txn_date_errors_1.throwTxnDate)(refusals);
        }
        const receivedAs = dto.action === 'CREDIT' ? (dto.receivedAs ?? 'CN') : null;
        const label = `Shortage claim ${ref}`;
        const legs = [{ role: 'CLAIM_RECEIVABLE', drCr: 'CR', amount: (0, purchase_doc_helpers_1.num2)(amount), roleTag: 'CLAIM_RECEIVABLE', remarks: label }];
        if (dto.action === 'CREDIT')
            legs.push({ ledgerId: c.pscPartyId, drCr: 'DR', amount: (0, purchase_doc_helpers_1.num2)(amount), remarks: `${label} — credit${dto.cnNo ? ` CN ${dto.cnNo}` : ''}`, docRefno: ref });
        else
            legs.push({ role: 'WRITE_OFF', drCr: 'DR', amount: (0, purchase_doc_helpers_1.num2)(amount), roleTag: 'WRITE_OFF', remarks: `${label} — ${dto.action === 'REJECTED' ? 'rejected' : 'short-settled'}` });
        const base = { shortageCloseId: c.pscId, refno: ref, action: dto.action, receivedAs, amount, open: open.minus(amount), companyId: c.pscCompanyId, branchId: c.pscBranchId, legs };
        if (opts.dryRun)
            return { ...base, dryRun: true, settlementId: null, accYear, voucherRefno: null };
        const [{ n: seq }] = await tx.$queryRaw `
      SELECT count(*) + 1 AS n FROM accounts.acc_voucher_header WHERE avh_src_doc_type = ${exports.SHORTAGE_CLAIM_SETTLE_DOC} AND avh_company_id = ${c.pscCompanyId}::uuid
         AND avh_doc_refno LIKE ${`${ref}/S%`}`;
        const sref = `${ref}/S${seq}`;
        const cnDate = dto.cnDate?.slice(0, 10) ?? null;
        const s = await tx.purClaimSettlement.create({ data: {
                pcsCompanyId: c.pscCompanyId, pcsBranchId: c.pscBranchId, pcsAccYear: accYear, pcsDeviceId: dto.deviceId,
                pcsShortageCloseId: c.pscId, pcsShortageCloseAccYear: c.pscAccYear, pcsAction: dto.action, pcsReceivedAs: receivedAs,
                pcsAmount: amount, pcsCnNo: dto.cnNo ?? null, pcsCnDate: (0, purchase_doc_helpers_1.dateOf)(cnDate), pcsReason: dto.reason?.slice(0, 250) ?? null,
                pcsDocDate: (0, purchase_doc_helpers_1.dateOf)(docDate), pcsCreatedBy: actor,
            }, select: { pcsId: true } });
        const id = s.pcsId;
        const vt = await (0, purchase_doc_helpers_1.voucherTypeId)(tx, 'PCL');
        const posted = await this.vouchers.postLegs(tx, {
            header: { companyId: c.pscCompanyId, branchId: c.pscBranchId, accYear, voucherTypeId: vt, voucherDate: docDate, srcModule: 'PURCHASE', srcDocType: exports.SHORTAGE_CLAIM_SETTLE_DOC, srcDocId: id,
                docLabel: 'Shortage claim settlement', docRefno: sref, docDate: cnDate ?? docDate, usrRefno: dto.cnNo ?? null, docAmount: (0, purchase_doc_helpers_1.num2)(amount), partyId: c.pscPartyId,
                userId: actor, deviceId: dto.deviceId, createdBy: actor,
                remarks: dto.action === 'CREDIT' ? `${receivedAs === 'ADJUST' ? 'Adjust in the next bill' : `Credit note${dto.cnNo ? ` ${dto.cnNo}` : ''}`} — ${label}`
                    : `${dto.action === 'REJECTED' ? 'Rejected' : 'Short-settled'} — ${label}` },
            legs: legs.filter((g) => g.amount >= 0.005),
        });
        await tx.purClaimSettlement.update({ where: { pcsId_pcsAccYear: { pcsId: id, pcsAccYear: accYear } }, data: { pcsVoucherId: posted.voucherId } });
        if (dto.action === 'CREDIT') {
            await (0, purchase_doc_helpers_1.raiseBillRow)(tx, { companyId: c.pscCompanyId, branchId: c.pscBranchId, accYear, partyId: c.pscPartyId, billType: 'PURCHASE_RETURN', drCr: 'DR', amount,
                docType: exports.SHORTAGE_CLAIM_SETTLE_DOC, docId: id, voucherId: posted.voucherId, voucherTypeId: vt, voucherNo: posted.voucherSlno, voucherDate: docDate,
                refno: posted.voucherRefno ?? sref, docDate: (0, purchase_doc_helpers_1.dateOf)(docDate), narration: `${label} — credit${dto.cnNo ? ` CN ${dto.cnNo}` : ''}`, actor });
        }
        await (0, purchase_doc_helpers_1.statusLog)(tx, { companyId: c.pscCompanyId, branchId: c.pscBranchId, accYear, docType: purchase_doc_helpers_1.TxnStatusDocType.CLAIM_SETTLEMENT, docId: id, refno: sref,
            event: purchase_doc_helpers_1.TxnStatusEvent.POSTED, from: null, to: dto.action, actor, deviceId: dto.deviceId, remarks: dto.reason?.slice(0, 250) ?? null });
        return { ...base, dryRun: false, settlementId: id, accYear, voucherRefno: posted.voucherRefno ?? null };
    }
    async settleClaimUndoIn(tx, settlementId, accYear, reason, actor) {
        const s = await tx.purClaimSettlement.findFirst({ where: { pcsId: settlementId, pcsAccYear: accYear, pcsIsDeleted: false } });
        if (!s || !s.pcsShortageCloseId)
            return null;
        if (s.pcsReversalOfId)
            (0, purchase_errors_1.purConflict)('That row is itself an undo.', purchase_errors_1.PUR.NOT_POSTED, 'settlementId');
        await tx.$queryRaw `SELECT count(pg_advisory_xact_lock(hashtext(${purchase_claim_locks_1.SHORTAGE_CLAIM_LOCK}), hashtext(${s.pcsShortageCloseId})))::int AS locked`;
        const [undone] = await tx.$queryRaw `SELECT count(*) AS n FROM purchase.pur_claim_settlement WHERE pcs_reversal_of_id = ${settlementId}::uuid AND NOT pcs_is_deleted`;
        if (Number(undone.n) > 0)
            (0, purchase_errors_1.purConflict)('That settlement is already undone.', purchase_errors_1.PUR.NOT_POSTED, 'settlementId');
        {
            const settledOn = (0, purchase_doc_helpers_1.isoDate)(s.pcsDocDate);
            const refusals = await (0, purchase_doc_dates_1.docDateRefusals)(this.txnDate, tx, { companyId: s.pcsCompanyId, branchId: s.pcsBranchId, accYear: s.pcsAccYear.trim(), userId: actor,
                docDate: settledOn, docField: exports.SHR_DATE_FIELD.EVENT, mode: 'CANCEL', storedDate: settledOn });
            if (refusals.length)
                (0, txn_date_errors_1.throwTxnDate)(refusals);
        }
        const undoneOn = await this.txnDate.businessToday(tx, { companyId: s.pcsCompanyId, branchId: s.pcsBranchId });
        await (0, purchase_doc_helpers_1.assertBillsUnsettled)(tx, exports.SHORTAGE_CLAIM_SETTLE_DOC, settlementId, 'The credit');
        const [v] = s.pcsVoucherId ? await tx.$queryRaw `
      SELECT avh_doc_refno AS refno FROM accounts.acc_voucher_header WHERE avh_voucher_id = ${s.pcsVoucherId}::uuid AND avh_acc_year = ${s.pcsAccYear}::bpchar` : [];
        const rev = await tx.purClaimSettlement.create({ data: {
                pcsCompanyId: s.pcsCompanyId, pcsBranchId: s.pcsBranchId, pcsAccYear: s.pcsAccYear, pcsDeviceId: s.pcsDeviceId,
                pcsShortageCloseId: s.pcsShortageCloseId, pcsShortageCloseAccYear: s.pcsShortageCloseAccYear, pcsAction: s.pcsAction, pcsReceivedAs: s.pcsReceivedAs,
                pcsAmount: s.pcsAmount.negated(), pcsGstReavailed: s.pcsGstReavailed.negated(), pcsCnNo: s.pcsCnNo, pcsCnDate: s.pcsCnDate,
                pcsReason: reason.slice(0, 250), pcsDocDate: (0, purchase_doc_helpers_1.dateOf)(undoneOn), pcsReversalOfId: s.pcsId, pcsCreatedBy: actor,
            }, select: { pcsId: true } });
        if (s.pcsVoucherId)
            await this.vouchers.reverseLegs(tx, s.pcsVoucherId, s.pcsAccYear, `Shortage claim settlement undone: ${reason}`, actor);
        await (0, purchase_doc_helpers_1.withdrawBillRows)(tx, exports.SHORTAGE_CLAIM_SETTLE_DOC, settlementId, actor);
        const refno = v?.refno ?? settlementId;
        await (0, purchase_doc_helpers_1.statusLog)(tx, { companyId: s.pcsCompanyId, branchId: s.pcsBranchId, accYear: s.pcsAccYear, docType: purchase_doc_helpers_1.TxnStatusDocType.CLAIM_SETTLEMENT, docId: s.pcsId,
            refno, event: purchase_doc_helpers_1.TxnStatusEvent.CANCELLED, from: 'POSTED', to: 'CANCELLED', actor, remarks: `Settlement ${v?.refno ?? ''} undone: ${reason}`.slice(0, 250) });
        return { reversalId: rev.pcsId, shortageCloseId: s.pcsShortageCloseId };
    }
    async closes(shortageId) {
        return (0, purchase_doc_helpers_1.jsonSafe)(await this.prisma.$queryRaw `
      SELECT c.psc_id AS "closeId", c.psc_acc_year AS "accYear", c.psc_kind AS "kind", c.psc_qty_base AS "qty", c.psc_amount AS "amount",
             c.psc_cn_no AS "cnNo", c.psc_cn_date AS "cnDate", c.psc_party_id AS "partyId", l.led_name AS "partyName", c.psc_reason AS "reason", c.psc_created_on AS "createdOn"
        FROM purchase.pur_shortage_close c LEFT JOIN accounts.acc_ledger_master l ON l.led_id = c.psc_party_id
       WHERE c.psc_shortage_id = ${shortageId}::uuid AND NOT c.psc_is_deleted AND c.psc_reversal_of_id IS NULL
         AND NOT EXISTS (SELECT 1 FROM purchase.pur_shortage_close u WHERE u.psc_reversal_of_id = c.psc_id AND NOT u.psc_is_deleted)
       ORDER BY c.psc_created_on DESC`);
    }
};
exports.PurchaseShortageService = PurchaseShortageService;
exports.PurchaseShortageService = PurchaseShortageService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService, request_context_service_1.RequestContextService,
        voucher_posting_service_1.VoucherPostingService, stock_posting_service_1.StockPostingService,
        txn_date_service_1.TxnDateService])
], PurchaseShortageService);
let PurchaseShortageController = class PurchaseShortageController {
    service;
    prisma;
    ctx;
    constructor(service, prisma, ctx) {
        this.service = service;
        this.prisma = prisma;
        this.ctx = ctx;
    }
    async right(right, action) {
        await (0, rights_1.assertMenuRight)(this.prisma, { userId: this.ctx.getUserId(), menuId: exports.SHORTAGE_MENU_ID, right, codePrefix: 'SHR', action });
    }
    async open(q) {
        await this.right('view', 'see shortages');
        return { success: true, message: 'Shortages fetched', data: await this.service.open(q) };
    }
    async save(dto) {
        await this.right(dto.header.psrId ? 'edit' : 'create', 'save a shortage receipt');
        if (dto.header.post)
            await this.right('post', 'post a shortage receipt');
        const data = await this.service.save(dto);
        return { success: true, message: `Shortage receipt ${data.header.psrRefno} ${dto.header.post ? 'posted' : 'saved as draft'}`, data };
    }
    async post(dto) {
        await this.right('post', 'post a shortage receipt');
        const data = await this.service.post(dto.psrId, dto.accYear);
        return { success: true, message: `Shortage receipt ${data.header.psrRefno} posted`, data };
    }
    async get(q) {
        await this.right('view', 'open a shortage receipt');
        return { success: true, message: 'Shortage receipt fetched', data: await this.service.get(q.psrId, q.accYear) };
    }
    async cancel(dto) {
        await this.right('cancel', 'cancel a shortage receipt');
        const data = await this.service.cancel(dto);
        return { success: true, message: `Shortage receipt ${data.header.psrRefno} cancelled`, data };
    }
    async close(dto) {
        await this.right('post', 'close a shortage');
        const data = await this.service.close(dto);
        return { success: true, message: `Shortage closed${data.voucherRefno ? ` — ${data.voucherRefno}` : ''}`, data };
    }
    async closeUndo(dto) {
        await this.right('cancel', 'undo a shortage close');
        return { success: true, message: 'Close undone', data: await this.service.closeUndo(dto) };
    }
    async closes(shortageId) {
        await this.right('view', 'see shortage closes');
        return { success: true, message: 'Closes fetched', data: await this.service.closes(shortageId) };
    }
};
exports.PurchaseShortageController = PurchaseShortageController;
__decorate([
    (0, common_1.Get)('open'),
    (0, common_1.Version)(api_version_1.API_VERSION),
    (0, swagger_1.ApiOperation)({ summary: 'Shortages with qty still open (all=true: every shortage), with open value and GST.' }),
    __param(0, (0, common_1.Query)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [OpenShortagesQueryDto]),
    __metadata("design:returntype", Promise)
], PurchaseShortageController.prototype, "open", null);
__decorate([
    (0, common_1.Post)('receipt/save'),
    (0, common_1.Version)(api_version_1.API_VERSION),
    (0, swagger_1.ApiOperation)({ summary: 'Save a Shortage Receipt draft; header.post = true saves and posts (stock in at the shortage\'s cost, receivable / GRNI cleared, GST released).',
        description: 'Txn date rule (P2-2): 422 with every date refusal in errors[] { field, code, message, params, rule? } before anything is written — header.docDate: TXN_YEAR_NOT_SET_UP, VCH_YEAR_CLOSED, TXN_DATE_OUTSIDE_YEAR (rule BOOKS_BEGIN), TXN_DATE_FUTURE, TXN_DATE_BOOKS_LOCKED, TXN_DATE_NO_RIGHT, TXN_DATE_BEYOND_USER_DAYS, TXN_CLOCK_BEHIND_LAST_ENTRY, TXN_DATE_BEFORE_SOURCE (params date, sourceLabel purchase bill / GRN / purchase return, sourceRef, sourceDate: the latest source of its lines); lines.{i}.allocs.{k}.mfgDate: TXN_PARTY_DATE_AFTER_DOC. header.receivedAt is composed by BUSINESS day as on GRN (a time before the day cut-off lands on docDate + 1), never after now. A re-saved draft is locked and judged under its stored company / branch.' }),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [SaveShortageReceiptDto]),
    __metadata("design:returntype", Promise)
], PurchaseShortageController.prototype, "save", null);
__decorate([
    (0, common_1.Post)('receipt/post'),
    (0, common_1.Version)(api_version_1.API_VERSION),
    (0, swagger_1.ApiOperation)({ summary: 'Post a saved Shortage Receipt draft.',
        description: 'Txn date rule (P2-2): the STORED draft is locked and judged as new — its date (the /receipt/save codes, TXN_DATE_BEFORE_SOURCE included) and stored mfg dates; one 422 before anything.' }),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [ShortageReceiptRefDto]),
    __metadata("design:returntype", Promise)
], PurchaseShortageController.prototype, "post", null);
__decorate([
    (0, common_1.Get)('receipt/get'),
    (0, common_1.Version)(api_version_1.API_VERSION),
    (0, swagger_1.ApiOperation)({ summary: 'A Shortage Receipt with its lines.' }),
    __param(0, (0, common_1.Query)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [ShortageReceiptRefDto]),
    __metadata("design:returntype", Promise)
], PurchaseShortageController.prototype, "get", null);
__decorate([
    (0, common_1.Post)('receipt/cancel'),
    (0, common_1.Version)(api_version_1.API_VERSION),
    (0, swagger_1.ApiOperation)({ summary: 'Cancel a Shortage Receipt: stock out, voucher reversed, the shortage open again.',
        description: 'Txn date rule (P2-2): a POSTED receipt reverses on its own date — 422 header.docDate TXN_DATE_BOOKS_LOCKED rule CHANGE / VCH_YEAR_CLOSED. A DRAFT takes no date check.' }),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [ShortageReceiptCancelDto]),
    __metadata("design:returntype", Promise)
], PurchaseShortageController.prototype, "cancel", null);
__decorate([
    (0, common_1.Post)('close'),
    (0, common_1.Version)(api_version_1.API_VERSION),
    (0, swagger_1.ApiOperation)({ summary: 'Close a shortage without goods: SUPPLIER_CN (bill-wise credit), CLAIM (on a transporter / insurer: claim receivable) or WRITE_OFF.',
        description: 'Txn date rule (P2-2): docDate default = the shop\'s business day (send the working date); closeAccYear default = the year holding docDate. Judged NEW on docDate (422 field docDate: the TXN_DATE_* / VCH_YEAR_CLOSED codes); cnDate after today → TXN_PARTY_DATE_FUTURE (field cnDate; it may follow docDate).' }),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [CloseShortageDto]),
    __metadata("design:returntype", Promise)
], PurchaseShortageController.prototype, "close", null);
__decorate([
    (0, common_1.Post)('close-undo'),
    (0, common_1.Version)(api_version_1.API_VERSION),
    (0, swagger_1.ApiOperation)({ summary: 'Undo a shortage close: a reversing row, the voucher reversed.',
        description: 'Txn date rule (P2-2, owner Q1): judged as a CANCEL on the ORIGINAL close date (its voucher\'s) — 422 field docDate TXN_DATE_BOOKS_LOCKED rule CHANGE / VCH_YEAR_CLOSED. A close with no voucher takes no date check.' }),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [CloseUndoDto]),
    __metadata("design:returntype", Promise)
], PurchaseShortageController.prototype, "closeUndo", null);
__decorate([
    (0, common_1.Get)('closes'),
    (0, common_1.Version)(api_version_1.API_VERSION),
    (0, swagger_1.ApiOperation)({ summary: 'The standing close rows of one shortage.' }),
    __param(0, (0, common_1.Query)('shortageId')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", Promise)
], PurchaseShortageController.prototype, "closes", null);
exports.PurchaseShortageController = PurchaseShortageController = __decorate([
    (0, swagger_1.ApiTags)('Purchase — Shortages'),
    (0, swagger_1.ApiBearerAuth)(),
    (0, common_1.Controller)('purchase/shortages'),
    __metadata("design:paramtypes", [PurchaseShortageService, prisma_service_1.PrismaService, request_context_service_1.RequestContextService])
], PurchaseShortageController);
//# sourceMappingURL=purchase-shortage.js.map