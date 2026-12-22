"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.RECORD_ARG_FUNCTIONS = exports.AI_ALLOWED_FUNCTIONS = void 0;
exports.ensureSqlParser = ensureSqlParser;
exports.guardAiSql = guardAiSql;
exports.guardAiSqlSync = guardAiSqlSync;
const libpg_query_1 = require("libpg-query");
const ai_report_constants_1 = require("./ai-report.constants");
const catalogue_1 = require("./catalogue/catalogue");
exports.AI_ALLOWED_FUNCTIONS = new Set([
    'sum',
    'count',
    'avg',
    'min',
    'max',
    'string_agg',
    'bool_and',
    'bool_or',
    'percentile_cont',
    'percentile_disc',
    'row_number',
    'rank',
    'dense_rank',
    'ntile',
    'lag',
    'lead',
    'first_value',
    'last_value',
    'percent_rank',
    'cume_dist',
    'round',
    'trunc',
    'abs',
    'ceil',
    'ceiling',
    'floor',
    'greatest',
    'least',
    'date_trunc',
    'date_part',
    'extract',
    'to_char',
    'make_date',
    'age',
    'now',
    'lower',
    'upper',
    'initcap',
    'btrim',
    'ltrim',
    'rtrim',
    'trim',
    'length',
    'left',
    'right',
    'substring',
    'substr',
    'replace',
    'concat',
    'concat_ws',
    'split_part',
    'strpos',
    'position',
    'lpad',
    'rpad',
]);
const SQL_SYNTAX_FUNCTIONS = new Set([
    'extract',
    'timezone',
    'position',
    'substring',
    'btrim',
    'ltrim',
    'rtrim',
]);
const PAD_FUNCTIONS = new Set(['lpad', 'rpad']);
const PAD_MAX_LENGTH = 200;
const ALLOWED_CAST_TYPES = new Set([
    'numeric',
    'int2',
    'int4',
    'int8',
    'text',
    'varchar',
    'bpchar',
    'date',
    'timestamp',
    'timestamptz',
    'interval',
    'bool',
]);
const ALLOWED_OPERATORS = new Set([
    '=',
    '<>',
    '!=',
    '<',
    '>',
    '<=',
    '>=',
    '+',
    '-',
    '*',
    '/',
    '%',
    '^',
    '||',
    '~~',
    '!~~',
    '~~*',
    '!~~*',
    '~',
    '~*',
    '!~',
    '!~*',
]);
const ALLOWED_AEXPR_KINDS = new Set([
    'AEXPR_OP',
    'AEXPR_OP_ANY',
    'AEXPR_OP_ALL',
    'AEXPR_DISTINCT',
    'AEXPR_NOT_DISTINCT',
    'AEXPR_NULLIF',
    'AEXPR_IN',
    'AEXPR_LIKE',
    'AEXPR_ILIKE',
    'AEXPR_BETWEEN',
    'AEXPR_NOT_BETWEEN',
    'AEXPR_BETWEEN_SYM',
    'AEXPR_NOT_BETWEEN_SYM',
]);
const OPERATOR_AEXPR_KINDS = new Set([
    'AEXPR_OP',
    'AEXPR_OP_ANY',
    'AEXPR_OP_ALL',
    'AEXPR_DISTINCT',
    'AEXPR_NOT_DISTINCT',
    'AEXPR_NULLIF',
    'AEXPR_IN',
    'AEXPR_LIKE',
    'AEXPR_ILIKE',
]);
const ALLOWED_SVF = new Set([
    'SVFOP_CURRENT_DATE',
    'SVFOP_CURRENT_TIME',
    'SVFOP_CURRENT_TIME_N',
    'SVFOP_CURRENT_TIMESTAMP',
    'SVFOP_CURRENT_TIMESTAMP_N',
    'SVFOP_LOCALTIME',
    'SVFOP_LOCALTIME_N',
    'SVFOP_LOCALTIMESTAMP',
    'SVFOP_LOCALTIMESTAMP_N',
]);
const ALLOWED_SUBLINKS = new Set([
    'EXISTS_SUBLINK',
    'ALL_SUBLINK',
    'ANY_SUBLINK',
    'ROWCOMPARE_SUBLINK',
    'EXPR_SUBLINK',
    'ARRAY_SUBLINK',
]);
const SYSTEM_COLUMNS = new Set([
    'ctid',
    'xmin',
    'xmax',
    'cmin',
    'cmax',
    'tableoid',
    'oid',
]);
class Refusal extends Error {
}
function refuse(reason) {
    throw new Refusal(reason);
}
let parserReady = null;
function ensureSqlParser() {
    parserReady ??= (0, libpg_query_1.loadModule)().catch((e) => {
        parserReady = null;
        throw e;
    });
    return parserReady;
}
async function guardAiSql(sql, opts = {}) {
    await ensureSqlParser();
    return guardAiSqlSync(sql, opts);
}
function guardAiSqlSync(sql, opts = {}) {
    try {
        checkText(sql);
        const { tokens, textAt } = checkTokens(sql);
        const stmt = parseOne(sql);
        const extra = opts.recordFunctions;
        const walker = new Walker(extra && extra.size > 0 ? new Set([...exports.RECORD_ARG_FUNCTIONS, ...extra]) : exports.RECORD_ARG_FUNCTIONS);
        walker.select(stmt, null);
        const first = tokens[0];
        const hasOwnWith = !!stmt.withClause;
        if (hasOwnWith && (!first || textAt(first.start, first.end).toLowerCase() !== 'with')) {
            refuse('put WITH at the very start of the query, not inside parentheses');
        }
        return {
            ok: true,
            views: catalogue_1.AI_VIEWS.map((v) => v.name).filter((n) => walker.views.has(n)),
            hasOwnWith,
            afterWithOffset: hasOwnWith ? textAt(0, first.end).length : 0,
        };
    }
    catch (e) {
        if (e instanceof Refusal)
            return { ok: false, reason: e.message };
        return { ok: false, reason: parseErrorReason(e) };
    }
}
const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;
const LONE_SURROGATE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;
const INVISIBLE_CHARS = /[\u200B\u200E\u200F\u202A-\u202E\u2060-\u2064\u2066-\u2069\uFEFF]/;
function checkText(sql) {
    if (typeof sql !== 'string' || sql.trim() === '')
        refuse('the query is empty');
    if (sql.length > ai_report_constants_1.AI_SQL_MAX_CHARS)
        refuse(`the query is longer than ${ai_report_constants_1.AI_SQL_MAX_CHARS} characters`);
    if (CONTROL_CHARS.test(sql))
        refuse('the query holds a control character');
    if (LONE_SURROGATE.test(sql))
        refuse('the query holds broken unicode');
    if (INVISIBLE_CHARS.test(sql))
        refuse('the query holds an invisible formatting character');
    if (sql.includes(';'))
        refuse('a semicolon is not allowed (one statement, no semicolon)');
    if (sql.includes('--') || sql.includes('/*'))
        refuse('comments are not allowed');
    if (/\$[\d$]/.test(sql))
        refuse('parameters ($1) and dollar quoting ($$) are not allowed');
}
function checkTokens(sql) {
    const bytes = Buffer.from(sql, 'utf8');
    const text = (start, end) => bytes.subarray(start, end).toString('utf8');
    const tokens = (0, libpg_query_1.scanSync)(sql).tokens;
    for (const t of tokens) {
        const raw = text(t.start, t.end);
        if (t.tokenName === 'SQL_COMMENT' || t.tokenName === 'C_COMMENT')
            refuse('comments are not allowed');
        if (t.tokenName === 'PARAM')
            refuse('parameters ($1) are not allowed');
        if (/^[eE]'/.test(raw))
            refuse("escape strings (E'...') are not allowed");
        if (raw.startsWith('$'))
            refuse('dollar quoting is not allowed');
        if (/^[uU]&/.test(raw))
            refuse("unicode escapes (U&'...') are not allowed");
        if (/^[bBxX]'/.test(raw))
            refuse("bit strings (B'...', X'...') are not allowed");
    }
    return { tokens, textAt: text };
}
function parseOne(sql) {
    const result = (0, libpg_query_1.parseSync)(sql);
    const stmts = result.stmts ?? [];
    if (stmts.length !== 1)
        refuse('exactly one SELECT statement is allowed');
    const stmt = stmts[0].stmt ?? {};
    const [type] = Object.keys(stmt);
    if (type !== 'SelectStmt' || Object.keys(stmt).length !== 1)
        refuse('only a SELECT statement is allowed');
    return stmt.SelectStmt;
}
function parseErrorReason(e) {
    const message = e instanceof Error ? e.message : String(e);
    return `the query does not parse: ${message.slice(0, 200)}`;
}
exports.RECORD_ARG_FUNCTIONS = new Set([
    'any_out',
    'any_value',
    'anycompatible_out',
    'anycompatiblenonarray_out',
    'anyelement_out',
    'anynonarray_out',
    'array_agg',
    'concat',
    'count',
    'cume_dist',
    'dense_rank',
    'first_value',
    'hash_record',
    'hstore',
    'json_agg',
    'json_agg_strict',
    'json_build_array',
    'json_build_object',
    'jsonb_agg',
    'jsonb_agg_strict',
    'jsonb_build_array',
    'jsonb_build_object',
    'lag',
    'last_value',
    'lead',
    'max',
    'min',
    'mode',
    'num_nonnulls',
    'num_nulls',
    'percent_rank',
    'pg_collation_for',
    'pg_column_compression',
    'pg_column_size',
    'pg_column_toast_chunk_id',
    'pg_restore_attribute_stats',
    'pg_restore_relation_stats',
    'pg_typeof',
    'quote_literal',
    'quote_nullable',
    'rank',
    'record_out',
    'record_send',
    'row_to_json',
    'to_json',
    'to_jsonb',
]);
class Level {
    parent;
    ctes = new Map();
    rels = [];
    cols = [];
    outputs = new Set();
    constructor(parent) {
        this.parent = parent;
    }
    push(item) {
        this.rels.push(...item.rels);
        this.cols.push(...item.cols);
    }
}
function cteColumns(level, name) {
    for (let l = level; l; l = l.parent) {
        const cols = l.ctes.get(name);
        if (cols)
            return cols;
    }
    return null;
}
function findRel(level, name) {
    for (let l = level; l; l = l.parent) {
        const rel = l.rels.find((r) => r.name === name);
        if (rel)
            return rel;
    }
    return null;
}
function isKnownColumn(level, name) {
    for (let l = level; l; l = l.parent) {
        if (l.cols.some((r) => r.columns.includes(name)))
            return true;
    }
    return false;
}
function renamed(columns, names) {
    return [...names, ...columns.slice(names.length)];
}
const SVF_NAMES = {
    SVFOP_CURRENT_DATE: 'current_date',
    SVFOP_CURRENT_TIME: 'current_time',
    SVFOP_CURRENT_TIME_N: 'current_time',
    SVFOP_CURRENT_TIMESTAMP: 'current_timestamp',
    SVFOP_CURRENT_TIMESTAMP_N: 'current_timestamp',
    SVFOP_LOCALTIME: 'localtime',
    SVFOP_LOCALTIME_N: 'localtime',
    SVFOP_LOCALTIMESTAMP: 'localtimestamp',
    SVFOP_LOCALTIMESTAMP_N: 'localtimestamp',
};
const SELECT_KEYS = new Set([
    'distinctClause',
    'targetList',
    'fromClause',
    'whereClause',
    'groupClause',
    'groupDistinct',
    'havingClause',
    'windowClause',
    'valuesLists',
    'sortClause',
    'limitOffset',
    'limitCount',
    'limitOption',
    'withClause',
    'op',
    'all',
    'larg',
    'rarg',
]);
function only(node, what, allowed) {
    for (const k of Object.keys(node)) {
        if (k === 'location' || allowed.includes(k))
            continue;
        refuse(`${what} uses "${k}", which is not allowed`);
    }
}
function str(n) {
    const s = n?.String?.sval;
    if (typeof s !== 'string')
        refuse('an unexpected name form is not allowed');
    return s;
}
function svalOf(n) {
    const s = n?.String?.sval;
    return typeof s === 'string' ? s : null;
}
function isStarRef(n) {
    const fields = n?.ColumnRef?.fields;
    if (!Array.isArray(fields) || fields.length === 0)
        return false;
    const last = fields[fields.length - 1];
    return !!last && typeof last === 'object' && 'A_Star' in last;
}
class Walker {
    recordFunctions;
    views = new Set();
    constructor(recordFunctions) {
        this.recordFunctions = recordFunctions;
    }
    select(s, parent) {
        for (const k of Object.keys(s)) {
            if (k === 'intoClause')
                refuse('SELECT INTO is not allowed');
            if (k === 'lockingClause')
                refuse('FOR UPDATE / FOR SHARE is not allowed');
            if (!SELECT_KEYS.has(k))
                refuse(`SELECT uses "${k}", which is not allowed`);
        }
        let inner = parent;
        const w = s.withClause;
        if (w) {
            only(w, 'WITH', ['ctes', 'recursive']);
            if (w.recursive)
                refuse('WITH RECURSIVE is not allowed');
            const seen = new Set();
            for (const c of this.list(w.ctes)) {
                const cte = this.unwrap(c, 'CommonTableExpr');
                only(cte, 'a WITH item', ['ctename', 'aliascolnames', 'ctematerialized', 'ctequery']);
                const name = cte.ctename;
                if (typeof name !== 'string')
                    refuse('a WITH item has no name');
                if ((0, catalogue_1.isAiViewName)(name))
                    refuse(`a WITH item may not be named ${name}: that is a report view`);
                if (name.toLowerCase() === ai_report_constants_1.AI_PARAMS_CTE)
                    refuse(`the name ${ai_report_constants_1.AI_PARAMS_CTE} is reserved`);
                if (seen.has(name))
                    refuse(`the WITH item ${name} is defined twice`);
                seen.add(name);
                const aliasNames = this.list(cte.aliascolnames).map(str);
                const cols = this.select(this.unwrap(cte.ctequery, 'SelectStmt', 'a WITH item must be a SELECT'), inner);
                inner = new Level(inner);
                inner.ctes.set(name, renamed(cols, aliasNames));
            }
        }
        const level = new Level(inner);
        let outputs;
        if (s.op !== undefined && s.op !== 'SETOP_NONE') {
            if (!['SETOP_UNION', 'SETOP_INTERSECT', 'SETOP_EXCEPT'].includes(String(s.op))) {
                refuse('that set operation is not allowed');
            }
            outputs = this.select(s.larg, inner);
            this.select(s.rarg, inner);
        }
        else {
            for (const f of this.list(s.fromClause))
                level.push(this.from(f, level));
            outputs = this.outputs(s, level);
        }
        level.outputs = new Set(outputs);
        for (const d of this.list(s.distinctClause)) {
            if (d && typeof d === 'object' && Object.keys(d).length === 0)
                continue;
            this.expr(d, level);
        }
        for (const t of this.list(s.targetList)) {
            const rt = this.unwrap(t, 'ResTarget');
            only(rt, 'a select item', ['name', 'val']);
            if (isStarRef(rt.val))
                this.starItem(rt.val, level);
            else
                this.expr(rt.val, level);
        }
        this.expr(s.whereClause, level);
        for (const g of this.list(s.groupClause))
            this.outputItem(g, level);
        this.expr(s.havingClause, level);
        for (const wd of this.list(s.windowClause))
            this.windowDef(this.unwrap(wd, 'WindowDef'), level);
        for (const row of this.list(s.valuesLists)) {
            const l = this.unwrap(row, 'List');
            for (const v of this.list(l.items))
                this.expr(v, level);
        }
        for (const sb of this.list(s.sortClause))
            this.sortBy(sb, level, true);
        this.expr(s.limitOffset, level);
        this.expr(s.limitCount, level);
        return outputs;
    }
    outputs(s, level) {
        const values = this.list(s.valuesLists);
        if (values.length > 0) {
            const first = values[0]?.List?.items;
            const n = Array.isArray(first) ? first.length : 0;
            return Array.from({ length: n }, (_, i) => `column${i + 1}`);
        }
        const out = [];
        for (const t of this.list(s.targetList)) {
            const rt = t?.ResTarget;
            if (!rt)
                continue;
            if (typeof rt.name === 'string')
                out.push(rt.name);
            else if (isStarRef(rt.val))
                out.push(...this.starColumns(rt.val, level));
            else
                out.push(this.colname(rt.val));
        }
        return out;
    }
    starColumns(n, level) {
        const fields = n.ColumnRef.fields;
        if (fields.length === 1)
            return level.cols.flatMap((r) => [...r.columns]);
        const rel = fields.length === 2 ? svalOf(fields[0]) : null;
        const found = rel === null ? null : findRel(level, rel);
        return found ? [...found.columns] : [];
    }
    colname(n) {
        const [name, strength] = this.figure(n);
        return strength > 0 ? name : '?column?';
    }
    figure(n) {
        if (!n || typeof n !== 'object' || Array.isArray(n))
            return ['', 0];
        const keys = Object.keys(n);
        if (keys.length !== 1)
            return ['', 0];
        const type = keys[0];
        const b = (n[type] ?? {});
        const lastName = (list) => Array.isArray(list) && list.length > 0 ? svalOf(list[list.length - 1]) : null;
        switch (type) {
            case 'ColumnRef':
            case 'FuncCall': {
                const name = lastName(type === 'ColumnRef' ? b.fields : b.funcname);
                return name === null ? ['', 0] : [name, 2];
            }
            case 'A_Expr':
                return b.kind === 'AEXPR_NULLIF' ? ['nullif', 2] : ['', 0];
            case 'TypeCast': {
                const inner = this.figure(b.arg);
                if (inner[1] > 1)
                    return inner;
                const t = lastName(b.typeName?.names);
                return t === null ? inner : [t, 1];
            }
            case 'GroupingFunc':
                return ['grouping', 2];
            case 'SubLink':
                if (b.subLinkType === 'EXISTS_SUBLINK')
                    return ['exists', 2];
                if (b.subLinkType === 'ARRAY_SUBLINK')
                    return ['array', 2];
                if (b.subLinkType === 'EXPR_SUBLINK') {
                    const name = this.firstOutput(b.subselect?.SelectStmt);
                    return name === null ? ['', 0] : [name, 2];
                }
                return ['', 0];
            case 'CaseExpr': {
                const inner = this.figure(b.defresult);
                return inner[1] <= 1 ? ['case', 1] : inner;
            }
            case 'A_ArrayExpr':
                return ['array', 2];
            case 'RowExpr':
                return ['row', 2];
            case 'CoalesceExpr':
                return ['coalesce', 2];
            case 'MinMaxExpr':
                return [b.op === 'IS_LEAST' ? 'least' : 'greatest', 2];
            case 'SQLValueFunction': {
                const name = SVF_NAMES[String(b.op)];
                return name ? [name, 2] : ['', 0];
            }
            default:
                return ['', 0];
        }
    }
    firstOutput(s) {
        if (!s)
            return null;
        if (s.op !== undefined && s.op !== 'SETOP_NONE')
            return this.firstOutput((s.larg ?? undefined));
        const first = (Array.isArray(s.targetList) ? s.targetList[0] : undefined);
        const rt = first?.ResTarget;
        if (!rt)
            return null;
        if (typeof rt.name === 'string')
            return rt.name;
        return isStarRef(rt.val) ? null : this.colname(rt.val);
    }
    from(n, level) {
        const [type, body] = this.node(n);
        switch (type) {
            case 'RangeVar': {
                only(body, 'a table name', [
                    'relname',
                    'inh',
                    'relpersistence',
                    'alias',
                    'catalogname',
                    'schemaname',
                ]);
                const rel = String(body.relname ?? '');
                if (body.schemaname || body.catalogname) {
                    refuse(`${[body.catalogname, body.schemaname, rel].filter(Boolean).join('.')} is not allowed: use the report views by their plain names`);
                }
                const cte = cteColumns(level, rel);
                if (cte)
                    return this.named(rel, cte, false, body.alias);
                if (!(0, catalogue_1.isAiViewName)(rel) || rel !== rel.toLowerCase())
                    refuse(`${rel} is not a report view`);
                this.views.add(rel);
                const view = (0, catalogue_1.aiViewByName)(rel);
                return this.named(rel, view ? view.columns.map((c) => c.name) : [], true, body.alias);
            }
            case 'JoinExpr': {
                only(body, 'a join', [
                    'jointype',
                    'isNatural',
                    'larg',
                    'rarg',
                    'usingClause',
                    'join_using_alias',
                    'quals',
                    'alias',
                    'rtindex',
                ]);
                const marks = [level.rels.length, level.cols.length];
                const left = this.from(body.larg, level);
                level.push(left);
                const right = this.from(body.rarg, level);
                level.push(right);
                const using = this.list(body.usingClause).map(str);
                this.expr(body.quals, level);
                level.rels.length = marks[0];
                level.cols.length = marks[1];
                const lc = left.cols.flatMap((r) => [...r.columns]);
                const rc = right.cols.flatMap((r) => [...r.columns]);
                const merged = body.isNatural ? lc.filter((c) => rc.includes(c)) : using;
                const columns = [
                    ...merged,
                    ...lc.filter((c) => !merged.includes(c)),
                    ...rc.filter((c) => !merged.includes(c)),
                ];
                this.alias(body.join_using_alias);
                if (body.alias !== undefined)
                    return this.named(null, columns, false, body.alias);
                const rels = [...left.rels, ...right.rels];
                const usingAlias = body.join_using_alias?.aliasname;
                if (typeof usingAlias === 'string')
                    rels.push({ name: usingAlias, columns: using, exact: false });
                return { rels, cols: [{ name: null, columns, exact: false }] };
            }
            case 'RangeSubselect': {
                only(body, 'a subquery', ['lateral', 'subquery', 'alias']);
                const cols = this.select(this.unwrap(body.subquery, 'SelectStmt', 'a subquery must be a SELECT'), body.lateral ? level : level.parent);
                return this.named(null, cols, false, body.alias);
            }
            case 'RangeFunction':
                return refuse('a function in FROM is not allowed (generate_series, unnest …)');
            case 'RangeTableSample':
                return refuse('TABLESAMPLE is not allowed');
            default:
                return refuse(`${type} in FROM is not allowed`);
        }
    }
    named(name, columns, exact, a) {
        this.alias(a);
        const al = a;
        const aliasName = al && typeof al.aliasname === 'string' ? al.aliasname : null;
        const colnames = al ? this.list(al.colnames).map(str) : [];
        const rel = {
            name: aliasName ?? name,
            columns: colnames.length > 0 ? renamed(columns, colnames) : columns,
            exact: exact && colnames.length === 0,
        };
        return { rels: rel.name === null ? [] : [rel], cols: [rel] };
    }
    alias(a) {
        if (a === undefined)
            return;
        const al = a;
        only(al, 'an alias', ['aliasname', 'colnames']);
        for (const c of this.list(al.colnames))
            str(c);
    }
    starItem(n, level) {
        const [, b] = this.node(n);
        only(b, 'a column', ['fields']);
        const fields = this.list(b.fields);
        if (fields.length >= 3)
            refuse('column names with 3 or more parts are not allowed');
        if (fields.length === 2) {
            const rel = str(fields[0]);
            if (!findRel(level, rel))
                refuse(`${rel}.*: ${rel} is not a table or alias of this query`);
        }
    }
    columnRef(b, level) {
        only(b, 'a column', ['fields']);
        const fields = this.list(b.fields);
        if (fields.length >= 3)
            refuse('column names with 3 or more parts are not allowed');
        if (fields.length === 0)
            refuse('an unexpected name form is not allowed');
        if (isStarRef({ ColumnRef: b })) {
            refuse('* and alias.* are allowed only as a select item; use count(*) to count rows');
        }
        const names = fields.map(str);
        for (const name of names) {
            if (SYSTEM_COLUMNS.has(name.toLowerCase()))
                refuse(`the system column ${name} is not allowed`);
        }
        if (names.length === 1) {
            const [name] = names;
            if (!isKnownColumn(level, name) && findRel(level, name)) {
                refuse(`${name} alone is the whole row of ${name}, which is not allowed: name its columns`);
            }
            return;
        }
        const [relName, col] = names;
        const rel = findRel(level, relName);
        if (!rel)
            refuse(`${relName}.${col}: ${relName} is not a table or alias of this query here`);
        if (!rel.columns.includes(col))
            refuse(`${relName}.${col}: ${relName} has no column ${col}`);
        if (!rel.exact && this.recordFunctions.has(col.toLowerCase())) {
            refuse(`${relName}.${col} is not allowed: ${col} is also a function name; ` +
                `give that column another name with AS`);
        }
    }
    sortBy(n, level, outputs = false) {
        const sb = this.unwrap(n, 'SortBy');
        if (sb.sortby_dir === 'SORTBY_USING' || sb.useOp !== undefined)
            refuse('ORDER BY ... USING is not allowed');
        only(sb, 'ORDER BY', ['node', 'sortby_dir', 'sortby_nulls']);
        if (outputs)
            this.outputItem(sb.node, level);
        else
            this.expr(sb.node, level);
    }
    outputItem(n, level) {
        const b = n?.ColumnRef;
        const fields = b && Array.isArray(b.fields) ? b.fields : null;
        if (b && fields?.length === 1) {
            const name = svalOf(fields[0]);
            if (name !== null && level.outputs.has(name)) {
                only(b, 'a column', ['fields']);
                if (SYSTEM_COLUMNS.has(name.toLowerCase()))
                    refuse(`the system column ${name} is not allowed`);
                return;
            }
        }
        this.expr(n, level);
    }
    windowDef(wd, level) {
        only(wd, 'a window', [
            'name',
            'refname',
            'partitionClause',
            'orderClause',
            'frameOptions',
            'startOffset',
            'endOffset',
        ]);
        for (const p of this.list(wd.partitionClause))
            this.expr(p, level);
        for (const o of this.list(wd.orderClause))
            this.sortBy(o, level);
        this.expr(wd.startOffset, level);
        this.expr(wd.endOffset, level);
    }
    typeName(tn) {
        const t = tn;
        only(t, 'a type name', ['names', 'typmods', 'typemod']);
        const names = this.list(t.names).map(str);
        const last = names[names.length - 1] ?? '';
        const qualified = names.length > 2 || (names.length === 2 && names[0] !== 'pg_catalog');
        if (qualified || !ALLOWED_CAST_TYPES.has(last))
            refuse(`a cast to ${names.join('.')} is not allowed`);
        for (const m of this.list(t.typmods))
            this.constOnly(m, 'a type modifier');
    }
    constOnly(n, what) {
        const [type] = this.node(n);
        if (type !== 'A_Const')
            refuse(`${what} must be a constant`);
    }
    expr(n, level) {
        if (n === undefined || n === null)
            return;
        const [type, b] = this.node(n);
        switch (type) {
            case 'A_Const':
                return only(b, 'a constant', ['ival', 'fval', 'boolval', 'sval', 'isnull']);
            case 'ColumnRef':
                return this.columnRef(b, level);
            case 'A_Expr': {
                only(b, 'an operator', [
                    'kind',
                    'name',
                    'lexpr',
                    'rexpr',
                    'rexpr_list_start',
                    'rexpr_list_end',
                ]);
                const kind = String(b.kind);
                if (!ALLOWED_AEXPR_KINDS.has(kind))
                    refuse('that operator form is not allowed');
                if (OPERATOR_AEXPR_KINDS.has(kind)) {
                    const name = this.list(b.name).map(str);
                    if (name.length !== 1 || !ALLOWED_OPERATORS.has(name[0])) {
                        refuse(`the operator ${name.join('.')} is not allowed`);
                    }
                }
                this.exprOrList(b.lexpr, level);
                this.exprOrList(b.rexpr, level);
                return;
            }
            case 'BoolExpr':
                only(b, 'AND / OR / NOT', ['boolop', 'args']);
                for (const a of this.list(b.args))
                    this.expr(a, level);
                return;
            case 'FuncCall':
                return this.funcCall(b, level);
            case 'TypeCast':
                only(b, 'a cast', ['arg', 'typeName']);
                this.typeName(b.typeName);
                return this.expr(b.arg, level);
            case 'CaseExpr':
                only(b, 'CASE', ['arg', 'args', 'defresult']);
                this.expr(b.arg, level);
                for (const w of this.list(b.args)) {
                    const cw = this.unwrap(w, 'CaseWhen');
                    only(cw, 'CASE WHEN', ['expr', 'result']);
                    this.expr(cw.expr, level);
                    this.expr(cw.result, level);
                }
                return this.expr(b.defresult, level);
            case 'CoalesceExpr':
                only(b, 'COALESCE', ['args']);
                for (const a of this.list(b.args))
                    this.expr(a, level);
                return;
            case 'MinMaxExpr':
                only(b, 'GREATEST / LEAST', ['op', 'args']);
                for (const a of this.list(b.args))
                    this.expr(a, level);
                return;
            case 'NullTest':
                only(b, 'IS NULL', ['arg', 'nulltesttype']);
                return this.expr(b.arg, level);
            case 'BooleanTest':
                only(b, 'IS TRUE / FALSE', ['arg', 'booltesttype']);
                return this.expr(b.arg, level);
            case 'SubLink': {
                only(b, 'a subquery', ['subLinkType', 'testexpr', 'operName', 'subselect']);
                if (!ALLOWED_SUBLINKS.has(String(b.subLinkType)))
                    refuse('that subquery form is not allowed');
                for (const o of this.list(b.operName)) {
                    if (!ALLOWED_OPERATORS.has(str(o)))
                        refuse(`the operator ${str(o)} is not allowed`);
                }
                this.expr(b.testexpr, level);
                this.select(this.unwrap(b.subselect, 'SelectStmt', 'a subquery must be a SELECT'), level);
                return;
            }
            case 'A_ArrayExpr':
                only(b, 'ARRAY[...]', ['elements', 'list_start', 'list_end']);
                for (const e of this.list(b.elements))
                    this.expr(e, level);
                return;
            case 'RowExpr':
                only(b, 'a row', ['args', 'row_format', 'colnames']);
                for (const a of this.list(b.args))
                    this.expr(a, level);
                return;
            case 'GroupingSet':
                only(b, 'GROUPING SETS / ROLLUP / CUBE', ['kind', 'content']);
                for (const c of this.list(b.content))
                    this.expr(c, level);
                return;
            case 'GroupingFunc':
                only(b, 'GROUPING()', ['args']);
                for (const a of this.list(b.args))
                    this.expr(a, level);
                return;
            case 'SQLValueFunction':
                only(b, 'a clock value', ['op', 'typmod']);
                if (!ALLOWED_SVF.has(String(b.op)))
                    refuse('only CURRENT_DATE and the other clock values are allowed here');
                return;
            case 'List':
                only(b, 'a list', ['items']);
                for (const i of this.list(b.items))
                    this.expr(i, level);
                return;
            case 'ParamRef':
                return refuse('parameters ($1) are not allowed');
            default:
                return refuse(`${type} is not allowed`);
        }
    }
    exprOrList(n, level) {
        if (Array.isArray(n)) {
            for (const x of n)
                this.expr(x, level);
        }
        else {
            this.expr(n, level);
        }
    }
    funcCall(b, level) {
        only(b, 'a function call', [
            'funcname',
            'args',
            'agg_order',
            'agg_filter',
            'over',
            'agg_within_group',
            'agg_star',
            'agg_distinct',
            'funcformat',
        ]);
        const names = this.list(b.funcname).map(str);
        const name = names[names.length - 1] ?? '';
        if (names.length === 2) {
            if (names[0] !== 'pg_catalog' ||
                b.funcformat !== 'COERCE_SQL_SYNTAX' ||
                !SQL_SYNTAX_FUNCTIONS.has(name)) {
                refuse(`the function ${names.join('.')} is not allowed`);
            }
        }
        else if (names.length !== 1 || !exports.AI_ALLOWED_FUNCTIONS.has(name)) {
            refuse(`the function ${names.join('.')} is not allowed`);
        }
        const args = this.list(b.args);
        if (PAD_FUNCTIONS.has(name)) {
            const len = args[1]?.A_Const
                ?.ival;
            const n = len ? (len.ival ?? 0) : NaN;
            if (!(n >= 0 && n <= PAD_MAX_LENGTH))
                refuse(`${name} needs a constant length of at most ${PAD_MAX_LENGTH}`);
        }
        for (const a of args)
            this.expr(a, level);
        for (const o of this.list(b.agg_order))
            this.sortBy(o, level);
        this.expr(b.agg_filter, level);
        if (b.over !== undefined)
            this.windowDef(b.over, level);
    }
    list(v) {
        if (v === undefined || v === null)
            return [];
        if (!Array.isArray(v))
            refuse('an unexpected query shape is not allowed');
        return v;
    }
    node(n) {
        if (!n || typeof n !== 'object' || Array.isArray(n))
            refuse('an unexpected query shape is not allowed');
        const keys = Object.keys(n);
        if (keys.length !== 1)
            refuse('an unexpected query shape is not allowed');
        const body = n[keys[0]];
        return [keys[0], (body && typeof body === 'object' ? body : {})];
    }
    unwrap(n, type, reason) {
        const [t, b] = this.node(n);
        if (t !== type)
            refuse(reason ?? `${t} is not allowed here`);
        return b;
    }
}
//# sourceMappingURL=ai-sql-guard.js.map