import { PrintDataProvider, PrintDataProviderField, PrintRow } from '../print-data-provider.types';
export declare const STICKER_LABEL_PROVIDER_CODE = "stickers.label";
export declare const STICKER_LABEL_DATASET_NAME = "label";
export declare const STICKER_LABEL_FIELDS: readonly PrintDataProviderField[];
export declare function blankLabelRow(): PrintRow;
export declare function stickerSampleRows(): PrintRow[];
export declare class StickerLabelProvider implements PrintDataProvider {
    readonly code = "stickers.label";
    readonly label = "Sticker label (one label line)";
    readonly cardinality: "one";
    readonly fields: readonly PrintDataProviderField[];
    resolve(): Promise<PrintRow>;
}
