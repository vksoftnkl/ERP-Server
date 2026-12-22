"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.PROBLEM_FILE_LEAD = exports.TEMPLATE_DATA_ROWS = void 0;
exports.writeImportWorkbook = writeImportWorkbook;
exports.problemFileRows = problemFileRows;
const ExcelJS = require("exceljs");
const import_cells_1 = require("./import-cells");
exports.TEMPLATE_DATA_ROWS = 2000;
const HEADER_FILL = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFD9D9D9' } };
function columnLetter(index) {
    let n = index + 1;
    let out = '';
    while (n > 0) {
        const rem = (n - 1) % 26;
        out = String.fromCharCode(65 + rem) + out;
        n = Math.floor((n - 1) / 26);
    }
    return out;
}
function writeBands(data, spec, leadCount) {
    const bandRow = data.getRow(1);
    bandRow.height = 22;
    data.getRow(2).height = 45;
    for (const band of spec.bands ?? []) {
        const first = leadCount + band.from + 1;
        const last = leadCount + band.to + 1;
        if (band.to < band.from || first < 1) {
            continue;
        }
        if (last > first) {
            data.mergeCells(1, first, 1, last);
        }
        const cell = bandRow.getCell(first);
        cell.value = band.title;
        cell.font = { bold: true, ...(band.color ? { color: { argb: band.color } } : {}) };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: band.fill } };
        cell.alignment = { vertical: 'middle', horizontal: 'left' };
    }
}
async function writeImportWorkbook(spec) {
    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'NexERP';
    workbook.created = new Date();
    const lead = spec.lead ?? [];
    const banded = (spec.bands?.length ?? 0) > 0;
    const nameRow = banded ? 2 : 1;
    const frozen = banded || spec.freezeColumns
        ? { state: 'frozen', ySplit: nameRow, ...(spec.freezeColumns ? { xSplit: lead.length + spec.freezeColumns } : {}) }
        : { state: 'frozen', ySplit: 1 };
    const data = workbook.addWorksheet(spec.sheetName, { views: [frozen] });
    const headers = [...lead, ...spec.columns.map((column) => column.header)];
    const headerRow = data.getRow(nameRow);
    headers.forEach((header, index) => {
        const cell = headerRow.getCell(index + 1);
        cell.value = header;
        cell.font = { bold: true };
        const column = index >= lead.length ? spec.columns[index - lead.length] : null;
        if (column?.fill) {
            cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: column.fill } };
        }
        else if (column?.shaded) {
            cell.fill = HEADER_FILL;
        }
        if (banded) {
            cell.alignment = { wrapText: true, vertical: 'middle' };
        }
    });
    if (banded) {
        writeBands(data, spec, lead.length);
    }
    headers.forEach((header, index) => {
        const column = index >= lead.length ? spec.columns[index - lead.length] : null;
        const width = column?.width ?? Math.min(40, Math.max(12, header.length + 4));
        data.getColumn(index + 1).width = index < lead.length && index === 0 ? 50 : width;
        if (column?.textFormat) {
            data.getColumn(index + 1).numFmt = '@';
        }
    });
    if (spec.collapsed) {
        for (let index = spec.collapsed.from; index <= spec.collapsed.to; index += 1) {
            const column = data.getColumn(lead.length + index + 1);
            column.outlineLevel = 1;
            column.hidden = true;
        }
        data.properties.outlineLevelCol = 1;
        if (spec.collapsed.note) {
            const noteCell = data.getRow(1).getCell(lead.length + spec.collapsed.to + 2);
            noteCell.value = spec.collapsed.note;
            noteCell.font = { bold: true, italic: true, color: { argb: 'FF4B5563' } };
        }
    }
    (spec.rows ?? []).forEach((values, rowIndex) => {
        const row = data.getRow(rowIndex + nameRow + 1);
        values.forEach((value, index) => {
            if (value !== null && value !== '') {
                const column = index >= lead.length ? spec.columns[index - lead.length] : null;
                row.getCell(index + 1).value =
                    column?.textFormat && typeof value === 'number' ? String(value) : value;
            }
        });
    });
    if (spec.howTo) {
        const howTo = workbook.addWorksheet(spec.howTo.sheetName);
        for (const line of spec.howTo.intro ?? []) {
            howTo.addRow([line]);
        }
        howTo.addRow(spec.howTo.headers).font = { bold: true };
        for (const row of spec.howTo.rows) {
            howTo.addRow(row);
        }
        howTo.columns.forEach((column, index) => {
            column.width = [28, 12, 60, 36][index] ?? 20;
        });
    }
    if (spec.lists) {
        const listSheet = workbook.addWorksheet(spec.lists.sheetName);
        const lastDataRow = Math.max(spec.dataRows ?? exports.TEMPLATE_DATA_ROWS, (spec.rows ?? []).length) + nameRow;
        spec.lists.lists.forEach((list, listIndex) => {
            const letter = columnLetter(listIndex);
            listSheet.getCell(`${letter}1`).value = list.name;
            listSheet.getCell(`${letter}1`).font = { bold: true };
            list.values.forEach((value, index) => {
                listSheet.getCell(`${letter}${index + 2}`).value = value;
            });
            listSheet.getColumn(listIndex + 1).width = Math.min(40, Math.max(14, list.name.length + 4));
            if (list.values.length === 0) {
                return;
            }
            const sheetRef = `'${spec.lists.sheetName.replace(/'/g, "''")}'`;
            const range = `${sheetRef}!$${letter}$2:$${letter}$${list.values.length + 1}`;
            spec.columns.forEach((column, index) => {
                if (column.listName !== list.name) {
                    return;
                }
                const target = columnLetter(lead.length + index);
                data.dataValidations.add(`${target}${nameRow + 1}:${target}${lastDataRow}`, {
                    type: 'list',
                    allowBlank: true,
                    formulae: [range],
                    showErrorMessage: true,
                    errorStyle: 'warning',
                    errorTitle: column.header,
                    error: 'This is not in the list. It will be checked when the file is imported.',
                });
            });
        });
        await listSheet.protect('', {});
    }
    const bytes = await workbook.xlsx.writeBuffer();
    return Buffer.from(bytes);
}
exports.PROBLEM_FILE_LEAD = ['Problem', 'Row'];
function problemFileRows(problems, sheet, byIndex, columns) {
    const byRow = new Map(sheet.rows.map((row) => [row.rowNo, row]));
    const indexOf = new Map([...byIndex].map(([index, spec]) => [spec.key, index]));
    return [...problems]
        .sort((a, b) => a.rowNo - b.rowNo)
        .map((problem) => {
        const sheetRow = byRow.get(problem.rowNo);
        return [
            problem.text,
            problem.rowNo,
            ...columns.map((spec) => {
                const index = indexOf.get(spec.key);
                const raw = index === undefined ? null : (sheetRow?.cells.get(index) ?? null);
                return raw === null ? null : raw instanceof Date ? raw : spec.kind === 'DIGITS' ? (0, import_cells_1.cellShown)(raw) : raw;
            }),
        ];
    });
}
//# sourceMappingURL=import-workbook.writer.js.map