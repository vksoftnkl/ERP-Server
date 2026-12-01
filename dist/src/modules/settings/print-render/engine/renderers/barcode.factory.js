"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var BarcodeFactory_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.BarcodeFactory = void 0;
exports.resolveAutoSymbology = resolveAutoSymbology;
exports.isValidEan13 = isValidEan13;
const common_1 = require("@nestjs/common");
const bwipjs = require("bwip-js");
const QRCode = require("qrcode");
const BWIPP_NAMES = {
    code128: 'code128',
    ean13: 'ean13',
    ean8: 'ean8',
    upca: 'upca',
    upce: 'upce',
    code39: 'code39',
    code93: 'code93',
    codabar: 'rationalizedCodabar',
    itf14: 'itf14',
    interleaved2of5: 'interleaved2of5',
    gs1_128: 'gs1-128',
    pdf417: 'pdf417',
    datamatrix: 'datamatrix',
    azteccode: 'azteccode',
    auto: 'code128',
};
function resolveAutoSymbology(value) {
    return isValidEan13(value.trim()) ? 'ean13' : 'code128';
}
function isValidEan13(value) {
    if (!/^\d{13}$/.test(value)) {
        return false;
    }
    let sum = 0;
    for (let index = 0; index < 12; index += 1) {
        const digit = value.charCodeAt(index) - 48;
        sum += index % 2 === 0 ? digit : digit * 3;
    }
    return (10 - (sum % 10)) % 10 === value.charCodeAt(12) - 48;
}
const TWO_DIMENSIONAL = new Set([
    'pdf417',
    'datamatrix',
    'azteccode',
]);
const FIXED_LENGTH = {
    ean13: { digits: 13, label: 'EAN-13' },
    ean8: { digits: 8, label: 'EAN-8' },
    upca: { digits: 12, label: 'UPC-A' },
    upce: { digits: 8, label: 'UPC-E' },
    itf14: { digits: 14, label: 'ITF-14' },
};
const MAX_CACHE_ENTRIES = 500;
const RASTER_SCALE = 8;
let BarcodeFactory = BarcodeFactory_1 = class BarcodeFactory {
    logger = new common_1.Logger(BarcodeFactory_1.name);
    cache = new Map();
    rawCache = new Map();
    warnings = new Set();
    drainWarnings() {
        const drained = [...this.warnings];
        this.warnings.clear();
        return drained;
    }
    async barcode(symbology, value, widthMm, heightMm, showText) {
        const trimmed = value.trim();
        if (!trimmed) {
            return null;
        }
        const kind = symbology === 'auto' ? resolveAutoSymbology(trimmed) : symbology;
        const problem = this.validate(kind, trimmed);
        if (problem) {
            this.warnings.add(problem);
            return null;
        }
        const cacheKey = `bc|${kind}|${trimmed}|${widthMm.toFixed(2)}|${heightMm.toFixed(2)}|${showText}`;
        const cached = this.cache.get(cacheKey);
        if (cached) {
            return cached;
        }
        try {
            const twoDimensional = TWO_DIMENSIONAL.has(kind);
            const png = await bwipjs.toBuffer({
                bcid: BWIPP_NAMES[kind],
                text: trimmed,
                ...(twoDimensional
                    ? {}
                    : {
                        height: Math.max(4, heightMm),
                        includetext: showText,
                        textxalign: 'center',
                    }),
                paddingwidth: 0,
                paddingheight: 0,
                scale: 3,
            });
            const generated = {
                png: Buffer.from(png),
                widthPx: 0,
                heightPx: 0,
            };
            this.store(cacheKey, generated);
            return generated;
        }
        catch (error) {
            const message = `Barcode ${kind} '${trimmed}' could not be generated: ${error instanceof Error ? error.message : String(error)}`;
            this.warnings.add(message);
            this.logger.warn(message);
            return null;
        }
    }
    rawBars(symbology, value) {
        const trimmed = value.trim();
        if (!trimmed) {
            return null;
        }
        const resolved = symbology === 'auto' ? resolveAutoSymbology(trimmed) : symbology;
        if (TWO_DIMENSIONAL.has(resolved)) {
            return null;
        }
        const problem = this.validate(resolved, trimmed);
        if (problem) {
            this.warnings.add(problem);
            return null;
        }
        const cacheKey = `raw|${resolved}|${trimmed}`;
        const cached = this.rawCache.get(cacheKey);
        if (cached) {
            return cached;
        }
        try {
            const raw = bwipjs.raw(BWIPP_NAMES[resolved], trimmed, {});
            const first = raw[0];
            if (!first || !Array.isArray(first.sbs) || first.sbs.length === 0) {
                throw new Error('no bar pattern');
            }
            const sbs = first.sbs.map((width) => Math.max(1, Math.round(width)));
            const bars = {
                symbology: resolved,
                sbs,
                modules: sbs.reduce((total, width) => total + width, 0),
            };
            if (this.rawCache.size >= MAX_CACHE_ENTRIES) {
                const oldest = this.rawCache.keys().next().value;
                if (oldest !== undefined) {
                    this.rawCache.delete(oldest);
                }
            }
            this.rawCache.set(cacheKey, bars);
            return bars;
        }
        catch (error) {
            const message = `Barcode ${resolved} '${trimmed}' could not be generated: ${error instanceof Error ? error.message : String(error)}`;
            this.warnings.add(message);
            this.logger.warn(message);
            return null;
        }
    }
    async qrcode(value, sizeMm, errorCorrection) {
        const trimmed = value.trim();
        if (!trimmed) {
            return null;
        }
        const cacheKey = `qr|${trimmed}|${sizeMm.toFixed(2)}|${errorCorrection}`;
        const cached = this.cache.get(cacheKey);
        if (cached) {
            return cached;
        }
        try {
            const pixels = Math.max(64, Math.round(sizeMm * RASTER_SCALE));
            const png = await QRCode.toBuffer(trimmed, {
                type: 'png',
                errorCorrectionLevel: errorCorrection,
                width: pixels,
                margin: 0,
            });
            const generated = { png, widthPx: pixels, heightPx: pixels };
            this.store(cacheKey, generated);
            return generated;
        }
        catch (error) {
            const message = `QR code could not be generated: ${error instanceof Error ? error.message : String(error)}`;
            this.warnings.add(message);
            this.logger.warn(message);
            return null;
        }
    }
    validate(symbology, value) {
        const fixed = FIXED_LENGTH[symbology];
        if (!fixed) {
            return null;
        }
        if (!/^\d+$/.test(value)) {
            return `${fixed.label} requires digits only, got '${value}'`;
        }
        if (value.length !== fixed.digits && value.length !== fixed.digits - 1) {
            return `${fixed.label} requires ${fixed.digits} digits, got ${value.length} ('${value}')`;
        }
        return null;
    }
    store(key, image) {
        if (this.cache.size >= MAX_CACHE_ENTRIES) {
            const oldest = this.cache.keys().next().value;
            if (oldest !== undefined) {
                this.cache.delete(oldest);
            }
        }
        this.cache.set(key, image);
    }
};
exports.BarcodeFactory = BarcodeFactory;
exports.BarcodeFactory = BarcodeFactory = BarcodeFactory_1 = __decorate([
    (0, common_1.Injectable)()
], BarcodeFactory);
//# sourceMappingURL=barcode.factory.js.map