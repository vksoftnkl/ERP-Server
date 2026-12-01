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
var PrintRenderService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.PrintRenderService = exports.WHATSAPP_ASSIGNMENT_LADDER = void 0;
const common_1 = require("@nestjs/common");
const client_1 = require("@prisma/client");
const prisma_service_1 = require("../../../database/prisma/prisma.service");
const module_service_utils_1 = require("../../../common/utils/module-service.utils");
const print_template_assignment_service_1 = require("../print-template-assignment/print-template-assignment.service");
const dataset_runner_service_1 = require("./data/dataset-runner.service");
const render_params_1 = require("./data/render-params");
const definition_from_version_1 = require("./definition/definition-from-version");
const sticker_label_provider_1 = require("./data/providers/sticker-label.provider");
const bar_snap_1 = require("./engine/label/bar-snap");
const label_sheet_1 = require("./engine/label/label-sheet");
const layout_engine_1 = require("./engine/layout/layout.engine");
const escp_renderer_1 = require("./engine/renderers/grid/escp.renderer");
const escpos_renderer_1 = require("./engine/renderers/grid/escpos.renderer");
const pdfkit_renderer_1 = require("./engine/renderers/pdfkit.renderer");
const print_log_service_1 = require("./print-log.service");
const print_render_constants_1 = require("./print-render.constants");
const print_render_error_codes_1 = require("./types/print-render-error-codes");
exports.WHATSAPP_ASSIGNMENT_LADDER = ['WHATSAPP', 'PDF', 'PRINT'];
function isNotFound(error) {
    return error instanceof common_1.NotFoundException;
}
let PrintRenderService = PrintRenderService_1 = class PrintRenderService {
    prisma;
    datasetRunner;
    assignments;
    printLog;
    layout;
    logger = new common_1.Logger(PrintRenderService_1.name);
    renderers;
    pdfRenderer;
    constructor(prisma, datasetRunner, assignments, printLog, layout, pdf, escpos, escp) {
        this.prisma = prisma;
        this.datasetRunner = datasetRunner;
        this.assignments = assignments;
        this.printLog = printLog;
        this.layout = layout;
        this.renderers = { PDF: pdf, ESCPOS: escpos, ESCP_DOTMATRIX: escp };
        this.pdfRenderer = pdf;
    }
    async preview(request) {
        const bundle = await this.loadVersion(request.versionId, request.context.companyId);
        if ((0, definition_from_version_1.labelSheetOf)(bundle.version)) {
            return this.renderLabelBundle(bundle, {
                versionId: request.versionId,
                context: request.context,
                rows: [],
                ...(request.body ? { body: request.body } : {}),
            });
        }
        const context = await this.withCurrentAccYear(request.context);
        const definition = request.body
            ? this.buildFromUnsavedBody(bundle, request.body)
            : this.build(bundle);
        return this.renderDefinition({
            bundle,
            definition: definition.definition,
            layoutMode: definition.layoutMode,
            context,
            params: request.params,
            requestedMode: request.outputMode,
            copies: request.copies ?? 1,
            copyLabels: request.copyLabels ?? [],
            docType: 'PREVIEW',
            ...(request.docIds && request.docIds.length > 0 ? { docIds: request.docIds } : {}),
        });
    }
    async renderLabels(request) {
        const bundle = await this.loadVersion(request.versionId, request.context.companyId);
        return this.renderLabelBundle(bundle, request);
    }
    async renderLabelBundle(bundle, request) {
        const stored = (0, definition_from_version_1.labelSheetOf)(bundle.version);
        if (!stored) {
            (0, module_service_utils_1.throwSettingsBadRequest)('This design has no label sheet', [
                {
                    field: 'versionId',
                    code: print_render_error_codes_1.PrintRenderErrorCode.LABEL_SHEET_MISSING,
                    message: `Revision ${bundle.version.ptvRevNo} of ${bundle.template.ptlCode} has no label sheet ` +
                        '(label size, across, down, dpi), so it cannot be printed as labels.',
                },
            ]);
        }
        const context = await this.withCurrentAccYear(request.context);
        const dpi = (0, bar_snap_1.isUsableDpi)(request.printDpi) ? Math.round(request.printDpi) : stored.dpi;
        const sheet = request.singleLabel
            ? {
                ...stored,
                across: 1,
                down: 1,
                gapXMm: 0,
                gapYMm: 0,
                rotate: 0,
                paperCode: 'LABEL',
                marginLeftMm: 0,
                marginRightMm: 0,
                marginTopMm: 0,
                marginBottomMm: 0,
            }
            : stored;
        const zero = new client_1.Prisma.Decimal(0);
        const onLabel = {
            ...bundle,
            version: {
                ...bundle.version,
                ptvPaperCode: 'LABEL',
                ptvOrientation: 'PORTRAIT',
                ptvWidthMm: new client_1.Prisma.Decimal(stored.labelWidthMm),
                ptvHeightMm: new client_1.Prisma.Decimal(stored.labelHeightMm),
                ptvMarginTopMm: zero,
                ptvMarginBottomMm: zero,
                ptvMarginLeftMm: zero,
                ptvMarginRightMm: zero,
                ...(request.bands ? { ptvBody: JSON.stringify({ bands: request.bands }) } : {}),
            },
        };
        const built = request.body && !request.bands
            ? this.buildFromUnsavedBody(onLabel, request.body)
            : this.build(onLabel);
        if (built.layoutMode !== 'GRAPHIC') {
            (0, module_service_utils_1.throwSettingsBadRequest)('A label design must be a page design', [
                {
                    field: 'ptvEngine',
                    code: print_render_error_codes_1.PrintRenderErrorCode.LABEL_NOT_PAGE_DESIGN,
                    message: 'Label designs use the JSON_BANDS engine; this revision lays out in character cells.',
                },
            ]);
        }
        const definition = built.definition;
        const labelDataset = bundle.datasets.find((dataset) => dataset.ptdSourceKind === 'PROVIDER' &&
            (dataset.ptdProviderCode ?? '').toLowerCase() === sticker_label_provider_1.STICKER_LABEL_PROVIDER_CODE);
        const labelName = labelDataset?.ptdName ?? sticker_label_provider_1.STICKER_LABEL_DATASET_NAME;
        const others = bundle.datasets.filter((dataset) => dataset !== labelDataset);
        const params = this.resolveParams(bundle.version, {});
        const pass = others.length > 0
            ? await this.runDatasets({ ...bundle, datasets: others }, { ...context, docId: null }, params)
            : { data: {}, resolved: [], warnings: [] };
        const rows = request.rows.length > 0 ? request.rows : (0, sticker_label_provider_1.stickerSampleRows)().map((row) => ({ row, labels: 2 }));
        const perCopy = (request.bands ? JSON.stringify(request.bands) : onLabel.version.ptvBody).includes('copy_no');
        const started = Date.now();
        const warnings = [...pass.warnings];
        const seen = new Set();
        const note = (kind, message) => {
            if (!seen.has(message)) {
                seen.add(message);
                warnings.push({ kind, message });
            }
        };
        const layouts = rows.map((entry) => {
            const copies = perCopy ? Math.max(1, Math.trunc(entry.labels)) : 1;
            return Array.from({ length: copies }, (_unused, copyIndex) => {
                const row = {
                    ...entry.row,
                    copy_no: copyIndex + 1,
                    copy_count: entry.labels,
                };
                const tree = this.layout.render({
                    definition,
                    datasets: { ...pass.data, [labelName]: row, [sticker_label_provider_1.STICKER_LABEL_DATASET_NAME]: row },
                    ctx: {
                        ...params,
                        companyId: context.companyId,
                        branchId: context.branchId,
                        accYear: context.accYear,
                        docId: null,
                        docType: 'LABEL_JOB',
                        userId: context.userId,
                        deviceId: context.deviceId,
                        lang: bundle.version.ptvLang,
                        copyNo: copyIndex + 1,
                        copyLabel: '',
                        copies: entry.labels,
                        params,
                    },
                    sys: {
                        now: new Date().toISOString(),
                        template: bundle.template.ptlName,
                        templateCode: bundle.template.ptlCode,
                        revNo: bundle.version.ptvRevNo,
                    },
                });
                for (const warning of tree.warnings) {
                    note(warning.kind, warning.message);
                }
                if (tree.pageCount > 1) {
                    note('overflow', `The label for "${typeof entry.row.item_name === 'string' ? entry.row.item_name : ''}" needs ` +
                        "more than one label's height; " +
                        'only the first part is printed.');
                }
                return tree.pages[0] ?? { index: 0, primitives: [] };
            });
        });
        const layoutMs = Date.now() - started;
        const run = (0, label_sheet_1.impose)(sheet, rows.map((entry) => entry.labels), { startAt: request.startAt ?? 1, dpi });
        const pages = run.pages.map((page) => page.map((placed) => ({
            ...(0, label_sheet_1.cellTransform)(sheet, placed, dpi),
            label: layouts[placed.rowIndex][perCopy ? placed.copyIndex : 0],
        })));
        const renderStarted = Date.now();
        const label = `${bundle.template.ptlCode} rev ${bundle.version.ptvRevNo} (${run.labelCount} labels)`;
        const rendered = await this.withTimeout(this.pdfRenderer.renderLabelSheet({
            pageWidthPt: run.page.widthPt,
            pageHeightPt: run.page.heightPt,
            dpi,
            labelWidthMm: stored.labelWidthMm,
            labelHeightMm: stored.labelHeightMm,
            pages,
            warnings: [],
        }, { creationDate: new Date() }), print_render_constants_1.RENDER_TIMEOUT_MS * Math.max(1, Math.ceil(run.pages.length / 200)), label);
        for (const message of rendered.warnings) {
            note('renderer', message);
        }
        if (warnings.length > 0) {
            this.logger.warn(`Label render of ${label} produced ${warnings.length} warning(s): ${warnings
                .slice(0, 5)
                .map((warning) => warning.message)
                .join(' | ')}`);
        }
        this.logger.log(`Rendered labels ${label} · ${run.pages.length}p · ${dpi} dpi · layout ${layoutMs}ms · ` +
            `render ${rendered.durationMs}ms · ${(rendered.bytes.length / 1024).toFixed(0)}KB`);
        return {
            bytes: rendered.bytes,
            contentType: rendered.contentType,
            extension: rendered.extension,
            outputMode: 'PDF',
            pageCount: run.pages.length,
            pagesPerCopy: [run.pages.length],
            copies: 1,
            copyLabels: [''],
            templateId: bundle.template.ptlId,
            templateName: bundle.template.ptlName,
            versionId: bundle.version.ptvId,
            revNo: bundle.version.ptvRevNo,
            status: bundle.version.ptvStatus,
            engine: bundle.version.ptvEngine,
            paperCode: sheet.paperCode,
            layoutMs,
            renderMs: Date.now() - renderStarted,
            detailRows: rows.length,
            datasets: pass.resolved,
            warnings,
            labelCount: run.labelCount,
            printDpi: dpi,
            startAt: run.startAt,
            sheet,
        };
    }
    async print(request) {
        const context = await this.withCurrentAccYear(request.context);
        const purpose = await this.loadPurpose(request.purposeId, context.companyId);
        if (request.isReprint && !purpose.ppoAllowReprint) {
            (0, module_service_utils_1.throwSettingsBadRequest)('This purpose does not allow reprints', [
                {
                    field: 'isReprint',
                    code: print_render_error_codes_1.PrintRenderErrorCode.REPRINT_NOT_ALLOWED,
                    message: 'ppoAllowReprint is false for this purpose, so it may be printed once. Change the ' +
                        'purpose if that is wrong; there is no override on the render.',
                },
            ]);
        }
        const resolution = await this.assignments.resolve({
            purposeId: request.purposeId,
            companyId: context.companyId,
            branchId: context.branchId ?? undefined,
            deviceId: context.deviceId ?? undefined,
            ...(request.assignmentOutputMode ? { outputMode: request.assignmentOutputMode } : {}),
        });
        if (!resolution.publishedRevId) {
            (0, module_service_utils_1.throwSettingsNotFound)('The assigned template has no published revision', 'purposeId', `Template ${resolution.ptaTemplateName ?? resolution.ptaTemplateId} is assigned at the ` +
                `${resolution.scope} scope but its publish pointer is empty — either nothing has been ` +
                'published yet, or the live revision was retired, which releases the pointer and is ' +
                'what withdrawing a design means.', print_render_error_codes_1.PrintRenderErrorCode.NOT_PUBLISHED);
        }
        const bundle = await this.loadVersion(resolution.publishedRevId, context.companyId);
        const built = this.build(bundle);
        const copies = Math.min(request.copies ?? resolution.copies ?? 1, print_render_constants_1.MAX_COPIES);
        const outcome = await this.renderDefinition({
            bundle,
            definition: built.definition,
            layoutMode: built.layoutMode,
            context: request.context,
            params: request.params,
            requestedMode: request.outputMode ?? this.rendererForAssignment(resolution.ptaOutputMode),
            copies,
            copyLabels: resolution.copyLabels,
            docType: request.srcDocType ?? purpose.ppoDocType,
        });
        const accYear = await this.printLog.currentAccYear(context.companyId, context.accYear);
        const entries = outcome.copyLabels.map((label, index) => ({
            accYear,
            companyId: context.companyId,
            branchId: context.branchId,
            deviceId: context.deviceId,
            srcModule: request.srcModule ?? purpose.ppoSrcModule,
            srcDocType: request.srcDocType ?? purpose.ppoDocType,
            srcDocId: context.docId,
            srcAccYear: context.accYear,
            purposeId: request.purposeId,
            templateId: bundle.template.ptlId,
            versionId: bundle.version.ptvId,
            printerId: resolution.ptaPrinterId,
            outputMode: request.isReprint ? 'REPRINT' : 'PRINT',
            copyNo: index + 1,
            copyLabel: label || null,
            lang: bundle.version.ptvLang,
            params: Object.keys(request.params).length > 0 ? request.params : null,
            status: 'SUCCESS',
            error: null,
            pageCount: outcome.pagesPerCopy[index] ?? null,
            byteCount: outcome.bytes.length,
            durationMs: outcome.layoutMs + outcome.renderMs,
            printedBy: context.userId,
        }));
        const printLogIds = await this.printLog.record(entries);
        return {
            ...outcome,
            printLogIds,
            assignment: {
                ptaId: resolution.ptaId,
                scope: resolution.scope,
                printerName: resolution.ptaPrinterName,
                printerSource: resolution.printerSource,
                outputMode: resolution.ptaOutputMode,
            },
        };
    }
    async renderForWhatsApp(request) {
        try {
            const context = await this.withCurrentAccYear(request.context);
            const purpose = await this.prisma.printPurpose.findFirst({
                where: {
                    ppoCode: request.purposeCode,
                    ppoIsDeleted: false,
                    ppoIsActive: true,
                    OR: [{ ppoCompanyId: null }, { ppoCompanyId: context.companyId }],
                },
                orderBy: [{ ppoCompanyId: { sort: 'asc', nulls: 'last' } }],
                select: { ppoId: true, ppoDocType: true },
            });
            if (!purpose) {
                return { ok: false, reason: 'NO_DESIGN', message: `No print purpose ${request.purposeCode}` };
            }
            let resolution = null;
            for (const outputMode of exports.WHATSAPP_ASSIGNMENT_LADDER) {
                try {
                    resolution = await this.assignments.resolve({
                        purposeId: purpose.ppoId,
                        companyId: context.companyId,
                        branchId: context.branchId ?? undefined,
                        deviceId: context.deviceId ?? undefined,
                        outputMode,
                    });
                    break;
                }
                catch (error) {
                    if (!isNotFound(error))
                        throw error;
                }
            }
            if (!resolution || !resolution.publishedRevId) {
                return {
                    ok: false,
                    reason: 'NO_DESIGN',
                    message: resolution
                        ? `${resolution.ptaTemplateCode ?? resolution.ptaTemplateId} has no published revision`
                        : `No ${exports.WHATSAPP_ASSIGNMENT_LADDER.join(' / ')} assignment resolves for ${request.purposeCode}`,
                };
            }
            const bundle = await this.loadVersion(resolution.publishedRevId, context.companyId);
            const built = this.build(bundle);
            if (built.layoutMode !== 'GRAPHIC') {
                return {
                    ok: false,
                    reason: 'NO_DESIGN',
                    message: `${bundle.template.ptlCode} is a ${built.layoutMode} (roll) design and cannot make a PDF`,
                };
            }
            const declared = new Set((Array.isArray(bundle.version.ptvParams) ? bundle.version.ptvParams : [])
                .map((p) => (typeof p?.name === 'string' ? p.name : ''))
                .filter(Boolean));
            const params = Object.fromEntries(Object.entries(request.params).filter(([name]) => declared.has(name)));
            const outcome = await this.renderDefinition({
                bundle,
                definition: built.definition,
                layoutMode: built.layoutMode,
                context,
                params,
                requestedMode: 'PDF',
                copies: 1,
                copyLabels: resolution.copyLabels.slice(0, 1),
                docType: purpose.ppoDocType,
            });
            return {
                ok: true,
                bytes: outcome.bytes,
                versionId: outcome.versionId,
                templateCode: bundle.template.ptlCode,
                assignmentMode: resolution.ptaOutputMode,
            };
        }
        catch (error) {
            const message = error instanceof common_1.HttpException
                ? JSON.stringify(error.getResponse()).slice(0, 280)
                : error instanceof Error
                    ? error.message
                    : String(error);
            this.logger.warn(`WhatsApp render of ${request.purposeCode} failed: ${message}`);
            return { ok: false, reason: 'FAILED', message };
        }
    }
    async recordPrint(request) {
        const context = await this.withCurrentAccYear(request.context);
        const bundle = await this.loadVersion(request.versionId, context.companyId);
        const purposeId = bundle.template.ptlPurposeId;
        const purpose = await this.loadPurpose(purposeId, context.companyId);
        const accYear = await this.printLog.currentAccYear(context.companyId, context.accYear);
        const docs = request.docIds && request.docIds.length > 0 ? request.docIds : [context.docId];
        return this.printLog.record(docs.map((docId) => ({
            accYear,
            companyId: context.companyId,
            branchId: context.branchId,
            deviceId: context.deviceId,
            srcModule: purpose.ppoSrcModule,
            srcDocType: purpose.ppoDocType,
            srcDocId: docId,
            srcAccYear: context.accYear,
            purposeId,
            templateId: bundle.template.ptlId,
            versionId: bundle.version.ptvId,
            printerId: null,
            outputMode: request.outputMode,
            copyNo: 1,
            copyLabel: null,
            lang: bundle.version.ptvLang,
            params: null,
            status: 'SUCCESS',
            error: null,
            pageCount: docs.length === 1 ? (request.pageCount ?? null) : null,
            byteCount: request.byteCount ?? null,
            durationMs: null,
            printedBy: context.userId,
        })));
    }
    async withCurrentAccYear(context) {
        const named = context.accYear?.trim();
        if (named && print_render_constants_1.ACC_YEAR_PATTERN.test(named)) {
            return { ...context, accYear: named };
        }
        return {
            ...context,
            accYear: await this.printLog.currentAccYear(context.companyId, null),
        };
    }
    async renderDefinition(input) {
        const { bundle, definition, layoutMode, context } = input;
        const outputMode = this.chooseRenderer(layoutMode, input.requestedMode);
        const renderer = this.renderers[outputMode];
        if (!renderer) {
            const message = `No renderer registered for ${outputMode}`;
            throw new common_1.InternalServerErrorException((0, module_service_utils_1.buildSettingsErrorResponse)(message, [
                { field: 'outputMode', code: print_render_error_codes_1.PrintRenderErrorCode.NO_RENDERER, message },
            ]));
        }
        const params = this.resolveParams(bundle.version, input.params);
        const docs = input.docIds && input.docIds.length > 0 ? input.docIds : [context.docId];
        const copies = Math.max(1, Math.min(input.copies, print_render_constants_1.MAX_COPIES));
        const labels = this.labelsFor(copies, input.copyLabels);
        const started = Date.now();
        const trees = [];
        let resolved = [];
        const warnings = [];
        for (const docId of docs) {
            const pass = await this.runDatasets(bundle, { ...context, docId }, params);
            resolved = pass.resolved;
            warnings.push(...pass.warnings);
            for (const [index, label] of labels.entries()) {
                trees.push(this.layout.render({
                    definition,
                    datasets: pass.data,
                    ctx: {
                        ...params,
                        companyId: context.companyId,
                        branchId: context.branchId,
                        accYear: context.accYear,
                        docId,
                        docType: input.docType,
                        userId: context.userId,
                        deviceId: context.deviceId,
                        lang: bundle.version.ptvLang,
                        copyNo: index + 1,
                        copyLabel: label,
                        copies,
                        params,
                    },
                    sys: {
                        now: new Date().toISOString(),
                        template: bundle.template.ptlName,
                        templateCode: bundle.template.ptlCode,
                        revNo: bundle.version.ptvRevNo,
                    },
                }));
            }
        }
        const layoutMs = Date.now() - started;
        const merged = this.mergeTrees(trees);
        const renderStarted = Date.now();
        const rendered = await this.withTimeout(renderer.render(merged, {
            creationDate: new Date(),
            timeoutMs: print_render_constants_1.RENDER_COPY_TIMEOUT_MS * trees.length,
        }), print_render_constants_1.RENDER_TIMEOUT_MS * docs.length, `${bundle.template.ptlCode} rev ${bundle.version.ptvRevNo}` +
            (docs.length > 1 ? ` (${docs.length} documents)` : ''));
        const allWarnings = [
            ...warnings,
            ...merged.warnings.map((warning) => ({ kind: warning.kind, message: warning.message })),
            ...rendered.warnings.map((message) => ({ kind: 'renderer', message })),
        ];
        if (allWarnings.length > 0) {
            this.logger.warn(`Render of ${bundle.template.ptlCode} rev ${bundle.version.ptvRevNo} produced ` +
                `${allWarnings.length} warning(s): ${allWarnings
                    .slice(0, 5)
                    .map((warning) => warning.message)
                    .join(' | ')}`);
        }
        this.logger.log(`Rendered ${bundle.template.ptlCode} rev ${bundle.version.ptvRevNo} · ${outputMode} · ` +
            (docs.length > 1 ? `${docs.length} docs · ` : '') +
            `${copies} cop${copies === 1 ? 'y' : 'ies'} · ${merged.pageCount}p · ` +
            `layout ${layoutMs}ms · render ${rendered.durationMs}ms · ` +
            `${(rendered.bytes.length / 1024).toFixed(0)}KB`);
        return {
            bytes: rendered.bytes,
            contentType: rendered.contentType,
            extension: rendered.extension,
            outputMode,
            pageCount: merged.pageCount,
            pagesPerCopy: trees.map((tree) => tree.pageCount),
            copies,
            copyLabels: labels,
            templateId: bundle.template.ptlId,
            templateName: bundle.template.ptlName,
            versionId: bundle.version.ptvId,
            revNo: bundle.version.ptvRevNo,
            status: bundle.version.ptvStatus,
            engine: bundle.version.ptvEngine,
            paperCode: definition.paper.code,
            layoutMs,
            renderMs: Date.now() - renderStarted,
            detailRows: merged.stats.detailRows,
            datasets: resolved,
            warnings: allWarnings,
        };
    }
    async loadPurpose(purposeId, companyId) {
        const purpose = await this.prisma.printPurpose.findFirst({
            where: {
                ppoId: purposeId,
                ppoIsDeleted: false,
                ppoIsActive: true,
                OR: [{ ppoCompanyId: null }, { ppoCompanyId: companyId }],
            },
            select: { ppoSrcModule: true, ppoDocType: true, ppoAllowReprint: true },
        });
        if (!purpose) {
            (0, module_service_utils_1.throwSettingsNotFound)('Print purpose not found', 'purposeId', `No active print purpose has id ${purposeId} for this company. A purpose is what makes ` +
                'a thing printable at all — 3.0 kept this list in C++ as a magic integer, and it is a ' +
                'table now.', print_render_error_codes_1.PrintRenderErrorCode.PURPOSE_NOT_FOUND);
        }
        return purpose;
    }
    async loadVersion(versionId, companyId) {
        const version = await this.prisma.printTemplateVersion.findFirst({
            where: { ptvId: versionId, ptvIsDeleted: false },
            include: {
                template: true,
                datasets: {
                    where: { ptdIsDeleted: false },
                    orderBy: [{ ptdDatasetNo: 'asc' }],
                },
            },
        });
        if (!version) {
            (0, module_service_utils_1.throwSettingsNotFound)('Revision not found', 'versionId', `No undeleted print_template_version has id ${versionId}`, print_render_error_codes_1.PrintRenderErrorCode.VERSION_NOT_FOUND);
        }
        const owner = version.template.ptlCompanyId;
        if (owner !== null && owner !== companyId) {
            (0, module_service_utils_1.throwSettingsNotFound)('Revision not found', 'versionId', `Revision ${versionId} belongs to another company`, print_render_error_codes_1.PrintRenderErrorCode.VERSION_NOT_FOUND);
        }
        return { template: version.template, version, datasets: version.datasets };
    }
    build(bundle) {
        try {
            const built = (0, definition_from_version_1.buildDefinition)(bundle.version, bundle.datasets);
            return { definition: built.definition, layoutMode: built.layoutMode };
        }
        catch (error) {
            this.asBadRequest(error);
        }
    }
    buildFromUnsavedBody(bundle, body) {
        if (bundle.version.ptvStatus !== 'DRAFT') {
            (0, module_service_utils_1.throwSettingsBadRequest)('A live revision can only be previewed as it stands', [
                {
                    field: 'body',
                    code: print_render_error_codes_1.PrintRenderErrorCode.REVISION_FROZEN,
                    message: `Revision ${bundle.version.ptvRevNo} is ${bundle.version.ptvStatus}, so it is frozen ` +
                        'and previewing a different body against it would show a design nothing will print. ' +
                        'Save the change as a new revision (send a version row with no ptvId) and preview that.',
                },
            ]);
        }
        try {
            const built = (0, definition_from_version_1.buildDefinitionFromBody)(bundle.version, bundle.datasets, body);
            return { definition: built.definition, layoutMode: built.layoutMode };
        }
        catch (error) {
            this.asBadRequest(error);
        }
    }
    resolveParams(version, supplied) {
        try {
            return (0, render_params_1.resolveRenderParams)(version.ptvParams, supplied);
        }
        catch (error) {
            this.asBadRequest(error);
        }
    }
    async runDatasets(bundle, context, params) {
        try {
            const result = await this.datasetRunner.run({
                datasets: bundle.datasets,
                context,
                params,
                lang: bundle.version.ptvLang,
            });
            return { data: result.data, resolved: result.resolved, warnings: [...result.warnings] };
        }
        catch (error) {
            this.asBadRequest(error);
        }
    }
    rendererForAssignment(assignmentMode) {
        const mapped = print_render_constants_1.RENDERER_FOR_OUTPUT_MODE[assignmentMode];
        return mapped === undefined || mapped === 'BY_LAYOUT' ? undefined : mapped;
    }
    chooseRenderer(layoutMode, requested) {
        const mode = requested ?? print_render_constants_1.RENDERER_FOR_LAYOUT_MODE[layoutMode];
        if (!print_render_constants_1.IMPLEMENTED_RENDERERS.includes(mode)) {
            (0, module_service_utils_1.throwSettingsBadRequest)(`There is no ${mode} renderer`, [
                {
                    field: 'outputMode',
                    code: print_render_error_codes_1.PrintRenderErrorCode.NO_RENDERER,
                    message: `Available renderers: ${print_render_constants_1.IMPLEMENTED_RENDERERS.join(', ')}.`,
                },
            ]);
        }
        if (print_render_constants_1.LAYOUT_MODE_FOR_RENDERER[mode] !== layoutMode) {
            (0, module_service_utils_1.throwSettingsBadRequest)(`A ${layoutMode} design cannot be rendered as ${mode}`, [
                {
                    field: 'outputMode',
                    code: print_render_error_codes_1.PrintRenderErrorCode.MODE_MISMATCH,
                    message: layoutMode === 'GRID'
                        ? `This revision's engine lays out in CHARACTER CELLS, and ${mode} draws in ` +
                            'millimetres. Render it as ESCPOS or ESCP_DOTMATRIX, or design it with a page ' +
                            'engine (JSON_BANDS) if it is meant for a sheet.'
                        : `This revision's engine lays out in MILLIMETRES, and ${mode} draws on a ` +
                            'character grid. Render it as PDF, or design it with ESCPOS_TEXT if it is meant ' +
                            'for a roll.',
                },
            ]);
        }
        return mode;
    }
    labelsFor(copies, labels) {
        const usable = labels.filter((label) => label && label.toUpperCase() !== 'NA');
        return Array.from({ length: copies }, (_unused, index) => usable[index] ?? '');
    }
    mergeTrees(trees) {
        if (trees.length === 1)
            return trees[0];
        const pages = trees.flatMap((tree) => tree.pages);
        return {
            ...trees[0],
            pageCount: pages.length,
            pages: pages.map((page, index) => ({ ...page, index })),
            warnings: trees.flatMap((tree) => tree.warnings),
            stats: {
                detailRows: trees.reduce((sum, tree) => sum + tree.stats.detailRows, 0),
                bandsEmitted: trees.reduce((sum, tree) => sum + tree.stats.bandsEmitted, 0),
                durationMs: trees.reduce((sum, tree) => sum + tree.stats.durationMs, 0),
            },
        };
    }
    asBadRequest(error) {
        if (error instanceof definition_from_version_1.PrintRenderDefinitionError ||
            error instanceof dataset_runner_service_1.DatasetRunError ||
            error instanceof render_params_1.RenderParamError) {
            (0, module_service_utils_1.throwSettingsBadRequest)(error.message, error.details);
        }
        throw error;
    }
    async withTimeout(work, timeoutMs, label) {
        let timer;
        const expiry = new Promise((_resolve, reject) => {
            timer = setTimeout(() => reject(new common_1.InternalServerErrorException((0, module_service_utils_1.buildSettingsErrorResponse)(`Rendering ${label} exceeded the ${timeoutMs}ms limit and was abandoned.`, [
                {
                    field: 'request',
                    code: print_render_error_codes_1.PrintRenderErrorCode.TIMED_OUT,
                    message: `Rendering ${label} exceeded the ${timeoutMs}ms limit and was abandoned.`,
                },
            ]))), timeoutMs);
        });
        try {
            return await Promise.race([work, expiry]);
        }
        finally {
            if (timer)
                clearTimeout(timer);
        }
    }
};
exports.PrintRenderService = PrintRenderService;
exports.PrintRenderService = PrintRenderService = PrintRenderService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService,
        dataset_runner_service_1.DatasetRunnerService,
        print_template_assignment_service_1.PrintTemplateAssignmentService,
        print_log_service_1.PrintLogService,
        layout_engine_1.LayoutEngine,
        pdfkit_renderer_1.PdfKitRenderer,
        escpos_renderer_1.EscPosRenderer,
        escp_renderer_1.EscPRenderer])
], PrintRenderService);
//# sourceMappingURL=print-render.service.js.map