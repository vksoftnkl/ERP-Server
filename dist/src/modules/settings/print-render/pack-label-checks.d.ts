import { PrismaService } from "../../../database/prisma/prisma.service";
import { TemplateDefinition } from './definition/template-definition.schema';
import { TextMeasurer } from './engine/layout/text-measure';
import { RenderWarning } from './types/print-render-api.types';
export declare const PACK_LABEL_PURPOSE_CODE = "PACK_LABEL";
export declare const PACK_FIELD_MISSING = "STICKER_PACK_FIELD_MISSING";
export declare const NETQTY_TOO_SMALL = "STICKER_NETQTY_TOO_SMALL";
export declare const PACK_MUST_FIELDS: readonly ["net_qty", "mrp", "use_by", "batch", "packer_name", "packer_address", "fssai_no"];
interface TextElementLike {
    kind?: unknown;
    value?: unknown;
    font?: {
        family?: string;
        size?: number;
        bold?: boolean;
        italic?: boolean;
    };
}
export declare function labelBindings(definition: Pick<TemplateDefinition, 'bands'>, datasetNames: readonly string[]): Array<{
    element: TextElementLike;
    fields: Set<string>;
}>;
export declare function missingPackFields(bound: ReadonlySet<string>): string[];
export declare function areaBand(areaCm2: number, bands: readonly string[]): string | null;
export declare function figureText(value: number): string;
export declare function wordedWarning(code: string, params: Record<string, string>, fallback: string): RenderWarning;
export declare class PackLabelChecks {
    private readonly prisma;
    private readonly measurer;
    private readonly logger;
    constructor(prisma: PrismaService, measurer: TextMeasurer);
    check(args: {
        purposeId: string | null;
        companyId: string | null;
        definition: Pick<TemplateDefinition, 'bands'>;
        datasetNames: readonly string[];
        labelWidthMm: number;
        labelHeightMm: number;
    }): Promise<RenderWarning[]>;
    private minHeight;
}
export {};
