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
exports.ItemRecipeService = exports.ITEM_BULK_GODOWN_ID_NAMESPACE = void 0;
exports.bulkGodownId = bulkGodownId;
exports.inputLevelBreak = inputLevelBreak;
exports.usersLevelBreak = usersLevelBreak;
const node_crypto_1 = require("node:crypto");
const common_1 = require("@nestjs/common");
const client_1 = require("@prisma/client");
const prisma_service_1 = require("../../../database/prisma/prisma.service");
const request_context_service_1 = require("../../../common/request-context/request-context.service");
const rights_1 = require("../../../common/posting/rights");
const module_service_utils_1 = require("../../../common/utils/module-service.utils");
const app_setting_value_service_1 = require("../../settings/appSettings/app-setting-value.service");
const stock_cost_reader_1 = require("../../stocks/selling-price-bulk/stock-cost.reader");
const selling_price_bulk_types_1 = require("../../stocks/selling-price-bulk/types/selling-price-bulk.types");
const stock_error_codes_1 = require("../../stocks/types/stock-error-codes");
const item_error_codes_1 = require("../items-master/types/item-error-codes");
const price_master_writer_service_1 = require("../item-price-log/price-master-writer.service");
const price_change_log_types_1 = require("../item-price-log/types/price-change-log.types");
const item_tax_rate_helper_1 = require("../utils/item-tax-rate.helper");
const item_recipe_gateway_1 = require("./item-recipe.gateway");
const item_recipe_error_codes_1 = require("./item-recipe-error-codes");
const recipe_cost_rules_1 = require("./recipe-cost.rules");
const recipe_facts_query_dto_1 = require("./dto/recipe-facts-query.dto");
exports.ITEM_BULK_GODOWN_ID_NAMESPACE = '3b7e2f90-5c14-4d6a-9e2b-7a1c0d4f8e63';
function bulkGodownId(itemId, branchId) {
    const hash = (0, node_crypto_1.createHash)('sha1')
        .update(Buffer.from(exports.ITEM_BULK_GODOWN_ID_NAMESPACE.replace(/-/g, ''), 'hex'))
        .update(`${itemId.toLowerCase()}|${branchId.toLowerCase()}`, 'utf8')
        .digest();
    hash[6] = (hash[6] & 0x0f) | 0x50;
    hash[8] = (hash[8] & 0x3f) | 0x80;
    const hex = hash.subarray(0, 16).toString('hex');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
const num = (value) => value === null || value === undefined ? null : new client_1.Prisma.Decimal(value).toNumber();
const unique = (ids) => [
    ...new Set(ids.filter((id) => !!id)),
];
const qtyWords = (qty, unit) => `${qty.toDecimalPlaces(3).toFixed()}${unit ? ` ${unit}` : ''}`;
let ItemRecipeService = class ItemRecipeService {
    prisma;
    gateway;
    requestContext;
    appSettings;
    priceWriter;
    constructor(prisma, gateway, requestContext, appSettings, priceWriter) {
        this.prisma = prisma;
        this.gateway = gateway;
        this.requestContext = requestContext;
        this.appSettings = appSettings;
        this.priceWriter = priceWriter;
    }
    async inputCosts(client, scope, inputIds, known) {
        const ids = unique(inputIds);
        const items = known ?? (await this.gateway.items(client, ids));
        const withRecipe = ids.filter((id) => (items.get(id)?.recipeRowCount ?? 0) > 0);
        const innerRows = await this.gateway.recipeRows(client, withRecipe);
        const plain = ids.filter((id) => !withRecipe.includes(id));
        const lineCosts = await this.gateway.baseLineCosts(client, scope, [
            ...plain,
            ...innerRows.map((row) => row.inputItemId),
        ]);
        const costs = new Map();
        for (const id of plain) {
            const costWot = lineCosts.get(id)?.costWot ?? null;
            costs.set(id, { costWot, source: costWot ? 'LINE' : 'NONE' });
        }
        for (const id of withRecipe) {
            const result = (0, recipe_cost_rules_1.recipeCostWot)(innerRows
                .filter((row) => row.itemId === id)
                .map((row) => toCostLine(row, lineCosts.get(row.inputItemId)?.costWot ?? null)), items.get(id)?.packingCharge ?? 0);
            costs.set(id, { costWot: result.costWot, source: result.costWot ? 'RECIPE' : 'NONE' });
        }
        return { costs, items };
    }
    async recipeCosts(client, scope, madeItemIds) {
        const rows = await this.gateway.recipeRows(client, madeItemIds);
        if (!rows.length) {
            return new Map();
        }
        const made = await this.gateway.items(client, unique(rows.map((row) => row.itemId)));
        const { costs } = await this.inputCosts(client, scope, rows.map((row) => row.inputItemId));
        const out = new Map();
        for (const itemId of unique(rows.map((row) => row.itemId))) {
            out.set(itemId, (0, recipe_cost_rules_1.recipeCostWot)(rows
                .filter((row) => row.itemId === itemId)
                .map((row) => toCostLine(row, costs.get(row.inputItemId)?.costWot ?? null)), made.get(itemId)?.packingCharge ?? 0));
        }
        return out;
    }
    async lineKeys(client, scope, lines) {
        const costs = await this.recipeCosts(client, scope, lines.map((line) => line.itemId));
        return lines.map((line) => {
            const result = costs.get(line.itemId);
            if (!result) {
                return {
                    ...line,
                    recipeCostWot: null,
                    recipeCost: null,
                    recipeText: null,
                    recipeMissing: null,
                };
            }
            const factor = new client_1.Prisma.Decimal(line.unitFactor ?? 1);
            const wot = result.costWot
                ? result.costWot.times(factor).toDecimalPlaces(recipe_cost_rules_1.RECIPE_COST_DP, client_1.Prisma.Decimal.ROUND_HALF_UP)
                : null;
            return {
                ...line,
                recipeCostWot: num(wot),
                recipeCost: wot ? (0, stock_cost_reader_1.stockCostWithGst)(wot, line.taxPerc) : null,
                recipeText: (0, recipe_cost_rules_1.recipeText)(result, { unitFactor: factor, unitName: line.unitName }),
                recipeMissing: result.missing
                    ? (result.missing.inputName ?? result.missing.inputItemId)
                    : null,
            };
        });
    }
    async facts(query) {
        await (0, rights_1.assertMenuRight)(this.prisma, {
            userId: this.requestContext.getUserId(),
            menuId: item_recipe_error_codes_1.ITEMS_MENU_ID,
            right: 'view',
            codePrefix: 'ITEM_RECIPE',
            action: 'open the item card',
        });
        const client = this.prisma;
        const scopes = query.scopes ?? [];
        await this.assertFactsScope(client, query.companyId, query.branchId, scopes);
        const { companyId, branchId } = query;
        const itemId = query.itemId ?? null;
        const savedRows = itemId ? await this.gateway.recipeRows(client, [itemId]) : [];
        const typedIds = query.inputIds ?? [];
        const candidateIds = unique([...savedRows.map((row) => row.inputItemId), ...typedIds]).filter((id) => id !== itemId);
        const allItems = await this.gateway.items(client, [
            ...candidateIds,
            ...(itemId ? [itemId] : []),
        ]);
        const inputIds = candidateIds.filter((id) => allItems.has(id));
        const { costs } = await this.inputCosts(client, { companyId, branchId }, inputIds, allItems);
        const costsByScope = new Map();
        for (const scope of scopes) {
            costsByScope.set(scope, scope === branchId.toLowerCase()
                ? costs
                : (await this.inputCosts(client, { companyId, branchId: scope === recipe_facts_query_dto_1.ALL_BRANCHES_SCOPE ? null : scope }, inputIds, allItems)).costs);
        }
        const taxes = await (0, item_tax_rate_helper_1.resolveItemTaxRates)(client, inputIds);
        const branch = (await this.gateway.branches(client, [branchId])).get(branchId) ?? null;
        const setting = await this.bulkGodownOf(client, companyId, branchId);
        const users = await this.gateway.usersOf(client, [...inputIds, ...(itemId ? [itemId] : [])]);
        const packUsers = new Set(users.filter((u) => u.isPackOfInput).map((u) => u.inputItemId));
        const ownRows = new Map((await this.gateway.bulkGodowns(client, inputIds, branchId))
            .filter((row) => row.godownOk)
            .map((row) => [row.itemId, row]));
        const item = itemId ? (allItems.get(itemId) ?? null) : null;
        const isFamilyHead = (id) => users.some((u) => u.inputItemId === id && u.isPackOfInput && u.isFirstChoice);
        const firstInput = (0, recipe_cost_rules_1.firstChoices)(savedRows)[0]?.inputItemId ?? inputIds[0] ?? null;
        const familyHead = itemId && isFamilyHead(itemId)
            ? itemId
            : firstInput && (item?.isPackOfInput || isFamilyHead(firstInput))
                ? firstInput
                : null;
        const familyParts = familyHead
            ? users.filter((u) => u.inputItemId === familyHead && u.isPackOfInput && u.isFirstChoice)
            : [];
        const usedInRows = itemId ? users.filter((u) => u.inputItemId === itemId) : [];
        const stock = await this.gateway.saleableStock(client, { companyId, branchId }, [
            ...inputIds,
            ...usedInRows.map((u) => u.itemId),
            ...familyParts.map((u) => u.itemId),
            ...(familyHead ? [familyHead] : []),
        ]);
        const shopGodownId = branch?.defaultGodownId ?? null;
        const inputs = inputIds.map((id) => {
            const info = allItems.get(id);
            const own = ownRows.get(id);
            const isBulk = packUsers.has(id);
            const [godownId, godownName, rule] = own
                ? [own.godownId, own.godownName, 'OWN_ROW']
                : isBulk && setting
                    ? [setting.godownId, setting.godownName, 'BULK_GODOWN']
                    : [shopGodownId, branch?.defaultGodownName ?? null, 'SHOP'];
            const cost = costs.get(id) ?? { costWot: null, source: 'NONE' };
            return {
                itemId: id,
                itemName: info.itemName,
                baseUnitId: info.baseUnitId,
                baseUnitName: info.baseUnitName,
                baseUnitUqc: info.baseUnitUqc,
                taxPerc: taxes.get(id)?.taxPerc ?? 0,
                lineCostWot: num(cost.costWot),
                lineCostSource: cost.source,
                lineCostWotByScope: Object.fromEntries(scopes.map((scope) => [scope, num(costsByScope.get(scope)?.get(id)?.costWot ?? null)])),
                hasRecipe: info.recipeRowCount > 0,
                isPackOfInput: info.isPackOfInput,
                recipeLineCount: info.recipeLineCount,
                stockPolicy: info.stockPolicy,
                isBulk,
                isActive: info.isActive && !info.isDeleted,
                isService: info.isService,
                takenFromGodownId: godownId,
                takenFromGodownName: godownName,
                takenFromRule: rule,
                stockQty: stock.at(id, godownId).toNumber(),
            };
        });
        const shelf = await this.gateway.shelfLevels(client, { branchId, godownId: shopGodownId }, usedInRows.map((u) => u.itemId));
        const usedIn = usedInRows.map((u) => ({
            itemId: u.itemId,
            itemName: u.itemName,
            baseUnitName: u.baseUnitName,
            qtyPer1: u.qtyPer1.toNumber(),
            lineNo: u.lineNo,
            choiceNo: u.choiceNo,
            isPackOfInput: u.isPackOfInput,
            stockPolicy: u.stockPolicy,
            shelfMin: num(shelf.get(u.itemId)?.minLevel),
            fillUpTo: num(shelf.get(u.itemId)?.maxLevel),
            onShelf: (shopGodownId ? stock.at(u.itemId, shopGodownId) : stock.total(u.itemId)).toNumber(),
        }));
        let family = null;
        if (familyHead) {
            const head = allItems.get(familyHead) ??
                (await this.gateway.items(client, [familyHead])).get(familyHead);
            const seen = new Set();
            const parts = familyParts
                .filter((u) => (seen.has(u.itemId) ? false : (seen.add(u.itemId), true)))
                .sort((a, b) => b.qtyPer1.comparedTo(a.qtyPer1) || a.itemName.localeCompare(b.itemName))
                .map((u) => {
                const qty = stock.total(u.itemId);
                return {
                    itemId: u.itemId,
                    itemName: u.itemName,
                    qty: qty.toNumber(),
                    unitName: u.baseUnitName,
                    qtyPer1: u.qtyPer1.toNumber(),
                    inBase: qty
                        .times(u.qtyPer1)
                        .toDecimalPlaces(6, client_1.Prisma.Decimal.ROUND_HALF_UP)
                        .toNumber(),
                };
            });
            const loose = stock.total(familyHead);
            const total = parts.reduce((sum, p) => sum.plus(p.inBase), loose);
            family = {
                inputItemId: familyHead,
                inputName: head.itemName,
                baseUnitName: head.baseUnitName,
                looseQty: loose.toNumber(),
                parts,
                total: total.toNumber(),
            };
        }
        const companyBranches = await this.gateway.companyBranches(client, companyId);
        const branches = [];
        for (const b of companyBranches) {
            const set = b.branchId === branchId ? setting : await this.bulkGodownOf(client, companyId, b.branchId);
            branches.push({
                branchId: b.branchId,
                branchName: b.branchName,
                settingGodownId: set?.godownId ?? null,
                settingGodownName: set?.godownName ?? null,
                defaultGodownId: b.defaultGodownId,
                defaultGodownName: b.defaultGodownName,
            });
        }
        return {
            inputs,
            usedIn,
            family,
            bulkGodown: {
                settingGodownId: setting?.godownId ?? null,
                settingGodownName: setting?.godownName ?? null,
                branchDefaultGodownId: shopGodownId,
                branchDefaultGodownName: branch?.defaultGodownName ?? null,
            },
            branches,
        };
    }
    async assertFactsScope(client, companyId, branchId, scopes) {
        const asked = [
            { id: branchId.toLowerCase(), field: 'branchId' },
            ...scopes
                .filter((scope) => scope !== recipe_facts_query_dto_1.ALL_BRANCHES_SCOPE)
                .map((scope) => ({ id: scope.toLowerCase(), field: 'scopes' })),
        ];
        const hq = (0, selling_price_bulk_types_1.isHqUserType)(this.requestContext.getUserType());
        let own = null;
        if (!hq) {
            const userId = this.requestContext.getUserId();
            own =
                (this.requestContext.getBranchId() ??
                    (userId ? await this.gateway.userBranchId(client, userId) : null))?.toLowerCase() ?? null;
        }
        const known = new Map([...(await this.gateway.branches(client, unique(asked.map((a) => a.id)))).values()].map((b) => [b.branchId.toLowerCase(), b]));
        for (const { id, field } of asked) {
            if (!hq && own !== id) {
                (0, module_service_utils_1.throwInventoryForbidden)("Another branch's prices need head office", [
                    {
                        field,
                        code: stock_error_codes_1.StockErrorCode.PRICE_BRANCH_HQ_ONLY,
                        message: own
                            ? `Only head office may read another branch's costs and stock (branch ${id}${field === 'scopes' ? ', in scopes' : ''}). Open the card on your own branch.`
                            : 'This login has no branch of its own (no device branch, no branch on the user), so only head office may read the Made from facts.',
                    },
                ]);
            }
            const branch = known.get(id);
            if (!branch) {
                (0, module_service_utils_1.throwInventoryBadRequest)('Validation failed', [
                    {
                        field,
                        code: item_error_codes_1.ItemErrorCode.UNKNOWN_BRANCH,
                        message: `No branch found with id ${id}`,
                    },
                ]);
            }
            if ((branch.companyId ?? '').toLowerCase() !== companyId.toLowerCase()) {
                (0, module_service_utils_1.throwInventoryBadRequest)('Validation failed', [
                    {
                        field,
                        code: item_error_codes_1.ItemErrorCode.BRANCH_OTHER_COMPANY,
                        message: `${branch.branchName} belongs to another company, not to companyId ${companyId}.`,
                    },
                ]);
            }
        }
    }
    async bulkGodownOf(client, companyId, branchId) {
        const effective = await this.appSettings.resolveEffective({ companyId, branchId });
        const value = effective.find((e) => e.asdKey === item_recipe_error_codes_1.BULK_GODOWN_SETTING_KEY)?.value?.trim();
        if (!value || !/^[0-9a-f-]{36}$/i.test(value)) {
            return null;
        }
        const godown = (await this.gateway.godowns(client, [value])).get(value);
        return godown && godown.isLive && godown.branchId === branchId
            ? { godownId: godown.godownId, godownName: godown.godownName }
            : null;
    }
    async readCard(client, itemId) {
        const [rows, bulk] = await Promise.all([
            this.gateway.recipeRows(client, [itemId]),
            this.gateway.bulkGodowns(client, [itemId]),
        ]);
        return {
            recipe_inputs: rows.map((row) => ({
                iri_id: row.iriId,
                iri_line_no: row.lineNo,
                iri_choice_no: row.choiceNo,
                iri_input_item_id: row.inputItemId,
                iri_qty: row.qty.toNumber(),
                iri_loss_pct: row.lossPct.toNumber(),
                input_item_name: row.inputName,
                input_base_unit_name: row.inputBaseUnitName,
            })),
            bulk_godowns: bulk.map((row) => ({
                ibg_id: row.ibgId,
                ibg_branch_id: row.branchId,
                ibg_godown_id: row.godownId,
                branch_name: row.branchName,
                godown_name: row.godownName,
            })),
        };
    }
    async syncCardRecipe(tx, args) {
        const { itemId } = args;
        const item = (await this.gateway.items(tx, [itemId])).get(itemId);
        const actor = (0, module_service_utils_1.resolveActor)(null, this.requestContext.getUserId());
        const stored = await tx.itemRecipeInput.findMany({
            where: { iriItemId: itemId, iriIsDeleted: false },
            orderBy: [{ iriLineNo: 'asc' }, { iriChoiceNo: 'asc' }, { iriCreatedOn: 'asc' }],
        });
        const sent = args.recipeInputs;
        let end;
        const claimed = new Map();
        if (sent !== undefined) {
            const storedIds = new Set(stored.map((row) => row.iriId));
            sent.forEach((row, index) => {
                if (row.iri_id && !storedIds.has(row.iri_id)) {
                    (0, module_service_utils_1.throwInventoryBadRequest)('Row is not part of this item', [
                        {
                            field: `recipe_inputs.${index}.iri_id`,
                            code: 'ITEM_CHILD_NOT_OF_ITEM',
                            message: `iri_id ${row.iri_id} is not a live recipe row of this item. Leave iri_id out to add ` +
                                'a new row.',
                        },
                    ]);
                }
            });
            const keyAt = new Map();
            const idAt = new Map();
            sent.forEach((row, index) => {
                const firstId = row.iri_id ? idAt.get(row.iri_id) : undefined;
                if (row.iri_id && firstId !== undefined) {
                    (0, module_service_utils_1.throwInventoryBadRequest)('Duplicate rows in one save', [
                        {
                            field: `recipe_inputs.${index}.iri_id`,
                            code: 'ITEM_DUPLICATE_CHILD_ROWS',
                            message: `recipe_inputs[${firstId}] and recipe_inputs[${index}] name the same iri_id.`,
                        },
                    ]);
                }
                if (row.iri_id)
                    idAt.set(row.iri_id, index);
                const key = `${row.iri_line_no}|${row.iri_choice_no ?? 1}`;
                const first = keyAt.get(key);
                if (first !== undefined) {
                    (0, module_service_utils_1.throwInventoryBadRequest)('Duplicate rows in one save', [
                        {
                            field: `recipe_inputs.${index}`,
                            code: 'ITEM_DUPLICATE_CHILD_ROWS',
                            message: `recipe_inputs[${first}] and recipe_inputs[${index}] are the same line ${row.iri_line_no}, choice ${row.iri_choice_no ?? 1}.`,
                        },
                    ]);
                }
                keyAt.set(key, index);
            });
            const byKey = new Map(stored.map((row) => [`${row.iriLineNo}|${row.iriChoiceNo}`, row]));
            const takenIds = new Set(sent.map((row) => row.iri_id).filter((id) => !!id));
            end = sent.map((row, index) => {
                const qtySent = new client_1.Prisma.Decimal(row.iri_qty);
                const lossSent = new client_1.Prisma.Decimal(row.iri_loss_pct ?? 0);
                const qty = qtySent.toDecimalPlaces(item_recipe_error_codes_1.RECIPE_QTY_DP, client_1.Prisma.Decimal.ROUND_HALF_UP);
                const lossRounded = lossSent.toDecimalPlaces(item_recipe_error_codes_1.RECIPE_LOSS_DP, client_1.Prisma.Decimal.ROUND_HALF_UP);
                const loss = lossRounded.isZero() ? new client_1.Prisma.Decimal(0) : lossRounded;
                if (!qty.greaterThan(0)) {
                    this.refuse(item_recipe_error_codes_1.ItemRecipeErrorCode.QTY_INVALID, `recipe_inputs.${index}.iri_qty`, qty.equals(qtySent)
                        ? `iri_qty must be above 0 (row ${index + 1}).`
                        : `iri_qty must be above 0 at ${item_recipe_error_codes_1.RECIPE_QTY_DP} decimals: ${qtySent.toFixed()} is ${qty.toFixed()} (row ${index + 1}).`, { unit: item.baseUnitName ?? 'unit' });
                }
                if (loss.lessThan(0) || !loss.lessThan(100)) {
                    this.refuse(item_recipe_error_codes_1.ItemRecipeErrorCode.LOSS_INVALID, `recipe_inputs.${index}.iri_loss_pct`, loss.equals(lossSent)
                        ? `iri_loss_pct must be from 0 to below 100 (row ${index + 1}).`
                        : `iri_loss_pct must be from 0 to below 100 at ${item_recipe_error_codes_1.RECIPE_LOSS_DP} decimals: ${lossSent.toFixed()} is ${loss.toFixed()} (row ${index + 1}).`);
                }
                if (row.iri_input_item_id === itemId) {
                    this.refuse(item_recipe_error_codes_1.ItemRecipeErrorCode.INPUT_SELF, `recipe_inputs.${index}.iri_input_item_id`, 'An item cannot be its own input.');
                }
                const keyMatch = byKey.get(`${row.iri_line_no}|${row.iri_choice_no ?? 1}`);
                const match = row.iri_id
                    ? stored.find((s) => s.iriId === row.iri_id)
                    : keyMatch && !takenIds.has(keyMatch.iriId) && !claimed.has(keyMatch.iriId)
                        ? keyMatch
                        : undefined;
                const endRow = {
                    index,
                    iriId: match?.iriId ?? null,
                    lineNo: row.iri_line_no,
                    choiceNo: row.iri_choice_no ?? 1,
                    inputItemId: row.iri_input_item_id,
                    qty,
                    lossPct: loss,
                    newPick: !match || match.iriInputItemId !== row.iri_input_item_id,
                };
                if (match)
                    claimed.set(match.iriId, endRow);
                return endRow;
            });
        }
        else {
            end = stored.map((row) => ({
                index: null,
                iriId: row.iriId,
                lineNo: row.iriLineNo,
                choiceNo: row.iriChoiceNo,
                inputItemId: row.iriInputItemId,
                qty: row.iriQty,
                lossPct: row.iriLossPct,
                newPick: false,
            }));
        }
        const fieldOf = (row, column) => row.index === null ? 'recipe_inputs' : `recipe_inputs.${row.index}.${column}`;
        const inputs = await this.gateway.items(tx, end.map((row) => row.inputItemId));
        const nameOf = (id) => inputs.get(id)?.itemName ?? id;
        const twice = new Map();
        for (const row of end) {
            const first = twice.get(row.inputItemId);
            if (first) {
                this.refuse(item_recipe_error_codes_1.ItemRecipeErrorCode.INPUT_TWICE, fieldOf(row, 'iri_input_item_id'), `${nameOf(row.inputItemId)} is on line ${first.lineNo} (choice ${first.choiceNo}) and line ${row.lineNo} (choice ${row.choiceNo}).`, { input: nameOf(row.inputItemId) });
            }
            twice.set(row.inputItemId, row);
            const input = inputs.get(row.inputItemId);
            const otherCompany = !!input?.itemCompanyId && input.itemCompanyId !== item.itemCompanyId;
            if (row.newPick &&
                (!input || input.isDeleted || !input.isActive || input.isService || otherCompany)) {
                this.refuse(item_recipe_error_codes_1.ItemRecipeErrorCode.INPUT_NOT_STOCK, fieldOf(row, 'iri_input_item_id'), `${nameOf(row.inputItemId)} is ${!input ? 'not an item' : input.isDeleted ? 'deleted' : !input.isActive ? 'inactive' : input.isService ? 'a service' : "another company's item"}: it cannot be an input.`, { input: nameOf(row.inputItemId) });
            }
            if (row.newPick && input?.stockPolicy === 'NO_STOCK') {
                this.refuse(item_recipe_error_codes_1.ItemRecipeErrorCode.INPUT_NO_STOCK, fieldOf(row, 'iri_input_item_id'), `${input.itemName} has the Stock policy "${item_recipe_error_codes_1.STOCK_POLICY_WORDS.NO_STOCK}": it holds no stock, so it cannot be an input.`, { input: input.itemName });
            }
        }
        const lineCount = new Set(end.map((row) => row.lineNo)).size;
        if (item.isPackOfInput && lineCount !== 1) {
            this.refuse(item_recipe_error_codes_1.ItemRecipeErrorCode.PACK_NEEDS_ONE_INPUT, 'item_is_pack_of_input', `"A pack of its input" needs exactly one input line; this item has ${lineCount}.`);
        }
        if (item.stockPolicy !== 'NORMAL' && end.length === 0) {
            this.refuse(item_recipe_error_codes_1.ItemRecipeErrorCode.POLICY_NEEDS_RECIPE, 'item_stock_policy', `Stock policy ${item.stockPolicy} needs at least one input row.`, { policy: item_recipe_error_codes_1.STOCK_POLICY_WORDS[item.stockPolicy] ?? item.stockPolicy });
        }
        for (const row of end) {
            const level = inputLevelBreak(item, inputs.get(row.inputItemId));
            if (level) {
                this.refuse(level.code, fieldOf(row, 'iri_input_item_id'), level.message, level.params);
            }
        }
        const users = end.length > 0 || item.stockPolicy === 'NO_STOCK'
            ? (await this.gateway.usersOf(tx, [itemId])).filter((u) => u.itemId !== itemId)
            : [];
        if (end.length > 0) {
            const level = usersLevelBreak(item, users);
            if (level) {
                this.refuse(level.code, 'recipe_inputs', level.message, level.params);
            }
        }
        if (item.stockPolicy === 'NO_STOCK' && args.before?.itemStockPolicy !== 'NO_STOCK') {
            const makers = unique(users.map((u) => u.itemId));
            if (makers.length) {
                const names = unique(users.map((u) => u.itemName));
                (0, module_service_utils_1.throwInventoryConflict)('This item is still in use', [
                    {
                        field: 'item_stock_policy',
                        code: item_error_codes_1.ItemErrorCode.IN_USE,
                        message: `Used by ${makers.length} Made from recipes of other items (${names.slice(0, 5).join(', ')}` +
                            `${names.length > 5 ? ', …' : ''}). An input keeps stock of its own: take it out of ` +
                            `those recipes first, or keep its Stock policy.`,
                        params: { what: item_recipe_error_codes_1.MADE_FROM_USERS_WORDS, count: makers.length },
                    },
                ]);
            }
            const held = await this.gateway.stockAnywhere(tx, itemId);
            if (held) {
                this.refuse(item_recipe_error_codes_1.ItemRecipeErrorCode.NO_STOCK_HAS_STOCK, 'item_stock_policy', `${item.itemName} has ${held.qty.toFixed()} on hand at ${held.branchName}.`, {
                    item: item.itemName,
                    qty: qtyWords(held.qty, item.baseUnitName),
                    branch: held.branchName,
                });
            }
        }
        const bulkSent = args.bulkGodowns;
        const bulkLive = bulkSent !== undefined
            ? await tx.itemBulkGodown.findMany({ where: { ibgItemId: itemId, ibgIsDeleted: false } })
            : [];
        const bulkKept = (row) => {
            const own = bulkLive.find((l) => l.ibgBranchId === row.ibg_branch_id);
            return !!own && own.ibgGodownId === row.ibg_godown_id && own.ibgIsActive;
        };
        if (bulkSent !== undefined) {
            const [godowns, branches] = await Promise.all([
                this.gateway.godowns(tx, bulkSent.map((row) => row.ibg_godown_id)),
                this.gateway.branches(tx, bulkSent.map((row) => row.ibg_branch_id)),
            ]);
            const seen = new Set();
            bulkSent.forEach((row, index) => {
                const branchName = branches.get(row.ibg_branch_id)?.branchName ?? row.ibg_branch_id;
                if (seen.has(row.ibg_branch_id)) {
                    this.refuse(item_recipe_error_codes_1.ItemRecipeErrorCode.BULK_GODOWN_TWICE, `bulk_godowns.${index}.ibg_branch_id`, `${branchName} has two bulk godown rows.`, { branch: branchName });
                }
                seen.add(row.ibg_branch_id);
                if (bulkKept(row)) {
                    return;
                }
                const godown = godowns.get(row.ibg_godown_id);
                if (!godown || !godown.isLive || godown.branchId !== row.ibg_branch_id) {
                    const godownName = godown?.godownName ?? row.ibg_godown_id;
                    this.refuse(item_recipe_error_codes_1.ItemRecipeErrorCode.BULK_GODOWN_NOT_IN_BRANCH, `bulk_godowns.${index}.ibg_godown_id`, `${godownName} is not a live godown of ${branchName}.`, { godown: godownName, branch: branchName });
                }
            });
        }
        const firsts = (0, recipe_cost_rules_1.firstChoices)(end);
        const firstIds = (rows) => (0, recipe_cost_rules_1.firstChoices)(rows)
            .map((r) => `${r.lineNo}:${r.inputItemId}`)
            .join('|');
        const decides = args.before === null ||
            (args.before.itemDefaultTaxId ?? null) !== (args.taxId ?? null) ||
            firstIds(end) !==
                firstIds(stored.map((r) => ({
                    lineNo: r.iriLineNo,
                    choiceNo: r.iriChoiceNo,
                    inputItemId: r.iriInputItemId,
                })));
        if (firsts.length && !args.gstConfirmed && decides) {
            const taxes = await (0, item_tax_rate_helper_1.resolveItemTaxRates)(tx, [
                itemId,
                ...firsts.map((row) => row.inputItemId),
            ]);
            const rate = taxes.get(itemId)?.taxPerc ?? 0;
            const top = firsts
                .map((row) => ({ row, rate: taxes.get(row.inputItemId)?.taxPerc ?? 0 }))
                .reduce((hi, x) => (x.rate > hi.rate ? x : hi));
            if (rate < top.rate) {
                (0, module_service_utils_1.throwInventoryConflict)('GST below an input', [
                    {
                        field: 'item_default_tax_id',
                        code: item_recipe_error_codes_1.ItemRecipeErrorCode.GST_BELOW_INPUT,
                        message: `${item.itemName} is at ${rate} % GST; ${nameOf(top.row.inputItemId)} inside is at ${top.rate} %. ` +
                            'Save again with item_recipe_gst_confirmed to keep it.',
                        params: {
                            item: item.itemName,
                            rate,
                            input: nameOf(top.row.inputItemId),
                            inputRate: top.rate,
                        },
                        confirmable: true,
                    },
                ]);
            }
        }
        const now = new Date();
        if (sent !== undefined) {
            const stale = stored.filter((row) => !claimed.has(row.iriId)).map((row) => row.iriId);
            if (stale.length) {
                await tx.itemRecipeInput.updateMany({
                    where: { iriId: { in: stale } },
                    data: { iriIsDeleted: true, iriModifiedOn: now, iriModifiedBy: actor },
                });
            }
            for (const row of end) {
                const was = row.iriId ? stored.find((s) => s.iriId === row.iriId) : undefined;
                if (was) {
                    const same = was.iriLineNo === row.lineNo &&
                        was.iriChoiceNo === row.choiceNo &&
                        was.iriInputItemId === row.inputItemId &&
                        was.iriQty.equals(row.qty) &&
                        was.iriLossPct.equals(row.lossPct) &&
                        was.iriIsActive;
                    if (!same) {
                        await tx.itemRecipeInput.update({
                            where: { iriId: was.iriId },
                            data: {
                                iriLineNo: row.lineNo,
                                iriChoiceNo: row.choiceNo,
                                iriInputItemId: row.inputItemId,
                                iriQty: row.qty,
                                iriLossPct: row.lossPct,
                                iriIsActive: true,
                                iriModifiedOn: now,
                                iriModifiedBy: actor,
                            },
                        });
                    }
                }
                else {
                    await tx.itemRecipeInput.create({
                        data: {
                            iriItemId: itemId,
                            iriLineNo: row.lineNo,
                            iriChoiceNo: row.choiceNo,
                            iriInputItemId: row.inputItemId,
                            iriQty: row.qty,
                            iriLossPct: row.lossPct,
                            iriCreatedOn: now,
                            iriCreatedBy: actor,
                            iriModifiedOn: now,
                            iriModifiedBy: actor,
                        },
                    });
                }
            }
        }
        if (bulkSent !== undefined) {
            const live = bulkLive;
            const keep = new Set();
            for (const row of bulkSent) {
                const own = live.find((l) => l.ibgBranchId === row.ibg_branch_id);
                if (own) {
                    keep.add(own.ibgId);
                    if (own.ibgGodownId !== row.ibg_godown_id || !own.ibgIsActive) {
                        await tx.itemBulkGodown.update({
                            where: { ibgId: own.ibgId },
                            data: {
                                ibgGodownId: row.ibg_godown_id,
                                ibgIsActive: true,
                                ibgModifiedOn: now,
                                ibgModifiedBy: actor,
                            },
                        });
                    }
                    continue;
                }
                const ibgId = bulkGodownId(itemId, row.ibg_branch_id);
                keep.add(ibgId);
                await tx.itemBulkGodown.upsert({
                    where: { ibgId },
                    create: {
                        ibgId,
                        ibgItemId: itemId,
                        ibgBranchId: row.ibg_branch_id,
                        ibgGodownId: row.ibg_godown_id,
                        ibgCreatedOn: now,
                        ibgCreatedBy: actor,
                        ibgModifiedOn: now,
                        ibgModifiedBy: actor,
                    },
                    update: {
                        ibgGodownId: row.ibg_godown_id,
                        ibgIsDeleted: false,
                        ibgIsActive: true,
                        ibgModifiedOn: now,
                        ibgModifiedBy: actor,
                    },
                });
            }
            const gone = live.filter((l) => !keep.has(l.ibgId)).map((l) => l.ibgId);
            if (gone.length) {
                await tx.itemBulkGodown.updateMany({
                    where: { ibgId: { in: gone } },
                    data: { ibgIsDeleted: true, ibgModifiedOn: now, ibgModifiedBy: actor },
                });
            }
        }
        return this.readCard(tx, itemId);
    }
    async fillEmptyLineCosts(tx, itemId) {
        const lines = (await this.gateway.priceLinesOfItem(tx, itemId)).filter((line) => !line.costWot || !line.costWot.greaterThan(0));
        if (!lines.length) {
            return 0;
        }
        const item = (await this.gateway.items(tx, [itemId])).get(itemId);
        if (!item || item.recipeRowCount === 0) {
            return 0;
        }
        const taxPerc = (await (0, item_tax_rate_helper_1.resolveItemTaxRates)(tx, [itemId])).get(itemId)?.taxPerc ?? 0;
        const byScope = new Map();
        const actorId = this.requestContext.getUserId()?.trim() || null;
        let changed = 0;
        for (const line of lines) {
            const scope = { companyId: line.companyId ?? item.itemCompanyId, branchId: line.branchId };
            const key = `${scope.companyId ?? ''}|${scope.branchId ?? ''}`;
            if (!byScope.has(key)) {
                byScope.set(key, (await this.recipeCosts(tx, scope, [itemId])).get(itemId)?.costWot ?? null);
            }
            const recipe = byScope.get(key);
            if (!recipe)
                continue;
            const wot = recipe
                .times(line.unitFactor ?? 1)
                .toDecimalPlaces(recipe_cost_rules_1.RECIPE_COST_DP, client_1.Prisma.Decimal.ROUND_HALF_UP);
            const withGst = (0, stock_cost_reader_1.stockCostWithGst)(wot, taxPerc);
            if (withGst === null)
                continue;
            await this.priceWriter.updatePrice(tx, price_change_log_types_1.PRICE_ORIGIN.ITEM_CARD, line.ipmId, {
                ipmCostWot: wot,
                ipmCostPrice: new client_1.Prisma.Decimal(withGst),
                ipmUpdatedOn: new Date(),
                ...(actorId && /^[0-9a-f-]{36}$/i.test(actorId) ? { ipmUpdatedBy: actorId } : {}),
            });
            changed += 1;
        }
        return changed;
    }
    async retireForItem(tx, itemId) {
        const now = new Date();
        const actor = (0, module_service_utils_1.resolveActor)(null, this.requestContext.getUserId());
        const recipe = await tx.itemRecipeInput.updateMany({
            where: { iriItemId: itemId, iriIsDeleted: false },
            data: { iriIsDeleted: true, iriModifiedOn: now, iriModifiedBy: actor },
        });
        const bulk = await tx.itemBulkGodown.updateMany({
            where: { ibgItemId: itemId, ibgIsDeleted: false },
            data: { ibgIsDeleted: true, ibgModifiedOn: now, ibgModifiedBy: actor },
        });
        return { recipeRows: recipe.count, bulkRows: bulk.count };
    }
    async reviveForItem(tx, itemId, deletedOn) {
        const [recipe, bulk] = await Promise.all([
            tx.itemRecipeInput.findMany({
                where: {
                    iriItemId: itemId,
                    OR: [{ iriIsDeleted: false }, { iriIsDeleted: true, iriModifiedOn: { gte: deletedOn } }],
                },
                orderBy: [{ iriLineNo: 'asc' }, { iriChoiceNo: 'asc' }, { iriCreatedOn: 'asc' }],
            }),
            tx.itemBulkGodown.findMany({
                where: {
                    ibgItemId: itemId,
                    OR: [{ ibgIsDeleted: false }, { ibgIsDeleted: true, ibgModifiedOn: { gte: deletedOn } }],
                },
            }),
        ]);
        const liveInputs = new Set(recipe.filter((r) => !r.iriIsDeleted).map((r) => r.iriInputItemId));
        const liveBranches = new Set(bulk.filter((b) => !b.ibgIsDeleted).map((b) => b.ibgBranchId));
        const recipeBack = recipe.filter((r) => r.iriIsDeleted && !liveInputs.has(r.iriInputItemId));
        const bulkBack = bulk.filter((b) => b.ibgIsDeleted && !liveBranches.has(b.ibgBranchId));
        if (recipeBack.length) {
            const facts = await this.gateway.items(tx, [
                itemId,
                ...recipeBack.map((r) => r.iriInputItemId),
            ]);
            const item = facts.get(itemId);
            const users = (await this.gateway.usersOf(tx, [itemId])).filter((u) => u.itemId !== itemId);
            const level = recipeBack
                .map((r) => inputLevelBreak(item, facts.get(r.iriInputItemId)))
                .find((b) => b !== null) ?? usersLevelBreak(item, users);
            if (level) {
                (0, module_service_utils_1.throwInventoryConflict)('Item cannot be restored', [
                    {
                        field: 'recipe_inputs',
                        code: level.code,
                        message: `${level.message} Put that right first, then restore ${item.itemName}.`,
                        params: level.params,
                        rule: 'RESTORE',
                    },
                ]);
            }
        }
        const now = new Date();
        const actor = (0, module_service_utils_1.resolveActor)(null, this.requestContext.getUserId());
        const recipeRows = recipeBack.length
            ? (await tx.itemRecipeInput.updateMany({
                where: { iriId: { in: recipeBack.map((r) => r.iriId) }, iriIsDeleted: true },
                data: { iriIsDeleted: false, iriModifiedOn: now, iriModifiedBy: actor },
            })).count
            : 0;
        const bulkRows = bulkBack.length
            ? (await tx.itemBulkGodown.updateMany({
                where: { ibgId: { in: bulkBack.map((b) => b.ibgId) }, ibgIsDeleted: true },
                data: { ibgIsDeleted: false, ibgModifiedOn: now, ibgModifiedBy: actor },
            })).count
            : 0;
        return { recipeRows, bulkRows };
    }
    assertScrapFields(next) {
        const hasRate = next.scrapRate !== null && next.scrapRate !== undefined;
        if (!next.isScrap && (hasRate || !!next.scrapOfItemId)) {
            this.refuse(item_recipe_error_codes_1.ItemRecipeErrorCode.SCRAP_FIELDS_WITHOUT_TICK, hasRate ? 'item_scrap_rate' : 'item_scrap_of_item_id', 'item_scrap_rate and item_scrap_of_item_id are for an item ticked item_is_scrap; tick it or clear them.');
        }
        if (next.itemId &&
            next.scrapOfItemId &&
            next.scrapOfItemId.toLowerCase() === next.itemId.toLowerCase()) {
            this.refuse(item_recipe_error_codes_1.ItemRecipeErrorCode.SCRAP_OF_SELF, 'item_scrap_of_item_id', 'item_scrap_of_item_id cannot be the item itself.', { item: next.itemName?.trim() || 'This item' });
        }
    }
    refuse(code, field, message, params) {
        return (0, module_service_utils_1.throwUnprocessable)('Made from check', [
            { field, code, message, ...(params ? { params } : {}) },
        ]);
    }
};
exports.ItemRecipeService = ItemRecipeService;
exports.ItemRecipeService = ItemRecipeService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService,
        item_recipe_gateway_1.ItemRecipeGateway,
        request_context_service_1.RequestContextService,
        app_setting_value_service_1.AppSettingValueService,
        price_master_writer_service_1.PriceMasterWriter])
], ItemRecipeService);
function toCostLine(row, inputLineCostWot) {
    return {
        lineNo: row.lineNo,
        choiceNo: row.choiceNo,
        inputItemId: row.inputItemId,
        inputName: row.inputName,
        inputUnitName: row.inputBaseUnitName,
        qtyPer1: row.qty,
        lossPct: row.lossPct,
        inputLineCostWot,
    };
}
function inputLevelBreak(item, input) {
    if (!input || input.recipeRowCount === 0) {
        return null;
    }
    if (item.isPackOfInput) {
        return {
            code: item_recipe_error_codes_1.ItemRecipeErrorCode.PACK_INPUT_HAS_RECIPE,
            message: `${input.itemName} has a recipe of its own; a pack's input is bought, not made.`,
            params: { input: input.itemName },
        };
    }
    if (!input.isPackOfInput) {
        return {
            code: item_recipe_error_codes_1.ItemRecipeErrorCode.INPUT_IS_HAMPER,
            message: `${input.itemName} is made from several items (a hamper); an input may be a pack, never a hamper.`,
            params: { input: input.itemName },
        };
    }
    return null;
}
function usersLevelBreak(item, users) {
    const pack = users.find((u) => u.isPackOfInput);
    if (pack) {
        return {
            code: item_recipe_error_codes_1.ItemRecipeErrorCode.USED_AS_PACK_INPUT,
            message: `${item.itemName} is the input of the pack ${pack.itemName}: a bulk cannot be made from something.`,
            params: { item: item.itemName, pack: pack.itemName },
        };
    }
    const hamper = users.find((u) => !u.isPackOfInput);
    if (hamper && !item.isPackOfInput) {
        return {
            code: item_recipe_error_codes_1.ItemRecipeErrorCode.IS_HAMPER_INPUT,
            message: `${item.itemName} goes into ${hamper.itemName}; with several inputs it would be a hamper inside a hamper.`,
            params: { item: item.itemName, hamper: hamper.itemName },
        };
    }
    return null;
}
//# sourceMappingURL=item-recipe.service.js.map