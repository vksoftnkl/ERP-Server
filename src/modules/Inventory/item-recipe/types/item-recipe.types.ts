/**
 * Kit phase 1 A — what the item card's Made from tab reads and gets back.
 * Numbers are JSON numbers made from Prisma.Decimal at the edge (qty 6 dp, cost 6 dp).
 */

/** One recipe row in the card's answer (POST /items/create and GET /items/get: data.recipe_inputs[]). */
export interface ItemRecipeInputPayload {
  iri_id: string;
  iri_line_no: number;
  iri_choice_no: number;
  iri_input_item_id: string;
  /** In the input's base unit, per 1 base unit of the item. */
  iri_qty: number;
  iri_loss_pct: number;
  input_item_name: string;
  input_base_unit_name: string | null;
}

/** One bulk godown row in the card's answer (data.bulk_godowns[]). */
export interface ItemBulkGodownPayload {
  /** uuid v5 of item id + branch id. */
  ibg_id: string;
  ibg_branch_id: string;
  ibg_godown_id: string;
  branch_name: string | null;
  godown_name: string | null;
}

/** Where an input's line cost came from (plan §4.2). */
export type LineCostSource = 'LINE' | 'RECIPE' | 'NONE';

/** Which rule named the godown an input is taken from (Q15, Q18). */
export type TakenFromRule = 'OWN_ROW' | 'BULK_GODOWN' | 'SHOP';

/** GET /items/recipe/facts → data.inputs[]: one input item. */
export interface RecipeFactInput {
  itemId: string;
  itemName: string;
  baseUnitId: string | null;
  baseUnitName: string | null;
  /** GST unit code of the base unit (KGS, LTR, NOS …): the label's net qty (g / kg / ml / L). */
  baseUnitUqc: string | null;
  /** The input's GST % today (item_tax_history, else its default tax). */
  taxPerc: number;
  /** Per 1 of its base unit, w/o GST: its recipe cost (a pack) or its base-unit line cost. */
  lineCostWot: number | null;
  lineCostSource: LineCostSource;
  /**
   * S2 (fix batch 11-28): the same figure at each scope the query's `scopes` named — key `ALL`
   * (All branches lines only) or a branch id (lower case; its own line before the All branches
   * one) — read as RP7 reads it for a price line of that scope. null = no line cost there. {}
   * when no scopes were asked.
   */
  lineCostWotByScope: Record<string, number | null>;
  hasRecipe: boolean;
  isPackOfInput: boolean;
  recipeLineCount: number;
  stockPolicy: string;
  /** Some item ticked "A pack of its input" takes it (any row): it is a bulk. */
  isBulk: boolean;
  isActive: boolean;
  isService: boolean;
  takenFromGodownId: string | null;
  takenFromGodownName: string | null;
  takenFromRule: TakenFromRule;
  /** SALEABLE on hand at the Taken from godown, base unit. */
  stockQty: number;
}

/** data.usedIn[]: an item whose Made from names the card's item. */
export interface RecipeFactUsedIn {
  itemId: string;
  itemName: string;
  baseUnitName: string | null;
  /** In the card item's base unit, per 1 of the made item. */
  qtyPer1: number;
  lineNo: number;
  choiceNo: number;
  isPackOfInput: boolean;
  stockPolicy: string;
  /** This branch's Reorder row of the made item's base unit at the shop godown: min / max. */
  shelfMin: number | null;
  fillUpTo: number | null;
  /** SALEABLE on hand at the shop godown (the branch's default), else at the branch, base unit. */
  onShelf: number;
}

/** data.family: a bulk and its packs today at the branch (picture 2, box 11). */
export interface RecipeFactFamily {
  inputItemId: string;
  inputName: string;
  baseUnitName: string | null;
  /** The bulk's own SALEABLE stock at the branch (every godown), base unit. */
  looseQty: number;
  parts: Array<{
    itemId: string;
    itemName: string;
    /** The pack's SALEABLE stock at the branch, its base unit. */
    qty: number;
    unitName: string | null;
    qtyPer1: number;
    /** qty × qtyPer1, in the bulk's base unit. */
    inBase: number;
  }>;
  /** looseQty + Σ inBase. */
  total: number;
}

/** data.bulkGodown: this branch's setting and its shop. */
export interface RecipeFactBulkGodown {
  settingGodownId: string | null;
  settingGodownName: string | null;
  branchDefaultGodownId: string | null;
  branchDefaultGodownName: string | null;
}

/** data.branches[]: the same, per live branch of the company (the Bulk godown grid's Taken from). */
export interface RecipeFactBranch {
  branchId: string;
  branchName: string;
  settingGodownId: string | null;
  settingGodownName: string | null;
  defaultGodownId: string | null;
  defaultGodownName: string | null;
}

export interface RecipeFacts {
  inputs: RecipeFactInput[];
  usedIn: RecipeFactUsedIn[];
  family: RecipeFactFamily | null;
  bulkGodown: RecipeFactBulkGodown;
  branches: RecipeFactBranch[];
}

/** Menu 30 (GET /stock/price-bulk) — the four keys every line gains (plan §6.4). */
export interface RecipeCostLineKeys {
  /** The made item's recipe cost w/o GST × the line's unit factor; null without a recipe or a cost. */
  recipeCostWot: number | null;
  /** stockCostWithGst(recipeCostWot, the line's GST %). */
  recipeCost: number | null;
  /** "SUGAR 0.500 kg × 40.40 + 1 % + packing 0.60"; null without a recipe. */
  recipeText: string | null;
  /** The first-choice input without a line cost (its name); null when none is missing. */
  recipeMissing: string | null;
}
