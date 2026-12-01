import { PrintTemplateDataset, PrintTemplateVersion } from '@prisma/client';
import type { PrintRenderErrorDetail } from '../types/print-render-api.types';
import { RenderableEngine } from '../print-render.constants';
import { LabelSheetSpec } from '../engine/label/label-sheet';
import { TemplateDefinition } from './template-definition.schema';
export interface DefinitionBuildResult {
    readonly definition: TemplateDefinition;
    readonly layoutMode: 'GRAPHIC' | 'GRID';
    readonly engine: RenderableEngine;
}
export declare class PrintRenderDefinitionError extends Error {
    readonly details: PrintRenderErrorDetail[];
    constructor(message: string, details: PrintRenderErrorDetail[]);
}
export declare function assertRenderableEngine(engine: string): RenderableEngine;
export declare function buildDefinition(version: PrintTemplateVersion, datasets: readonly PrintTemplateDataset[]): DefinitionBuildResult;
export declare function buildDefinitionFromBody(version: PrintTemplateVersion, datasets: readonly PrintTemplateDataset[], body: Record<string, unknown>): DefinitionBuildResult;
export declare function labelSheetOf(version: Pick<PrintTemplateVersion, 'ptvLabelWidthMm' | 'ptvLabelHeightMm' | 'ptvLabelAcross' | 'ptvLabelDown' | 'ptvLabelGapXMm' | 'ptvLabelGapYMm' | 'ptvLabelRotate' | 'ptvLabelDpi' | 'ptvPaperCode' | 'ptvMarginLeftMm' | 'ptvMarginTopMm' | 'ptvMarginRightMm' | 'ptvMarginBottomMm'>): LabelSheetSpec | null;
