import { RecipeFactsQueryDto } from './dto/recipe-facts-query.dto';
import { ItemRecipeService } from './item-recipe.service';
import type { RecipeFacts } from './types/item-recipe.types';
export declare class ItemRecipeController {
    private readonly itemRecipeService;
    constructor(itemRecipeService: ItemRecipeService);
    facts(query: RecipeFactsQueryDto): Promise<{
        success: true;
        message: string;
        data: RecipeFacts;
    }>;
}
