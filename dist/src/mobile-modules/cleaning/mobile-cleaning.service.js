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
exports.MobileCleaningService = void 0;
const common_1 = require("@nestjs/common");
const rights_1 = require("../../common/posting/rights");
const request_context_service_1 = require("../../common/request-context/request-context.service");
const module_shared_utils_1 = require("../../common/utils/module-shared.utils");
const prisma_service_1 = require("../../database/prisma/prisma.service");
const stock_cleaning_service_1 = require("../../modules/stocks/stock-conversion/stock-cleaning.service");
const stock_conversion_constants_1 = require("../../modules/stocks/stock-conversion/stock-conversion.constants");
const stock_conversion_service_1 = require("../../modules/stocks/stock-conversion/stock-conversion.service");
const mobile_scope_1 = require("../common/mobile-scope");
let MobileCleaningService = class MobileCleaningService {
    prisma;
    requestContext;
    cleaning;
    conversion;
    constructor(prisma, requestContext, cleaning, conversion) {
        this.prisma = prisma;
        this.requestContext = requestContext;
        this.cleaning = cleaning;
        this.conversion = conversion;
    }
    async open(sent) {
        const userId = (0, mobile_scope_1.requireMobileLogin)(this.requestContext.getUserId());
        await this.requireRight(userId, 'view', 'open the cleanings');
        const device = await (0, mobile_scope_1.resolveMobileDevice)(this.prisma, sent.deviceUid);
        const all = await this.prisma.$queryRaw `
      SELECT b.br_id AS "id", b.br_name AS "name", c.comp_id AS "companyId", c.comp_name AS "company"
        FROM public.branch_master b
        JOIN public.companys c ON c.comp_id = b.br_comp_id
       WHERE b.br_is_active AND NOT b.br_is_deleted AND c.comp_is_active AND NOT c.comp_is_deleted
       ORDER BY c.comp_name, c.comp_id, b.br_name, b.br_id`;
        const own = all.find((b) => b.id === device.devBranchId);
        const manyCompanies = all.some((b) => b.companyId !== all[0].companyId);
        const branches = own || all.length < 2 ? [] : all.map((b) => ({ id: b.id, name: manyCompanies ? `${b.name} (${b.company})` : b.name }));
        const picked = own ?? (all.length === 1 ? all[0] : all.find((b) => b.id === sent.branchId));
        if (!picked)
            return { branch: null, branches };
        const company = { id: picked.companyId, name: picked.company };
        const branch = { id: picked.id, name: picked.name };
        const companyId = company.id;
        const branchId = branch.id;
        const today = await (0, mobile_scope_1.databaseToday)(this.prisma);
        const accYear = await (0, mobile_scope_1.requireMobileAccYear)(this.prisma, companyId, today, 'docDate');
        const q = { companyId, branchId, accYear, docDate: today };
        const [rights, setup, day] = await Promise.all([
            (0, rights_1.loadRights)(this.prisma, userId, stock_conversion_constants_1.STOCK_CONVERSION_MENU_ID),
            this.cleaning.setup(q),
            this.cleaning.day(q),
        ]);
        return {
            company,
            branch,
            branches,
            today,
            accYear,
            canSave: rights.create && rights.post,
            setup,
            day,
        };
    }
    async save(dto) {
        const userId = (0, mobile_scope_1.requireMobileLogin)(this.requestContext.getUserId());
        const posted = await this.conversion.postedMake(dto.clientUuid, dto.companyId, dto.branchId);
        if (posted)
            return answer(dto, posted);
        const device = await (0, mobile_scope_1.resolveMobileDevice)(this.prisma, dto.deviceUid);
        await (0, mobile_scope_1.assertMobileCompany)(this.prisma, dto.companyId);
        const branchId = await (0, mobile_scope_1.requireMobileBranchOfCompany)(this.prisma, dto.companyId, dto.branchId, 'branchId');
        const accYear = await (0, mobile_scope_1.requireMobileAccYear)(this.prisma, dto.companyId, dto.docDate, 'docDate');
        const edit = await this.conversion.changesDraft(dto.clientUuid, accYear);
        await this.requireRight(userId, edit ? 'edit' : 'create', edit ? 'edit a stock conversion' : 'create a stock conversion');
        await this.requireRight(userId, 'post', 'post a stock conversion');
        const [cleaner] = await this.prisma.$queryRaw `
      SELECT 1 AS ok FROM public.employee_master
       WHERE emp_id = ${dto.empId}::uuid AND NOT emp_is_deleted
         AND (emp_company_id IS NULL OR emp_company_id = ${dto.companyId}::uuid)`;
        if (!cleaner) {
            (0, module_shared_utils_1.throwUnprocessable)('Cleaner not found', [
                { field: 'empId', message: "Who cleaned is not in this shop's staff list. Pick who cleaned.", code: stock_conversion_constants_1.ScvErrorCode.CLEANED_BY_REQUIRED },
            ]);
        }
        const recipeLineNo = await this.requireBird(dto.itemId, dto.inputItemId);
        const body = {
            header: {
                newScvId: dto.clientUuid,
                accYear,
                companyId: dto.companyId,
                branchId,
                deviceId: device.devId,
                mode: 'MAKE',
                docDate: dto.docDate,
                toGodownId: dto.toGodownId,
                packedByEmpId: dto.empId,
                post: true,
                confirmKgPerCount: dto.confirmKgPerBird === true,
                confirmAboveLoss: dto.confirmAboveLoss === true,
                confirmBelowCost: dto.confirmBelowCost === true,
            },
            items: [{ lineNo: 1, itemId: dto.itemId, qty: dto.cleanedKg, choices: [{ recipeLineNo, inputItemId: dto.inputItemId }] }],
            inputs: [{ inputItemId: dto.inputItemId, fromGodownId: dto.fromGodownId, count: dto.birds, actualUsed: dto.liveKg ?? null }],
        };
        const { document } = await this.conversion.save(body, { phone: true });
        return answer(dto, document);
    }
    async requireBird(itemId, inputItemId) {
        const made = await this.cleaning.madeFrom(itemId, inputItemId);
        if (made?.recipeLineNo == null) {
            const params = { item: made?.itemName ?? 'This meat', input: made?.inputName ?? 'this bird' };
            (0, module_shared_utils_1.throwUnprocessable)('Not made from this bird', [
                {
                    field: 'inputItemId',
                    message: `${params.item} is not made from ${params.input} now. Pick the right bird, or ask the office to check Made from on the item card.`,
                    code: stock_conversion_constants_1.ScvErrorCode.CHOICE_NOT_LISTED,
                    rule: 'CLEANING',
                    params,
                },
            ]);
        }
        if (!made.counted) {
            (0, module_shared_utils_1.throwUnprocessable)('Not a live bird', [
                {
                    field: 'inputItemId',
                    message: `${made.inputName} is not set up as a live bird now. Ask the office to tick "Count with weight" on its item card, then save this cleaning again.`,
                    code: stock_conversion_constants_1.ScvErrorCode.INPUT_NOT_COUNTED,
                    params: { input: made.inputName },
                },
            ]);
        }
        return made.recipeLineNo;
    }
    async requireRight(userId, right, action) {
        await (0, rights_1.assertMenuRight)(this.prisma, { userId, menuId: stock_conversion_constants_1.STOCK_CONVERSION_MENU_ID, right, codePrefix: stock_conversion_constants_1.SCV_RIGHT_PREFIX, action });
    }
};
exports.MobileCleaningService = MobileCleaningService;
exports.MobileCleaningService = MobileCleaningService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService,
        request_context_service_1.RequestContextService,
        stock_cleaning_service_1.StockCleaningService,
        stock_conversion_service_1.StockConversionService])
], MobileCleaningService);
function answer(dto, document) {
    const input = document.inputs.find((i) => i.inputItemId === dto.inputItemId);
    return {
        clientUuid: dto.clientUuid,
        refno: document.header.refno ?? '',
        status: document.header.status ?? 'DRAFT',
        birds: input?.count ?? null,
        liveKg: input ? (input.actualUsed ?? input.actualUsedDefault) : null,
        cleanedKg: document.items[0]?.qty ?? dto.cleanedKg,
        madePct: input?.madePct ?? null,
    };
}
//# sourceMappingURL=mobile-cleaning.service.js.map