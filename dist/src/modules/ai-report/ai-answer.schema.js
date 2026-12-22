"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.AskAnswerSchema = exports.AskAnswerChartSchema = exports.AskAnswerColumnSchema = exports.AI_CHART_TYPES = exports.AI_COLUMN_TOTALS = exports.AI_COLUMN_ALIGNS = exports.AI_COLUMN_TYPES = exports.AI_ANSWER_KINDS = void 0;
const zod_1 = require("zod");
exports.AI_ANSWER_KINDS = ['ANSWER', 'CANNOT_ANSWER', 'NEED_DETAIL'];
exports.AI_COLUMN_TYPES = [
    'text',
    'money',
    'qty',
    'count',
    'percent',
    'date',
    'datetime',
];
exports.AI_COLUMN_ALIGNS = ['left', 'right', 'center'];
exports.AI_COLUMN_TOTALS = ['sum', 'none'];
exports.AI_CHART_TYPES = ['hbar', 'bar', 'line', 'none'];
exports.AskAnswerColumnSchema = zod_1.z
    .object({
    field: zod_1.z.string(),
    header: zod_1.z.string(),
    type: zod_1.z.enum(exports.AI_COLUMN_TYPES),
    align: zod_1.z.enum(exports.AI_COLUMN_ALIGNS),
    total: zod_1.z.enum(exports.AI_COLUMN_TOTALS),
})
    .strict();
exports.AskAnswerChartSchema = zod_1.z
    .object({
    type: zod_1.z.enum(exports.AI_CHART_TYPES),
    labelField: zod_1.z.string(),
    valueField: zod_1.z.string(),
})
    .strict();
exports.AskAnswerSchema = zod_1.z
    .object({
    kind: zod_1.z.enum(exports.AI_ANSWER_KINDS),
    title: zod_1.z.string(),
    counts: zod_1.z.string(),
    sql: zod_1.z.string(),
    columns: zod_1.z.array(exports.AskAnswerColumnSchema),
    chart: exports.AskAnswerChartSchema,
    reply: zod_1.z.string(),
})
    .strict();
//# sourceMappingURL=ai-answer.schema.js.map