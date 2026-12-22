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
var PackLabelChecks_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.PackLabelChecks = exports.PACK_MUST_FIELDS = exports.NETQTY_TOO_SMALL = exports.PACK_FIELD_MISSING = exports.PACK_LABEL_PURPOSE_CODE = void 0;
exports.labelBindings = labelBindings;
exports.missingPackFields = missingPackFields;
exports.areaBand = areaBand;
exports.figureText = figureText;
exports.wordedWarning = wordedWarning;
const common_1 = require("@nestjs/common");
const error_wording_1 = require("../../../common/error-wording/error-wording");
const statutory_service_1 = require("../../../common/posting/statutory.service");
const statutory_types_1 = require("../../../common/posting/statutory.types");
const prisma_service_1 = require("../../../database/prisma/prisma.service");
const sticker_label_provider_1 = require("./data/providers/sticker-label.provider");
const text_measure_1 = require("./engine/layout/text-measure");
exports.PACK_LABEL_PURPOSE_CODE = 'PACK_LABEL';
exports.PACK_FIELD_MISSING = 'STICKER_PACK_FIELD_MISSING';
exports.NETQTY_TOO_SMALL = 'STICKER_NETQTY_TOO_SMALL';
exports.PACK_MUST_FIELDS = [
    'net_qty',
    'mrp',
    'use_by',
    'batch',
    'packer_name',
    'packer_address',
    'fssai_no',
];
const PRINTED_BY = {
    use_by: ['use_by', 'use_by_text'],
};
const PRINTS_TEXT = new Set(['TEXT', 'FIELD']);
function labelBindings(definition, datasetNames) {
    const names = [...new Set(datasetNames.filter((name) => /^[A-Za-z_][A-Za-z0-9_]*$/.test(name)))];
    if (names.length === 0) {
        return [];
    }
    const pattern = new RegExp(`\\b(?:${names.join('|')})\\.([A-Za-z_][A-Za-z0-9_]*)`, 'g');
    const out = [];
    for (const band of definition.bands ?? []) {
        for (const raw of band.elements ?? []) {
            const element = raw;
            if (typeof element.kind !== 'string' ||
                !PRINTS_TEXT.has(element.kind) ||
                typeof element.value !== 'string' ||
                !element.value.includes('{{')) {
                continue;
            }
            const fields = new Set([...element.value.matchAll(pattern)].map((match) => match[1]));
            if (fields.size > 0) {
                out.push({ element, fields });
            }
        }
    }
    return out;
}
function missingPackFields(bound) {
    return exports.PACK_MUST_FIELDS.filter((field) => (PRINTED_BY[field] ?? [field]).every((name) => !bound.has(name)));
}
function areaBand(areaCm2, bands) {
    const upto = bands
        .map((band) => ({ band, n: /^UPTO_(\d+(?:\.\d+)?)$/.exec(band)?.[1] }))
        .filter((entry) => entry.n !== undefined)
        .map((entry) => ({ band: entry.band, n: Number(entry.n) }))
        .filter((entry) => areaCm2 <= entry.n)
        .sort((left, right) => left.n - right.n);
    if (upto.length > 0) {
        return upto[0].band;
    }
    const above = bands
        .map((band) => ({ band, n: /^ABOVE_(\d+(?:\.\d+)?)$/.exec(band)?.[1] }))
        .filter((entry) => entry.n !== undefined)
        .map((entry) => ({ band: entry.band, n: Number(entry.n) }))
        .filter((entry) => areaCm2 > entry.n)
        .sort((left, right) => right.n - left.n);
    return above[0]?.band ?? null;
}
function figureText(value) {
    return (Math.round(value * 10) / 10).toFixed(1).replace(/\.0$/, '');
}
function wordedWarning(code, params, fallback) {
    const words = (0, error_wording_1.wordingFor)({ code, params });
    return {
        kind: code,
        message: words ? [words.line, words.todo].filter(Boolean).join(' ') : fallback,
    };
}
const FIELD_LABELS = new Map(sticker_label_provider_1.STICKER_LABEL_FIELDS.map((field) => [field.name, field.label]));
function istToday() {
    return new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
}
let PackLabelChecks = PackLabelChecks_1 = class PackLabelChecks {
    prisma;
    measurer;
    logger = new common_1.Logger(PackLabelChecks_1.name);
    constructor(prisma, measurer) {
        this.prisma = prisma;
        this.measurer = measurer;
    }
    async check(args) {
        if (!args.purposeId) {
            return [];
        }
        const purpose = await this.prisma.printPurpose.findFirst({
            where: { ppoId: args.purposeId },
            select: { ppoCode: true },
        });
        if (purpose?.ppoCode !== exports.PACK_LABEL_PURPOSE_CODE) {
            return [];
        }
        const bindings = labelBindings(args.definition, args.datasetNames);
        const bound = new Set(bindings.flatMap((binding) => [...binding.fields]));
        const warnings = [];
        const missing = missingPackFields(bound);
        if (missing.length > 0) {
            const fields = missing.map((field) => FIELD_LABELS.get(field) ?? field).join(', ');
            warnings.push(wordedWarning(exports.PACK_FIELD_MISSING, { fields }, `This pack label does not print ${fields}: every pack must show them.`));
        }
        const netQty = bindings.filter((binding) => binding.fields.has('net_qty'));
        if (netQty.length > 0 && args.companyId) {
            const height = Math.max(...netQty.map((binding) => this.measurer.capHeightMm({
                family: binding.element.font?.family ?? 'NotoSans',
                sizePt: binding.element.font?.size ?? 9,
                bold: binding.element.font?.bold ?? false,
                italic: binding.element.font?.italic ?? false,
            })));
            const area = (args.labelWidthMm * args.labelHeightMm) / 100;
            const min = await this.minHeight(args.companyId, area);
            if (min !== null && height + 1e-9 < min) {
                const params = { height: figureText(height), area: figureText(area), min: figureText(min) };
                warnings.push(wordedWarning(exports.NETQTY_TOO_SMALL, params, `Net qty prints ${params.height} mm high; a ${params.area} cm² label needs at least ${params.min} mm.`));
            }
        }
        return warnings;
    }
    async minHeight(companyId, areaCm2) {
        const today = istToday();
        const rows = await this.prisma.$queryRaw `
      SELECT DISTINCT s.stl_applies_to AS band
        FROM public.statutory_limits s
       WHERE s.stl_code = ${statutory_types_1.STATUTORY_CODES.LM_NETQTY_MIN_HEIGHT}
         AND s.stl_is_deleted = false
         AND s.stl_is_active = true
         AND (s.stl_company_id IS NULL OR s.stl_company_id = ${companyId}::uuid)
         AND s.stl_effective_from <= ${today}::date
         AND (s.stl_effective_to IS NULL OR s.stl_effective_to >= ${today}::date)`;
        const band = areaBand(areaCm2, rows.map((row) => row.band));
        if (!band) {
            return null;
        }
        const limit = await (0, statutory_service_1.resolveStatutoryLimit)(this.prisma, companyId, statutory_types_1.STATUTORY_CODES.LM_NETQTY_MIN_HEIGHT, today, band);
        if (!limit) {
            this.logger.warn(`No ${statutory_types_1.STATUTORY_CODES.LM_NETQTY_MIN_HEIGHT} row for band ${band} on ${today}`);
        }
        return limit?.value ?? null;
    }
};
exports.PackLabelChecks = PackLabelChecks;
exports.PackLabelChecks = PackLabelChecks = PackLabelChecks_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService,
        text_measure_1.TextMeasurer])
], PackLabelChecks);
//# sourceMappingURL=pack-label-checks.js.map