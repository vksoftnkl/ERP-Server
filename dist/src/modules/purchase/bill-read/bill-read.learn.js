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
exports.BillReadPostDto = exports.BillReadNameDto = exports.BillReadCorrectionsRule = exports.BR_POST_LIMITS = exports.supplierItemNameId = exports.billLayoutId = void 0;
exports.correctionsProblem = correctionsProblem;
exports.namesToLearn = namesToLearn;
exports.recordBillRead = recordBillRead;
exports.recordBillReadLater = recordBillReadLater;
const node_crypto_1 = require("node:crypto");
const common_1 = require("@nestjs/common");
const swagger_1 = require("@nestjs/swagger");
const class_transformer_1 = require("class-transformer");
const class_validator_1 = require("class-validator");
const rights_1 = require("../../../common/posting/rights");
const bill_read_match_1 = require("./bill-read.match");
const bill_read_text_1 = require("./bill-read.text");
const READ_BILL_MENU_ID = 24;
const PBL_NAMESPACE = '2b7c9e14-5d3a-4f86-9a01-c4d5e6f7a8b9';
const PSN_NAMESPACE = '8e4a1f6d-7b2c-4d95-b3e0-d1c2b3a4f5e6';
function uuidV5(namespace, name) {
    const hash = (0, node_crypto_1.createHash)('sha1').update(Buffer.from(namespace.replace(/-/g, ''), 'hex')).update(name, 'utf8').digest();
    hash[6] = (hash[6] & 0x0f) | 0x50;
    hash[8] = (hash[8] & 0x3f) | 0x80;
    const h = hash.subarray(0, 16).toString('hex');
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
const billLayoutId = (companyId, supplierId, kind) => uuidV5(PBL_NAMESPACE, `${companyId.toLowerCase()}|${supplierId.toLowerCase()}|${kind}`);
exports.billLayoutId = billLayoutId;
const supplierItemNameId = (companyId, supplierId, nameNorm) => uuidV5(PSN_NAMESPACE, `${companyId.toLowerCase()}|${supplierId.toLowerCase()}|${nameNorm}`);
exports.supplierItemNameId = supplierItemNameId;
exports.BR_POST_LIMITS = { names: 1000, corrections: 2000, nameLength: 300, correctionText: 300, correctionsBytes: 262144 };
const CORRECTION_KEYS = ['lineNo', 'cell', 'from', 'to'];
function correctionsProblem(v) {
    if (!Array.isArray(v))
        return 'corrections must be an array';
    if (v.length > exports.BR_POST_LIMITS.corrections)
        return `corrections: at most ${exports.BR_POST_LIMITS.corrections}`;
    for (let i = 0; i < v.length; i++) {
        const c = v[i];
        if (typeof c !== 'object' || c === null || Array.isArray(c))
            return `corrections.${i} must be an object`;
        const o = c;
        const extra = Object.keys(o).find((k) => !CORRECTION_KEYS.includes(k));
        if (extra)
            return `corrections.${i}.${extra} is not a known key (lineNo, cell, from, to)`;
        if (o.lineNo !== undefined && o.lineNo !== null && !(Number.isInteger(o.lineNo) && o.lineNo >= 0 && o.lineNo <= 100000))
            return `corrections.${i}.lineNo must be a line number, or null for the header`;
        if (typeof o.cell !== 'string' || !o.cell || o.cell.length > 30)
            return `corrections.${i}.cell must be the cell's key (at most 30 characters)`;
        for (const k of ['from', 'to']) {
            const t = o[k];
            if (t !== undefined && t !== null && !((typeof t === 'string' && t.length <= exports.BR_POST_LIMITS.correctionText) || (typeof t === 'number' && Number.isFinite(t))))
                return `corrections.${i}.${k} must be a text of at most ${exports.BR_POST_LIMITS.correctionText} characters, a number or null`;
        }
    }
    return null;
}
let BillReadCorrectionsRule = class BillReadCorrectionsRule {
    validate(v) { return correctionsProblem(v) === null; }
    defaultMessage(a) { return correctionsProblem(a.value) ?? 'corrections is not valid'; }
};
exports.BillReadCorrectionsRule = BillReadCorrectionsRule;
exports.BillReadCorrectionsRule = BillReadCorrectionsRule = __decorate([
    (0, class_validator_1.ValidatorConstraint)({ name: 'billReadCorrections', async: false })
], BillReadCorrectionsRule);
class BillReadNameDto {
    lineNo;
    namePrinted;
}
exports.BillReadNameDto = BillReadNameDto;
__decorate([
    (0, swagger_1.ApiProperty)({ description: 'The bill line (lineNo of the saved bill) the printed name was read for.' }),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(1),
    (0, class_validator_1.Max)(100000),
    __metadata("design:type", Number)
], BillReadNameDto.prototype, "lineNo", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ description: 'The item name as the supplier printed it.' }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(exports.BR_POST_LIMITS.nameLength),
    __metadata("design:type", String)
], BillReadNameDto.prototype, "namePrinted", void 0);
class BillReadPostDto {
    fileSha256;
    source;
    pages;
    layoutId;
    fieldsFilled;
    corrections;
    names;
}
exports.BillReadPostDto = BillReadPostDto;
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ type: String, nullable: true, description: 'SHA-256 of the bill file: 64 lower-case hex digits, or null.' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.Matches)(/^[0-9a-f]{64}$/, { message: 'fileSha256 must be 64 lower-case hex digits' }),
    __metadata("design:type", Object)
], BillReadPostDto.prototype, "fileSha256", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ enum: ['PDF_TEXT', 'OCR', 'MIXED'], description: 'How the pages were read; MIXED = pages of both kinds.' }),
    (0, class_validator_1.IsIn)(['PDF_TEXT', 'OCR', 'MIXED']),
    __metadata("design:type", String)
], BillReadPostDto.prototype, "source", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(0),
    (0, class_validator_1.Max)(1000),
    __metadata("design:type", Number)
], BillReadPostDto.prototype, "pages", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ type: String, nullable: true, description: 'The saved layout the parse used (layoutUsed.id), else null. One that is not a layout of the bill\'s company is logged as none.' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", Object)
], BillReadPostDto.prototype, "layoutId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ description: 'How many cells Read bill filled.' }),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(0),
    (0, class_validator_1.Max)(1000000),
    __metadata("design:type", Number)
], BillReadPostDto.prototype, "fieldsFilled", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ description: 'What the user changed after the read: [ { lineNo (null = header), cell, from, to } ]. Its length is logged as cells corrected.',
        type: 'array', items: { type: 'object', properties: { lineNo: { type: 'integer', nullable: true }, cell: { type: 'string' }, from: { nullable: true }, to: { nullable: true } } } }),
    (0, class_validator_1.IsOptional)(),
    (0, class_transformer_1.Type)(() => Object),
    (0, class_validator_1.Validate)(BillReadCorrectionsRule),
    __metadata("design:type", Array)
], BillReadPostDto.prototype, "corrections", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ type: [BillReadNameDto], description: 'The printed item name of each bill line that was read. Learned at post, from the item and unit the POSTED line carries.' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayMaxSize)(exports.BR_POST_LIMITS.names),
    (0, class_validator_1.ValidateNested)({ each: true }),
    (0, class_transformer_1.Type)(() => BillReadNameDto),
    __metadata("design:type", Array)
], BillReadPostDto.prototype, "names", void 0);
const logger = new common_1.Logger('BillReadLearn');
function namesToLearn(names, lines) {
    const byNorm = new Map();
    for (const n of names) {
        const line = lines.get(n.lineNo);
        const printed = (0, bill_read_text_1.stripControlChars)(n.namePrinted.replace(/\s+/g, ' ')).trim();
        const nameNorm = (0, bill_read_match_1.normaliseBillItemName)(printed).slice(0, exports.BR_POST_LIMITS.nameLength);
        if (!line || !printed || !nameNorm.trim())
            continue;
        const seen = byNorm.get(nameNorm);
        if (seen === undefined)
            byNorm.set(nameNorm, { nameNorm, namePrinted: printed.slice(0, exports.BR_POST_LIMITS.nameLength), itemId: line.itemId, uomId: line.uomId });
        else if (seen && seen.itemId.toLowerCase() !== line.itemId.toLowerCase())
            byNorm.set(nameNorm, null);
    }
    return [...byNorm.values()].filter((v) => v !== null);
}
async function recordBillRead(db, bill, billRead, userId) {
    const out = { learned: 0, logged: false };
    const failed = (what, error) => logger.warn(`Read bill: ${what} of bill ${bill.piId} (${bill.accYear}) not written; the bill itself is posted. ${error instanceof Error ? error.message : String(error)}`);
    try {
        const [pi] = await db.$queryRaw `
      SELECT pi.pi_company_id AS company_id, pi.pi_branch_id AS branch_id, pi.pi_supplier_id AS supplier_id, pi.pi_status AS status
        FROM purchase.pur_invoice pi
       WHERE pi.pi_id = ${bill.piId}::uuid AND pi.pi_acc_year = ${bill.accYear}::bpchar AND NOT pi.pi_is_deleted`;
        if (!pi || pi.status !== 'POSTED')
            return out;
        const mayRead = await (0, rights_1.loadFeatureRight)(db, userId, READ_BILL_MENU_ID, 'readBill');
        const [setting] = await db.$queryRaw `
      SELECT out_effective_value AS value FROM public.fn_app_settings_effective(${pi.company_id}::uuid, NULL::uuid, NULL::uuid, NULL::uuid)
       WHERE out_asd_key = 'purchase.read_bill'`;
        if (!mayRead || (setting?.value ?? '').trim().toLowerCase() !== 'true')
            return out;
        await Promise.all([
            learnNames(db, bill, pi, billRead, userId).then((n) => { out.learned = n; }).catch((e) => failed('names', e)),
            logRead(db, bill, pi, billRead, userId).then(() => { out.logged = true; }).catch((e) => failed('log', e)),
        ]);
    }
    catch (error) {
        failed('names / log', error);
    }
    return out;
}
function recordBillReadLater(db, bill, billRead, userId) {
    recordBillRead(db, bill, billRead, userId).catch((e) => logger.warn(`Read bill: bill ${bill.piId}: ${String(e)}`));
}
async function learnNames(db, bill, pi, billRead, userId) {
    if (!billRead.names?.length)
        return 0;
    const lineRows = await db.$queryRaw `
    SELECT pii_line_no::int AS line_no, pii_item_id AS item_id, pii_uom_id AS uom_id
      FROM purchase.pur_invoice_item
     WHERE pii_pi_id = ${bill.piId}::uuid AND pii_acc_year = ${bill.accYear}::bpchar AND NOT pii_is_deleted`;
    const lines = new Map(lineRows.map((l) => [Number(l.line_no), { itemId: l.item_id, uomId: l.uom_id }]));
    const rows = namesToLearn(billRead.names, lines)
        .map((n) => ({ id: (0, exports.supplierItemNameId)(pi.company_id, pi.supplier_id, n.nameNorm), norm: n.nameNorm, printed: n.namePrinted, item: n.itemId, uom: n.uomId }))
        .sort((a, b) => (a.id < b.id ? -1 : 1));
    if (!rows.length)
        return 0;
    await db.$executeRaw `
    INSERT INTO purchase.pur_supplier_item_name (psn_id, psn_company_id, psn_supplier_id, psn_name_norm, psn_name_printed, psn_item_id, psn_uom_id,
                psn_times_used, psn_last_used_on, psn_created_by)
    SELECT n.id, ${pi.company_id}::uuid, ${pi.supplier_id}::uuid, n.norm, n.printed, n.item, n.uom, 1, (now() AT TIME ZONE 'Asia/Kolkata')::date, ${userId}
      FROM jsonb_to_recordset(${JSON.stringify(rows)}::jsonb) AS n(id uuid, norm text, printed text, item uuid, uom uuid)
     ORDER BY n.id
    ON CONFLICT (psn_id) DO UPDATE SET
      psn_name_printed = EXCLUDED.psn_name_printed, psn_item_id = EXCLUDED.psn_item_id, psn_uom_id = EXCLUDED.psn_uom_id,
      psn_times_used = CASE WHEN pur_supplier_item_name.psn_is_deleted THEN 1 ELSE pur_supplier_item_name.psn_times_used + 1 END,
      psn_last_used_on = EXCLUDED.psn_last_used_on, psn_is_deleted = false, psn_modified_on = now(), psn_modified_by = ${userId}`;
    return rows.length;
}
async function logRead(db, bill, pi, billRead, userId) {
    const corrections = billRead.corrections ?? [];
    const json = JSON.stringify(corrections, (_k, v) => (typeof v === 'string' ? (0, bill_read_text_1.stripControlChars)(v) : v));
    await db.$executeRaw `
    INSERT INTO purchase.pur_bill_read_log (pbr_company_id, pbr_branch_id, pbr_supplier_id, pbr_file_sha256, pbr_source, pbr_pages, pbr_layout_id,
                pbr_pi_id, pbr_pi_acc_year, pbr_fields_filled, pbr_cells_corrected, pbr_corrections, pbr_user_id, pbr_created_by)
    VALUES (${pi.company_id}::uuid, ${pi.branch_id}::uuid, ${pi.supplier_id}::uuid, ${billRead.fileSha256 ? billRead.fileSha256.toLowerCase() : null}, ${billRead.source}, ${billRead.pages}::smallint,
            (SELECT l.pbl_id FROM purchase.pur_bill_layout l WHERE l.pbl_id = ${billRead.layoutId ?? null}::uuid AND l.pbl_company_id = ${pi.company_id}::uuid),
            ${bill.piId}::uuid, ${bill.accYear}::bpchar, ${billRead.fieldsFilled}::int, ${corrections.length}::int,
            ${json.length <= exports.BR_POST_LIMITS.correctionsBytes ? json : '[]'}::jsonb, ${userId}::uuid, ${userId})`;
}
//# sourceMappingURL=bill-read.learn.js.map