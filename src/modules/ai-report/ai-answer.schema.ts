import { z } from 'zod';

/**
 * The JSON the AI answers with (plan §4.5). Sent to the API as the structured-output schema
 * (`output_config.format`), and checked again here with zod after `stop_reason` is checked:
 * every key required, no other keys.
 */
export const AI_ANSWER_KINDS = ['ANSWER', 'CANNOT_ANSWER', 'NEED_DETAIL'] as const;
export const AI_COLUMN_TYPES = [
  'text',
  'money',
  'qty',
  'count',
  'percent',
  'date',
  'datetime',
] as const;
export const AI_COLUMN_ALIGNS = ['left', 'right', 'center'] as const;
export const AI_COLUMN_TOTALS = ['sum', 'none'] as const;
export const AI_CHART_TYPES = ['hbar', 'bar', 'line', 'none'] as const;

export const AskAnswerColumnSchema = z
  .object({
    field: z.string(),
    header: z.string(),
    type: z.enum(AI_COLUMN_TYPES),
    align: z.enum(AI_COLUMN_ALIGNS),
    total: z.enum(AI_COLUMN_TOTALS),
  })
  .strict();

export const AskAnswerChartSchema = z
  .object({
    type: z.enum(AI_CHART_TYPES),
    labelField: z.string(),
    valueField: z.string(),
  })
  .strict();

export const AskAnswerSchema = z
  .object({
    kind: z.enum(AI_ANSWER_KINDS),
    title: z.string(),
    counts: z.string(),
    sql: z.string(),
    columns: z.array(AskAnswerColumnSchema),
    chart: AskAnswerChartSchema,
    reply: z.string(),
  })
  .strict();

export type AskAnswer = z.infer<typeof AskAnswerSchema>;
export type AskAnswerColumn = z.infer<typeof AskAnswerColumnSchema>;
export type AiColumnType = (typeof AI_COLUMN_TYPES)[number];
