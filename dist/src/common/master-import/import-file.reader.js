"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.IMPORT_MAX_ROWS = exports.IMPORT_MAX_UNZIPPED_BYTES = exports.IMPORT_MULTER_MAX_BYTES = exports.IMPORT_MAX_BYTES = void 0;
exports.headerRowOf = headerRowOf;
exports.fileHashOf = fileHashOf;
exports.sniffFileType = sniffFileType;
exports.zipEntries = zipEntries;
exports.zipUnpackedSize = zipUnpackedSize;
exports.zipInflatesWithin = zipInflatesWithin;
exports.assertUpload = assertUpload;
exports.rawOfExcelValue = rawOfExcelValue;
exports.readImportFile = readImportFile;
const node_crypto_1 = require("node:crypto");
const node_zlib_1 = require("node:zlib");
const ExcelJS = require("exceljs");
const csv_helper_1 = require("../../modules/stocks/stock-voucher/csv.helper");
const module_shared_utils_1 = require("../utils/module-shared.utils");
exports.IMPORT_MAX_BYTES = 5 * 1024 * 1024;
exports.IMPORT_MULTER_MAX_BYTES = 6 * 1024 * 1024;
exports.IMPORT_MAX_UNZIPPED_BYTES = 50 * 1024 * 1024;
exports.IMPORT_MAX_ROWS = 2000;
function headerRowOf(options, row2) {
    return options.headerRows === 2 && options.isDataSheet !== undefined && options.isDataSheet(row2()) ? 2 : 1;
}
function fileHashOf(buffer) {
    return (0, node_crypto_1.createHash)('sha256').update(buffer).digest('hex');
}
function refuse(status, code, message, field = 'file', params) {
    const detail = { field, code, message, ...(params ? { params } : {}) };
    if (status === 400) {
        (0, module_shared_utils_1.throwBadRequest)('Import file refused', [detail]);
    }
    (0, module_shared_utils_1.throwUnprocessable)('Import file refused', [detail]);
}
const ZIP_SIGNATURE = Buffer.from([0x50, 0x4b, 0x03, 0x04]);
const OLE_SIGNATURE = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
function sniffFileType(buffer, fileName) {
    if (buffer.length >= 4 && buffer.subarray(0, 4).equals(ZIP_SIGNATURE)) {
        return 'XLSX';
    }
    if (buffer.length >= 8 && buffer.subarray(0, 8).equals(OLE_SIGNATURE)) {
        return 'OLE';
    }
    if (/\.csv$/i.test(fileName ?? '') && !buffer.includes(0)) {
        return 'CSV';
    }
    return null;
}
function zipEntries(buffer) {
    const EOCD = 0x06054b50;
    const CEN = 0x02014b50;
    const start = Math.max(0, buffer.length - 22 - 0xffff);
    let eocd = -1;
    for (let at = buffer.length - 22; at >= start; at -= 1) {
        if (buffer.readUInt32LE(at) === EOCD) {
            eocd = at;
            break;
        }
    }
    if (eocd < 0) {
        return null;
    }
    const count = buffer.readUInt16LE(eocd + 10);
    const dirSize = buffer.readUInt32LE(eocd + 12);
    const dirOffset = buffer.readUInt32LE(eocd + 16);
    if (count === 0xffff || dirOffset === 0xffffffff || dirOffset + dirSize > buffer.length) {
        return null;
    }
    const entries = [];
    let at = dirOffset;
    for (let i = 0; i < count; i += 1) {
        if (at + 46 > buffer.length || buffer.readUInt32LE(at) !== CEN) {
            return null;
        }
        const entry = {
            method: buffer.readUInt16LE(at + 10),
            compressedSize: buffer.readUInt32LE(at + 20),
            declaredSize: buffer.readUInt32LE(at + 24),
            localOffset: buffer.readUInt32LE(at + 42),
        };
        if (entry.declaredSize === 0xffffffff || entry.compressedSize === 0xffffffff || entry.localOffset === 0xffffffff) {
            return null;
        }
        entries.push(entry);
        at += 46 + buffer.readUInt16LE(at + 28) + buffer.readUInt16LE(at + 30) + buffer.readUInt16LE(at + 32);
    }
    return entries;
}
function zipUnpackedSize(buffer) {
    const entries = zipEntries(buffer);
    return entries === null ? null : entries.reduce((total, entry) => total + entry.declaredSize, 0);
}
function zipInflatesWithin(buffer, budget) {
    const entries = zipEntries(buffer);
    if (entries === null) {
        return false;
    }
    const LOC = 0x04034b50;
    let left = budget;
    for (const entry of entries) {
        const at = entry.localOffset;
        if (at + 30 > buffer.length || buffer.readUInt32LE(at) !== LOC) {
            return false;
        }
        const dataStart = at + 30 + buffer.readUInt16LE(at + 26) + buffer.readUInt16LE(at + 28);
        const dataEnd = dataStart + entry.compressedSize;
        if (dataEnd > buffer.length) {
            return false;
        }
        let size;
        if (entry.method === 0) {
            size = entry.compressedSize;
        }
        else if (entry.method === 8) {
            try {
                const maxOutputLength = Math.max(left, 1);
                size = (0, node_zlib_1.inflateRawSync)(buffer.subarray(dataStart, dataEnd), { maxOutputLength }).length;
            }
            catch {
                return false;
            }
        }
        else {
            return false;
        }
        left -= size;
        if (left < 0) {
            return false;
        }
    }
    return true;
}
function assertUpload(upload, codePrefix) {
    if (!upload?.buffer?.length) {
        refuse(400, `${codePrefix}_FILE_MISSING`, 'Attach the file as the "file" part of the form');
    }
    if (upload.buffer.length > exports.IMPORT_MAX_BYTES) {
        const sizeMb = (upload.buffer.length / 1024 / 1024).toFixed(1);
        refuse(422, `${codePrefix}_FILE_TOO_BIG`, `The file is ${sizeMb} MB; the limit is 5 MB`, 'file', {
            sizeMb,
        });
    }
    return upload.buffer;
}
function rawOfExcelValue(value) {
    if (value === null || value === undefined) {
        return null;
    }
    if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
        return value;
    }
    if (value instanceof Date) {
        return value;
    }
    if (typeof value === 'object') {
        if ('richText' in value && Array.isArray(value.richText)) {
            return value.richText.map((part) => part.text).join('');
        }
        if ('result' in value) {
            return rawOfExcelValue(value.result ?? null);
        }
        if ('formula' in value || 'sharedFormula' in value) {
            return null;
        }
        if ('text' in value && typeof value.text === 'string') {
            return value.text;
        }
        if ('error' in value) {
            return null;
        }
    }
    return null;
}
function isBlank(raw) {
    return raw === null || (typeof raw === 'string' && raw.trim() === '');
}
function headerText(raw) {
    if (raw === null) {
        return '';
    }
    return raw instanceof Date ? raw.toISOString().slice(0, 10) : String(raw).trim();
}
function capRows(rows, options, sheet, sheets) {
    const limit = options.maxRows ?? exports.IMPORT_MAX_ROWS;
    if (rows.length > limit) {
        refuse(422, `${options.codePrefix}_TOO_MANY_ROWS`, `The sheet has ${rows.length} data rows; one file takes up to ${limit}`, 'file', { rows: String(rows.length), limit: String(limit), sheet, sheets });
    }
}
function headersOf(worksheet, rowNumber = 1) {
    const headers = [];
    worksheet.getRow(rowNumber).eachCell({ includeEmpty: false }, (cell, colNumber) => {
        headers[colNumber - 1] = headerText(rawOfExcelValue(cell.value));
    });
    for (let i = 0; i < headers.length; i += 1) {
        headers[i] ??= '';
    }
    return headers;
}
async function readXlsx(buffer, options) {
    const unpacked = zipUnpackedSize(buffer);
    if (unpacked === null || unpacked > exports.IMPORT_MAX_UNZIPPED_BYTES || !zipInflatesWithin(buffer, exports.IMPORT_MAX_UNZIPPED_BYTES)) {
        refuse(422, `${options.codePrefix}_FILE_UNREADABLE`, 'The workbook could not be opened (or unzips to more than 50 MB)');
    }
    const workbook = new ExcelJS.Workbook();
    try {
        await workbook.xlsx.load(buffer);
    }
    catch {
        refuse(422, `${options.codePrefix}_FILE_UNREADABLE`, 'The workbook could not be opened');
    }
    const sheets = workbook.worksheets.map((ws) => ws.name);
    if (sheets.length === 0) {
        refuse(422, `${options.codePrefix}_FILE_UNREADABLE`, 'The workbook has no sheet');
    }
    const asked = (options.sheet ?? '').trim();
    let worksheet;
    if (asked) {
        worksheet = workbook.worksheets.find((ws) => ws.name === asked) ??
            workbook.worksheets.find((ws) => ws.name.trim().toLowerCase() === asked.toLowerCase());
        if (!worksheet) {
            refuse(422, `${options.codePrefix}_SHEET_NOT_FOUND`, `The workbook has no sheet "${asked}"`, 'sheet', {
                sheet: asked,
                sheets,
            });
        }
    }
    else {
        const isDataSheet = options.isDataSheet;
        const looksLikeData = (ws) => isDataSheet !== undefined && (isDataSheet(headersOf(ws)) || (options.headerRows === 2 && isDataSheet(headersOf(ws, 2))));
        worksheet =
            workbook.worksheets.find((ws) => ws.name.trim().toLowerCase() === options.defaultSheet.toLowerCase()) ??
                (isDataSheet ? workbook.worksheets.find(looksLikeData) : undefined) ??
                workbook.worksheets[0];
    }
    const picked = worksheet;
    const headerRow = headerRowOf(options, () => headersOf(picked, 2));
    const headers = headersOf(worksheet, headerRow);
    const rows = [];
    worksheet.eachRow({ includeEmpty: false }, (row, rowNumber) => {
        if (rowNumber <= headerRow) {
            return;
        }
        const cells = new Map();
        row.eachCell({ includeEmpty: false }, (cell, colNumber) => {
            const raw = rawOfExcelValue(cell.value);
            if (!isBlank(raw)) {
                cells.set(colNumber - 1, raw);
            }
        });
        if (cells.size > 0) {
            rows.push({ rowNo: rowNumber, cells });
        }
    });
    capRows(rows, options, worksheet.name, sheets);
    return {
        fileType: 'XLSX',
        sheets,
        sheet: worksheet.name,
        headers,
        rows,
        ...(options.headerRows === 2 ? { headerRow } : {}),
    };
}
function readCsvFile(buffer, fileName, options) {
    let text;
    try {
        text = new TextDecoder('utf-8', { fatal: true }).decode(buffer);
    }
    catch {
        refuse(422, `${options.codePrefix}_CSV_NOT_UTF8`, 'The CSV file is not UTF-8');
    }
    const records = (0, csv_helper_1.parseCsv)(text);
    const headerRow = headerRowOf(options, () => (records[1] ?? []).map((cell) => cell.trim()));
    const headers = (records[headerRow - 1] ?? []).map((cell) => cell.trim());
    const rows = [];
    for (let i = headerRow; i < records.length; i += 1) {
        const cells = new Map();
        records[i].forEach((cell, index) => {
            if (cell.trim() !== '') {
                cells.set(index, cell);
            }
        });
        if (cells.size > 0) {
            rows.push({ rowNo: i + 1, cells });
        }
    }
    const sheet = (fileName.replace(/\.[^.]*$/, '') || 'CSV').slice(0, 255);
    capRows(rows, options, sheet, [sheet]);
    return { fileType: 'CSV', sheets: [sheet], sheet, headers, rows, ...(options.headerRows === 2 ? { headerRow } : {}) };
}
async function readImportFile(upload, options) {
    const buffer = assertUpload(upload, options.codePrefix);
    const fileName = (upload?.originalname ?? '').trim() || 'import';
    const type = sniffFileType(buffer, fileName);
    if (type === 'OLE' && /\.xlsx$/i.test(fileName)) {
        refuse(422, `${options.codePrefix}_FILE_UNREADABLE`, 'The workbook is protected with a password');
    }
    if (type !== 'XLSX' && type !== 'CSV') {
        refuse(422, `${options.codePrefix}_FILE_TYPE`, 'Only .xlsx and .csv files can be read');
    }
    const sheet = type === 'XLSX' ? await readXlsx(buffer, options) : readCsvFile(buffer, fileName, options);
    return { sheet, buffer, fileName, fileHash: fileHashOf(buffer) };
}
//# sourceMappingURL=import-file.reader.js.map