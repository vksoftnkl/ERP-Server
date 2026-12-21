/**
 * A label design with SQL datasets (owner 19-12, "need to accept this too"):
 * what each sticker line binds when the label path runs those datasets.
 *
 * Sticker Printing (menu 32) fills the stickers.label provider row; a design
 * may instead (or as well) read its fields from its own SQL. Each SQL dataset
 * then runs ONCE PER LINE (print-render.service renderLabelBundle), bound with
 *
 *   1. the context, as every dataset is (:company_id, :branch_id, …);
 *   2. the revision's prompts (ptv_params) at their defaults, with three of
 *      them answered by the line — only when the design declares them:
 *        code        = the line's barcode, else its item code;
 *        copies      = 1 (the job's label count makes the copies; a query
 *                      that multiplied its rows would print each label twice);
 *        price_level = the job's price level, 1-4 (A … D, fixed.price_levels);
 *   3. the LABEL BINDS below, always present in the label path and null when
 *      the line does not know them (the designer's Preview has no line).
 *
 * Outside the label path nothing here applies: the print popup keeps
 * refusing a name nothing supplies (dataset-sql-binder.ts).
 */

/** The names the label path always binds, null when unknown. */
export const LABEL_BIND_NAMES = ['item_id', 'unit_id', 'lot_id', 'batch_no', 'labels'] as const;
export type LabelBindName = (typeof LABEL_BIND_NAMES)[number];

/** The prompts a sticker line answers, when the design declares them. */
export const LABEL_LINE_PROMPTS = ['code', 'copies', 'price_level'] as const;

/** What one sticker line knows beyond its label row (LabelRunRow.binds). */
export interface LabelRunBinds {
  /** inventory.item_master.item_id. */
  readonly itemId: string | null;
  /** The item_unit_conversion id (iuc_id) the line prints. */
  readonly unitId: string | null;
  /** stock.stock_lot.slt_id, when the line names a lot. */
  readonly lotId: string | null;
  readonly batchNo: string | null;
  /** The job's price level, 1-4 (A = 1 … D = 4). */
  readonly priceLevel: number | null;
}

const text = (value: unknown): string | null => {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed === '' ? null : trimmed;
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    return String(value);
  }
  return null;
};

/** The label binds of one line (or of no line: every one null). */
export function labelBindValues(
  binds: LabelRunBinds | null | undefined,
  labels: number | null,
): Record<LabelBindName, unknown> {
  return {
    item_id: binds?.itemId ?? null,
    unit_id: binds?.unitId ?? null,
    lot_id: binds?.lotId ?? null,
    batch_no: text(binds?.batchNo) ?? null,
    labels: labels ?? null,
  };
}

/**
 * The line's answers to the prompts it fills (code / copies / price_level),
 * for the names the design declares — nothing else is answered, so a design
 * without those prompts binds exactly what it binds anywhere else.
 */
export function labelLineAnswers(
  declared: ReadonlySet<string>,
  row: Readonly<Record<string, unknown>>,
  binds: LabelRunBinds | null | undefined,
): Record<string, unknown> {
  const answers: Record<string, unknown> = {};
  if (declared.has('code')) {
    answers.code = text(row.barcode) ?? text(row.item_code);
  }
  if (declared.has('copies')) {
    answers.copies = 1;
  }
  if (declared.has('price_level') && binds?.priceLevel !== null && binds?.priceLevel !== undefined) {
    answers.price_level = binds.priceLevel;
  }
  return answers;
}

/** The code a line looked its SQL up by (for a refusal's words). */
export function labelLineCode(row: Readonly<Record<string, unknown>>): string | null {
  return text(row.barcode) ?? text(row.item_code);
}
