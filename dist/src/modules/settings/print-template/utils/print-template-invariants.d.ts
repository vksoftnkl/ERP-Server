import type { PrintTemplateErrorDetail } from '../types/print-template-api.types';
export interface EffectiveTemplate {
    ptlId: string | null;
    ptlCode: string;
    ptlSortOrder: number;
    ptlForkedFromId: string | null;
    ptlForkedFromRev: number | null;
}
export declare function collectTemplateInvariantErrors(template: EffectiveTemplate): PrintTemplateErrorDetail[];
export interface EffectiveVersion {
    ptvRevNo: number;
    ptvStatus: string;
    ptvEngine: string;
    ptvBody: string;
    ptvPaperCode: string;
    ptvOrientation: string;
    ptvWidthMm: number | null;
    ptvHeightMm: number | null;
    ptvMarginTopMm: number;
    ptvMarginBottomMm: number;
    ptvMarginLeftMm: number;
    ptvMarginRightMm: number;
    ptvColumns: number | null;
    ptvLang: string;
    ptvParams: unknown;
    ptvApprovedBy: string | null;
}
export declare function collectVersionInvariantErrors(version: EffectiveVersion, path?: string): PrintTemplateErrorDetail[];
export interface EffectiveLabelSheet {
    ptvLabelWidthMm: number | null;
    ptvLabelHeightMm: number | null;
    ptvLabelAcross: number | null;
    ptvLabelDown: number | null;
    ptvLabelGapXMm: number;
    ptvLabelGapYMm: number;
    ptvLabelRotate: number;
    ptvLabelDpi: number | null;
}
export declare function hasLabelSheet(sheet: EffectiveLabelSheet): boolean;
export declare function collectLabelSheetErrors(version: Pick<EffectiveVersion, 'ptvPaperCode' | 'ptvEngine'> & EffectiveLabelSheet, isLabelPurpose: boolean, path?: string): PrintTemplateErrorDetail[];
export declare function collectLabelBodyErrors(body: string, datasets: readonly (Pick<EffectiveDataset, 'ptdRole' | 'ptdSourceKind' | 'ptdProviderCode'> & Partial<Pick<EffectiveDataset, 'ptdName'>>)[], path?: string): PrintTemplateErrorDetail[];
export interface EffectiveDataset {
    ptdRole: string;
    ptdDatasetNo: number;
    ptdName: string;
    ptdSourceKind: string;
    ptdProviderCode: string | null;
    ptdSql: string | null;
    ptdParentNo: number | null;
    ptdLinkFields: string | null;
    ptdRowLimit: number;
    ptdTimeoutMs: number;
}
export declare function collectDatasetInvariantErrors(dataset: EffectiveDataset, path?: string): PrintTemplateErrorDetail[];
export declare function collectDatasetSetInvariantErrors(datasets: Array<{
    dataset: EffectiveDataset;
    path: string;
}>): PrintTemplateErrorDetail[];
