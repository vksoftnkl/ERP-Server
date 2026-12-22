"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.PARTY_NAME_MAX_LENGTH = exports.PARTY_NAME_OFFER_SUPPLIER_VARIANT = exports.PARTY_NAME_OFFER_IS_CUSTOMER = exports.PARTY_NAME_OFFER_SAME_SUPPLIER_MOBILE = exports.PARTY_NAME_OFFER_SAME_CITY = exports.PARTY_NAME_OFFER_NO_CITY = exports.PARTY_NAME_OFFER_SAME_MOBILE = exports.PARTY_NAME_OFFER_SAME_AREA = exports.PARTY_NAME_OFFER_TOO_LONG = exports.PARTY_NAME_OFFER_NO_MOBILE = exports.PARTY_NAME_OFFER_TAKEN = void 0;
exports.nameKey = nameKey;
exports.lastTenDigits = lastTenDigits;
exports.nameWithArea = nameWithArea;
exports.nameWithCity = nameWithCity;
exports.nameWithMobile = nameWithMobile;
exports.loadNameHolders = loadNameHolders;
exports.holderOf = holderOf;
exports.offerHolderOf = offerHolderOf;
exports.nameExistsParams = nameExistsParams;
exports.buildNameOffer = buildNameOffer;
exports.offerCandidateNames = offerCandidateNames;
exports.asSupplierView = asSupplierView;
exports.supplierHolderOf = supplierHolderOf;
exports.supplierOfferHolderOf = supplierOfferHolderOf;
exports.buildSupplierNameOffer = buildSupplierNameOffer;
exports.supplierOfferCandidateNames = supplierOfferCandidateNames;
exports.isLedgerNameUniqueViolation = isLedgerNameUniqueViolation;
const error_wording_1 = require("../error-wording/error-wording");
const module_shared_utils_1 = require("../utils/module-shared.utils");
exports.PARTY_NAME_OFFER_TAKEN = 'PARTY_NAME_OFFER_TAKEN';
exports.PARTY_NAME_OFFER_NO_MOBILE = 'PARTY_NAME_OFFER_NO_MOBILE';
exports.PARTY_NAME_OFFER_TOO_LONG = 'PARTY_NAME_OFFER_TOO_LONG';
exports.PARTY_NAME_OFFER_SAME_AREA = 'PARTY_NAME_OFFER_SAME_AREA';
exports.PARTY_NAME_OFFER_SAME_MOBILE = 'PARTY_NAME_OFFER_SAME_MOBILE';
exports.PARTY_NAME_OFFER_NO_CITY = 'PARTY_NAME_OFFER_NO_CITY';
exports.PARTY_NAME_OFFER_SAME_CITY = 'PARTY_NAME_OFFER_SAME_CITY';
exports.PARTY_NAME_OFFER_SAME_SUPPLIER_MOBILE = 'PARTY_NAME_OFFER_SAME_SUPPLIER_MOBILE';
exports.PARTY_NAME_OFFER_IS_CUSTOMER = 'PARTY_NAME_OFFER_IS_CUSTOMER';
exports.PARTY_NAME_OFFER_SUPPLIER_VARIANT = Object.freeze({
    party: 'SUPPLIER',
});
exports.PARTY_NAME_MAX_LENGTH = 200;
const HOLDER_WORD = {
    CUSTOMER: 'customer',
    SUPPLIER: 'supplier',
    PARTY: 'account',
    LEDGER: 'account',
};
const KIND_RANK = { CUSTOMER: 0, SUPPLIER: 1, PARTY: 2, LEDGER: 3 };
const FALLBACK_LINE = {
    [exports.PARTY_NAME_OFFER_TAKEN]: '"{name}" is also used already.',
    [exports.PARTY_NAME_OFFER_NO_MOBILE]: 'There is no 10-digit mobile to add to the name.',
    [exports.PARTY_NAME_OFFER_TOO_LONG]: '"{name}" would be longer than 200 letters.',
    [exports.PARTY_NAME_OFFER_SAME_AREA]: 'Looks like the same customer: "{holder}" is in the same area {area}.',
    [exports.PARTY_NAME_OFFER_SAME_MOBILE]: 'Looks like the same customer: "{holder}" has the same mobile {mobile}.',
    [exports.PARTY_NAME_OFFER_NO_CITY]: 'There is no city to add to the name.',
    [exports.PARTY_NAME_OFFER_SAME_CITY]: 'Looks like the same supplier: "{holder}" is in the same city {city}.',
    [exports.PARTY_NAME_OFFER_SAME_SUPPLIER_MOBILE]: 'Looks like the same supplier: "{holder}" has the same phone {mobile}.',
    [exports.PARTY_NAME_OFFER_IS_CUSTOMER]: '"{holder}" is a customer. Same party? Cancel and use "Also a supplier" on the Customer card: one account.',
};
const SUPPLIER_FALLBACK_LINE = {
    [exports.PARTY_NAME_OFFER_NO_MOBILE]: 'There is no 10-digit phone to add to the name.',
};
function nameKey(name) {
    return (name ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
}
function lastTenDigits(raw) {
    const digits = (raw ?? '').replace(/\D/g, '');
    return digits.length >= 10 ? digits.slice(-10) : null;
}
function displayMobile(raw) {
    const digits = (raw ?? '').replace(/\D/g, '');
    if (!digits) {
        return null;
    }
    return digits.length >= 10 ? digits.slice(-10) : digits;
}
function endsWithBracket(name, inner) {
    return nameKey(name).replace(/\s+\(/g, '(').endsWith(`(${nameKey(inner)})`);
}
function nameWithArea(name, areaName) {
    const base = name.trim();
    const area = (areaName ?? '').trim();
    if (!base || !area || endsWithBracket(base, area)) {
        return null;
    }
    return `${base} (${area})`;
}
function nameWithCity(name, city) {
    const base = name.trim();
    const place = (city ?? '').replace(/\s+/g, ' ').trim();
    if (!base || !place || endsWithBracket(base, place)) {
        return null;
    }
    return `${base} (${place})`;
}
function nameWithMobile(name, mobile) {
    const base = name.trim();
    const ten = lastTenDigits(mobile);
    if (!base || !ten || endsWithBracket(base, ten)) {
        return null;
    }
    return `${base} (${ten})`;
}
function charLength(text) {
    return [...text].length;
}
async function loadNameHolders(client, input) {
    const keys = [...new Set(input.names.map(nameKey).filter((key) => key.length > 0))];
    if (keys.length === 0) {
        return [];
    }
    const rows = await client.$queryRaw `
    SELECT l.led_id AS id, l.led_name AS name, l.led_company_id AS company_id,
           l.led_ledger_type AS ledger_type,
           (c.cus_id IS NOT NULL) AS is_customer, (s.sup_id IS NOT NULL) AS is_supplier,
           c.cus_area_id AS area_id, a.arm_name AS area_name, c.cus_phone1 AS phone,
           c.cus_created_on AS created_on,
           s.sup_city AS sup_city, s.sup_phone AS sup_phone, s.sup_created_on AS sup_created_on
      FROM accounts.acc_ledger_master l
      LEFT JOIN sales.customers c ON c.cus_id = l.led_id AND c.cus_is_deleted = false
      LEFT JOIN sales.area_master a ON a.arm_id = c.cus_area_id
      LEFT JOIN purchase.suppliers s ON s.sup_id = l.led_id AND s.sup_is_deleted = false
     WHERE l.led_is_deleted = false
       AND lower(btrim(regexp_replace(l.led_name, '\\s+', ' ', 'g'))) = ANY(${keys}::text[])
       AND (${input.companyId}::uuid IS NULL OR l.led_company_id IS NULL
            OR l.led_company_id = ${input.companyId}::uuid)
       AND (${input.excludeId ?? null}::uuid IS NULL OR l.led_id <> ${input.excludeId ?? null}::uuid)`;
    return rows.map((row) => {
        const kind = row.is_customer
            ? 'CUSTOMER'
            : row.is_supplier
                ? 'SUPPLIER'
                : row.ledger_type === 'PARTY'
                    ? 'PARTY'
                    : 'LEDGER';
        const customer = kind === 'CUSTOMER';
        return {
            id: row.id,
            name: row.name,
            kind,
            companyId: row.company_id,
            areaId: customer ? row.area_id : null,
            areaName: customer ? (row.area_name?.trim() ?? null) : null,
            phone: customer ? row.phone : null,
            createdOn: customer ? row.created_on : null,
            isSupplier: row.is_supplier,
            supplierCity: row.is_supplier ? (row.sup_city?.trim() || null) : null,
            supplierPhone: row.is_supplier ? (row.sup_phone ?? null) : null,
            supplierCreatedOn: row.is_supplier ? (row.sup_created_on ?? null) : null,
        };
    });
}
function holderOf(name, holders) {
    const key = nameKey(name);
    const exact = name.trim().toLowerCase();
    const matches = holders.filter((holder) => nameKey(holder.name) === key);
    matches.sort((a, b) => Number(a.name.trim().toLowerCase() !== exact) - Number(b.name.trim().toLowerCase() !== exact) ||
        KIND_RANK[a.kind] - KIND_RANK[b.kind] ||
        Number(a.companyId === null) - Number(b.companyId === null) ||
        a.name.localeCompare(b.name));
    return matches[0] ?? null;
}
function offerHolderOf(holder) {
    return holder.kind === 'CUSTOMER'
        ? {
            id: holder.id,
            name: holder.name,
            kind: holder.kind,
            areaName: holder.areaName,
            mobile: displayMobile(holder.phone),
        }
        : { id: holder.id, name: holder.name, kind: holder.kind };
}
function nameExistsParams(holder, name) {
    return holder
        ? { holderWord: HOLDER_WORD[holder.kind], holder: holder.name }
        : { holderWord: HOLDER_WORD.LEDGER, holder: name.trim() };
}
function lineFor(code, params, variant = {}) {
    const words = (0, error_wording_1.wordingFor)({ code, params, ...variant });
    if (words) {
        return words.line;
    }
    const template = (variant.party === exports.PARTY_NAME_OFFER_SUPPLIER_VARIANT.party ? SUPPLIER_FALLBACK_LINE[code] : undefined) ??
        FALLBACK_LINE[code] ??
        '';
    return template.replace(/\{([A-Za-z]+)\}/g, (whole, key) => params[key] ?? whole);
}
function suggestion(kind, name, holders, variant = {}) {
    const key = nameKey(name);
    const free = !holders.some((holder) => nameKey(holder.name) === key);
    let reason = null;
    if (charLength(name) > exports.PARTY_NAME_MAX_LENGTH) {
        reason = exports.PARTY_NAME_OFFER_TOO_LONG;
    }
    else if (!free) {
        reason = exports.PARTY_NAME_OFFER_TAKEN;
    }
    return {
        kind,
        name,
        free,
        usable: reason === null,
        reason,
        reasonText: reason ? lineFor(reason, { name }, variant) : null,
    };
}
function buildNameOffer(input) {
    const name = input.name.trim();
    const holder = holderOf(name, input.holders);
    const suggestions = [];
    const withArea = nameWithArea(name, input.areaName);
    if (withArea) {
        suggestions.push(suggestion('AREA', withArea, input.holders));
    }
    const ten = lastTenDigits(input.mobile);
    if (!ten) {
        suggestions.push({
            kind: 'MOBILE',
            name: null,
            free: false,
            usable: false,
            reason: exports.PARTY_NAME_OFFER_NO_MOBILE,
            reasonText: lineFor(exports.PARTY_NAME_OFFER_NO_MOBILE, {}),
        });
    }
    else {
        const withMobile = nameWithMobile(name, ten);
        if (withMobile) {
            suggestions.push(suggestion('MOBILE', withMobile, input.holders));
        }
    }
    const looksSame = [];
    if (holder?.kind === 'CUSTOMER') {
        if (input.areaId && holder.areaId && input.areaId === holder.areaId) {
            const area = holder.areaName ?? input.areaName?.trim() ?? '';
            looksSame.push({
                by: 'AREA',
                value: area,
                code: exports.PARTY_NAME_OFFER_SAME_AREA,
                text: lineFor(exports.PARTY_NAME_OFFER_SAME_AREA, { holder: holder.name, area }),
            });
        }
        const holderTen = lastTenDigits(holder.phone);
        if (ten && holderTen && ten === holderTen) {
            looksSame.push({
                by: 'MOBILE',
                value: ten,
                code: exports.PARTY_NAME_OFFER_SAME_MOBILE,
                text: lineFor(exports.PARTY_NAME_OFFER_SAME_MOBILE, { holder: holder.name, mobile: ten }),
            });
        }
    }
    return {
        holder: holder ? offerHolderOf(holder) : null,
        suggestions,
        looksSame,
        offer: suggestions.some((item) => item.usable) ? 'yes' : 'no',
    };
}
function offerCandidateNames(name, areaName, mobile) {
    return [name, nameWithArea(name, areaName), nameWithMobile(name, mobile)].filter((candidate) => typeof candidate === 'string' && candidate.trim() !== '');
}
function supplierKindOf(holder) {
    return holder.isSupplier === true ? 'SUPPLIER' : holder.kind;
}
function asSupplierView(holder) {
    return { ...holder, kind: supplierKindOf(holder) };
}
function supplierHolderOf(name, holders) {
    const key = nameKey(name);
    const exact = name.trim().toLowerCase();
    const matches = holders.filter((holder) => nameKey(holder.name) === key).map(asSupplierView);
    const rank = { SUPPLIER: 0, CUSTOMER: 1, PARTY: 2, LEDGER: 3 };
    matches.sort((a, b) => Number(a.name.trim().toLowerCase() !== exact) - Number(b.name.trim().toLowerCase() !== exact) ||
        rank[a.kind] - rank[b.kind] ||
        Number(a.companyId === null) - Number(b.companyId === null) ||
        a.name.localeCompare(b.name));
    return matches[0] ?? null;
}
function supplierOfferHolderOf(holder) {
    const view = asSupplierView(holder);
    if (view.kind === 'SUPPLIER') {
        return {
            id: view.id,
            name: view.name,
            kind: 'SUPPLIER',
            city: view.supplierCity ?? null,
            mobile: displayMobile(view.supplierPhone),
        };
    }
    return offerHolderOf(view);
}
function buildSupplierNameOffer(input) {
    const name = input.name.trim();
    const holder = supplierHolderOf(name, input.holders);
    const party = exports.PARTY_NAME_OFFER_SUPPLIER_VARIANT;
    const suggestions = [];
    const city = (input.city ?? '').replace(/\s+/g, ' ').trim();
    if (!city) {
        suggestions.push({
            kind: 'CITY',
            name: null,
            free: false,
            usable: false,
            reason: exports.PARTY_NAME_OFFER_NO_CITY,
            reasonText: lineFor(exports.PARTY_NAME_OFFER_NO_CITY, {}, party),
        });
    }
    else {
        const withCity = nameWithCity(name, city);
        if (withCity) {
            suggestions.push(suggestion('CITY', withCity, input.holders, party));
        }
    }
    const ten = lastTenDigits(input.mobile);
    if (!ten) {
        suggestions.push({
            kind: 'MOBILE',
            name: null,
            free: false,
            usable: false,
            reason: exports.PARTY_NAME_OFFER_NO_MOBILE,
            reasonText: lineFor(exports.PARTY_NAME_OFFER_NO_MOBILE, {}, party),
        });
    }
    else {
        const withMobile = nameWithMobile(name, ten);
        if (withMobile) {
            suggestions.push(suggestion('MOBILE', withMobile, input.holders, party));
        }
    }
    const looksSame = [];
    if (holder?.kind === 'SUPPLIER') {
        const holderCity = holder.supplierCity ?? null;
        if (city && holderCity && nameKey(city) === nameKey(holderCity)) {
            looksSame.push({
                by: 'CITY',
                value: holderCity,
                code: exports.PARTY_NAME_OFFER_SAME_CITY,
                text: lineFor(exports.PARTY_NAME_OFFER_SAME_CITY, { holder: holder.name, city: holderCity }, party),
            });
        }
        const holderTen = lastTenDigits(holder.supplierPhone);
        if (ten && holderTen && ten === holderTen) {
            looksSame.push({
                by: 'MOBILE',
                value: ten,
                code: exports.PARTY_NAME_OFFER_SAME_SUPPLIER_MOBILE,
                text: lineFor(exports.PARTY_NAME_OFFER_SAME_SUPPLIER_MOBILE, { holder: holder.name, mobile: ten }, party),
            });
        }
    }
    else if (holder?.kind === 'CUSTOMER') {
        looksSame.push({
            by: 'CUSTOMER',
            value: holder.name,
            code: exports.PARTY_NAME_OFFER_IS_CUSTOMER,
            text: lineFor(exports.PARTY_NAME_OFFER_IS_CUSTOMER, { holder: holder.name }, party),
        });
    }
    return {
        holder: holder ? supplierOfferHolderOf(holder) : null,
        suggestions,
        looksSame,
        offer: suggestions.some((item) => item.usable) ? 'yes' : 'no',
    };
}
function supplierOfferCandidateNames(name, city, mobile) {
    return [name, nameWithCity(name, city), nameWithMobile(name, mobile)].filter((candidate) => typeof candidate === 'string' && candidate.trim() !== '');
}
function isLedgerNameUniqueViolation(error) {
    if (!(0, module_shared_utils_1.isUniqueConstraintError)(error)) {
        return false;
    }
    const rawMessage = error.meta?.message;
    const target = [(0, module_shared_utils_1.violatedConstraintOf)(error), typeof rawMessage === 'string' ? rawMessage : '']
        .filter(Boolean)
        .join(' ');
    return /uq_led_name|led_name/i.test(target);
}
//# sourceMappingURL=party-name-offer.js.map