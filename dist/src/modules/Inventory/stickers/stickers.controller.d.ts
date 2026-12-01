import type { Response } from 'express';
import type { LabelRenderOutcome } from '../../settings/print-render/print-render.service';
import { StickerDocStateQueryDto, StickerFromDocQueryDto, StickerFromItemsQueryDto, StickerJobGetQueryDto, StickerJobStatusDto, StickerLotsQueryDto, StickerPreviewDto, StickerPrintDto, StickerReprintDto, StickerResendDto, StickerResolveDto, StickerTestPrintDto } from './dto/sticker-request.dto';
import { StickerFromItemsDataDto, StickerJobGetDataDto, StickerJobStatusDataDto, StickerLotsDataDto, StickerResolveDataDto } from './dto/sticker-response.dto';
import { StickerDocSourceService, StickerDocStateAnswer, StickerFromDocAnswer } from './sticker-doc-source.service';
import { StickerJobsService } from './sticker-jobs.service';
import { StickerLinesService } from './sticker-lines.service';
import { StickerJobInspect } from './types/sticker.types';
interface Ok<T> {
    success: true;
    message: string;
    data: T;
}
export declare class StickersController {
    private readonly lines;
    private readonly jobs;
    private readonly docs;
    constructor(lines: StickerLinesService, jobs: StickerJobsService, docs: StickerDocSourceService);
    fromItems(q: StickerFromItemsQueryDto): Promise<Ok<StickerFromItemsDataDto>>;
    fromDoc(q: StickerFromDocQueryDto): Promise<Ok<StickerFromDocAnswer>>;
    docState(q: StickerDocStateQueryDto): Promise<Ok<StickerDocStateAnswer>>;
    resolve(body: StickerResolveDto): Promise<Ok<StickerResolveDataDto>>;
    lots(q: StickerLotsQueryDto): Promise<Ok<StickerLotsDataDto>>;
    preview(body: StickerPreviewDto, response: Response): Promise<void>;
    print(body: StickerPrintDto, response: Response): Promise<Ok<StickerJobInspect> | void>;
    status(body: StickerJobStatusDto): Promise<Ok<StickerJobStatusDataDto>>;
    reprint(body: StickerReprintDto, response: Response): Promise<Ok<StickerJobInspect> | void>;
    resend(body: StickerResendDto, response: Response): Promise<Ok<StickerJobInspect> | void>;
    get(q: StickerJobGetQueryDto): Promise<Ok<StickerJobGetDataDto>>;
    testPrint(body: StickerTestPrintDto, response: Response): Promise<void>;
    private answerJob;
    private sendPdf;
}
export declare const WARNING_TEXTS_HEADER = "X-Print-Warning-Texts";
export declare const WARNING_TEXTS_MAX = 20;
export declare const WARNING_TEXTS_MAX_ENCODED = 2048;
export declare function warningTextsHeader(outcome: Pick<LabelRenderOutcome, 'warnings'>): string | null;
export {};
