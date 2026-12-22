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
var StickerLinesService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.StickerLinesService = void 0;
const common_1 = require("@nestjs/common");
const client_1 = require("@prisma/client");
const prisma_service_1 = require("../../../database/prisma/prisma.service");
const rights_1 = require("../../../common/posting/rights");
const request_context_service_1 = require("../../../common/request-context/request-context.service");
const price_resolver_1 = require("../items-price-master/price-resolver");
const stock_voucher_posting_helper_1 = require("../../stocks/stock-voucher/stock-voucher-posting.helper");
const print_template_assignment_service_1 = require("../../settings/print-template-assignment/print-template-assignment.service");
const sticker_errors_1 = require("./sticker.errors");
const sticker_rules_1 = require("./sticker.rules");
const sticker_error_codes_1 = require("./types/sticker-error-codes");
const dec = (value) => value === null || value === undefined ? null : new client_1.Prisma.Decimal(value);
const positive = (value) => value && value.greaterThan(0) ? value : null;
let StickerLinesService = class StickerLinesService {
    static { StickerLinesService_1 = this; }
    prisma;
    requestContext;
    assignments;
    constructor(prisma, requestContext, assignments) {
        this.prisma = prisma;
        this.requestContext = requestContext;
        this.assignments = assignments;
    }
    async assertRight(right) {
        await (0, rights_1.assertMenuRight)(this.prisma, {
            userId: this.requestContext.getUserId(),
            menuId: sticker_rules_1.STICKER_MENU_ID,
            right,
            codePrefix: 'STICKER',
            action: right === 'view' ? 'open Sticker Printing' : 'print stickers',
        });
    }
    async assertBranchInCompany(companyId, branchId) {
        const [row] = await this.prisma.$queryRaw `
      SELECT 1 AS ok FROM public.branch_master
       WHERE br_id = ${branchId}::uuid AND br_comp_id = ${companyId}::uuid AND br_is_deleted = false`;
        if (!row) {
            (0, sticker_errors_1.refuseSticker)(sticker_error_codes_1.STICKER_ERROR.BRANCH_NOT_IN_COMPANY, `Branch ${branchId} is not a live branch of company ${companyId}`, 'branchId');
        }
    }
    async loadPurpose(companyId, purposeCode) {
        const code = (0, sticker_rules_1.asLabelPurpose)(purposeCode);
        const purpose = code
            ? await this.prisma.printPurpose.findFirst({
                where: {
                    ppoCode: code,
                    ppoIsDeleted: false,
                    ppoIsActive: true,
                    OR: [{ ppoCompanyId: null }, { ppoCompanyId: companyId }],
                },
                orderBy: [{ ppoCompanyId: { sort: 'asc', nulls: 'last' } }],
                select: { ppoId: true, ppoName: true },
            })
            : null;
        if (!code || !purpose) {
            (0, sticker_errors_1.refuseSticker)(sticker_error_codes_1.STICKER_ERROR.PURPOSE_INVALID, `purposeCode "${purposeCode}" is not ITEM_LABEL, PACK_LABEL or SHELF_LABEL (or the purpose is retired)`, 'purposeCode');
        }
        return { ppoId: purpose.ppoId, ppoCode: code, ppoName: purpose.ppoName };
    }
    async assignmentFor(purpose, companyId, branchId, deviceId) {
        const none = {
            purposeId: purpose.ppoId,
            purposeCode: purpose.ppoCode,
            purposeName: purpose.ppoName,
            ptaId: null,
            scope: null,
            templateId: null,
            templateName: null,
            printerName: null,
            printerSource: null,
            lastPriceLevel: await this.lastPriceLevel(companyId, deviceId),
        };
        try {
            const resolved = await this.assignments.resolve({
                purposeId: purpose.ppoId,
                companyId,
                branchId,
                ...(deviceId ? { deviceId } : {}),
                outputMode: 'PRINT',
            });
            return {
                ...none,
                ptaId: resolved.ptaId,
                scope: resolved.scope,
                templateId: resolved.ptaTemplateId,
                templateName: resolved.ptaTemplateName,
                printerName: resolved.ptaPrinterName?.trim() || null,
                printerSource: resolved.printerSource,
            };
        }
        catch (error) {
            if (error instanceof common_1.NotFoundException) {
                return none;
            }
            throw error;
        }
    }
    async scopeFor(args) {
        await this.assertBranchInCompany(args.companyId, args.branchId);
        const purpose = await this.loadPurpose(args.companyId, args.purposeCode);
        const deviceId = this.requestContext.getDeviceId();
        const assignment = await this.assignmentFor(purpose, args.companyId, args.branchId, deviceId);
        return {
            companyId: args.companyId,
            branchId: args.branchId,
            deviceId,
            purpose,
            priceLevel: args.priceLevel,
            assignment,
            ...(args.jobTemplateId !== undefined ? { jobTemplateId: args.jobTemplateId } : {}),
        };
    }
    async lastPriceLevel(companyId, deviceId) {
        if (!deviceId) {
            return sticker_rules_1.STICKER_DEFAULT_PRICE_LEVEL;
        }
        const [row] = await this.prisma.$queryRaw `
      SELECT lbj_price_level::int AS level
        FROM inventory.label_job
       WHERE lbj_device_id = ${deviceId}::uuid AND lbj_company_id = ${companyId}::uuid
       ORDER BY lbj_printed_on DESC
       LIMIT 1`;
        return row?.level ?? sticker_rules_1.STICKER_DEFAULT_PRICE_LEVEL;
    }
    async loadDesigns(ids) {
        const wanted = [...new Set(ids.filter((id) => !!id))];
        if (wanted.length === 0) {
            return new Map();
        }
        const rows = await this.prisma.$queryRaw `
      SELECT t.ptl_id, t.ptl_name, t.ptl_company_id, t.ptl_is_active, t.ptl_is_deleted, p.ppo_code,
             v.ptv_id, v.ptv_rev_no, v.ptv_status, v.ptv_is_deleted,
             v.ptv_label_width_mm, v.ptv_label_height_mm, v.ptv_label_across, v.ptv_label_down,
             v.ptv_paper_code, v.ptv_body
        FROM public.print_template t
        JOIN public.print_purpose p ON p.ppo_id = t.ptl_purpose_id
        LEFT JOIN public.print_template_version v ON v.ptv_id = t.ptl_published_rev_id
       WHERE t.ptl_id = ANY(${wanted}::uuid[])`;
        return new Map(rows.map((row) => [row.ptl_id, row]));
    }
    designVerdict(templateId, design, purposeCode, companyId) {
        if (!design ||
            design.ptl_is_deleted ||
            !design.ptl_is_active ||
            (design.ptl_company_id !== null && design.ptl_company_id !== companyId)) {
            return new sticker_errors_1.StickerRefusal(sticker_error_codes_1.STICKER_ERROR.DESIGN_NOT_FOUND, `No live sticker design ${templateId} for this company`, 'templateId');
        }
        if (!design.ptv_id || design.ptv_is_deleted || design.ptv_status !== 'PUBLISHED') {
            return new sticker_errors_1.StickerRefusal(sticker_error_codes_1.STICKER_ERROR.DESIGN_NOT_PUBLISHED, `${design.ptl_name} has no published revision`, 'templateId');
        }
        if (design.ptv_label_width_mm === null) {
            return new sticker_errors_1.StickerRefusal(sticker_error_codes_1.STICKER_ERROR.DESIGN_NOT_LABEL, `${design.ptl_name} has no label sheet, so it cannot print stickers`, 'templateId');
        }
        if (design.ppo_code !== purposeCode) {
            return new sticker_errors_1.StickerRefusal(sticker_error_codes_1.STICKER_ERROR.DESIGN_NOT_LABEL, `${design.ptl_name} is a ${design.ppo_code} design, not ${purposeCode}`, 'templateId', { rule: 'PURPOSE' });
        }
        return null;
    }
    async lots(args) {
        await this.assertBranchInCompany(args.companyId, args.branchId);
        const items = await this.loadItems(args.companyId, [args.itemId]);
        if (!items.has(args.itemId)) {
            (0, sticker_errors_1.refuseSticker)(sticker_error_codes_1.STICKER_ERROR.ITEM_NOT_FOUND, `No live item ${args.itemId} in this company`, 'itemId');
        }
        const unit = (await this.loadUnits([args.itemId]))
            .get(args.itemId)
            ?.find((row) => row.iuc_id === args.unitId);
        if (!unit) {
            (0, sticker_errors_1.refuseSticker)(sticker_error_codes_1.STICKER_ERROR.UNIT_NOT_OF_ITEM, `Unit ${args.unitId} is not one of this item's units`, 'unitId');
        }
        const lots = (await this.loadStockedLots(args.companyId, args.branchId, [args.itemId])).get(args.itemId) ??
            [];
        return lots.map((lot) => ({
            lotId: lot.lot_id,
            batchNo: lot.batch_no,
            mrp: (0, sticker_rules_1.money)(lot.mrp),
            salePrice: (0, sticker_rules_1.money)(lot.sale_price),
            mfgDate: lot.mfg_date,
            expiryDate: lot.expiry_date,
            onHandQty: Number(lot.on_hand.dividedBy(unit.factor).toFixed(3)),
            firstInwardDate: lot.first_inward_date,
        }));
    }
    async itemIdsFor(args) {
        const name = (args.name ?? '').trim();
        const pattern = `%${name.replace(/[\\%_]/g, (match) => `\\${match}`)}%`;
        const rows = await this.prisma.$transaction(async (tx) => {
            await tx.$executeRaw `SET LOCAL plan_cache_mode = force_custom_plan`;
            return tx.$queryRaw `
        SELECT i.item_id
          FROM inventory.item_master i
          LEFT JOIN inventory.item_group_master g ON g.itg_id = i.item_group_id
         WHERE i.item_is_deleted = false
           AND i.item_is_active = true
           AND i.item_is_service = false
           AND (i.item_company_id IS NULL OR i.item_company_id = ${args.companyId}::uuid)
           AND (${args.stickerOnly}::boolean = false OR i.item_barcode_sticker = true)
           AND (${args.groupId ?? null}::uuid IS NULL
                OR i.item_group_id = ${args.groupId ?? null}::uuid
                OR ${args.groupId ?? null}::uuid = ANY(g.itg_path_ids_cache))
           AND (${args.brandId ?? null}::uuid IS NULL OR i.item_brand_id = ${args.brandId ?? null}::uuid)
           AND (${args.supplierId ?? null}::uuid IS NULL OR i.item_supplier_id = ${args.supplierId ?? null}::uuid)
           AND (${name} = ''
                OR i.item_name_en ILIKE ${pattern}
                OR i.item_alias ILIKE ${pattern}
                OR i.item_code ILIKE ${pattern})
         ORDER BY i.item_name_en, i.item_id
         LIMIT ${args.limit}`;
        });
        return rows.map((row) => row.item_id);
    }
    async buildLines(scope, inputs) {
        const { companyId, branchId } = scope;
        const codes = [
            ...new Set(inputs
                .filter((input) => !input.itemId && input.code && input.code.trim())
                .map((input) => input.code.trim())),
        ];
        const hits = await this.lookupCodes(companyId, codes);
        const itemIdOf = (input) => input.itemId ?? (input.code ? (hits.get(input.code.trim())?.itemId ?? null) : null);
        const itemIds = [...new Set(inputs.map(itemIdOf).filter((id) => !!id))];
        const [items, units, eans, stocked, totals, levelNames, lastPrinted, letters, today] = await Promise.all([
            this.loadItems(companyId, itemIds),
            this.loadUnits(itemIds),
            this.loadEans(itemIds),
            this.loadStockedLots(companyId, branchId, itemIds),
            this.loadStockTotals(companyId, branchId, itemIds),
            this.loadPriceLevelNames(),
            this.loadLastPrinted(companyId, branchId, itemIds),
            this.costLetters(companyId, branchId),
            this.today(),
        ]);
        const namedLotIds = inputs
            .map((input) => input.lotId ?? (input.code ? hits.get(input.code.trim())?.lotId : null))
            .filter((id) => !!id);
        const namedLots = await this.loadLotsById(companyId, branchId, namedLotIds);
        const designs = await this.loadDesigns([
            scope.jobTemplateId,
            scope.assignment.templateId,
            ...inputs.map((input) => input.templateId),
            ...[...items.values()].map((item) => item.sticker_id),
        ]);
        const priceRows = itemIds.length
            ? await this.prisma.itemPriceMaster.findMany({
                where: { ipmItemId: { in: itemIds }, ipmIsDeleted: false },
            })
            : [];
        const flags = await (0, stock_voucher_posting_helper_1.readBucketTrackFlags)(this.prisma, itemIds.map((itemId) => ({ itemId, companyId, branchId })), today);
        const flagsOf = new Map(itemIds.map((itemId, index) => [itemId, flags[index]]));
        const batchKeys = [];
        for (const lots of [...stocked.values(), [...namedLots.values()]]) {
            for (const lot of lots) {
                if (lot.batch_no)
                    batchKeys.push({ itemId: lot.item_id, batchNo: lot.batch_no });
            }
        }
        const batchDetails = await this.loadBatchDetails(companyId, batchKeys);
        return inputs.map((input) => this.buildOne(scope, input, {
            hit: input.code ? (hits.get(input.code.trim()) ?? null) : null,
            itemId: itemIdOf(input),
            items,
            units,
            eans,
            stocked,
            namedLots,
            totals,
            designs,
            priceRows,
            flagsOf,
            batchDetails,
            levelNames,
            lastPrinted,
            letters,
            today,
        }));
    }
    buildOne(scope, input, ctx) {
        const line = {
            key: input.key,
            itemId: null,
            itemName: null,
            itemNameTa: null,
            itemCode: null,
            unitId: null,
            unitName: null,
            isDefaultUnit: false,
            barcode: null,
            barcodeSource: null,
            lotId: null,
            batchNo: null,
            mfgDate: null,
            expiryDate: null,
            lotRequired: false,
            lotCount: 0,
            mrp: null,
            price: null,
            priceLevel: scope.priceLevel,
            costCode: null,
            priceCode: null,
            templateId: null,
            templateName: null,
            designSource: 'NONE',
            designHasBarcode: false,
            labelWidthMm: null,
            labelHeightMm: null,
            labelsAcross: null,
            labelsDown: null,
            paperCode: null,
            labels: input.labels ?? 1,
            stockQty: null,
            lastPrintedOn: null,
            lastPrintedLabels: null,
            problem: null,
        };
        const built = {
            line,
            facts: {
                mrp: null,
                price: null,
                cost: null,
                versionId: null,
                brand: null,
                groupName: null,
                size: null,
                colour: null,
                model: null,
                priceLevelShort: ctx.levelNames.get(scope.priceLevel) ?? null,
                unitHasDecimals: false,
            },
        };
        const fail = (refusal) => {
            line.problem ??= refusal.toProblem();
            built.refusal ??= refusal;
            return built;
        };
        this.applyDesign(scope, input, ctx, built);
        if (!ctx.itemId) {
            return input.code && !input.itemId
                ? fail(new sticker_errors_1.StickerRefusal(sticker_error_codes_1.STICKER_ERROR.CODE_NOT_FOUND, `No item of this company has the barcode or code "${input.code.trim()}"`, 'code'))
                : fail(new sticker_errors_1.StickerRefusal(sticker_error_codes_1.STICKER_ERROR.ITEM_NOT_FOUND, 'The line names no item', 'itemId'));
        }
        const item = ctx.items.get(ctx.itemId);
        if (!item) {
            return fail(new sticker_errors_1.StickerRefusal(sticker_error_codes_1.STICKER_ERROR.ITEM_NOT_FOUND, `No live item ${ctx.itemId} in this company`, 'itemId'));
        }
        line.itemId = item.item_id;
        line.itemName = item.item_name_en;
        line.itemNameTa = item.item_name_ta;
        line.itemCode = item.item_code;
        built.facts.brand = item.brand_name;
        built.facts.groupName = item.group_name;
        const units = ctx.units.get(item.item_id) ?? [];
        const wantedUnit = input.unitId ?? ctx.hit?.unitId ?? null;
        const unit = wantedUnit
            ? units.find((row) => row.iuc_id === wantedUnit)
            : (units.find((row) => row.is_default) ?? units.find((row) => row.is_base) ?? units[0]);
        if (!unit) {
            return fail(new sticker_errors_1.StickerRefusal(sticker_error_codes_1.STICKER_ERROR.UNIT_NOT_OF_ITEM, wantedUnit
                ? `Unit ${wantedUnit} is not one of ${item.item_name_en}'s units`
                : `${item.item_name_en} has no unit`, 'unitId'));
        }
        line.unitId = unit.iuc_id;
        line.unitName = unit.unit_name;
        line.isDefaultUnit = unit.is_default;
        built.facts.unitHasDecimals = unit.decimals > 0;
        built.facts.unitFactor = unit.factor;
        const total = ctx.totals.get(item.item_id);
        line.stockQty = total ? Number(total.dividedBy(unit.factor).toFixed(3)) : 0;
        const last = ctx.lastPrinted.get(`${item.item_id}|${unit.iuc_id}`);
        if (last) {
            line.lastPrintedOn = (0, sticker_rules_1.istDateTimeText)(last.printedOn);
            line.lastPrintedLabels = last.labels;
        }
        const lots = ctx.stocked.get(item.item_id) ?? [];
        line.lotCount = lots.length;
        const namedLotId = input.lotId ?? ctx.hit?.lotId ?? null;
        let lot = null;
        if (namedLotId) {
            lot = lots.find((row) => row.lot_id === namedLotId) ?? ctx.namedLots.get(namedLotId) ?? null;
            if (!lot || lot.item_id !== item.item_id) {
                return fail(new sticker_errors_1.StickerRefusal(sticker_error_codes_1.STICKER_ERROR.LOT_NOT_OF_ITEM, `Lot ${namedLotId} is not one of ${item.item_name_en}'s lots`, 'lotId'));
            }
        }
        else {
            const picked = (0, sticker_rules_1.pickLot)(lots.map((row) => ({ lotId: row.lot_id, mrp: row.mrp })));
            line.lotRequired = picked.lotRequired;
            lot = picked.lotId ? (lots.find((row) => row.lot_id === picked.lotId) ?? null) : null;
        }
        if (lot) {
            line.lotId = lot.lot_id;
            line.batchNo = lot.batch_no;
            line.mfgDate = lot.mfg_date;
            line.expiryDate = lot.expiry_date;
            if (input.docFacts) {
                line.mfgDate = input.docFacts.mfgDate ?? line.mfgDate;
                line.expiryDate = input.docFacts.expiryDate ?? line.expiryDate;
                line.batchNo = line.batchNo ?? input.docFacts.batchNo;
            }
            built.facts.supplierCode = lot.supplier_id
                ? lot.supplier_code
                : (scope.docSupplierCode ?? null);
            const detail = lot.batch_no
                ? ctx.batchDetails.get(`${item.item_id}|${lot.batch_no}`)
                : undefined;
            if (detail) {
                built.facts.size = detail.size;
                built.facts.colour = detail.colour;
                built.facts.model = detail.model;
            }
        }
        const textileLot = lot?.batch_no && ctx.batchDetails.has(`${item.item_id}|${lot.batch_no}`)
            ? lot.batch_no
            : null;
        const unitEan = (ctx.eans.get(unit.iuc_id) ?? [])[0] ?? null;
        let barcode = null;
        let source = null;
        if (textileLot) {
            barcode = textileLot;
            source = 'LOT';
        }
        else if (unitEan) {
            barcode = unitEan;
            source = 'UNIT';
        }
        else if (unit.is_default && item.default_barcode) {
            barcode = item.default_barcode;
            source = 'ITEM';
        }
        line.barcode = barcode;
        line.barcodeSource = source;
        const rows = ctx.priceRows.filter((row) => row.ipmItemId === item.item_id && row.ipmUcUnitId === unit.iuc_id);
        const key = (0, stock_voucher_posting_helper_1.bucketKeyFor)(ctx.flagsOf.get(item.item_id), {
            mrp: lot?.mrp ? lot.mrp.toNumber() : null,
            salePrice: lot?.sale_price ? lot.sale_price.toNumber() : null,
        });
        const resolved = (0, price_resolver_1.resolveEffectivePrice)(rows, key, ctx.today, {
            companyId: scope.companyId,
            branchId: scope.branchId,
        });
        const priceRow = resolved?.row ?? null;
        const levelColumn = priceRow
            ? [
                priceRow.ipmSalesPriceA,
                priceRow.ipmSalesPriceB,
                priceRow.ipmSalesPriceC,
                priceRow.ipmSalesPriceD,
            ][scope.priceLevel - 1]
            : null;
        const mrp = positive(lot?.mrp ?? null) ?? positive(dec(priceRow?.ipmMaxPrice ?? null));
        const price = positive(dec(levelColumn ?? null));
        const lotCost = lot?.cost_rate ? lot.cost_rate.times(unit.factor) : null;
        const cost = positive(lotCost) ?? positive(dec(priceRow?.ipmCostPrice ?? null));
        built.facts.mrp = mrp;
        built.facts.price = price;
        built.facts.cost = cost;
        line.mrp = (0, sticker_rules_1.money)(mrp);
        line.price = (0, sticker_rules_1.money)(price);
        line.costCode = (0, sticker_rules_1.cipherCode)(cost, ctx.letters);
        line.priceCode = (0, sticker_rules_1.cipherCode)(price, ctx.letters);
        if (barcode && barcode.length > sticker_rules_1.STICKER_BARCODE_MAX) {
            return fail(new sticker_errors_1.StickerRefusal(sticker_error_codes_1.STICKER_ERROR.BARCODE_TOO_LONG, `The barcode "${barcode}" is longer than ${sticker_rules_1.STICKER_BARCODE_MAX} characters`, 'barcode'));
        }
        if (line.batchNo && line.batchNo.length > sticker_rules_1.STICKER_BATCH_MAX) {
            return fail(new sticker_errors_1.StickerRefusal(sticker_error_codes_1.STICKER_ERROR.BATCH_TOO_LONG, `The batch "${line.batchNo}" is longer than ${sticker_rules_1.STICKER_BATCH_MAX} characters`, 'lotId'));
        }
        if (!Number.isInteger(line.labels) ||
            line.labels < 1 ||
            line.labels > sticker_rules_1.STICKER_MAX_LABELS_PER_LINE) {
            return fail(new sticker_errors_1.StickerRefusal(sticker_error_codes_1.STICKER_ERROR.LABELS_INVALID, `labels must be 1 to ${sticker_rules_1.STICKER_MAX_LABELS_PER_LINE}, got ${line.labels}`, 'labels'));
        }
        return built;
    }
    applyDesign(scope, input, ctx, built) {
        const { line } = built;
        const purposeCode = scope.purpose.ppoCode;
        let templateId = null;
        let source = 'NONE';
        let verdict = null;
        const jobDesign = input.templateId ?? scope.jobTemplateId ?? null;
        const itemDesign = ctx.itemId ? (ctx.items.get(ctx.itemId)?.sticker_id ?? null) : null;
        if (jobDesign) {
            templateId = jobDesign;
            source = 'JOB';
            verdict = this.designVerdict(jobDesign, ctx.designs.get(jobDesign), purposeCode, scope.companyId);
        }
        else if (itemDesign &&
            !this.designVerdict(itemDesign, ctx.designs.get(itemDesign), purposeCode, scope.companyId)) {
            templateId = itemDesign;
            source = 'ITEM';
        }
        else if (scope.assignment.templateId) {
            templateId = scope.assignment.templateId;
            source = 'PURPOSE';
            verdict = this.designVerdict(templateId, ctx.designs.get(templateId), purposeCode, scope.companyId);
        }
        line.designSource = source;
        line.templateId = templateId;
        const design = templateId ? ctx.designs.get(templateId) : undefined;
        if (design) {
            line.templateName = design.ptl_name;
            line.designHasBarcode = (0, sticker_rules_1.bodyHasBarcode)(design.ptv_body);
            line.labelWidthMm = design.ptv_label_width_mm ? design.ptv_label_width_mm.toNumber() : null;
            line.labelHeightMm = design.ptv_label_height_mm
                ? design.ptv_label_height_mm.toNumber()
                : null;
            line.labelsAcross = design.ptv_label_across;
            line.labelsDown = design.ptv_label_down;
            line.paperCode = design.ptv_paper_code;
            built.facts.versionId = design.ptv_id;
        }
        if (verdict) {
            line.problem = verdict.toProblem();
            built.refusal = verdict;
        }
    }
    async today() {
        const [row] = await this.prisma.$queryRaw `
      SELECT (now() AT TIME ZONE 'Asia/Kolkata')::date::text AS d`;
        return row.d;
    }
    async costLetters(companyId, branchId) {
        const [row] = await this.prisma.$queryRaw `
      SELECT out_effective_value AS value
        FROM public.fn_app_settings_effective(${companyId}::uuid, ${branchId}::uuid, NULL::uuid, NULL::uuid)
       WHERE out_asd_key = ${sticker_rules_1.LABEL_COST_CODE_SETTING}`;
        const letters = row?.value?.trim().toUpperCase() ?? '';
        return letters || null;
    }
    async lookupCodes(companyId, codes) {
        const hits = new Map();
        if (codes.length === 0) {
            return hits;
        }
        const rows = await this.prisma.$queryRaw `
      WITH q AS (SELECT DISTINCT unnest(${[...codes]}::text[]) AS code)
      SELECT q.code, e.ean_item_id AS item_id, e.ean_uc_unit_id AS unit_id, NULL::uuid AS lot_id, 1 AS rank
        FROM q
        JOIN inventory.item_ean_codes e ON e.ean_code = q.code AND e.ean_is_deleted = false AND e.ean_is_active = true
        JOIN inventory.item_master i ON i.item_id = e.ean_item_id AND i.item_is_deleted = false
                                    AND (i.item_company_id IS NULL OR i.item_company_id = ${companyId}::uuid)
      UNION ALL
      SELECT q.code, i.item_id, NULL::uuid, NULL::uuid, 2
        FROM q
        JOIN inventory.item_master i ON btrim(i.item_default_barcode) = q.code AND i.item_is_deleted = false
                                    AND (i.item_company_id IS NULL OR i.item_company_id = ${companyId}::uuid)
      UNION ALL
      SELECT q.code, i.item_id, NULL::uuid, NULL::uuid, 3
        FROM q
        JOIN inventory.item_master i ON upper(btrim(i.item_code)) = upper(q.code) AND i.item_is_deleted = false
                                    AND (i.item_company_id IS NULL OR i.item_company_id = ${companyId}::uuid)
      UNION ALL
      SELECT q.code, l.slt_item_id, NULL::uuid, l.slt_id, 4
        FROM q
        JOIN stock.stock_lot l ON l.slt_batch_no = q.code AND l.slt_is_deleted = false
                              AND (l.slt_company_id IS NULL OR l.slt_company_id = ${companyId}::uuid)
       ORDER BY 1, 5`;
        for (const row of rows) {
            if (!hits.has(row.code)) {
                hits.set(row.code, { itemId: row.item_id, unitId: row.unit_id, lotId: row.lot_id });
            }
        }
        return hits;
    }
    async loadItems(companyId, itemIds) {
        if (itemIds.length === 0) {
            return new Map();
        }
        const rows = await this.prisma.$queryRaw `
      SELECT i.item_id, i.item_name_en, NULLIF(btrim(i.item_name_ta), '') AS item_name_ta,
             NULLIF(btrim(i.item_code), '') AS item_code,
             NULLIF(btrim(i.item_default_barcode), '') AS default_barcode,
             i.item_barcode_sticker_id AS sticker_id,
             b.brand_name, g.itg_name AS group_name
        FROM inventory.item_master i
        LEFT JOIN inventory.item_brand_master b ON b.brand_id = i.item_brand_id
        LEFT JOIN inventory.item_group_master g ON g.itg_id = i.item_group_id
       WHERE i.item_id = ANY(${[...itemIds]}::uuid[])
         AND i.item_is_deleted = false
         AND (i.item_company_id IS NULL OR i.item_company_id = ${companyId}::uuid)`;
        return new Map(rows.map((row) => [row.item_id, row]));
    }
    async loadUnits(itemIds) {
        const byItem = new Map();
        if (itemIds.length === 0) {
            return byItem;
        }
        const rows = await this.prisma.$queryRaw `
      SELECT c.iuc_id, c.iuc_item_id, c.iuc_is_default_unit AS is_default, c.iuc_is_base_unit AS is_base,
             COALESCE(NULLIF(c.iuc_to_base_factor, 0), 1) AS factor,
             u.unit_name, COALESCE(u.unit_decimal_count, 0)::int AS decimals
        FROM inventory.item_unit_conversion c
        LEFT JOIN inventory.item_unit_master u ON u.unit_id = c.iuc_unit_id
       WHERE c.iuc_item_id = ANY(${[...itemIds]}::uuid[]) AND c.iuc_is_deleted = false
       ORDER BY c.iuc_item_id, c.iuc_is_default_unit DESC, c.iuc_unit_slno`;
        for (const row of rows) {
            const list = byItem.get(row.iuc_item_id) ?? [];
            list.push({
                ...row,
                factor: dec(row.factor) ?? new client_1.Prisma.Decimal(1),
                decimals: row.decimals ?? 0,
            });
            byItem.set(row.iuc_item_id, list);
        }
        return byItem;
    }
    async loadEans(itemIds) {
        const byUnit = new Map();
        if (itemIds.length === 0) {
            return byUnit;
        }
        const rows = await this.prisma.$queryRaw `
      SELECT e.ean_uc_unit_id AS unit_id, btrim(e.ean_code) AS code
        FROM inventory.item_ean_codes e
       WHERE e.ean_item_id = ANY(${[...itemIds]}::uuid[])
         AND e.ean_is_deleted = false AND e.ean_is_active = true
         AND e.ean_uc_unit_id IS NOT NULL AND btrim(e.ean_code) <> ''
       ORDER BY e.ean_is_default DESC, e.ean_sl_no NULLS LAST, e.ean_created_on`;
        for (const row of rows) {
            const list = byUnit.get(row.unit_id) ?? [];
            list.push(row.code);
            byUnit.set(row.unit_id, list);
        }
        return byUnit;
    }
    static LOT_COLUMNS = client_1.Prisma.sql `
             l.slt_id AS lot_id, l.slt_item_id AS item_id, l.slt_company_id AS company_id,
             NULLIF(btrim(l.slt_batch_no), '') AS batch_no, l.slt_mrp AS mrp, l.slt_sale_price AS sale_price,
             l.slt_mfg_date::text AS mfg_date, l.slt_expiry_date::text AS expiry_date,
             l.slt_first_inward_date::text AS first_inward_date, l.slt_cost_rate AS cost_rate,
             l.slt_supplier_id AS supplier_id,
             (SELECT NULLIF(btrim(sp.sup_short), '') FROM purchase.suppliers sp
               WHERE sp.sup_id = l.slt_supplier_id) AS supplier_code`;
    async loadStockedLots(companyId, branchId, itemIds) {
        const byItem = new Map();
        if (itemIds.length === 0) {
            return byItem;
        }
        const rows = await this.prisma.$queryRaw `
      SELECT ${StickerLinesService_1.LOT_COLUMNS}, s.on_hand
        FROM (SELECT b.sbl_lot_id, SUM(b.sbl_on_hand_qty) AS on_hand
                FROM stock.stock_balance b
               WHERE b.sbl_company_id = ${companyId}::uuid
                 AND b.sbl_branch_id = ${branchId}::uuid
                 AND b.sbl_item_id = ANY(${[...itemIds]}::uuid[])
                 AND b.sbl_bucket = 'SALEABLE'
                 AND b.sbl_is_deleted = false
               GROUP BY b.sbl_lot_id
              HAVING SUM(b.sbl_on_hand_qty) > 0) s
        JOIN stock.stock_lot l ON l.slt_id = s.sbl_lot_id AND l.slt_is_deleted = false
       ORDER BY l.slt_first_inward_date DESC NULLS LAST, l.slt_created_on DESC, l.slt_id DESC`;
        for (const row of rows) {
            const lot = this.toLot(row);
            const list = byItem.get(lot.item_id) ?? [];
            list.push(lot);
            byItem.set(lot.item_id, list);
        }
        return byItem;
    }
    async loadLotsById(companyId, branchId, lotIds) {
        const wanted = [...new Set(lotIds)];
        if (wanted.length === 0) {
            return new Map();
        }
        const rows = await this.prisma.$queryRaw `
      SELECT ${StickerLinesService_1.LOT_COLUMNS},
             COALESCE((SELECT SUM(b.sbl_on_hand_qty) FROM stock.stock_balance b
                        WHERE b.sbl_lot_id = l.slt_id AND b.sbl_branch_id = ${branchId}::uuid
                          AND b.sbl_bucket = 'SALEABLE' AND b.sbl_is_deleted = false), 0) AS on_hand
        FROM stock.stock_lot l
       WHERE l.slt_id = ANY(${wanted}::uuid[]) AND l.slt_is_deleted = false
         AND (l.slt_company_id IS NULL OR l.slt_company_id = ${companyId}::uuid)`;
        return new Map(rows.map((row) => {
            const lot = this.toLot(row);
            return [lot.lot_id, lot];
        }));
    }
    toLot(row) {
        return {
            lot_id: row.lot_id,
            item_id: row.item_id,
            company_id: row.company_id ?? null,
            batch_no: row.batch_no ?? null,
            mrp: dec(row.mrp),
            sale_price: dec(row.sale_price),
            mfg_date: (0, sticker_rules_1.isoDay)(row.mfg_date),
            expiry_date: (0, sticker_rules_1.isoDay)(row.expiry_date),
            first_inward_date: (0, sticker_rules_1.isoDay)(row.first_inward_date),
            cost_rate: dec(row.cost_rate),
            supplier_id: row.supplier_id ?? null,
            supplier_code: row.supplier_code ?? null,
            on_hand: dec(row.on_hand) ?? new client_1.Prisma.Decimal(0),
        };
    }
    async loadStockTotals(companyId, branchId, itemIds) {
        if (itemIds.length === 0) {
            return new Map();
        }
        const rows = await this.prisma.$queryRaw `
      SELECT b.sbl_item_id AS item_id, SUM(b.sbl_on_hand_qty) AS on_hand
        FROM stock.stock_balance b
       WHERE b.sbl_company_id = ${companyId}::uuid
         AND b.sbl_branch_id = ${branchId}::uuid
         AND b.sbl_item_id = ANY(${[...itemIds]}::uuid[])
         AND b.sbl_bucket = 'SALEABLE'
         AND b.sbl_is_deleted = false
       GROUP BY b.sbl_item_id`;
        return new Map(rows.map((row) => [row.item_id, dec(row.on_hand) ?? new client_1.Prisma.Decimal(0)]));
    }
    async loadBatchDetails(companyId, keys) {
        const unique = [...new Map(keys.map((key) => [`${key.itemId}|${key.batchNo}`, key])).values()];
        if (unique.length === 0) {
            return new Map();
        }
        const rows = await this.prisma.$queryRaw `
      SELECT DISTINCT ON (d.sbd_item_id, d.sbd_batch_no)
             d.sbd_item_id AS item_id, d.sbd_batch_no AS batch_no,
             sz.isz_name AS size, cl.icl_name AS colour, NULLIF(btrim(d.sbd_model), '') AS model
        FROM unnest(${unique.map((key) => key.itemId)}::uuid[], ${unique.map((key) => key.batchNo)}::text[])
             AS q(item_id, batch_no)
        JOIN stock.stock_batch_detail d
          ON d.sbd_item_id = q.item_id AND d.sbd_batch_no = q.batch_no
         AND d.sbd_company_id = ${companyId}::uuid AND d.sbd_is_deleted = false
        LEFT JOIN inventory.item_size_master sz ON sz.isz_id = d.sbd_size_id
        LEFT JOIN inventory.item_colour_master cl ON cl.icl_id = d.sbd_colour_id
       ORDER BY d.sbd_item_id, d.sbd_batch_no, d.sbd_created_on DESC`;
        return new Map(rows.map((row) => [
            `${row.item_id}|${row.batch_no}`,
            { size: row.size, colour: row.colour, model: row.model },
        ]));
    }
    async loadPriceLevelNames() {
        const rows = await this.prisma.$queryRaw `
      SELECT price_lvl_id::int AS id, NULLIF(btrim(price_lvl_short), '') AS short
        FROM fixed.price_levels WHERE price_lvl_id BETWEEN 1 AND 4`;
        return new Map(rows.filter((row) => row.short).map((row) => [row.id, row.short]));
    }
    async loadLastPrinted(companyId, branchId, itemIds) {
        if (itemIds.length === 0) {
            return new Map();
        }
        const rows = await this.prisma.$queryRaw `
      SELECT DISTINCT ON (l.lbjl_item_id, l.lbjl_unit_id)
             l.lbjl_item_id AS item_id, l.lbjl_unit_id AS unit_id, j.lbj_printed_on AS printed_on,
             l.lbjl_labels AS labels
        FROM inventory.label_job_line l
        JOIN inventory.label_job j ON j.lbj_id = l.lbjl_job_id AND j.lbj_acc_year = l.lbjl_acc_year
       WHERE l.lbjl_item_id = ANY(${[...itemIds]}::uuid[])
         AND j.lbj_company_id = ${companyId}::uuid
         AND j.lbj_branch_id = ${branchId}::uuid
         AND j.lbj_status <> 'FAILED'
       ORDER BY l.lbjl_item_id, l.lbjl_unit_id, j.lbj_printed_on DESC`;
        return new Map(rows.map((row) => [
            `${row.item_id}|${row.unit_id}`,
            { printedOn: row.printed_on, labels: row.labels },
        ]));
    }
};
exports.StickerLinesService = StickerLinesService;
exports.StickerLinesService = StickerLinesService = StickerLinesService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService,
        request_context_service_1.RequestContextService,
        print_template_assignment_service_1.PrintTemplateAssignmentService])
], StickerLinesService);
//# sourceMappingURL=sticker-lines.service.js.map