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
exports.BillController = void 0;
const common_1 = require("@nestjs/common");
const module_service_utils_1 = require("../../../common/utils/module-service.utils");
const delivery_constants_1 = require("../delivery/core/delivery.constants");
const cache_manager_1 = require("@nestjs/cache-manager");
const common_2 = require("@nestjs/common");
const swagger_1 = require("@nestjs/swagger");
const http_error_response_dto_1 = require("../../../common/dto/http-error-response.dto");
const api_version_1 = require("../../../common/constants/api-version");
const bill_exception_filter_1 = require("./bill-exception.filter");
const bill_service_1 = require("./bill.service");
const bill_lifecycle_service_1 = require("./bill-lifecycle.service");
const bill_read_service_1 = require("./bill-read.service");
const bill_band_service_1 = require("./bill-band.service");
const bill_retender_service_1 = require("./bill-retender.service");
const bill_void_service_1 = require("./bill-void.service");
const bill_voucher_type_service_1 = require("./bill-voucher-type.service");
const bill_auto_charges_service_1 = require("./bill-auto-charges.service");
const bill_auto_charges_dto_1 = require("./dto/bill-auto-charges.dto");
const bill_voucher_type_choices_dto_1 = require("./dto/bill-voucher-type-choices.dto");
const save_bill_dto_1 = require("./dto/save-bill.dto");
const bill_lifecycle_dto_1 = require("./dto/bill-lifecycle.dto");
const bill_response_dto_1 = require("./dto/bill-response.dto");
function wantsPost(dto) {
    return dto.post === true || (dto.sbStatus ?? '').toUpperCase() === 'POSTED';
}
let BillController = class BillController {
    billService;
    lifecycle;
    voids;
    read;
    band;
    retenderService;
    voucherTypes;
    autoCharges;
    constructor(billService, lifecycle, voids, read, band, retenderService, voucherTypes, autoCharges) {
        this.billService = billService;
        this.lifecycle = lifecycle;
        this.voids = voids;
        this.read = read;
        this.band = band;
        this.retenderService = retenderService;
        this.voucherTypes = voucherTypes;
        this.autoCharges = autoCharges;
    }
    ok(message, data) {
        return { success: true, message, data };
    }
    async save(dto) {
        if (wantsPost(dto)) {
            return this.ok(dto.sbId ? 'Bill updated and posted successfully' : 'Bill created and posted successfully', await this.lifecycle.saveAndPost(dto));
        }
        const data = await this.billService.save(dto);
        return this.ok(dto.sbId ? 'Bill updated successfully' : 'Bill created successfully', data);
    }
    async validate(dto) {
        return this.ok('Bill validated', await this.lifecycle.validate(dto));
    }
    async pointsPreview(dto) {
        return this.ok('Points worked out', await this.lifecycle.pointsPreview(dto));
    }
    async workOutCharges(dto) {
        return this.ok('Charges worked out', await this.autoCharges.answer(dto));
    }
    async post(dto) {
        return this.ok('Bill posted successfully', await this.lifecycle.post(dto));
    }
    async cancel(dto) {
        return this.ok('Bill cancelled successfully', await this.lifecycle.cancel(dto));
    }
    async void(dto) {
        return this.ok('Bill voided successfully', await this.voids.void(dto));
    }
    async voidCheck(query) {
        return this.ok('Void check', await this.voids.check(query));
    }
    async amend(dto) {
        return this.ok('Bill amended successfully', await this.lifecycle.amend(dto));
    }
    async remove(dto) {
        return this.ok('Draft bill deleted successfully', await this.billService.deleteDraft(dto));
    }
    async getById(sbId, sbCompanyId, sbBranchId, sbAccYear) {
        return this.ok('Bill fetched successfully', await this.billService.getById(sbId, sbCompanyId, sbBranchId, sbAccYear));
    }
    async voucherTypeChoices(q) {
        return this.ok('Voucher type choices fetched', await this.voucherTypes.choices(q));
    }
    async openSources(companyId, branchId, partyId, kind, accYear) {
        const k = (kind ?? '').toUpperCase() === 'ORDER' ? 'ORDER' : 'DC';
        return this.ok('Open sources fetched', await this.read.openSources({
            companyId,
            branchId,
            partyId,
            kind: k,
            accYear: accYear || null,
        }));
    }
    async partyContext(partyId, companyId, branchId, accYear, billDate) {
        return this.ok('Party context fetched', await this.read.partyContext({
            partyId,
            companyId,
            branchId,
            accYear,
            billDate: billDate || null,
        }));
    }
    deliveryStatus(_body) {
        void _body;
        throw new common_1.GoneException((0, module_service_utils_1.buildErrorResponse)('Delivery status is retired', [
            {
                field: 'event',
                code: delivery_constants_1.DELIVERY_ERROR_CODES.SALES_DELIVERY_RETIRED,
                message: 'PUT /bills/delivery-status is retired: delivery is worked out from Delivery Notes. Use Pending Deliveries (menu 304).',
            },
        ]));
    }
    async updateRemarks(dto) {
        return this.ok('Remarks updated', await this.band.updateRemarks(dto));
    }
    async transport(dto) {
        return this.ok('Transport details saved', await this.band.transport(dto));
    }
    async tenderContext(sbId, sbCompanyId, sbBranchId, sbAccYear) {
        return this.ok('Tender context fetched', await this.read.tenderContext({ sbId, sbCompanyId, sbBranchId, sbAccYear }));
    }
    async retender(dto) {
        return this.ok('Bill re-tendered successfully', await this.retenderService.retender(dto));
    }
};
exports.BillController = BillController;
__decorate([
    (0, common_2.Post)('create'),
    (0, common_2.Version)(api_version_1.API_VERSION),
    (0, swagger_1.ApiOperation)({
        summary: 'Create or update a DRAFT bill (by sbId presence) — or save and post in one call',
        description: 'A saved bill is a DRAFT until /bills/post, unless the body carries `post: true` (or ' +
            "`sbStatus: 'POSTED'`, the same instruction): then the save, every guard and the whole of " +
            '/bills/post run in ONE transaction, and a refusal rolls all of it back — no header, no lines, ' +
            'no number consumed — answering exactly what /bills/post answers (codes, line numbers, the ' +
            'WARN list, overrides[]). Notes 94 B / 106. Any other sbStatus is ignored. A POSTED sbId ' +
            'answers 409 SALES_BILL_POSTED (use /bills/amend). Ship-to / dispatch / transport fields write ' +
            'the OUTWARD transport band. Answers the /get shape.',
    }),
    (0, swagger_1.ApiCreatedResponse)({ type: bill_response_dto_1.BillSuccessSingleDto }),
    (0, swagger_1.ApiBadRequestResponse)({ type: bill_response_dto_1.BillErrorResponseDto }),
    (0, swagger_1.ApiNotFoundResponse)({ type: bill_response_dto_1.BillErrorResponseDto }),
    __param(0, (0, common_2.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [save_bill_dto_1.SaveBillDto]),
    __metadata("design:returntype", Promise)
], BillController.prototype, "save", null);
__decorate([
    (0, common_2.Post)('validate'),
    (0, common_2.Version)(api_version_1.API_VERSION),
    (0, swagger_1.ApiOperation)({
        summary: 'Dry-run the post: every refusal and warning, plus proposals. Writes nothing.',
    }),
    (0, swagger_1.ApiOkResponse)({ description: '{ ok, refusals[], warnings[], rights, proposals }' }),
    __param(0, (0, common_2.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [bill_lifecycle_dto_1.ValidateBillDto]),
    __metadata("design:returntype", Promise)
], BillController.prototype, "validate", null);
__decorate([
    (0, common_2.Post)('points-preview'),
    (0, common_2.Version)(api_version_1.API_VERSION),
    (0, swagger_1.ApiOperation)({
        summary: 'The points this bill will earn, by the same sums as the post. Writes nothing.',
        description: 'The whole bill payload, as /bills/validate. enabled false = loyalty is off for the ' +
            'company: no use asking again. Right: View on Sales Bill, else 403 SALES_RIGHT_VIEW.',
    }),
    (0, swagger_1.ApiCreatedResponse)({ description: '{ enabled, points }' }),
    __param(0, (0, common_2.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [bill_lifecycle_dto_1.ValidateBillDto]),
    __metadata("design:returntype", Promise)
], BillController.prototype, "pointsPreview", null);
__decorate([
    (0, common_2.Post)('auto-charges'),
    (0, common_2.Version)(api_version_1.API_VERSION),
    (0, swagger_1.ApiOperation)({
        summary: 'Work out freight, loading and unloading for the lines on screen. Writes nothing.',
        description: 'The calc types come from the stored bill (sbId) or the company settings. With sbId the ' +
            "bill's kept rates apply: a line's sbiId names its stored line. A line that names a Sales " +
            'Order line (or a challan line made from one) is charged billed qty x the rate saved on that ' +
            'order line (fromOrder true; orderAmount = that part of a charge). Decimals are strings. /bills/create, /validate, ' +
            '/post and /amend check the bill against this same work-out. Right: View on Sales Bill, ' +
            'else 403 SALES_RIGHT_VIEW.',
    }),
    (0, swagger_1.ApiCreatedResponse)({
        description: '{ chargesStamped, freight, loading, unloading, items[] }',
    }),
    (0, swagger_1.ApiBadRequestResponse)({ type: bill_response_dto_1.BillErrorResponseDto }),
    (0, swagger_1.ApiNotFoundResponse)({ type: bill_response_dto_1.BillErrorResponseDto }),
    __param(0, (0, common_2.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [bill_auto_charges_dto_1.BillAutoChargesDto]),
    __metadata("design:returntype", Promise)
], BillController.prototype, "workOutCharges", null);
__decorate([
    (0, common_2.Post)('post'),
    (0, common_2.Version)(api_version_1.API_VERSION),
    (0, swagger_1.ApiOperation)({
        summary: 'Post a DRAFT bill — the one-way door',
        description: 'One transaction: stock, legs, register, receivable, set-offs, temp credits, loyalty, promotions, ' +
            'charge carry, fulfilment, then status. Idempotent on a POSTED id. Refusals answer 422 with every ' +
            'code; a WARN passes only when its code is in overrides[] AND um_can_override.',
    }),
    (0, swagger_1.ApiOkResponse)({ type: bill_response_dto_1.BillSuccessSingleDto }),
    __param(0, (0, common_2.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [bill_lifecycle_dto_1.PostBillDto]),
    __metadata("design:returntype", Promise)
], BillController.prototype, "post", null);
__decorate([
    (0, common_2.Post)('cancel'),
    (0, common_2.Version)(api_version_1.API_VERSION),
    (0, swagger_1.ApiOperation)({
        summary: 'Cancel a POSTED bill by reversal (never a delete). Reason mandatory.',
        description: 'A bill whose till session still takes money (OPEN / SUSPENDED) is refused with 409 SALES_USE_VOID: ' +
            'void it (/bills/void). A cash bill of a counted / closed session is a sale return (409 TILL_SESSION_CLOSED_USE_RETURN).',
    }),
    (0, swagger_1.ApiOkResponse)({
        description: '{ ...keys, sbStatus: CANCELLED, reversalVoucherRefno, cancelledOn }',
    }),
    __param(0, (0, common_2.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [bill_lifecycle_dto_1.CancelBillDto]),
    __metadata("design:returntype", Promise)
], BillController.prototype, "cancel", null);
__decorate([
    (0, common_2.Post)('void'),
    (0, common_2.Version)(api_version_1.API_VERSION),
    (0, swagger_1.ApiOperation)({
        summary: 'Void a POSTED bill of a live till session: cancel’s unwind, a till_void evidence row, BILL_VOID',
        description: 'The same reversal as /bills/cancel (status CANCELLED), plus one accounts.till_void row stamped once — ' +
            'was the bill printed before the void (print_log PRINT / REPRINT SUCCESS of SALE_INVOICE / SALE_RECEIPT), ' +
            'how many prints, a FAILED print, minutes after the post, the session’s n-th void — and a BILL_VOID till event. ' +
            'Only while the bill’s session is OPEN / SUSPENDED (else 409 TILL_VOID_SESSION_CLOSED: make a sale return; ' +
            'no till session → 409 TILL_VOID_NO_SESSION: cancel it). By the session’s cashier on its own device, or anyone ' +
            'with Till Sessions (273) OVERRIDE (else 403 TILL_VOID_NOT_ALLOWED); menu 12 Cancel as well. reasonId names an ' +
            'active VOID_BILL reason, note when it needs one (422 TILL_REASON_INVALID). The VOID_BILL rule ships NEVER; where a ' +
            'company switched it on, the gate’s 428 TILL_APPROVAL_REQUIRED / approvalId contract applies. Idempotent on a voided bill.',
    }),
    (0, swagger_1.ApiOkResponse)({
        description: '{ ...keys, sbBillRefno, sbStatus: CANCELLED, voidedOn, reversalVoucherRefno, void: { … } }',
    }),
    (0, swagger_1.ApiResponse)({ status: 428, type: bill_response_dto_1.BillErrorResponseDto, description: 'TILL_APPROVAL_REQUIRED' }),
    __param(0, (0, common_2.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [bill_lifecycle_dto_1.VoidBillDto]),
    __metadata("design:returntype", Promise)
], BillController.prototype, "void", null);
__decorate([
    (0, common_2.Get)('void-check'),
    (0, common_2.Version)(api_version_1.API_VERSION),
    (0, swagger_1.ApiOperation)({
        summary: 'What the Void popup shows before a void: the door this bill takes, its prints, the minutes since post',
        description: 'Reads only. route: VOID (live session) · RETURN (counted / closed) · CANCEL (no till) · VOIDED · CANCELLED · ' +
            'NOT_POSTED, with the refusal code the void would answer; canVoid for THIS caller; the print_log evidence as it ' +
            'stands (printed, printCount, lastPrintedOn, printFailed, prints[]); postedOn / minutesAfterPost; nextVoidNo; ' +
            'the VOID_BILL reasons the company may pick; the existing void row when already voided. Menu 12 VIEW.',
    }),
    (0, swagger_1.ApiQuery)({ name: 'sbId', required: true }),
    (0, swagger_1.ApiQuery)({ name: 'sbCompanyId', required: true }),
    (0, swagger_1.ApiQuery)({ name: 'sbBranchId', required: true }),
    (0, swagger_1.ApiQuery)({ name: 'sbAccYear', required: true }),
    (0, swagger_1.ApiOkResponse)({
        description: '{ route, code, canVoid, session, printed, printCount, prints[], minutesAfterPost, nextVoidNo, reasons[], void }',
    }),
    (0, swagger_1.ApiNotFoundResponse)({ type: bill_response_dto_1.BillErrorResponseDto }),
    __param(0, (0, common_2.Query)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [bill_lifecycle_dto_1.BillKeysDto]),
    __metadata("design:returntype", Promise)
], BillController.prototype, "voidCheck", null);
__decorate([
    (0, common_2.Post)('amend'),
    (0, common_2.Version)(api_version_1.API_VERSION),
    (0, swagger_1.ApiOperation)({
        summary: 'Amend a POSTED bill (R20): unwind, re-apply, re-post, revision + 1',
        description: 'Gated by sales.allow_posted_amend (409 SALES_AMEND_OFF), baseRevision (409 SALES_REVISION_STALE) ' +
            'and lock 2 (409 SALES_IRN_LIVE / SALES_EWB_LIVE — a declared document is cancelled, never amended).',
    }),
    (0, swagger_1.ApiOkResponse)({ type: bill_response_dto_1.BillSuccessSingleDto }),
    __param(0, (0, common_2.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [bill_lifecycle_dto_1.AmendBillDto]),
    __metadata("design:returntype", Promise)
], BillController.prototype, "amend", null);
__decorate([
    (0, common_2.Post)('delete'),
    (0, common_2.Version)(api_version_1.API_VERSION),
    (0, swagger_1.ApiOperation)({
        summary: 'Soft-delete a DRAFT bill. A POSTED id answers 409 SALES_BILL_POSTED (use /bills/cancel).',
    }),
    (0, swagger_1.ApiOkResponse)({ description: '{ sbId, deleted: true }' }),
    __param(0, (0, common_2.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [bill_lifecycle_dto_1.DeleteBillDto]),
    __metadata("design:returntype", Promise)
], BillController.prototype, "remove", null);
__decorate([
    (0, common_2.Get)('get'),
    (0, common_2.Version)(api_version_1.API_VERSION),
    (0, swagger_1.ApiOperation)({
        summary: 'Get bill by id — header, items, charges, tenders, posting, locks, rights, sources',
    }),
    (0, swagger_1.ApiQuery)({ name: 'sbId', schema: { type: 'string', format: 'uuid' } }),
    (0, swagger_1.ApiQuery)({ name: 'sbCompanyId', schema: { type: 'string', format: 'uuid' } }),
    (0, swagger_1.ApiQuery)({ name: 'sbBranchId', schema: { type: 'string', format: 'uuid' } }),
    (0, swagger_1.ApiQuery)({ name: 'sbAccYear', schema: { type: 'string' } }),
    (0, swagger_1.ApiOkResponse)({ type: bill_response_dto_1.BillSuccessSingleDto }),
    (0, swagger_1.ApiNotFoundResponse)({ type: bill_response_dto_1.BillErrorResponseDto }),
    __param(0, (0, common_2.Query)('sbId', new common_2.ParseUUIDPipe({ version: '7' }))),
    __param(1, (0, common_2.Query)('sbCompanyId', new common_2.ParseUUIDPipe({ version: '7' }))),
    __param(2, (0, common_2.Query)('sbBranchId', new common_2.ParseUUIDPipe({ version: '7' }))),
    __param(3, (0, common_2.Query)('sbAccYear')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, String, String, String]),
    __metadata("design:returntype", Promise)
], BillController.prototype, "getById", null);
__decorate([
    (0, common_2.Get)('voucher-type-choices'),
    (0, common_2.Version)(api_version_1.API_VERSION),
    (0, swagger_1.ApiOperation)({
        summary: 'The bill header’s Voucher Type pick: offered types, next numbers, the counter default',
        description: 'Offered: the company’s active child types of Sales Bill (3), plus 3 itself when it has none or ' +
            'sales.offer_base_bill_type is on. defaultVchrTypeId = the device’s sales.bill_voucher_type when offered, ' +
            'else null (the screen takes the user’s last pick, else choices[0]). nextRefno is not drawn. ' +
            'Menu 12 View (SALES_RIGHT_VIEW).',
    }),
    __param(0, (0, common_2.Query)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [bill_voucher_type_choices_dto_1.BillVoucherTypeChoicesQueryDto]),
    __metadata("design:returntype", Promise)
], BillController.prototype, "voucherTypeChoices", null);
__decorate([
    (0, common_2.Get)('open-sources'),
    (0, common_2.Version)(api_version_1.API_VERSION),
    (0, swagger_1.ApiOperation)({ summary: 'Open challan / order lines of a party a bill can take' }),
    (0, swagger_1.ApiQuery)({ name: 'companyId', schema: { type: 'string', format: 'uuid' } }),
    (0, swagger_1.ApiQuery)({ name: 'branchId', schema: { type: 'string', format: 'uuid' } }),
    (0, swagger_1.ApiQuery)({ name: 'partyId', schema: { type: 'string', format: 'uuid' } }),
    (0, swagger_1.ApiQuery)({ name: 'kind', schema: { type: 'string', enum: ['DC', 'ORDER'] } }),
    (0, swagger_1.ApiQuery)({ name: 'accYear', required: false, schema: { type: 'string' } }),
    __param(0, (0, common_2.Query)('companyId', new common_2.ParseUUIDPipe({ version: '7' }))),
    __param(1, (0, common_2.Query)('branchId', new common_2.ParseUUIDPipe({ version: '7' }))),
    __param(2, (0, common_2.Query)('partyId', new common_2.ParseUUIDPipe({ version: '7' }))),
    __param(3, (0, common_2.Query)('kind')),
    __param(4, (0, common_2.Query)('accYear')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, String, String, String, String]),
    __metadata("design:returntype", Promise)
], BillController.prototype, "openSources", null);
__decorate([
    (0, common_2.Get)('party-context'),
    (0, common_2.Version)(api_version_1.API_VERSION),
    (0, swagger_1.ApiOperation)({ summary: 'Everything the screen needs on customer pick, in one call' }),
    (0, swagger_1.ApiQuery)({ name: 'partyId', schema: { type: 'string', format: 'uuid' } }),
    (0, swagger_1.ApiQuery)({ name: 'companyId', schema: { type: 'string', format: 'uuid' } }),
    (0, swagger_1.ApiQuery)({ name: 'branchId', schema: { type: 'string', format: 'uuid' } }),
    (0, swagger_1.ApiQuery)({ name: 'accYear', schema: { type: 'string' } }),
    (0, swagger_1.ApiQuery)({ name: 'billDate', required: false, schema: { type: 'string', format: 'date' } }),
    __param(0, (0, common_2.Query)('partyId', new common_2.ParseUUIDPipe({ version: '7' }))),
    __param(1, (0, common_2.Query)('companyId', new common_2.ParseUUIDPipe({ version: '7' }))),
    __param(2, (0, common_2.Query)('branchId', new common_2.ParseUUIDPipe({ version: '7' }))),
    __param(3, (0, common_2.Query)('accYear')),
    __param(4, (0, common_2.Query)('billDate')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, String, String, String, String]),
    __metadata("design:returntype", Promise)
], BillController.prototype, "partyContext", null);
__decorate([
    (0, common_2.Put)('delivery-status'),
    (0, common_2.Version)(api_version_1.API_VERSION),
    (0, swagger_1.ApiOperation)({
        summary: 'RETIRED — always 410 SALES_DELIVERY_RETIRED. Delivery is worked out from Delivery Notes ' +
            '(/delivery-notes/*, menu 305); a posted bill\'s Pickup ↔ Dispatch switch is POST /deliveries/mode.',
    }),
    __param(0, (0, common_2.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", void 0)
], BillController.prototype, "deliveryStatus", null);
__decorate([
    (0, common_2.Put)('update-remarks'),
    (0, common_2.Version)(api_version_1.API_VERSION),
    (0, swagger_1.ApiOperation)({ summary: 'Edit the remarks of a POSTED bill — text only' }),
    __param(0, (0, common_2.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [bill_lifecycle_dto_1.UpdateRemarksDto]),
    __metadata("design:returntype", Promise)
], BillController.prototype, "updateRemarks", null);
__decorate([
    (0, common_2.Put)('transport'),
    (0, common_2.Version)(api_version_1.API_VERSION),
    (0, swagger_1.ApiOperation)({
        summary: 'The transport band on its own verb — open between POST and declaration, refused after (GST_DECLARED_LOCKED)',
    }),
    __param(0, (0, common_2.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [bill_lifecycle_dto_1.BillTransportDto]),
    __metadata("design:returntype", Promise)
], BillController.prototype, "transport", null);
__decorate([
    (0, common_2.Get)('tender-context'),
    (0, common_2.Version)(api_version_1.API_VERSION),
    (0, swagger_1.ApiOperation)({ summary: "The re-tender dialog's ONLY read — small, no items, no party context" }),
    (0, swagger_1.ApiQuery)({ name: 'sbId', schema: { type: 'string', format: 'uuid' } }),
    (0, swagger_1.ApiQuery)({ name: 'sbCompanyId', schema: { type: 'string', format: 'uuid' } }),
    (0, swagger_1.ApiQuery)({ name: 'sbBranchId', schema: { type: 'string', format: 'uuid' } }),
    (0, swagger_1.ApiQuery)({ name: 'sbAccYear', schema: { type: 'string' } }),
    __param(0, (0, common_2.Query)('sbId', new common_2.ParseUUIDPipe({ version: '7' }))),
    __param(1, (0, common_2.Query)('sbCompanyId', new common_2.ParseUUIDPipe({ version: '7' }))),
    __param(2, (0, common_2.Query)('sbBranchId', new common_2.ParseUUIDPipe({ version: '7' }))),
    __param(3, (0, common_2.Query)('sbAccYear')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, String, String, String]),
    __metadata("design:returntype", Promise)
], BillController.prototype, "tenderContext", null);
__decorate([
    (0, common_2.Post)('retender'),
    (0, common_2.Version)(api_version_1.API_VERSION),
    (0, swagger_1.ApiOperation)({
        summary: 'Change how it was paid, not what was sold',
        description: 'Voids the rows that did not happen (kept, td_is_voided) and writes what really happened ' +
            '(td_replaces_id). On a POSTED bill posts a TndC contra; the party balance never moves. Needs ' +
            'um_can_retender. Refused when the totals differ, the day is closed, or a PDC has moved.',
    }),
    (0, swagger_1.ApiOkResponse)({ type: bill_response_dto_1.BillSuccessSingleDto }),
    __param(0, (0, common_2.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [bill_lifecycle_dto_1.RetenderBillDto]),
    __metadata("design:returntype", Promise)
], BillController.prototype, "retender", null);
exports.BillController = BillController = __decorate([
    (0, swagger_1.ApiTags)('Bills'),
    (0, swagger_1.ApiBearerAuth)('access-token'),
    (0, swagger_1.ApiUnauthorizedResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto }),
    (0, swagger_1.ApiForbiddenResponse)({ type: bill_response_dto_1.BillErrorResponseDto }),
    (0, swagger_1.ApiConflictResponse)({ type: bill_response_dto_1.BillErrorResponseDto }),
    (0, swagger_1.ApiUnprocessableEntityResponse)({ type: bill_response_dto_1.BillErrorResponseDto }),
    (0, cache_manager_1.CacheTTL)(1),
    (0, common_2.Controller)('bills'),
    (0, common_2.UseFilters)(bill_exception_filter_1.BillExceptionFilter),
    __metadata("design:paramtypes", [bill_service_1.BillService,
        bill_lifecycle_service_1.BillLifecycleService,
        bill_void_service_1.BillVoidService,
        bill_read_service_1.BillReadService,
        bill_band_service_1.BillBandService,
        bill_retender_service_1.BillRetenderService,
        bill_voucher_type_service_1.BillVoucherTypeService,
        bill_auto_charges_service_1.BillAutoChargesService])
], BillController);
//# sourceMappingURL=bill.controller.js.map