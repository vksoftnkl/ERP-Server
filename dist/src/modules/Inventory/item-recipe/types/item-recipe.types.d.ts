export interface ItemRecipeInputPayload {
    iri_id: string;
    iri_line_no: number;
    iri_choice_no: number;
    iri_input_item_id: string;
    iri_qty: number;
    iri_loss_pct: number;
    input_item_name: string;
    input_base_unit_name: string | null;
}
export interface ItemBulkGodownPayload {
    ibg_id: string;
    ibg_branch_id: string;
    ibg_godown_id: string;
    branch_name: string | null;
    godown_name: string | null;
}
export type LineCostSource = 'LINE' | 'RECIPE' | 'NONE';
export type TakenFromRule = 'OWN_ROW' | 'BULK_GODOWN' | 'SHOP';
export interface RecipeFactInput {
    itemId: string;
    itemName: string;
    baseUnitId: string | null;
    baseUnitName: string | null;
    baseUnitUqc: string | null;
    taxPerc: number;
    lineCostWot: number | null;
    lineCostSource: LineCostSource;
    lineCostWotByScope: Record<string, number | null>;
    hasRecipe: boolean;
    isPackOfInput: boolean;
    recipeLineCount: number;
    stockPolicy: string;
    isBulk: boolean;
    isActive: boolean;
    isService: boolean;
    takenFromGodownId: string | null;
    takenFromGodownName: string | null;
    takenFromRule: TakenFromRule;
    stockQty: number;
}
export interface RecipeFactUsedIn {
    itemId: string;
    itemName: string;
    baseUnitName: string | null;
    qtyPer1: number;
    lineNo: number;
    choiceNo: number;
    isPackOfInput: boolean;
    stockPolicy: string;
    shelfMin: number | null;
    fillUpTo: number | null;
    onShelf: number;
}
export interface RecipeFactFamily {
    inputItemId: string;
    inputName: string;
    baseUnitName: string | null;
    looseQty: number;
    parts: Array<{
        itemId: string;
        itemName: string;
        qty: number;
        unitName: string | null;
        qtyPer1: number;
        inBase: number;
    }>;
    total: number;
}
export interface RecipeFactBulkGodown {
    settingGodownId: string | null;
    settingGodownName: string | null;
    branchDefaultGodownId: string | null;
    branchDefaultGodownName: string | null;
}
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
export interface RecipeCostLineKeys {
    recipeCostWot: number | null;
    recipeCost: number | null;
    recipeText: string | null;
    recipeMissing: string | null;
}
