/**
 * Ask NexERP catalogue — the report views the AI writes its SELECT over (plan §4.8, appendix B).
 *
 * A view is SQL text the runner puts in front of the AI's query as a CTE
 * (`<name> AS NOT MATERIALIZED (<sql>)`). It may use exactly three parameters:
 *   $1  the company id (uuid)
 *   $2  the branch ids the question may cover (uuid[])
 *   $3  today, India time (date)
 * Company / branch scope and the posted-only, not-deleted filters live INSIDE the view, so
 * the AI cannot query outside them by construction.
 */
export type AiViewColumnType = 'text' | 'numeric' | 'integer' | 'date' | 'boolean' | 'uuid';

export interface AiViewColumn {
  /** The output column name, exactly as the view's SELECT names it. */
  readonly name: string;
  readonly type: AiViewColumnType;
  /** One line for the AI (and the "What the AI can see" help). */
  readonly meaning: string;
}

export interface AiView {
  readonly name: string;
  /** Short English title for the help screen. */
  readonly title: string;
  /** What one row is. */
  readonly grain: string;
  /** Rules the AI must know beyond the columns (returns negative, today only, …). */
  readonly description: string;
  readonly columns: readonly AiViewColumn[];
  /** The view's SELECT, using only $1 / $2 / $3. Same text on every call. */
  sql(): string;
}

/** Item name / code / group / parent group / brand / base unit — joined on an item id expression. */
export function itemJoins(itemIdExpr: string): string {
  return `
      LEFT JOIN inventory.item_master im ON im.item_id = ${itemIdExpr}
      LEFT JOIN inventory.item_group_master ig ON ig.itg_id = im.item_group_id
      LEFT JOIN inventory.item_group_master igp ON igp.itg_id = ig.itg_parent_id
      LEFT JOIN inventory.item_brand_master ib ON ib.brand_id = im.item_brand_id
      LEFT JOIN inventory.item_unit_master ibu ON ibu.unit_id = im.item_base_unit_id`;
}

/** The output columns {@link itemJoins} feeds (item_name … base_unit_name, in this order). */
export const ITEM_SELECT = `
       im.item_name_en::text AS item_name,
       NULLIF(btrim(im.item_name_ta), '')::text AS item_name_tamil,
       im.item_code::text AS item_code,
       ig.itg_name::text AS group_name,
       igp.itg_name::text AS parent_group_name,
       ib.brand_name::text AS brand_name`;
