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
exports.BillReadLearnRepository = void 0;
const common_1 = require("@nestjs/common");
const prisma_service_1 = require("../../../database/prisma/prisma.service");
const bill_read_dto_1 = require("./bill-read.dto");
let BillReadLearnRepository = class BillReadLearnRepository {
    prisma;
    constructor(prisma) {
        this.prisma = prisma;
    }
    async learnedNames(companyId, supplierId, nameNorms) {
        if (!nameNorms.length)
            return [];
        const rows = await this.prisma.$queryRaw `
      SELECT psn_name_norm AS name_norm, psn_item_id AS item_id, psn_uom_id AS uom_id
        FROM purchase.pur_supplier_item_name JOIN inventory.item_master im ON im.item_id = psn_item_id
       WHERE psn_company_id = ${companyId}::uuid AND psn_supplier_id = ${supplierId}::uuid
         AND psn_name_norm = ANY(${nameNorms}::text[]) AND NOT psn_is_deleted
         AND im.item_is_active AND NOT im.item_is_deleted AND (im.item_company_id IS NULL OR im.item_company_id = psn_company_id)`;
        return rows.map((r) => ({ nameNorm: r.name_norm, itemId: r.item_id, uomId: r.uom_id }));
    }
    async activeLayout(companyId, supplierId, kind) {
        const [row] = await this.prisma.$queryRaw `
      SELECT pbl_id AS id, pbl_kind AS kind, pbl_version::int AS version, pbl_layout AS layout
        FROM purchase.pur_bill_layout
       WHERE pbl_company_id = ${companyId}::uuid AND pbl_supplier_id = ${supplierId}::uuid AND pbl_kind = ${kind}
         AND pbl_is_active AND NOT pbl_is_deleted
       LIMIT 1`;
        if (!row || (0, bill_read_dto_1.layoutProblem)(row.layout))
            return null;
        return { id: row.id, kind: row.kind, version: Number(row.version), layout: row.layout };
    }
    async readBillEnabled(companyId) {
        const rows = await this.prisma.$queryRaw `
      SELECT out_effective_value AS value
        FROM public.fn_app_settings_effective(${companyId}::uuid, NULL::uuid, NULL::uuid, NULL::uuid)
       WHERE out_asd_key = 'purchase.read_bill'`;
        if (!rows.length)
            return null;
        return ['true', '1', 'yes', 'y', 'on'].includes((rows[0].value ?? '').trim().toLowerCase());
    }
};
exports.BillReadLearnRepository = BillReadLearnRepository;
exports.BillReadLearnRepository = BillReadLearnRepository = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService])
], BillReadLearnRepository);
//# sourceMappingURL=bill-read.repository.js.map