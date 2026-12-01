import { InventoryExceptionFilter } from "../../../common/utils/module-exception-filter.utils";
import type { ModuleErrorResponse } from "../../../common/utils/module-shared.utils";
import type { StickerErrorDetail } from './sticker.errors';
export declare class StickerExceptionFilter extends InventoryExceptionFilter<StickerErrorDetail, ModuleErrorResponse<StickerErrorDetail>> {
    constructor();
}
