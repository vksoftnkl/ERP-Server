"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.STATUS_RANK = exports.MAX_SHOWN = void 0;
exports.wordedProblem = wordedProblem;
exports.rowStatusOf = rowStatusOf;
exports.addedOnText = addedOnText;
exports.countRows = countRows;
exports.fileNotes = fileNotes;
exports.applyDtoRefusal = applyDtoRefusal;
const error_wording_1 = require("../error-wording/error-wording");
exports.MAX_SHOWN = 3;
exports.STATUS_RANK = { READY: 0, WARNING: 1, ERROR: 2, DUPLICATE: 3 };
const SEVERITY_STATUS = {
    ERROR: 'ERROR',
    WARNING: 'WARNING',
    DUPLICATE: 'DUPLICATE',
};
function wordedProblem(input) {
    const params = { ...(input.column ? { column: input.column } : {}), ...(input.params ?? {}) };
    const problem = {
        severity: input.severity,
        code: input.code,
        field: input.field ?? null,
        column: input.column ?? null,
        ...(Object.keys(params).length > 0 ? { params } : {}),
    };
    const words = (0, error_wording_1.wordingFor)({ code: input.code, field: input.field ?? undefined, severity: input.severity, params });
    if (words) {
        problem.title = words.title;
        problem.line = words.line;
        problem.todo = words.todo;
    }
    if (input.message) {
        problem.message = input.message;
    }
    return problem;
}
function rowStatusOf(problems, duplicate) {
    if (duplicate) {
        return 'DUPLICATE';
    }
    let status = 'READY';
    for (const problem of problems) {
        const next = SEVERITY_STATUS[problem.severity];
        if (next && exports.STATUS_RANK[next] > exports.STATUS_RANK[status]) {
            status = next;
        }
    }
    return status;
}
function addedOnText(date) {
    if (!date || Number.isNaN(date.getTime())) {
        return '';
    }
    const parts = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Asia/Kolkata',
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
    }).formatToParts(date);
    const part = (type) => parts.find((p) => p.type === type)?.value ?? '';
    return `${part('day')}/${part('month')}/${part('year')}`;
}
function countRows(rows, nameKey) {
    const counts = {
        all: rows.length,
        ready: 0,
        warning: 0,
        duplicate: 0,
        error: 0,
        renamed: 0,
        looksSame: 0,
    };
    for (const row of rows) {
        counts[row.status.toLowerCase()] += 1;
        if (row.filled[nameKey] === 'RENAMED' && (row.status === 'READY' || row.status === 'WARNING')) {
            counts.renamed += 1;
        }
        if (row.looksSame) {
            counts.looksSame += 1;
        }
    }
    return counts;
}
function fileNotes(match, gone, codePrefix, headerOf) {
    return [
        ...match.hidden.map((column) => wordedProblem({ severity: 'NOTE', code: `${codePrefix}_COLUMN_HIDDEN`, column })),
        ...match.unknown.map((column) => wordedProblem({ severity: 'NOTE', code: `${codePrefix}_COLUMN_UNKNOWN`, column })),
        ...gone.map((key) => wordedProblem({ severity: 'NOTE', code: `${codePrefix}_DEFAULT_GONE`, field: key, column: headerOf(key) })),
    ];
}
function applyDtoRefusal(outcome, details, specs, valueInvalidCode) {
    for (const detail of details) {
        const key = detail.field ?? null;
        const header = specs.find((spec) => spec.key === key)?.header ?? key ?? '';
        outcome.problems.push(wordedProblem({
            severity: 'ERROR',
            code: valueInvalidCode,
            field: key,
            column: header,
            params: { value: key ? (outcome.values[key] ?? '') : '' },
        }));
        if (key) {
            outcome.marks[key] = 'ERROR';
        }
    }
    outcome.status = 'ERROR';
    outcome.ticked = false;
    outcome.dto = null;
}
//# sourceMappingURL=import-problems.js.map