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
exports.StockConversionWorker = void 0;
exports.renumberLines = renumberLines;
exports.sentNumbers = sentNumbers;
exports.renameProblems = renameProblems;
exports.usableBulkGodown = usableBulkGodown;
exports.liveKg = liveKg;
exports.isWeighed = isWeighed;
exports.dmy = dmy;
const common_1 = require("@nestjs/common");
const client_1 = require("@prisma/client");
const app_setting_value_service_1 = require("../../settings/appSettings/app-setting-value.service");
const app_settings_validation_1 = require("../../settings/appSettings/app-settings.validation");
const item_recipe_gateway_1 = require("../../Inventory/item-recipe/item-recipe.gateway");
const item_recipe_service_1 = require("../../Inventory/item-recipe/item-recipe.service");
const item_tax_rate_helper_1 = require("../../Inventory/utils/item-tax-rate.helper");
const below_cost_policy_helper_1 = require("../selling-price-bulk/below-cost-policy.helper");
const purchase_price_step_rules_1 = require("../selling-price-bulk/purchase-price-step.rules");
const stock_cost_reader_1 = require("../selling-price-bulk/stock-cost.reader");
const stock_conversion_constants_1 = require("./stock-conversion.constants");
const stock_conversion_gateway_1 = require("./stock-conversion.gateway");
const stock_conversion_rules_1 = require("./stock-conversion.rules");
const KG_PER_BIRD_SETTING_KEY = 'meatshop.kg_per_bird_check';
let StockConversionWorker = class StockConversionWorker {
    gateway;
    recipes;
    appSettings;
    constructor(gateway, recipes, appSettings) {
        this.gateway = gateway;
        this.recipes = recipes;
        this.appSettings = appSettings;
    }
    async settings(doc) {
        const effective = await this.appSettings.resolveEffective({ companyId: doc.companyId, branchId: doc.branchId });
        const value = (key) => effective.find((e) => e.asdKey === key)?.value?.trim() || null;
        return {
            bulkGodownId: value(app_settings_validation_1.BULK_GODOWN_SETTING_KEY)?.toLowerCase() ?? null,
            emptyBagItemId: value(stock_conversion_constants_1.EMPTY_BAG_SETTING_KEY),
            belowCost: (0, below_cost_policy_helper_1.resolveBelowCostPolicy)(effective),
            kgPerCountRefuse: value(KG_PER_BIRD_SETTING_KEY)?.toUpperCase() === 'REFUSE',
        };
    }
    async headerProblems(client, doc, godowns, problems) {
        if (doc.packedByEmpId) {
            const emp = await this.gateway.employee(client, doc.packedByEmpId);
            if (emp && otherCompany(emp.companyId, doc.companyId)) {
                problems.push(companyMismatch('header.packedByEmpId', null, 'packer', emp.name));
            }
        }
        const names = await this.gateway.names(client, { godowns: godowns.map((g) => g.id) });
        const seen = new Set();
        for (const { id, field } of godowns) {
            if (!id || seen.has(id.toLowerCase()))
                continue;
            seen.add(id.toLowerCase());
            const g = names.godown.get(id);
            if (!g || !g.live || g.branchId.toLowerCase() !== doc.branchId.toLowerCase()) {
                problems.push({
                    code: stock_conversion_constants_1.ScvErrorCode.GODOWN_NOT_IN_BRANCH,
                    field,
                    line: null,
                    message: `Godown ${g?.name ?? id} is not a live godown of this branch.`,
                    params: { godown: g?.name ?? id },
                    status: 422,
                    stage: 'SAVE',
                });
            }
        }
        return names.godown;
    }
    async buildMake(client, doc) {
        const problems = [];
        const set = await this.settings(doc);
        const items = doc.items.filter((i) => i.qty.greaterThan(0));
        if (!items.length) {
            problems.push({ code: stock_conversion_constants_1.ScvErrorCode.NO_LINES, field: 'items', line: null, message: 'No line has a qty.', status: 422, stage: 'SAVE' });
        }
        const madeIds = items.map((i) => i.itemId);
        const frozen = doc.frozen;
        const recipeRows = await this.recipes.recipeRows(client, madeIds);
        const users = frozen ? [] : await this.recipes.usersOf(client, madeIds);
        const facts = await this.gateway.items(client, [
            ...madeIds,
            ...recipeRows.map((r) => r.inputItemId),
            ...(frozen ?? []).map((u) => u.inputItemId),
            ...items.flatMap((i) => i.choices.map((c) => c.inputItemId)),
            ...doc.scrap.map((s) => s.itemId),
            ...(set.emptyBagItemId && /^[0-9a-f-]{36}$/i.test(set.emptyBagItemId) ? [set.emptyBagItemId] : []),
        ]);
        const nameOf = (id) => facts.get(id)?.itemName ?? id;
        const seenItem = new Set();
        const lines = [];
        const uses = [];
        const addUse = (line, u) => {
            const use = { index: uses.length, lineNo: line.lineNo, ...u, used: stock_conversion_rules_1.ZERO, splits: [], outValue: stock_conversion_rules_1.ZERO, value: stock_conversion_rules_1.ZERO, scrapValue: stock_conversion_rules_1.ZERO, writtenOff: stock_conversion_rules_1.ZERO };
            uses.push(use);
            line.uses.push(use);
        };
        for (const it of items) {
            const fact = facts.get(it.itemId) ?? null;
            const line = blankLine(it, fact);
            lines.push(line);
            const field = `items.${it.lineNo}`;
            if (seenItem.has(it.itemId)) {
                problems.push(p422(stock_conversion_constants_1.ScvErrorCode.ITEM_TWICE, field, it.lineNo, `${nameOf(it.itemId)} is on two lines.`, { item: nameOf(it.itemId) }));
                line.problem = 'ITEM_TWICE';
                continue;
            }
            seenItem.add(it.itemId);
            if (fact && otherCompany(fact.companyId, doc.companyId)) {
                problems.push(companyMismatch(`${field}.itemId`, it.lineNo, 'item', fact.itemName));
                line.problem = 'COMPANY_MISMATCH';
                continue;
            }
            const rows = recipeRows.filter((r) => r.itemId === it.itemId);
            if (!fact || fact.isDeleted || !fact.isActive) {
                problems.push(p422(stock_conversion_constants_1.ScvErrorCode.ITEM_INACTIVE, `${field}.itemId`, it.lineNo, `${nameOf(it.itemId)} is switched off or deleted.`, { item: nameOf(it.itemId) }));
                line.problem = 'ITEM_INACTIVE';
                continue;
            }
            if (frozen) {
                const own = frozen.filter((u) => u.itemLineNo === it.lineNo).sort((a, b) => a.recipeLineNo - b.recipeLineNo);
                if (own.length === 0) {
                    problems.push(p422(stock_conversion_constants_1.ScvErrorCode.ITEM_NO_RECIPE, field, it.lineNo, `${nameOf(it.itemId)} has no Made from.`, { item: nameOf(it.itemId) }));
                    line.problem = 'ITEM_NO_RECIPE';
                    continue;
                }
                if (fact.stockPolicy === 'NO_STOCK') {
                    problems.push(p422(stock_conversion_constants_1.ScvErrorCode.ITEM_NO_STOCK, field, it.lineNo, `${fact.itemName} has no stock of its own; it is made at the bill.`, { item: fact.itemName }));
                    line.problem = 'ITEM_NO_STOCK';
                    continue;
                }
                for (const f of own) {
                    addUse(line, { recipeLineNo: f.recipeLineNo, choiceNo: f.choiceNo, inputItemId: f.inputItemId, per1: f.per1, lossPct: f.lossPct, needed: f.needed });
                    const opts = rows.filter((r) => r.lineNo === f.recipeLineNo).sort((a, b) => a.choiceNo - b.choiceNo);
                    if (opts.length > 1) {
                        const options = opts.map((o) => ({ inputItemId: o.inputItemId, inputName: o.inputName, choiceNo: o.choiceNo, stockQty: 0 }));
                        if (!options.some((o) => o.inputItemId === f.inputItemId)) {
                            options.push({ inputItemId: f.inputItemId, inputName: nameOf(f.inputItemId), choiceNo: f.choiceNo, stockQty: 0 });
                        }
                        line.choices.push({ recipeLineNo: f.recipeLineNo, inputItemId: f.inputItemId, inputName: nameOf(f.inputItemId), options });
                    }
                }
                line.packingRate = it.packingRate ?? fact.packingCharge;
                continue;
            }
            if (rows.length === 0) {
                problems.push(p422(stock_conversion_constants_1.ScvErrorCode.ITEM_NO_RECIPE, field, it.lineNo, `${nameOf(it.itemId)} has no Made from.`, { item: nameOf(it.itemId) }));
                line.problem = 'ITEM_NO_RECIPE';
                continue;
            }
            if (fact.stockPolicy === 'NO_STOCK') {
                problems.push(p422(stock_conversion_constants_1.ScvErrorCode.ITEM_NO_STOCK, field, it.lineNo, `${fact.itemName} has no stock of its own; it is made at the bill.`, { item: fact.itemName }));
                line.problem = 'ITEM_NO_STOCK';
                continue;
            }
            const byLine = new Map();
            for (const r of rows)
                byLine.set(r.lineNo, [...(byLine.get(r.lineNo) ?? []), r]);
            const broken = [...byLine.values()].some((opts) => new Set(opts.map((o) => o.choiceNo)).size !== opts.length || new Set(opts.map((o) => o.inputItemId)).size !== opts.length);
            if (broken) {
                problems.push(p422(stock_conversion_constants_1.ScvErrorCode.RECIPE_BROKEN, field, it.lineNo, `${fact.itemName}'s Made from has a row twice.`, { item: fact.itemName }));
                line.problem = 'RECIPE_BROKEN';
                continue;
            }
            for (const pick of it.choices) {
                const opts = byLine.get(pick.recipeLineNo);
                if (!opts || !opts.some((o) => o.inputItemId === pick.inputItemId)) {
                    problems.push(p422(stock_conversion_constants_1.ScvErrorCode.CHOICE_NOT_LISTED, `${field}.choices`, it.lineNo, `${nameOf(pick.inputItemId)} is not a choice for ${fact.itemName}.`, {
                        input: nameOf(pick.inputItemId),
                        item: fact.itemName,
                    }));
                    line.problem = 'CHOICE_NOT_LISTED';
                }
            }
            for (const [recipeLineNo, opts] of [...byLine.entries()].sort((a, b) => a[0] - b[0])) {
                const sorted = [...opts].sort((a, b) => a.choiceNo - b.choiceNo);
                const asked = it.choices.find((c) => c.recipeLineNo === recipeLineNo)?.inputItemId;
                const chosen = sorted.find((o) => o.inputItemId === asked) ?? sorted[0];
                addUse(line, {
                    recipeLineNo,
                    choiceNo: chosen.choiceNo,
                    inputItemId: chosen.inputItemId,
                    per1: (0, stock_conversion_rules_1.D)(chosen.qty),
                    lossPct: (0, stock_conversion_rules_1.D)(chosen.lossPct),
                    needed: (0, stock_conversion_rules_1.qty6)(it.qty.times((0, stock_conversion_rules_1.D)(chosen.qty))),
                });
                if (sorted.length > 1) {
                    line.choices.push({
                        recipeLineNo,
                        inputItemId: chosen.inputItemId,
                        inputName: chosen.inputName,
                        options: sorted.map((o) => ({ inputItemId: o.inputItemId, inputName: o.inputName, choiceNo: o.choiceNo, stockQty: 0 })),
                    });
                }
            }
            line.packingRate = it.packingRate ?? fact.packingCharge;
            for (const use of line.uses) {
                const input = facts.get(use.inputItemId);
                const level = (0, item_recipe_service_1.inputLevelBreak)(fact, input);
                if (level) {
                    problems.push({ code: level.code, field: `${field}.choices`, line: it.lineNo, message: level.message, params: level.params, status: 422, stage: 'SAVE' });
                    line.problem = level.code;
                }
            }
            const level = (0, item_recipe_service_1.usersLevelBreak)(fact, users.filter((u) => u.inputItemId === it.itemId && u.itemId !== it.itemId));
            if (level) {
                problems.push({ code: level.code, field, line: it.lineNo, message: level.message, params: level.params, status: 422, stage: 'SAVE' });
                line.problem = level.code;
            }
        }
        for (const line of lines) {
            if (uses.some((u) => u.inputItemId === line.itemId)) {
                problems.push(p422(stock_conversion_constants_1.ScvErrorCode.ITEM_IS_INPUT, `items.${line.lineNo}`, line.lineNo, `${nameOf(line.itemId)} is made on this entry and also goes into it.`, { item: nameOf(line.itemId) }));
                line.problem = 'ITEM_IS_INPUT';
            }
        }
        const inputIds = [...new Set(uses.map((u) => u.inputItemId))];
        const ownRows = new Map((await this.recipes.bulkGodowns(client, inputIds, doc.branchId)).filter((r) => r.godownOk).map((r) => [r.itemId, r.godownId]));
        const bulkUsers = new Set((await this.recipes.usersOf(client, inputIds)).filter((u) => u.isPackOfInput).map((u) => u.inputItemId));
        const settingGodown = set.bulkGodownId && /^[0-9a-f-]{36}$/i.test(set.bulkGodownId) ? set.bulkGodownId : null;
        const settingFact = settingGodown
            ? (await this.gateway.names(client, { godowns: [settingGodown] })).godown.get(settingGodown)
            : undefined;
        const bulkGodown = usableBulkGodown(settingGodown, settingFact, doc.branchId);
        const inputs = inputIds.map((id, k) => {
            const sent = doc.inputs.find((r) => r.inputItemId === id);
            const [ruleGodown, rule] = ownRows.get(id)
                ? [ownRows.get(id), 'OWN_ROW']
                : bulkUsers.has(id) && bulkGodown
                    ? [bulkGodown, 'BULK_GODOWN']
                    : [doc.toGodownId, 'TO_GODOWN'];
            const [godownId, fromRule] = sent?.fromGodownId && sent.fromGodownId.toLowerCase() !== ruleGodown.toLowerCase()
                ? [sent.fromGodownId, 'SENT']
                : [ruleGodown, rule];
            const own = uses.filter((u) => u.inputItemId === id);
            return {
                rowNo: k + 1,
                inputItemId: id,
                fact: facts.get(id) ?? null,
                godownId,
                fromRule,
                uses: own,
                actualTyped: sent?.actualUsed ?? null,
                count: null,
                perCount: null,
                sameScrap: stock_conversion_rules_1.ZERO,
                loss: (0, stock_conversion_rules_1.lossCheck)({ inputItemId: id, actual: null, sameScrap: stock_conversion_rules_1.ZERO, uses: own }),
                inStock: stock_conversion_rules_1.ZERO,
                allowsNegative: true,
                short: false,
                shortBy: stock_conversion_rules_1.ZERO,
                canMake: null,
                canMakeLine: null,
                outValue: stock_conversion_rules_1.ZERO,
                cost: (0, stock_conversion_rules_1.inputCost)({ actual: stock_conversion_rules_1.ZERO, outValue: stock_conversion_rules_1.ZERO, writtenOffQty: stock_conversion_rules_1.ZERO, scrapValue: stock_conversion_rules_1.ZERO, usesNeeded: own.map((u) => u.needed) }),
                problem: null,
            };
        });
        for (const row of inputs) {
            if (row.fact?.stockPolicy === 'NO_STOCK') {
                const maker = lines.find((l) => l.uses.some((u) => u.inputItemId === row.inputItemId));
                const item = maker ? nameOf(maker.itemId) : '';
                problems.push(p422(stock_conversion_constants_1.ScvErrorCode.INPUT_NO_STOCK, `inputs.${row.rowNo}`, maker?.lineNo ?? null, `${row.fact.itemName} in ${item}'s Made from has no stock of its own.`, {
                    input: row.fact.itemName,
                    item,
                }));
                row.problem = 'INPUT_NO_STOCK';
            }
        }
        await this.cleaning(client, doc, inputs, set.kgPerCountRefuse, problems);
        const scrap = [];
        for (const s of doc.scrap) {
            if (!s.qty.greaterThan(0))
                continue;
            scrap.push(this.scrapLine(s, facts, inputs, doc, problems, 'MAKE'));
        }
        const sameScrapOf = (id) => (0, stock_conversion_rules_1.sum)(scrap.filter((s) => s.sameMaterial && s.fromInputItemId === id).map((s) => s.qty));
        const bag = set.emptyBagItemId ? facts.get(set.emptyBagItemId) : undefined;
        if (doc.frozen === null && doc.scvId === null && bag && bag.isScrap && !bag.isDeleted && bag.isActive && bag.baseUomId && !otherCompany(bag.companyId, doc.companyId)) {
            for (const row of inputs) {
                const actual = row.actualTyped ?? (0, stock_conversion_rules_1.defaultActual)({ sameScrap: sameScrapOf(row.inputItemId), uses: row.uses });
                const count = (0, stock_conversion_rules_1.emptyBags)(actual, row.fact?.bigFactor ?? null);
                const named = doc.scrap.some((s) => s.itemId === bag.itemId && (s.fromInputItemId ?? (inputs.length === 1 ? row.inputItemId : null)) === row.inputItemId);
                if (count > 0 && !named) {
                    const lineNo = Math.max(0, ...scrap.map((x) => x.lineNo), ...doc.scrap.map((x) => x.lineNo)) + 1;
                    scrap.push(this.scrapLine({ lineNo, itemId: bag.itemId, fromInputItemId: row.inputItemId, qty: (0, stock_conversion_rules_1.D)(count), rate: null, intoGodownId: null, suggested: true }, facts, inputs, doc, problems, 'MAKE'));
                }
            }
        }
        for (const row of inputs) {
            row.sameScrap = sameScrapOf(row.inputItemId);
            row.loss = (0, stock_conversion_rules_1.lossCheck)({ inputItemId: row.inputItemId, actual: row.actualTyped, sameScrap: row.sameScrap, uses: row.uses });
            (0, stock_conversion_rules_1.usedQtys)({ inputItemId: row.inputItemId, actual: row.loss.actual, sameScrap: row.sameScrap, uses: row.uses }).forEach((q, i) => {
                row.uses[i].used = q;
            });
            if (row.loss.belowNeeded) {
                problems.push(p422(stock_conversion_constants_1.ScvErrorCode.ACTUAL_BELOW_NEEDED, `inputs.${row.rowNo}.actualUsed`, null, `${nameOf(row.inputItemId)}: ${(0, stock_conversion_rules_1.qtyText)(row.loss.actual)} used cannot make packs that hold ${(0, stock_conversion_rules_1.qtyText)(row.loss.needed.plus(row.sameScrap))}.`, {
                    input: nameOf(row.inputItemId),
                    actual: (0, stock_conversion_rules_1.qtyText)(row.loss.actual),
                    needed: (0, stock_conversion_rules_1.qtyText)(row.loss.needed.plus(row.sameScrap)),
                }));
                if (row.fact?.countWithWeight)
                    problems[problems.length - 1].rule = 'CLEANING';
                row.problem = 'ACTUAL_BELOW_NEEDED';
            }
        }
        const godownNames = await this.headerProblems(client, doc, [
            { id: doc.toGodownId, field: 'header.toGodownId' },
            ...inputs.map((r) => ({ id: r.godownId, field: `inputs.${r.rowNo}.fromGodownId` })),
            ...scrap.map((s) => ({ id: s.godownId, field: `scrap.${s.lineNo}.intoGodownId` })),
        ], problems);
        const policies = await this.gateway.policies(client, { companyId: doc.companyId, branchId: doc.branchId, onDate: doc.docDate }, inputIds);
        const onHand = await this.gateway.onHand(client, { companyId: doc.companyId, branchId: doc.branchId }, madeIds);
        const inHand = await this.gateway.onHand(client, { companyId: doc.companyId, branchId: doc.branchId, usableOn: doc.docDate }, inputIds);
        const avg = await this.gateway.avgRates(client, { companyId: doc.companyId, branchId: doc.branchId }, inputIds);
        for (const row of inputs) {
            const policy = policies.get(row.inputItemId) ?? defaultPolicy();
            row.inStock = inHand(row.inputItemId, row.godownId);
            row.allowsNegative = policy.allowNegative !== 'BLOCK';
            const all = await this.gateway.holdings(client, {
                companyId: doc.companyId,
                branchId: doc.branchId,
                godownId: row.godownId,
                itemId: row.inputItemId,
                strategy: policy.issueStrategy === 'MANUAL' ? 'FEFO' : policy.issueStrategy,
            });
            const holdings = all.filter((h) => !(0, stock_conversion_rules_1.expiredOn)(h.expiryDate, doc.docDate));
            if (!holdings.length && all.length && row.loss.actual.greaterThan(0) && !row.problem) {
                const godown = godownNames.get(row.godownId)?.name ?? row.godownId;
                problems.push({
                    code: stock_conversion_constants_1.ScvErrorCode.INPUT_ONLY_EXPIRED,
                    field: `inputs.${row.rowNo}.fromGodownId`,
                    line: null,
                    message: `Only expired ${nameOf(row.inputItemId)} is left in ${godown}.`,
                    params: { input: nameOf(row.inputItemId), godown },
                    status: 409,
                    stage: 'POST',
                });
                row.problem = 'INPUT_ONLY_EXPIRED';
            }
            const lots = holdings.map((h) => ({
                lotId: h.lotId,
                batchNo: h.batchNo,
                expiryDate: h.expiryDate,
                available: h.available,
                rateWot: (policy.valuation === 'LOT_ACTUAL' ? (h.lotRateWot ?? h.avgRateWot) : h.avgRateWot) ?? stock_conversion_rules_1.ZERO,
            }));
            let takes = (0, stock_conversion_rules_1.pickLots)(lots, row.loss.actual);
            const taken = (0, stock_conversion_rules_1.sum)(takes.map((t) => t.qty));
            if (taken.lessThan(row.loss.actual) && !policy.tracksAny) {
                takes = [...takes, { lotId: '', batchNo: null, expiryDate: null, qty: row.loss.actual.minus(taken), rateWot: avg.get(row.inputItemId) ?? stock_conversion_rules_1.ZERO }];
            }
            (0, stock_conversion_rules_1.assignTakes)(takes, row.uses.map((u) => u.used)).forEach((splits, i) => {
                row.uses[i].splits = splits;
            });
            const short = row.inStock.lessThan(row.loss.actual);
            const noLot = policy.tracksAny && holdings.length === 0;
            row.short = short || noLot;
            row.shortBy = short ? row.loss.actual.minus(row.inStock) : noLot ? row.loss.actual : stock_conversion_rules_1.ZERO;
            if (row.short && (!row.allowsNegative || noLot)) {
                row.problem = row.problem ?? 'INPUT_SHORT';
            }
        }
        const totalNeed = (id) => (0, stock_conversion_rules_1.sum)(uses.filter((u) => u.inputItemId === id).map((u) => u.needed));
        const haveOf = (id) => inputs.find((r) => r.inputItemId === id)?.inStock ?? stock_conversion_rules_1.ZERO;
        const canOf = new Map();
        for (const line of lines) {
            if (!line.uses.length)
                continue;
            canOf.set(line.lineNo, (0, stock_conversion_rules_1.canMake)({ uses: line.uses.map((u) => ({ inputItemId: u.inputItemId, per1: u.per1, needed: u.needed })) }, haveOf, totalNeed));
        }
        for (const row of inputs) {
            const first = lines.find((l) => l.uses.some((u) => u.inputItemId === row.inputItemId));
            row.canMakeLine = first?.lineNo ?? null;
            row.canMake = first ? (canOf.get(first.lineNo) ?? null) : null;
            if (row.problem === 'INPUT_SHORT') {
                const godown = godownNames.get(row.godownId)?.name ?? row.godownId;
                problems.push({
                    code: stock_conversion_constants_1.ScvErrorCode.INPUT_SHORT,
                    field: `inputs.${row.rowNo}`,
                    line: row.canMakeLine,
                    message: `${nameOf(row.inputItemId)}: ${godown} has ${(0, stock_conversion_rules_1.qtyText)(row.inStock)} of the ${(0, stock_conversion_rules_1.qtyText)(row.loss.actual)} needed; ${(0, stock_conversion_rules_1.qtyText)(row.canMake ?? stock_conversion_rules_1.ZERO)} can be made now.`,
                    params: { input: nameOf(row.inputItemId), godown, have: (0, stock_conversion_rules_1.qtyText)(row.inStock), needed: (0, stock_conversion_rules_1.qtyText)(row.loss.actual), canMake: (0, stock_conversion_rules_1.qtyText)(row.canMake ?? stock_conversion_rules_1.ZERO) },
                    status: 422,
                    stage: 'POST',
                });
            }
        }
        const optionIds = lines.flatMap((l) => l.choices.flatMap((c) => c.options.map((o) => o.inputItemId)));
        if (optionIds.length) {
            const optHand = await this.gateway.onHand(client, { companyId: doc.companyId, branchId: doc.branchId, usableOn: doc.docDate }, optionIds);
            for (const line of lines) {
                for (const c of line.choices) {
                    const row = inputs.find((r) => r.inputItemId === c.inputItemId);
                    for (const o of c.options)
                        o.stockQty = optHand(o.inputItemId, row?.godownId ?? doc.toGodownId).toNumber();
                }
            }
        }
        const work = {
            doc,
            title: lines.length > 0 && lines.every((l) => l.fact?.isPackOfInput) ? 'REPACK' : 'MAKE',
            lines,
            inputs,
            backs: [],
            scrap,
            outValue: stock_conversion_rules_1.ZERO,
            packingValue: stock_conversion_rules_1.ZERO,
            scrapValue: stock_conversion_rules_1.ZERO,
            writtenOff: stock_conversion_rules_1.ZERO,
            backValue: stock_conversion_rules_1.ZERO,
            madeQty: (0, stock_conversion_rules_1.sum)(lines.map((l) => l.qty)),
            madeValue: stock_conversion_rules_1.ZERO,
            belowCostPolicy: set.belowCost,
            breakScaled: false,
            problems,
            names: { godown: new Map([...godownNames].map(([k, v]) => [k, v.name])), item: new Map([...facts].map(([k, v]) => [k, v.itemName])) },
        };
        const taxes = await (0, item_tax_rate_helper_1.resolveItemTaxRates)(client, madeIds, new Date(`${doc.docDate}T00:00:00Z`));
        const prices = await this.gateway.priceLines(client, { companyId: doc.companyId, branchId: doc.branchId }, madeIds);
        const shelf = await this.recipes.shelfLevels(client, { branchId: doc.branchId, godownId: doc.toGodownId }, madeIds);
        for (const line of lines) {
            line.taxPerc = taxes.get(line.itemId)?.taxPerc ?? 0;
            const pl = prices.get(line.itemId);
            line.mrp = pl?.mrp ?? null;
            line.price = pl && pl.prices[1].greaterThan(0) ? pl.prices[1] : null;
            line.onShelf = onHand(line.itemId, doc.toGodownId);
            line.shelfMin = shelf.get(line.itemId)?.minLevel ? (0, stock_conversion_rules_1.D)(shelf.get(line.itemId).minLevel) : null;
        }
        this.costMake(work);
        return work;
    }
    async cleaning(client, doc, inputs, refuseKg, problems) {
        const live = inputs.filter((r) => r.fact?.countWithWeight);
        for (const row of inputs.filter((r) => !r.fact?.countWithWeight)) {
            const kept = doc.inputs.find((i) => i.inputItemId === row.inputItemId && i.count && i.perCount);
            if (kept) {
                row.count = kept.count;
                row.perCount = kept.perCount;
            }
        }
        if (!live.length)
            return;
        const arrivals = await this.gateway.lastArrivals(client, { companyId: doc.companyId, branchId: doc.branchId, accYear: doc.accYear, onDate: doc.docDate }, live.map((r) => r.inputItemId));
        const post = (code, field, message, params) => problems.push({ ...p422(code, field, null, message, params), stage: 'POST' });
        for (const row of live) {
            const sent = doc.inputs.find((i) => i.inputItemId === row.inputItemId);
            const name = row.fact.itemName;
            row.count = sent?.count ?? null;
            row.perCount = sent?.perCount ?? arrivals.get(row.inputItemId)?.perCount ?? null;
            if (row.count === null) {
                post(stock_conversion_constants_1.ScvErrorCode.COUNT_REQUIRED, `inputs.${row.rowNo}.count`, `${name}: enter the number of birds.`, { input: name });
                row.problem = row.problem ?? 'COUNT_REQUIRED';
                continue;
            }
            if (row.actualTyped === null) {
                if (row.perCount)
                    row.actualTyped = liveKg(row.count, row.perCount);
                else {
                    post(stock_conversion_constants_1.ScvErrorCode.COUNT_KG_REQUIRED, `inputs.${row.rowNo}.actualUsed`, `${name}: no bird receipt to take the kg a bird from. Type the live kg.`, { input: name });
                    row.problem = row.problem ?? 'COUNT_KG_REQUIRED';
                }
            }
            else if (isWeighed(row)) {
                const kg = row.actualTyped.dividedBy(row.count);
                const { countMinKg: min, countMaxKg: max } = row.fact;
                if ((min && kg.lessThan(min)) || (max && kg.greaterThan(max))) {
                    const limits = min && max ? `${min.toFixed(3)} to ${max.toFixed(3)}` : min ? `${min.toFixed(3)} or more` : `${max.toFixed(3)} or less`;
                    problems.push({
                        code: stock_conversion_constants_1.ScvErrorCode.COUNT_KG_OUTSIDE,
                        field: `inputs.${row.rowNo}.actualUsed`,
                        line: null,
                        message: `${name}: ${kg.toFixed(3)} kg a bird. The item allows ${limits}.`,
                        params: { input: name, kg: kg.toFixed(3), limits },
                        stage: 'POST',
                        ...(refuseKg ? { status: 422, rule: 'REFUSE' } : { status: 409, confirm: 'KG' }),
                    });
                }
            }
        }
        if (!doc.packedByEmpId)
            post(stock_conversion_constants_1.ScvErrorCode.CLEANED_BY_REQUIRED, 'header.packedByEmpId', 'Pick who cleaned the birds.', {});
    }
    recostMake(work, out) {
        for (const use of work.lines.flatMap((l) => l.uses)) {
            const rows = out.filter((r) => r.lineNo === use.index + 1);
            use.splits = rows.map((r) => ({ lotId: r.lotId ?? '', batchNo: r.batchNo, expiryDate: r.expiryDate, qty: r.qty, rateWot: r.rateWot }));
            use.outValue = (0, stock_conversion_rules_1.sum)(rows.map((r) => r.valueWot));
        }
        this.costMake(work, true);
    }
    costMake(work, fromLedger = false) {
        const { doc } = work;
        const own = new Set([
            stock_conversion_constants_1.ScvErrorCode.LOSS_ABOVE_ALLOWED,
            stock_conversion_constants_1.ScvErrorCode.EXPIRY_BEFORE_PACKED,
            stock_conversion_constants_1.ScvErrorCode.EXPIRY_AFTER_INPUT,
            stock_conversion_constants_1.ScvErrorCode.PRICE_ABOVE_MRP,
            stock_conversion_constants_1.ScvErrorCode.PRICE_BELOW_COST,
            stock_conversion_constants_1.ScvErrorCode.SCRAP_ABOVE_INPUT,
        ]);
        work.problems = work.problems.filter((p) => !own.has(p.code));
        for (const row of work.inputs) {
            for (const use of row.uses) {
                if (!fromLedger)
                    use.outValue = (0, stock_conversion_rules_1.sum)(use.splits.map((s) => (0, stock_conversion_rules_1.ledgerValue)(s.rateWot, s.qty)));
            }
            row.outValue = (0, stock_conversion_rules_1.sum)(row.uses.map((u) => u.outValue));
            const scrapValue = (0, stock_conversion_rules_1.sum)(work.scrap.filter((s) => s.fromInputItemId === row.inputItemId).map((s) => s.value));
            row.cost = (0, stock_conversion_rules_1.inputCost)({
                actual: row.loss.actual,
                outValue: row.outValue,
                writtenOffQty: row.loss.excessQty,
                scrapValue,
                usesNeeded: row.uses.map((u) => u.needed),
            });
            row.uses.forEach((u, i) => {
                u.value = row.cost.useValues[i];
                u.scrapValue = row.cost.useScrap[i];
                u.writtenOff = row.cost.useWrittenOff[i];
            });
            if (row.cost.intoItems.lessThan(0)) {
                work.problems.push(scrapAboveInput(work, work.scrap.filter((x) => x.fromInputItemId === row.inputItemId), {
                    scrapValue: row.cost.scrapValue,
                    input: work.names.item.get(row.inputItemId) ?? row.inputItemId,
                    room: row.outValue.minus(row.cost.writtenOffValue),
                }));
            }
            if (row.loss.above && !row.loss.belowNeeded) {
                const name = work.names.item.get(row.inputItemId) ?? row.inputItemId;
                work.problems.push({
                    code: stock_conversion_constants_1.ScvErrorCode.LOSS_ABOVE_ALLOWED,
                    field: `inputs.${row.rowNo}.actualUsed`,
                    line: null,
                    message: `${name}: loss ${(0, stock_conversion_rules_1.qtyText)(row.loss.lossQty)} is ${row.loss.lossPct.toFixed(2)} % of ${(0, stock_conversion_rules_1.qtyText)(row.loss.needed)}, above its ${row.loss.allowedPct.toFixed(2)} %; ${row.cost.writtenOffValue.toFixed(2)} would be written off.`,
                    params: {
                        input: name,
                        loss: (0, stock_conversion_rules_1.qtyText)(row.loss.lossQty),
                        lossPct: row.loss.lossPct.toFixed(2),
                        needed: (0, stock_conversion_rules_1.qtyText)(row.loss.needed),
                        allowedPct: row.loss.allowedPct.toFixed(2),
                        allowedQty: (0, stock_conversion_rules_1.qtyText)(row.loss.allowedQty),
                        writtenOff: `${(0, stock_conversion_rules_1.qtyText)(row.loss.excessQty)} (${row.cost.writtenOffValue.toFixed(2)})`,
                    },
                    status: 409,
                    stage: 'POST',
                    confirm: 'LOSS',
                });
            }
        }
        for (const line of work.lines) {
            const made = (0, stock_conversion_rules_1.madeLineValue)((0, stock_conversion_rules_1.sum)(line.uses.map((u) => u.value)), line.packingRate, line.qty);
            line.fromInputs = made.fromInputs;
            line.packingValue = made.packingValue;
            line.value = made.value;
            line.costRate = made.costRate;
            const cap = (0, stock_conversion_rules_1.expiryCapOf)(line.uses.flatMap((u) => u.splits));
            const capUse = cap ? line.uses.find((u) => u.splits.includes(cap)) : undefined;
            line.expiryCap = cap ? { ...cap, itemName: work.names.item.get(capUse?.inputItemId ?? '') ?? '' } : null;
            line.expirySuggested = (0, stock_conversion_rules_1.suggestedExpiry)(doc.docDate, line.fact?.expiryDays ?? null, cap?.expiryDate ?? null);
            line.expiry = line.typedExpiry ?? line.expirySuggested;
            const name = line.fact?.itemName ?? line.itemId;
            if (line.typedExpiry && line.typedExpiry < doc.docDate) {
                work.problems.push(p422(stock_conversion_constants_1.ScvErrorCode.EXPIRY_BEFORE_PACKED, `items.${line.lineNo}.expiryDate`, line.lineNo, 'Expiry is before the packed-on date.'));
            }
            else if (line.typedExpiry && cap?.expiryDate && line.typedExpiry > cap.expiryDate) {
                work.problems.push({
                    code: stock_conversion_constants_1.ScvErrorCode.EXPIRY_AFTER_INPUT,
                    field: `items.${line.lineNo}.expiryDate`,
                    line: line.lineNo,
                    message: `${name} expires ${dmy(cap.expiryDate)} with ${cap.batchNo ?? 'a lot'} of ${line.expiryCap?.itemName ?? ''} inside.`,
                    params: { item: name, cap: dmy(cap.expiryDate), lot: cap.batchNo ?? '', input: line.expiryCap?.itemName ?? '' },
                    status: 422,
                    stage: 'POST',
                });
            }
            if (line.newPrice) {
                const mrp = line.newMrp ?? line.mrp;
                if (mrp && mrp.greaterThan(0) && line.newPrice.greaterThan(mrp)) {
                    work.problems.push(p422(stock_conversion_constants_1.ScvErrorCode.PRICE_ABOVE_MRP, `items.${line.lineNo}.newPrice`, line.lineNo, `RET ${line.newPrice.toFixed(2)} is above the MRP ${mrp.toFixed(2)}.`, {
                        price: line.newPrice.toFixed(2),
                        mrp: mrp.toFixed(2),
                    }));
                }
                const withGst = (0, stock_cost_reader_1.stockCostWithGst)(line.costRate, line.taxPerc);
                if (withGst !== null && line.newPrice.lessThan((0, stock_conversion_rules_1.D)(withGst)) && work.belowCostPolicy !== 'allow') {
                    const restrict = work.belowCostPolicy === 'restrict';
                    work.problems.push({
                        code: stock_conversion_constants_1.ScvErrorCode.PRICE_BELOW_COST,
                        field: `items.${line.lineNo}.newPrice`,
                        line: line.lineNo,
                        message: `RET ${line.newPrice.toFixed(2)} of ${name} is below this Make's cost ${(0, stock_conversion_rules_1.D)(withGst).toFixed(2)} (with GST).`,
                        params: { price: line.newPrice.toFixed(2), item: name, cost: (0, stock_conversion_rules_1.D)(withGst).toFixed(2) },
                        status: restrict ? 422 : 409,
                        stage: 'POST',
                        ...(restrict ? {} : { confirm: 'COST' }),
                    });
                }
            }
        }
        work.outValue = (0, stock_conversion_rules_1.sum)(work.inputs.map((r) => r.outValue));
        work.writtenOff = (0, stock_conversion_rules_1.sum)(work.inputs.map((r) => r.cost.writtenOffValue));
        work.scrapValue = (0, stock_conversion_rules_1.sum)(work.scrap.map((s) => s.value));
        work.packingValue = (0, stock_conversion_rules_1.sum)(work.lines.map((l) => l.packingValue));
        work.madeValue = (0, stock_conversion_rules_1.sum)(work.lines.map((l) => l.value));
    }
    async buildBreak(client, doc) {
        const problems = [];
        const items = doc.items.filter((i) => i.qty.greaterThan(0));
        if (!items.length) {
            problems.push({ code: stock_conversion_constants_1.ScvErrorCode.NO_LINES, field: 'items', line: null, message: 'No line has a qty.', status: 422, stage: 'SAVE' });
        }
        const fromGodown = doc.fromGodownId ?? '';
        if (!fromGodown) {
            problems.push({
                code: 'VALIDATION_IS_UUID',
                field: 'header.fromGodownId',
                line: null,
                message: 'A Break needs header.fromGodownId: the godown the items broken are in.',
                status: 400,
                stage: 'SAVE',
            });
        }
        const lotIds = items.map((i) => i.lotId).filter((x) => !!x);
        const lots = await this.gateway.lots(client, lotIds);
        const facts = await this.gateway.items(client, [...items.map((i) => i.itemId), ...doc.scrap.map((s) => s.itemId)]);
        const nameOf = (id) => facts.get(id)?.itemName ?? id;
        const lines = [];
        const seen = new Set();
        const backMap = new Map();
        const order = [];
        for (const it of items) {
            const fact = facts.get(it.itemId) ?? null;
            const line = blankLine(it, fact);
            line.packingRate = stock_conversion_rules_1.ZERO;
            lines.push(line);
            const field = `items.${it.lineNo}`;
            const name = nameOf(it.itemId);
            if (!it.lotId) {
                problems.push(p422(stock_conversion_constants_1.ScvErrorCode.BREAK_LOT_REQUIRED, `${field}.lotId`, it.lineNo, `Which batch of ${name} is broken?`, { item: name }));
                line.problem = 'BREAK_LOT_REQUIRED';
                continue;
            }
            const key = `${it.itemId}|${it.lotId}`;
            if (seen.has(key)) {
                problems.push(p422(stock_conversion_constants_1.ScvErrorCode.ITEM_TWICE, field, it.lineNo, `${name} is on two lines.`, { item: name }));
                line.problem = 'ITEM_TWICE';
                continue;
            }
            seen.add(key);
            if (fact && otherCompany(fact.companyId, doc.companyId)) {
                problems.push(companyMismatch(`${field}.itemId`, it.lineNo, 'item', fact.itemName));
                line.problem = 'COMPANY_MISMATCH';
                continue;
            }
            const lot = lots.get(it.lotId) ?? null;
            line.lot = lot;
            line.batchNo = lot?.batchNo ?? null;
            line.expiry = lot?.expiryDate ?? null;
            const batch = lot?.batchNo ?? 'This batch';
            const src = lot && lot.itemId === it.itemId
                ? await this.gateway.sourceMake(client, { companyId: doc.companyId, branchId: doc.branchId, itemId: it.itemId, lotId: it.lotId })
                : null;
            line.src = src;
            if (!src) {
                problems.push(p422(stock_conversion_constants_1.ScvErrorCode.BREAK_NOT_MADE_HERE, `${field}.lotId`, it.lineNo, `${batch} of ${name} was not made by a Make at this branch.`, { batch, item: name }));
                line.problem = 'BREAK_NOT_MADE_HERE';
                continue;
            }
            if (fromGodown) {
                line.inStock = await this.gateway.lotOnHand(client, { companyId: doc.companyId, branchId: doc.branchId, godownId: fromGodown, itemId: it.itemId, lotId: it.lotId, bucket: 'SALEABLE' });
            }
            const srcUses = await this.gateway.sourceUses(client, src.scvId, src.accYear, src.lineNo);
            const outRows = src.outSvhId ? await this.gateway.ledgerSplits(client, src.outSvhId, src.accYear) : [];
            for (const u of srcUses) {
                const takes = outRows
                    .filter((r) => r.lineNo === u.outLineNo && r.lotId)
                    .map((r) => ({ lotId: r.lotId, qty: r.qty, rateWot: r.rateWot }));
                for (const b of (0, stock_conversion_rules_1.defaultBack)(u.per1, it.qty, takes)) {
                    const k = `${u.inputItemId}|${b.lotId}`;
                    let row = backMap.get(k);
                    if (!row) {
                        row = {
                            rowNo: 0,
                            inputItemId: u.inputItemId,
                            fact: null,
                            lotId: b.lotId,
                            lot: null,
                            per1: u.per1,
                            backDefault: stock_conversion_rules_1.ZERO,
                            back: stock_conversion_rules_1.ZERO,
                            rateWot: stock_conversion_rules_1.ZERO,
                            value: stock_conversion_rules_1.ZERO,
                            bucket: 'SALEABLE',
                            godownId: doc.toGodownId,
                            fromItemIds: [],
                            problem: null,
                        };
                        backMap.set(k, row);
                        order.push(k);
                    }
                    const valueBefore = row.rateWot.times(row.backDefault);
                    row.backDefault = row.backDefault.plus(b.qty);
                    row.rateWot = (0, stock_conversion_rules_1.rate6)(valueBefore.plus(b.rateWot.times(b.qty)).dividedBy(row.backDefault));
                    if (!row.fromItemIds.includes(it.itemId))
                        row.fromItemIds.push(it.itemId);
                }
            }
        }
        const backs = order.map((k) => backMap.get(k));
        const backFacts = await this.gateway.items(client, backs.map((b) => b.inputItemId));
        const backLots = await this.gateway.lots(client, backs.map((b) => b.lotId));
        backs.forEach((b, i) => {
            b.rowNo = i + 1;
            b.fact = backFacts.get(b.inputItemId) ?? null;
            b.lot = backLots.get(b.lotId) ?? null;
            b.bucket = b.lot?.expiryDate && b.lot.expiryDate < doc.docDate ? 'EXPIRED' : 'SALEABLE';
            const sent = doc.back.find((x) => x.inputItemId === b.inputItemId && x.lotId === b.lotId);
            b.back = sent ? (0, stock_conversion_rules_1.qty6)(sent.back) : b.backDefault;
            if (b.back.greaterThan(b.backDefault)) {
                const src = lines.find((l) => b.fromItemIds.includes(l.itemId));
                const input = b.fact?.itemName ?? b.inputItemId;
                problems.push(p422(stock_conversion_constants_1.ScvErrorCode.BREAK_BACK_ABOVE, `back.${b.rowNo}.back`, src?.lineNo ?? null, `${input}: only ${(0, stock_conversion_rules_1.qtyText)(b.backDefault)} went into ${(0, stock_conversion_rules_1.qtyText)(src?.qty ?? stock_conversion_rules_1.ZERO)} ${src?.fact?.itemName ?? ''}.`, {
                    input,
                    default: (0, stock_conversion_rules_1.qtyText)(b.backDefault),
                    qty: (0, stock_conversion_rules_1.qtyText)(src?.qty ?? stock_conversion_rules_1.ZERO),
                    item: src?.fact?.itemName ?? '',
                }));
                b.problem = 'BREAK_BACK_ABOVE';
            }
        });
        for (const [k, v] of backFacts)
            facts.set(k, v);
        const scrap = [];
        const backInputs = backs.map((b) => ({ inputItemId: b.inputItemId, godownId: doc.toGodownId }));
        for (const s of doc.scrap) {
            if (!s.qty.greaterThan(0))
                continue;
            scrap.push(this.scrapLine(s, facts, backInputs, doc, problems, 'BREAK'));
        }
        const godownNames = await this.headerProblems(client, doc, [
            { id: doc.toGodownId, field: 'header.toGodownId' },
            ...(fromGodown ? [{ id: fromGodown, field: 'header.fromGodownId' }] : []),
            ...scrap.map((s) => ({ id: s.godownId, field: `scrap.${s.lineNo}.intoGodownId` })),
        ], problems);
        for (const line of lines) {
            if (line.problem || !line.lotId)
                continue;
            if (line.inStock.lessThan(line.qty)) {
                const godown = godownNames.get(fromGodown)?.name ?? fromGodown;
                problems.push({
                    code: stock_conversion_constants_1.ScvErrorCode.BREAK_ABOVE_STOCK,
                    field: `items.${line.lineNo}.qty`,
                    line: line.lineNo,
                    message: `${godown} has ${(0, stock_conversion_rules_1.qtyText)(line.inStock)} of ${line.fact?.itemName ?? ''} ${line.batchNo ?? ''}.`,
                    params: { godown, have: (0, stock_conversion_rules_1.qtyText)(line.inStock), item: line.fact?.itemName ?? '', batch: line.batchNo ?? '' },
                    status: 422,
                    stage: 'POST',
                });
                line.problem = 'BREAK_ABOVE_STOCK';
            }
        }
        const work = {
            doc,
            title: 'BREAK',
            lines,
            inputs: [],
            backs,
            scrap,
            outValue: stock_conversion_rules_1.ZERO,
            packingValue: stock_conversion_rules_1.ZERO,
            scrapValue: stock_conversion_rules_1.ZERO,
            writtenOff: stock_conversion_rules_1.ZERO,
            backValue: stock_conversion_rules_1.ZERO,
            madeQty: (0, stock_conversion_rules_1.sum)(lines.map((l) => l.qty)),
            madeValue: stock_conversion_rules_1.ZERO,
            belowCostPolicy: 'allow',
            breakScaled: false,
            problems,
            names: { godown: new Map([...godownNames].map(([k, v]) => [k, v.name])), item: new Map([...facts].map(([k, v]) => [k, v.itemName])) },
        };
        const policies = await this.gateway.policies(client, { companyId: doc.companyId, branchId: doc.branchId, onDate: doc.docDate }, lines.map((l) => l.itemId));
        const avg = await this.gateway.avgRates(client, { companyId: doc.companyId, branchId: doc.branchId }, lines.map((l) => l.itemId));
        for (const line of lines) {
            if (!line.lotId)
                continue;
            const lotRate = policies.get(line.itemId)?.valuation === 'LOT_ACTUAL'
                ? await this.gateway.lotRate(client, { companyId: doc.companyId, branchId: doc.branchId, itemId: line.itemId, lotId: line.lotId })
                : null;
            line.costRate = lotRate ?? avg.get(line.itemId) ?? line.src?.costRate ?? stock_conversion_rules_1.ZERO;
            line.value = (0, stock_conversion_rules_1.ledgerValue)(line.costRate, line.qty);
        }
        this.costBreak(work);
        return work;
    }
    recostBreak(work, out) {
        work.lines.forEach((line, k) => {
            const rows = out.filter((r) => r.lineNo === k + 1);
            line.value = (0, stock_conversion_rules_1.sum)(rows.map((r) => r.valueWot));
            line.costRate = line.qty.greaterThan(0) ? (0, stock_conversion_rules_1.rate6)(line.value.dividedBy(line.qty)) : stock_conversion_rules_1.ZERO;
        });
        this.costBreak(work);
    }
    costBreak(work) {
        work.outValue = (0, stock_conversion_rules_1.sum)(work.lines.map((l) => l.value));
        work.scrapValue = (0, stock_conversion_rules_1.sum)(work.scrap.map((s) => s.value));
        work.problems = work.problems.filter((p) => p.code !== stock_conversion_constants_1.ScvErrorCode.SCRAP_ABOVE_INPUT);
        if (work.lines.length && work.lines.every((l) => !!l.lotId) && work.scrapValue.greaterThan(work.outValue)) {
            work.problems.push(scrapAboveInput(work, work.scrap, {
                scrapValue: work.scrapValue,
                input: [...new Set(work.lines.map((l) => l.fact?.itemName ?? l.itemId))].join(', '),
                room: work.outValue,
            }));
        }
        const bw = (0, stock_conversion_rules_1.breakWork)(work.outValue, work.scrapValue, work.backs.map((b) => ({ back: b.back, rateWot: b.rateWot })));
        work.backs.forEach((b, i) => {
            b.value = bw.rows[i].value;
            b.rateWot = bw.rows[i].rateWot;
        });
        work.backValue = bw.backValue;
        work.writtenOff = bw.writtenOff;
        work.breakScaled = bw.scaled;
        work.madeValue = work.outValue;
    }
    scrapLine(s, facts, inputs, doc, problems, mode) {
        const fact = facts.get(s.itemId) ?? null;
        const name = fact?.itemName ?? s.itemId;
        const field = `scrap.${s.lineNo}`;
        if (fact && otherCompany(fact.companyId, doc.companyId)) {
            problems.push(companyMismatch(`${field}.itemId`, null, 'scrap item', name));
        }
        else if (!fact || !fact.isScrap || fact.isDeleted || !fact.isActive) {
            problems.push(p422(stock_conversion_constants_1.ScvErrorCode.SCRAP_NOT_SCRAP_ITEM, `${field}.itemId`, null, `${name} is not ticked Scrap.`, { item: name }));
        }
        let from = s.fromInputItemId;
        const ids = [...new Set(inputs.map((i) => i.inputItemId))];
        if (!from && mode === 'MAKE') {
            if (ids.length === 1) {
                from = ids[0];
            }
            else if (ids.length > 1) {
                problems.push({
                    ...p422(stock_conversion_constants_1.ScvErrorCode.SCRAP_FROM_INVALID, `${field}.fromInputItemId`, null, `${name} names no input it came off; this entry has ${ids.length} inputs.`, { item: name }),
                    rule: 'MISSING',
                });
            }
        }
        if (from && !ids.includes(from)) {
            const input = facts.get(from)?.itemName ?? from;
            problems.push(p422(stock_conversion_constants_1.ScvErrorCode.SCRAP_FROM_INVALID, `${field}.fromInputItemId`, null, `${input} does not go into this entry.`, { input }));
        }
        const rate = (s.rate ?? fact?.scrapRate ?? stock_conversion_rules_1.ZERO).toDecimalPlaces(4, client_1.Prisma.Decimal.ROUND_HALF_UP);
        const qty = (0, stock_conversion_rules_1.qty6)(s.qty);
        const godownId = s.intoGodownId ?? (mode === 'MAKE' ? (inputs.find((i) => i.inputItemId === from)?.godownId ?? doc.toGodownId) : doc.toGodownId);
        return {
            lineNo: s.lineNo,
            itemId: s.itemId,
            fact,
            fromInputItemId: from ?? null,
            sameMaterial: !!from && fact?.scrapOfItemId === from,
            qty,
            rate,
            value: (0, stock_conversion_rules_1.ledgerValue)(rate, qty),
            godownId,
            suggested: s.suggested === true,
            lotId: null,
        };
    }
};
exports.StockConversionWorker = StockConversionWorker;
exports.StockConversionWorker = StockConversionWorker = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [stock_conversion_gateway_1.StockConversionGateway,
        item_recipe_gateway_1.ItemRecipeGateway,
        app_setting_value_service_1.AppSettingValueService])
], StockConversionWorker);
function renumberLines(work) {
    const numbers = {
        line: new Map(work.lines.map((l, k) => [l.lineNo, k + 1])),
        scrap: new Map(work.scrap.map((s, k) => [s.lineNo, k + 1])),
    };
    work.lines.forEach((l, k) => {
        l.lineNo = k + 1;
        for (const u of l.uses)
            u.lineNo = k + 1;
    });
    for (const r of work.inputs) {
        if (r.canMakeLine !== null)
            r.canMakeLine = numbers.line.get(r.canMakeLine) ?? r.canMakeLine;
    }
    work.scrap.forEach((s, k) => (s.lineNo = k + 1));
    work.problems = renameProblems(work.problems, numbers);
    return numbers;
}
function sentNumbers(stored) {
    const flip = (m) => new Map([...m].map(([sent, kept]) => [kept, sent]));
    return { line: flip(stored.line), scrap: flip(stored.scrap) };
}
function renameProblems(problems, to) {
    return problems.map((p) => {
        const m = /^(items|scrap)\.(\d+)(\..*)?$/.exec(p.field);
        const map = m?.[1] === 'scrap' ? to.scrap : to.line;
        const field = m && map.has(Number(m[2])) ? `${m[1]}.${map.get(Number(m[2]))}${m[3] ?? ''}` : p.field;
        const line = p.line !== null ? (to.line.get(p.line) ?? p.line) : null;
        return { ...p, field, line };
    });
}
function blankLine(it, fact) {
    const stickers = it.stickers ?? (fact?.sticker ? it.qty.floor().toNumber() : 0);
    return {
        lineNo: it.lineNo,
        lineId: it.lineId,
        itemId: it.itemId,
        fact,
        qty: (0, stock_conversion_rules_1.qty6)(it.qty),
        uses: [],
        choices: [],
        batchNo: it.batchNo,
        typedExpiry: it.expiryDate,
        expirySuggested: null,
        expiryCap: null,
        expiry: it.expiryDate,
        packingRate: it.packingRate ?? fact?.packingCharge ?? stock_conversion_rules_1.ZERO,
        fromInputs: stock_conversion_rules_1.ZERO,
        packingValue: stock_conversion_rules_1.ZERO,
        value: stock_conversion_rules_1.ZERO,
        costRate: stock_conversion_rules_1.ZERO,
        taxPerc: 0,
        mrp: null,
        price: null,
        newMrp: it.newMrp,
        newPrice: it.newPrice,
        onShelf: stock_conversion_rules_1.ZERO,
        shelfMin: null,
        stickers: Math.min(stickers, it.qty.floor().toNumber()),
        lotId: it.lotId,
        src: null,
        inStock: stock_conversion_rules_1.ZERO,
        lot: null,
        problem: null,
    };
}
function usableBulkGodown(settingGodownId, godown, branchId) {
    if (!settingGodownId || !godown || !godown.live)
        return null;
    return godown.branchId.toLowerCase() === branchId.toLowerCase() ? settingGodownId.toLowerCase() : null;
}
function defaultPolicy() {
    return { issueStrategy: 'FEFO', valuation: 'WAVG', allowNegative: 'ALLOW', tracksAny: false };
}
function liveKg(count, perCount) {
    return perCount.times(count).toDecimalPlaces(3);
}
function isWeighed(r) {
    return r.actualTyped !== null && !(r.count !== null && r.perCount !== null && r.actualTyped.equals(liveKg(r.count, r.perCount)));
}
function p422(code, field, line, message, params) {
    return { code, field, line, message, ...(params ? { params } : {}), status: 422, stage: 'SAVE' };
}
function otherCompany(rowCompanyId, companyId) {
    return !!rowCompanyId && rowCompanyId.toLowerCase() !== companyId.toLowerCase();
}
function companyMismatch(field, line, what, name) {
    return p422(stock_conversion_constants_1.ScvErrorCode.COMPANY_MISMATCH, field, line, `${name} belongs to another company.`, { what, name });
}
function scrapAboveInput(work, lines, f) {
    const top = lines.reduce((best, x) => (!best || x.value.greaterThan(best.value) ? x : best), null);
    const nameOf = (s) => s.fact?.itemName ?? work.names.item.get(s.itemId) ?? s.itemId;
    const scrap = [...new Set(lines.map(nameOf))].join(', ');
    return p422(stock_conversion_constants_1.ScvErrorCode.SCRAP_ABOVE_INPUT, top ? `scrap.${top.lineNo}.qty` : 'scrap', null, `${scrap} is ${(0, purchase_price_step_rules_1.money)(f.scrapValue)}, but the ${f.input} used is only ${(0, purchase_price_step_rules_1.money)(f.room)}.`, { scrap, scrapValue: (0, purchase_price_step_rules_1.money)(f.scrapValue), input: f.input, outValue: (0, purchase_price_step_rules_1.money)(f.room) });
}
function dmy(iso) {
    return iso ? `${iso.slice(8, 10)}-${iso.slice(5, 7)}-${iso.slice(0, 4)}` : '';
}
//# sourceMappingURL=stock-conversion.worker.js.map