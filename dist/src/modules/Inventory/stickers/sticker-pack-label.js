"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.BLANK_PACK_VALUES = void 0;
exports.qtyText = qtyText;
exports.netMeasure = netMeasure;
exports.netQtyText = netQtyText;
exports.unitPriceText = unitPriceText;
exports.shelfLifeDays = shelfLifeDays;
exports.fssaiDateText = fssaiDateText;
exports.foodMark = foodMark;
exports.packLabelValues = packLabelValues;
exports.istDay = istDay;
exports.loadPackLaw = loadPackLaw;
exports.recipeOf = recipeOf;
exports.loadPackItems = loadPackItems;
const client_1 = require("@prisma/client");
const statutory_service_1 = require("../../../common/posting/statutory.service");
const statutory_types_1 = require("../../../common/posting/statutory.types");
exports.BLANK_PACK_VALUES = {
    net_qty: null,
    unit_price: null,
    food_mark: null,
    label_note: null,
    packed_on_text: null,
    use_by_text: null,
};
const MASS_G = {
    MGS: 0.001,
    GMS: 1,
    KGS: 1000,
    QTL: 100_000,
    TON: 1_000_000,
    MTS: 1_000_000,
};
const VOLUME_ML = {
    MLT: 1,
    CCM: 1,
    LTR: 1000,
    KLR: 1_000_000,
    CBM: 1_000_000,
};
const D = (value) => new client_1.Prisma.Decimal(value);
function qtyText(value) {
    const fixed = value.toDecimalPlaces(3, client_1.Prisma.Decimal.ROUND_HALF_UP).toFixed(3);
    return fixed.replace(/\.?0+$/, '') || '0';
}
function netMeasure(recipe, unitFactor) {
    if (!recipe || recipe.kind !== 'ONE') {
        return null;
    }
    const uqc = (recipe.uqc ?? '').trim().toUpperCase();
    const base = recipe.qtyPer1.times(unitFactor);
    if (MASS_G[uqc] !== undefined) {
        return { kind: 'MASS', small: base.times(MASS_G[uqc]) };
    }
    if (VOLUME_ML[uqc] !== undefined) {
        return { kind: 'VOLUME', small: base.times(VOLUME_ML[uqc]) };
    }
    return null;
}
function netQtyText(recipe, unitFactor, labelUnitName) {
    if (!recipe) {
        return null;
    }
    if (recipe.kind === 'MANY') {
        return `${qtyText(unitFactor)} ${labelUnitName ?? ''}`.trim();
    }
    if (recipe.qtyPer1.lessThanOrEqualTo(0)) {
        return null;
    }
    const measure = netMeasure(recipe, unitFactor);
    if (!measure) {
        return `${qtyText(recipe.qtyPer1.times(unitFactor))} ${recipe.unitName ?? ''}`.trim();
    }
    const [smallUnit, bigUnit] = measure.kind === 'MASS' ? ['g', 'kg'] : ['ml', 'L'];
    return measure.small.lessThan(1000)
        ? `${qtyText(measure.small)} ${smallUnit}`
        : `${qtyText(measure.small.dividedBy(1000))} ${bigUnit}`;
}
function unitPriceText(mrp, recipe, unitFactor, smallMax) {
    const measure = netMeasure(recipe, unitFactor);
    if (!measure ||
        smallMax === null ||
        !mrp ||
        mrp.lessThanOrEqualTo(0) ||
        measure.small.lessThanOrEqualTo(0)) {
        return null;
    }
    const [smallUnit, bigUnit] = measure.kind === 'MASS' ? ['g', 'kg'] : ['ml', 'L'];
    const perSmall = measure.small.lessThan(D(smallMax));
    const per = perSmall ? measure.small : measure.small.dividedBy(1000);
    return `${mrp.dividedBy(per).toDecimalPlaces(2, client_1.Prisma.Decimal.ROUND_HALF_UP).toFixed(2)} per ${perSmall ? smallUnit : bigUnit}`;
}
const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
function daysBetween(from, to) {
    const days = Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
    return Number.isFinite(days) ? days : null;
}
function shelfLifeDays(expiryDays, packedOn, useBy) {
    const itemDays = expiryDays !== null && expiryDays > 0 ? expiryDays : null;
    const span = packedOn && useBy ? daysBetween(packedOn, useBy) : null;
    if (itemDays !== null && span !== null) {
        return Math.min(itemDays, span);
    }
    return itemDays ?? span;
}
function fssaiDateText(day, shelfDays, ddmmyyMaxDays) {
    if (!day || !/^\d{4}-\d{2}-\d{2}$/.test(day)) {
        return null;
    }
    const full = ddmmyyMaxDays === null || (shelfDays !== null && shelfDays <= ddmmyyMaxDays);
    if (full) {
        return `${day.slice(8, 10)}/${day.slice(5, 7)}/${day.slice(2, 4)}`;
    }
    return `${MONTHS[Number(day.slice(5, 7)) - 1]} ${day.slice(0, 4)}`;
}
function foodMark(foodType) {
    const value = (foodType ?? '').trim().toUpperCase();
    return value === 'VEG' || value === 'NON_VEG' ? value : null;
}
function packLabelValues(input, law) {
    const facts = input.facts;
    const factor = input.unitFactor && !input.unitFactor.isZero() ? input.unitFactor : D(1);
    const recipe = input.recipe !== undefined && input.recipe !== null ? input.recipe : (facts?.recipe ?? null);
    const shelf = shelfLifeDays(facts?.expiryDays ?? null, input.packedOn, input.useBy);
    return {
        net_qty: netQtyText(recipe, factor, input.unitName),
        unit_price: unitPriceText(input.mrp, recipe, factor, law.unitPriceSmallMax),
        food_mark: foodMark(facts?.foodType ?? null),
        label_note: facts?.labelNote ?? null,
        packed_on_text: fssaiDateText(input.packedOn, shelf, law.ddmmyyMaxDays),
        use_by_text: fssaiDateText(input.useBy, shelf, law.ddmmyyMaxDays),
    };
}
function istDay(at = new Date()) {
    return new Date(at.getTime() + 330 * 60_000).toISOString().slice(0, 10);
}
async function loadPackLaw(db, companyId, onDate) {
    const client = db;
    const [dates, price] = await Promise.all([
        (0, statutory_service_1.resolveStatutoryLimit)(client, companyId, statutory_types_1.STATUTORY_CODES.FSSAI_DATE_DDMMYY_MAX_DAYS, onDate),
        (0, statutory_service_1.resolveStatutoryLimit)(client, companyId, statutory_types_1.STATUTORY_CODES.LM_UNIT_PRICE_SMALL_MAX, onDate),
    ]);
    return {
        ddmmyyMaxDays: dates?.value ?? null,
        unitPriceSmallMax: price?.value ?? null,
    };
}
function recipeOf(lines, qty, uqc, unitName) {
    if (lines <= 0) {
        return null;
    }
    if (lines > 1) {
        return { kind: 'MANY' };
    }
    return { kind: 'ONE', qtyPer1: D(qty ?? 0), uqc, unitName };
}
async function loadPackItems(db, itemIds) {
    const ids = [...new Set(itemIds.filter(Boolean))];
    if (ids.length === 0) {
        return new Map();
    }
    const rows = await db.$queryRaw `
    SELECT i.item_id, i.item_food_type AS food_type,
           NULLIF(btrim(i.item_label_note), '') AS label_note,
           NULLIF(i.item_expiry_days, 0) AS expiry_days,
           COALESCE(r.lines, 0)::int AS recipe_lines, r.qty, r.uqc, r.unit_name
      FROM inventory.item_master i
      LEFT JOIN LATERAL (
            SELECT count(DISTINCT x.iri_line_no) AS lines,
                   (array_agg(x.iri_qty ORDER BY x.iri_line_no, x.iri_choice_no, x.iri_created_on, x.iri_id))[1] AS qty,
                   (array_agg(m.unit_uqc ORDER BY x.iri_line_no, x.iri_choice_no, x.iri_created_on, x.iri_id))[1] AS uqc,
                   (array_agg(m.unit_name ORDER BY x.iri_line_no, x.iri_choice_no, x.iri_created_on, x.iri_id))[1] AS unit_name
              FROM inventory.item_recipe_input x
              JOIN inventory.item_master n ON n.item_id = x.iri_input_item_id
              LEFT JOIN inventory.item_unit_master m ON m.unit_id = n.item_base_unit_id
             WHERE x.iri_item_id = i.item_id
               AND x.iri_is_deleted = false
               AND x.iri_is_active = true) r ON true
     WHERE i.item_id = ANY(${ids}::uuid[])`;
    return new Map(rows.map((row) => [
        row.item_id,
        {
            foodType: row.food_type,
            labelNote: row.label_note,
            expiryDays: row.expiry_days === null ? null : Number(row.expiry_days),
            recipe: recipeOf(Number(row.recipe_lines), row.qty, row.uqc, row.unit_name),
        },
    ]));
}
//# sourceMappingURL=sticker-pack-label.js.map