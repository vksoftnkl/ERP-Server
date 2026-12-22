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
exports.ItemsQtyPriceMasterService = exports.SLAB_BRANCH_OF_COMPANY_RULE = exports.OTHER_COMPANY_SLAB_RULE = exports.QTY_PRICE_RIGHT_PREFIX = exports.QTY_PRICE_MENU_ID = void 0;
exports.slabOwnerCompany = slabOwnerCompany;
exports.slabValueErrors = slabValueErrors;
const master_tree_helper_1 = require("../utils/master-tree.helper");
const common_1 = require("@nestjs/common");
const configured_grid_sql_service_1 = require("../../../common/configured-grid-sql/configured-grid-sql.service");
const item_qty_price_error_codes_1 = require("./types/item-qty-price-error-codes");
const prisma_service_1 = require("../../../database/prisma/prisma.service");
const audit_log_service_1 = require("../../audit-log/audit-log.service");
const module_service_utils_1 = require("../../../common/utils/module-service.utils");
const rights_1 = require("../../../common/posting/rights");
const auth_error_codes_1 = require("../../auth/types/auth-error-codes");
const selling_price_bulk_types_1 = require("../../stocks/selling-price-bulk/types/selling-price-bulk.types");
const qty_slab_rules_1 = require("./qty-slab.rules");
const module_shared_utils_1 = require("../../../common/utils/module-shared.utils");
const cost_price_bulk_types_1 = require("../../stocks/cost-price-bulk/types/cost-price-bulk.types");
const item_qty_rates_rules_1 = require("../item-qty-rates/item-qty-rates.rules");
const module_list_utils_1 = require("../../../common/utils/module-list.utils");
const request_context_service_1 = require("../../../common/request-context/request-context.service");
const price_master_writer_service_1 = require("../item-price-log/price-master-writer.service");
const price_change_log_types_1 = require("../item-price-log/types/price-change-log.types");
exports.QTY_PRICE_MENU_ID = 244;
exports.QTY_PRICE_RIGHT_PREFIX = 'ITEM_QTY_PRICE';
exports.OTHER_COMPANY_SLAB_RULE = 'OTHER_COMPANY_SLAB';
function slabOwnerCompany(scope) {
    if (scope.companyId)
        return { id: scope.companyId, name: scope.companyName };
    if (scope.branchCompanyId)
        return { id: scope.branchCompanyId, name: scope.branchCompanyName };
    return null;
}
exports.SLAB_BRANCH_OF_COMPANY_RULE = 'SLAB_BRANCH_OF_COMPANY';
function slabValueErrors(row, at = '') {
    const out = [];
    const pct = row.iqp_disc_pct;
    if (pct !== undefined && pct !== null && (pct < 0 || pct >= 100)) {
        out.push({
            field: `${at}iqp_disc_pct`,
            code: item_qty_price_error_codes_1.ItemQtyPriceErrorCode.PCT_RANGE,
            message: `${pct} % off is not allowed: a slab takes from 0 to below 100 % off.`,
        });
    }
    const amounts = [
        ['iqp_flat_off', '₹ off'],
        ['iqp_price', 'The fixed price'],
    ];
    for (const [field, label] of amounts) {
        const value = row[field];
        if (value !== undefined && value !== null && value < 0) {
            out.push({
                field: `${at}${field}`,
                code: item_qty_price_error_codes_1.ItemQtyPriceErrorCode.VALUE_NEGATIVE,
                message: `${label} ${value} is below 0: type 0 or more.`,
            });
        }
    }
    return out;
}
const ITEM_QTY_PRICE_TABLE_NAME = 'item qty price';
const ITEM_QTY_PRICE_AUDIT_SCREEN_NAME = 'Item Qty Price Master';
const ITEM_QTY_PRICE_INCLUDE = {
    item: { select: { itemNameEn: true } },
    itemUnitConversion: { select: { unit: { select: { unit_name: true } } } },
    company: { select: { compName: true } },
    branch: { select: { brName: true } },
    priceLevel: { select: { iplName: true } },
    party: { select: { cusName: true } },
};
let ItemsQtyPriceMasterService = class ItemsQtyPriceMasterService {
    prisma;
    auditLogService;
    configuredGridSqlService;
    requestContextService;
    priceWriter;
    constructor(prisma, auditLogService, configuredGridSqlService, requestContextService, priceWriter) {
        this.prisma = prisma;
        this.auditLogService = auditLogService;
        this.configuredGridSqlService = configuredGridSqlService;
        this.requestContextService = requestContextService;
        this.priceWriter = priceWriter;
    }
    async save(saveItemQtyPriceDto, tx, opts) {
        const saveItems = Array.isArray(saveItemQtyPriceDto)
            ? saveItemQtyPriceDto
            : [saveItemQtyPriceDto];
        const prefix = opts?.fieldPrefix;
        const saveAll = async (client) => {
            const savedItems = [];
            for (const [index, saveItem] of saveItems.entries()) {
                try {
                    savedItems.push(await this.saveItemQtyPrice(client, saveItem));
                }
                catch (error) {
                    throw prefix === undefined ? error : this.atRow(error, `${prefix}${index}.`);
                }
            }
            try {
                await this.assertNoOverlaps(client, savedItems.map((saved) => saved.iqp_id), Array.isArray(saveItemQtyPriceDto) ? 'indexed' : 'single', 'iqp_from_qty');
            }
            catch (error) {
                throw prefix === undefined ? error : this.atRow(error, prefix, true);
            }
            return savedItems;
        };
        try {
            const results = tx ? await saveAll(tx) : await this.prisma.$transaction(saveAll);
            return Array.isArray(saveItemQtyPriceDto) ? results : results[0];
        }
        catch (error) {
            this.handleWriteError(error);
            throw error;
        }
    }
    atRow(error, at, indexed = false) {
        let refusal = error;
        if (!(refusal instanceof common_1.HttpException)) {
            try {
                this.handleWriteError(refusal);
            }
            catch (worded) {
                refusal = worded;
            }
        }
        if (!(refusal instanceof common_1.HttpException)) {
            return refusal;
        }
        const body = refusal.getResponse();
        if (typeof body === 'object' && body !== null && Array.isArray(body.errors)) {
            const coded = body;
            coded.errors = coded.errors.map((detail) => {
                const field = typeof detail.field === 'string' && detail.field ? detail.field : 'request';
                return { ...detail, field: indexed && !/^\d+\./.test(field) ? field : `${at}${field}` };
            });
        }
        return refusal;
    }
    async list(queryDto) {
        const { page, limit, skip } = (0, module_list_utils_1.resolvePagination)(queryDto);
        const where = {
            iqpIsDeleted: false,
            ...(queryDto.iqp_item_id !== undefined && { iqpItemId: queryDto.iqp_item_id }),
            ...(queryDto.iqp_item_unit_id !== undefined && { iqpItemUnitId: queryDto.iqp_item_unit_id }),
            ...(queryDto.iqp_company_id !== undefined && { iqpCompanyId: queryDto.iqp_company_id }),
            ...(queryDto.iqp_branch_id !== undefined && { iqpBranchId: queryDto.iqp_branch_id }),
            ...(queryDto.iqp_party_id !== undefined && { iqpPartyId: queryDto.iqp_party_id }),
            ...(queryDto.iqp_price_level !== undefined && { iqpPriceLevel: queryDto.iqp_price_level }),
            ...(queryDto.iqp_is_active !== undefined && { iqpIsActive: queryDto.iqp_is_active }),
        };
        return (0, module_list_utils_1.runInventoryListQuery)({ page, limit }, {
            configuredGridFn: () => (0, module_list_utils_1.runConfiguredGridQuery)(this.configuredGridSqlService, {
                tableName: ITEM_QTY_PRICE_TABLE_NAME,
                alias: 'item_qty_price_grid',
                search: queryDto.search,
                page,
                limit,
                skip,
            }),
            countFn: () => this.prisma.itemQtyPrice.count({ where }),
            findManyFn: () => this.prisma.itemQtyPrice.findMany({
                where,
                include: ITEM_QTY_PRICE_INCLUDE,
                orderBy: [
                    { iqpItemId: 'asc' },
                    { iqpItemUnitId: 'asc' },
                    { iqpFromQty: 'asc' },
                    { iqpId: 'asc' },
                ],
                skip,
                take: limit,
            }),
            toItemFn: (record) => this.toPayload(record),
        });
    }
    async getById(iqpId) {
        const record = await this.prisma.itemQtyPrice.findFirst({
            where: { iqpId, iqpIsDeleted: false },
            include: ITEM_QTY_PRICE_INCLUDE,
        });
        if (!record) {
            this.throwNotFound(iqpId);
        }
        return this.toPayload(record);
    }
    async softDelete(iqpId, tx) {
        return this.setDeleted(iqpId, true, tx);
    }
    async restore(iqpId, tx) {
        return this.setDeleted(iqpId, false, tx);
    }
    async setDeleted(iqpId, wantDeleted, tx) {
        const ids = Array.isArray(iqpId) ? iqpId : [iqpId];
        const applyAll = async (client) => {
            const results = [];
            for (const id of ids) {
                results.push(await this.setDeletedItemQtyPrice(client, id, wantDeleted));
            }
            if (!wantDeleted) {
                await this.assertNoOverlaps(client, ids, Array.isArray(iqpId) ? 'indexed' : 'single', 'iqp_id');
            }
            return results;
        };
        try {
            const results = tx ? await applyAll(tx) : await this.prisma.$transaction(applyAll);
            return Array.isArray(iqpId) ? results : results[0];
        }
        catch (error) {
            this.handleWriteError(error);
            throw error;
        }
    }
    async assertRight(right, action) {
        return (0, rights_1.assertMenuRight)(this.prisma, {
            userId: this.requestContextService.getUserId(),
            menuId: exports.QTY_PRICE_MENU_ID,
            right,
            codePrefix: exports.QTY_PRICE_RIGHT_PREFIX,
            action,
        });
    }
    async assertSaveRights(rows) {
        if (rows.some((row) => !row.iqp_id)) {
            await this.assertRight('create', 'add qty-wise prices');
        }
        if (rows.some((row) => row.iqp_id)) {
            await this.assertRight('edit', 'change qty-wise prices');
        }
    }
    async assertSaveRightsOfBody(body) {
        const rows = Array.isArray(body) ? body : [];
        if (rows.length) {
            const named = (row) => {
                const id = typeof row === 'object' && row !== null ? row.iqp_id : undefined;
                return id !== undefined && id !== null && id !== '';
            };
            return this.assertSaveRights(rows.map((row) => ({ iqp_id: named(row) ? 'named' : undefined })));
        }
        const userId = this.requestContextService.getUserId();
        const rights = userId ? await (0, rights_1.loadRights)(this.prisma, userId, exports.QTY_PRICE_MENU_ID) : rights_1.NO_RIGHTS;
        if (!rights.create && !rights.edit) {
            await this.assertRight('create', 'add qty-wise prices');
        }
    }
    async ownBranchId() {
        const loggedIn = this.requestContextService.getBranchId();
        if (loggedIn)
            return loggedIn.toLowerCase();
        const userId = this.requestContextService.getUserId();
        if (!userId)
            return null;
        const user = await this.prisma.userMaster.findUnique({
            where: { usrId: userId },
            select: { usrBranchId: true },
        });
        return user?.usrBranchId?.toLowerCase() ?? null;
    }
    throwOtherBranch(fields, own) {
        const message = own
            ? 'A slab for another branch can only be changed by head office. Pick your own branch for the slab.'
            : 'This login has no branch (no branch counter, no branch on the user), so only head office can change qty-wise prices.';
        (0, module_service_utils_1.throwInventoryForbidden)('A slab of another branch needs head office', [
            ...fields.map((field) => ({ field, code: item_qty_price_error_codes_1.ItemQtyPriceErrorCode.OTHER_BRANCH, message })),
        ]);
    }
    async assertOwnBranchSlabs(client, rows, fieldPrefix = '', stored) {
        if (!rows.length || (0, selling_price_bulk_types_1.isHqUserType)(this.requestContextService.getUserType())) {
            return;
        }
        const known = stored ??
            (await this.readStoredSlabs(client, rows.filter((row) => row.iqp_id).map((row) => row.iqp_id)));
        const own = await this.ownBranchId();
        const owned = (branchId) => own !== null && branchId?.toLowerCase() === own;
        const wrong = rows
            .map((row, index) => {
            const before = row.iqp_id ? known.get(row.iqp_id.toLowerCase()) : undefined;
            const after = row.iqp_branch_id !== undefined ? row.iqp_branch_id : (before?.branchId ?? null);
            return {
                index,
                ok: (!before || owned(before.branchId)) && (after === null || owned(after)),
            };
        })
            .filter(({ ok }) => !ok);
        if (wrong.length) {
            this.throwOtherBranch(wrong.map(({ index }) => `${fieldPrefix}${index}.iqp_branch_id`), own);
        }
    }
    async assertOwnBranchSlabIds(client, ids, fieldOf, stored) {
        if (!ids.length || (0, selling_price_bulk_types_1.isHqUserType)(this.requestContextService.getUserType())) {
            return;
        }
        const known = stored ?? (await this.readStoredSlabs(client, ids));
        const own = await this.ownBranchId();
        const wrong = ids
            .map((id, index) => ({ index, slab: known.get(id.toLowerCase()) }))
            .filter(({ slab }) => slab && (own === null || slab.branchId?.toLowerCase() !== own));
        if (wrong.length) {
            this.throwOtherBranch(wrong.map(({ index }) => fieldOf(index)), own);
        }
    }
    async assertOwnBranchSlabsOf(rows) {
        return this.assertOwnBranchSlabs(this.prisma, rows);
    }
    async assertOwnBranchSlabIdsOf(ids) {
        const list = typeof ids === 'string' ? [ids] : ids;
        return this.assertOwnBranchSlabIds(this.prisma, list, (index) => typeof ids === 'string' ? 'iqp_id' : `${index}.iqp_id`);
    }
    async readStoredSlabs(client, ids) {
        const unique = [...new Set(ids.filter(Boolean))];
        if (!unique.length) {
            return new Map();
        }
        const rows = await client.itemQtyPrice.findMany({
            where: { iqpId: { in: unique } },
            select: {
                iqpId: true,
                iqpItemId: true,
                iqpCompanyId: true,
                iqpBranchId: true,
                iqpPriceLevel: true,
                iqpIsDeleted: true,
                company: { select: { compName: true } },
                branch: { select: { brCompId: true, company: { select: { compName: true } } } },
            },
        });
        return new Map(rows.map((row) => [
            row.iqpId.toLowerCase(),
            {
                iqpId: row.iqpId,
                itemId: row.iqpItemId,
                companyId: row.iqpCompanyId ?? null,
                companyName: row.company?.compName ?? null,
                branchId: row.iqpBranchId,
                branchCompanyId: row.branch?.brCompId ?? null,
                branchCompanyName: row.branch?.company?.compName ?? null,
                priceLevel: row.iqpPriceLevel,
                isDeleted: row.iqpIsDeleted,
            },
        ]));
    }
    async assertOwnCompanySlabs(client, rows, companyId, fieldPrefix = '', stored) {
        if (!rows.length) {
            return;
        }
        const known = stored ??
            (await this.readStoredSlabs(client, rows.filter((row) => row.iqp_id).map((row) => row.iqp_id)));
        const foreign = (id) => !!id && (companyId === null || id.toLowerCase() !== companyId.toLowerCase());
        const wrong = rows.flatMap((row, index) => {
            const before = row.iqp_id ? known.get(row.iqp_id.toLowerCase()) : undefined;
            const owner = before ? slabOwnerCompany(before) : null;
            const after = row.iqp_company_id !== undefined ? row.iqp_company_id : (before?.companyId ?? null);
            const other = foreign(owner?.id)
                ? { id: owner.id, name: owner.name }
                : foreign(after)
                    ? { id: after, name: null }
                    : null;
            return other
                ? [{ field: `${fieldPrefix}${index}.iqp_company_id`, iqpId: before?.iqpId ?? null, other }]
                : [];
        });
        if (!wrong.length) {
            return;
        }
        const names = await this.companyNames(client, wrong.filter((w) => !w.other.name).map((w) => w.other.id));
        this.throwOtherCompany(wrong.map((w) => ({
            field: w.field,
            iqpId: w.iqpId,
            companyId: w.other.id,
            companyName: w.other.name ?? names.get(w.other.id.toLowerCase()) ?? null,
        })), companyId);
    }
    async assertOwnCompanySlabIds(client, ids, companyId, fieldOf, stored) {
        if (!ids.length) {
            return;
        }
        const known = stored ?? (await this.readStoredSlabs(client, ids));
        const wrong = ids.flatMap((id, index) => {
            const slab = known.get(id.toLowerCase());
            const owner = slab ? slabOwnerCompany(slab) : null;
            return slab && owner &&
                (companyId === null || owner.id.toLowerCase() !== companyId.toLowerCase())
                ? [
                    {
                        field: fieldOf(index),
                        iqpId: slab.iqpId,
                        companyId: owner.id,
                        companyName: owner.name,
                    },
                ]
                : [];
        });
        if (wrong.length) {
            this.throwOtherCompany(wrong, companyId);
        }
    }
    async assertOwnCompanySlabsOf(rows) {
        return this.assertOwnCompanySlabs(this.prisma, rows, this.requestContextService.getCompanyId());
    }
    async assertOwnCompanySlabIdsOf(ids) {
        const list = typeof ids === 'string' ? [ids] : ids;
        return this.assertOwnCompanySlabIds(this.prisma, list, this.requestContextService.getCompanyId(), (index) => (typeof ids === 'string' ? 'iqp_id' : `${index}.iqp_id`));
    }
    async companyNames(client, ids) {
        const unique = [...new Set(ids.map((id) => id.toLowerCase()))];
        if (!unique.length) {
            return new Map();
        }
        const rows = await client.company.findMany({
            where: { compId: { in: unique } },
            select: { compId: true, compName: true },
        });
        return new Map(rows.map((row) => [row.compId.toLowerCase(), row.compName]));
    }
    throwOtherCompany(wrong, companyId) {
        (0, module_service_utils_1.throwInventoryForbidden)("Another company's slab", [
            ...wrong.map((w) => {
                const company = w.companyName ?? w.companyId;
                return {
                    field: w.field,
                    code: auth_error_codes_1.AuthErrorCode.COMPANY_NOT_ALLOWED,
                    message: companyId
                        ? `This slab is for company ${company}, not the company this login works in: it is ` +
                            'shown here but can be changed only from that company.'
                        : `This login works in no company, so the slab for company ${company} cannot be changed.`,
                    rule: exports.OTHER_COMPANY_SLAB_RULE,
                    iqpId: w.iqpId,
                    companyId: w.companyId,
                    params: { company },
                };
            }),
        ]);
    }
    async assertSlabBranchesOfCompany(client, rows, companyId, fieldPrefix = '', stored) {
        const named = rows.filter((row) => row.iqp_branch_id || (row.iqp_id && row.iqp_branch_id === undefined));
        if (!named.length) {
            return;
        }
        const known = stored ??
            (await this.readStoredSlabs(client, rows.filter((row) => row.iqp_id).map((row) => row.iqp_id)));
        const lower = (id) => id?.toLowerCase() ?? null;
        const candidates = rows.flatMap((row, index) => {
            const before = row.iqp_id ? known.get(row.iqp_id.toLowerCase()) : undefined;
            if (row.iqp_id && !before) {
                return [];
            }
            const branchId = row.iqp_branch_id !== undefined ? row.iqp_branch_id : (before?.branchId ?? null);
            if (!branchId) {
                return [];
            }
            const slabCompany = row.iqp_company_id !== undefined ? row.iqp_company_id : (before?.companyId ?? null);
            return [{ row, index, iqpId: before?.iqpId ?? null, branchId, owner: slabCompany || companyId }];
        });
        if (!candidates.length) {
            return;
        }
        const branchOf = await this.branchesById(client, candidates.map((c) => c.branchId));
        const misplaced = candidates.filter((c) => !c.owner || lower(branchOf.get(lower(c.branchId))?.brCompId) !== lower(c.owner));
        if (!misplaced.length) {
            return;
        }
        const updates = misplaced.filter((c) => c.iqpId).map((c) => c.iqpId);
        const full = updates.length
            ? await client.itemQtyPrice.findMany({ where: { iqpId: { in: updates } } })
            : [];
        const storedOf = new Map(full.map((record) => [record.iqpId.toLowerCase(), (0, item_qty_rates_rules_1.storedSlabOf)(record)]));
        const wrong = misplaced.filter((c) => {
            const was = c.iqpId ? storedOf.get(c.iqpId.toLowerCase()) : undefined;
            return !was || !(0, item_qty_rates_rules_1.sameSlabFigures)((0, item_qty_rates_rules_1.slabAfterSave)(c.row, was), was);
        });
        if (!wrong.length) {
            return;
        }
        const names = await this.companyNames(client, wrong.filter((w) => w.owner).map((w) => w.owner));
        (0, module_service_utils_1.throwInventoryForbidden)("Another company's branch", [
            ...wrong.map((w) => {
                const branch = branchOf.get(lower(w.branchId));
                const branchName = branch?.brName ?? w.branchId;
                const company = w.owner
                    ? (names.get(w.owner.toLowerCase()) ?? w.owner)
                    : 'the company this login works in';
                return {
                    field: `${fieldPrefix}${w.index}.iqp_branch_id`,
                    code: auth_error_codes_1.AuthErrorCode.BRANCH_NOT_ALLOWED,
                    message: w.owner
                        ? `Branch ${branchName} is not a branch of company ${company}: a slab of ${company} ` +
                            'can name only one of its own branches.'
                        : `This login works in no company, so a slab for every company cannot name branch ${branchName}.`,
                    rule: exports.SLAB_BRANCH_OF_COMPANY_RULE,
                    iqpId: w.iqpId,
                    branchId: w.branchId,
                    branchCompanyId: branch?.brCompId ?? null,
                    companyId: w.owner,
                    params: { branch: branchName, company },
                };
            }),
        ]);
    }
    async assertSlabBranchesOfCompanyOf(rows) {
        return this.assertSlabBranchesOfCompany(this.prisma, rows, this.requestContextService.getCompanyId());
    }
    async branchesById(client, ids) {
        const unique = [...new Set(ids.filter((id) => !!id).map((id) => id.toLowerCase()))];
        if (!unique.length) {
            return new Map();
        }
        const rows = await client.branchMaster.findMany({
            where: { brId: { in: unique } },
            select: { brId: true, brCompId: true, brName: true },
        });
        return new Map(rows.map((row) => [row.brId.toLowerCase(), row]));
    }
    async assertItemsVisible(client, entries, companyId, branchId) {
        const ids = [...new Set(entries.map((entry) => entry.itemId.toLowerCase()))];
        if (!ids.length) {
            return;
        }
        const seen = await client.$queryRaw `
      SELECT i.item_id::text AS "itemId"
        FROM inventory.item_master i
       WHERE i.item_id = ANY(${ids}::uuid[])
         AND i.item_is_deleted = false
         AND (i.item_company_id IS NULL OR i.item_company_id = ${companyId}::uuid)
         AND (${branchId}::uuid IS NULL OR i.item_branch_id IS NULL
              OR i.item_branch_id = ${branchId}::uuid)`;
        const visible = new Set(seen.map((row) => row.itemId.toLowerCase()));
        const hidden = entries.filter((entry) => !visible.has(entry.itemId.toLowerCase()));
        if (!hidden.length) {
            return;
        }
        throw new common_1.NotFoundException((0, module_shared_utils_1.buildErrorResponse)('Item not found', [
            ...hidden.map((entry) => ({
                field: entry.field,
                code: cost_price_bulk_types_1.COST_BULK_ITEM_NOT_FOUND,
                message: `No live item ${entry.itemId} at this company${branchId ? ' and branch' : ''}.`,
                itemId: entry.itemId,
            })),
        ]));
    }
    async assertItemsVisibleOf(rows) {
        const known = await this.readStoredSlabs(this.prisma, rows.filter((row) => row.iqp_id).map((row) => row.iqp_id));
        const entries = rows.flatMap((row, index) => {
            const stored = row.iqp_id ? known.get(row.iqp_id.toLowerCase()) : undefined;
            return [
                ...(row.iqp_item_id ? [{ itemId: row.iqp_item_id, field: `${index}.iqp_item_id` }] : []),
                ...(stored && stored.itemId.toLowerCase() !== row.iqp_item_id?.toLowerCase()
                    ? [{ itemId: stored.itemId, field: `${index}.iqp_id` }]
                    : []),
            ];
        });
        return this.assertItemsVisible(this.prisma, entries, this.requestContextService.getCompanyId(), await this.ownBranchId());
    }
    async assertSlabItemsVisibleOf(ids) {
        const list = typeof ids === 'string' ? [ids] : ids;
        const known = await this.readStoredSlabs(this.prisma, list);
        const entries = list.flatMap((id, index) => {
            const slab = known.get(id.toLowerCase());
            return slab
                ? [{ itemId: slab.itemId, field: typeof ids === 'string' ? 'iqp_id' : `${index}.iqp_id` }]
                : [];
        });
        return this.assertItemsVisible(this.prisma, entries, this.requestContextService.getCompanyId(), await this.ownBranchId());
    }
    async assertSellingLevels(client, rows, fieldPrefix = '', stored) {
        if (!rows.length) {
            return;
        }
        const known = stored ??
            (await this.readStoredSlabs(client, rows
                .filter((row) => row.iqp_id && row.iqp_price_level === undefined)
                .map((row) => row.iqp_id)));
        const active = await this.activeSellingLevels(client);
        const wrong = rows
            .map((row, index) => ({
            index,
            level: row.iqp_price_level !== undefined
                ? row.iqp_price_level
                : row.iqp_id
                    ? (known.get(row.iqp_id.toLowerCase())?.priceLevel ?? null)
                    : null,
        }))
            .filter(({ level }) => !(0, qty_slab_rules_1.isSellingSlabLevel)(level, active));
        if (!wrong.length) {
            return;
        }
        (0, module_service_utils_1.throwUnprocessable)('A slab names a price level that is not for sale', [
            ...wrong.map(({ index, level }) => ({
                field: `${fieldPrefix}${index}.iqp_price_level`,
                code: item_qty_price_error_codes_1.ItemQtyPriceErrorCode.LEVEL_NOT_SELLING,
                message: `Price level ${level} is not an active selling level. Pick an active level 1–4 ` +
                    `(${active.length ? active.join(', ') : 'none is active'}), or leave it blank for all levels.`,
            })),
        ]);
    }
    async assertChainSlabsAllowed(client, rows, fieldPrefix = '', stored) {
        if (!rows.length || (0, selling_price_bulk_types_1.isHqUserType)(this.requestContextService.getUserType())) {
            return;
        }
        const known = stored ??
            (await this.readStoredSlabs(client, rows
                .filter((row) => row.iqp_id && row.iqp_branch_id === undefined)
                .map((row) => row.iqp_id)));
        const chain = rows
            .map((row, index) => ({
            index,
            branchId: row.iqp_branch_id !== undefined
                ? row.iqp_branch_id
                : row.iqp_id
                    ? (known.get(row.iqp_id.toLowerCase())?.branchId ?? null)
                    : null,
        }))
            .filter(({ branchId }) => branchId === null);
        if (!chain.length) {
            return;
        }
        (0, module_service_utils_1.throwInventoryForbidden)('A slab for all branches needs head office', [
            ...chain.map(({ index }) => ({
                field: `${fieldPrefix}${index}.iqp_branch_id`,
                code: item_qty_price_error_codes_1.ItemQtyPriceErrorCode.CHAIN_HQ_ONLY,
                message: 'A slab for all branches can only be saved by head office. Pick this branch for the slab.',
            })),
        ]);
    }
    assertSlabValues(rows, fieldPrefix = '') {
        const errors = rows.flatMap((row, index) => slabValueErrors(row, `${fieldPrefix}${index}.`));
        if (errors.length) {
            (0, module_service_utils_1.throwUnprocessable)('A slab value is out of range', errors);
        }
    }
    async assertSellingLevelsOf(rows) {
        return this.assertSellingLevels(this.prisma, rows);
    }
    async assertChainSlabsAllowedOf(rows) {
        return this.assertChainSlabsAllowed(this.prisma, rows);
    }
    async activeSellingLevels(client) {
        const rows = await client.$queryRaw `
      SELECT price_lvl_id::int AS id
        FROM fixed.price_levels
       WHERE price_lvl_id BETWEEN 1 AND 4
         AND price_lvl_is_active IS TRUE
         AND "price_lvl_isDeleted" IS NOT TRUE
       ORDER BY 1`;
        return rows.map((row) => Number(row.id));
    }
    async listForItem(itemId, client = this.prisma) {
        const rows = await client.itemQtyPrice.findMany({
            where: { iqpItemId: itemId, iqpIsDeleted: false },
            include: ITEM_QTY_PRICE_INCLUDE,
            orderBy: [{ iqpItemUnitId: 'asc' }, { iqpFromQty: 'asc' }, { iqpId: 'asc' }],
        });
        return rows.map((row) => this.toPayload(row));
    }
    async saveItemQtyPrice(tx, saveItemQtyPriceDto) {
        if (saveItemQtyPriceDto.iqp_id) {
            return this.updateItemQtyPrice(tx, saveItemQtyPriceDto);
        }
        return this.createItemQtyPrice(tx, saveItemQtyPriceDto);
    }
    async setDeletedItemQtyPrice(tx, iqpId, wantDeleted) {
        const existing = await tx.itemQtyPrice.findFirst({
            where: { iqpId },
            include: ITEM_QTY_PRICE_INCLUDE,
        });
        if (!existing) {
            this.throwNotFound(iqpId);
        }
        (0, master_tree_helper_1.assertDeleteState)(existing.iqpIsDeleted, wantDeleted, {
            label: 'qty price slab',
            idField: 'iqp_id',
            restoreRoute: '/item-qty-prices/restore',
            alreadyDeletedCode: item_qty_price_error_codes_1.ItemQtyPriceErrorCode.ALREADY_DELETED,
            notDeletedCode: item_qty_price_error_codes_1.ItemQtyPriceErrorCode.NOT_DELETED,
        });
        const wasDeleted = existing.iqpIsDeleted;
        const nextDeleted = wantDeleted;
        const modifiedOn = new Date();
        const modifiedBy = this.requestContextService.getUserId() ?? module_service_utils_1.DEFAULT_ACTOR;
        const moved = await this.priceWriter.setQtyPriceDeleted(tx, price_change_log_types_1.PRICE_ORIGIN.QTY_PRICE, iqpId, wasDeleted, { iqpIsDeleted: nextDeleted, iqpModifiedOn: modifiedOn, iqpModifiedBy: modifiedBy });
        if (moved === 0) {
            this.throwNotFound(iqpId);
        }
        const originalRecord = this.toPayload(existing);
        const modifiedRecord = this.toPayload({
            ...existing,
            iqpIsDeleted: nextDeleted,
            iqpModifiedOn: modifiedOn,
            iqpModifiedBy: modifiedBy,
        });
        await this.auditLogService.logEntityChange({
            action: nextDeleted ? 'cancel' : 'update',
            tableName: ITEM_QTY_PRICE_TABLE_NAME,
            screenName: ITEM_QTY_PRICE_AUDIT_SCREEN_NAME,
            screenType: 'master',
            pk: iqpId,
            displayName: this.buildDisplayName(existing),
            originalRecord,
            modifiedRecord,
            userId: modifiedBy,
            notes: nextDeleted ? 'Item qty price soft deleted' : 'Item qty price restored',
        }, tx);
        return { iqp_id: iqpId, deleted: nextDeleted };
    }
    async createItemQtyPrice(tx, saveItemQtyPriceDto) {
        const effectiveFrom = this.parseRequiredDate(saveItemQtyPriceDto.iqp_effective_from, 'iqp_effective_from');
        const effectiveTo = this.parseOptionalDate(saveItemQtyPriceDto.iqp_effective_to, 'iqp_effective_to') ?? null;
        this.validateDateRange(effectiveFrom, effectiveTo);
        this.validateQtyRange(saveItemQtyPriceDto.iqp_from_qty ?? 0, saveItemQtyPriceDto.iqp_to_qty ?? null);
        this.validateValueRanges(saveItemQtyPriceDto);
        this.validatePriceValue(saveItemQtyPriceDto, null);
        await this.assertUnitOfItem(tx, saveItemQtyPriceDto.iqp_item_id, saveItemQtyPriceDto.iqp_item_unit_id);
        const now = new Date();
        const createdBy = (0, module_service_utils_1.resolveActor)(saveItemQtyPriceDto.iqp_created_by, this.requestContextService.getUserId());
        const data = {
            iqpItemId: saveItemQtyPriceDto.iqp_item_id,
            iqpItemUnitId: saveItemQtyPriceDto.iqp_item_unit_id,
            iqpEffectiveFrom: effectiveFrom,
            iqpCreatedOn: now,
            iqpCreatedBy: createdBy,
        };
        this.applyOptionalFields(data, saveItemQtyPriceDto);
        const created = await this.priceWriter.createQtyPrice(tx, price_change_log_types_1.PRICE_ORIGIN.QTY_PRICE, data, ITEM_QTY_PRICE_INCLUDE);
        const payload = this.toPayload(created);
        await this.auditLogService.logEntityChange({
            action: 'New',
            tableName: ITEM_QTY_PRICE_TABLE_NAME,
            screenName: ITEM_QTY_PRICE_AUDIT_SCREEN_NAME,
            screenType: 'master',
            pk: payload.iqp_id,
            displayName: this.buildDisplayName(created),
            originalRecord: null,
            modifiedRecord: payload,
            userId: createdBy,
            notes: 'Item qty price created',
        }, tx);
        return payload;
    }
    async updateItemQtyPrice(tx, saveItemQtyPriceDto) {
        const iqpId = saveItemQtyPriceDto.iqp_id;
        const existing = await tx.itemQtyPrice.findFirst({
            where: { iqpId, iqpIsDeleted: false },
            include: ITEM_QTY_PRICE_INCLUDE,
        });
        if (!existing) {
            this.throwNotFound(iqpId);
        }
        const nextEffectiveFrom = this.parseRequiredDate(saveItemQtyPriceDto.iqp_effective_from, 'iqp_effective_from');
        const nextEffectiveTo = saveItemQtyPriceDto.iqp_effective_to !== undefined
            ? (this.parseOptionalDate(saveItemQtyPriceDto.iqp_effective_to, 'iqp_effective_to') ?? null)
            : existing.iqpEffectiveTo;
        this.validateDateRange(nextEffectiveFrom, nextEffectiveTo);
        const nextFromQty = saveItemQtyPriceDto.iqp_from_qty !== undefined
            ? saveItemQtyPriceDto.iqp_from_qty
            : (0, module_service_utils_1.toNumber)(existing.iqpFromQty);
        const nextToQty = saveItemQtyPriceDto.iqp_to_qty !== undefined
            ? saveItemQtyPriceDto.iqp_to_qty
            : (0, module_service_utils_1.toNullableNumber)(existing.iqpToQty);
        this.validateQtyRange(nextFromQty, nextToQty);
        this.validateValueRanges(saveItemQtyPriceDto);
        this.validatePriceValue(saveItemQtyPriceDto, existing);
        await this.assertUnitOfItem(tx, saveItemQtyPriceDto.iqp_item_id, saveItemQtyPriceDto.iqp_item_unit_id);
        const data = {
            iqpItemId: saveItemQtyPriceDto.iqp_item_id,
            iqpItemUnitId: saveItemQtyPriceDto.iqp_item_unit_id,
            iqpEffectiveFrom: nextEffectiveFrom,
            iqpModifiedOn: new Date(),
            iqpModifiedBy: (0, module_service_utils_1.resolveActor)(saveItemQtyPriceDto.iqp_modified_by, this.requestContextService.getUserId()),
        };
        this.applyOptionalFields(data, saveItemQtyPriceDto);
        const updated = await this.priceWriter.updateQtyPrice(tx, price_change_log_types_1.PRICE_ORIGIN.QTY_PRICE, iqpId, data, ITEM_QTY_PRICE_INCLUDE);
        const payload = this.toPayload(updated);
        await this.auditLogService.logEntityChange({
            action: 'update',
            tableName: ITEM_QTY_PRICE_TABLE_NAME,
            screenName: ITEM_QTY_PRICE_AUDIT_SCREEN_NAME,
            screenType: 'master',
            pk: iqpId,
            displayName: this.buildDisplayName(updated),
            originalRecord: this.toPayload(existing),
            modifiedRecord: payload,
            userId: payload.iqp_modified_by ?? this.requestContextService.getUserId() ?? module_service_utils_1.DEFAULT_ACTOR,
            notes: 'Item qty price updated',
        }, tx);
        return payload;
    }
    applyOptionalFields(data, saveItemQtyPriceDto) {
        if ((0, module_service_utils_1.hasOwnProperty)(saveItemQtyPriceDto, 'iqp_company_id'))
            data.iqpCompanyId = saveItemQtyPriceDto.iqp_company_id;
        if ((0, module_service_utils_1.hasOwnProperty)(saveItemQtyPriceDto, 'iqp_branch_id'))
            data.iqpBranchId = saveItemQtyPriceDto.iqp_branch_id;
        if ((0, module_service_utils_1.hasOwnProperty)(saveItemQtyPriceDto, 'iqp_party_id'))
            data.iqpPartyId = saveItemQtyPriceDto.iqp_party_id;
        if ((0, module_service_utils_1.hasOwnProperty)(saveItemQtyPriceDto, 'iqp_price_level'))
            data.iqpPriceLevel = saveItemQtyPriceDto.iqp_price_level;
        if ((0, module_service_utils_1.hasOwnProperty)(saveItemQtyPriceDto, 'iqp_from_qty'))
            data.iqpFromQty = saveItemQtyPriceDto.iqp_from_qty;
        if ((0, module_service_utils_1.hasOwnProperty)(saveItemQtyPriceDto, 'iqp_to_qty'))
            data.iqpToQty = saveItemQtyPriceDto.iqp_to_qty;
        if ((0, module_service_utils_1.hasOwnProperty)(saveItemQtyPriceDto, 'iqp_price_mode'))
            data.iqpPriceMode = saveItemQtyPriceDto.iqp_price_mode;
        if ((0, module_service_utils_1.hasOwnProperty)(saveItemQtyPriceDto, 'iqp_disc_pct'))
            data.iqpDiscPct = saveItemQtyPriceDto.iqp_disc_pct;
        if ((0, module_service_utils_1.hasOwnProperty)(saveItemQtyPriceDto, 'iqp_flat_off'))
            data.iqpFlatOff = saveItemQtyPriceDto.iqp_flat_off;
        if ((0, module_service_utils_1.hasOwnProperty)(saveItemQtyPriceDto, 'iqp_price'))
            data.iqpPrice = saveItemQtyPriceDto.iqp_price;
        if ((0, module_service_utils_1.hasOwnProperty)(saveItemQtyPriceDto, 'iqp_is_tax_incl'))
            data.iqpIsTaxIncl = saveItemQtyPriceDto.iqp_is_tax_incl;
        if ((0, module_service_utils_1.hasOwnProperty)(saveItemQtyPriceDto, 'iqp_effective_to'))
            data.iqpEffectiveTo = this.parseOptionalDate(saveItemQtyPriceDto.iqp_effective_to, 'iqp_effective_to');
        if ((0, module_service_utils_1.hasOwnProperty)(saveItemQtyPriceDto, 'iqp_is_active'))
            data.iqpIsActive = saveItemQtyPriceDto.iqp_is_active;
        if ((0, module_service_utils_1.hasOwnProperty)(saveItemQtyPriceDto, 'iqp_sync_date'))
            data.iqpSyncDate = this.parseOptionalDate(saveItemQtyPriceDto.iqp_sync_date, 'iqp_sync_date');
    }
    validateValueRanges(saveItemQtyPriceDto) {
        const errors = slabValueErrors(saveItemQtyPriceDto);
        if (errors.length) {
            (0, module_service_utils_1.throwUnprocessable)('A slab value is out of range', errors);
        }
    }
    validatePriceValue(saveItemQtyPriceDto, existing) {
        const mode = saveItemQtyPriceDto.iqp_price_mode ?? existing?.iqpPriceMode ?? 'P';
        const [field, sent, stored] = mode === 'F'
            ? ['iqp_price', saveItemQtyPriceDto.iqp_price, existing?.iqpPrice]
            : mode === 'R'
                ? ['iqp_flat_off', saveItemQtyPriceDto.iqp_flat_off, existing?.iqpFlatOff]
                : ['iqp_disc_pct', saveItemQtyPriceDto.iqp_disc_pct, existing?.iqpDiscPct];
        const value = sent !== undefined ? sent : (0, module_service_utils_1.toNullableNumber)(stored ?? null);
        if (value === null || value === undefined) {
            (0, module_service_utils_1.throwInventoryBadRequest)('Validation failed', [
                {
                    field,
                    code: item_qty_price_error_codes_1.ItemQtyPriceErrorCode.VALUE_REQUIRED,
                    message: `Price mode ${mode} needs ${field}.`,
                },
            ]);
        }
    }
    async assertUnitOfItem(tx, itemId, itemUnitId) {
        const unit = await tx.itemUnitConversion.findFirst({
            where: { iucId: itemUnitId, iucItemId: itemId, iucIsDeleted: false },
            select: { iucId: true },
        });
        if (!unit) {
            (0, module_service_utils_1.throwInventoryBadRequest)('Validation failed', [
                {
                    field: 'iqp_item_unit_id',
                    code: item_qty_price_error_codes_1.ItemQtyPriceErrorCode.UNIT_NOT_OF_ITEM,
                    message: `${itemUnitId} is not a live unit of item ${itemId}.`,
                },
            ]);
        }
    }
    async assertNoOverlaps(tx, iqpIds, shape, column) {
        if (!iqpIds.length) {
            return;
        }
        await tx.$queryRaw `
      SELECT count(pg_advisory_xact_lock(hashtext('inventory.item_qty_price'), hashtext(k)))::int AS locked
        FROM (SELECT DISTINCT iqp_item_id::text AS k
                FROM inventory.item_qty_price
               WHERE iqp_id = ANY(${iqpIds}::uuid[])
               ORDER BY 1) AS items
    `;
        const [clash] = await tx.$queryRaw `
      SELECT r.iqp_id::text,
             o.iqp_id::text                AS other_id,
             o.iqp_from_qty::text          AS other_from,
             o.iqp_to_qty::text            AS other_to,
             o.iqp_effective_from::text    AS other_effective_from,
             o.iqp_effective_to::text      AS other_effective_to
        FROM inventory.item_qty_price r
        JOIN inventory.item_qty_price o
          ON o.iqp_id <> r.iqp_id
         AND o.iqp_is_deleted = false
         AND o.iqp_item_id = r.iqp_item_id
         AND o.iqp_item_unit_id = r.iqp_item_unit_id
         AND o.iqp_company_id IS NOT DISTINCT FROM r.iqp_company_id
         AND o.iqp_branch_id IS NOT DISTINCT FROM r.iqp_branch_id
         AND o.iqp_party_id IS NOT DISTINCT FROM r.iqp_party_id
         AND o.iqp_price_level IS NOT DISTINCT FROM r.iqp_price_level
         AND o.iqp_from_qty < COALESCE(r.iqp_to_qty, 'Infinity'::numeric)
         AND r.iqp_from_qty < COALESCE(o.iqp_to_qty, 'Infinity'::numeric)
         AND o.iqp_effective_from <= COALESCE(r.iqp_effective_to, 'infinity'::date)
         AND r.iqp_effective_from <= COALESCE(o.iqp_effective_to, 'infinity'::date)
       WHERE r.iqp_id = ANY(${iqpIds}::uuid[])
         AND r.iqp_is_deleted = false
       ORDER BY array_position(${iqpIds}::uuid[], r.iqp_id), o.iqp_from_qty, o.iqp_id
       LIMIT 1
    `;
        if (!clash) {
            return;
        }
        const index = iqpIds.indexOf(clash.iqp_id);
        const range = `${clash.other_from}–${clash.other_to ?? 'above'}`;
        const dates = `${clash.other_effective_from} to ${clash.other_effective_to ?? 'open'}`;
        (0, module_service_utils_1.throwInventoryConflict)('Qty price slabs overlap', [
            {
                field: shape === 'indexed' ? `${index}.${column}` : column,
                code: item_qty_price_error_codes_1.ItemQtyPriceErrorCode.OVERLAP,
                message: `The qty range overlaps slab ${clash.other_id} (${range}, ${dates}) for the same ` +
                    'item, unit and scope. Close one range where the other starts, or end one date first.',
            },
        ]);
    }
    validateDateRange(effectiveFrom, effectiveTo) {
        if (!effectiveTo) {
            return;
        }
        if (effectiveFrom.getTime() > effectiveTo.getTime()) {
            (0, module_service_utils_1.throwInventoryBadRequest)('Validation failed', [
                {
                    field: 'iqp_effective_to',
                    code: item_qty_price_error_codes_1.ItemQtyPriceErrorCode.DATE_RANGE_INVALID,
                    message: 'iqp_effective_to must be greater than or equal to iqp_effective_from',
                },
            ]);
        }
    }
    validateQtyRange(fromQty, toQty) {
        if (toQty === null) {
            return;
        }
        if (fromQty >= toQty) {
            (0, module_service_utils_1.throwInventoryBadRequest)('Validation failed', [
                {
                    field: 'iqp_to_qty',
                    code: item_qty_price_error_codes_1.ItemQtyPriceErrorCode.QTY_RANGE_INVALID,
                    message: 'iqp_to_qty must be greater than iqp_from_qty',
                },
            ]);
        }
    }
    parseRequiredDate(value, fieldName) {
        const parsedDate = new Date(value);
        if (Number.isNaN(parsedDate.getTime())) {
            (0, module_service_utils_1.throwInventoryBadRequest)('Validation failed', [
                {
                    field: fieldName,
                    code: item_qty_price_error_codes_1.ItemQtyPriceErrorCode.DATE_INVALID,
                    message: `${fieldName} must be a valid date`,
                },
            ]);
        }
        return parsedDate;
    }
    parseOptionalDate(value, fieldName) {
        if (value === undefined) {
            return undefined;
        }
        if (value === null) {
            return null;
        }
        const parsedDate = new Date(value);
        if (Number.isNaN(parsedDate.getTime())) {
            (0, module_service_utils_1.throwInventoryBadRequest)('Validation failed', [
                {
                    field: fieldName,
                    code: item_qty_price_error_codes_1.ItemQtyPriceErrorCode.DATE_INVALID,
                    message: `${fieldName} must be a valid date`,
                },
            ]);
        }
        return parsedDate;
    }
    toPayload(record) {
        return {
            iqp_id: record.iqpId,
            iqp_company_id: record.iqpCompanyId,
            iqp_branch_id: record.iqpBranchId,
            iqp_party_id: record.iqpPartyId,
            iqp_price_level: record.iqpPriceLevel,
            iqp_item_id: record.iqpItemId,
            iqp_item_unit_id: record.iqpItemUnitId,
            iqp_from_qty: (0, module_service_utils_1.toNumber)(record.iqpFromQty),
            iqp_to_qty: (0, module_service_utils_1.toNullableNumber)(record.iqpToQty),
            iqp_price_mode: record.iqpPriceMode,
            iqp_disc_pct: (0, module_service_utils_1.toNullableNumber)(record.iqpDiscPct),
            iqp_flat_off: (0, module_service_utils_1.toNullableNumber)(record.iqpFlatOff),
            iqp_price: (0, module_service_utils_1.toNullableNumber)(record.iqpPrice),
            iqp_is_tax_incl: record.iqpIsTaxIncl,
            iqp_effective_from: record.iqpEffectiveFrom?.toISOString(),
            iqp_effective_to: record.iqpEffectiveTo ? record.iqpEffectiveTo.toISOString() : null,
            iqp_is_active: record.iqpIsActive,
            iqp_is_deleted: record.iqpIsDeleted,
            iqp_sync_date: record.iqpSyncDate ? record.iqpSyncDate.toISOString() : null,
            iqp_created_on: record.iqpCreatedOn.toISOString(),
            iqp_created_by: record.iqpCreatedBy,
            iqp_modified_on: record.iqpModifiedOn.toISOString(),
            iqp_modified_by: record.iqpModifiedBy,
            iqp_item_name: record.item?.itemNameEn ?? null,
            iqp_unit_name: record.itemUnitConversion?.unit?.unit_name ?? null,
            iqp_company_name: record.company?.compName ?? null,
            iqp_branch_name: record.branch?.brName ?? null,
            iqp_price_level_name: record.priceLevel?.iplName ?? null,
            iqp_party_name: record.party?.cusName ?? null,
        };
    }
    buildDisplayName(record) {
        const levelSegment = record.iqpPriceLevel ?? 'ALL';
        const upperSegment = record.iqpToQty !== null ? (0, module_service_utils_1.toNumber)(record.iqpToQty) : 'ABOVE';
        return `${record.iqpItemId}:${record.iqpItemUnitId}:L${levelSegment}:[${(0, module_service_utils_1.toNumber)(record.iqpFromQty)}-${upperSegment})`;
    }
    handleWriteError(error) {
        (0, module_service_utils_1.throwOnUniqueConstraintError)(error, 'Item qty price already exists', [
            {
                field: 'iqp_item_id',
                code: item_qty_price_error_codes_1.ItemQtyPriceErrorCode.DUPLICATE,
                message: 'Duplicate qty price slab is not allowed',
            },
        ]);
        if ((0, module_service_utils_1.isForeignKeyConstraintError)(error)) {
            (0, module_service_utils_1.throwInventoryBadRequest)('Invalid relation reference', [
                {
                    field: 'iqp_item_id',
                    code: item_qty_price_error_codes_1.ItemQtyPriceErrorCode.REFERENCE_NOT_FOUND,
                    message: 'Referenced item, unit, company, branch, or party does not exist',
                },
            ]);
        }
    }
    throwNotFound(iqpId) {
        (0, module_service_utils_1.throwInventoryNotFound)('Item qty price not found', 'iqp_id', `No item qty price found with id ${iqpId}`, item_qty_price_error_codes_1.ItemQtyPriceErrorCode.NOT_FOUND);
    }
};
exports.ItemsQtyPriceMasterService = ItemsQtyPriceMasterService;
exports.ItemsQtyPriceMasterService = ItemsQtyPriceMasterService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService,
        audit_log_service_1.AuditLogService,
        configured_grid_sql_service_1.ConfiguredGridSqlService,
        request_context_service_1.RequestContextService,
        price_master_writer_service_1.PriceMasterWriter])
], ItemsQtyPriceMasterService);
//# sourceMappingURL=items-qty-price-master.service.js.map