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
exports.PriceListTemplateService = void 0;
exports.stampOf = stampOf;
const common_1 = require("@nestjs/common");
const configured_grid_sql_service_1 = require("../../../common/configured-grid-sql/configured-grid-sql.service");
const prisma_service_1 = require("../../../database/prisma/prisma.service");
const request_context_service_1 = require("../../../common/request-context/request-context.service");
const price_list_errors_1 = require("./price-list.errors");
const price_list_grids_1 = require("./price-list-grids");
const price_list_rules_1 = require("./price-list.rules");
function stampOf(row) {
    return (row.pltModifiedOn ?? row.pltCreatedOn).toISOString();
}
function nowMs() {
    return new Date();
}
let PriceListTemplateService = class PriceListTemplateService {
    prisma;
    requestContext;
    grids;
    constructor(prisma, requestContext, grids) {
        this.prisma = prisma;
        this.requestContext = requestContext;
        this.grids = grids;
    }
    async list(q) {
        await this.assertView();
        const companyId = q.companyId.toLowerCase();
        await (0, price_list_grids_1.assertGridScope)(this.prisma, companyId, null);
        return (0, price_list_grids_1.runPriceListGrid)(this.grids, price_list_grids_1.PRICE_LIST_GRID.TEMPLATES, { icompany_id: companyId }, {
            page: q.page,
            limit: q.limit,
            sortBy: 'name',
            sortDir: 'asc',
            defaultLimit: 200,
        });
    }
    async get(q) {
        await this.assertView();
        const row = await this.live(q.templateId);
        const [user] = await this.prisma.$queryRaw `
      SELECT COALESCE(NULLIF(btrim(usr_display_name), ''), usr_login_name) AS name
        FROM public.user_master WHERE usr_id = ${row.pltModifiedBy ?? row.pltCreatedBy}::uuid`;
        return {
            templateId: row.pltId,
            companyId: row.pltCompanyId,
            name: row.pltName,
            opensWith: row.pltOpensWith,
            choices: row.pltChoices,
            savedBy: user?.name ?? '',
            modifiedOn: stampOf(row),
        };
    }
    async save(dto) {
        const rights = await this.assertView();
        const isNew = !dto.templateId;
        if (isNew)
            (0, price_list_errors_1.assertPriceListRight)(rights, 'create', 'save a new price list template');
        else
            (0, price_list_errors_1.assertPriceListRight)(rights, 'edit', 'change a price list template');
        const name = this.checkName(dto.name);
        const checked = (0, price_list_rules_1.checkTemplateChoices)(dto.choices);
        if (!checked.ok) {
            (0, price_list_errors_1.refuse400)(price_list_errors_1.PRICE_LIST_ERROR.TEMPLATE_CHOICES_INVALID, checked.field, checked.message);
        }
        const companyId = dto.companyId.toLowerCase();
        await (0, price_list_grids_1.assertGridScope)(this.prisma, companyId, null);
        const userId = this.userId();
        return this.prisma.$transaction(async (tx) => {
            let current = null;
            if (!isNew) {
                current = await this.live(dto.templateId, tx);
                if (current.pltCompanyId !== companyId) {
                    (0, price_list_errors_1.refuse404)(price_list_errors_1.PRICE_LIST_ERROR.TEMPLATE_NOT_FOUND, 'templateId', 'This template was deleted.');
                }
                this.checkStamp(current, dto.expectedModifiedOn);
            }
            await this.refuseTakenName(tx, companyId, name, current?.pltId ?? null, null);
            const at = nowMs();
            const opensWith = dto.opensWith ?? false;
            if (opensWith) {
                await tx.priceListTemplate.updateMany({
                    where: {
                        pltCompanyId: companyId,
                        pltOpensWith: true,
                        pltIsDeleted: false,
                        ...(current ? { NOT: { pltId: current.pltId } } : {}),
                    },
                    data: { pltOpensWith: false },
                });
            }
            const saved = current
                ? await tx.priceListTemplate.update({
                    where: { pltId: current.pltId },
                    data: {
                        pltName: name,
                        pltChoices: checked.choices,
                        pltOpensWith: opensWith,
                        pltModifiedOn: at,
                        pltModifiedBy: userId,
                    },
                })
                : await tx.priceListTemplate.create({
                    data: {
                        pltCompanyId: companyId,
                        pltName: name,
                        pltChoices: checked.choices,
                        pltOpensWith: opensWith,
                        pltCreatedOn: at,
                        pltCreatedBy: userId,
                    },
                });
            return { templateId: saved.pltId, modifiedOn: stampOf(saved) };
        });
    }
    async rename(dto) {
        const rights = await this.assertView();
        (0, price_list_errors_1.assertPriceListRight)(rights, 'edit', 'change a price list template');
        const name = this.checkName(dto.name);
        return this.prisma.$transaction(async (tx) => {
            const current = await this.live(dto.templateId, tx);
            this.checkStamp(current, dto.expectedModifiedOn);
            await this.refuseTakenName(tx, current.pltCompanyId, name, current.pltId, 'rename');
            const saved = await tx.priceListTemplate.update({
                where: { pltId: current.pltId },
                data: { pltName: name, pltModifiedOn: nowMs(), pltModifiedBy: this.userId() },
            });
            return { templateId: saved.pltId, modifiedOn: stampOf(saved) };
        });
    }
    async remove(dto) {
        const rights = await this.assertView();
        (0, price_list_errors_1.assertPriceListRight)(rights, 'delete', 'delete a price list template');
        return this.prisma.$transaction(async (tx) => {
            const current = await this.live(dto.templateId, tx);
            this.checkStamp(current, dto.expectedModifiedOn);
            await tx.priceListTemplate.update({
                where: { pltId: current.pltId },
                data: { pltIsDeleted: true, pltOpensWith: false, pltModifiedOn: nowMs(), pltModifiedBy: this.userId() },
            });
            return { templateId: current.pltId };
        });
    }
    userId() {
        return this.requestContext.getUserId() ?? '';
    }
    assertView() {
        return (0, price_list_errors_1.assertPriceListView)(this.prisma, this.requestContext.getUserId());
    }
    async live(templateId, db = this.prisma) {
        const row = await db.priceListTemplate.findFirst({
            where: { pltId: templateId.toLowerCase(), pltIsDeleted: false },
        });
        if (!row)
            (0, price_list_errors_1.refuse404)(price_list_errors_1.PRICE_LIST_ERROR.TEMPLATE_NOT_FOUND, 'templateId', 'This template was deleted.');
        return row;
    }
    checkName(raw) {
        const name = (raw ?? '').trim();
        if (!name)
            (0, price_list_errors_1.refuse400)(price_list_errors_1.PRICE_LIST_ERROR.TEMPLATE_NAME_EMPTY, 'name', 'Give the template a name.');
        if (name.length > price_list_rules_1.TEMPLATE_NAME_MAX) {
            (0, price_list_errors_1.refuse400)(price_list_errors_1.PRICE_LIST_ERROR.TEMPLATE_NAME_TOO_LONG, 'name', 'A template name can have 80 letters.');
        }
        return name;
    }
    checkStamp(row, expected) {
        if (expected === null || expected === undefined)
            return;
        const want = new Date(expected);
        if (Number.isNaN(want.getTime()) || want.toISOString() !== stampOf(row)) {
            (0, price_list_errors_1.refuse409)(price_list_errors_1.PRICE_LIST_ERROR.TEMPLATE_CHANGED, 'expectedModifiedOn', 'Someone changed this template after you opened it.', { data: { templateId: row.pltId, modifiedOn: stampOf(row) } });
        }
    }
    async refuseTakenName(tx, companyId, name, exceptId, action) {
        const [taken] = await tx.$queryRaw `
      SELECT t.plt_id::text AS id, COALESCE(t.plt_modified_on, t.plt_created_on) AS stamp
        FROM inventory.price_list_template t
       WHERE t.plt_company_id = ${companyId}::uuid
         AND t.plt_is_deleted = false
         AND lower(btrim(t.plt_name)) = lower(${name})
         AND (${exceptId}::uuid IS NULL OR t.plt_id <> ${exceptId}::uuid)
       ORDER BY COALESCE(t.plt_modified_on, t.plt_created_on) DESC, t.plt_id DESC
       LIMIT 1`;
        if (!taken)
            return;
        (0, price_list_errors_1.refuse409)(price_list_errors_1.PRICE_LIST_ERROR.TEMPLATE_NAME_TAKEN, 'name', 'A template with this name already exists.', {
            detail: action ? { action } : {},
            data: { existingTemplateId: taken.id, existingModifiedOn: taken.stamp.toISOString() },
        });
    }
};
exports.PriceListTemplateService = PriceListTemplateService;
exports.PriceListTemplateService = PriceListTemplateService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService,
        request_context_service_1.RequestContextService,
        configured_grid_sql_service_1.ConfiguredGridSqlService])
], PriceListTemplateService);
//# sourceMappingURL=price-list-template.service.js.map