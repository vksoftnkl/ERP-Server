import type { BrPage, BrParsed, BrParseOptions, BrState } from './bill-read.types';
import { BR_CONF_OK } from './bill-read.header';
export declare const BR_MOST_LINES = 1000;
export declare const parseBill: (pages: BrPage[], opts?: BrParseOptions) => BrParsed;
export declare const parseBillAsync: (pages: BrPage[], opts?: BrParseOptions) => Promise<BrParsed>;
export declare const worse: (a: BrState, b: BrState) => BrState;
export { BR_CONF_OK };
