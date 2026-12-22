"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.StickerLabelProvider = exports.STICKER_LABEL_FIELDS = exports.STICKER_LABEL_DATASET_NAME = exports.STICKER_LABEL_PROVIDER_CODE = void 0;
exports.blankLabelRow = blankLabelRow;
exports.stickerSampleRows = stickerSampleRows;
const common_1 = require("@nestjs/common");
exports.STICKER_LABEL_PROVIDER_CODE = 'stickers.label';
exports.STICKER_LABEL_DATASET_NAME = 'label';
exports.STICKER_LABEL_FIELDS = [
    { name: 'item_name', group: 'Item', label: 'Item name' },
    { name: 'item_name_ta', group: 'Item', label: 'Item name (Tamil)' },
    { name: 'item_code', group: 'Item', label: 'Item code' },
    { name: 'brand', group: 'Item', label: 'Brand' },
    { name: 'group_name', group: 'Item', label: 'Item group' },
    { name: 'size', group: 'Item', label: 'Size' },
    { name: 'colour', group: 'Item', label: 'Colour' },
    { name: 'model', group: 'Item', label: 'Model' },
    { name: 'unit', group: 'Unit', label: 'Unit' },
    { name: 'barcode', group: 'Unit', label: 'Barcode' },
    { name: 'net_qty', group: 'Unit', label: 'Net qty' },
    { name: 'mrp', group: 'Prices', label: 'MRP' },
    { name: 'price', group: 'Prices', label: 'Our price' },
    { name: 'price_level', group: 'Prices', label: 'Price level' },
    { name: 'saving', group: 'Prices', label: 'Saving (MRP - Our price)' },
    { name: 'unit_price', group: 'Prices', label: 'Unit sale price' },
    { name: 'cost_code', group: 'Prices', label: 'Cost code' },
    { name: 'price_code', group: 'Prices', label: 'Price code' },
    { name: 'batch', group: 'Lot', label: 'Batch' },
    { name: 'packed_on', group: 'Lot', label: 'Packed on' },
    { name: 'use_by', group: 'Lot', label: 'Use by' },
    { name: 'packed_on_text', group: 'Lot', label: 'Packed on (FSSAI format)' },
    { name: 'use_by_text', group: 'Lot', label: 'Use by (FSSAI format)' },
    { name: 'packer_name', group: 'Packer / food', label: 'Packer name' },
    { name: 'packer_address', group: 'Packer / food', label: 'Packer address' },
    { name: 'fssai_no', group: 'Packer / food', label: 'FSSAI no' },
    { name: 'care_phone', group: 'Packer / food', label: 'Customer care phone' },
    { name: 'care_email', group: 'Packer / food', label: 'Customer care email' },
    { name: 'food_mark', group: 'Packer / food', label: 'Food mark (veg / non-veg)' },
    { name: 'label_note', group: 'Packer / food', label: 'Label note' },
    { name: 'branch', group: 'Packer / food', label: 'Branch' },
    { name: 'company', group: 'Packer / food', label: 'Company' },
    { name: 'printed_on', group: 'Print', label: 'Printed on' },
    { name: 'copy_no', group: 'Print', label: 'Copy no' },
    { name: 'copy_count', group: 'Print', label: 'Copies' },
    { name: 'job_no', group: 'Print', label: 'Job no' },
    { name: 'doc_no', group: 'Print', label: 'Document no' },
    { name: 'doc_date', group: 'Print', label: 'Document date' },
    { name: 'supplier_code', group: 'Print', label: 'Supplier code' },
];
function blankLabelRow() {
    return Object.fromEntries(exports.STICKER_LABEL_FIELDS.map((field) => [field.name, null]));
}
const SAMPLE_PACKER = {
    packer_name: 'SAMPLE TRADERS PVT LTD',
    packer_address: '12, Market Road, Coimbatore 641001',
    fssai_no: '12345678901234',
    care_phone: '0422 1234567',
    care_email: 'care@example.com',
    branch: 'SAMPLE',
    company: 'SAMPLE TRADERS',
    printed_on: '25/11/2026 10:30 AM',
    job_no: 'D1-000001',
    doc_no: 'PUR/2026-2027/D8/00001',
    doc_date: '26/11/2026',
    supplier_code: 'SMA',
};
function stickerSampleRows() {
    const base = { ...blankLabelRow(), ...SAMPLE_PACKER };
    return [
        {
            ...base,
            item_name: 'SAMPLE Sugar 1 kg',
            item_name_ta: 'சர்க்கரை 1 கிலோ',
            item_code: 'S0001',
            brand: 'Sample',
            group_name: 'Grocery',
            unit: 'PKT',
            barcode: '8901234567890',
            mrp: 52,
            price: 48,
            price_level: 'RET',
            saving: 4,
            cost_code: 'KH',
            price_code: 'KS',
            batch: 'B2611',
            packed_on: '2026-11-01',
            use_by: '2027-04-30',
            packed_on_text: 'NOV 2026',
            use_by_text: 'APR 2027',
            net_qty: '1 kg',
            unit_price: '0.05 per g',
            food_mark: 'VEG',
            label_note: 'Store in a cool, dry place.',
        },
        {
            ...base,
            item_name: 'SAMPLE Ponni Rice 5 kg',
            item_name_ta: 'பொன்னி அரிசி 5 கிலோ',
            item_code: 'S0002',
            brand: 'Sample',
            group_name: 'Grocery',
            unit: 'BAG',
            barcode: 'R000123',
            mrp: 365,
            price: 340,
            price_level: 'RET',
            saving: 25,
            cost_code: 'CAB',
            price_code: 'CKB',
            batch: 'R2611',
            packed_on: '2026-11-10',
            use_by: '2027-11-09',
            packed_on_text: 'NOV 2026',
            use_by_text: 'NOV 2027',
            net_qty: '5 kg',
            unit_price: '68.00 per kg',
            food_mark: 'VEG',
            label_note: 'Store in a cool, dry place.',
        },
        {
            ...base,
            item_name: 'SAMPLE Groundnut Oil 1 litre',
            item_name_ta: 'கடலை எண்ணெய் 1 லிட்டர்',
            item_code: 'S0003',
            brand: 'Sample',
            group_name: 'Oil',
            unit: 'LTR',
            barcode: '4006381333931',
            mrp: 210,
            price: 196.5,
            price_level: 'RET',
            saving: 13.5,
            cost_code: 'LSH',
            price_code: 'LER',
            batch: 'O2611',
            packed_on: '2026-11-15',
            use_by: '2027-05-14',
            packed_on_text: 'NOV 2026',
            use_by_text: 'MAY 2027',
            net_qty: '1 litre',
            unit_price: '0.20 per ml',
            food_mark: 'VEG',
            label_note: 'Keep away from direct sunlight.',
        },
    ];
}
let StickerLabelProvider = class StickerLabelProvider {
    code = exports.STICKER_LABEL_PROVIDER_CODE;
    label = 'Sticker label (one label line)';
    cardinality = 'one';
    fields = exports.STICKER_LABEL_FIELDS;
    resolve() {
        return Promise.resolve(stickerSampleRows()[0]);
    }
};
exports.StickerLabelProvider = StickerLabelProvider;
exports.StickerLabelProvider = StickerLabelProvider = __decorate([
    (0, common_1.Injectable)()
], StickerLabelProvider);
//# sourceMappingURL=sticker-label.provider.js.map