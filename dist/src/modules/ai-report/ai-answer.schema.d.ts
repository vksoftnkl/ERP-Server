import { z } from 'zod';
export declare const AI_ANSWER_KINDS: readonly ["ANSWER", "CANNOT_ANSWER", "NEED_DETAIL"];
export declare const AI_COLUMN_TYPES: readonly ["text", "money", "qty", "count", "percent", "date", "datetime"];
export declare const AI_COLUMN_ALIGNS: readonly ["left", "right", "center"];
export declare const AI_COLUMN_TOTALS: readonly ["sum", "none"];
export declare const AI_CHART_TYPES: readonly ["hbar", "bar", "line", "none"];
export declare const AskAnswerColumnSchema: z.ZodObject<{
    field: z.ZodString;
    header: z.ZodString;
    type: z.ZodEnum<{
        text: "text";
        date: "date";
        count: "count";
        qty: "qty";
        money: "money";
        percent: "percent";
        datetime: "datetime";
    }>;
    align: z.ZodEnum<{
        left: "left";
        right: "right";
        center: "center";
    }>;
    total: z.ZodEnum<{
        none: "none";
        sum: "sum";
    }>;
}, z.core.$strict>;
export declare const AskAnswerChartSchema: z.ZodObject<{
    type: z.ZodEnum<{
        none: "none";
        line: "line";
        hbar: "hbar";
        bar: "bar";
    }>;
    labelField: z.ZodString;
    valueField: z.ZodString;
}, z.core.$strict>;
export declare const AskAnswerSchema: z.ZodObject<{
    kind: z.ZodEnum<{
        ANSWER: "ANSWER";
        CANNOT_ANSWER: "CANNOT_ANSWER";
        NEED_DETAIL: "NEED_DETAIL";
    }>;
    title: z.ZodString;
    counts: z.ZodString;
    sql: z.ZodString;
    columns: z.ZodArray<z.ZodObject<{
        field: z.ZodString;
        header: z.ZodString;
        type: z.ZodEnum<{
            text: "text";
            date: "date";
            count: "count";
            qty: "qty";
            money: "money";
            percent: "percent";
            datetime: "datetime";
        }>;
        align: z.ZodEnum<{
            left: "left";
            right: "right";
            center: "center";
        }>;
        total: z.ZodEnum<{
            none: "none";
            sum: "sum";
        }>;
    }, z.core.$strict>>;
    chart: z.ZodObject<{
        type: z.ZodEnum<{
            none: "none";
            line: "line";
            hbar: "hbar";
            bar: "bar";
        }>;
        labelField: z.ZodString;
        valueField: z.ZodString;
    }, z.core.$strict>;
    reply: z.ZodString;
}, z.core.$strict>;
export type AskAnswer = z.infer<typeof AskAnswerSchema>;
export type AskAnswerColumn = z.infer<typeof AskAnswerColumnSchema>;
export type AiColumnType = (typeof AI_COLUMN_TYPES)[number];
