"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.OLD_TEMPLATE_HEADERS = exports.REORDER_TYPE_WORDS = exports.STOCK_POLICY_ALL_WORDS = exports.FOOD_TYPE_WORDS = exports.ITC_WORDS = exports.YESNO_ATTRIBUTES = exports.REORDER_KEYS = exports.PRICE_KEYS = exports.SWITCH_KEYS = exports.BIG_UNIT_KEY = exports.DEFAULT_UNIT_KEY = exports.UNIT_KEYS = void 0;
exports.mrpOffKeys = mrpOffKeys;
exports.offLevelKeys = offLevelKeys;
exports.itemColumns = itemColumns;
exports.itemColumnBlocks = itemColumnBlocks;
exports.gridLead = gridLead;
exports.gridColumns = gridColumns;
exports.unitNoOf = unitNoOf;
exports.oldTemplateMarker = oldTemplateMarker;
const import_columns_1 = require("../../../common/master-import/import-columns");
exports.UNIT_KEYS = {
    unit: (n) => `u${n}_unit`,
    count: (n) => `u${n}_count`,
    weight: (n) => `u${n}_weight`,
    barcode: (n) => `u${n}_barcode`,
};
exports.DEFAULT_UNIT_KEY = 'default_unit';
exports.BIG_UNIT_KEY = 'big_unit';
exports.SWITCH_KEYS = {
    prices: 'price_with_tax',
    cost: 'cost_with_tax',
};
exports.PRICE_KEYS = {
    cost: (n) => `u${n}_cost`,
    price: (n, slot) => `u${n}_price_${slot}`,
    mrp: (n) => `u${n}_mrp`,
    min: (n) => `u${n}_min`,
};
exports.REORDER_KEYS = {
    godown: 'ro_godown',
    min: 'ro_min',
    max: 'ro_max',
    level: 'ro_level',
    qty: 'ro_qty',
    type: 'ro_type',
};
const UNIT_BLOCK_FIELD = 'unit_conversions';
const PRICE_BLOCK_FIELD = 'prices';
const BARCODE_BLOCK_FIELD = 'ean_codes';
const REORDER_BLOCK_FIELD = 'reorders';
const NOTES_BLOCK_FIELD = 'notes';
const ITEM_BLOCK = [
    { key: 'item_name_en', header: 'Item name *', kind: 'TEXT', block: 'ITEM', maxLength: 200, always: true, required: true, aliases: ['Item name', 'Name'] },
    { key: 'item_group_id', header: 'Item group *', kind: 'LOOKUP', block: 'ITEM', always: true, required: true, aliases: ['Item group', 'Group'] },
    { key: 'item_brand_id', header: 'Brand *', kind: 'LOOKUP', block: 'ITEM', always: true, required: true, aliases: ['Brand'] },
    { key: 'item_default_tax_id', header: 'Tax *', kind: 'LOOKUP', block: 'ITEM', always: true, required: true, aliases: ['Tax', 'Tax rate'] },
    { key: 'item_hsn_code', header: 'HSN code *', kind: 'DIGITS', block: 'ITEM', maxLength: 8, always: true, required: true, aliases: ['HSN', 'HSN code', 'HSN / SAC'] },
    { key: exports.SWITCH_KEYS.prices, header: 'Prices with tax?', kind: 'YESNO', block: 'ITEM', formField: PRICE_BLOCK_FIELD, aliases: ['Prices with tax', 'Price with tax'] },
];
const RESERVED_LEVEL_WORDS = new Set(['mrp', 'cost', 'barcode', 'barcodes', 'kg', 'min price', 'max price']);
function unitBlock(n, levels) {
    const block = `U${n}`;
    const name = `Unit ${n}`;
    const first = n === 1;
    const out = [];
    out.push(first
        ? { key: exports.UNIT_KEYS.unit(1), header: 'Unit 1 *', kind: 'LOOKUP', block, always: true, required: true, formField: UNIT_BLOCK_FIELD, aliases: ['Unit 1', 'Unit', 'UOM'] }
        : { key: exports.UNIT_KEYS.unit(n), header: name, kind: 'LOOKUP', block, formField: UNIT_BLOCK_FIELD, aliases: [`UOM ${n}`] });
    if (first) {
        out.push({ key: exports.UNIT_KEYS.weight(1), header: 'Unit 1 kg', kind: 'DECIMAL', block, formField: UNIT_BLOCK_FIELD, aliases: ['Unit 1 weight kg', 'Unit 1 weight', 'Weight kg'] });
    }
    else {
        const count = n;
        out.push({ key: exports.UNIT_KEYS.count(count), header: `${name} in one Unit ${n - 1}`, kind: 'DECIMAL', block, formField: UNIT_BLOCK_FIELD, aliases: [`${name} count`] });
    }
    out.push({
        key: exports.UNIT_KEYS.barcode(n),
        header: `${name} barcode`,
        kind: 'TEXT',
        block,
        formField: BARCODE_BLOCK_FIELD,
        aliases: [`${name} barcodes`, ...(first ? ['Barcode', 'Barcodes', 'EAN'] : [])],
    });
    out.push({
        key: exports.PRICE_KEYS.cost(n),
        header: `${name} cost`,
        kind: 'DECIMAL',
        block,
        formField: PRICE_BLOCK_FIELD,
        aliases: [`${name} cost price`, ...(first ? ['Cost', 'Cost price'] : [])],
    });
    for (const level of levels) {
        const letter = level.slot.toUpperCase();
        const shortName = level.short?.trim() || '';
        const reserved = RESERVED_LEVEL_WORDS.has(level.name.trim().toLowerCase());
        out.push({
            key: exports.PRICE_KEYS.price(n, level.slot),
            header: reserved ? `${name} ${level.name} price` : `${name} ${level.name}`,
            kind: 'DECIMAL',
            block,
            formField: PRICE_BLOCK_FIELD,
            aliases: [
                `${name} ${level.name} price`,
                `${name} Price ${letter}`,
                ...(shortName ? [`${name} ${shortName}`, `${name} ${shortName} price`] : []),
                ...(first ? [`${level.name} price`, `Price ${letter}`, ...(shortName ? [shortName, `${shortName} price`] : [])] : []),
            ],
        });
    }
    out.push({
        key: exports.PRICE_KEYS.mrp(n),
        header: `${name} MRP`,
        kind: 'DECIMAL',
        block,
        formField: PRICE_BLOCK_FIELD,
        aliases: [`${name} max price`, ...(first ? ['MRP', 'Max price'] : [])],
    });
    return out;
}
const MORE_UNITS = [
    { key: exports.DEFAULT_UNIT_KEY, header: 'Default unit', kind: 'LOOKUP', block: 'MORE', formField: UNIT_BLOCK_FIELD },
    { key: exports.BIG_UNIT_KEY, header: 'Big unit', kind: 'LOOKUP', block: 'MORE', formField: UNIT_BLOCK_FIELD },
    { key: exports.UNIT_KEYS.weight(2), header: 'Unit 2 kg', kind: 'DECIMAL', block: 'MORE', formField: UNIT_BLOCK_FIELD, aliases: ['Unit 2 weight kg', 'Unit 2 weight'] },
    { key: exports.UNIT_KEYS.weight(3), header: 'Unit 3 kg', kind: 'DECIMAL', block: 'MORE', formField: UNIT_BLOCK_FIELD, aliases: ['Unit 3 weight kg', 'Unit 3 weight'] },
];
const MORE_PRICES = [
    { key: exports.SWITCH_KEYS.cost, header: 'Cost with tax?', kind: 'YESNO', block: 'MORE', formField: PRICE_BLOCK_FIELD, aliases: ['Cost with tax'] },
    { key: exports.PRICE_KEYS.min(1), header: 'Unit 1 min price', kind: 'DECIMAL', block: 'MORE', formField: PRICE_BLOCK_FIELD, aliases: ['Min price'] },
    { key: exports.PRICE_KEYS.min(2), header: 'Unit 2 min price', kind: 'DECIMAL', block: 'MORE', formField: PRICE_BLOCK_FIELD },
    { key: exports.PRICE_KEYS.min(3), header: 'Unit 3 min price', kind: 'DECIMAL', block: 'MORE', formField: PRICE_BLOCK_FIELD },
];
const MORE_ITEM = [
    { key: 'item_track_preset_id', header: 'Tracked as', kind: 'LOOKUP', block: 'MORE', always: true },
    { key: 'item_category_id', header: 'Category', kind: 'LOOKUP', block: 'MORE' },
    { key: 'item_section_id', header: 'Section', kind: 'LOOKUP', block: 'MORE' },
    { key: 'item_supplier_id', header: 'Supplier', kind: 'LOOKUP', block: 'MORE' },
    { key: 'item_name_ta', header: 'Regional name', kind: 'TEXT', block: 'MORE', maxLength: 200 },
    { key: 'item_alias', header: 'Alias', kind: 'TEXT', block: 'MORE', maxLength: 200 },
    { key: 'item_sku', header: 'SKU', kind: 'TEXT', block: 'MORE', maxLength: 60 },
    { key: 'item_code', header: 'Item code', kind: 'TEXT', block: 'MORE', maxLength: 50 },
    { key: 'item_sort_order', header: 'Display order', kind: 'INT', block: 'MORE', aliases: ['Sort order'] },
    { key: 'item_min_shelf_life_pct', header: 'Min shelf life %', kind: 'DECIMAL', block: 'MORE' },
    { key: 'item_itc_class', header: 'ITC', kind: 'LOOKUP', block: 'MORE' },
    { key: 'item_shortage_pct', header: 'Normal shortage %', kind: 'DECIMAL', block: 'MORE' },
    { key: 'item_notes', header: 'Notes', kind: 'TEXT', block: 'MORE', maxLength: 250, formField: NOTES_BLOCK_FIELD },
];
const MORE_EXPIRY_LABEL = [
    { key: 'item_barcode_sticker', header: 'Sticker', kind: 'YESNO', block: 'MORE' },
    { key: 'item_is_expiry_item', header: 'Has expiry', kind: 'YESNO', block: 'MORE' },
    { key: 'item_expiry_days', header: 'Shelf life days', kind: 'INT', block: 'MORE' },
    { key: 'item_intimate_before_days', header: 'Alert before days', kind: 'INT', block: 'MORE' },
    { key: 'item_packing_charge', header: 'Packing charge', kind: 'DECIMAL', block: 'MORE' },
    { key: 'item_food_type', header: 'Food type', kind: 'LOOKUP', block: 'MORE' },
    { key: 'item_label_note', header: 'Label note', kind: 'TEXT', block: 'MORE', maxLength: 500 },
];
const MORE_REORDER = [
    { key: exports.REORDER_KEYS.godown, header: 'Reorder godown', kind: 'LOOKUP', block: 'MORE', formField: REORDER_BLOCK_FIELD },
    { key: exports.REORDER_KEYS.min, header: 'Min qty', kind: 'DECIMAL', block: 'MORE', formField: REORDER_BLOCK_FIELD, aliases: ['Min level'] },
    { key: exports.REORDER_KEYS.max, header: 'Max qty', kind: 'DECIMAL', block: 'MORE', formField: REORDER_BLOCK_FIELD, aliases: ['Max level'] },
    { key: exports.REORDER_KEYS.level, header: 'Reorder level', kind: 'DECIMAL', block: 'MORE', formField: REORDER_BLOCK_FIELD },
    { key: exports.REORDER_KEYS.qty, header: 'Reorder qty', kind: 'DECIMAL', block: 'MORE', formField: REORDER_BLOCK_FIELD },
    { key: exports.REORDER_KEYS.type, header: 'Reorder type', kind: 'LOOKUP', block: 'MORE', formField: REORDER_BLOCK_FIELD },
];
exports.YESNO_ATTRIBUTES = [
    { key: 'item_is_active', header: 'Active', kind: 'YESNO', block: 'MORE' },
    { key: 'item_is_service', header: 'Service item', kind: 'YESNO', block: 'MORE' },
    { key: 'item_is_batch_based', header: 'Batch based', kind: 'YESNO', block: 'MORE' },
    { key: 'item_allow_sales', header: 'Sales', kind: 'YESNO', block: 'MORE' },
    { key: 'item_allow_sales_return', header: 'Sales return', kind: 'YESNO', block: 'MORE' },
    { key: 'item_allow_purchase', header: 'Allow purchase', kind: 'YESNO', block: 'MORE' },
    { key: 'item_allow_so', header: 'Allow SO', kind: 'YESNO', block: 'MORE' },
    { key: 'item_allow_neg_stock', header: 'Negative stock', kind: 'YESNO', block: 'MORE' },
    { key: 'item_allow_negative_so', header: 'Negative SO', kind: 'YESNO', block: 'MORE' },
    { key: 'item_weigh_scale', header: 'Weigh scale', kind: 'YESNO', block: 'MORE' },
    { key: 'item_retail_item', header: 'Retail item', kind: 'YESNO', block: 'MORE' },
    { key: 'item_allow_promo', header: 'Promotion', kind: 'YESNO', block: 'MORE' },
    { key: 'item_allow_loyalty', header: 'Loyalty', kind: 'YESNO', block: 'MORE' },
    { key: 'item_price_list', header: 'Price list', kind: 'YESNO', block: 'MORE' },
    { key: 'item_damagable_product', header: 'Damagable', kind: 'YESNO', block: 'MORE' },
    { key: 'item_allow_loading', header: 'Loading', kind: 'YESNO', block: 'MORE' },
    { key: 'item_allow_freight', header: 'Freight', kind: 'YESNO', block: 'MORE' },
];
exports.ITC_WORDS = [
    { word: 'Eligible', value: null },
    { word: 'Ineligible', value: 'INELIGIBLE' },
    { word: 'Blocked 17(5)', value: 'BLOCKED_17_5' },
];
exports.FOOD_TYPE_WORDS = [
    { word: 'Veg', value: 'VEG' },
    { word: 'Non-veg', value: 'NON_VEG' },
    { word: 'Not food', value: 'NOT_FOOD' },
];
exports.STOCK_POLICY_ALL_WORDS = {
    NORMAL: 'Normal',
    MAKE_WHEN_SHORT: 'Make when short',
    NO_STOCK: 'No stock',
};
exports.REORDER_TYPE_WORDS = ['Purchase', 'Production'];
function mrpOffKeys(skipMrp) {
    return new Set(skipMrp ? [1, 2, 3].map((n) => exports.PRICE_KEYS.mrp(n)) : []);
}
function offLevelKeys(levels) {
    const out = new Set();
    for (const level of levels.filter((l) => !l.on)) {
        for (const n of [1, 2, 3]) {
            out.add(exports.PRICE_KEYS.price(n, level.slot));
        }
    }
    return out;
}
function allColumns(levels) {
    return [
        ...ITEM_BLOCK,
        ...unitBlock(1, levels),
        ...unitBlock(2, levels),
        ...unitBlock(3, levels),
        ...MORE_UNITS,
        ...MORE_PRICES,
        ...MORE_ITEM,
        ...MORE_EXPIRY_LABEL,
        ...MORE_REORDER,
        ...exports.YESNO_ATTRIBUTES,
    ];
}
function itemColumns(input) {
    const fieldOf = new Map(input.formFields.map((field) => [field.fieldName, field]));
    const off = offLevelKeys(input.levels);
    const mrpOff = mrpOffKeys(input.skipMrp);
    return allColumns(input.levels).map((base) => {
        const field = fieldOf.get(base.formField ?? base.key) ?? null;
        const hiddenOnCard = field !== null && (!field.sectionVisible || !field.fieldVisible);
        const plain = base.header.replace(/\s*\*$/, '');
        const header = hiddenOnCard && base.always ? `${plain} (optional)` : base.header;
        const cardLabel = field && !base.formField ? [field.guiName ?? '', field.secondaryText ?? ''] : [];
        const aliases = [plain, ...(base.aliases ?? []), ...cardLabel, base.key]
            .map((alias) => alias.trim())
            .filter((alias) => alias !== '');
        return {
            key: base.key,
            header,
            aliases: [...new Set(aliases)],
            kind: base.kind,
            maxLength: base.maxLength,
            always: base.always === true,
            mustType: base.key === 'item_name_en',
            required: base.required === true,
            hidden: off.has(base.key) || mrpOff.has(base.key) || (hiddenOnCard && base.always !== true),
        };
    });
}
function itemColumnBlocks(levels) {
    return new Map(allColumns(levels).map((base) => [base.key, base.block]));
}
function gridLead(slots) {
    return [
        'item_name_en',
        'item_group_id',
        'item_default_tax_id',
        'item_hsn_code',
        exports.UNIT_KEYS.unit(1),
        exports.UNIT_KEYS.unit(2),
        exports.UNIT_KEYS.count(2),
        exports.UNIT_KEYS.unit(3),
        exports.UNIT_KEYS.count(3),
        ...[1, 2, 3].flatMap((n) => [exports.PRICE_KEYS.cost(n), ...slots.map((slot) => exports.PRICE_KEYS.price(n, slot)), exports.PRICE_KEYS.mrp(n)]),
    ];
}
function gridColumns(specs, inFile, slots) {
    return (0, import_columns_1.gridColumnsOf)(specs, inFile, gridLead(slots), 'item_name_en');
}
function unitNoOf(key) {
    const match = /^u([123])_/.exec(key);
    return match ? Number(match[1]) : null;
}
exports.OLD_TEMPLATE_HEADERS = ['Base unit', 'Unit 2 holds', 'Unit 3 holds', 'Base weight kg', 'More barcodes'];
function oldTemplateMarker(headers) {
    const markers = new Set(exports.OLD_TEMPLATE_HEADERS.map((header) => (0, import_columns_1.headerKey)(header)));
    for (const header of headers) {
        const key = (0, import_columns_1.headerKey)(header);
        if (key && (markers.has(key) || /w\/o tax$/.test(key))) {
            return header.trim();
        }
    }
    return null;
}
//# sourceMappingURL=item-import.columns.js.map