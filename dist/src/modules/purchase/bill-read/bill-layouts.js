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
exports.PurchaseBillLayoutController = exports.PurchaseBillLayoutService = exports.BillLayoutActiveDto = exports.BillLayoutRefDto = exports.SaveBillLayoutDto = exports.PBL = exports.BILL_LAYOUT_MENU_ID = void 0;
const common_1 = require("@nestjs/common");
const swagger_1 = require("@nestjs/swagger");
const class_transformer_1 = require("class-transformer");
const class_validator_1 = require("class-validator");
const api_version_1 = require("../../../common/constants/api-version");
const rights_1 = require("../../../common/posting/rights");
const request_context_service_1 = require("../../../common/request-context/request-context.service");
const prisma_service_1 = require("../../../database/prisma/prisma.service");
const purchase_errors_1 = require("../common/purchase.errors");
const purchase_doc_helpers_1 = require("../common/purchase-doc.helpers");
const purchase_unknown_supplier_1 = require("../common/purchase-unknown-supplier");
const bill_read_company_1 = require("./bill-read.company");
const bill_read_dto_1 = require("./bill-read.dto");
const bill_read_learn_1 = require("./bill-read.learn");
exports.BILL_LAYOUT_MENU_ID = 318;
exports.PBL = { NOT_FOUND: 'PBL_NOT_FOUND', KIND_MISMATCH: 'PBL_KIND_MISMATCH' };
class SaveBillLayoutDto {
    companyId;
    supplierId;
    kind;
    layout;
    isActive;
}
exports.SaveBillLayoutDto = SaveBillLayoutDto;
__decorate([
    (0, swagger_1.ApiProperty)(),
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", String)
], SaveBillLayoutDto.prototype, "companyId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", String)
], SaveBillLayoutDto.prototype, "supplierId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ enum: ['PDF', 'SCAN'], description: 'PDF = bills that carry their text; SCAN = scans and photos.' }),
    (0, class_validator_1.IsIn)(['PDF', 'SCAN']),
    __metadata("design:type", String)
], SaveBillLayoutDto.prototype, "kind", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ description: 'The Layout of purchase/bill-read/parse (its detectedLayout, as the Teach screen corrected it): { kind, table { x0, y0, x1, y1 }, headWords [], columns [ { meaning, x0, x1 } ], spots { billNo, billDate, total } }. layout.kind must be `kind`.',
        type: 'object', additionalProperties: true }),
    (0, class_transformer_1.Type)(() => Object),
    (0, class_validator_1.Validate)(bill_read_dto_1.BillReadLayoutRule),
    __metadata("design:type", Object)
], SaveBillLayoutDto.prototype, "layout", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ description: 'Omitted = a new layout is on, one that exists stays as it is.' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], SaveBillLayoutDto.prototype, "isActive", void 0);
class BillLayoutRefDto {
    pblId;
}
exports.BillLayoutRefDto = BillLayoutRefDto;
__decorate([
    (0, swagger_1.ApiProperty)(),
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", String)
], BillLayoutRefDto.prototype, "pblId", void 0);
class BillLayoutActiveDto extends BillLayoutRefDto {
    active;
}
exports.BillLayoutActiveDto = BillLayoutActiveDto;
__decorate([
    (0, swagger_1.ApiProperty)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], BillLayoutActiveDto.prototype, "active", void 0);
let PurchaseBillLayoutService = class PurchaseBillLayoutService {
    prisma;
    ctx;
    constructor(prisma, ctx) {
        this.prisma = prisma;
        this.ctx = ctx;
    }
    actor() {
        const u = this.ctx.getUserId();
        if (!u)
            (0, purchase_errors_1.purRefuse)('No signed-in user on the request.', 'PUR_NO_USER', 'userId', 401);
        return u;
    }
    workCompany() { return (this.ctx.getCompanyId() ?? '').toLowerCase(); }
    async exists(companyId, supplierId, kind) {
        const [r] = await this.prisma.$queryRaw `
      SELECT count(*) AS n FROM purchase.pur_bill_layout WHERE pbl_id = ${(0, bill_read_learn_1.billLayoutId)(companyId, supplierId, kind)}::uuid AND NOT pbl_is_deleted`;
        return Number(r.n) > 0;
    }
    async save(dto) {
        const actor = this.actor();
        (0, bill_read_company_1.assertWorkCompany)(this.ctx, dto.companyId);
        if (dto.layout.kind !== dto.kind)
            (0, purchase_errors_1.purRefuse)(`The layout says ${dto.layout.kind}, the request says ${dto.kind}.`, exports.PBL.KIND_MISMATCH, 'layout.kind');
        const db = this.prisma;
        await (0, purchase_unknown_supplier_1.assertNotUnknownSupplier)(db, [{ id: dto.supplierId, field: 'supplierId' }]);
        const sup = await (0, purchase_doc_helpers_1.supplierRow)(db, dto.supplierId);
        const problem = (0, purchase_doc_helpers_1.supplierCompanyProblem)(sup, dto.companyId, 'supplierId');
        if (problem)
            (0, purchase_errors_1.purRefuse)(problem.message, problem.code, problem.field);
        const id = (0, bill_read_learn_1.billLayoutId)(dto.companyId, dto.supplierId, dto.kind);
        const layout = JSON.stringify(dto.layout);
        await this.prisma.$executeRaw `
      INSERT INTO purchase.pur_bill_layout (pbl_id, pbl_company_id, pbl_supplier_id, pbl_kind, pbl_version, pbl_layout, pbl_is_active, pbl_created_by)
      VALUES (${id}::uuid, ${dto.companyId}::uuid, ${dto.supplierId}::uuid, ${dto.kind}, 1, ${layout}::jsonb, ${dto.isActive ?? true}, ${actor})
      ON CONFLICT (pbl_id) DO UPDATE SET
        pbl_version = LEAST(pur_bill_layout.pbl_version + 1, 32767), pbl_layout = EXCLUDED.pbl_layout,
        pbl_is_active = CASE WHEN ${dto.isActive ?? null}::boolean IS NULL AND NOT pur_bill_layout.pbl_is_deleted THEN pur_bill_layout.pbl_is_active
                             ELSE COALESCE(${dto.isActive ?? null}::boolean, true) END,
        pbl_is_deleted = false, pbl_modified_on = now(), pbl_modified_by = ${actor}`;
        return this.get(id);
    }
    async setActive(dto) {
        const actor = this.actor();
        const n = await this.prisma.$executeRaw `
      UPDATE purchase.pur_bill_layout SET pbl_is_active = ${dto.active}, pbl_modified_on = now(), pbl_modified_by = ${actor}
       WHERE pbl_id = ${dto.pblId}::uuid AND NOT pbl_is_deleted AND pbl_company_id::text = ${this.workCompany()}`;
        if (!n)
            (0, purchase_errors_1.purNotFound)(`Bill layout ${dto.pblId} not found`, exports.PBL.NOT_FOUND, 'pblId');
        return this.get(dto.pblId);
    }
    async get(pblId) {
        const [row] = await this.prisma.$queryRaw `
      SELECT l.pbl_id AS "pblId", l.pbl_company_id AS "companyId", l.pbl_supplier_id AS "supplierId", s.sup_name AS "supplierName",
             l.pbl_kind AS kind, l.pbl_version::int AS version, l.pbl_layout AS layout, l.pbl_is_active AS "isActive",
             l.pbl_created_on AS "createdOn", l.pbl_created_by AS "createdBy", l.pbl_modified_on AS "modifiedOn", l.pbl_modified_by AS "modifiedBy",
             (SELECT u.usr_login_name FROM public.user_master u WHERE u.usr_id::text = l.pbl_created_by::text) AS "createdByName",
             (SELECT u.usr_login_name FROM public.user_master u WHERE u.usr_id::text = l.pbl_modified_by::text) AS "modifiedByName",
             (SELECT count(*)::int FROM purchase.pur_bill_read_log b WHERE b.pbr_layout_id = l.pbl_id AND NOT b.pbr_is_deleted) AS "billsRead"
        FROM purchase.pur_bill_layout l JOIN purchase.suppliers s ON s.sup_id = l.pbl_supplier_id
       WHERE l.pbl_id = ${pblId}::uuid AND NOT l.pbl_is_deleted AND l.pbl_company_id::text = ${this.workCompany()}`;
        if (!row)
            (0, purchase_errors_1.purNotFound)(`Bill layout ${pblId} not found`, exports.PBL.NOT_FOUND, 'pblId');
        return (0, purchase_doc_helpers_1.jsonSafe)(row);
    }
};
exports.PurchaseBillLayoutService = PurchaseBillLayoutService;
exports.PurchaseBillLayoutService = PurchaseBillLayoutService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService, request_context_service_1.RequestContextService])
], PurchaseBillLayoutService);
let PurchaseBillLayoutController = class PurchaseBillLayoutController {
    service;
    prisma;
    ctx;
    constructor(service, prisma, ctx) {
        this.service = service;
        this.prisma = prisma;
        this.ctx = ctx;
    }
    async right(right, action) {
        await (0, rights_1.assertMenuRight)(this.prisma, { userId: this.ctx.getUserId(), menuId: exports.BILL_LAYOUT_MENU_ID, right, codePrefix: 'PBL', action });
    }
    async get(q) {
        await this.right('view', 'see a supplier bill layout');
        return { success: true, message: 'Bill layout', data: await this.service.get(q.pblId) };
    }
    async save(dto) {
        (0, bill_read_company_1.assertWorkCompany)(this.ctx, dto.companyId);
        const exists = await this.service.exists(dto.companyId, dto.supplierId, dto.kind);
        await this.right(exists ? 'edit' : 'create', exists ? 'save a supplier bill layout again' : 'teach a supplier bill layout');
        const data = await this.service.save(dto);
        return { success: true, message: `Bill layout saved (version ${data.version})`, data };
    }
    async active(dto) {
        await this.right('edit', 'switch a supplier bill layout on or off');
        return { success: true, message: dto.active ? 'Bill layout switched on' : 'Bill layout switched off', data: await this.service.setActive(dto) };
    }
};
exports.PurchaseBillLayoutController = PurchaseBillLayoutController;
__decorate([
    (0, common_1.Get)('get'),
    (0, common_1.Version)(api_version_1.API_VERSION),
    (0, swagger_1.ApiOperation)({ summary: 'One supplier bill layout. View on menu 318. The list is grid 249.',
        description: 'data: { pblId, companyId, supplierId, supplierName, kind PDF | SCAN, version, layout (the Layout of bill-read/parse), isActive, createdOn, createdBy, modifiedOn, modifiedBy, billsRead }. '
            + '403 PBL_RIGHT_VIEW; 404 PBL_NOT_FOUND (also a layout of a company the login does not work in).' }),
    __param(0, (0, common_1.Query)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [BillLayoutRefDto]),
    __metadata("design:returntype", Promise)
], PurchaseBillLayoutController.prototype, "get", null);
__decorate([
    (0, common_1.Post)('save'),
    (0, common_1.Version)(api_version_1.API_VERSION),
    (0, swagger_1.ApiOperation)({ summary: 'Save the layout of a supplier + kind: made at version 1, or saved again at version + 1 (one row per company + supplier + kind; the id is derived from the three). Create on menu 318 for a new one, Edit for one that exists.',
        description: 'data: as /get. 400 VALIDATION_BILL_READ_LAYOUT (the layout is not a Layout); 403 PBL_RIGHT_CREATE / PBL_RIGHT_EDIT / AUTH_COMPANY_NOT_ALLOWED; 404 PUR_SUPPLIER_NOT_FOUND; '
            + '422 PBL_KIND_MISMATCH (layout.kind is not kind), PUR_SUPPLIER_OTHER_COMPANY, PUR_UNKNOWN_SUPPLIER_NOT_HERE.' }),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [SaveBillLayoutDto]),
    __metadata("design:returntype", Promise)
], PurchaseBillLayoutController.prototype, "save", null);
__decorate([
    (0, common_1.Post)('active'),
    (0, common_1.Version)(api_version_1.API_VERSION),
    (0, swagger_1.ApiOperation)({ summary: 'Switch a supplier bill layout on or off (off = Read bill reads that supplier the general way). Edit on menu 318.',
        description: 'data: as /get. 403 PBL_RIGHT_EDIT; 404 PBL_NOT_FOUND.' }),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [BillLayoutActiveDto]),
    __metadata("design:returntype", Promise)
], PurchaseBillLayoutController.prototype, "active", null);
exports.PurchaseBillLayoutController = PurchaseBillLayoutController = __decorate([
    (0, swagger_1.ApiTags)('Purchase — Supplier bill layouts (Read bill)'),
    (0, swagger_1.ApiBearerAuth)(),
    (0, common_1.Controller)('purchase/bill-layouts'),
    __metadata("design:paramtypes", [PurchaseBillLayoutService, prisma_service_1.PrismaService, request_context_service_1.RequestContextService])
], PurchaseBillLayoutController);
//# sourceMappingURL=bill-layouts.js.map