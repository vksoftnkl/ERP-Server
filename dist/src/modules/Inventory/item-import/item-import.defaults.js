"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.CARD_START = exports.TEMPLATE_YESNO_KEYS = exports.ITEM_TEMPLATE_SETTING_KEY = void 0;
exports.resolveItemDefaults = resolveItemDefaults;
exports.unitsDisplay = unitsDisplay;
exports.cardStartDisplay = cardStartDisplay;
exports.templateHeaderOf = templateHeaderOf;
exports.defaultsList = defaultsList;
const import_defaults_1 = require("../../../common/master-import/import-defaults");
const item_import_columns_1 = require("./item-import.columns");
exports.ITEM_TEMPLATE_SETTING_KEY = 'masters.item_form_defaults';
const LOOKUP_KEYS = [
    { key: 'item_default_tax_id', master: 'taxes' },
    { key: 'item_group_id', master: 'groups' },
    { key: 'item_brand_id', master: 'brands' },
    { key: 'item_category_id', master: 'categories' },
    { key: 'item_section_id', master: 'sections' },
    { key: 'item_supplier_id', master: 'suppliers' },
    { key: 'item_track_preset_id', master: 'presets' },
];
exports.TEMPLATE_YESNO_KEYS = [
    ...item_import_columns_1.YESNO_ATTRIBUTES.map((column) => column.key),
    'item_barcode_sticker',
    'item_is_expiry_item',
    'item_incl_tax',
];
const TEMPLATE_INT_KEYS = ['item_sort_order', 'item_expiry_days', 'item_intimate_before_days'];
exports.CARD_START = {
    item_is_active: true,
    item_is_service: false,
    item_is_batch_based: false,
    item_allow_sales: true,
    item_allow_sales_return: true,
    item_allow_purchase: true,
    item_allow_so: true,
    item_allow_neg_stock: true,
    item_allow_negative_so: true,
    item_weigh_scale: false,
    item_retail_item: false,
    item_allow_promo: true,
    item_allow_loyalty: true,
    item_price_list: true,
    item_damagable_product: true,
    item_allow_loading: true,
    item_allow_freight: true,
    item_barcode_sticker: false,
    item_is_expiry_item: false,
    item_incl_tax: true,
    item_sort_order: 0,
    item_expiry_days: 0,
    item_intimate_before_days: 0,
    item_itc_class: null,
    item_stock_policy: 'NORMAL',
};
const UNIT_ROW_KEYS = [
    'iuc_unit_id',
    'iuc_unit_slno',
    'iuc_unit_factor',
    'iuc_to_base_factor',
    'iuc_is_base_unit',
    'iuc_is_default_unit',
    'iuc_is_big_unit',
    'iuc_uom_weight',
    'iuc_uom_remarks',
];
function templateUnits(raw, units) {
    if (!Array.isArray(raw) || raw.length === 0) {
        return { rows: null, gone: false };
    }
    const byId = new Map(units.map((unit) => [unit.id, unit]));
    const rows = [];
    for (const entry of raw) {
        if (!entry || typeof entry !== 'object') {
            continue;
        }
        const source = entry;
        const unitId = typeof source.iuc_unit_id === 'string' ? source.iuc_unit_id : '';
        const unit = byId.get(unitId);
        if (!unit) {
            return { rows: null, gone: true };
        }
        const row = {};
        for (const key of UNIT_ROW_KEYS) {
            if (source[key] !== undefined && source[key] !== null) {
                row[key] = key === 'iuc_uom_remarks' ? String(source[key]) : source[key];
            }
        }
        rows.push({ unitId, name: unit.name, isBase: source.iuc_is_base_unit === true, row });
    }
    if (rows.length === 0) {
        return { rows: null, gone: false };
    }
    if (!rows.some((row) => row.isBase)) {
        rows[rows.length - 1].isBase = true;
        rows[rows.length - 1].row.iuc_is_base_unit = true;
    }
    return { rows, gone: false };
}
function resolveItemDefaults(input) {
    const byKey = new Map();
    const gone = [];
    const json = input.json ?? {};
    const set = (key, value, display) => byKey.set(key, { key, value, display, source: input.source });
    for (const { key, master } of LOOKUP_KEYS) {
        const raw = json[key];
        if ((0, import_defaults_1.isBlankDefault)(raw)) {
            continue;
        }
        const id = String(raw).trim();
        const entry = input.masters[master].find((candidate) => candidate.id === id);
        if (entry) {
            set(key, entry.id, entry.name);
        }
        else {
            gone.push(key);
        }
    }
    if (!(0, import_defaults_1.isBlankDefault)(json.item_hsn_code)) {
        const hsn = String(json.item_hsn_code).trim();
        if (/^\d{1,8}$/.test(hsn)) {
            set('item_hsn_code', hsn, hsn);
        }
    }
    for (const key of exports.TEMPLATE_YESNO_KEYS) {
        const read = (0, import_defaults_1.isBlankDefault)(json[key]) ? null : (0, import_defaults_1.readPlainDefault)('YESNO', json[key]);
        if (read)
            set(key, read.value, read.display);
    }
    for (const key of TEMPLATE_INT_KEYS) {
        const read = (0, import_defaults_1.isBlankDefault)(json[key]) ? null : (0, import_defaults_1.readPlainDefault)('INT', json[key]);
        if (read)
            set(key, read.value, read.display);
    }
    const itc = item_import_columns_1.ITC_WORDS.find((word) => word.value !== null && word.value === json.item_itc_class);
    if (itc)
        set('item_itc_class', itc.value, itc.word);
    const food = item_import_columns_1.FOOD_TYPE_WORDS.find((word) => word.value === json.item_food_type);
    if (food)
        set('item_food_type', food.value, food.word);
    let policyNotNormal = null;
    if (typeof json.item_stock_policy === 'string' && item_import_columns_1.STOCK_POLICY_ALL_WORDS[json.item_stock_policy]) {
        if (json.item_stock_policy === 'NORMAL') {
            set('item_stock_policy', 'NORMAL', 'Normal');
        }
        else {
            policyNotNormal = json.item_stock_policy;
        }
    }
    const units = templateUnits(json.unit_conversions, input.masters.units);
    if (units.gone) {
        gone.push(item_import_columns_1.UNIT_KEYS.unit(1));
    }
    else if (units.rows) {
        set(item_import_columns_1.UNIT_KEYS.unit(1), units.rows.map((row) => row.unitId).join(','), unitsDisplay(units.rows));
    }
    return { source: input.source, byKey, units: units.rows, gone, policyNotNormal };
}
function unitsDisplay(rows) {
    return rows.length === 1 ? rows[0].name : rows.map((row) => (row.isBase ? `${row.name} (base)` : row.name)).join(' · ');
}
function cardStartDisplay(key) {
    if (!(key in exports.CARD_START)) {
        return undefined;
    }
    const value = exports.CARD_START[key];
    if (key === 'item_itc_class')
        return { value, display: 'Eligible' };
    if (key === 'item_stock_policy')
        return { value, display: 'Normal' };
    return { value, display: typeof value === 'boolean' ? (value ? 'Yes' : 'No') : String(value) };
}
function templateHeaderOf(specs) {
    return (key) => specs.find((spec) => spec.key === key)?.header.replace(/\s*\*$/, '') ?? key;
}
function defaultsList(defaults, specs) {
    const out = [];
    const entry = (key, header) => {
        if (key === 'item_stock_policy' && defaults.policyNotNormal) {
            return {
                key,
                header,
                value: 'NORMAL',
                display: `Normal (the template's ${item_import_columns_1.STOCK_POLICY_ALL_WORDS[defaults.policyNotNormal]} needs a recipe)`,
                source: 'CARD',
            };
        }
        const own = defaults.byKey.get(key);
        if (own) {
            return {
                key,
                header,
                value: Array.isArray(own.value) ? own.value.join(',') : own.value,
                display: own.display,
                source: own.source,
            };
        }
        const card = cardStartDisplay(key);
        if (card) {
            return { key, header, value: card.value, display: card.display, source: 'CARD' };
        }
        if (key === item_import_columns_1.SWITCH_KEYS.prices) {
            return { key, header, value: true, display: 'Yes', source: 'CARD' };
        }
        if (key === item_import_columns_1.SWITCH_KEYS.cost) {
            return { key, header, value: null, display: 'As Prices with tax?', source: 'CARD' };
        }
        if (key === 'ro_type') {
            return { key, header, value: 'Purchase', display: 'Purchase', source: 'CARD' };
        }
        return { key, header, value: null, display: '', source: null };
    };
    for (const spec of specs) {
        if (spec.hidden || spec.key === 'item_name_en') {
            continue;
        }
        out.push(entry(spec.key, spec.header.replace(/\s*\*$/, '')));
    }
    out.push(entry('item_incl_tax', 'Inclusive of tax'));
    if (!specs.some((spec) => spec.key === 'item_stock_policy' && !spec.hidden)) {
        out.push(entry('item_stock_policy', 'Stock policy'));
    }
    return out;
}
//# sourceMappingURL=item-import.defaults.js.map