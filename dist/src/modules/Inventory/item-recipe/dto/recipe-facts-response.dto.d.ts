export declare class ItemRecipeInputPayloadDto {
    iri_id: string;
    iri_line_no: number;
    iri_choice_no: number;
    iri_input_item_id: string;
    iri_qty: number;
    iri_loss_pct: number;
    input_item_name: string;
    input_base_unit_name: string | null;
}
export declare class ItemBulkGodownPayloadDto {
    ibg_id: string;
    ibg_branch_id: string;
    ibg_godown_id: string;
    branch_name: string | null;
    godown_name: string | null;
}
export declare class RecipeFactInputDto {
    itemId: string;
    itemName: string;
    baseUnitId: string | null;
    baseUnitName: string | null;
    baseUnitUqc: string | null;
    taxPerc: number;
    lineCostWot: number | null;
    lineCostSource: string;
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
    takenFromRule: string;
    stockQty: number;
}
export declare class RecipeFactUsedInDto {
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
export declare class RecipeFactFamilyPartDto {
    itemId: string;
    itemName: string;
    qty: number;
    unitName: string | null;
    qtyPer1: number;
    inBase: number;
}
export declare class RecipeFactFamilyDto {
    inputItemId: string;
    inputName: string;
    baseUnitName: string | null;
    looseQty: number;
    parts: RecipeFactFamilyPartDto[];
    total: number;
}
export declare class RecipeFactBulkGodownDto {
    settingGodownId: string | null;
    settingGodownName: string | null;
    branchDefaultGodownId: string | null;
    branchDefaultGodownName: string | null;
}
export declare class RecipeFactBranchDto {
    branchId: string;
    branchName: string;
    settingGodownId: string | null;
    settingGodownName: string | null;
    defaultGodownId: string | null;
    defaultGodownName: string | null;
}
export declare class RecipeFactsDto {
    inputs: RecipeFactInputDto[];
    usedIn: RecipeFactUsedInDto[];
    family: RecipeFactFamilyDto | null;
    bulkGodown: RecipeFactBulkGodownDto;
    branches: RecipeFactBranchDto[];
}
export declare class RecipeFactsSuccessDto {
    success: true;
    message: string;
    data: RecipeFactsDto;
}
