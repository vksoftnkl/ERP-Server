"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.rowList = rowList;
exports.parseProblemRows = parseProblemRows;
exports.parseProblemsOrRefuse = parseProblemsOrRefuse;
exports.problemsOfRefusal = problemsOfRefusal;
exports.assertBatch = assertBatch;
exports.assertSameFile = assertSameFile;
exports.hasNameColumn = hasNameColumn;
exports.matchOrRefuse = matchOrRefuse;
exports.assertHasRows = assertHasRows;
exports.validateImportDto = validateImportDto;
const common_1 = require("@nestjs/common");
const error_wording_1 = require("../error-wording/error-wording");
const module_shared_utils_1 = require("../utils/module-shared.utils");
const request_payload_validation_util_1 = require("../utils/request-payload-validation.util");
const import_columns_1 = require("./import-columns");
const import_file_reader_1 = require("./import-file.reader");
const import_problems_1 = require("./import-problems");
function rowList(text) {
    const out = [];
    for (const part of (text ?? '').split(',')) {
        const trimmed = part.trim();
        if (trimmed && /^\d+$/.test(trimmed)) {
            const n = Number.parseInt(trimmed, 10);
            if (!out.includes(n)) {
                out.push(n);
            }
        }
    }
    return out;
}
function parseProblemRows(text, maxRows = import_file_reader_1.IMPORT_MAX_ROWS) {
    if (!text) {
        return null;
    }
    let parsed;
    try {
        parsed = JSON.parse(text);
    }
    catch {
        return null;
    }
    if (!Array.isArray(parsed) || parsed.length === 0 || parsed.length > maxRows) {
        return null;
    }
    const out = [];
    for (const item of parsed) {
        if (!item ||
            typeof item !== 'object' ||
            !Number.isInteger(item.rowNo) ||
            typeof item.text !== 'string') {
            return null;
        }
        out.push({ rowNo: item.rowNo, text: item.text });
    }
    return out;
}
function parseProblemsOrRefuse(text, codePrefix, maxRows = import_file_reader_1.IMPORT_MAX_ROWS) {
    const problems = parseProblemRows(text, maxRows);
    if (!problems) {
        (0, module_shared_utils_1.throwBadRequest)('Problem rows refused', [
            {
                field: 'problems',
                code: `${codePrefix}_PROBLEMS_INVALID`,
                message: `problems must be JSON [{ "rowNo": <int>, "text": "…" }] with 1–${maxRows} items`,
            },
        ]);
    }
    return problems;
}
function problemsOfRefusal(error, specs, codes) {
    const body = error.getResponse();
    const errors = typeof body === 'object' && body !== null && Array.isArray(body.errors)
        ? (body.errors)
        : [];
    if (errors.length === 0) {
        return [(0, import_problems_1.wordedProblem)({ severity: 'ERROR', code: codes.rowFailedCode, message: error.message })];
    }
    return errors.map((detail) => {
        const code = typeof detail.code === 'string' ? detail.code : codes.rowFailedCode;
        const field = typeof detail.field === 'string' ? detail.field : null;
        const column = specs.find((spec) => spec.key === field)?.header ?? null;
        const params = detail.params && typeof detail.params === 'object'
            ? Object.fromEntries(Object.entries(detail.params)
                .filter(([, value]) => value !== null && value !== undefined)
                .map(([key, value]) => [key, String(value)]))
            : undefined;
        const problem = {
            severity: 'ERROR',
            code,
            field,
            column,
            ...(params ? { params } : {}),
        };
        const words = (0, error_wording_1.wordingFor)(code === codes.nameExistsCode ? { ...detail, offer: 'no' } : detail);
        if (words) {
            problem.title = words.title;
            problem.line = words.line;
            problem.todo = words.todo;
        }
        return problem;
    });
}
function assertBatch(wanted, codePrefix, max) {
    if (wanted.length === 0) {
        (0, module_shared_utils_1.throwBadRequest)('No rows to import', [
            { field: 'rows', code: `${codePrefix}_ROWS_MISSING`, message: 'rows lists no row number' },
        ]);
    }
    if (wanted.length > max) {
        (0, module_shared_utils_1.throwBadRequest)('Too many rows at once', [
            {
                field: 'rows',
                code: `${codePrefix}_BATCH_TOO_BIG`,
                message: `rows lists ${wanted.length} rows; one call takes up to ${max}`,
            },
        ]);
    }
}
function assertSameFile(hash, sent, sheet, rowNos, codePrefix) {
    const rows = new Set(sheet.rows.map((row) => row.rowNo));
    const stray = rowNos.find((rowNo) => !rows.has(rowNo));
    if (hash.toLowerCase() !== sent.toLowerCase() || stray !== undefined) {
        (0, module_shared_utils_1.throwConflict)('File changed', [
            {
                field: hash.toLowerCase() !== sent.toLowerCase() ? 'fileHash' : 'rows',
                code: `${codePrefix}_FILE_CHANGED`,
                message: hash.toLowerCase() !== sent.toLowerCase()
                    ? 'The file is not the one that was checked (fileHash differs)'
                    : `Row ${stray} is not a data row of the sheet`,
            },
        ]);
    }
}
function hasNameColumn(specs, nameKey) {
    return (headers) => (0, import_columns_1.matchHeaders)(headers, specs).found.has(nameKey);
}
function sheetParams(sheet) {
    return { sheet: sheet.sheet, sheets: sheet.sheets };
}
function matchOrRefuse(sheet, specs, name) {
    const match = (0, import_columns_1.matchHeaders)(sheet.headers, specs);
    if (match.twice !== null) {
        (0, module_shared_utils_1.throwUnprocessable)('Import file refused', [
            {
                field: 'file',
                code: `${name.codePrefix}_HEADER_TWICE`,
                message: `Two columns are both "${match.twice}"`,
                params: { column: match.twice, ...sheetParams(sheet) },
            },
        ]);
    }
    if (!match.found.has(name.key)) {
        (0, module_shared_utils_1.throwUnprocessable)('Import file refused', [
            {
                field: 'file',
                code: `${name.codePrefix}_NO_NAME_COLUMN`,
                message: sheet.headerRow === undefined ? `Row 1 has no ${name.header} column` : `Rows 1 and 2 have no ${name.header} column`,
                params: sheetParams(sheet),
            },
        ]);
    }
    return match;
}
function assertHasRows(sheet, codePrefix) {
    if (sheet.rows.length === 0) {
        (0, module_shared_utils_1.throwUnprocessable)('Import file refused', [
            {
                field: 'file',
                code: `${codePrefix}_NO_ROWS`,
                message: 'The sheet has no data row under the header',
                params: sheetParams(sheet),
            },
        ]);
    }
}
async function validateImportDto(dto, cls) {
    try {
        return { dto: await (0, request_payload_validation_util_1.validateDto)(dto, cls) };
    }
    catch (error) {
        if (error instanceof common_1.BadRequestException) {
            const body = error.getResponse();
            return { details: Array.isArray(body.errors) && body.errors.length > 0 ? body.errors : [{ field: null }] };
        }
        throw error;
    }
}
//# sourceMappingURL=import-request.js.map