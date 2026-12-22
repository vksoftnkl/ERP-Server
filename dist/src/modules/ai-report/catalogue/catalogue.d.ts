import type { AiView } from './catalogue.types';
export declare const AI_CATALOGUE_VERSION = "ai-cat-2";
export declare const AI_VIEWS: readonly AiView[];
export declare function aiViewByName(name: string): AiView | undefined;
export declare function isAiViewName(name: string): boolean;
export type { AiView, AiViewColumn, AiViewColumnType } from './catalogue.types';
