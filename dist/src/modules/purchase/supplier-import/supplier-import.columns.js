"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.SUPPLIER_GRID_LEAD = exports.SUPPLIER_BANK_COLUMN_KEYS = exports.SUPPLIER_REGIONAL_COLUMNS = exports.SUPPLIER_BASE_COLUMNS = exports.BANK_KEYS = void 0;
exports.isBankKey = isBankKey;
exports.isRegionalKey = isRegionalKey;
exports.supplierColumns = supplierColumns;
exports.gridColumns = gridColumns;
const import_columns_1 = require("../../../common/master-import/import-columns");
exports.BANK_KEYS = {
    bankName: 'lbaBankName',
    accountNo: 'lbaAccountNo',
    ifsc: 'lbaIfscCode',
    holder: 'lbaAccountHolder',
    branch: 'lbaBranchName',
    upi: 'lbaUpiId',
};
const BANK_FORM_FIELD = 'ledgerBankAccount';
exports.SUPPLIER_BASE_COLUMNS = [
    { key: 'supName', header: 'Supplier name', kind: 'TEXT', maxLength: 200, always: true, required: true },
    { key: 'supGstNo', header: 'GSTIN', kind: 'UPPER', maxLength: 15, always: true },
    { key: 'supShort', header: 'Short name', kind: 'TEXT', maxLength: 50 },
    { key: 'supGroupId', header: 'Supplier group', kind: 'LOOKUP', always: true, required: true },
    { key: 'supGstType', header: 'GST type', kind: 'LOOKUP' },
    { key: 'supPurchaseType', header: 'Purchase type', kind: 'LOOKUP' },
    { key: 'supPanNo', header: 'PAN', kind: 'UPPER', maxLength: 10 },
    { key: 'supDrugLiscenceNo', header: 'Drug licence no', kind: 'TEXT', maxLength: 100 },
    { key: 'supIsActive', header: 'Active', kind: 'YESNO' },
    { key: 'supAddr1', header: 'Address 1', kind: 'TEXT', maxLength: 200 },
    { key: 'supAddr2', header: 'Address 2', kind: 'TEXT', maxLength: 200 },
    { key: 'supAddr3', header: 'Address 3', kind: 'TEXT', maxLength: 200 },
    { key: 'supCity', header: 'City', kind: 'TEXT', maxLength: 100 },
    { key: 'supDistrict', header: 'District', kind: 'TEXT', maxLength: 100 },
    { key: 'supStateCode', header: 'State', kind: 'LOOKUP', always: true, required: true },
    { key: 'supPincode', header: 'PIN', kind: 'DIGITS', exactLength: 6 },
    { key: 'supCountry', header: 'Country', kind: 'TEXT', maxLength: 60 },
    { key: 'supTel', header: 'Telephone', kind: 'DIGITS', maxLength: 20 },
    { key: 'supPhone', header: 'Phone', kind: 'DIGITS', maxLength: 20 },
    { key: 'supMailId', header: 'Email', kind: 'TEXT', maxLength: 120 },
    { key: 'supWhatsappNo', header: 'WhatsApp', kind: 'DIGITS', maxLength: 20 },
    { key: 'supWebsiteAddress', header: 'Website', kind: 'TEXT', maxLength: 200 },
    { key: 'supChequePreName', header: 'Cheque pre-name', kind: 'TEXT', maxLength: 200 },
    { key: 'supCreditDays', header: 'Credit days', kind: 'INT' },
    { key: 'supCashDiscPerc', header: 'Cash disc %', kind: 'DECIMAL' },
    { key: exports.BANK_KEYS.bankName, header: 'Bank name', kind: 'TEXT', maxLength: 200, formField: BANK_FORM_FIELD, ownHeader: true },
    { key: exports.BANK_KEYS.accountNo, header: 'Account no', kind: 'TEXT', maxLength: 50, formField: BANK_FORM_FIELD, ownHeader: true },
    { key: exports.BANK_KEYS.ifsc, header: 'IFSC', kind: 'UPPER', exactLength: 11, formField: BANK_FORM_FIELD, ownHeader: true },
    { key: exports.BANK_KEYS.holder, header: 'Account holder', kind: 'TEXT', maxLength: 200, formField: BANK_FORM_FIELD, ownHeader: true },
    { key: exports.BANK_KEYS.branch, header: 'Bank branch', kind: 'TEXT', maxLength: 200, formField: BANK_FORM_FIELD, ownHeader: true },
    { key: exports.BANK_KEYS.upi, header: 'UPI ID', kind: 'TEXT', maxLength: 100, formField: BANK_FORM_FIELD, ownHeader: true },
    { key: 'supNotes', header: 'Notes', kind: 'TEXT', maxLength: 250 },
    { key: 'supMsmeCategory', header: 'MSME category', kind: 'LOOKUP' },
    { key: 'supMsmeActivity', header: 'MSME activity', kind: 'LOOKUP' },
    { key: 'supMsmeAgreement', header: 'Written agreement', kind: 'YESNO' },
    { key: 'supMsmeAgreedDays', header: 'Agreed days', kind: 'INT' },
    { key: 'supDrugLicenceExpiry', header: 'Drug licence valid to', kind: 'DATE' },
    { key: 'supFssaiNo', header: 'FSSAI no', kind: 'TEXT', maxLength: 20 },
    { key: 'supFssaiValidTo', header: 'FSSAI valid to', kind: 'DATE' },
    { key: 'supShowNotesOnEntry', header: 'Show notes on entry', kind: 'YESNO' },
    { key: 'supIsImport', header: 'Import / overseas', kind: 'YESNO' },
];
exports.SUPPLIER_REGIONAL_COLUMNS = [
    { key: 'supRegionName', header: 'Regional Name', kind: 'TEXT', maxLength: 200 },
    { key: 'supRegionAddr1', header: 'Address 1', kind: 'TEXT', maxLength: 200 },
    { key: 'supRegionAddr2', header: 'Address 2', kind: 'TEXT', maxLength: 200 },
    { key: 'supRegionAddr3', header: 'Address 3', kind: 'TEXT', maxLength: 200 },
    { key: 'supRegionCity', header: 'City', kind: 'TEXT', maxLength: 100 },
    { key: 'supRegionDistrict', header: 'District', kind: 'TEXT', maxLength: 100 },
    { key: 'supRegionStateName', header: 'State', kind: 'TEXT', maxLength: 100 },
    { key: 'supRegionCountry', header: 'Country', kind: 'TEXT', maxLength: 60 },
];
exports.SUPPLIER_BANK_COLUMN_KEYS = Object.values(exports.BANK_KEYS);
const BANK_KEY_SET = new Set(exports.SUPPLIER_BANK_COLUMN_KEYS);
function isBankKey(key) {
    return BANK_KEY_SET.has(key);
}
const REGIONAL_KEYS = new Set(exports.SUPPLIER_REGIONAL_COLUMNS.map((column) => column.key));
function isRegionalKey(key) {
    return REGIONAL_KEYS.has(key);
}
const BASE_BY_FIELD = new Map();
for (const column of exports.SUPPLIER_BASE_COLUMNS) {
    const field = column.formField ?? column.key;
    BASE_BY_FIELD.set(field, [...(BASE_BY_FIELD.get(field) ?? []), column]);
}
exports.SUPPLIER_GRID_LEAD = ['supName', 'supPhone', 'supGstNo', 'supGstType', 'supStateCode', 'supGroupId', 'supCity'];
function supplierColumns(formFields) {
    const out = [];
    const seen = new Set();
    const add = (base, field) => {
        if (seen.has(base.key)) {
            return;
        }
        seen.add(base.key);
        const hiddenOnCard = field !== null && (!field.sectionVisible || !field.fieldVisible);
        const label = (base.ownHeader ? '' : field?.secondaryText?.trim()) || base.header;
        const header = hiddenOnCard && base.always ? `${label} (optional)` : label;
        const aliases = [
            base.header,
            base.ownHeader ? '' : (field?.guiName ?? ''),
            base.ownHeader ? '' : (field?.secondaryText ?? ''),
            base.key,
        ].filter((alias) => alias.trim() !== '');
        out.push({
            key: base.key,
            header,
            aliases: [...new Set(aliases)],
            kind: base.kind,
            maxLength: base.maxLength,
            exactLength: base.exactLength,
            always: base.always === true,
            mustType: base.key === 'supName',
            required: base.required === true,
            hidden: hiddenOnCard && base.always !== true,
        });
    };
    add(exports.SUPPLIER_BASE_COLUMNS[0], null);
    for (const field of formFields) {
        for (const base of BASE_BY_FIELD.get(field.fieldName) ?? []) {
            add(base, field);
        }
    }
    for (const base of exports.SUPPLIER_BASE_COLUMNS) {
        add(base, null);
    }
    const taken = (0, import_columns_1.takenHeaderKeys)(out);
    const fieldOf = new Map(formFields.map((field) => [field.fieldName, field]));
    for (const base of exports.SUPPLIER_REGIONAL_COLUMNS) {
        const field = fieldOf.get(base.key) ?? null;
        const hiddenOnCard = field !== null && (!field.sectionVisible || !field.fieldVisible);
        const label = field?.secondaryText?.trim() || field?.guiName?.trim() || base.header;
        const names = [label, field?.guiName ?? '', field?.secondaryText ?? '', base.header, `Regional ${base.header}`]
            .map((name) => name.trim())
            .filter((name) => name !== '')
            .map((name) => (0, import_columns_1.regionalHeader)(name, taken));
        out.push({
            key: base.key,
            header: (0, import_columns_1.regionalHeader)(label, taken),
            aliases: [...new Set([...names, base.key])],
            kind: base.kind,
            maxLength: base.maxLength,
            always: false,
            mustType: false,
            required: false,
            hidden: hiddenOnCard,
        });
    }
    return out;
}
function gridColumns(specs, inFile) {
    return (0, import_columns_1.gridColumnsOf)(specs, inFile, exports.SUPPLIER_GRID_LEAD, 'supName');
}
//# sourceMappingURL=supplier-import.columns.js.map