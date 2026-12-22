"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.AiQueryRunner = void 0;
exports.expandAiSql = expandAiSql;
exports.maskQuoted = maskQuoted;
exports.pgErrorReason = pgErrorReason;
exports.mapRunError = mapRunError;
exports.fieldKind = fieldKind;
exports.istDateTime = istDateTime;
exports.cellText = cellText;
exports.buildColumns = buildColumns;
exports.sumTotals = sumTotals;
exports.assertResultSize = assertResultSize;
const common_1 = require("@nestjs/common");
const client_1 = require("@prisma/client");
const libpg_query_1 = require("libpg-query");
const pg_service_1 = require("../../database/pg/pg.service");
const ai_report_constants_1 = require("./ai-report.constants");
const ai_report_errors_1 = require("./ai-report.errors");
const ai_sql_access_1 = require("./ai-sql-access");
const ai_sql_guard_1 = require("./ai-sql-guard");
const catalogue_1 = require("./catalogue/catalogue");
function expandAiSql(sql, pass) {
    const ctes = [
        `${ai_report_constants_1.AI_PARAMS_CTE} AS NOT MATERIALIZED (SELECT $1::uuid AS company_id, $2::uuid[] AS branch_ids, $3::date AS today)`,
    ];
    for (const name of pass.views) {
        const view = (0, catalogue_1.aiViewByName)(name);
        if (!view)
            throw new ai_report_errors_1.AiReportError(ai_report_errors_1.AIR_ERR.QUERY_REFUSED, `${name} is not a report view`, {
                params: { reason: `${name} is not a report view` },
            });
        ctes.push(`${view.name} AS NOT MATERIALIZED (${view.sql()}\n)`);
    }
    const head = `WITH ${ctes.join(',\n')}`;
    return pass.hasOwnWith
        ? `${head},\n${sql.slice(pass.afterWithOffset).trimStart()}`
        : `${head}\n${sql}`;
}
function assertOneSelect(text) {
    let ok = false;
    try {
        const stmts = (0, libpg_query_1.parseSync)(text).stmts ??
            [];
        ok = stmts.length === 1 && Object.keys(stmts[0].stmt ?? {})[0] === 'SelectStmt';
    }
    catch {
        ok = false;
    }
    if (!ok) {
        const reason = 'the query cannot be combined with the report views; write one plain SELECT';
        throw new ai_report_errors_1.AiReportError(ai_report_errors_1.AIR_ERR.QUERY_FAILED, `The expanded query is not one SELECT.`, {
            params: { reason },
        });
    }
}
let catalogueNames = null;
function isCatalogueName(inner) {
    catalogueNames ??= new Set(catalogue_1.AI_VIEWS.flatMap((v) => [v.name, ...v.columns.map((c) => c.name)]));
    const parts = inner.toLowerCase().split('.');
    return parts.length <= 2 && parts.every((p) => catalogueNames.has(p));
}
function maskQuoted(text, sql) {
    const lowerSql = sql.toLowerCase();
    return text.replace(/'(?:[^']|'')*'|"(?:[^"]|"")*"/g, (m) => {
        const inner = m.slice(1, -1);
        if (inner === '')
            return m;
        return lowerSql.includes(inner.toLowerCase()) || isCatalogueName(inner) ? m : `'?'`;
    });
}
function pgErrorReason(e, sql) {
    const pe = e;
    const code = typeof pe.code === 'string' ? pe.code : '';
    const msg = typeof pe.message === 'string' ? pe.message : String(e);
    const hint = typeof pe.hint === 'string' && pe.hint ? ` Hint: ${pe.hint}` : '';
    return maskQuoted(`SQLSTATE ${code}: ${msg}.${hint}`, sql).slice(0, 500);
}
function isSqlState(code) {
    return typeof code === 'string' && /^[0-9A-Z]{5}$/.test(code);
}
function mapRunError(e, sql) {
    if (e instanceof ai_report_errors_1.AiReportError)
        return e;
    const code = e?.code;
    if (!isSqlState(code))
        return e;
    const reason = pgErrorReason(e, sql);
    if (code === '57014') {
        return new ai_report_errors_1.AiReportError(ai_report_errors_1.AIR_ERR.QUERY_TOO_SLOW, `The query ran past its time limit (${reason}).`, {
            params: { reason },
            cause: e,
        });
    }
    return new ai_report_errors_1.AiReportError(ai_report_errors_1.AIR_ERR.QUERY_FAILED, `The query failed (${reason}).`, {
        params: { reason },
        cause: e,
    });
}
const OID_KIND = new Map([
    [21, 'integer'],
    [23, 'integer'],
    [20, 'integer'],
    [1700, 'number'],
    [700, 'number'],
    [701, 'number'],
    [790, 'number'],
    [1082, 'date'],
    [1114, 'datetime'],
    [1184, 'datetime'],
    [16, 'boolean'],
]);
function fieldKind(dataTypeId) {
    return OID_KIND.get(dataTypeId) ?? 'text';
}
const IST_OFFSET_MS = 330 * 60 * 1000;
const pad2 = (n) => String(n).padStart(2, '0');
function istDateTime(d) {
    const ist = new Date(d.getTime() + IST_OFFSET_MS);
    const h = ist.getUTCHours();
    return (`${pad2(ist.getUTCDate())}/${pad2(ist.getUTCMonth() + 1)}/${ist.getUTCFullYear()} ` +
        `${pad2(h % 12 === 0 ? 12 : h % 12)}:${pad2(ist.getUTCMinutes())} ${h < 12 ? 'AM' : 'PM'}`);
}
function cellText(v) {
    if (v === null || v === undefined)
        return null;
    if (typeof v === 'string')
        return v;
    if (typeof v === 'number')
        return Number.isFinite(v) ? String(v) : null;
    if (typeof v === 'bigint')
        return v.toString();
    if (typeof v === 'boolean')
        return v ? 'true' : 'false';
    if (v instanceof Date)
        return Number.isNaN(v.getTime()) ? null : istDateTime(v);
    if (Buffer.isBuffer(v))
        return v.toString('hex');
    const pg = v;
    if (typeof pg.toPostgres === 'function')
        return pg.toPostgres();
    return JSON.stringify(v);
}
const NUMBER_TYPES = new Set(['money', 'qty', 'count', 'percent']);
function guessNumberType(name, kind) {
    if (kind === 'integer')
        return 'count';
    if (/(^|_)(pct|percent|percentage|share)($|_)/.test(name))
        return 'percent';
    if (/(^|_)(qty|quantity|units|stock|on_hand|lots|count|days)($|_)/.test(name))
        return 'qty';
    return 'money';
}
function headerOf(name) {
    const words = name.replace(/_+/g, ' ').trim();
    return words ? words[0].toUpperCase() + words.slice(1) : name;
}
function buildColumns(aiColumns, fields) {
    const byField = new Map(aiColumns.map((c) => [c.field, c]));
    return fields.map((f) => {
        const ai = byField.get(f.name);
        const numeric = f.kind === 'number' || f.kind === 'integer';
        let type;
        if (numeric)
            type = ai && NUMBER_TYPES.has(ai.type) ? ai.type : guessNumberType(f.name, f.kind);
        else if (f.kind === 'date')
            type = 'date';
        else if (f.kind === 'datetime')
            type = 'datetime';
        else
            type = 'text';
        const align = numeric ? 'right' : type === 'date' || type === 'datetime' ? 'center' : 'left';
        return {
            field: f.name,
            header: ai?.header?.trim() || headerOf(f.name),
            type,
            align: ai && ai.align && (numeric ? ai.align !== 'left' : true) ? ai.align : align,
            total: numeric && ai?.total === 'sum' ? 'sum' : 'none',
        };
    });
}
function sumTotals(columns, rows) {
    const out = {};
    for (const c of columns) {
        if (c.total !== 'sum')
            continue;
        let sum = new client_1.Prisma.Decimal(0);
        let places = 0;
        for (const r of rows) {
            const v = r[c.field];
            if (v === null || v === undefined || !/^-?\d+(\.\d+)?([eE][-+]?\d+)?$/.test(v))
                continue;
            const d = new client_1.Prisma.Decimal(v);
            sum = sum.plus(d);
            const dot = /^-?\d+\.(\d+)$/.exec(v);
            places = Math.max(places, dot ? dot[1].length : d.decimalPlaces());
        }
        out[c.field] = sum.toFixed(places);
    }
    return out;
}
function assertResultSize(rows, maxCell = ai_report_constants_1.AI_MAX_CELL_CHARS, maxTotal = ai_report_constants_1.AI_MAX_RESULT_CHARS) {
    let total = 0;
    for (const r of rows) {
        for (const [field, v] of Object.entries(r)) {
            if (v === null)
                continue;
            if (v.length > maxCell) {
                const reason = `the result is too large: the value of ${field} has ${v.length} characters (at most ${maxCell}); ` +
                    'never put a long list into one value — return one row per item instead';
                throw new ai_report_errors_1.AiReportError(ai_report_errors_1.AIR_ERR.QUERY_FAILED, 'The answer holds a value that is too long.', {
                    params: { reason },
                });
            }
            total += v.length;
        }
        if (total > maxTotal) {
            const reason = `the result is too large: more than ${maxTotal} characters in all; ` +
                'return fewer rows or fewer columns (group or rank, and use LIMIT)';
            throw new ai_report_errors_1.AiReportError(ai_report_errors_1.AIR_ERR.QUERY_FAILED, 'The answer is too large.', {
                params: { reason },
            });
        }
    }
}
let AiQueryRunner = class AiQueryRunner {
    pg;
    access;
    constructor(pg, access) {
        this.pg = pg;
        this.access = access;
    }
    async run(sql, scope, opts) {
        const recordFunctions = await this.access.assertReady();
        const pass = await (0, ai_sql_guard_1.guardAiSql)(sql, { recordFunctions });
        if (!pass.ok) {
            throw new ai_report_errors_1.AiReportError(ai_report_errors_1.AIR_ERR.QUERY_REFUSED, `The query was refused: ${pass.reason}.`, {
                params: { reason: pass.reason },
            });
        }
        const text = expandAiSql(sql, pass);
        assertOneSelect(text);
        const started = Date.now();
        let res;
        try {
            res = await this.pg.queryAiTxCapped(text, [scope.companyId, [...scope.branchIds], scope.todayIso], { timeoutMs: opts.timeoutMs, maxRows: opts.rowCap, workMemKb: ai_report_constants_1.AI_SQL_WORK_MEM_KB });
        }
        catch (e) {
            throw this.loginError(e) ?? mapRunError(e, sql);
        }
        const dbMs = Date.now() - started;
        const fields = this.fields(res.fields);
        const rows = res.rows.map((r) => {
            const out = {};
            for (const f of fields)
                out[f.name] = cellText(r[f.name]);
            return out;
        });
        assertResultSize(rows);
        return {
            fields,
            rows,
            rowCount: rows.length,
            truncated: res.truncated,
            dbMs,
            views: pass.views,
        };
    }
    loginError(e) {
        if (e instanceof pg_service_1.AiPoolError) {
            if (e.kind === 'BUSY') {
                return new ai_report_errors_1.AiReportError(ai_report_errors_1.AIR_ERR.AI_BUSY, 'Ask NexERP is busy right now.', {
                    extra: { busy: 'DB' },
                    params: { reason: e.message },
                    cause: e,
                });
            }
            this.access.invalidate(e.message);
            return (0, ai_sql_access_1.notSetUp)('DB_LOGIN', e.message);
        }
        if (e?.code === '42501') {
            const why = `the AI database login lacks a grant (${String(e.message)})`;
            this.access.invalidate(why);
            return (0, ai_sql_access_1.notSetUp)('DB_LOGIN', why);
        }
        return null;
    }
    fields(defs) {
        const seen = new Set();
        return defs.map((d) => {
            if (d.name === '?column?') {
                const reason = 'every output column needs a name: add AS <name> to each expression';
                throw new ai_report_errors_1.AiReportError(ai_report_errors_1.AIR_ERR.QUERY_FAILED, 'An output column has no name.', {
                    params: { reason },
                });
            }
            if (seen.has(d.name)) {
                const reason = `two output columns are both named ${d.name}: give each its own name with AS`;
                throw new ai_report_errors_1.AiReportError(ai_report_errors_1.AIR_ERR.QUERY_FAILED, 'Two output columns share a name.', {
                    params: { reason },
                });
            }
            seen.add(d.name);
            return { name: d.name, dataTypeId: d.dataTypeID, kind: fieldKind(d.dataTypeID) };
        });
    }
};
exports.AiQueryRunner = AiQueryRunner;
exports.AiQueryRunner = AiQueryRunner = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [pg_service_1.PgService,
        ai_sql_access_1.AiSqlAccess])
], AiQueryRunner);
//# sourceMappingURL=ai-query.runner.js.map