"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.slot = slot;
exports.renderSql = renderSql;
const client_1 = require("@prisma/client");
function slot(name) {
    return `⁣ai-slot:${name}⁣`;
}
function renderSql(sql, slots) {
    const { strings, values } = sql;
    let out = strings[0];
    for (let i = 0; i < values.length; i++) {
        out += renderValue(values[i], slots) + strings[i + 1];
    }
    return out;
}
function renderValue(value, slots) {
    if (value === null || value === undefined)
        return 'NULL';
    if (typeof value === 'string') {
        const hit = Object.prototype.hasOwnProperty.call(slots, value) ? slots[value] : undefined;
        if (hit !== undefined)
            return `(${hit})`;
        if (value.includes('⁣'))
            throw new Error(`renderSql: slot ${JSON.stringify(value)} has no SQL text`);
        if (/[\0\\]/.test(value))
            throw new Error('renderSql: a literal holds NUL or a backslash');
        return `'${value.replace(/'/g, "''")}'`;
    }
    if (typeof value === 'boolean')
        return value ? 'true' : 'false';
    if (typeof value === 'number') {
        if (!Number.isFinite(value))
            throw new Error('renderSql: a number literal is not finite');
        return String(value);
    }
    if (typeof value === 'bigint')
        return value.toString();
    if (client_1.Prisma.Decimal.isDecimal(value))
        return value.toString();
    if (Array.isArray(value))
        return `ARRAY[${value.map((v) => renderValue(v, slots)).join(', ')}]`;
    throw new Error(`renderSql: cannot write a ${typeof value} value as SQL text`);
}
//# sourceMappingURL=sql-render.js.map