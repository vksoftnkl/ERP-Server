import type { RenderOutcome } from './types/print-render-api.types';
export declare const WARNING_TEXTS_HEADER = "X-Print-Warning-Texts";
export declare const WARNING_TEXTS_MAX = 20;
export declare const WARNING_TEXTS_MAX_ENCODED = 2048;
export declare function warningTextsHeader(outcome: Pick<RenderOutcome, 'warnings'>): string | null;
