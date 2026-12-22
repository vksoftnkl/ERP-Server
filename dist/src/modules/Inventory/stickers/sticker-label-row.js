"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.labelRunBinds = labelRunBinds;
exports.labelRow = labelRow;
const sticker_label_provider_1 = require("../../settings/print-render/data/providers/sticker-label.provider");
const sticker_rules_1 = require("./sticker.rules");
function labelRunBinds(line, priceLevel) {
    return {
        itemId: line.itemId ?? null,
        unitId: line.unitId ?? null,
        lotId: line.lotId ?? null,
        batchNo: line.batchNo ?? null,
        priceLevel: priceLevel ?? null,
    };
}
function labelRow(line, shop, job, doc = null, pack = null) {
    return {
        ...(0, sticker_label_provider_1.blankLabelRow)(),
        item_name: line.itemName,
        item_name_ta: line.itemNameTa,
        item_code: line.itemCode,
        brand: line.brand,
        group_name: line.groupName,
        size: line.size,
        colour: line.colour,
        model: line.model,
        unit: line.unitName,
        barcode: line.barcode,
        mrp: (0, sticker_rules_1.money)(line.mrp),
        price: (0, sticker_rules_1.money)(line.price),
        price_level: line.priceLevel,
        saving: (0, sticker_rules_1.money)((0, sticker_rules_1.savingOf)(line.mrp, line.price)),
        cost_code: line.costCode,
        price_code: line.priceCode,
        batch: line.batchNo,
        packed_on: line.mfgDate,
        use_by: line.expiryDate,
        packer_name: shop.legalName ?? shop.companyName,
        packer_address: shop.branchAddress,
        fssai_no: shop.branchFssai ?? shop.companyFssai,
        care_phone: shop.carePhone,
        care_email: shop.careEmail,
        branch: shop.branchShort ?? shop.branchName,
        company: shop.companyName,
        printed_on: (0, sticker_rules_1.istDateTimeText)(job.printedOn),
        job_no: job.jobNo,
        doc_no: doc?.docNo ?? null,
        doc_date: doc?.docDate ?? null,
        supplier_code: line.supplierCode ?? null,
        ...(pack ?? {}),
    };
}
//# sourceMappingURL=sticker-label-row.js.map