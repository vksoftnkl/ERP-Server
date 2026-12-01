import { wordingFor } from "../../../common/error-wording/error-wording";
import { RequestContextService } from "../../../common/request-context/request-context.service";
import { PrismaService } from "../../../database/prisma/prisma.service";
import { CancelStockConversionDto, GetStockConversionQueryDto, PostStockConversionDto, SaveStockConversionDto } from './dto/save-stock-conversion.dto';
import type { ScvDocument } from './stock-conversion.present';
import type { ScvPriceNote } from './stock-conversion.prices';
import { StockConversionService } from './stock-conversion.service';
interface ScvSuccess<T> {
    success: true;
    message: string;
    data: T;
}
type ScvWithNotes = ScvDocument & {
    notes: Array<ScvPriceNote & {
        user: ReturnType<typeof wordingFor>;
    }>;
};
export declare class StockConversionController {
    private readonly service;
    private readonly prisma;
    private readonly requestContext;
    constructor(service: StockConversionService, prisma: PrismaService, requestContext: RequestContextService);
    save(dto: SaveStockConversionDto): Promise<ScvSuccess<ScvDocument | ScvWithNotes>>;
    validate(dto: SaveStockConversionDto): Promise<ScvSuccess<ScvDocument>>;
    post(dto: PostStockConversionDto): Promise<ScvSuccess<ScvWithNotes>>;
    get(query: GetStockConversionQueryDto): Promise<ScvSuccess<ScvDocument>>;
    cancel(dto: CancelStockConversionDto): Promise<ScvSuccess<ScvWithNotes>>;
    private requireRight;
}
export {};
